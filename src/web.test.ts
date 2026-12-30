import { request as httpRequest } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startDailyReportServer, type DailyReportServer } from "./server.js";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup !== undefined) {
      await cleanup();
    }
  }
});

async function withServer(): Promise<{ app: DailyReportServer; baseUrl: string }> {
  const dir = await mkdtemp(join(tmpdir(), "daily-report-web-"));
  const dataFile = join(dir, "nested", "reports.json");
  const app = await startDailyReportServer({ dataFile, port: 0 });
  cleanups.push(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  return { app, baseUrl: `http://127.0.0.1:${app.port}` };
}

function rawGet(
  port: number,
  path: string,
): Promise<{ status: number; contentType: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: "127.0.0.1", port, path, method: "GET" },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on("end", () => {
          const contentType = res.headers["content-type"];
          resolve({
            status: res.statusCode ?? 0,
            contentType: typeof contentType === "string" ? contentType : "",
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("web page and static assets", () => {
  it("serves GET / as HTML with the report form, filters, summary preview, and copy button", async () => {
    const { baseUrl } = await withServer();
    const page = await fetch(`${baseUrl}/`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    const html = await page.text();
    expect(html).toContain('id="report-form"');
    expect(html).toContain('id="filter-form"');
    expect(html).toContain('id="summary-preview"');
    expect(html).toContain("一键复制");
    expect(html).toContain('src="/app.js"');
    expect(html).toContain('href="/styles.css"');
  });

  it("serves /app.js and /styles.css with the correct content types", async () => {
    const { baseUrl } = await withServer();

    const script = await fetch(`${baseUrl}/app.js`);
    expect(script.status).toBe(200);
    expect(script.headers.get("content-type")).toMatch(/javascript/);
    const scriptText = await script.text();
    expect(scriptText).toContain("textContent");
    expect(scriptText).toContain("/api/reports");
    expect(scriptText).toContain("navigator.clipboard");

    const styles = await fetch(`${baseUrl}/styles.css`);
    expect(styles.status).toBe(200);
    expect(styles.headers.get("content-type")).toContain("text/css");
    const css = await styles.text();
    expect(css).toContain(".has-blocker");
    expect(css).toContain(".blocker-text");
  });

  it("returns 404 for missing paths and path traversal attempts", async () => {
    const { app, baseUrl } = await withServer();

    const missing = await fetch(`${baseUrl}/missing.js`);
    expect(missing.status).toBe(404);

    const traversal = await rawGet(app.port, "/../package.json");
    expect(traversal.status).toBe(404);

    const encoded = await rawGet(app.port, "/%2e%2e/package.json");
    expect(encoded.status).toBe(404);

    const nested = await rawGet(app.port, "/app.js/../../package.json");
    expect(nested.status).toBe(404);
  });
});
