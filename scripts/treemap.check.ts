// bun scripts/treemap.check.ts
import { squarify, type Rect } from "../src/treemap";
const ok = (fine: unknown, what: string) => { if (!fine) throw new Error(what); };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

function check(values: number[], w: number, h: number) {
  const rects = squarify(values, w, h), total = values.reduce((a, b) => a + b, 0);
  ok(rects.length === values.length, "one rectangle for each value");
  rects.forEach((r, i) => {
    ok(r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= w + 1e-6 && r.y + r.h <= h + 1e-6, `cell ${i} is outside`);
    ok(near((r.w * r.h) / (w * h), values[i] / total), `cell ${i} has the wrong area`);
  });
  const over = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6;
  ok(rects.every((a, i) => rects.slice(i + 1).every((b) => !over(a, b))), "cells overlap");
  return rects;
}

// The example of the paper: no cell gets long and thin.
ok(check([6, 6, 4, 3, 2, 2, 1], 600, 400).every((r) => Math.max(r.w / r.h, r.h / r.w) < 3), "cells are not squarish");
check([1], 300, 200);
check([1000, 1, 1, 1], 300, 500);
check(Array.from({ length: 25 }, (_, i) => 1e9 / (i + 1)), 640, 340);
ok(squarify([], 100, 100).length === 0, "nothing to draw");
ok(squarify([1, 2], 0, 100).every((r) => r.w === 0 && r.h === 0), "no room");
console.log("treemap ok");
