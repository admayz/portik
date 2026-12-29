import { percent, uiLanguage, uiLocale } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { Check, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { getWeatherIcon, WMO_CODES } from "./hooks/useWeather";
import { useForecast } from "./hooks/useForecast";
import { Spark } from "./components/SystemPanel";
import { LyricsPanel } from "./components/ExtraPanels";
import { AppIcon } from "./components/AppIcon";
import { MusicCard } from "./components/MusicCard";
import { iconFor, useAudioOutputs } from "./components/AudioOutputs";
import { SongPanel } from "./components/SongPanel";
import { agentStep, clock, type AgentActivity } from "./components/AgentStatus";
import { useT } from "./i18n";
import { useWeather } from "./hooks/useWeather";
import { readArray } from "./stored";
import { CLAUDE_CODE, METER, money, reading, serviceName, silence, tokens, until, useAiUsage, type Account, type Lim, type Limits, type Service, type Usage } from "./aiUsage";

const params = new URLSearchParams(location.search);
const kind = params.get("kind") ?? "clock";
const id = params.get("id") ?? "";
const startW = Number(params.get("w") ?? 0);
const startH = Number(params.get("h") ?? 0);

/** Runs `fn` every `ms`, but only while some of this widget can actually be seen behind the open windows. */
function useLive(fn: () => void, ms: number, deps: unknown[] = []) {
  useEffect(() => {
    let last = 0;
    const tick = () => {
      if (Date.now() - last < ms - 300) return;
      invoke<boolean>("widget_visible").catch(() => true).then((seen) => {
        if (!seen) return;
        last = Date.now();
        fn();
      });
    };
    tick();
    const t = setInterval(tick, Math.min(ms, 3000));
    return () => clearInterval(t);
  }, deps);
}

/** The title line every list-like widget shares: its name in its one colour, a quiet detail on the right. */
const Head = ({ title, color, right }: { title: string; color: string; right?: React.ReactNode }) => (
  <div className="w-head"><span style={{ color }}>{title}</span>{right && <em>{right}</em>}</div>
);

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Shows minutes only: keeping the same value skips the re-render.
    const t = setInterval(() => setNow((p) => (new Date().getMinutes() === p.getMinutes() ? p : new Date())), 1000);
    return () => clearInterval(t);
  }, []);
  const [h, m] = now.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" }).split(":");
  return (
    <div className="w-clock">
      <div className="w-cin">
        <b><span>{h}</span><i>:</i><span>{m}</span></b>
        <em>{now.toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long" })}</em>
        {/* The day in 24 hours: how much of it is gone. */}
        <div className="w-cday">{Array.from({ length: 24 }, (_, i) => <u key={i} className={i < now.getHours() ? "past" : i === now.getHours() ? "now" : ""} />)}</div>
      </div>
    </div>
  );
}

const day = (d: string) => new Date(d).toLocaleDateString(uiLocale(), { weekday: "short" });

/** Open-Meteo weather code -> the sky the card is painted with. */
const sky = (code: number, isDay: boolean) =>
  code >= 95 ? "storm" : (code >= 71 && code <= 77) || code === 85 || code === 86 ? "snow" : code >= 51 ? "rain" : code >= 2 ? "cloud" : isDay ? "sun" : "night";

const CONDITION: Record<string, string> = {
  "Clear": "Açık", "Mostly Clear": "Az bulutlu", "Partly Cloudy": "Parçalı bulutlu", "Overcast": "Kapalı", "Foggy": "Sisli",
  "Drizzle": "Çisenti", "Freezing Drizzle": "Buzlu çisenti", "Rainy": "Yağmurlu", "Freezing Rain": "Donan yağmur",
  "Rain Showers": "Sağanak", "Snowy": "Karlı", "Snow Showers": "Kar sağanağı", "Stormy": "Fırtınalı",
};

function Weather({ size, width }: { size: number; width: number }) {
  const { cityName } = useWeather(true);
  const f = useForecast();
  const now = f?.now;
  const hours = width < 240 ? 4 : width < 280 ? 5 : 6; // as many as fit side by side
  const condition = now ? WMO_CODES[now.code] ?? "Clear" : "";
  const Icon = getWeatherIcon(condition, now?.day ?? true);
  const icon = (code: number, dayTime = true) => getWeatherIcon(WMO_CODES[code] ?? "Clear", dayTime);
  const today = f?.days[0];
  const week = f?.days.slice(0, 5) ?? [];
  const lo = Math.min(...week.map((d) => d.min)), span = Math.max(1, Math.max(...week.map((d) => d.max)) - lo);
  return (
    <div className={`w-weather s${size}${width < 280 ? " narrow" : ""} sky-${now ? sky(now.code, now.day) : "night"}`}>
      <div className="w-wtop">
        <div className="w-wplace">
          <span>{cityName || "Hava durumu"}</span>
          <b>{now ? `${now.temp}°` : "—"}</b>
        </div>
        <div className="w-wcond">
          <Icon size={30} strokeWidth={1.7} className="w-wicon" />
          <span>{CONDITION[condition] ?? ""}</span>
          {today && <em>En yüksek {today.max}° · en düşük {today.min}°</em>}
        </div>
      </div>
      {size >= 1 && f && (
        <div className="w-whours" style={{ gridTemplateColumns: `repeat(${hours}, 1fr)` }}>
          {f.hours.slice(0, hours).map((h, i) => { const I = icon(h.code, h.day); return (
            <div key={i}>
              <em>{i === 0 ? "Şimdi" : h.t}</em>
              <I size={18} strokeWidth={1.8} />
              <i>{h.rain >= 30 ? percent(h.rain) : ""}</i>
              <b>{h.temp}°</b>
            </div>
          ); })}
        </div>
      )}
      {size === 2 && f && (
        <div className="w-wdays">
          {week.map((d, i) => { const I = icon(d.code); return (
            <div key={d.d}>
              <em>{i === 0 ? "Bugün" : day(d.d)}</em>
              <I size={17} strokeWidth={1.8} />
              <i>{d.min}°</i>
              <s><u style={{ left: `${((d.min - lo) / span) * 100}%`, right: `${100 - ((d.max - lo) / span) * 100}%` }} /></s>
              <b>{d.max}°</b>
            </div>
          ); })}
        </div>
      )}
    </div>
  );
}

type Metrics = { cpu: number; ram: number; gpu: number | null; disk_free_gb: number; net_up: number; net_down: number; ram_total_gb: number };
type Nv = { temp_c: number; vram_used_mb: number; vram_total_mb: number };
type CpuInfo = { ghz: number | null; temp_c: number | null };
type FpsInfo = { fps: number | null; frame_ms: number | null; name: string | null; error: string | null };
const rate = (b: number) => (b >= 1048576 ? { v: (b / 1048576).toFixed(1), u: "MB/sn" } : { v: String(Math.round(b / 1024)), u: "KB/sn" });

function SysCard({ label, color, value, unit, sub, spark, wide, full, tip }: { label: string; color: string; value: string; unit?: string; sub?: string; spark?: React.ReactNode; wide?: boolean; full?: boolean; tip?: string }) {
  return (
    <div className={`w-sc${wide ? " wide" : ""}${full ? " full" : ""}${spark ? " has-spark" : ""}`} title={tip}>
      <span className="w-sclabel" style={{ color }}>{label}</span>
      <b className="w-scval">{unit === "%" ? percent(value) : <>{value}{unit && <small>{unit}</small>}</>}</b>
      <span className="w-scsub">{sub || " "}</span>
      {spark && <div className="w-scspark">{spark}</div>}
    </div>
  );
}

function System({ size }: { size: number }) {
  const [m, setM] = useState<Metrics>({ cpu: 0, ram: 0, gpu: null, disk_free_gb: 0, net_up: 0, net_down: 0, ram_total_gb: 0 });
  const [hist, setHist] = useState<{ cpu: number[]; gpu: number[]; ram: number[]; net: number[] }>({ cpu: [], gpu: [], ram: [], net: [] });
  const [nv, setNv] = useState<Nv | null>(null);
  const [cpuInfo, setCpuInfo] = useState<CpuInfo>({ ghz: null, temp_c: null });
  const [fps, setFps] = useState<FpsInfo>({ fps: null, frame_ms: null, name: null, error: null });
  const [fpsHist, setFpsHist] = useState<number[]>([]);
  useLive(() => {
    invoke<Metrics>("get_system_metrics").then((x) => {
      setM(x);
      setHist((h) => ({ cpu: [...h.cpu.slice(-29), x.cpu], gpu: [...h.gpu.slice(-29), x.gpu ?? 0], ram: [...h.ram.slice(-29), x.ram], net: [...h.net.slice(-29), x.net_down] }));
      // NVML can wake a sleeping laptop GPU, so only ask while the GPU is actually busy.
      if ((x.gpu ?? 0) >= 10) invoke<Nv | null>("get_nvidia_stats").then((v) => v && setNv(v)).catch(() => { });
    }).catch(() => { });
    invoke<CpuInfo>("get_cpu_info").then(setCpuInfo).catch(() => { });
    if (size >= 1) invoke<FpsInfo>("get_fps").then((f) => { setFps(f); setFpsHist((h) => [...h.slice(-29), f.fps ?? 0]); }).catch(() => { });
  }, 3000, [size]);
  const usedGb = m.ram_total_gb ? (m.ram_total_gb * m.ram) / 100 : 0;
  const d = rate(m.net_down), u = rate(m.net_up);
  const sparks = size >= 1;
  const cpuSub = [cpuInfo.ghz ? `${cpuInfo.ghz.toFixed(2)} GHz` : null, cpuInfo.temp_c ? `${Math.round(cpuInfo.temp_c)}°C` : null].filter(Boolean).join(" · ");
  const gpuSub = nv ? `${nv.temp_c}°C · ${(nv.vram_used_mb / 1024).toFixed(1)}/${Math.round(nv.vram_total_mb / 1024)} GB` : "Boşta";
  const ramSub = usedGb ? `${usedGb.toFixed(1)} / ${Math.round(m.ram_total_gb)} GB` : "";
  return (
    <div className={`w-sgrid s${size}`} onClick={() => invoke("open_assistant_window").catch(() => { })} title="Sistem asistanı">
      <SysCard label="CPU" color="#2dd4bf" value={String(m.cpu)} unit="%" sub={cpuSub} spark={sparks && <Spark data={hist.cpu} color="#2dd4bf" />} />
      <SysCard label="GPU" color="#84cc16" value={m.gpu === null ? "—" : String(m.gpu)} unit={m.gpu === null ? "" : "%"} sub={gpuSub} spark={sparks && <Spark data={hist.gpu} color="#84cc16" />} />
      <SysCard label="RAM" color="#a78bfa" value={String(Math.round(m.ram))} unit="%" sub={ramSub} spark={sparks && <Spark data={hist.ram} color="#a78bfa" />} />
      {size >= 1 && <SysCard label="Ağ" color="#f59e0b" value={d.v} unit={d.u} sub={`↑ ${u.v} ${u.u}`} wide spark={<Spark data={hist.net} color="#f59e0b" max={Math.max(...hist.net, 100 * 1024)} />} />}
      {size >= 1 && (
        <SysCard
          label="FPS" color="#f472b6" value={fps.fps === null ? "—" : String(fps.fps)}
          sub={fps.error === "denied" ? "Windows izni gerekli" : fps.error ? "Okunamadı" : fps.fps === null ? "Oyun yok" : `${fps.name ?? ""} · ${fps.frame_ms?.toFixed(1)} ms`}
          tip={fps.error === "denied" ? "Hesabını 'Performans Günlüğü Kullanıcıları' grubuna ekleyip oturumu yeniden aç" : undefined}
          spark={<Spark data={fpsHist} color="#f472b6" max={Math.max(...fpsHist, 60)} />}
        />
      )}
      {size === 2 && <SysCard label="Disk" color="#38bdf8" value={String(m.disk_free_gb)} unit="GB" sub="boş alan" full />}
    </div>
  );
}

function Calendar() {
  const now = useNow(60_000);
  const y = now.getFullYear(), mo = now.getMonth();
  const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
  const rows = Math.ceil((lead + new Date(y, mo + 1, 0).getDate()) / 7);
  // Neighbouring months fill the first and last week, so the grid has no holes.
  const cells = Array.from({ length: rows * 7 }, (_, i) => new Date(y, mo, i - lead + 1));
  return (
    <div className="w-cal">
      <div className="w-chead">
        <b>{now.getDate()}</b>
        <div>
          <span>{now.toLocaleDateString(uiLocale(), { weekday: "long" })}</span>
          <em>{now.toLocaleDateString(uiLocale(), { month: "long", year: "numeric" })}</em>
        </div>
      </div>
      <div className="w-cgrid">
        {(uiLanguage() === "tr" ? ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]).map((d) => <em key={d}>{d}</em>)}
        {cells.map((c, i) => <span key={i} className={c.getMonth() !== mo ? "out" : c.getDate() === now.getDate() ? "today" : i % 7 > 4 ? "end" : ""}>{c.getDate()}</span>)}
      </div>
    </div>
  );
}

type Media = { title: string; artist: string; is_playing: boolean; has_media: boolean; artwork?: string[]; position_ms?: number; duration_ms?: number; position_updated_at?: number; seek_enabled?: boolean };
type MediaSession = { id: string; name: string; active: boolean };

function Music({ size }: { size: number }) {
  const [m, setM] = useState<Media | null>(null);
  const [at, setAt] = useState(Date.now());
  const [sessions, setSessions] = useState<MediaSession[]>([]);
  const art = useRef<string | undefined>(undefined);
  useEffect(() => {
    const apply = (i: Media | null | undefined) => {
      if (!i) return;
      if (i.artwork?.[0]) art.current = i.artwork[0];
      setM(i);
      setAt(Date.now());
    };
    invoke<Media | null>("get_media_info").then(apply).catch(() => { });
    const un = [
      listen<Media>("media-update", (e) => apply(e.payload)),
      listen<MediaSession[]>("media-sessions", (e) => setSessions(e.payload ?? [])),
    ];
    return () => { un.forEach((u) => u.then((f) => f())); };
  }, []);
  if (!m?.has_media) return <div className="w-agent"><Head title="Müzik" color="#1ed760" /><div className="w-astep w-idle">Çalan bir şey yok</div></div>;
  const dur = m.duration_ms ?? 0;
  return (
    <MusicCard
      size={size === 0 ? "s" : size === 1 ? "m" : "l"}
      title={m.title}
      artist={m.artist}
      source={(sessions.find((x) => x.active) ?? sessions[0])?.name}
      artUrl={art.current}
      playing={m.is_playing}
      positionMs={m.position_ms ?? 0}
      durationMs={dur}
      updatedAt={at}
      seekEnabled={m.seek_enabled ?? false}
      onPrev={() => invoke("media_previous")}
      onNext={() => invoke("media_next")}
      onToggle={() => invoke("media_play_pause")}
      tickMs={1000}
    >
      {size === 2 && (
        <div className="w-lyrics">
          <LyricsPanel title={m.title} artist={m.artist} durationMs={dur} positionMs={m.position_ms ?? 0} updatedAt={at} playing={m.is_playing} />
        </div>
      )}
    </MusicCard>
  );
}

function Note() {
  const key = `portik-widget-note-${id}`;
  const [text, setText] = useState(() => localStorage.getItem(key) ?? "");
  return (
    <div className="w-notewrap">
      <Head title="Not" color="#ffd60a" />
      <textarea
        className="w-note"
        value={text}
        placeholder="Not al…"
        spellCheck={false}
        onChange={(e) => { setText(e.target.value); localStorage.setItem(key, e.target.value); }}
      />
    </div>
  );
}

function Timer() {
  const [total, setTotal] = useState(25 * 60);
  const [left, setLeft] = useState(25 * 60);
  const [endAt, setEndAt] = useState<number | null>(null);
  useEffect(() => {
    if (endAt === null) return;
    const t = setInterval(() => {
      const r = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setLeft(r);
      if (r === 0) {
        setEndAt(null);
        emit("notification-toast", { app: "Zamanlayıcı", title: "Süre doldu", body: `${Math.round(total / 60)} dakika tamamlandı`, icon: null, aumid: "" });
      }
    }, 250);
    return () => clearInterval(t);
  }, [endAt, total]);
  const set = (min: number) => { setTotal(min * 60); setLeft(min * 60); setEndAt(null); };
  const toggle = () => setEndAt(endAt === null ? Date.now() + left * 1000 : null);
  return (
    <div className="w-timer">
      <Head title="Zamanlayıcı" color="#ff9f0a" right={`${total / 60} dk`} />
      <b>{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</b>
      <div className="w-tbar"><u style={{ width: `${total ? (left / total) * 100 : 0}%` }} /></div>
      <div className="w-trow">
        {[5, 10, 25].map((m) => <button key={m} className={total === m * 60 ? "on" : ""} title={`${m} dk`} onClick={() => set(m)}>{m}</button>)}
        <span />
        <button className="w-tplay" onClick={toggle}>{endAt === null ? <Play size={15} /> : <Pause size={15} />}</button>
        <button onClick={() => set(total / 60)}><RotateCcw size={14} /></button>
      </div>
    </div>
  );
}

type TodoItem = { t: string; done: boolean };

function Todo() {
  const key = `portik-widget-todo-${id}`;
  const [items, setItems] = useState(() => readArray<TodoItem>(key));
  const [draft, setDraft] = useState("");
  const save = (next: TodoItem[]) => { setItems(next); localStorage.setItem(key, JSON.stringify(next)); };
  return (
    <div className="w-todo">
      <Head title="Yapılacaklar" color="#30d158" right={items.length ? `${items.filter((x) => x.done).length}/${items.length}` : undefined} />
      <div className="w-tlist">
        {items.length === 0 && <span className="w-tempty">Henüz görev yok</span>}
        {items.map((it, i) => (
          <div key={i} className={`w-titem${it.done ? " done" : ""}`}>
            <button className="w-chk" onClick={() => save(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} aria-label="Tamamla" />
            <span>{it.t}</span>
            <button className="w-tdel" onClick={() => save(items.filter((_, j) => j !== i))} aria-label="Sil"><X size={12} /></button>
          </div>
        ))}
      </div>
      <input
        className="w-tinput"
        value={draft}
        placeholder="Görev ekle…"
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) { save([...items, { t: draft.trim(), done: false }]); setDraft(""); } }}
      />
    </div>
  );
}

function Agent() {
  const t = useT();
  const [a, setA] = useState<AgentActivity | null>(null);
  const since = useRef<number | null>(null);
  const now = useNow();
  useEffect(() => {
    const un = listen<AgentActivity | null>("agent-activity", (e) => {
      const n = e.payload;
      const running = n?.state === "working" || n?.state === "tool";
      if (running && since.current === null) since.current = Date.now();
      if (!running) since.current = null;
      setA(n);
    });
    return () => { un.then((f) => f()); };
  }, []);
  if (!a) return <div className="w-agent"><Head title="Ajan" color="#60a5fa" /><div className="w-astep w-idle">Boşta</div></div>;
  const step = agentStep(a, t);
  const running = a.state === "working" || a.state === "tool";
  return (
    <div className="w-agent">
      <Head title={a.name ?? t("agent.default")} color="#60a5fa" right={<>{a.project}<span className={`agent-dot ${a.state}`} /></>} />
      <div className="w-astep">{running ? step.verb : t(`agent.${a.state}`)}</div>
      <div className="w-atarget">{running ? step.target : ""}</div>
      {running && since.current && <span className="w-atime">{clock(now.getTime() - since.current)}</span>}
    </div>
  );
}

const barColor = (p: number) => (p >= 90 ? "#ff453a" : p >= 75 ? "#ff9f0a" : "var(--w-bar, #d97757)");

function Bar({ label, figure, pct, note }: { label: string; figure: string; pct: number | null; note?: string }) {
  return (
    <div className="w-lim">
      <div className="w-lhead"><span>{label}</span><b>{figure}</b></div>
      {pct !== null && <div className="w-lbar"><u style={{ width: `${pct}%`, background: barColor(pct) }} /></div>}
      {note && <em>{note}</em>}
    </div>
  );
}

function ClaudeCode({ limits, local, now }: { limits: Limits | null; local: Usage | null; now: number }) {
  const row = (label: string, lim: Lim | null | undefined, weekly?: boolean) => {
    if (!lim) return null;
    const pct = Math.min(100, Math.max(0, lim.used_pct));
    let note: string | undefined;
    if (lim.resets_at_ms) {
      note = `${until(lim.resets_at_ms, now)} sonra yenilenir`;
      if (weekly) note += ` · ${new Date(lim.resets_at_ms).toLocaleString(uiLocale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}`;
    }
    return <Bar label={label} figure={percent(Math.round(pct))} pct={pct} note={note} />;
  };
  return (
    <>
      {limits === null && <span className="w-tempty">Okunuyor…</span>}
      {limits?.error && <span className="w-lerr">{limits.error}</span>}
      {row("5 saatlik", limits?.five_hour)}
      {row("Haftalık", limits?.seven_day, true)}
      {row("Haftalık · Opus", limits?.seven_day_opus, true)}
      {row("Haftalık · Sonnet", limits?.seven_day_sonnet, true)}
      {local && <span className="w-unote">{`Bu bilgisayarda: 5 sa ${tokens(local.last_5h.input + local.last_5h.output)} · 24 sa ${tokens(local.last_24h.input + local.last_24h.output)} token`}</span>}
    </>
  );
}

function ServiceUsage({ service, account, now }: { service: Service; account?: Account; now: number }) {
  const why = silence(service.id, account);
  return (
    <>
      {account === undefined && <span className="w-tempty">Okunuyor…</span>}
      {account?.error && <span className="w-lerr">{account.error}</span>}
      {account?.balance.map((b) => <Bar key={b.currency} label="Bakiye" figure={money(b.amount, b.currency)} pct={null} />)}
      {account?.spent_month != null && <Bar label="Bu ay harcanan" figure={money(account.spent_month, "USD")} pct={null} />}
      {account?.meters.map((m) => {
        const { pct, text } = reading(m);
        return <Bar key={m.kind + m.model} label={m.model ?? METER[m.kind]} figure={text} pct={pct} note={m.resets_at_ms ? `${until(m.resets_at_ms, now)} sonra yenilenir` : undefined} />;
      })}
      {why && <span className="w-unote">{why}</span>}
      {service.requests > 0 && <span className="w-unote">{`Portik'ten, 24 sa: ${tokens(service.tokens)} token · ${service.requests} istek`}</span>}
    </>
  );
}

/** Every AI service the user added, one under the other; the list scrolls. */
function AiUsage() {
  const { services, accounts, limits, local, load } = useAiUsage();
  const now = useNow(30_000).getTime();
  useLive(load, 60_000);
  return (
    <div className="w-usage" onClick={() => invoke("open_claude_usage_window").catch(() => { })} title="Ayrıntılar">
      <Head title="Yapay zeka" color="#e9875f" right={limits?.plan} />
      <div className="w-ulist">
        {services === null && <span className="w-tempty">Okunuyor…</span>}
        {services?.length === 0 && <span className="w-unote">Ayarlar › Sor ve çeviri'den bir yapay zeka ekle</span>}
        {services?.map((s) => (
          <section key={s.id}>
            <h4>{serviceName(s.id)}</h4>
            {s.id === CLAUDE_CODE ? <ClaudeCode limits={limits} local={local} now={now} /> : <ServiceUsage service={s} account={accounts[s.id]} now={now} />}
          </section>
        ))}
      </div>
    </div>
  );
}

type Quote = { label: string; price: string; change: number | null };

function Markets() {
  const [q, setQ] = useState<Quote[]>([]);
  useLive(() => {
    const load = async () => {
      const out: Quote[] = [];
      try {
        const c = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true").then((r) => r.json());
        for (const [k, label] of [["bitcoin", "Bitcoin"], ["ethereum", "Ethereum"]] as const) {
          if (c[k]) out.push({ label, price: `$${Math.round(c[k].usd).toLocaleString(uiLocale())}`, change: c[k].usd_24h_change ?? null });
        }
      } catch { /* keep the other rows */ }
      try {
        const f = await fetch("https://open.er-api.com/v6/latest/USD").then((r) => r.json());
        const t = f.rates?.TRY, e = f.rates?.EUR;
        if (t) out.push({ label: "USD / TRY", price: t.toFixed(2).replace(".", ","), change: null });
        if (t && e) out.push({ label: "EUR / TRY", price: (t / e).toFixed(2).replace(".", ","), change: null });
      } catch { /* offline */ }
      if (out.length) setQ(out);
    };
    load();
  }, 60_000);
  return (
    <div className="w-markets">
      <Head title="Piyasa" color="#34d399" />
      {q.length === 0 && <span className="w-tempty">Yükleniyor…</span>}
      {q.map((x) => (
        <div key={x.label} className="w-qrow">
          <span>{x.label}</span>
          <b>{x.price}</b>
          <em className={x.change === null ? "" : x.change >= 0 ? "up" : "down"}>{x.change === null ? "" : `${x.change >= 0 ? "+" : "-"}${percent(Math.abs(x.change).toFixed(1))}`}</em>
        </div>
      ))}
      <span className="w-unote">Bilgi amaçlıdır, gecikmeli olabilir</span>
    </div>
  );
}

type Proc = { name: string; cpu: number; mem_mb: number; path: string | null };

function Processes() {
  const [p, setP] = useState<Proc[]>([]);
  useLive(() => { invoke<Proc[]>("top_processes").then(setP).catch(() => { }); }, 4000);
  return (
    <div className="w-procs">
      <Head title="İşlemler" color="#2dd4bf" right="CPU · bellek" />
      {p.length === 0 && <span className="w-tempty">Okunuyor…</span>}
      {p.map((x) => (
        <div key={x.name} className="w-prow">
          <span className="w-pn"><AppIcon path={x.path} name={x.name} size={18} /><span>{x.name}</span></span>
          <i><u style={{ width: `${Math.min(100, x.cpu)}%` }} /></i>
          <em>{percent(x.cpu.toFixed(0))}</em>
          <em>{x.mem_mb >= 1024 ? `${(x.mem_mb / 1024).toFixed(1)} GB` : `${x.mem_mb} MB`}</em>
        </div>
      ))}
    </div>
  );
}

type Box = { name: string; image: string; status: string; running: boolean };

function Docker() {
  const [c, setC] = useState<Box[] | null | undefined>(undefined);
  useLive(() => { invoke<Box[] | null>("docker_containers").then(setC).catch(() => setC(null)); }, 10_000);
  return (
    <div className="w-docker">
      <Head title="Docker" color="#38bdf8" right={c?.length ? `${c.filter((x) => x.running).length}/${c.length} çalışıyor` : undefined} />
      {c === undefined && <span className="w-tempty">Okunuyor…</span>}
      {c === null && <span className="w-tempty">Docker çalışmıyor ya da kurulu değil</span>}
      {c?.length === 0 && <span className="w-tempty">Konteyner yok</span>}
      {c?.map((x) => (
        <div key={x.name} className="w-crow">
          <i className={x.running ? "up" : ""} />
          <span>{x.name}</span>
          <em>{x.running ? x.status.replace(/^Up /, "") : "durdu"}</em>
        </div>
      ))}
    </div>
  );
}

type Vol = { volume: number; is_muted: boolean };

function Audio() {
  const { devices, pick } = useAudioOutputs();
  const [vol, setVol] = useState<Vol>({ volume: 0, is_muted: false });
  const [list, setList] = useState<typeof devices | null>(null);
  useEffect(() => {
    invoke<Vol>("get_volume_state").then(setVol).catch(() => { });
    const un = listen<Vol>("volume-change", (e) => setVol(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  // Devices come and go (a headset is switched on), and the default can be changed elsewhere.
  useLive(() => { invoke<typeof devices>("get_audio_devices").then(setList).catch(() => { }); }, 5000);
  const shown = (list ?? devices).map((d) => d);
  const choose = (id: string) => { setList(shown.map((d) => ({ ...d, is_default: d.id === id }))); pick(id); };
  const pct = Math.round(vol.volume * 100);
  return (
    <div className="w-audio">
      <Head title="Ses" color="#c084fc" right={vol.is_muted ? "Sessiz" : percent(pct)} />
      <div className="w-vol">
        <button onClick={() => invoke("toggle_mute").catch(() => { })} aria-label="Sesi aç veya kapat">{vol.is_muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
        <input type="range" min={0} max={100} value={pct} aria-label="Ses düzeyi" style={{ "--p": `${pct}%` } as React.CSSProperties}
          onChange={(e) => { const v = +e.target.value / 100; setVol({ volume: v, is_muted: false }); invoke("set_volume", { volume: v }).catch(() => { }); }} />
      </div>
      <div className="w-outs">
        {shown.map((d) => { const I = iconFor(d.name); return (
          <button key={d.id} className={d.is_default ? "on" : ""} onClick={() => choose(d.id)} title={d.name}>
            <I size={15} /><span>{d.name}</span>{d.is_default && <Check size={14} />}
          </button>
        ); })}
      </div>
    </div>
  );
}

type GameInfo = { name: string; start: number; end: number; secs: number; fps_sum: number; stutters: number; worst: number | null; cpu_temp: number | null; gpu_temp: number | null; held: string[]; live: boolean };

function Game() {
  const [g, setG] = useState<GameInfo | null>(null);
  useLive(() => { invoke<GameInfo | null>("monitor_game").then(setG).catch(() => { }); }, 5000);
  const open = () => invoke("open_assistant_window").catch(() => { });
  if (!g) return (
    <div className="w-game" onClick={open}>
      <Head title="Oyun özeti" color="#f472b6" />
      <div className="w-astep w-idle">Kayıt yok</div>
      <span className="w-gnote">2 dakikadan uzun oynayınca burada görünür.</span>
    </div>
  );
  const mins = Math.max(1, Math.round(g.secs / 60));
  const when = new Date(g.start);
  const day = when.toDateString() === new Date().toDateString() ? "Bugün" : when.toLocaleDateString(uiLocale(), { day: "numeric", month: "short" });
  return (
    <div className="w-game" onClick={open} title="Olay kayıtlarını aç">
      <Head title="Oyun özeti" color="#f472b6" right={g.live ? "Şimdi" : `${day} ${when.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" })}`} />
      <div className="w-gname">{g.name}<em>{mins >= 60 ? `${Math.floor(mins / 60)} sa ${mins % 60} dk` : `${mins} dk`}</em></div>
      <div className="w-gstats">
        <div><b>{Math.round(g.fps_sum / Math.max(1, g.secs))}</b><em>ortalama FPS</em></div>
        <div><b className={g.stutters ? "bad" : ""}>{g.stutters}</b><em>takılma{g.worst !== null ? ` · en düşük ${g.worst}` : ""}</em></div>
        <div><b>{g.cpu_temp ? `${Math.round(g.cpu_temp)}°` : "—"}</b><em>CPU en yüksek</em></div>
        <div><b>{g.gpu_temp ? `${g.gpu_temp}°` : "—"}</b><em>GPU en yüksek</em></div>
      </div>
      {g.held.length > 0 && <span className="w-gnote bad">Ekran kartı kısıldı: {g.held.join(", ")}</span>}
    </div>
  );
}

function Shazam() {
  return (
    <div className="w-song">
      <Head title="Şarkı tanı" color="#38bdf8" />
      <SongPanel />
    </div>
  );
}

const BODY: Record<string, (p: { size: number; width: number }) => React.JSX.Element> = {
  clock: Clock, weather: Weather, system: System, calendar: Calendar, music: Music, note: Note, timer: Timer, todo: Todo,
  agent: Agent, claude: AiUsage, markets: Markets, processes: Processes, docker: Docker, audio: Audio, game: Game, shazam: Shazam,
};
/** Default card size per kind (matches the Rust side); the content of fixed-layout kinds scales from these. */
const BASE: Record<string, [number, number]> = {
  clock: [230, 120], weather: [320, 200], system: [450, 270], calendar: [270, 270], music: [380, 236], note: [250, 210],
  timer: [230, 140], todo: [260, 250], agent: [270, 120], claude: [300, 250], markets: [270, 190], docker: [300, 190], processes: [300, 200], audio: [280, 230], game: [300, 190], shazam: [280, 250],
};
/** Kinds that show more or less as they are dragged bigger; the others scale. */
const RICH = new Set(["weather", "system", "music"]);
const LIMITS: Record<string, [number, number, number, number]> = {
  clock: [160, 90, 480, 260], weather: [200, 110, 480, 420], system: [300, 130, 560, 480], calendar: [220, 230, 480, 520], music: [300, 140, 520, 480],
  note: [180, 140, 480, 520], timer: [180, 126, 420, 300], todo: [200, 160, 460, 520], agent: [220, 100, 480, 260], claude: [240, 170, 480, 420],
  markets: [220, 150, 460, 360], docker: [240, 150, 520, 420], processes: [240, 160, 520, 420], audio: [230, 160, 460, 460], game: [250, 160, 480, 340], shazam: [220, 170, 460, 520],
};

/** What a rich widget shows at this height: 0 compact, 1 medium, 2 full. */
const tierOf = (k: string, h: number) => (k === "weather" ? (h < 170 ? 0 : h < 300 ? 1 : 2) : k === "system" ? (h < 190 ? 0 : h < 310 ? 1 : 2) : k === "music" ? (h < 225 ? 0 : h < 330 ? 1 : 2) : 1);

/** The size each tier of these is drawn for: dragged bigger, their type grows with the card instead of leaving it empty. */
const TIER_BASE: Record<string, [number, number][]> = {
  system: [[450, 190], [450, 270], [380, 310]],
  music: [[300, 140], [380, 236], [380, 330]],
};

export const WIDGET_STYLE_KEY = "portik-widget-style";
const readStyle = () => localStorage.getItem(WIDGET_STYLE_KEY) || "matte";

export function Widget() {
  const Body = BODY[kind] ?? Clock;
  const base = BASE[kind] ?? [260, 180];
  const lim = LIMITS[kind] ?? [160, 100, 520, 520];
  const [dim, setDim] = useState({ w: startW || base[0], h: startH || base[1] });
  const [style, setStyle] = useState(readStyle);
  useEffect(() => {
    const un = listen<{ id: string; w: number; h: number }>("widget-size", (e) => { if (e.payload.id === id) setDim({ w: e.payload.w, h: e.payload.h }); });
    // The appearance is chosen in the dock's library, another window of the same app: localStorage tells us.
    const onStorage = (e: StorageEvent) => { if (e.key === WIDGET_STYLE_KEY) setStyle(readStyle()); };
    window.addEventListener("storage", onStorage);
    return () => { un.then((f) => f()); window.removeEventListener("storage", onStorage); };
  }, []);
  // Remember where the user dropped it.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const un = getCurrentWindow().onMoved(({ payload }) => {
      clearTimeout(timer);
      timer = setTimeout(() => invoke("save_widget_pos", { id, x: payload.x, y: payload.y }).catch(() => { }), 400);
    });
    return () => { clearTimeout(timer); un.then((f) => f()); };
  }, []);

  // Resize by dragging the corner: the window follows live, the final size is saved on release.
  const grip = useRef<{ x: number; y: number; w: number; h: number; w2: number; h2: number; raf: number } | null>(null);
  const push = (commit: boolean) => {
    const g = grip.current;
    if (g) invoke("set_widget_size", { id, w: g.w2, h: g.h2, commit }).catch(() => { });
  };
  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = { x: e.clientX, y: e.clientY, w: dim.w, h: dim.h, w2: dim.w, h2: dim.h, raf: 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = grip.current;
    if (!g) return;
    g.w2 = Math.min(lim[2], Math.max(lim[0], g.w + e.clientX - g.x));
    g.h2 = Math.min(lim[3], Math.max(lim[1], g.h + e.clientY - g.y));
    if (!g.raf) g.raf = requestAnimationFrame(() => { g.raf = 0; push(false); });
  };
  const onUp = () => { if (grip.current) { cancelAnimationFrame(grip.current.raf); push(true); grip.current = null; } };

  const tier = tierOf(kind, dim.h);
  const tierBase = TIER_BASE[kind]?.[tier];
  const k = tierBase ? Math.min(1.5, Math.max(1, Math.min(dim.w / tierBase[0], dim.h / tierBase[1]))) : RICH.has(kind) ? 1 : Math.min(1.9, Math.max(0.7, Math.min(dim.w / base[0], dim.h / base[1])));
  return (
    <div className={`w-card w-${kind}-card w-style-${style}`}>
      {kind === "note" || kind === "todo" ? <div className="w-drag w-drag-top" data-tauri-drag-region /> : <div className="w-drag" data-tauri-drag-region />}
      <div className="w-zoom" style={{ zoom: k, width: "100%", height: "100%" }}><Body size={tier} width={dim.w} /></div>
      <button className="w-close" onClick={() => invoke("remove_widget", { id }).catch(() => { })} aria-label="Kaldır"><X size={12} /></button>
      <div className="w-grip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-label="Boyutlandır">
        <svg width="12" height="12" viewBox="0 0 12 12"><path d="M11 3 3 11M11 7 7 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
      </div>
    </div>
  );
}
