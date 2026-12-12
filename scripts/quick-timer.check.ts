import assert from "node:assert";
import { left, parseTimer } from "../src/quickTimer";

const now = new Date(2026, 0, 1, 12, 0, 0).getTime();
const after = (input: string) => { const t = parseTimer(input, now); return t && [(t.at - now) / 1000, t.label]; };

assert.deepStrictEqual(after("10 dk çay"), [600, "çay"]);
assert.deepStrictEqual(after("1 saat 30 dk mola ver"), [5400, "mola ver"]);
assert.deepStrictEqual(after("45sn"), [45, ""]);
assert.deepStrictEqual(after("hatırlat 1,5 sa fırın"), [5400, "fırın"]);
assert.deepStrictEqual(after("17:30 toplantı"), [19800, "toplantı"]);
assert.deepStrictEqual(after("09:00"), [21 * 3600, ""]); // already past: tomorrow
for (const not of ["100 dolar", "10 km mil", "5+3", "17.30", "dk", "10 dkk", "25:00"]) assert.strictEqual(parseTimer(not, now), null, not);
assert.strictEqual(left(249_000), "4:09");
assert.strictEqual(left(3_900_000), "1:05:00");
console.log("quick timer ok");
