import assert from "node:assert";
import { readFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const changelog = read("src/changelog.json");
const { version } = read("package.json");

assert.strictEqual(changelog[0]?.version, version, `src/changelog.json must start with what is new in ${version}`);
assert.strictEqual(new Set(changelog.map((e) => e.version)).size, changelog.length, "a version is listed twice");
for (const e of changelog) {
  assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/, `${e.version}: date`);
  assert.ok(e.tr.added.length + e.tr.fixed.length > 0, `${e.version}: empty`);
  for (const kind of ["added", "fixed"]) assert.strictEqual(e.tr[kind].length, e.en[kind].length, `${e.version}: "${kind}" differs between tr and en`);
}
