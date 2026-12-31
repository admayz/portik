import { strict as assert } from "node:assert";
import { parsePrice } from "../src/marketNumbers.ts";

assert.equal(parsePrice("4.250,50", true), 4250.5);
assert.equal(parsePrice("4250.5", true), 4250.5);
assert.equal(parsePrice("4.250", true), 4250);
assert.equal(parsePrice("1.234.567", true), 1234567);
assert.equal(parsePrice("0,000123", true), 0.000123);
assert.equal(parsePrice("$4,250.50", false), 4250.5);
assert.equal(parsePrice("4250,5", false), 4250.5);
assert.equal(parsePrice("90,000", false), 90000);
for (const bad of ["", "0", "-5", "abc", "1,2,3"]) assert.equal(parsePrice(bad, true), null, bad);
console.log("markets ok");
