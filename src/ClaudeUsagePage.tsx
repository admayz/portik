import { percent, uiLocale } from "./i18n";
import "./uiEnglish";
import './platform';
import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { Gauge, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { WindowControls } from "./components/WindowControls";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./ClaudeUsagePage.css";

const appWindow = getCurrentWebviewWindow();

type Lim = { used_pct: number; resets_at_ms: number | null };
type Limits = { five_hour: Lim | null; seven_day: Lim | null; seven_day_opus: Lim | null; seven_day_sonnet: Lim | null; plan: string | null; error: string | null };
type Bucket = { label: string; input: number; cache_write: number; cache_read: number; output: number };
type Model = { name: string; input: number; cache_write: number; cache_read: number; output: number; messages: number };
type Stats = { buckets: Bucket[]; models: Model[]; sessions: number; hourly: boolean };

const HOUR = 3600_000;
const sum = (b: { input: number; cache_write: number; cache_read: number; output: number }) => b.input + b.cache_write + b.cache_read + b.output;

/** 270M, 2.71K, 1.07M */
export function fmt(n: number) {
  const short = (v: number, unit: string) => `${v >= 100 ? Math.round(v) : Number(v.toFixed(2))}${unit}`;
  if (n >= 1e9) return short(n / 1e9, "B");
  if (n >= 1e6) return short(n / 1e6, "M");
  if (n >= 1e3) return short(n / 1e3, "K");
  return String(n);
}

function until(ms: number, now: number) {
  const m = Math.max(0, Math.round((ms - now) / 60000));
  if (m >= 1440) return `${Math.floor(m / 1440)} g ${Math.floor((m % 1440) / 60)} sa`;
  if (m >= 60) return `${Math.floor(m / 60)} sa ${m % 60} dk`;
  return `${m} dk`;
}

/** Share of the window that has passed, 0-100. */
export function elapsedPct(resetsAt: number, windowMs: number, now: number) {
  return Math.min(100, Math.max(0, (1 - (resetsAt - now) / windowMs) * 100));
}

function LimitCard({ label, lim, windowMs, now }: { label: string; lim: Lim; windowMs: number; now: number }) {
  const left = Math.max(0, Math.min(100, 100 - lim.used_pct));
  // Where "left" would be if usage were spread evenly over the window: the white marker.
  const expected = lim.resets_at_ms ? 100 - elapsedPct(lim.resets_at_ms, windowMs, now) : null;
  const ahead = expected !== null && left < expected - 1; // using faster than even
  const behind = expected !== null && left > expected + 1;
  return (
    <div className="cu-limit">
      <div className="cu-lleft">
        <span>{label}</span>
        <b>{percent(Math.round(left))}<em>kaldı</em>{ahead && <TrendingUp size={15} className="cu-up" />}{behind && <TrendingDown size={15} className="cu-down" />}</b>
      </div>
      <div className="cu-lbar">
        <div className="cu-lfill" style={{ width: `${left}%` }} />
        {expected !== null && <div className="cu-pace" style={{ left: `${expected}%` }} />}
        {lim.resets_at_ms && <span className="cu-reset"><RefreshCw size={10} /> {until(lim.resets_at_ms, now)}</span>}
      </div>
    </div>
  );
}

function LimitsView() {
  const [l, setL] = useState<Limits | null>(null);
  const [now, setNow] = useState(Date.now());
  const load = useCallback(() => { invoke<Limits>("claude_limits").then((r) => { setL(r); setNow(Date.now()); }).catch(() => { }); }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return (
    <div className="cu-view">
      <div className="cu-provider"><span className="cu-spark">✺</span> Claude {l?.plan && <em>{l.plan}</em>}<button className="cu-refresh" onClick={load} aria-label="Yenile"><RefreshCw size={14} /></button></div>
      {l === null && <div className="cu-muted">Okunuyor…</div>}
      {l?.error && <div className="cu-error">{l.error}</div>}
      {l?.five_hour && <LimitCard label="Oturum (5 saat)" lim={l.five_hour} windowMs={5 * HOUR} now={now} />}
      {l?.seven_day && <LimitCard label="Haftalık" lim={l.seven_day} windowMs={168 * HOUR} now={now} />}
      {l?.seven_day_opus && <LimitCard label="Haftalık · Opus" lim={l.seven_day_opus} windowMs={168 * HOUR} now={now} />}
      {l?.seven_day_sonnet && <LimitCard label="Haftalık · Sonnet" lim={l.seven_day_sonnet} windowMs={168 * HOUR} now={now} />}
      <div className="cu-note">Beyaz çizgi, kullanımı pencereye eşit yaymak istersen kalan yüzdenin olması gereken yeri gösterir. Çubuğun sağındaki süre, yenilenmeye kalan süredir.</div>
    </div>
  );
}

const RANGES: { days: number; label: string }[] = [{ days: 1, label: "Son 24 sa" }, { days: 7, label: "7 gün" }, { days: 30, label: "30 gün" }, { days: 90, label: "90 gün" }];

/** Smooth closed-over-axis area chart, no animation. */
function AreaChart({ buckets, hourly }: { buckets: Bucket[]; hourly: boolean }) {
  const W = 640, H = 230, L = 46, R = 8, T = 10, B = 24;
  const vals = buckets.map(sum);
  const max = Math.max(1, ...vals);
  // Round axis steps (50M, 100M, ...) so the labels are not 66.67M; four steps from zero.
  const raw = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = ([1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const top = step * 4;
  const x = (i: number) => L + (buckets.length <= 1 ? 0 : (i / (buckets.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const pts = vals.map((v, i) => [x(i), y(v)] as const);
  let d = pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const cy = (v: number) => Math.min(H - B, Math.max(T, v)); // the smoothing must not dip under the zero line
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${cy(p1[1] + (p2[1] - p0[1]) / 6)} ${p2[0] - (p3[0] - p1[0]) / 6},${cy(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]},${p2[1]}`;
  }
  const area = pts.length ? `${d} L${pts[pts.length - 1][0]},${H - B} L${pts[0][0]},${H - B} Z` : "";
  const ticks = [0, 1, 2, 3, 4].map((i) => i * step);
  const lab = (b: Bucket) => (hourly ? b.label : new Date(b.label + "T00:00:00").toLocaleDateString(uiLocale(), { month: "short", day: "numeric" }).toUpperCase());
  const idx = buckets.length > 2 ? [0, Math.floor((buckets.length - 1) / 2), buckets.length - 1] : buckets.map((_, i) => i);
  return (
    <svg className="cu-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="cu-grid" />
          <text x={L - 8} y={y(t) + 3} className="cu-ytick" textAnchor="end">{fmt(Math.round(t))}</text>
        </g>
      ))}
      <path d={area} className="cu-area" />
      <path d={d} className="cu-line" />
      {idx.map((i, k) => <text key={i} x={x(i)} y={H - 6} className="cu-xtick" textAnchor={k === 0 ? "start" : k === idx.length - 1 ? "end" : "middle"}>{lab(buckets[i])}</text>)}
    </svg>
  );
}

const TYPES: { key: "input" | "cache_read" | "cache_write" | "output"; label: string; color: string }[] = [
  { key: "input", label: "Girdi", color: "#9aa0a6" },
  { key: "cache_read", label: "Önbellek okuma", color: "#5f6368" },
  { key: "cache_write", label: "Önbellek yazma", color: "#bdc1c6" },
  { key: "output", label: "Çıktı", color: "#ffffff" },
];

function TokensView() {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [by, setBy] = useState<"model" | "day">("model");
  useEffect(() => { setStats(null); invoke<Stats>("claude_stats", { days }).then(setStats).catch(() => { }); }, [days]);
  const tot = useMemo(() => {
    const t = { input: 0, cache_write: 0, cache_read: 0, output: 0 };
    stats?.buckets.forEach((b) => { t.input += b.input; t.cache_write += b.cache_write; t.cache_read += b.cache_read; t.output += b.output; });
    return t;
  }, [stats]);
  const all = sum(tot);
  const rows = by === "model"
    ? (stats?.models ?? []).map((m) => ({ name: m.name, tokens: sum(m) }))
    : [...(stats?.buckets ?? [])].reverse().map((b) => ({ name: stats?.hourly ? b.label : new Date(b.label + "T00:00:00").toLocaleDateString(uiLocale(), { day: "numeric", month: "long", weekday: "short" }), tokens: sum(b) })).filter((r) => r.tokens > 0);
  const maxRow = Math.max(1, ...rows.map((r) => r.tokens));
  return (
    <div className="cu-view">
      <div className="cu-ranges">{RANGES.map((r) => <button key={r.days} className={r.days === days ? "on" : ""} onClick={() => setDays(r.days)}>{r.label}</button>)}</div>
      {!stats && <div className="cu-muted">Okunuyor… (ilk seferde kayıtlar taranır, birkaç saniye sürebilir)</div>}
      {stats && (
        <>
          <div className="cu-top">
            <div className="cu-big">
              <b>{fmt(all)}</b>
              <span>{stats.sessions} oturum</span>
              <div className="cu-src"><i /> <span>Claude Code</span><em>{stats.sessions} oturum</em><b>{fmt(all)}</b></div>
            </div>
            <div className="cu-chartbox"><h4>Günlük işlenen token</h4><AreaChart buckets={stats.buckets} hourly={stats.hourly} /></div>
          </div>

          <h4 className="cu-h">Toplamlar</h4>
          <div className="cu-totals">
            <div><span>İşlenen token</span><b>{fmt(all)}</b></div>
            <div><span>Önbellekten girdi</span><b>{fmt(tot.cache_read)}</b></div>
            <div><span>Önbelleksiz girdi</span><b>{fmt(tot.input)}</b></div>
            <div><span>Çıktı</span><b>{fmt(tot.output)}</b></div>
          </div>

          <h4 className="cu-h">Türe göre token</h4>
          <div className="cu-typebar">{TYPES.map((t) => <i key={t.key} style={{ width: `${all ? (tot[t.key] / all) * 100 : 0}%`, background: t.color, minWidth: tot[t.key] ? 3 : 0 }} />)}</div>
          <div className="cu-legend">{TYPES.map((t) => <span key={t.key}><u style={{ background: t.color }} />{t.label} <b>{fmt(tot[t.key])}</b></span>)}</div>

          <div className="cu-bhead">
            <h4 className="cu-h">Döküm</h4>
            <div className="cu-seg"><button className={by === "model" ? "on" : ""} onClick={() => setBy("model")}>Model</button><button className={by === "day" ? "on" : ""} onClick={() => setBy("day")}>{stats.hourly ? "Saat" : "Gün"}</button></div>
          </div>
          <table className="cu-table">
            <thead><tr><th>#</th><th>{by === "model" ? "Model" : stats.hourly ? "Saat" : "Gün"}</th><th>Pay</th><th>Token</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={4} className="cu-muted">Bu aralıkta kayıt yok</td></tr>}
              {rows.map((r, i) => (
                <tr key={r.name}>
                  <td>{i + 1}</td>
                  <td><span>{r.name}</span><i style={{ width: `${(r.tokens / maxRow) * 100}%` }} /></td>
                  <td>{percent(all ? ((r.tokens / all) * 100).toFixed(1) : 0)}</td>
                  <td>{fmt(r.tokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function UsageWindow() {
  const [tab, setTab] = useState<"limits" | "tokens">("limits");
  useEffect(() => initTheme(), []);
  useEffect(() => {
    appWindow.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] }).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => e.preventDefault();
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  return (
    <div className="cw cu">
      <div className="cw-titlebar" data-tauri-drag-region>
        <span className="cw-title-text" data-tauri-drag-region><span className="ui-tile small" style={{ ["--tool" as string]: "#d97757" }}><Gauge size={13} /></span>Claude kullanımı</span>
        <WindowControls />
      </div>
      <div className="cu-bar">
        <div className="cu-tabs">
          <button className={tab === "limits" ? "on" : ""} onClick={() => setTab("limits")}>Limitler</button>
          <button className={tab === "tokens" ? "on" : ""} onClick={() => setTab("tokens")}>Token</button>
        </div>
      </div>
      <div className="cu-scroll">{tab === "limits" ? <LimitsView /> : <TokensView />}</div>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><UsageWindow /></Boundary></StrictMode>);
