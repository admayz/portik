import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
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

/** Turkey's public holidays from 5 years back to 20 ahead, as all-day events. Feasts only for the years whose dates are known. */
export function holidayEvents(lang: string, calendar: string, now = new Date()): CalEvent[] {
  // Turkish everywhere but English: uiEnglish.ts puts those names into the language on screen.
  const i = lang === "en" ? 1 : 0;
  const days: [Date, string][] = [];
  for (let year = now.getFullYear() - 5; year <= now.getFullYear() + 20; year++) {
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

/** The saved choice, or null while the person has made none. */
export function useHolidaysChoice() {
  const [raw, setRaw] = useState(() => localStorage.getItem(HOLIDAYS_KEY));
  useEffect(() => {
    invoke<Record<string, unknown>>("load_settings")
      .then((s) => {
        const saved = s?.[HOLIDAYS_KEY];
        if (saved != null) setRaw(String(saved));
      })
      .catch(() => {});
  }, []);
  useSettingsSync({ [HOLIDAYS_KEY]: (v) => setRaw(String(v)) });
  return [raw, setRaw] as const;
}

export function useHolidays(): CalEvent[] {
  const [raw] = useHolidaysChoice();
  const lang = dateLocale();
  const name = t("calendar.holidays");
  const today = new Date().toDateString();
  return useMemo(() => (holidaysOn(raw, lang) ? holidayEvents(lang, name, new Date(today)) : []), [raw, lang, name, today]);
}
