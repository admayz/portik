// bun scripts/emoji.check.ts
import { EMOJI, SYMBOLS, fold, search } from "../src/emoji";
const ok = (fine: unknown, what: string) => { if (!fine) throw new Error(what); };

const all = [...EMOJI.flat(), ...SYMBOLS];
ok(EMOJI.length === 9 && EMOJI.every((group) => group.length > 50), "nine full groups");
ok(all.every((p) => p.char && p.tr && p.en), "every sign has a character and both names");
ok(new Set(all.map((p) => `${p.char} ${p.en}`)).size === all.length, "a sign is there twice");
ok(EMOJI.flat().every((p) => !p.skins || p.skins.length === 5), "five skin tones or none");

const first = (q: string) => search(all, q)[0]?.char;
ok(fold("GÜLEN İŞARET ışık") === "gulen isaret isik", "Turkish letters fold");
ok(first("kırmızı kalp") === "❤️", `kırmızı kalp: ${first("kırmızı kalp")}`);
ok(first("red heart") === "❤️", "English names too");
ok(first("türk lirası") === "₺" && first("turk lirasi") === "₺", "symbols, with and without Turkish letters");
ok(search(all, "ok").slice(0, 4).map((p) => p.char).join("") === "→←↑↓", "ok leads with the arrows");
ok(first("kalp") === "❤️" && first("heart") === "❤️", "kalp leads with the red heart");
ok(search(all, "gulen").length > 5, "a word finds several faces");
ok(first("€") === "€", "a sign finds itself");
ok(first("e-posta") && first("upside-down") === "🙃", "punctuation in the query");
ok(search(all, "  ").length === 0 && search(all, "qqqqzz").length === 0, "nothing for nothing");
ok(search(all, "a").length <= 160, "results are capped");
console.log(`emoji ok (${EMOJI.flat().length} emoji, ${SYMBOLS.length} symbols)`);
