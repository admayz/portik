import { uiLocale } from "./i18n";
/** How long each app was in front, today or over the past. Data comes from usage.rs (app-usage.json). */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppIcon } from "./components/AppIcon";

type App = { name: string; path: string; secs: number };
type Row = App & { exe: string };
type Open = Record<string, App>; // here `secs` is how long it has been open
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
function sum(history: History, days: string[]): Row[] {
  const all = new Map<string, Row>();
  for (const day of days) {
    for (const [exe, a] of Object.entries(history[day] ?? {})) {
      all.set(exe, { ...a, exe, secs: (all.get(exe)?.secs ?? 0) + a.secs });
    }
  }
  return [...all.values()].sort((a, b) => b.secs - a.secs);
}

/** Daily limits in minutes by exe name, read by app_limits.rs. */
const LIMITS = "portik-app-limits";
const MINUTES = [15, 30, 45, 60, 90, 120, 180, 240, 360];
const limitLabel = (m: number) => (m < 60 ? `${m} dk` : m % 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m / 60} sa`);

function readLimits(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(LIMITS) ?? "{}") ?? {};
  } catch {
    return {};
  }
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
  const [limits, setLimits] = useState(readLimits);
  const [open, setOpen] = useState<Open>({});
  const [byOpen, setByOpen] = useState(false);
  const { days, picked, picker } = useDays(Object.keys(history ?? {}).sort(), (d) => total(history![d]), span);
  useEffect(() => {
    const read = () => {
      setLimits(readLimits());
      invoke<History>("usage_history").then(setHistory).catch(() => setHistory({}));
      // Looking at every window is only worth it while someone sees the list.
      if (!document.hidden) invoke<Open>("open_apps").then((o) => setOpen(o ?? {})).catch(() => setOpen({}));
    };
    read();
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, []);
  const limit = (exe: string, minutes: number) => {
    const next = readLimits(); // an import or a reset may have changed them
    if (minutes) next[exe] = minutes;
    else delete next[exe];
    setLimits(next);
    const value = JSON.stringify(next);
    localStorage.setItem(LIMITS, value);
    invoke("save_setting", { key: LIMITS, value }).catch(console.error);
  };
  if (!history) return <div className="cu-view"><div className="cu-muted">Okunuyor…</div></div>;

  const apps = sum(history, days);
  const all = apps.reduce((n, a) => n + a.secs, 0);
  // An app with a limit stays in the list on a day it was not used, so the limit can be seen and taken off.
  const known = sum(history, Object.keys(history));
  // Open apps are listed too, used in this range or not.
  const unused = [
    ...known.filter((a) => (limits[a.exe] || open[a.exe]) && !apps.some((b) => b.exe === a.exe)),
    ...Object.entries(open).filter(([exe]) => !known.some((b) => b.exe === exe)).map(([exe, a]) => ({ ...a, exe })),
  ].map((a) => ({ ...a, secs: 0 }));
  const rows = [...apps, ...unused];
  if (byOpen) rows.sort((a, b) => (open[b.exe]?.secs ?? -1) - (open[a.exe]?.secs ?? -1));
  const today = history[dayKey(0)] ?? {};
  return (
    <div className="cu-view">
      <div className="as-note">Öndeki uygulamanın süresi sayılır; 5 dakika klavye ve fareye dokunulmazsa (tam ekran hariç) sayaç durur. Yalnızca uygulama adı ve süre, bu bilgisayarda saklanır.</div>
      <div className="as-note">Günlük süre sınırı koyduğun uygulama süresini doldurunca çentikte bir uyarı çıkar. Uygulama kapatılmaz.</div>
      <div className="as-note">"Açık süresi", penceresi açık uygulamanın çalışmaya başladığından beri geçen zamandır.</div>
      {picker}
      <div className="cu-ranges">
        <button className={byOpen ? "" : "on"} onClick={() => setByOpen(false)}>Kullanıma göre</button>
        <button className={byOpen ? "on" : ""} onClick={() => setByOpen(true)}>Açık süresine göre</button>
      </div>
      {rows.length === 0
        ? <div className="as-empty">Bu aralıkta kayıt yok.</div>
        : <div className="as-total">{picked ? label(picked) : "Toplam"}: <b>{span(all)}</b></div>}
      <div className="as-mem">
        {rows.map((a) => (
          <div key={a.exe} className={`as-mrow as-urow${limits[a.exe] && (today[a.exe]?.secs ?? 0) >= limits[a.exe] * 60 ? " over" : ""}`}>
            <AppIcon path={a.path} name={a.name} size={22} />
            <span className="as-mname" title={a.path}>
              {a.name}
              {open[a.exe] && <small>{`Açık süresi: ${span(open[a.exe].secs)}`}</small>}
            </span>
            <i><u style={{ width: `${(a.secs / Math.max(1, apps[0]?.secs ?? 0)) * 100}%` }} /></i>
            <b>{span(a.secs)}</b>
            <select value={limits[a.exe] ?? 0} onChange={(e) => limit(a.exe, Number(e.target.value))} title="Günlük süre sınırı" aria-label="Günlük süre sınırı">
              <option value={0}>Sınır yok</option>
              {MINUTES.map((m) => <option key={m} value={m}>{limitLabel(m)}</option>)}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}
