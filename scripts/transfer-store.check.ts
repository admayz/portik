import { deepStrictEqual as same } from "node:assert";
import { replaceStore, snapshot } from "../src/settings/transferStore";

const map = new Map(Object.entries({
  "portik-scale": "1", "portik-old": "x", "portik-has-battery": "true", "portik-widget-note-1": "not", "shot-color": "red", "portik-shelf-items": "[]",
}));
const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };

same(snapshot(store, [...map.keys()]), { "portik-scale": "1", "portik-old": "x", "portik-widget-note-1": "not" });

replaceStore(store, [...map.keys()],
  { "portik-scale": "1.1", "portik-widget-note-1": "yeni", "portik-weather-city": "Ankara", "portik-focus": "1", evil: "1" },
  { "portik-scale": "1.2", "portik-weather-city": null, "portik-list": [1], "portik-first-run": "done" });
same(Object.fromEntries(map), {
  "portik-scale": "1.2", "portik-has-battery": "true", "portik-widget-note-1": "yeni", "shot-color": "red", "portik-shelf-items": "[]", "portik-list": "[1]",
});
console.log("transfer-store ok");
