/** Sums, unit and currency questions typed into the quick search. Checked by scripts/quick-calc.check.ts. */

/** + - * / ^ and brackets; "x" multiplies, a comma is a decimal point, "18%" is 0.18. Null if it is not a sum. */
export function calculate(input: string): number | null {
  if (input.length > 200) return null; // the parser recurses: a pasted wall of "(" overflowed it
  const s = input.replace(/\s+/g, "").replace(/,/g, ".").replace(/[x×]/gi, "*").replace(/÷/g, "/");
  if (!/[+\-*/^%(]/.test(s.slice(1)) || !/^[\d.+\-*/^%()]+$/.test(s)) return null;
  let i = 0;
  const eat = (c: string) => (s[i] === c ? (i++, true) : false);
  const sum = (): number => {
    let v = product();
    for (;;) {
      if (eat("+")) v += product();
      else if (eat("-")) v -= product();
      else return v;
    }
  };
  const product = (): number => {
    let v = power();
    for (;;) {
      if (eat("*")) v *= power();
      else if (eat("/")) v /= power();
      else return v;
    }
  };
  const power = (): number => {
    const v = unary();
    return eat("^") ? v ** power() : v;
  };
  const unary = (): number => (eat("-") ? -unary() : eat("+") ? unary() : primary());
  const primary = (): number => {
    let v: number;
    if (eat("(")) {
      v = sum();
      if (!eat(")")) return NaN;
    } else {
      const m = /^(\d+(\.\d*)?|\.\d+)/.exec(s.slice(i));
      if (!m) return NaN;
      i += m[0].length;
      v = Number(m[0]);
    }
    while (eat("%")) v /= 100;
    return v;
  };
  const v = sum();
  return i === s.length && Number.isFinite(v) ? v : null;
}

/** "10 km mil", "30 c to f": [kind, value of one in the kind's base unit]. */
const UNITS: Record<string, [string, number]> = {
  mm: ["len", 0.001], cm: ["len", 0.01], m: ["len", 1], km: ["len", 1000], mil: ["len", 1609.344], mi: ["len", 1609.344], ft: ["len", 0.3048], in: ["len", 0.0254], inç: ["len", 0.0254],
  g: ["mass", 0.001], kg: ["mass", 1], ton: ["mass", 1000], lb: ["mass", 0.45359237], oz: ["mass", 0.028349523],
  ml: ["vol", 0.001], l: ["vol", 1], gal: ["vol", 3.785411784],
  kb: ["data", 1 / 1024], mb: ["data", 1], gb: ["data", 1024], tb: ["data", 1024 * 1024],
  "km/h": ["speed", 1], mph: ["speed", 1.609344],
  c: ["temp", 0], f: ["temp", 0], k: ["temp", 0],
};
export const CURRENCY: Record<string, string> = {
  usd: "USD", dolar: "USD", $: "USD", eur: "EUR", euro: "EUR", avro: "EUR", "€": "EUR", try: "TRY", tl: "TRY", "₺": "TRY",
  gbp: "GBP", sterlin: "GBP", "£": "GBP", jpy: "JPY", yen: "JPY", chf: "CHF", rub: "RUB", ruble: "RUB",
};

const ASK = /^([\d.,]+)\s*([^\d\s.,]+)(?:\s+(?:to\s+|in\s+)?([^\d\s]+))?$/;
const parts = (input: string) => {
  const m = ASK.exec(input.trim().toLocaleLowerCase("tr-TR").replace(/ı/g, "i"));
  const n = m && Number(m[1].replace(",", "."));
  return m && n !== null && Number.isFinite(n) ? { n: n as number, from: m[2], to: m[3] as string | undefined } : null;
};

export function convertUnit(input: string): { value: number; unit: string } | null {
  const q = parts(input);
  if (!q?.to) return null;
  const a = UNITS[q.from], b = UNITS[q.to];
  if (!a || !b || a[0] !== b[0]) return null;
  if (a[0] !== "temp") return { value: (q.n * a[1]) / b[1], unit: q.to };
  const c = q.from === "c" ? q.n : q.from === "f" ? ((q.n - 32) * 5) / 9 : q.n - 273.15;
  return { value: q.to === "c" ? c : q.to === "f" ? (c * 9) / 5 + 32 : c + 273.15, unit: q.to.toUpperCase() };
}

/** Which currencies are asked for; "100 dolar" alone means into lira. */
export function moneyQuestion(input: string): { n: number; from: string; to: string } | null {
  const q = parts(input);
  if (!q) return null;
  const from = CURRENCY[q.from], to = q.to ? CURRENCY[q.to] : from === "TRY" ? "USD" : "TRY";
  return from && to && from !== to ? { n: q.n, from, to } : null;
}

export const plain = (v: number) => String(Math.round(v * 1e6) / 1e6).replace(".", ",");
