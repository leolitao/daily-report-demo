import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export type HealthStatus = {
  status: "ok";
};

export function health(): HealthStatus {
  return { status: "ok" };
}

export function isDirectRun(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }

  return metaUrl === pathToFileURL(resolve(entry)).href;
}

if (isDirectRun(import.meta.url)) {
  const result = health();
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
