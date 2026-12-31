import { uiLocale, useT } from "../i18n";
import { findLoginCode } from "../loginCode";
import { ToastIcon } from "./AppIcon";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { motion } from "framer-motion";
import { MicVocal, type LucideProps, Sun, SunDim, Volume, Volume1, Volume2, VolumeX, BatteryCharging, BatteryMedium, Bell, House, CalendarDays, ClipboardList, Cpu, Inbox, LayoutGrid, Music, SlidersHorizontal, MessageCircle, Languages, Mic, MicOff, Pin, PinOff } from "lucide-react";
import { takeKeyboard } from "../keyboardHold";

const TAB_ICONS: Record<string, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  "command-center": SlidersHorizontal, status: House, system: Cpu, music: Music, calendar: CalendarDays,
  shelf: Inbox, notifications: Bell, apps: LayoutGrid, clipboard: ClipboardList, lyrics: MicVocal, ask: MessageCircle, translate: Languages,
};
const TAB_NAMES: Record<string, string> = {
  "command-center": "Denetim Merkezi", status: "Özet", system: "Sistem", music: "Müzik", calendar: "Takvim",
  shelf: "Raf", notifications: "Bildirimler", apps: "Uygulamalar", clipboard: "Pano", lyrics: "Sözler", ask: "Sor (Alt+Shift+A)", translate: "Çeviri (Alt+Shift+Y)",
};

export function PanelTabs({ modes, current, badge, onSelect }: { modes: string[]; current: string; badge?: string; onSelect: (m: string) => void }) {
  return (
    <div className="panel-tabs" onClick={(e) => e.stopPropagation()}>
      {modes.map((m) => {
        const Icon = TAB_ICONS[m];
        if (!Icon) return null;
        return (
          <button key={m} className={`panel-tab${m === current ? " active" : ""}`} title={TAB_NAMES[m]} aria-label={TAB_NAMES[m]} onClick={() => onSelect(m)}>
            {m === current && <motion.span layoutId="panel-tab-pill" className="panel-tab-pill" transition={{ type: "spring", stiffness: 520, damping: 38 }} />}
            <Icon size={15} strokeWidth={1.9} />
            {badge === m && <i className="panel-tab-dot" />}
          </button>
        );
      })}
    </div>
  );
}

export type ToastItem = { app: string; title: string; body: string; icon?: string; aumid?: string; url?: string; path?: string; at: number };

/** Bring the sender forward: stream cards open their channel, app notifications activate the app. */
export function openToast(t: { aumid?: string; url?: string; path?: string }) {
  if (t.path) invoke("open_download", { path: t.path, reveal: true }).catch(() => { });
  else if (t.url) openUrl(t.url).catch(() => { });
  else if (t.aumid) invoke("open_app", { appName: "shell:AppsFolder\\" + t.aumid, args: null }).catch(() => { });
}

/** The sign-in code of another program's notification, if it holds one. */
export const codeOf = (t: { aumid?: string; title: string; body: string }) => (t.aumid ? findLoginCode(t.title, t.body) : null);

// Marked as a secret, so neither Portik's clipboard history nor Windows' keeps it.
export function CopyCode({ code, onDone }: { code: string; onDone?: () => void }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <div className="toast-actions">
      <button onClick={(e) => {
        e.stopPropagation();
        invoke<boolean>("copy_secret", { text: code }).then((ok) => { if (ok) { setDone(true); onDone?.(); } }).catch(() => { });
      }}>{done ? t("toast.codeCopied") : t("toast.copyCode", { code })}</button>
    </div>
  );
}

const timeAgo = (at: number) => {
  const m = Math.floor((Date.now() - at) / 60000);
  if (m < 1) return "şimdi";
  if (m < 60) return `${m} dk`;
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

function Empty({ text }: { text: string }) {
  return <div className="xp-empty">{text}</div>;
}

export function NotificationsPanel({ items, onClear }: { items: ToastItem[]; onClear: () => void }) {
  const clickable = (n: ToastItem) => !!(n.url || n.aumid || n.path);
  return (
    <div className="xp">
      <div className="xp-head">
        <b>Bildirimler</b>
        {items.length > 0 && <button className="xp-btn" onClick={onClear}>Temizle</button>}
      </div>
      {items.length === 0 ? <Empty text="Henüz bildirim yok" /> : (
        <div className="xp-list xp-scroll">
          {items.map((n) => (
            <div className={`xp-row${clickable(n) ? " xp-click" : ""}`} key={n.at + n.title} onClick={() => openToast(n)}>
              <ToastIcon icon={n.icon} app={n.app} aumid={n.aumid} size={34} />
              <div className="xp-text">
                <span className="xp-meta">{n.app} · {timeAgo(n.at)}</span>
                {n.title && <b>{n.title}</b>}
                {n.body && <span className="xp-body">{n.body}</span>}
                {codeOf(n) && <CopyCode code={codeOf(n)!} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type App = { name: string; path: string; args?: string };
// Icons are fetched once per session and shared across panel opens.
const iconCache = new Map<string, string | null>();

/** `onCount` tells the notch how many there are, so it is only as tall as their rows. */
export function AppsPanel({ onCount }: { onCount: (n: number) => void }) {
  const [apps, setApps] = useState<App[]>([]);
  const [icons, setIcons] = useState<Record<string, string | null>>({});
  useEffect(() => {
    invoke<App[]>("load_pinned_apps").then((list) => {
      setApps(list);
      onCount(list.length);
      list.forEach((a) => {
        if (iconCache.has(a.path)) { setIcons((m) => ({ ...m, [a.path]: iconCache.get(a.path)! })); return; }
        invoke<string | null>("get_app_icon", { path: a.path, name: a.name, hwnd: null })
          .then((icon) => { iconCache.set(a.path, icon); setIcons((m) => ({ ...m, [a.path]: icon })); })
          .catch(() => { });
      });
    }).catch(() => { });
  }, []);
  if (apps.length === 0) return <div className="xp"><Empty text="Sabitlenmiş uygulama yok" /></div>;
  return (
    <div className="xp xp-apps xp-scroll">
      {apps.map((a) => (
        <button key={a.path} className="xp-app" title={a.name} onClick={() => invoke("open_app", { appName: a.path, args: a.args ?? null }).catch(() => { })}>
          {icons[a.path] ? <img src={icons[a.path]!} alt="" draggable={false} /> : <span className="xp-letter">{a.name.charAt(0)}</span>}
          <span>{a.name}</span>
        </button>
      ))}
    </div>
  );
}

export function ClipboardPanel() {
  const [items, setItems] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    invoke<string[]>("get_clipboard_history").then(setItems).catch(() => { });
    const un = listen<string[]>("clipboard-history", (e) => setItems(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  const copy = (t: string) => invoke<boolean>("copy_to_clipboard", { text: t }).then((ok) => {
    if (!ok) return;
    setCopied(t);
    setTimeout(() => setCopied((c) => (c === t ? null : c)), 1200);
  });
  return (
    <div className="xp">
      <div className="xp-head">
        <b>Pano</b>
        {items.length > 0 && <button className="xp-btn" onClick={() => invoke("clear_clipboard_history").then(() => setItems([]))}>Temizle</button>}
      </div>
      {items.length === 0 ? <Empty text="Kopyaladığın metinler burada görünecek" /> : (
        <div className="xp-list xp-scroll">
          {items.map((t) => (
            <div className="xp-clip-wrap" key={t}>
              <button className="xp-row xp-clip" onClick={() => copy(t)} title="Tıkla ve tekrar kopyala">
                <span className="xp-body">{t}</span>
                {copied === t && <em>Kopyalandı</em>}
              </button>
              <span className="xp-clip-acts">
                <button onClick={() => invoke("notch_fill", { tab: "translate", kind: "source", text: t })}>Çevir</button>
                <button onClick={() => invoke("notch_fill", { tab: "ask", kind: "context", text: t })}>Sor</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Gives this window the keyboard while a field is focused. A field that is unmounted gets no blur, so that lets go too. */
export function useKeyboardHold() {
  const release = useRef<(() => void) | null>(null);
  const hold = (enabled: boolean, onTaken?: () => void) => {
    if (enabled) release.current = takeKeyboard(onTaken);
    else { release.current?.(); release.current = null; }
  };
  useEffect(() => () => hold(false), []);
  return hold;
}

type IconT = ComponentType<LucideProps>;
type Ev = { title: string; start: number; end: number; allDay: boolean; color: string | null };

export function SummaryPanel({ hour12, weather, battery, events }: {
  hour12: boolean;
  weather: { temp: string; label: string; city: string; Icon: IconT; air: { text: string; tip: string; color: string } | null } | null;
  battery: { level: number; charging: boolean; text: string } | null;
  events: Ev[];
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const hold = useKeyboardHold();
  const [note, setNote] = useState(() => localStorage.getItem("portik-quick-note") ?? "");
  const saveNote = (v: string) => { setNote(v); localStorage.setItem("portik-quick-note", v); };
  const next = events
    .filter((e) => e.end > now.getTime() && e.start < now.getTime() + 48 * 3600_000)
    .sort((a, b) => a.start - b.start)[0];
  const when = (e: Ev) => {
    if (e.start <= now.getTime()) return "şu an";
    const d = new Date(e.start);
    const day = d.toDateString() === now.toDateString() ? "" : "yarın ";
    return e.allDay ? (day ? "yarın" : "bugün") : `${day}${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12 })}`;
  };
  return (
    <div className="sum">
      <div className="sum-top">
        <div className="sum-clock">
          <b>{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12 })}</b>
          <span>{now.toLocaleDateString(uiLocale(), { weekday: "long", day: "numeric", month: "long" })}</span>
        </div>
        {weather && (
          <div className="sum-weather">
            <weather.Icon size={30} strokeWidth={1.8} />
            <div>
              <b>{weather.temp}</b>
              <span>{weather.label}{weather.city ? ` · ${weather.city}` : ""}</span>
              {weather.air && <span title={weather.air.tip}><i className="air-dot" style={{ background: weather.air.color }} />{weather.air.text}</span>}
            </div>
          </div>
        )}
      </div>
      <input
        className="sum-note"
        value={note}
        placeholder="Hızlı not…"
        spellCheck={false}
        onChange={(e) => saveNote(e.target.value)}
        onFocus={() => hold(true)}
        onBlur={() => hold(false)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur(); }}
      />
      <div className="sum-chips">
        {battery && (
          <span className="sum-chip" title={battery.text}>
            {battery.charging ? <BatteryCharging size={13} /> : <BatteryMedium size={13} />} %{battery.level}{battery.charging ? " · şarj oluyor" : ""}
          </span>
        )}
        <span className="sum-chip sum-event">
          {next
            ? <><i style={{ background: next.color ?? "var(--portik-accent, #0a84ff)" }} />{when(next)} · {next.title}</>
            : "Yaklaşan etkinlik yok"}
        </span>
      </div>
    </div>
  );
}

export type Hud = { kind: "volume" | "brightness" | "mic" | "ontop"; value: number; muted: boolean };

export function NotchHud({ hud }: { hud: Hud }) {
  if (hud.kind === "mic") {
    // value 0: there is no microphone to switch.
    return (
      <div className="hud">
        {hud.muted || !hud.value ? <MicOff size={15} strokeWidth={2.2} color="#ff453a" /> : <Mic size={15} strokeWidth={2.2} />}
        <span>{!hud.value ? "Mikrofon bulunamadı" : hud.muted ? "Mikrofon kapalı" : "Mikrofon açık"}</span>
      </div>
    );
  }
  if (hud.kind === "ontop") {
    // value 0: that window cannot be kept on top.
    return (
      <div className="hud">
        {hud.value && !hud.muted ? <Pin size={15} strokeWidth={2.2} /> : <PinOff size={15} strokeWidth={2.2} />}
        <span>{!hud.value ? "Bu pencere üstte tutulamıyor" : hud.muted ? "Artık üstte değil" : "Pencere üstte tutuluyor"}</span>
      </div>
    );
  }
  const v = hud.muted ? 0 : Math.round(hud.value);
  const Icon = hud.kind === "brightness" ? (v < 50 ? SunDim : Sun) : hud.muted || v === 0 ? VolumeX : v < 34 ? Volume : v < 67 ? Volume1 : Volume2;
  return (
    <div className="hud">
      <Icon size={15} strokeWidth={2.2} />
      <div className="hud-track">
        <motion.div className="hud-fill" initial={false} animate={{ width: `${v}%` }} transition={{ type: "spring", stiffness: 500, damping: 40 }} />
      </div>
      <span className="hud-val">{hud.muted ? "Sessiz" : v}</span>
    </div>
  );
}

type Line = { t: number; text: string };

/** "[01:23.45] text" lines, sorted. Exported for the self-check below. */
export function parseLrc(lrc: string): Line[] {
  const out: Line[] = [];
  for (const raw of lrc.split("\n")) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of stamps) out.push({ t: (Number(m[1]) * 60 + Number(m[2])) * 1000, text });
  }
  return out.sort((a, b) => a.t - b.t);
}

type Lyrics = { synced: Line[]; plain: string } | null;
const lyricsCache = new Map<string, Lyrics>();

async function fetchLyrics(title: string, artist: string, durationMs: number): Promise<Lyrics> {
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (durationMs > 0) q.set("duration", String(Math.round(durationMs / 1000)));
  let r = await fetch(`https://lrclib.net/api/get?${q}`);
  let d: any = r.ok ? await r.json() : null;
  if (!d) {
    r = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${artist} ${title}` })}`);
    if (!r.ok) throw new Error(`lyrics: ${r.status}`); // a server error is not "no lyrics"
    const list = await r.json();
    d = Array.isArray(list) ? list.find((x: any) => x.syncedLyrics) ?? list[0] : null;
  }
  if (!d || d.instrumental) return null;
  const synced = d.syncedLyrics ? parseLrc(d.syncedLyrics) : [];
  return synced.length || d.plainLyrics ? { synced, plain: d.plainLyrics ?? "" } : null;
}

/** Only fetched while somebody is looking (`on`), so lyrics never load unless asked for. */
export function useLyrics(title: string, artist: string, durationMs: number, on = true): Lyrics | undefined {
  const key = `${artist}\u0000${title}`;
  const [, setLoaded] = useState(0);
  // Only an answer is remembered; a failed request is tried again the next time the lyrics are looked at.
  const [failed, setFailed] = useState("");
  useEffect(() => {
    if (!on || lyricsCache.has(key)) return;
    setFailed("");
    let live = true;
    fetchLyrics(title, artist, durationMs).then(
      (l) => { lyricsCache.set(key, l); setLoaded((n) => n + 1); },
      () => { if (live) setFailed(key); },
    );
    return () => { live = false; };
  }, [key, on]);
  return lyricsCache.has(key) ? lyricsCache.get(key) : failed === key ? null : undefined;
}

type Playback = { positionMs: number; updatedAt: number; playing: boolean };

/** Index of the line being sung; -1 before the first one. */
function useLineIndex(lines: Line[], { positionMs, updatedAt, playing }: Playback) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!playing || !lines.length) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [playing, lines.length]);
  const pos = positionMs + (playing ? now - (updatedAt || now) : 0);
  const next = lines.findIndex((l) => l.t > pos);
  return (next < 0 ? lines.length : next) - 1;
}

/** The one line under the player; a click opens all of it. */
export function LyricLine({ lyrics, onClick, ...at }: { lyrics: NonNullable<Lyrics>; onClick: () => void } & Playback) {
  const i = useLineIndex(lyrics.synced, at);
  return (
    <button className="lyr-line" title="Tüm sözler" onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {lyrics.synced.length ? lyrics.synced[i]?.text || "♪" : "Sözleri göster"}
    </button>
  );
}

const lyricsTr = new Map<string, string[]>();

/** The lyric lines in Turkish (asked once per song); undefined while off or loading. */
export function useLyricsTranslation(title: string, artist: string, lyrics: Lyrics | undefined, on: boolean): string[] | undefined {
  const key = `${artist}\u0000${title}`;
  const [, setLoaded] = useState(0);
  const lines = lyrics?.synced.map((l) => l.text);
  useEffect(() => {
    if (!on || !lines?.length || lyricsTr.has(key)) return;
    lyricsTr.set(key, []);
    invoke<string[]>("translate_lines", { lines })
      .then((r) => lyricsTr.set(key, r), () => lyricsTr.delete(key))
      .then(() => setLoaded((n) => n + 1));
  }, [key, on, lines?.length]);
  return on ? lyricsTr.get(key) : undefined;
}

export function LyricsPanel({ title, artist, durationMs, positionMs, updatedAt, playing, tr }: {
  title: string; artist: string; durationMs: number; positionMs: number; updatedAt: number; playing: boolean; tr?: string[];
}) {
  const lyrics = useLyrics(title, artist, durationMs);
  const i = useLineIndex(lyrics?.synced ?? [], { positionMs, updatedAt, playing });
  if (lyrics === undefined) return <div className="xp"><Empty text="Sözler aranıyor…" /></div>;
  if (!lyrics || (!lyrics.synced.length && !lyrics.plain)) return <div className="xp"><Empty text="Bu şarkı için söz bulunamadı" /></div>;
  if (!lyrics.synced.length) return <div className="xp xp-scroll lyr-plain">{lyrics.plain}</div>;
  const at = (k: number) => lyrics.synced[k]?.text ?? "";
  return (
    <div className="lyr">
      <span className="lyr-dim">{at(i - 1)}</span>
      <motion.b key={i} className="lyr-cur" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
        {i < 0 ? "♪" : at(i) || "♪"}
      </motion.b>
      {tr?.[i] && <span className="lyr-tr">{tr[i]}</span>}
      <span className="lyr-dim">{at(i + 1)}</span>
      <span className="lyr-dim lyr-far">{at(i + 2)}</span>
    </div>
  );
}
