// Writes the notes of one version as Markdown, from src/changelog.json: node scripts/release-notes.mjs 1.15.0 notes.md
import { readFileSync, writeFileSync } from "node:fs";

const [version, out] = process.argv.slice(2);
const entry = JSON.parse(readFileSync(new URL("../src/changelog.json", import.meta.url), "utf8")).find((e) => e.version === version);
if (!entry || !out) {
  console.error(entry ? "Usage: node scripts/release-notes.mjs <version> <file>" : `src/changelog.json has nothing about ${version}.`);
  process.exit(1);
}

const list = (title, lines) => (lines.length ? `### ${title}\n\n${lines.map((l) => `- ${l}`).join("\n")}\n\n` : "");
writeFileSync(
  out,
  list("Yenilikler", entry.tr.added) + list("Düzeltilen hatalar", entry.tr.fixed) + "---\n\n" +
    list("What's new", entry.en.added) + list("Bug fixes", entry.en.fixed)
);
