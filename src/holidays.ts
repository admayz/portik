import { useMemo, useState } from "react";
import { useSettingsSync } from "./hooks/useSettingsSync";
import type { CalEvent } from "./hooks/useCaldav";
import { dateLocale, t } from "./i18n";
import { feastDays, FIXED } from "./holidayDates";

export const HOLIDAYS_KEY = "portik-holidays-enabled";
const COLOR = "#ff6b6b";

/** On for Turkish until the person picks one way or the other. */
export function holidaysOn(raw: string | null, lang: string): boolean {
  return raw === null ? lang === "tr" : raw === "true";
}

/** Turkey's public holidays from last year on, as all-day events. */
export function holidayEvents(lang: string, calendar: string, now = new Date()): CalEvent[] {
  const i = lang === "tr" ? 0 : 1;
  const from = now.getFullYear() - 1;
  const days: [Date, string][] = [];
  for (let year = from; year <= from + 6; year++) {
    for (const [month, day, ...names] of FIXED) days.push([new Date(year, month - 1, day), names[i]]);
    days.push(...feastDays(year).map(([date, names]): [Date, string] => [date, names[i]]));
  }
  return days.map(([date, title]) => ({
    uid: `holiday:${title}`,
    calendar,
    color: COLOR,
    title,
    location: null,
    allDay: true,
    start: date.getTime(),
    end: new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime(),
  }));
}

export function useHolidays(): CalEvent[] {
  const [raw, setRaw] = useState(() => localStorage.getItem(HOLIDAYS_KEY));
  useSettingsSync({ [HOLIDAYS_KEY]: (v) => setRaw(String(v)) });
  const lang = dateLocale();
  const name = t("calendar.holidays");
  const today = new Date().toDateString();
  return useMemo(() => (holidaysOn(raw, lang) ? holidayEvents(lang, name, new Date(today)) : []), [raw, lang, name, today]);
}
