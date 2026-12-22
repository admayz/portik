/** The developer tools' sums, all computed here. Checked by scripts/dev-tools.check.ts. */

/** Ten digits are seconds, thirteen milliseconds; anything else is read as a date. */
export function timestamp(input: string): Date | null {
  const s = input.trim();
  if (!s) return null;
  const d = new Date(/^-?\d+$/.test(s) ? Number(s) * (Math.abs(Number(s)) < 1e11 ? 1000 : 1) : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const RANGES: [number, number, string[]?, number?][] = [[0, 59], [0, 59], [0, 23], [1, 31], [1, 12, MONTHS, 1], [0, 7, DAYS, 0]];

/** Five fields, or six with seconds first. */
function cronFields(expr: string) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length === 5) parts.unshift("0");
  if (parts.length !== 6) throw new Error("5 ya da 6 bölüm olmalı");
  return parts.map((part, i) => {
    const [min, max, names, base] = RANGES[i];
    const value = (v: string) => {
      const named = names?.indexOf(v.toUpperCase()) ?? -1;
      const n = named >= 0 ? named + base! : /^\d+$/.test(v) ? Number(v) : NaN;
      if (!(n >= min && n <= max)) throw new Error(`Geçersiz değer: ${v}`);
      return n;
    };
    const set = new Set<number>();
    for (const item of part.split(",")) {
      const [range, step, extra] = item.split("/");
      const every = step === undefined ? 1 : Number(step);
      if (extra !== undefined || !Number.isInteger(every) || every < 1) throw new Error(`Geçersiz değer: ${item}`);
      const [a, b, c] = range === "*" || range === "?" ? [String(min), String(max)] : range.split("-");
      if (c !== undefined) throw new Error(`Geçersiz değer: ${item}`);
      const lo = value(a);
      const hi = b !== undefined ? value(b) : step === undefined ? lo : max;
      if (hi < lo) throw new Error(`Geçersiz aralık: ${item}`);
      for (let n = lo; n <= hi; n += every) set.add(i === 5 ? n % 7 : n);
    }
    return { set, any: part === "*" || part === "?" };
  });
}

/** The next times it fires, in local time. Empty when it never does (30 February). */
export function cronNext(expr: string, count: number, from = new Date()): Date[] {
  const [sec, min, hour, day, month, week] = cronFields(expr);
  const out: Date[] = [];
  const d = new Date(from.getTime() - from.getMilliseconds() + 1000);
  const end = d.getFullYear() + 9; // long enough for 29 February
  while (out.length < count && d.getFullYear() <= end) {
    // As in cron: with both the day and the weekday given, either one is enough.
    const dayOk = day.any || week.any ? day.set.has(d.getDate()) && week.set.has(d.getDay()) : day.set.has(d.getDate()) || week.set.has(d.getDay());
    if (!month.set.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0); }
    else if (!dayOk) { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0); }
    else if (!hour.set.has(d.getHours())) d.setHours(d.getHours() + 1, 0, 0);
    else if (!min.set.has(d.getMinutes())) d.setMinutes(d.getMinutes() + 1, 0);
    else if (!sec.set.has(d.getSeconds())) d.setSeconds(d.getSeconds() + 1);
    else { out.push(new Date(d)); d.setSeconds(d.getSeconds() + 1); }
  }
  return out;
}

export function cronDescribe(expr: string): string {
  cronFields(expr);
  const parts = expr.trim().split(/\s+/);
  const names = ["saniye", "dakika", "saat", "gün", "ay", "haftanın günü"];
  const seconds = parts.length === 6;
  if (parts.every((p) => p === "*")) return seconds ? "Her saniye" : "Her dakika";
  return parts.map((p, i) => `${names[i + (seconds ? 0 : 1)]}: ${p === "*" || p === "?" ? "hepsi" : p.startsWith("*/") ? `${p.slice(2)} adımda bir` : p}`).join(" · ");
}

const bytes = (s: string) => new TextEncoder().encode(s);
function fromBase64(s: string): string {
  const b = atob(s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
}
export function base64(input: string, encode: boolean): string {
  if (!encode) return fromBase64(input);
  let binary = "";
  for (const b of bytes(input)) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function jwtDecode(token: string): { header: string; payload: string; claims: Record<string, unknown> } {
  const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
  if (parts.length !== 3) throw new Error("JWT üç bölümden oluşur");
  const [header, payload] = [parts[0], parts[1]].map((p) => JSON.parse(fromBase64(p)));
  return { header: JSON.stringify(header, null, 2), payload: JSON.stringify(payload, null, 2), claims: payload ?? {} };
}

/** `rounded`: a whole number was too big to survive being read. */
export function formatJson(input: string, indent: number | "\t", sort: boolean): { text: string; rounded: boolean } {
  let rounded = false;
  const value = JSON.parse(input, (_, v) => {
    if (typeof v === "number" && Math.abs(v) > Number.MAX_SAFE_INTEGER) rounded = true;
    if (sort && v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)));
    return v;
  });
  return { text: JSON.stringify(value, null, indent), rounded };
}

/** Web Crypto has no MD5; it is only here to compare checksums. */
function md5(data: Uint8Array): Uint8Array {
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const size = (((data.length + 8) >> 6) + 1) * 64;
  const block = new Uint8Array(size);
  block.set(data);
  block[data.length] = 0x80;
  const view = new DataView(block.buffer);
  view.setUint32(size - 8, (data.length * 8) >>> 0, true);
  view.setUint32(size - 4, Math.floor(data.length / 0x20000000), true);
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let at = 0; at < size; at += 64) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = round === 0 ? i : round === 1 ? (5 * i + 1) % 16 : round === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const sum = (a + f + Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) + view.getUint32(at + g * 4, true)) | 0;
      const s = S[round * 4 + (i % 4)];
      [a, d, c, b] = [d, c, b, (b + ((sum << s) | (sum >>> (32 - s)))) | 0];
    }
    [a, b, c, d].forEach((v, i) => (h[i] = (h[i] + v) | 0));
  }
  const out = new DataView(new ArrayBuffer(16));
  h.forEach((v, i) => out.setInt32(i * 4, v, true));
  return new Uint8Array(out.buffer);
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export async function hashes(input: string): Promise<Record<"MD5" | "SHA1" | "SHA256" | "SHA512", string>> {
  const data = bytes(input);
  const sha = async (name: string) => hex(new Uint8Array(await crypto.subtle.digest(name, data)));
  return { MD5: hex(md5(data)), SHA1: await sha("SHA-1"), SHA256: await sha("SHA-256"), SHA512: await sha("SHA-512") };
}

/** Every character equally likely: draws that would favour the first ones are thrown away. */
function below(n: number): number {
  const draw = new Uint32Array(1);
  const limit = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(draw); while (draw[0] >= limit);
  return draw[0] % n;
}

export function password(length: number, sets: string[], exclude: string): string {
  const banned = new Set(exclude.split(",").join(""));
  const pool = [...sets.join("")].filter((c) => !banned.has(c));
  if (!pool.length) throw new Error("Kullanılacak karakter kalmadı");
  return Array.from({ length }, () => pool[below(pool.length)]).join("");
}

const LOREM = "lorem ipsum dolor sit amet consetetur sadipscing elitr sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat voluptua at vero eos accusam justo duo dolores ea rebum stet clita kasd gubergren no sea takimata sanctus est".split(" ");

export function lorem(kind: "words" | "sentences" | "paragraphs", count: number, start: boolean): string {
  const word = () => LOREM[below(LOREM.length)];
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (kind === "words") return cap(Array.from({ length: count }, (_, i) => (start && i < 5 ? LOREM[i] : word())).join(" "));
  const sentence = (first: boolean) => `${cap([...(first ? LOREM.slice(0, 5) : []), ...Array.from({ length: 4 + below(9) }, word)].join(" "))}.`;
  const text = (n: number, first: boolean) => Array.from({ length: n }, (_, i) => sentence(first && i === 0)).join(" ");
  if (kind === "sentences") return text(count, start);
  return Array.from({ length: count }, (_, i) => text(3 + below(4), start && i === 0)).join("\n\n");
}

/** Which tool the clipboard's text belongs to, if it is clearly one of them. */
export function detect(text: string): "jwt" | "json" | "time" | null {
  const s = text.trim();
  if (/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(s)) return "jwt";
  if (/^\d{10}(\d{3})?$/.test(s)) return "time";
  if (/^[[{]/.test(s)) {
    try { JSON.parse(s); return "json"; } catch { return null; }
  }
  return null;
}
