import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startDailyReportServer, type DailyReportServer } from "./server.js";
import type { DailyReport } from "./report.js";

type JsonError = { error: string };

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup !== undefined) {
      await cleanup();
    }
  }
});

async function withServer(): Promise<{
  app: DailyReportServer;
  dataFile: string;
  baseUrl: string;
}> {
  const dir = await mkdtemp(join(tmpdir(), "daily-report-test-"));
  const dataFile = join(dir, "nested", "reports.json");
  const app = await startDailyReportServer({ dataFile, port: 0 });
  cleanups.push(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  return { app, dataFile, baseUrl: `http://127.0.0.1:${app.port}` };
}

async function request(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, init);
}

async function postReport(
  baseUrl: string,
  body: unknown,
  method: "POST" | "PUT" = "POST",
): Promise<Response> {
  return request(baseUrl, "/api/reports", {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const sample = {
  member: "Alice",
  date: "2026-12-30",
  completed: "Finished API",
  planned: "Write tests",
  blockers: "",
};

describe("daily report HTTP API", () => {
  it("returns health ok", async () => {
    const { baseUrl } = await withServer();
    const response = await request(baseUrl, "/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("submits a report, upserts the same member and date, and persists across restart", async () => {
    const first = await withServer();
    const created = await postReport(first.baseUrl, {
      ...sample,
      blockers: "Need review",
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as DailyReport;
    expect(createdBody).toMatchObject({
      member: "Alice",
      date: "2026-12-30",
      completed: "Finished API",
      planned: "Write tests",
      blockers: "Need review",
      hasBlocker: true,
    });
    expect(createdBody.createdAt).toBeTruthy();
    expect(createdBody.updatedAt).toBe(createdBody.createdAt);

    await new Promise((resolve) => setTimeout(resolve, 5));

    const updated = await postReport(first.baseUrl, {
      ...sample,
      completed: "Finished API and docs",
      blockers: "Need review",
    });
    expect(updated.status).toBe(200);
    const updatedBody = (await updated.json()) as DailyReport;
    expect(updatedBody.createdAt).toBe(createdBody.createdAt);
    expect(updatedBody.updatedAt >= createdBody.updatedAt).toBe(true);
    expect(updatedBody.completed).toBe("Finished API and docs");

    const listed = await request(first.baseUrl, "/api/reports?date=2026-12-30&member=Alice");
    const listedBody = (await listed.json()) as { reports: DailyReport[] };
    expect(listedBody.reports).toHaveLength(1);

    const persisted = JSON.parse(await readFile(first.dataFile, "utf8")) as {
      reports: DailyReport[];
    };
    expect(persisted.reports).toHaveLength(1);

    await first.app.close();

    const restarted = await startDailyReportServer({
      dataFile: first.dataFile,
      port: 0,
    });
    cleanups.push(async () => {
      await restarted.close();
    });
    cleanups.push(async () => {
      await first.app.close();
    });
    const afterRestart = await request(
      `http://127.0.0.1:${restarted.port}`,
      "/api/reports?member=Alice",
    );
    const afterBody = (await afterRestart.json()) as { reports: DailyReport[] };
    expect(afterBody.reports).toHaveLength(1);
    expect(afterBody.reports[0]?.completed).toBe("Finished API and docs");
    expect(afterBody.reports[0]?.createdAt).toBe(createdBody.createdAt);
  });

  it("filters by date, member, and hasBlocker with stable sorting", async () => {
    const { baseUrl } = await withServer();
    await postReport(baseUrl, {
      member: "Bob",
      date: "2026-12-30",
      completed: "Ship store",
      planned: "Add filters",
      blockers: "Waiting on API",
    });
    await postReport(baseUrl, sample);
    await postReport(baseUrl, {
      member: "Alice",
      date: "2026-12-29",
      completed: "Scaffold",
      planned: "API",
    });

    const byDate = (await (
      await request(baseUrl, "/api/reports?date=2026-12-30")
    ).json()) as { reports: DailyReport[] };
    expect(byDate.reports.map((report) => report.member)).toEqual(["Alice", "Bob"]);

    const byMember = (await (
      await request(baseUrl, "/api/reports?member=Alice")
    ).json()) as { reports: DailyReport[] };
    expect(byMember.reports.map((report) => report.date)).toEqual([
      "2026-12-29",
      "2026-12-30",
    ]);

    const blocked = (await (
      await request(baseUrl, "/api/reports?hasBlocker=true")
    ).json()) as { reports: DailyReport[] };
    expect(blocked.reports).toHaveLength(1);
    expect(blocked.reports[0]?.member).toBe("Bob");
    expect(blocked.reports[0]?.hasBlocker).toBe(true);

    const clear = (await (
      await request(baseUrl, "/api/reports?date=2026-12-30&hasBlocker=false")
    ).json()) as { reports: DailyReport[] };
    expect(clear.reports).toHaveLength(1);
    expect(clear.reports[0]?.member).toBe("Alice");
    expect(clear.reports[0]?.hasBlocker).toBe(false);
  });

  it("marks hasBlocker true only when blockers contain non-whitespace text", async () => {
    const { baseUrl } = await withServer();
    const withBlocker = (await (
      await postReport(baseUrl, { ...sample, blockers: "  blocked  " })
    ).json()) as DailyReport;
    expect(withBlocker.blockers).toBe("blocked");
    expect(withBlocker.hasBlocker).toBe(true);

    const blank = (await (
      await postReport(baseUrl, {
        ...sample,
        member: "Cara",
        blockers: "   ",
      })
    ).json()) as DailyReport;
    expect(blank.blockers).toBe("");
    expect(blank.hasBlocker).toBe(false);

    const omitted = (await (
      await postReport(baseUrl, {
        member: "Dan",
        date: "2026-12-30",
        completed: "Done",
        planned: "Next",
      })
    ).json()) as DailyReport;
    expect(omitted.blockers).toBe("");
    expect(omitted.hasBlocker).toBe(false);
  });

  it("renders a team markdown summary with blocker highlights and an empty-date state", async () => {
    const { baseUrl } = await withServer();
    const empty = await request(baseUrl, "/api/reports/summary?date=2026-12-30");
    expect(empty.status).toBe(200);
    expect(empty.headers.get("content-type")).toContain("text/markdown");
    const emptyText = await empty.text();
    expect(emptyText).toContain("# Daily Report 2026-12-30");
    expect(emptyText).toContain("No reports submitted for 2026-12-30.");

    await postReport(baseUrl, sample);
    await postReport(baseUrl, {
      member: "Bob",
      date: "2026-12-30",
      completed: "Ship store",
      planned: "Add filters",
      blockers: "Waiting on API",
    });

    const summary = await request(baseUrl, "/api/reports/summary?date=2026-12-30");
    const markdown = await summary.text();
    expect(markdown).toContain("# Daily Report 2026-12-30");
    expect(markdown).toContain("### Alice");
    expect(markdown).toContain("- completed: Finished API");
    expect(markdown).toContain("- planned: Write tests");
    expect(markdown).toContain("### Bob");
    expect(markdown).toContain("## Blockers");
    expect(markdown).toContain("- **Bob**: Waiting on API");
    expect(markdown).not.toContain("- **Alice**:");
  });

  it("returns 400 for invalid JSON, missing fields, bad dates, and bad query params", async () => {
    const { baseUrl } = await withServer();

    const cases: Array<{ path: string; init?: RequestInit }> = [
      {
        path: "/api/reports",
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{",
        },
      },
      {
        path: "/api/reports",
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sample, member: "  " }),
        },
      },
      {
        path: "/api/reports",
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sample, completed: "" }),
        },
      },
      {
        path: "/api/reports",
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sample, planned: undefined }),
        },
      },
      {
        path: "/api/reports",
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sample, date: "2026-02-30" }),
        },
      },
      {
        path: "/api/reports",
        init: {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sample, date: "2026/12/30" }),
        },
      },
      { path: "/api/reports?date=2026-02-30" },
      { path: "/api/reports?date=2026/12/30" },
      { path: "/api/reports?hasBlocker=yes" },
      { path: "/api/reports?member=" },
      { path: "/api/reports/summary" },
      { path: "/api/reports/summary?date=2026-02-30" },
    ];

    for (const testCase of cases) {
      const response = await request(baseUrl, testCase.path, testCase.init);
      expect(response.status, `${testCase.path} ${testCase.init?.body ?? ""}`).toBe(400);
      const body = (await response.json()) as JsonError;
      expect(typeof body.error).toBe("string");
      expect(body.error.length).toBeGreaterThan(0);
    }
  });
});
