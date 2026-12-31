export type Rect = { x: number; y: number; w: number; h: number };

/** Squarified treemap: one rectangle for each value (biggest first, all above zero), areas in proportion. */
export function squarify(values: number[], width: number, height: number): Rect[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (!(total > 0) || width <= 0 || height <= 0) return values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const areas = values.map((v) => (v * width * height) / total);
  const out: Rect[] = [];
  let x = 0, y = 0, w = width, h = height, i = 0;
  while (i < areas.length) {
    // A strip along the shorter side takes cells for as long as its least square one gets no worse.
    const side = Math.min(w, h);
    let sum = 0, end = i, best = Infinity;
    while (end < areas.length) {
      const next = sum + areas[end];
      const worst = Math.max((side * side * areas[i]) / (next * next), (next * next) / (side * side * areas[end]));
      if (end > i && worst > best) break;
      best = worst;
      sum = next;
      end++;
    }
    const thick = sum / side;
    for (let along = 0; i < end; i++) {
      const len = areas[i] / thick;
      out.push(w >= h ? { x, y: y + along, w: thick, h: len } : { x: x + along, y, w: len, h: thick });
      along += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
  }
  return out;
}
