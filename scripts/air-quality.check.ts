// bun scripts/air-quality.check.ts
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { parseAir } from "../src/hooks/useAirQuality";

const at = (european_aqi: unknown, pm2_5: unknown = 7.6) => parseAir({ current: { european_aqi, pm2_5 } });
const messages = JSON.parse(readFileSync(new URL("../src/locales/en.json", import.meta.url), "utf8"));
for (const [aqi, level] of [[0, "good"], [20, "good"], [21, "fair"], [40, "fair"], [60, "moderate"], [61, "poor"], [100, "veryPoor"], [101, "extremelyPoor"], [340, "extremelyPoor"]] as const) {
  assert.equal(at(aqi)?.label, `air.${level}`, `${aqi}`);
  assert.ok(messages[`air.${level}`], `no text for ${level}`);
}
assert.equal(at(30)?.pm25, 8);
assert.equal(at(30, null)?.pm25, null);
assert.equal(at(null), null);
assert.equal(parseAir(null), null);
console.log("air quality ok");
