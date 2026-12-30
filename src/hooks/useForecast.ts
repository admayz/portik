import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { resolveLocation } from "./useWeather";

export type Forecast = {
  hours: { t: string; temp: number; code: number; rain: number; day: boolean }[];
  days: { d: string; max: number; min: number; code: number; rain: number }[];
  rainSoon: number; // highest rain chance in the next 3 hours, 0 when dry
  now?: { temp: number; code: number; day: boolean }; // same request as the hours, so the two never disagree
};

/** Parses Open-Meteo's hourly/daily arrays into what the card shows. */
export function parseForecast(j: any, now = new Date()): Forecast {
  const start = j.hourly.time.findIndex((t: string) => new Date(t) >= new Date(now.getTime() - 3600_000));
  const from = Math.max(0, start);
  const hours = j.hourly.time.slice(from, from + 6).map((t: string, i: number) => ({
    t: t.slice(11, 16),
    temp: Math.round(j.hourly.temperature_2m[from + i]),
    code: j.hourly.weather_code[from + i],
    rain: j.hourly.precipitation_probability[from + i] ?? 0,
    day: !!j.hourly.is_day[from + i],
  }));
  const days = j.daily.time.map((d: string, i: number) => ({
    d,
    max: Math.round(j.daily.temperature_2m_max[i]),
    min: Math.round(j.daily.temperature_2m_min[i]),
    code: j.daily.weather_code[i],
    rain: j.daily.precipitation_probability_max[i] ?? 0,
  }));
  const soon = Math.max(0, ...hours.slice(0, 3).map((h: { rain: number }) => h.rain));
  const c = j.current;
  return { hours, days, rainSoon: soon >= 50 ? soon : 0, now: c && { temp: Math.round(c.temperature_2m), code: c.weather_code, day: !!c.is_day } };
}

/** Forecast refreshed every 30 minutes; the dock chip shows a drop when rain is close. */
export function useForecast(enabled = true) {
  const [f, setF] = useState<Forecast | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      const loc = await resolveLocation();
      if (!loc) return;
      const unit = localStorage.getItem("portik-temp-unit") === "fahrenheit" ? "&temperature_unit=fahrenheit" : "";
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,precipitation_probability,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5${unit}`;
      const j = await fetch(url).then((r) => r.json()).catch(() => null);
      if (j?.hourly) setF(parseForecast(j));
    };
    load();
    const id = setInterval(load, 30 * 60 * 1000);
    // Again when the connection comes back, and when the place or the unit is changed in Settings.
    let soon: ReturnType<typeof setTimeout> | undefined;
    const again = () => { clearTimeout(soon); soon = setTimeout(load, 500); };
    window.addEventListener("online", again);
    const un = [
      listen<{ key: string }>("settings-changed", (e) => { if (/^portik-(temp-unit|weather-(city|lat|lon))$/.test(e.payload.key)) again(); }),
      listen("weather-refresh", again),
    ];
    return () => {
      clearInterval(id);
      clearTimeout(soon);
      window.removeEventListener("online", again);
      un.forEach((u) => u.then((f) => f()));
    };
  }, [enabled]);
  return f;
}

