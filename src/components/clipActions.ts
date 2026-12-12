/** What a clipboard entry can be turned into before pasting. Checked by scripts/clip-actions.check.ts. */

/** #rgb, #rrggbb(aa), rgb()/rgba() or hsl()/hsla() as [r, g, b, a]; null if it is none of them. */
export function parseColor(text: string): [number, number, number, number] | null {
  const t = text.trim().toLowerCase();
  if (t.startsWith("#")) {
    const h = t.length === 4 ? [...t.slice(1)].map((c) => c + c).join("") : t.slice(1);
    if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/.test(h)) return null;
    const at = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [at(0), at(2), at(4), h.length === 8 ? at(6) / 255 : 1];
  }
  const m = t.match(/^(rgb|hsl)a?\(([^)]*)\)$/);
  const parts = m?.[2].split(/[\s,/]+/).filter(Boolean) ?? [];
  if (!m || parts.length < 3) return null;
  const n = parts.map((p) => parseFloat(p));
  if (n.some(Number.isNaN)) return null;
  const a = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? n[3] / 100 : n[3];
  if (m[1] === "rgb") return [n[0], n[1], n[2], a];
  const [h, s, l] = [((n[0] % 360) + 360) % 360, n[1] / 100, n[2] / 100];
  const f = (k: number) => {
    const x = (k + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(x - 3, 9 - x, 1))));
  };
  return [f(0), f(8), f(4), a];
}

export function colorFormats(text: string): [string, string][] {
  const c = parseColor(text);
  if (!c) return [];
  const [r, g, b, a] = c;
  const alpha = a < 1 ? +a.toFixed(2) : null;
  const hex = "#" + [r, g, b, ...(alpha === null ? [] : [a * 255])].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z), min = Math.min(x, y, z), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  const hsl = `${Math.round(h * 60)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%`;
  return [
    ["HEX", hex],
    ["RGB", alpha === null ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`],
    ["HSL", alpha === null ? `hsl(${hsl})` : `hsla(${hsl}, ${alpha})`],
  ];
}

const json = (t: string) => {
  try {
    const v = JSON.parse(t);
    return v && typeof v === "object" ? JSON.stringify(v, null, 2) : null;
  } catch { return null; }
};

/** [label, result] for every conversion that would change the text. */
export function textActions(text: string): [string, string][] {
  const all: [string, string | null][] = [
    ["BÜYÜK HARF", text.toLocaleUpperCase("tr-TR")],
    ["küçük harf", text.toLocaleLowerCase("tr-TR")],
    ["Boşlukları temizle", text.split(/\r?\n/).map((l) => l.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n")],
    ["Tek satır yap", text.replace(/\s+/g, " ").trim()],
    ["JSON düzenle", json(text)],
  ];
  return all.filter((a): a is [string, string] => a[1] !== null && a[1] !== text);
}
