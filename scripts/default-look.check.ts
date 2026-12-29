import assert from "node:assert";
import { dockGap, fillDefaultLook, moveToNewLook } from "../src/defaultLook";

const store = (start: Record<string, string>) => {
  const data = new Map(Object.entries(start));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

const fresh = store({});
fillDefaultLook(fresh);
assert.equal(fresh.getItem("portik-dock-float-gap"), "16");
assert.equal(fresh.getItem("portik-theme-style"), "material");
assert.equal(fresh.getItem("portik-theme-mode"), "coast");

const OLD = {
  "portik-theme-style": "material", "portik-theme-mode": "custom", "portik-theme-color": "#8e8e93", "portik-theme-brightness": "0.09",
  "portik-theme-saturation": "0.04", "portik-theme-opacity": "0.9", "portik-theme-accent": "custom", "portik-theme-accent-color": "#0a84ff",
};
const untouched = store(OLD);
assert.equal(moveToNewLook(untouched, { "portik-dock-float-gap": "8", "portik-theme-mode": null }), true);
assert.equal(untouched.getItem("portik-theme-mode"), "coast");
assert.equal(moveToNewLook(untouched, {}), false);
const graphite = store(OLD);
assert.equal(moveToNewLook(graphite, { "portik-theme-mode": "custom" }), false, "picked in Settings, though equal to the old default");
const recoloured = store({ ...OLD, "portik-theme-accent-color": "#ff0000" });
assert.equal(moveToNewLook(recoloured, {}), false);
assert.equal(recoloured.getItem("portik-theme-mode"), "custom");

const chosen = store({ "portik-dock-float-gap": "8", "portik-theme-mode": "light" });
fillDefaultLook(chosen);
assert.equal(chosen.getItem("portik-dock-float-gap"), "8");
assert.equal(chosen.getItem("portik-theme-mode"), "light");
assert.equal(chosen.getItem("portik-theme-style"), null);
assert.equal(chosen.getItem("portik-start-icon"), "windows");

const bare = (start: Record<string, string>) => {
  const old = store(start);
  fillDefaultLook(old);
  return old.getItem("portik-dock-icons-bare");
};
assert.equal(bare({}), "true");
assert.equal(bare({ "portik-dock-icon-only": "false", "portik-theme-style": "material" }), "true");
assert.equal(bare({ "portik-dock-icon-only": "false", "portik-theme-style": "frosted" }), "false");
for (const plain of ["portik-legacy-mode", "portik-theme-winter"]) {
  assert.equal(bare({ "portik-dock-icon-only": "false", "portik-theme-style": "frosted", [plain]: "true" }), "true");
}
assert.equal(bare({ "portik-dock-icon-only": "true", "portik-theme-style": "liquid" }), "true");
assert.equal(bare({ "portik-dock-icons-bare": "false" }), "false");

assert.equal(dockGap("0"), 16);
assert.equal(dockGap(null), 16);
assert.equal(dockGap("28"), 28);

console.log("default look ok");
