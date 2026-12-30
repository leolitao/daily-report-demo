import { access, readFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const STATIC_FILES: Record<string, { fileName: string; contentType: string }> = {
  "/": { fileName: "index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { fileName: "index.html", contentType: "text/html; charset=utf-8" },
  "/app.js": { fileName: "app.js", contentType: "text/javascript; charset=utf-8" },
  "/styles.css": { fileName: "styles.css", contentType: "text/css; charset=utf-8" },
};

export type StaticAsset = {
  body: Buffer;
  contentType: string;
};

export function resolvePublicDir(metaUrl: string = import.meta.url): string {
  const moduleDir = dirname(fileURLToPath(metaUrl));
  return resolve(moduleDir, "..", "public");
}

export async function loadStaticAsset(
  pathname: string,
  publicDir: string = resolvePublicDir(),
): Promise<StaticAsset | null> {
  const decoded = decodePath(pathname);
  if (decoded === null || decoded.includes("\0") || decoded.includes("..")) {
    return null;
  }

  const entry = STATIC_FILES[decoded];
  if (entry === undefined) {
    return null;
  }

  const filePath = resolve(publicDir, entry.fileName);
  if (!isInsideDir(publicDir, filePath)) {
    return null;
  }

  try {
    await access(filePath);
    const body = await readFile(filePath);
    return { body, contentType: entry.contentType };
  } catch {
    return null;
  }
}

function decodePath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

function isInsideDir(dir: string, filePath: string): boolean {
  const rel = relative(dir, filePath);
  return rel.length > 0 && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel);
}
