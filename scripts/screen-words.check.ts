// bun scripts/screen-words.check.ts
// Every Turkish line of uiEnglish.ts has its words in each language, and no language file is behind en.json.
import assert from "node:assert";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const lines = read("uiEnglish.ts").split("const PAIRS = `")[1].split("`;")[0].split("\n").filter((line) => line.includes(" ~ "));
const keys = new Set(lines.map((line) => line.slice(0, line.indexOf(" ~ "))));
const parts = (text: string) => text.split("{}").length;

for (const lang of ["de", "es", "fr", "pl", "ar", "zh"]) {
  const words: Record<string, string> = JSON.parse(read(`locales/screens/${lang}.json`));
  for (const key of keys) {
    assert.ok(words[key], `locales/screens/${lang}.json has no line for: ${key}`);
    assert.equal(parts(words[key]), parts(key), `${lang}: the {} parts differ in: ${key}`);
  }
  for (const key of Object.keys(words)) assert.ok(keys.has(key), `locales/screens/${lang}.json: uiEnglish.ts no longer has: ${key}`);
}

const en = Object.keys(JSON.parse(read("locales/en.json")));
for (const lang of ["tr", "de", "es", "fr", "pl", "ar", "zh"]) {
  const words = JSON.parse(read(`locales/${lang}.json`));
  assert.deepEqual(en.filter((key) => !(key in words)), [], `locales/${lang}.json is missing keys`);
}
console.log("screen words ok");
