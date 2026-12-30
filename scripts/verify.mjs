import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: false,
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("npm", ["run", "check"]);

const healthModuleUrl = pathToFileURL(resolve("dist/health.js")).href;
const { health } = await import(healthModuleUrl);
const result = health();

if (result.status !== "ok") {
  console.error("health check failed", result);
  process.exit(1);
}

process.stdout.write(`verify ok: ${JSON.stringify(result)}\n`);
