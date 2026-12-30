// bun scripts/lite.check.ts
import { isLite, liteHides, parseLiteOff, LITE_KEY, LITE_OFF_KEY } from "../src/lite";
const ok = (fine: unknown, what: string) => { if (!fine) throw new Error(what); };

const store = (values: Record<string, string>) => ({ getItem: (key: string) => values[key] ?? null });

ok(!isLite(store({})), "off until asked for");
ok(!liteHides("bars", store({ [LITE_OFF_KEY]: '["bars"]' })), "choices count for nothing while the mode is off");
ok(liteHides("bars", store({ [LITE_KEY]: "true" })), "bars go by default");
ok(!liteHides("widgets", store({ [LITE_KEY]: "true" })), "widgets stay by default");
ok(!liteHides("bars", store({ [LITE_KEY]: "true", [LITE_OFF_KEY]: "[]" })), "an empty list is a choice");
ok(parseLiteOff('["widgets","nope"]').join() === "widgets", "unknown names are dropped");
ok(parseLiteOff(["meters"]).join() === "meters", "settings.json may hold a list");
ok(parseLiteOff("broken").length === 3, "a broken value falls back");
console.log("lite ok");
