// bun scripts/guide.check.ts
import { readFileSync } from "node:fs";
import { GUIDE, searchGuide } from "../src/settings/guide";
const ok = (fine: unknown, what: string) => { if (!fine) throw new Error(what); };

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tools = read("src/settings/ToolsTab.tsx");
const look = read("src/settings/GuideTab.tsx");
const shown = GUIDE.flatMap((t) => t.keys ?? []);
for (const topic of GUIDE) {
  ok(new RegExp(`^  ${topic.id}: \\[`, "m").test(look), `${topic.id}: no icon`);
  for (const key of topic.keys ?? []) ok(tools.includes(`key: "${key}"`), `${topic.id}: no tool with the shortcut ${key}`);
  for (const { name, text } of topic.items) for (const s of [...name, ...text]) ok(s.trim() && s.split("`").length % 2, `${topic.id} › ${name[1]}: empty text or an unclosed key`);
}
ok(new Set(GUIDE.map((t) => t.id)).size === GUIDE.length, "a topic is there twice");
// Every tool with a shortcut is explained somewhere.
for (const [, key] of tools.matchAll(/ key: "(portik-[a-z-]+)"/g)) ok(shown.includes(key), `the guide does not explain ${key}`);

ok(searchGuide("", 0) === GUIDE, "an empty search shows everything");
ok(searchGuide("TORRENT", 1).some((t) => t.id === "downloads"), "search ignores case");
ok(searchGuide("ışık yok böyle", 0).length === 0, "nothing found");
ok(searchGuide("İNDİRMELER sha-256", 0)[0]?.items.length === 1, "every word has to match");
console.log("guide ok");
