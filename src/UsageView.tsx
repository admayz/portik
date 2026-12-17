import { uiLocale } from "./i18n";
/** How long each app was in front, today or over the past. Data comes from usage.rs (app-usage.json). */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppIcon } from "./components/AppIcon";

type App = { name: string; path: string; secs: number };
type History = Record<string, Record<string, App>>;

export const dayKey = (back: number) => {
  const d = new Date(Date.now());
  d.setDate(d.getDate() - back);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const span = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} sa ${Math.floor((s % 3600) / 60)} dk` : s >= 60 ? `${Math.floor(s / 60)} dk` : `${s} sn`);
export const label = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(uiLocale(), { day: "numeric", month: "long", weekday: "short" });
const total = (apps: Record<string, App>) => Object.values(apps).reduce((n, a) => n + a.secs, 0);

/** Adds up the chosen days; most used first. */
function sum(history: History, days: string[]) {
  const all = new Map<string, App>();
  for (const day of days) {
    for (const [exe, a] of Object.entries(history[day] ?? {})) {
      all.set(exe, { ...a, secs: (all.get(exe)?.secs ?? 0) + a.secs });
    }
  }
  return [...all.values()].sort((a, b) => b.secs - a.secs);
}

const RANGES: [number, string][] = [[1, "Bugün"], [7, "7 gün"], [30, "30 gün"], [0, "Tümü"]];

/** Range buttons and one bar per recorded day (click a bar for that day alone). Returns the days to add up. */
export function useDays(recorded: string[], amount: (day: string) => number, show: (n: number) => string) {
  const [range, setRange] = useState(1);
  const [picked, setPicked] = useState<string | null>(null);
  const days = picked ? [picked] : range === 0 ? recorded : recorded.filter((d) => d >= dayKey(range - 1));
  const bars = recorded.slice(-30);
  const tallest = Math.max(1, ...bars.map(amount));
  const picker = (
    <>
      <div className="cu-ranges">{RANGES.map(([n, l]) => <button key={n} className={!picked && n === range ? "on" : ""} onClick={() => { setRange(n); setPicked(null); }}>{l}</button>)}</div>
      {bars.length > 1 && (
        <div className="us-days">
          {bars.map((d) => (
            <button key={d} className={days.includes(d) ? "on" : ""} onClick={() => setPicked(d)} title={`${label(d)}: ${show(amount(d))}`} aria-label={`${label(d)}: ${show(amount(d))}`}>
              <i style={{ height: `${Math.max(4, (amount(d) / tallest) * 100)}%` }} />
            </button>
          ))}
        </div>
      )}
    </>
  );
  return { days, picked, picker };
}

export function UsageView() {
  const [history, setHistory] = useState<History | null>(null);
  const { days, picked, picker } = useDays(Object.keys(history ?? {}).sort(), (d) => total(history![d]), span);
  useEffect(() => {
    const read = () => invoke<History>("usage_history").then(setHistory).catch(() => setHistory({}));
    read();
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, []);
  if (!history) return <div className="cu-view"><div className="cu-muted">Okunuyor…</div></div>;

  const apps = sum(history, days);
  const all = apps.reduce((n, a) => n + a.secs, 0);
  return (
    <div className="cu-view">
      <div className="as-note">Öndeki uygulamanın süresi sayılır; 5 dakika klavye ve fareye dokunulmazsa (tam ekran hariç) sayaç durur. Yalnızca uygulama adı ve süre, bu bilgisayarda saklanır.</div>
      {picker}
      {apps.length === 0
        ? <div className="as-empty">Bu aralıkta kayıt yok.</div>
        : <div className="as-total">{picked ? label(picked) : "Toplam"}: <b>{span(all)}</b></div>}
      <div className="as-mem">
        {apps.map((a) => (
          <div key={a.path} className="as-mrow">
            <AppIcon path={a.path} name={a.name} size={22} />
            <span className="as-mname" title={a.path}>{a.name}</span>
            <i><u style={{ width: `${(a.secs / apps[0].secs) * 100}%` }} /></i>
            <b>{span(a.secs)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
