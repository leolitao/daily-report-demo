import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { health } from "./health.js";
import { isDirectRun } from "./health.js";
import {
  InputError,
  parseReportInput,
  parseReportQuery,
  requireDate,
} from "./report.js";
import { loadStaticAsset, resolvePublicDir } from "./static.js";
import { ReportStore, resolveDataFile } from "./store.js";
import { renderDailySummary } from "./summary.js";

const MAX_BODY_BYTES = 1_000_000;

export type StartServerOptions = {
  dataFile?: string;
  port?: number;
  host?: string;
};

export type DailyReportServer = {
  server: Server;
  port: number;
  host: string;
  dataFile: string;
  close: () => Promise<void>;
};

export async function startDailyReportServer(
  options: StartServerOptions = {},
): Promise<DailyReportServer> {
  const dataFile = resolveDataFile(options.dataFile);
  const store = new ReportStore(dataFile);
  const publicDir = resolvePublicDir(import.meta.url);
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? readPortFromEnv();

  const server = createServer((req, res) => {
    void handleRequest(store, publicDir, req, res);
  });

  await listen(server, requestedPort, host);
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("failed to bind HTTP server");
  }

  return {
    server,
    port: address.port,
    host,
    dataFile,
    close: () => closeServer(server),
  };
}

async function handleRequest(
  store: ReportStore,
  publicDir: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const method = req.method ?? "GET";
    const rawPath = pathnameFromRequest(req.url);
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;

    if (method === "GET" && path === "/health") {
      sendJson(res, 200, health());
      return;
    }

    if ((method === "POST" || method === "PUT") && path === "/api/reports") {
      const body = await readJsonBody(req);
      const input = parseReportInput(body);
      const result = await store.upsert(input);
      sendJson(res, result.created ? 201 : 200, result.report);
      return;
    }

    if (method === "GET" && path === "/api/reports") {
      const query = parseReportQuery(url.searchParams);
      const reports = await store.list(query);
      sendJson(res, 200, { reports });
      return;
    }

    if (method === "GET" && path === "/api/reports/summary") {
      const dateParam = url.searchParams.get("date");
      if (dateParam === null) {
        throw new InputError("date is required");
      }
      const date = requireDate(dateParam, "date");
      const reports = await store.list({ date });
      sendText(res, 200, renderDailySummary(date, reports), "text/markdown; charset=utf-8");
      return;
    }

    if (method === "GET") {
      const asset = await loadStaticAsset(rawPath, publicDir);
      if (asset !== null) {
        sendBuffer(res, 200, asset.body, asset.contentType);
        return;
      }
    }

    sendJson(res, 404, { error: "not found" });
  } catch (error) {
    if (error instanceof InputError) {
      sendJson(res, 400, { error: error.message });
      return;
    }
    sendJson(res, 500, { error: "internal server error" });
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req);
  if (raw.trim().length === 0) {
    throw new InputError("invalid JSON");
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new InputError("invalid JSON");
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      throw new InputError("request body too large");
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  sendText(res, status, `${JSON.stringify(body)}\n`, "application/json; charset=utf-8");
}

function sendText(
  res: ServerResponse,
  status: number,
  body: string,
  contentType: string,
): void {
  sendBuffer(res, status, Buffer.from(body, "utf8"), contentType);
}

function sendBuffer(
  res: ServerResponse,
  status: number,
  body: Buffer,
  contentType: string,
): void {
  res.writeHead(status, {
    "content-type": contentType,
    "content-length": body.byteLength,
  });
  res.end(body);
}

function pathnameFromRequest(rawUrl: string | undefined): string {
  const value = rawUrl ?? "/";
  const queryIndex = value.indexOf("?");
  const path = queryIndex === -1 ? value : value.slice(0, queryIndex);
  return path.length > 0 ? path : "/";
}

function readPortFromEnv(): number {
  const raw = process.env["PORT"];
  if (raw === undefined || raw.trim().length === 0) {
    return 3000;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT must be an integer between 0 and 65535");
  }
  return port;
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

if (isDirectRun(import.meta.url)) {
  const started = await startDailyReportServer({
    host: process.env["HOST"] ?? "127.0.0.1",
  });
  process.stdout.write(
    `${JSON.stringify({ listening: true, port: started.port, dataFile: started.dataFile })}\n`,
  );
}
