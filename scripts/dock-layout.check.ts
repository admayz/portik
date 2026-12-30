import assert from "node:assert";
import { defaultDockLayout, isDefaultDockLayout, moveApps, parseDockLayout, parseDockWidth, placePart, zoneOf } from "../src/dockLayout";
import { DEFAULT_PANEL_ORDER, parseHiddenPanels, parsePanelOrder } from "../src/panelOrder";

const usual = defaultDockLayout();
for (const raw of [null, undefined, "", "null", "[]", "not json", "3", "{}"]) assert.deepEqual(parseDockLayout(raw), usual, `unusable: ${raw}`);
assert.deepEqual(parseDockLayout(JSON.stringify(usual)), usual);

// Hiding the weather and the power button survives a save.
const less = placePart(placePart(usual, "weather", "off"), "power", "off");
assert.deepEqual(parseDockLayout(JSON.stringify(less)).left, ["desktops"]);
assert.deepEqual(parseDockLayout(JSON.stringify(less)).off, ["weather", "power"]);

// Unknown, doubled and missing parts; the apps can't be taken out.
const odd = parseDockLayout(JSON.stringify({ left: ["clock", "clock", "nonsense"], middle: "x", right: ["clock"], off: ["apps", "tools"] }));
assert.deepEqual([...odd.left, ...odd.middle, ...odd.right, ...odd.off].sort(), Object.values(usual).flat().sort(), "every part exactly once");
assert.equal(zoneOf(odd, "clock"), "left");
assert.equal(zoneOf(odd, "apps"), "middle");
assert.deepEqual(odd.off, ["tools"]);

// A part added later goes after the one it usually follows, wherever the others are.
const { right, ...rest } = usual;
assert.deepEqual(parseDockLayout(JSON.stringify({ ...rest, right: right.filter((id) => id !== "status") })).right, right);

// Icons to the left end and back.
const left = moveApps(usual, "left");
assert.equal(left.left[0], "start");
assert.deepEqual(left.middle, []);
assert.deepEqual(left.right.slice(0, 4), ["power", "weather", "desktops", "tools"]);
assert.ok(isDefaultDockLayout(moveApps(left, "middle")));
assert.equal(moveApps(usual, "middle"), usual);

assert.deepEqual(placePart(usual, "clock", "right", 0).right[0], "clock");
assert.equal(parseDockWidth("full"), "full");
assert.equal(parseDockWidth("huge"), "auto");

// An order saved before Ask and Translate could be moved keeps them at the end, where they were.
assert.deepEqual(parsePanelOrder('["music","status"]')!.slice(-2), ["ask", "translate"]);
assert.equal(parsePanelOrder(""), null);
assert.equal(DEFAULT_PANEL_ORDER.length, new Set(DEFAULT_PANEL_ORDER).size);
assert.deepEqual(parseHiddenPanels('["ask","nonsense","system"]'), ["system", "ask"]);
assert.deepEqual(parseHiddenPanels("x"), []);
console.log("dock layout: ok");
