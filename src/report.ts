import { isValidDateString } from "./date.js";

export type DailyReport = {
  member: string;
  date: string;
  completed: string;
  planned: string;
  blockers: string;
  hasBlocker: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ReportInput = {
  member: string;
  date: string;
  completed: string;
  planned: string;
  blockers: string;
};

export type ReportQuery = {
  date?: string;
  member?: string;
  hasBlocker?: boolean;
};

export class InputError extends Error {
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

export function hasBlockerFrom(blockers: string): boolean {
  return blockers.trim().length > 0;
}

export function parseReportInput(body: unknown): ReportInput {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new InputError("body must be a JSON object");
  }

  const record = body as Record<string, unknown>;
  return {
    member: requireNonEmptyString(record["member"], "member"),
    date: requireDate(record["date"], "date"),
    completed: requireNonEmptyString(record["completed"], "completed"),
    planned: requireNonEmptyString(record["planned"], "planned"),
    blockers: optionalString(record["blockers"], "blockers"),
  };
}

export function parseReportQuery(params: URLSearchParams): ReportQuery {
  const query: ReportQuery = {};

  const date = params.get("date");
  if (date !== null) {
    query.date = requireDate(date, "date");
  }

  const member = params.get("member");
  if (member !== null) {
    query.member = requireNonEmptyString(member, "member");
  }

  const hasBlocker = params.get("hasBlocker");
  if (hasBlocker !== null) {
    if (hasBlocker === "true") {
      query.hasBlocker = true;
    } else if (hasBlocker === "false") {
      query.hasBlocker = false;
    } else {
      throw new InputError("hasBlocker must be true or false");
    }
  }

  return query;
}

export function requireDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !isValidDateString(value)) {
    throw new InputError(`${field} must be a real YYYY-MM-DD date`);
  }
  return value;
}

export function compareReports(a: DailyReport, b: DailyReport): number {
  return (
    a.date.localeCompare(b.date) ||
    a.member.localeCompare(b.member) ||
    a.createdAt.localeCompare(b.createdAt)
  );
}

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new InputError(`${field} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new InputError(`${field} must be a non-empty string`);
  }
  return trimmed;
}

function optionalString(value: unknown, field: string): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value !== "string") {
    throw new InputError(`${field} must be a string`);
  }
  return value.trim();
}
