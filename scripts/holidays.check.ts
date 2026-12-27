// bun scripts/holidays.check.ts
import assert from "node:assert";
import { feastDays, FIXED } from "../src/holidayDates";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hijri = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric" });

for (let year = 2025; year <= 2030; year++) {
  const days = feastDays(year);
  assert.equal(days.length, 9, `${year}: 3 and 4 days, each with its eve`);
  for (const [i, wanted] of [[1, "10/1"], [5, "12/10"]] as const) {
    assert.ok(hijri.format(days[i][0]).startsWith(wanted), `${year}: ${iso(days[i][0])} is ${hijri.format(days[i][0])}, not ${wanted}`);
  }
}
assert.equal(iso(feastDays(2027)[1][0]), "2027-03-09");
assert.equal(iso(feastDays(2027)[8][0]), "2027-05-19");
assert.equal(feastDays(2040).length, 0);
assert.equal(new Set(FIXED.map(([m, d]) => `${m}-${d}`)).size, 8);
console.log("holidays ok");
