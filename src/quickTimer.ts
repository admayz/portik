/** "10 dk çay", "1 saat 30 dk", "17:30 toplantı" typed into the quick search. Checked by scripts/quick-timer.check.ts. */
const SECONDS: Record<string, number> = { sn: 1, saniye: 1, dk: 60, dakika: 60, min: 60, sa: 3600, saat: 3600, h: 3600 };
const PART = /^(\d+(?:[.,]\d+)?)\s*(saniye|sn|dakika|dk|min|saat|sa|h)(?=\s|\d|$)\s*/i;

export function parseTimer(input: string, now: number): { at: number; label: string } | null {
  let s = input.trim().replace(/^hat[ıi]rlat\s+/i, "");
  const clock = /^([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s+(.*))?$/.exec(s);
  // A clock time needs a colon, or words after it: "17.30" alone is just a number.
  if (clock && (s.includes(":") || clock[3])) {
    const at = new Date(now);
    at.setHours(Number(clock[1]), Number(clock[2]), 0, 0);
    if (at.getTime() <= now) at.setDate(at.getDate() + 1);
    return { at: at.getTime(), label: (clock[3] ?? "").trim() };
  }
  let seconds = 0;
  for (let m = PART.exec(s); m; m = PART.exec(s)) {
    seconds += Number(m[1].replace(",", ".")) * SECONDS[m[2].toLowerCase()];
    s = s.slice(m[0].length);
  }
  return seconds > 0 && seconds <= 7 * 86400 ? { at: now + Math.round(seconds * 1000), label: s.trim() } : null;
}

/** "1:05:00", "4:09". */
export function left(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600);
  const rest = `${String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
  return h ? `${h}:${rest}` : rest;
}
