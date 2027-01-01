// bun scripts/modes.check.ts
import { APPS_MAX, MODES_MAX, parseModes, summary } from "../src/modes";
const ok = (fine: unknown, what: string) => { if (!fine) throw new Error(what); };

ok(!parseModes(null).length && !parseModes("broken").length && !parseModes("{}").length, "a broken value is an empty list");
ok(!parseModes('[null,5,{"name":"no id"}]').length, "broken modes are left out");

const [empty] = parseModes('[{"id":"a"}]');
ok(empty.name === "Mod" && empty.icon === "work" && !empty.apps.length && empty.shortcut === "", "defaults");
ok(empty.layout === null && empty.volume === null && empty.output === null && empty.focus === null, "everything is left as it is");
ok(summary(empty) === "Henüz bir şey seçilmedi", "an empty mode says so");

const app = { path: "C:\\x\\Code.exe" };
const [full] = parseModes(JSON.stringify([{
  id: "b", name: ` ${"a".repeat(50)}`, icon: "rocket", apps: [app, { name: "no path" }, ...Array(30).fill(app)],
  layout: "Kod", volume: 140.6, output: { id: "{1}", name: "Kulaklık" }, focus: true, shortcut: "Ctrl+Alt+1",
}]));
ok(full.name.length === 40 && full.icon === "work" && full.volume === 100, "bad values are brought into range");
ok(full.apps.length === APPS_MAX && full.apps[0].name === "Code.exe" && full.apps[0].args === null, "programs");
ok(summary(full) === "20 program açar · düzen: Kod · ses %100 · çıkış: Kulaklık · odak açık", "summary");
ok(parseModes('[{"id":"c","output":{"id":""},"focus":"yes","volume":"40"}]')[0].output === null, "an output needs an id");
ok(parseModes(JSON.stringify(Array(20).fill({ id: "d" }))).length === MODES_MAX, "at most twelve");

console.log("modes ok");
