/** Comparing, matching and converting text. Checked by scripts/text-tools.check.ts. */

export type DiffLine = { mark: " " | "+" | "-"; text: string };

/** Two JSON texts are compared by content: same layout, keys in order. */
function normal(text: string): string {
  if (!/^\s*[[{]/.test(text)) return text.replace(/\r\n/g, "\n");
  try {
    return JSON.stringify(JSON.parse(text, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v)), null, 2);
  } catch {
    return text.replace(/\r\n/g, "\n");
  }
}

export function diffLines(left: string, right: string): DiffLine[] {
  const a = left ? normal(left).split("\n") : [];
  const b = right ? normal(right).split("\n") : [];
  // ponytail: O(n*m) table, so long files are refused; Myers if that ever matters.
  if (a.length > 3000 || b.length > 3000) throw new Error("En fazla 3000 satır karşılaştırılır");
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push({ mark: " ", text: a[i] }); i++; j++; }
    else if (i < a.length && (j >= b.length || common[i + 1][j] >= common[i][j + 1])) out.push({ mark: "-", text: a[i++] });
    else out.push({ mark: "+", text: b[j++] });
  }
  return out;
}

export type Match = { at: number; text: string; groups: string[] };

/** Without the g flag only the first match, as the pattern would behave in code. */
export function matches(pattern: string, flags: string, text: string): Match[] {
  const re = new RegExp(pattern, flags);
  const found = re.global ? [...text.matchAll(re)] : [re.exec(text)].filter((m): m is RegExpExecArray => !!m);
  return found.slice(0, 500).map((m) => ({ at: m.index, text: m[0], groups: m.slice(1).map((g) => g ?? "") }));
}

export function colorForms(input: string): { hex: string; rgb: string; hsl: string } | null {
  const s = input.trim().toLowerCase();
  let rgb: number[];
  const hex = /^#?([\da-f]{3}|[\da-f]{6})$/.exec(s)?.[1];
  const nums = s.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  if (hex) rgb = (hex.length === 3 ? [...hex].map((c) => c + c) : hex.match(/../g)!).map((p) => parseInt(p, 16));
  else if (/^rgb\(/.test(s) && nums.length === 3 && nums.every((n) => n <= 255)) rgb = nums.map(Math.round);
  else if (/^hsl\(/.test(s) && nums.length === 3 && nums[0] <= 360 && nums[1] <= 100 && nums[2] <= 100) {
    const [h, sat, l] = [nums[0], nums[1] / 100, nums[2] / 100];
    const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    rgb = [f(0), f(8), f(4)];
  } else return null;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const sat = !d ? 0 : d / (1 - Math.abs(2 * l - 1));
  return {
    hex: `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`,
    rgb: `rgb(${rgb.join(", ")})`,
    hsl: `hsl(${Math.round(h * 60)}, ${Math.round(sat * 100)}%, ${Math.round(l * 100)}%)`,
  };
}

export function caseForms(text: string, locale: string) {
  const words = text.replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w.toLocaleLowerCase(locale));
  const cap = (w: string) => w.charAt(0).toLocaleUpperCase(locale) + w.slice(1);
  return {
    upper: text.toLocaleUpperCase(locale),
    lower: text.toLocaleLowerCase(locale),
    title: text.toLocaleLowerCase(locale).replace(/(^|\s)(\p{L})/gu, (_, s, c) => s + c.toLocaleUpperCase(locale)),
    camel: words.map((w, i) => (i ? cap(w) : w)).join(""),
    snake: words.join("_"),
    kebab: words.join("-"),
  };
}
