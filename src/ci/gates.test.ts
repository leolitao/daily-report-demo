import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

describe("CI gates", () => {
  it("keeps npm run check wired to lint, typecheck, test, and build", () => {
    const pkg = JSON.parse(readFileSync(resolve(repoRoot, "package.json"), "utf8")) as {
      scripts?: { check?: string };
    };
    const check = pkg.scripts?.check ?? "";
    expect(check).toContain("npm run lint");
    expect(check).toContain("npm run typecheck");
    expect(check).toContain("npm run test");
    expect(check).toContain("npm run build");
  });

  it("keeps the CI job name and npm run check step", () => {
    const workflow = readFileSync(resolve(repoRoot, ".github/workflows/ci.yml"), "utf8");
    expect(workflow).toMatch(/^\s*name:\s*lint, typecheck, and test\s*$/m);
    expect(workflow).toContain("npm run check");
  });
});
