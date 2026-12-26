import { Activity, CalendarDays, ChartLine, Clock, Keyboard, MemoryStick, Share2, Trash2, Zap } from "lucide-react";
import { percent, uiLocale } from "./i18n";
import "./uiEnglish";
import './platform';
import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { WindowControls } from "./components/WindowControls";
import { AppIcon } from "./components/AppIcon";
import { initTheme } from "./theme";
import { UsageView } from "./UsageView";
import { SummaryView } from "./SummaryView";
import { SharesView } from "./SharesView";
import { InputView } from "./InputView";
import "./Calendar.css";
import "./ClaudeUsagePage.css";
import "./AssistantPage.css";

const appWindow = getCurrentWebviewWindow();

type Event = { t: number; kind: string; title: string; detail: string };
type Sample = { t: number; cpu: number; ram: number; ram_mb: number; gpu: number | null; disk_gb: number; down: number; up: number; ghz: number | null; temp: number | null; fps: number | null };
type Row = { name: string; cpu: number; ram_mb: number };
type Top = { cpu: Row[]; ram: Row[] };
type Category = { id: string; label: string; note: string; bytes: number };

const KIND: Record<string, { label: string; color: string }> = {
  "ram-jump": { label: "RAM", color: "#a78bfa" },
  "ram-high": { label: "RAM", color: "#a78bfa" },
  "cpu-high": { label: "CPU", color: "#2dd4bf" },
  thermal: { label: "ISI", color: "#ff453a" },
  disk: { label: "DİSK", color: "#38bdf8" },
  fps: { label: "FPS", color: "#f472b6" },
  gpu: { label: "GPU", color: "#84cc16" },
};

const gb = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${Math.round(b / 1048576)} MB`);
const clock = (t: number) => new Date(t).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function EventsView() {
  const [events, setEvents] = useState<Event[] | null>(null);
  useEffect(() => {
    const read = () => invoke<Event[]>("monitor_events").then(setEvents).catch(() => setEvents([]));
    read();
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="cu-view">
      <div className="as-note">Portik arka planda CPU, GPU, RAM, disk, ağ, sıcaklık ve saat hızını izler (grafikler son 6 saat; olaylar diske kaydedilir). Dikkat çeken bir şey olunca nedenini buraya yazar.</div>
      {events === null && <div className="cu-muted">Okunuyor…</div>}
      {events?.length === 0 && <div className="as-empty">Henüz dikkat çeken bir şey olmadı.</div>}
      <div className="as-events">
        {events?.map((e, i) => {
          const k = KIND[e.kind] ?? { label: "•", color: "#9aa0a6" };
          return (
            <div key={e.t + e.kind + i} className="as-event">
              <span className="as-tag" style={{ color: k.color, background: `${k.color}24` }}>{k.label}</span>
              <div><b>{e.title}</b><span>{e.detail}</span></div>
              <time>{clock(e.t)}</time>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MiniChart({ title, values, max, unit, color, note }: { title: string; values: number[]; max: number; unit: string; color: string; note?: string }) {
  const W = 300, H = 90, P = 4;
  const x = (i: number) => P + (values.length <= 1 ? 0 : (i / (values.length - 1)) * (W - 2 * P));
  const y = (v: number) => P + (1 - Math.min(1, Math.max(0, v / max))) * (H - 2 * P);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = values.length ? values[values.length - 1] : null;
  return (
    <div className="as-chart">
      <div className="as-chead"><span>{title}</span><b style={{ color }}>{last === null ? "—" : unit === "%" ? percent(Math.round(last * 10) / 10) : `${Math.round(last * 10) / 10}${unit}`}</b></div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0, 0.5, 1].map((f) => <line key={f} x1={P} x2={W - P} y1={y(f * max)} y2={y(f * max)} className="cu-grid" />)}
        {values.length > 1 && <path d={`${line} L${x(values.length - 1)},${H - P} L${x(0)},${H - P} Z`} fill={color} opacity="0.14" />}
        {values.length > 1 && <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      </svg>
      {note && <em>{note}</em>}
    </div>
  );
}

function ChartsView() {
  const [minutes, setMinutes] = useState(60);
  const [s, setS] = useState<Sample[]>([]);
  useEffect(() => {
    const read = () => invoke<Sample[]>("monitor_history", { minutes }).then(setS).catch(() => { });
    read();
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, [minutes]);
  const col = <K extends keyof Sample>(k: K) => s.map((x) => x[k]).filter((v): v is NonNullable<Sample[K]> => v !== null && v !== undefined) as number[];
  const maxNet = Math.max(1, ...col("down")) / 1048576;
  const hasFps = s.some((x) => x.fps !== null);
  return (
    <div className="cu-view">
      <div className="cu-ranges">{[[15, "15 dk"], [60, "1 sa"], [360, "6 sa"]].map(([m, l]) => <button key={m} className={m === minutes ? "on" : ""} onClick={() => setMinutes(m as number)}>{l}</button>)}</div>
      {s.length < 2 && <div className="cu-muted">Veri toplanıyor, birkaç dakika sonra grafikler dolar.</div>}
      <div className="as-charts">
        <MiniChart title="CPU" values={col("cpu")} max={100} unit="%" color="#2dd4bf" />
        <MiniChart title="RAM" values={col("ram")} max={100} unit="%" color="#a78bfa" />
        <MiniChart title="GPU" values={col("gpu")} max={100} unit="%" color="#84cc16" note="Ekran kartı çalışırken ölçülür" />
        <MiniChart title="CPU sıcaklığı" values={col("temp")} max={100} unit="°C" color="#ff9f0a" />
        <MiniChart title="CPU hızı" values={col("ghz")} max={Math.max(5, ...col("ghz"))} unit=" GHz" color="#38bdf8" />
        <MiniChart title="İndirme" values={col("down").map((v) => v / 1048576)} max={Math.max(1, maxNet)} unit=" MB/sn" color="#f59e0b" />
        <MiniChart title="Boş disk (C:)" values={col("disk_gb")} max={Math.max(50, ...col("disk_gb"))} unit=" GB" color="#60a5fa" />
        {hasFps && <MiniChart title="FPS" values={col("fps")} max={Math.max(60, ...col("fps"))} unit="" color="#f472b6" />}
      </div>
    </div>
  );
}

function MemoryView() {
  const [top, setTop] = useState<Top | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const read = useCallback(() => invoke<Top>("monitor_top").then(setTop).catch(() => { }), []);
  useEffect(() => { read(); const t = setInterval(read, 8000); return () => clearInterval(t); }, [read]);
  const trim = async (name: string | null) => {
    const mb = await invoke<number>("trim_memory", { name }).catch(() => 0);
    setMsg(`${name ?? "Tüm uygulamalar"}: ${mb} MB boşaldı`);
    setTimeout(read, 1500);
  };
  const max = Math.max(1, ...(top?.ram.map((r) => r.ram_mb) ?? [1]));
  return (
    <div className="cu-view">
      <div className="as-note">Bir uygulamanın kullanılmayan belleğini Windows'a geri verir. Uygulama ihtiyaç duyunca yeniden alır, yani RAM'i şimdi açar ama kalıcı bir sınır koymaz. Çalışan uygulamalara zarar vermez.</div>
      {msg && <div className="as-ok">{msg}</div>}
      <div className="as-mem">
        {top?.ram.map((r) => (
          <div key={r.name} className="as-mrow">
            <AppIcon path={null} name={r.name} size={22} />
            <span className="as-mname">{r.name}</span>
            <i><u style={{ width: `${(r.ram_mb / max) * 100}%` }} /></i>
            <b>{gb(r.ram_mb * 1048576)}</b>
            <button onClick={() => trim(r.name)}>Küçült</button>
          </div>
        ))}
        {top && top.ram.length === 0 && <div className="cu-muted">Liste henüz hazır değil (ilk okuma 15 saniye sürer).</div>}
      </div>
      <button className="as-wide" onClick={() => trim(null)}>Tüm uygulamaların belleğini küçült</button>
    </div>
  );
}

function CleanupView() {
  const [cats, setCats] = useState<Category[] | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [freed, setFreed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const scan = useCallback(() => { setCats(null); invoke<Category[]>("cleanup_scan").then(setCats).catch(() => setCats([])); }, []);
  useEffect(() => { scan(); }, [scan]);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(null), 4000); return () => clearTimeout(t); }, [sure]);
  const total = useMemo(() => cats?.reduce((n, c) => n + c.bytes, 0) ?? 0, [cats]);
  const run = async (id: string) => {
    if (sure !== id) { setSure(id); return; }
    setSure(null); setBusy(id);
    const b = await invoke<number>("cleanup_run", { id }).catch(() => 0);
    setBusy(null); setFreed(`${gb(b)} açıldı`);
    scan();
  };
  return (
    <div className="cu-view">
      <div className="as-note">Yalnızca güvenle silinebilen, programların yeniden oluşturduğu dosyalar listelenir. Silinenler geri dönüşüm kutusuna gitmez. İndirilenler ve belgelerine dokunulmaz.</div>
      {freed && <div className="as-ok">{freed}</div>}
      {cats === null && <div className="cu-muted">Taranıyor… (birkaç saniye sürebilir)</div>}
      {cats && <div className="as-total">Silinebilir toplam: <b>{gb(total)}</b></div>}
      <div className="as-clean">
        {cats?.map((c) => (
          <div key={c.id} className="as-crow">
            <div><b>{c.label}</b><span>{c.note}</span></div>
            <em>{gb(c.bytes)}</em>
            <button disabled={c.bytes === 0 || busy !== null} className={sure === c.id ? "sure" : ""} onClick={() => run(c.id)}>
              {busy === c.id ? "Siliniyor…" : sure === c.id ? "Emin misin?" : "Sil"}
            </button>
          </div>
        ))}
      </div>
      <button className="as-wide" onClick={() => invoke("empty_recycle_bin").catch(() => { })}>Geri dönüşüm kutusunu boşalt (Windows onay sorar)</button>
    </div>
  );
}

function Assistant() {
  const [tab, setTab] = useState<"usage" | "week" | "input" | "events" | "charts" | "memory" | "clean" | "shares">("usage");
  // The quick search can ask for a tab before opening the window.
  useEffect(() => {
    const jump = () => {
      const want = localStorage.getItem("portik-assistant-tab");
      if (!want) return;
      localStorage.removeItem("portik-assistant-tab");
      setTab(want as "shares");
    };
    jump();
    const un = appWindow.onFocusChanged(({ payload }) => { if (payload) jump(); });
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => initTheme(), []);
  useEffect(() => {
    appWindow.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] }).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => e.preventDefault();
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  const tabs: [typeof tab, string, typeof Activity, string][] = [["usage", "Kullanım", Clock, "#a78bfa"], ["week", "Özet", CalendarDays, "#34d399"], ["input", "Klavye ve fare", Keyboard, "#38bdf8"], ["events", "Olaylar", Zap, "#f87171"], ["charts", "Grafik", ChartLine, "#22d3ee"], ["memory", "Bellek", MemoryStick, "#818cf8"], ["clean", "Temizlik", Trash2, "#fbbf24"], ["shares", "Paylaşımlar", Share2, "#f472b6"]];
  return (
    <div className="cw cu">
      <div className="cw-titlebar" data-tauri-drag-region>
        <span className="cw-title-text" data-tauri-drag-region><span className="ui-tile small" style={{ ["--tool" as string]: "#22d3ee" }}><Activity size={13} /></span>Sistem asistanı</span>
        <WindowControls />
      </div>
      <div className="cu-bar"><div className="cu-tabs">{tabs.map(([k, l, Icon, color]) => <button key={k} className={tab === k ? "on" : ""} style={{ ["--tool" as string]: color }} onClick={() => setTab(k)}><Icon size={13} />{l}</button>)}</div></div>
      <div className="cu-scroll">
        {tab === "usage" ? <UsageView /> : tab === "week" ? <SummaryView /> : tab === "input" ? <InputView /> : tab === "events" ? <EventsView /> : tab === "charts" ? <ChartsView /> : tab === "memory" ? <MemoryView /> : tab === "shares" ? <SharesView /> : <CleanupView />}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Assistant /></Boundary></StrictMode>);
