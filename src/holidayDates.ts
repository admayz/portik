/** Month, day, Turkish name, English name. */
export const FIXED: [number, number, string, string][] = [
  [1, 1, "Yılbaşı", "New Year's Day"],
  [4, 23, "Ulusal Egemenlik ve Çocuk Bayramı", "National Sovereignty and Children's Day"],
  [5, 1, "Emek ve Dayanışma Günü", "Labour and Solidarity Day"],
  [5, 19, "Atatürk'ü Anma, Gençlik ve Spor Bayramı", "Commemoration of Atatürk, Youth and Sports Day"],
  [7, 15, "Demokrasi ve Millî Birlik Günü", "Democracy and National Unity Day"],
  [8, 30, "Zafer Bayramı", "Victory Day"],
  [10, 28, "Arife (öğleden sonra): Cumhuriyet Bayramı", "Eve (afternoon): Republic Day"],
  [10, 29, "Cumhuriyet Bayramı", "Republic Day"],
];

/** First day of Ramazan and Kurban Bayramı. Years without a row show only the fixed days. */
const FEASTS: Record<number, [ramazan: string, kurban: string]> = {
  2025: ["03-30", "06-06"],
  2026: ["03-20", "05-27"],
  2027: ["03-09", "05-16"],
  2028: ["02-26", "05-05"],
  2029: ["02-14", "04-24"],
  2030: ["02-04", "04-13"],
};

export function feastDays(year: number): [Date, [string, string]][] {
  const feasts = FEASTS[year];
  if (!feasts) return [];
  const names = [["Ramazan Bayramı", "Eid al-Fitr", 3], ["Kurban Bayramı", "Eid al-Adha", 4]] as const;
  return names.flatMap(([tr, en, length], i) => {
    const [month, day] = feasts[i].split("-").map(Number);
    return Array.from({ length: length + 1 }, (_, n): [Date, [string, string]] => [
      new Date(year, month - 1, day - 1 + n),
      n === 0 ? [`Arife (öğleden sonra): ${tr}`, `Eve (afternoon): ${en}`] : [`${tr} ${n}. gün`, `${en}, day ${n}`],
    ]);
  });
}

type Dated = { title: string; allDay: boolean; start: number; end: number };

const holidayName = (title: string) => title.toLocaleLowerCase("tr").replace(/’/g, "'").trim().replace(/\s+(günü|tatili)$/, "");

/** The person's events and the holidays, without a holiday that their own calendar already has that day. */
export function withHolidays<T extends Dated>(own: T[], holidays: T[]): T[] {
  const has = (h: T) => own.some((e) => e.allDay && e.start < h.end && e.end > h.start && holidayName(e.title) === holidayName(h.title));
  return [...own, ...holidays.filter((h) => !has(h))];
}
