/** A price as typed: `4.250,50` in Turkish, `4,250.50` elsewhere. null when it is not a price. */
export function parsePrice(text: string, comma: boolean): number | null {
  const [group, point] = comma ? [".", ","] : [",", "."];
  let s = text.replace(/[\s₺$]/g, "");
  // The other sign used as the decimal point ("4250.5" typed in Turkish), when it cannot be a thousands mark.
  if (!s.includes(point) && new RegExp(`^\\d+\\${group}(\\d{1,2}|\\d{4,})$`).test(s)) s = s.replace(group, point);
  s = s.split(group).join("").replace(point, ".");
  const n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  return n > 0 && Number.isFinite(n) ? n : null;
}
