import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { setVisibleInterval } from "./visibleInterval";
import { resolveLocation } from "./useWeather";

const REFRESH_MS = 30 * 60 * 1000;
const CACHE_KEY = "portik-air-cache";

/** The European index's bands: up to 20 is good, over 100 extremely poor. */
const LEVELS = [
  { key: "good", color: "#34d399" },
  { key: "fair", color: "#a3e635" },
  { key: "moderate", color: "#fbbf24" },
  { key: "poor", color: "#fb923c" },
  { key: "veryPoor", color: "#f43f5e" },
  { key: "extremelyPoor", color: "#a855f7" },
];

export interface AirQuality {
  aqi: number;
  pm25: number | null;
  label: string;
  color: string;
}

export function parseAir(json: any): AirQuality | null {
  const aqi = json?.current?.european_aqi;
  if (typeof aqi !== "number") return null;
  const level = LEVELS[Math.min(5, Math.max(0, Math.ceil(aqi / 20) - 1))];
  const pm25 = json.current.pm2_5;
  return { aqi: Math.round(aqi), pm25: typeof pm25 === "number" ? Math.round(pm25) : null, label: `air.${level.key}`, color: level.color };
}

function cached(maxAge: number, place?: string): AirQuality | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    return saved && Date.now() - saved.at < maxAge && (!place || saved.place === place) ? saved.air : null;
  } catch {
    return null;
  }
}

/** Air quality for the weather's place, every 30 minutes while something shows it. */
export function useAirQuality(enabled: boolean): AirQuality | null {
  const [air, setAir] = useState(() => cached(3 * 3600_000));
  useEffect(() => {
    if (!enabled) return;
    let turn = 0;
    const load = async () => {
      const mine = ++turn;
      const place = await resolveLocation();
      if (!place) return;
      const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.lat}&longitude=${place.lon}&current=european_aqi,pm2_5&timezone=auto`;
      const where = `${place.lat},${place.lon}`;
      const recent = cached(REFRESH_MS - 60_000, where);
      const next = recent ?? parseAir(await fetch(url).then((r) => r.json()).catch(() => null));
      if (!next || mine !== turn) return;
      setAir(next);
      if (!recent) localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), place: where, air: next }));
    };
    load();
    const interval = setVisibleInterval(load, REFRESH_MS);
    let soon: ReturnType<typeof setTimeout> | undefined;
    const again = () => { clearTimeout(soon); soon = setTimeout(load, 500); };
    window.addEventListener("online", again);
    const un = [
      listen<{ key: string }>("settings-changed", (e) => { if (/^portik-weather-(city|lat|lon)$/.test(e.payload.key)) again(); }),
      listen("weather-refresh", again),
    ];
    return () => {
      turn = NaN;
      clearInterval(interval);
      clearTimeout(soon);
      window.removeEventListener("online", again);
      un.forEach((u) => u.then((off) => off()));
    };
  }, [enabled]);
  return air;
}
