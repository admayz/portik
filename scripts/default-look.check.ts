import assert from "node:assert";
import { fillDefaultLook } from "../src/defaultLook";

const store = (start: Record<string, string>) => {
  const data = new Map(Object.entries(start));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

const fresh = store({});
fillDefaultLook(fresh);
assert.equal(fresh.getItem("portik-dock-float-gap"), "16");
assert.equal(fresh.getItem("portik-theme-style"), "material");

const chosen = store({ "portik-dock-float-gap": "8", "portik-theme-mode": "light" });
fillDefaultLook(chosen);
assert.equal(chosen.getItem("portik-dock-float-gap"), "8");
assert.equal(chosen.getItem("portik-theme-mode"), "light");
assert.equal(chosen.getItem("portik-theme-style"), null);
assert.equal(chosen.getItem("portik-start-icon"), "windows");

console.log("default look ok");
