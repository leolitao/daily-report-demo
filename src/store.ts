import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  compareReports,
  hasBlockerFrom,
  type DailyReport,
  type ReportInput,
  type ReportQuery,
} from "./report.js";

type StoreFile = {
  reports: DailyReport[];
};

export class ReportStore {
  readonly dataFile: string;
  #queue: Promise<void> = Promise.resolve();

  constructor(dataFile: string) {
    this.dataFile = dataFile;
  }

  async list(query: ReportQuery = {}): Promise<DailyReport[]> {
    const reports = await this.#readReports();
    return reports
      .filter((report) => matchesQuery(report, query))
      .sort(compareReports);
  }

  async upsert(input: ReportInput, now: Date = new Date()): Promise<{
    report: DailyReport;
    created: boolean;
  }> {
    return this.#enqueue(async () => {
      const reports = await this.#readReports();
      const timestamp = now.toISOString();
      const index = reports.findIndex(
        (report) => report.member === input.member && report.date === input.date,
      );
      const blockers = input.blockers.trim();
      const next: DailyReport = {
        member: input.member,
        date: input.date,
        completed: input.completed,
        planned: input.planned,
        blockers,
        hasBlocker: hasBlockerFrom(blockers),
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      let created = true;
      if (index >= 0) {
        const existing = reports[index];
        if (existing === undefined) {
          throw new Error("store index missing");
        }
        next.createdAt = existing.createdAt;
        reports[index] = next;
        created = false;
      } else {
        reports.push(next);
      }

      await this.#writeReports(reports);
      return { report: next, created };
    });
  }

  #enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(work, work);
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async #readReports(): Promise<DailyReport[]> {
    try {
      const raw = await readFile(this.dataFile, "utf8");
      const parsed: unknown = JSON.parse(raw);
      return normalizeStore(parsed);
    } catch (error) {
      if (isNotFound(error)) {
        return [];
      }
      throw error;
    }
  }

  async #writeReports(reports: DailyReport[]): Promise<void> {
    await mkdir(dirname(this.dataFile), { recursive: true });
    const payload: StoreFile = {
      reports: [...reports].sort(compareReports),
    };
    const tempFile = `${this.dataFile}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    await rename(tempFile, this.dataFile);
  }
}

export function resolveDataFile(explicit?: string): string {
  if (explicit !== undefined && explicit.trim().length > 0) {
    return explicit;
  }
  const fromEnv = process.env["DAILY_REPORT_DATA_FILE"];
  if (fromEnv !== undefined && fromEnv.trim().length > 0) {
    return fromEnv;
  }
  return "data/reports.json";
}

function matchesQuery(report: DailyReport, query: ReportQuery): boolean {
  if (query.date !== undefined && report.date !== query.date) {
    return false;
  }
  if (query.member !== undefined && report.member !== query.member) {
    return false;
  }
  if (query.hasBlocker !== undefined && report.hasBlocker !== query.hasBlocker) {
    return false;
  }
  return true;
}

function normalizeStore(parsed: unknown): DailyReport[] {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("invalid store file");
  }
  const reports = (parsed as { reports?: unknown }).reports;
  if (!Array.isArray(reports)) {
    throw new Error("invalid store file");
  }
  return reports.map((item, index) => normalizeReport(item, index));
}

function normalizeReport(item: unknown, index: number): DailyReport {
  if (item === null || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`invalid report at index ${index}`);
  }
  const record = item as Record<string, unknown>;
  const blockers = typeof record["blockers"] === "string" ? record["blockers"] : "";
  return {
    member: String(record["member"] ?? ""),
    date: String(record["date"] ?? ""),
    completed: String(record["completed"] ?? ""),
    planned: String(record["planned"] ?? ""),
    blockers,
    hasBlocker: hasBlockerFrom(blockers),
    createdAt: String(record["createdAt"] ?? ""),
    updatedAt: String(record["updatedAt"] ?? ""),
  };
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
