export type HealthStatus = {
  status: "ok";
};

export function health(): HealthStatus {
  return { status: "ok" };
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }

  return import.meta.url === new URL(entry, "file://").href;
}

if (isDirectRun()) {
  const result = health();
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
