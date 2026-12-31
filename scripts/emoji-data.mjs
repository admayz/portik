// Writes src/emojiData.json: the emoji list of emojibase (MIT) with the Turkish names of Unicode CLDR.
// Run after a new Emoji release:
//   mkdir /tmp/emoji && cd /tmp/emoji && npm pack emojibase-data cldr-annotations-full cldr-annotations-derived-full
//   for f in *.tgz; do mkdir "${f%.tgz}" && tar xzf "$f" -C "${f%.tgz}"; done
//   node scripts/emoji-data.mjs /tmp/emoji
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const from = process.argv[2];
const read = (pack, path) => {
  const dir = readdirSync(from).find((n) => new RegExp(`^${pack}-\\d[\\d.]*$`).test(n));
  return JSON.parse(readFileSync(`${from}/${dir}/package/${path}`, "utf8"));
};
const tr = {
  ...read("cldr-annotations-full", "annotations/tr/annotations.json").annotations.annotations,
  ...read("cldr-annotations-derived-full", "annotationsDerived/tr/annotations.json").annotationsDerived.annotations,
};
// Newer than this, Windows has no picture for it.
const NEWEST = 15.1;
// Emojibase's groups in the order of the picker's tabs; 2 is the loose skin tones and hair pieces.
const GROUPS = [0, 1, 3, 4, 5, 6, 7, 8, 9];

const all = read("emojibase-data", "en/data.json").filter((e) => e.version <= NEWEST).sort((a, b) => a.order - b.order);
const groups = GROUPS.map((group) => all.filter((e) => e.group === group).map((e) => {
  const word = tr[e.emoji] ?? tr[e.emoji.replace(/\uFE0F/g, "")];
  if (!word) throw new Error(`no Turkish name for ${e.emoji}`);
  const name = word.tts[0];
  const words = [...new Set([...(word.default ?? []), ...(e.tags ?? [])])].join(" ");
  // The five plain skin tones; pairs of two different tones are left out.
  const tones = (e.skins ?? []).filter((s) => typeof s.tone === "number" && s.version <= NEWEST).sort((a, b) => a.tone - b.tone);
  // The tones of an old emoji can be much newer than it (🤝), so their release is kept beside them.
  const since = Math.max(...tones.map((s) => s.version));
  return [e.emoji, name, e.label, words, e.version, ...(tones.length === 5 ? [tones.map((s) => s.emoji), ...(since > e.version ? [since] : [])] : [])];
}));
writeFileSync(new URL("../src/emojiData.json", import.meta.url), JSON.stringify(groups).replace(/\],\[/g, "],\n[") + "\n");
console.log(groups.map((g) => g.length).join(" "));
