/** Last 7 days against the 7 before, from the app-usage and key counts. Used by the Özet tab and the notch notice. */
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { dayKey, span } from "./UsageView";

type App = { name: string; path: string; secs: number };
export type UsageHistory = Record<string, Record<string, App>>;
export type InputHistory = Record<string, Record<string, number>>;
export type Week = {
  secs: number;
  days: { day: string; secs: number }[];
  apps: App[];
  keys: number;
  clicks: number;
};

/** The seven days ending `back` days ago. */
export function week(usage: UsageHistory, input: InputHistory, back: number): Week {
  const days = Array.from({ length: 7 }, (_, i) => dayKey(back + 6 - i));
  const apps = new Map<string, App>();
  let keys = 0, clicks = 0;
  const totals = days.map((day) => {
    let secs = 0;
    for (const [exe, a] of Object.entries(usage[day] ?? {})) {
      apps.set(exe, { ...a, secs: (apps.get(exe)?.secs ?? 0) + a.secs });
      secs += a.secs;
    }
    for (const [id, n] of Object.entries(input[day] ?? {})) {
      if (id === "left" || id === "right" || id === "middle") clicks += n;
      else if (/^\d+$/.test(id)) keys += n;
    }
    return { day, secs };
  });
  return { secs: totals.reduce((n, d) => n + d.secs, 0), days: totals, apps: [...apps.values()].sort((a, b) => b.secs - a.secs), keys, clicks };
}

export const readWeeks = async () => {
  const usage = await invoke<UsageHistory>("usage_history");
  const input = (await invoke<{ history: InputHistory }>("input_stats")).history;
  return { usage, input };
};

/** Once per calendar week, tell the notch how last week went. */
export async function weeklyNotice() {
  const today = new Date();
  const monday = dayKey((today.getDay() + 6) % 7);
  const shown = localStorage.getItem("portik-week-notice");
  if (shown === monday) return;
  const done = () => localStorage.setItem("portik-week-notice", monday);
  if (!shown) return done(); // first week: nothing to report yet
  const { usage, input } = await readWeeks();
  done(); // only once the numbers could be read; a failure tries again at the next start
  const w = week(usage, input, (today.getDay() + 6) % 7 + 1); // the week that ended on Sunday
  if (w.secs < 600) return;
  await emit("notification-toast", { app: "Haftalık özet", title: `Geçen hafta ${span(w.secs)}`, body: `En çok: ${w.apps[0].name} (${span(w.apps[0].secs)}). Ayrıntı: Sistem asistanı → Özet`, icon: null, aumid: "" });
}
