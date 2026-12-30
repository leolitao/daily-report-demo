import { spawn } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const distServer = resolve("dist/server.js");

try {
  await access(distServer);
} catch {
  console.error("verify failed: dist/server.js is missing; run npm run build first");
  process.exit(1);
}

const tempDir = await mkdtemp(join(tmpdir(), "daily-report-verify-"));
const dataFile = join(tempDir, "nested", "reports.json");
const child = spawn(process.execPath, [distServer], {
  env: {
    ...process.env,
    PORT: "0",
    HOST: "127.0.0.1",
    DAILY_REPORT_DATA_FILE: dataFile,
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let stdout = "";
let stderr = "";
child.stdout.setEncoding("utf8");
child.stderr.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  stdout += chunk;
});
child.stderr.on("data", (chunk) => {
  stderr += chunk;
});

try {
  const port = await waitForPort(child, () => stdout, () => stderr);
  const baseUrl = `http://127.0.0.1:${port}`;

  const page = await getText(`${baseUrl}/`);
  assert(page.status === 200, `GET / status ${page.status}`);
  assert(page.contentType.includes("text/html"), `GET / content-type ${page.contentType}`);
  assert(page.body.includes('id="report-form"'), "page contains report form");
  assert(page.body.includes('id="filter-form"'), "page contains filters");
  assert(page.body.includes('id="summary-preview"'), "page contains summary preview");
  assert(page.body.includes("一键复制"), "page contains copy button");
  console.log(`verify page: ${page.status} ${page.contentType} form+filter+summary+copy`);

  const script = await getText(`${baseUrl}/app.js`);
  assert(script.status === 200, `GET /app.js status ${script.status}`);
  assert(script.contentType.includes("javascript"), `GET /app.js content-type ${script.contentType}`);
  assert(script.body.includes("has-blocker"), "app.js applies blocker highlight");
  assert(script.body.includes("/api/reports/summary"), "app.js loads summary API");
  console.log(`verify asset: /app.js ${script.status} ${script.contentType}`);

  const styles = await getText(`${baseUrl}/styles.css`);
  assert(styles.status === 200, `GET /styles.css status ${styles.status}`);
  assert(styles.contentType.includes("text/css"), `GET /styles.css content-type ${styles.contentType}`);
  assert(styles.body.includes(".has-blocker"), "styles.css highlights blockers");
  console.log(`verify asset: /styles.css ${styles.status} ${styles.contentType}`);

  const health = await getJson(`${baseUrl}/health`);
  assert(health.status === 200, `GET /health status ${health.status}`);
  assert(health.body.status === "ok", "GET /health body");
  console.log(`verify health: ${JSON.stringify(health.body)}`);

  const created = await sendJson(`${baseUrl}/api/reports`, "POST", {
    member: "Alice",
    date: "2026-12-30",
    completed: "Implemented API",
    planned: "Verify end to end",
    blockers: "",
  });
  assert(created.status === 201, `POST create status ${created.status}`);
  assert(created.body.hasBlocker === false, "create hasBlocker");
  console.log(
    `verify submit: ${created.status} ${created.body.member} ${created.body.date} hasBlocker=${created.body.hasBlocker}`,
  );

  const upserted = await sendJson(`${baseUrl}/api/reports`, "POST", {
    member: "Alice",
    date: "2026-12-30",
    completed: "Implemented API and verify",
    planned: "Verify end to end",
    blockers: "Need review",
  });
  assert(upserted.status === 200, `POST upsert status ${upserted.status}`);
  assert(upserted.body.createdAt === created.body.createdAt, "upsert keeps createdAt");
  assert(upserted.body.hasBlocker === true, "upsert hasBlocker");

  const listed = await getJson(`${baseUrl}/api/reports?date=2026-12-30&member=Alice`);
  assert(listed.status === 200, `GET list status ${listed.status}`);
  assert(listed.body.reports.length === 1, "upsert does not duplicate");
  console.log(
    `verify upsert: ${upserted.status} count=${listed.body.reports.length} hasBlocker=${listed.body.reports[0].hasBlocker}`,
  );

  await sendJson(`${baseUrl}/api/reports`, "POST", {
    member: "Bob",
    date: "2026-12-30",
    completed: "Reviewed store",
    planned: "Help Alice",
    blockers: "",
  });

  const blocked = await getJson(`${baseUrl}/api/reports?date=2026-12-30&hasBlocker=true`);
  assert(blocked.status === 200, `GET hasBlocker status ${blocked.status}`);
  assert(blocked.body.reports.length === 1, "filter hasBlocker true");
  assert(blocked.body.reports[0].member === "Alice", "blocked member");
  const clear = await getJson(`${baseUrl}/api/reports?member=Bob&hasBlocker=false`);
  assert(clear.body.reports.length === 1, "filter hasBlocker false");
  console.log(
    `verify filter: blocked=${blocked.body.reports.length} clear=${clear.body.reports.length}`,
  );

  const summary = await fetch(`${baseUrl}/api/reports/summary?date=2026-12-30`);
  const markdown = await summary.text();
  assert(summary.status === 200, `GET summary status ${summary.status}`);
  assert(markdown.includes("# Daily Report 2026-12-30"), "summary title");
  assert(markdown.includes("- **Alice**: Need review"), "summary blocker highlight");
  console.log(`verify summary:\n${markdown.trim()}`);

  const invalid = await fetch(`${baseUrl}/api/reports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  const invalidBody = await invalid.json();
  assert(invalid.status === 400, `invalid JSON status ${invalid.status}`);
  assert(typeof invalidBody.error === "string", "invalid JSON error");
  const badDate = await fetch(`${baseUrl}/api/reports?date=2026-02-30`);
  assert(badDate.status === 400, `invalid date status ${badDate.status}`);
  console.log(`verify invalid: json=${invalid.status} date=${badDate.status}`);

  console.log("verify ok");
} catch (error) {
  console.error("verify failed:", error instanceof Error ? error.message : error);
  if (stderr.trim().length > 0) {
    console.error(stderr.trim());
  }
  process.exitCode = 1;
} finally {
  await stopChild(child);
  await rm(tempDir, { recursive: true, force: true });
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function getJson(url) {
  const response = await fetch(url);
  return { status: response.status, body: await response.json() };
}

async function getText(url) {
  const response = await fetch(url);
  return {
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    body: await response.text(),
  };
}

async function sendJson(url, method, body) {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

function waitForPort(childProcess, readStdout, readStderr) {
  return new Promise((resolvePort, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`server did not start: ${readStderr() || readStdout()}`));
    }, 5000);

    const check = () => {
      const match = /"port"\s*:\s*(\d+)/.exec(readStdout());
      if (match !== null) {
        clearTimeout(timer);
        resolvePort(Number(match[1]));
      }
    };

    childProcess.stdout.on("data", check);
    childProcess.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited before listen (${code}): ${readStderr() || readStdout()}`));
    });
    check();
  });
}

function stopChild(childProcess) {
  return new Promise((resolveStop) => {
    if (childProcess.exitCode !== null) {
      resolveStop();
      return;
    }
    childProcess.once("exit", () => resolveStop());
    childProcess.kill("SIGTERM");
    setTimeout(() => {
      if (childProcess.exitCode === null) {
        childProcess.kill("SIGKILL");
      }
    }, 2000);
  });
}
