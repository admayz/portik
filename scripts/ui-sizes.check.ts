// bun scripts/ui-sizes.check.ts
// A page that uses the shared corners and text sizes (--ui-…) has to load ui.css, or it silently loses both.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
const root = resolve(import.meta.dir, "..");

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** The file and everything of ours it imports. */
function loaded(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, path] of readFileSync(file, "utf8").matchAll(/(?:\bfrom|\bimport|import\()\s*["'](\.[^"']+)["']/g)) {
    const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => resolve(dirname(file), path) + end).find(isFile);
    if (found && /\.(tsx?|css)$/.test(found)) loaded(found, seen);
  }
  return seen;
}

const pages = readdirSync(root).filter((name) => name.endsWith(".html"));
for (const page of pages) {
  const entry = readFileSync(resolve(root, page), "utf8").match(/src="\/(src\/[^"]+)"/)?.[1];
  if (!entry) throw new Error(`${page}: no script found`);
  const files = [...loaded(resolve(root, entry))];
  const user = files.find((file) => !file.endsWith("ui.css") && readFileSync(file, "utf8").includes("var(--ui-"));
  if (user && !files.includes(resolve(root, "src/ui.css"))) throw new Error(`${page}: ${user.slice(root.length + 1)} uses --ui- sizes, but nothing loads ui.css`);
}
console.log(`ui sizes ok (${pages.length} pages)`);
