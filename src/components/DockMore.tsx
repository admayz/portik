import { t, uiLocale } from "../i18n";
import { useAirQuality } from "../hooks/useAirQuality";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Activity, Bot, Container, TrendingUp, Calendar, Camera, Gauge, ListChecks, Timer, Clock, CloudSun, Cpu, Music, NotebookPen, Trash2, ClipboardList, Droplets, Moon, Plus, Headphones, Gamepad2, AudioLines } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import { openToast, useKeyboardHold, type ToastItem } from "./ExtraPanels";
import { readArray } from "../stored";
import { getWeatherIcon, WMO_CODES } from "../hooks/useWeather";
import { DockPop } from "./DockStatus";
import { ToastIcon } from "./AppIcon";

/* ── Weather forecast ─────────────────────────────────────────────── */

export { parseForecast, useForecast, type Forecast } from "../hooks/useForecast";
import type { Forecast } from "../hooks/useForecast";

const iconFor = (code: number, day = true) => getWeatherIcon(WMO_CODES[code] ?? "Clear", day);

export function WeatherPopover({ f, anchor, containerRef, onClose }: { f: Forecast | null; anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const air = useAirQuality(true);
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-wx" side="left">
      {!f ? <div className="ds-empty">Tahmin yükleniyor…</div> : (
        <>
          {f.rainSoon > 0 && (
            <div className="wx-alert"><Droplets size={14} /> {`Önümüzdeki saatlerde yağmur bekleniyor (%${f.rainSoon})`}</div>
          )}
          <div className="wx-hours">
            {f.hours.map((h, i) => {
              const I = iconFor(h.code, h.day);
              return (
                <div key={i} className="wx-hour">
                  <span className="wx-t">{i === 0 ? "Şimdi" : h.t}</span>
                  <I size={18} />
                  <b>{h.temp}°</b>
                  <span className={`wx-rain${h.rain >= 30 ? " on" : ""}`}>%{h.rain}</span>
                </div>
              );
            })}
          </div>
          <div className="wx-days">
            {f.days.map((d, i) => {
              const I = iconFor(d.code);
              return (
                <div key={d.d} className="wx-day">
                  <span className="wx-dn">{i === 0 ? "Bugün" : new Date(d.d).toLocaleDateString(uiLocale(), { weekday: "long" })}</span>
                  <span className={`wx-rain${d.rain >= 30 ? " on" : ""}`}>{d.rain >= 30 ? `%${d.rain}` : ""}</span>
                  <I size={17} />
                  <span className="wx-mm"><i>{d.min}°</i> <b>{d.max}°</b></span>
                </div>
              );
            })}
          </div>
          {air && (
            <div className="wx-air">
              <i className="air-dot" style={{ background: air.color }} />
              <span>{t("widgets.air")}</span>
              <b>{t(air.label)}</b>
              <em>{t("air.index")} {air.aqi}{air.pm25 !== null && ` · PM2.5 ${air.pm25}`}</em>
            </div>
          )}
        </>
      )}
    </DockPop>
  );
}

/* ── Virtual desktops ─────────────────────────────────────────────── */

export function DesktopDots() {
  const [d, setD] = useState({ count: 1, current: 0 });
  useEffect(() => {
    const read = () => invoke<{ count: number; current: number }>("get_virtual_desktops").then(setD).catch(() => { });
    read();
    const id = setInterval(read, 5000);
    return () => clearInterval(id);
  }, []);
  const go = (i: number) => {
    setD((p) => ({ ...p, current: i }));
    invoke("switch_virtual_desktop", { target: i }).catch(() => { });
  };
  return (
    <div className="dock-desktops" onClick={(e) => e.stopPropagation()}>
      {Array.from({ length: d.count }, (_, i) => (
        <button key={i} className={`dd-seg${i === d.current ? " on" : ""}`} onClick={() => go(i)} aria-label={`Masaüstü ${i + 1}`}>
          {i === d.current && <motion.span layoutId="dd-pill" className="dd-pill" transition={{ type: "spring", stiffness: 520, damping: 34 }} />}
          <span className="dd-num">{i + 1}</span>
        </button>
      ))}
      <button className="dd-add" onClick={() => invoke("new_virtual_desktop").catch(() => { })} aria-label="Yeni masaüstü"><Plus size={12} strokeWidth={2.4} /></button>
    </div>
  );
}

/* ── Focus mode ───────────────────────────────────────────────────── */

/** Shared with the notch through localStorage (same origin): it skips cards, the dock skips badges. */
export const focusOn = () => localStorage.getItem("portik-focus") === "1";
/** Set while the schedule, not a hand, is what turned focus mode on. */
export const FOCUS_AUTO_KEY = "portik-focus-auto";
const FOCUS_CHANGED = "portik-focus-changed";

export function setFocus(on: boolean, auto = false) {
  localStorage.setItem(FOCUS_AUTO_KEY, auto ? "1" : "0");
  localStorage.setItem("portik-focus", on ? "1" : "0");
  invoke("set_toasts_enabled", { enabled: !on }).catch(() => { });
  // `storage` only reaches the other windows.
  window.dispatchEvent(new Event(FOCUS_CHANGED));
}

export function useFocus() {
  const [on, setOn] = useState(focusOn);
  // The notch and the dock both show it: follow what the other window did.
  useEffect(() => {
    const read = () => setOn(focusOn());
    const changed = (e: StorageEvent) => { if (e.key === "portik-focus") read(); };
    window.addEventListener("storage", changed);
    window.addEventListener(FOCUS_CHANGED, read);
    return () => { window.removeEventListener("storage", changed); window.removeEventListener(FOCUS_CHANGED, read); };
  }, []);
  const toggle = () => setFocus(!focusOn());
  return { on, toggle };
}

/* ── Network rate ─────────────────────────────────────────────────── */

export const fmtRate = (bps: number) =>
  bps >= 1048576 ? `${(bps / 1048576).toFixed(1).replace(".", ",")} MB/sn` : `${Math.round(bps / 1024)} KB/sn`;

/** Download/upload rate, shown only while something is actually moving. */
export function useNetRate() {
  const [rate, setRate] = useState<{ down: number; up: number } | null>(null);
  const last = useRef<{ rx: number; tx: number; at: number } | null>(null);
  useEffect(() => {
    const tick = () => invoke<[number, number]>("get_network_totals").then(([rx, tx]) => {
      const now = Date.now();
      const p = last.current;
      last.current = { rx, tx, at: now };
      if (!p) return;
      const s = (now - p.at) / 1000;
      const down = Math.max(0, (rx - p.rx) / s);
      const up = Math.max(0, (tx - p.tx) / s);
      setRate(down > 150 * 1024 || up > 150 * 1024 ? { down, up } : null);
    }).catch(() => { });
    tick();
    const id = setInterval(tick, 2000);
    return () => clearInterval(id);
  }, []);
  return rate;
}

/* ── Clipboard + screenshot ───────────────────────────────────────── */

/** Portik's own capture with drawing tools (also on PrtSc); saved shots land on the notch Shelf. */
export const takeScreenshot = () => invoke("shot_start").catch(() => { });

export const ToolIcons = { Camera, ClipboardList, Moon };

/* ── Folders ──────────────────────────────────────────────────────── */

export type FolderApp = { name: string; path: string; icon: string | null; args?: string; executable?: string };
export type Folder = { id: string; name: string; apps: FolderApp[] };

const FOLDERS_KEY = "portik-dock-folders";

const readFolders = () => readArray<Folder>(FOLDERS_KEY).filter((f) => Array.isArray(f.apps));

export function useFolders() {
  const [folders, setFolders] = useState(readFolders);
  // Another monitor's dock changed them: read again rather than write the old list over it.
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === FOLDERS_KEY) setFolders(readFolders());
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  const save = (f: Folder[]) => {
    const kept = f.filter((x) => x.apps.length > 0);
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(kept));
    setFolders(kept);
  };
  const same = (a: FolderApp, b: FolderApp) => a.path.toLowerCase() === b.path.toLowerCase() && (a.args ?? "") === (b.args ?? "");
  // Each change starts from the stored list: a popover that is closing still holds an older one.
  return {
    folders,
    add: (folderId: string | null, app: FolderApp) => {
      const without = readFolders().map((f) => ({ ...f, apps: f.apps.filter((a) => !same(a, app)) }));
      if (folderId) save(without.map((f) => (f.id === folderId ? { ...f, apps: [...f.apps, app] } : f)));
      else save([...without, { id: String(Date.now()), name: "Klasör", apps: [app] }]);
    },
    remove: (folderId: string, app: FolderApp) => save(readFolders().map((f) => (f.id === folderId ? { ...f, apps: f.apps.filter((a) => !same(a, app)) } : f))),
    rename: (folderId: string, name: string) => save(readFolders().map((f) => (f.id === folderId ? { ...f, name: name.trim() || f.name } : f))),
  };
}

/** 2×2 preview of the first apps, like a phone folder. */
export function FolderIcon({ folder }: { folder: Folder }) {
  return (
    <div className="dock-folder">
      {folder.apps.slice(0, 4).map((a) => (a.icon ? <img key={a.path + (a.args ?? "")} src={a.icon} alt="" /> : <span key={a.path}>{a.name[0]}</span>))}
    </div>
  );
}

export function FolderPopover({ folder, anchor, containerRef, onClose, onOpen, onRemove, onRename }: {
  folder: Folder; anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void;
  onOpen: (a: FolderApp) => void; onRemove: (a: FolderApp) => void; onRename: (name: string) => void;
}) {
  const hold = useKeyboardHold();
  // Closing the popover unmounts the field without a blur, so what was typed is saved here.
  const draft = useRef<string | null>(null);
  const rename = useRef(onRename);
  rename.current = onRename;
  const commit = () => { if (draft.current !== null) rename.current(draft.current); draft.current = null; };
  useEffect(() => commit, []);
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-folder" side="center">
      <input
        className="fd-name"
        defaultValue={folder.name}
        onChange={(e) => { draft.current = e.target.value; }}
        onFocus={() => hold(true)}
        onBlur={() => { commit(); hold(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
      <div className="fd-grid">
        {folder.apps.map((a) => (
          <button
            key={a.path + (a.args ?? "")}
            className="fd-app"
            onClick={() => { onOpen(a); onClose(); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(a); }}
          >
            {a.icon ? <img src={a.icon} alt="" /> : <span className="fd-fb">{a.name[0]}</span>}
            <span>{a.name}</span>
          </button>
        ))}
      </div>
      <div className="fd-hint">Çıkarmak için sağ tıkla</div>
    </DockPop>
  );
}

/* ── Clock: month calendar + notification list ────────────────────── */

// Notification texts can hold one-time codes: the list lives in memory only. Older versions wrote it to disk.
localStorage.removeItem("portik-dock-toast-log");
type Logged = ToastItem & { at: number };

/** Every notification card the app showed, newest first. The dock window is always running, so it keeps its own log. */
export function useToastLog() {
  const [log, setLog] = useState<Logged[]>([]);
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    const un = listen<ToastItem>("notification-toast", (e) => {
      setLog((l) => [{ ...e.payload, at: Date.now() }, ...l].slice(0, 30));
    });
    return () => { un.then((f) => f()); };
  }, []);
  return {
    log,
    unseen: Math.max(0, log.filter((x) => x.at > seen).length),
    markSeen: () => setSeen(Date.now()),
    clear: () => setLog([]),
  };
}

const agoTr = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "şimdi" : m < 60 ? `${m} dk` : m < 1440 ? `${Math.round(m / 60)} sa` : `${Math.round(m / 1440)} g`;
};

/** Notification list opened by the bell next to the dock clock. The calendar itself is Portik's own calendar window. */
export function NotificationsPopover({ toasts, anchor, containerRef, onClose }: {
  toasts: ReturnType<typeof useToastLog>; anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void;
}) {
  useEffect(() => { toasts.markSeen(); }, [toasts.log.length]);
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-clockpop">
      <div className="cp-head">
        <div className="cp-date"><b>Bildirimler</b></div>
        {toasts.log.length > 0 && <button className="ds-link" onClick={toasts.clear}>Temizle</button>}
      </div>
      <div className="cp-list">
        {toasts.log.length === 0 && <div className="ds-empty">Yeni bildirim yok</div>}
        {toasts.log.map((n, i) => (
          <button key={i} className="cp-note" onClick={() => { openToast(n); onClose(); }}>
            <ToastIcon icon={n.icon} app={n.app} aumid={n.aumid} size={34} />
            <span className="cp-text">
              <i>{n.app} · {agoTr(n.at)}</i>
              <b>{n.title}</b>
              {n.body && <em>{n.body}</em>}
            </span>
          </button>
        ))}
      </div>
    </DockPop>
  );
}

/* ── Widget library ───────────────────────────────────────────────── */

type PlacedWidget = { id: string; kind: string; page: number };

const WIDGET_GROUPS: { title: string; items: { kind: string; name: string; desc: string; Icon: typeof Clock }[] }[] = [
  { title: "Zaman ve hava", items: [
    { kind: "clock", name: "Saat", desc: "Büyük saat ve tarih", Icon: Clock },
    { kind: "weather", name: "Hava durumu", desc: "Anlık ve 5 günlük", Icon: CloudSun },
    { kind: "calendar", name: "Takvim", desc: "Aylık takvim", Icon: Calendar },
  ] },
  { title: "Sistem", items: [
    { kind: "system", name: "Sistem", desc: "CPU, GPU, RAM, ağ, FPS", Icon: Cpu },
    { kind: "game", name: "Oyun özeti", desc: "FPS, takılma, sıcaklık", Icon: Gamepad2 },
    { kind: "processes", name: "İşlemler", desc: "En çok kaynak kullananlar", Icon: Activity },
    { kind: "docker", name: "Docker", desc: "Konteynerler", Icon: Container },
  ] },
  { title: "Medya", items: [
    { kind: "music", name: "Müzik", desc: "Şarkı, kontroller, sözler", Icon: Music },
    { kind: "shazam", name: "Şarkı tanı", desc: "Çalan şarkıyı bulur", Icon: AudioLines },
    { kind: "audio", name: "Ses", desc: "Seviye ve çıkış cihazı", Icon: Headphones },
  ] },
  { title: "Üretkenlik", items: [
    { kind: "note", name: "Not", desc: "Yapışkan not", Icon: NotebookPen },
    { kind: "todo", name: "Yapılacaklar", desc: "Görev listesi", Icon: ListChecks },
    { kind: "timer", name: "Zamanlayıcı", desc: "Geri sayım", Icon: Timer },
  ] },
  { title: "Yapay zeka ve piyasa", items: [
    { kind: "agent", name: "Yapay zeka ajanı", desc: "Ne yaptığı, süresi", Icon: Bot },
    { kind: "claude", name: "Yapay zeka kullanımı", desc: "Limitler ve token", Icon: Gauge },
    { kind: "markets", name: "Piyasa", desc: "Altın, döviz, coin, uyarı", Icon: TrendingUp },
  ] },
];
const KIND_NAME = Object.fromEntries(WIDGET_GROUPS.flatMap((g) => g.items.map((i) => [i.kind, i.name])));

const WIDGET_STYLES = [
  { id: "clear", label: "Şeffaf" },
  { id: "blur", label: "Buğulu" },
  { id: "matte", label: "Mat cam" },
  { id: "liquid", label: "Sıvı cam" },
  { id: "solid", label: "Düz" },
];
const STYLE_KEY = "portik-widget-style";

/** The widget library: pick the look once for every widget, then add widgets and drag them where you want. */
export function WidgetsPopover({ anchor, containerRef, onClose }: { anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const [placed, setPlaced] = useState<PlacedWidget[]>([]);
  const [page, setPage] = useState(0);
  const [style, setStyle] = useState(() => localStorage.getItem(STYLE_KEY) || "matte");
  const load = () => invoke<PlacedWidget[]>("get_widgets").then(setPlaced).catch(() => { });
  useEffect(() => { load(); invoke<number>("get_widget_page").then(setPage).catch(() => { }); }, []);
  const goPage = (n: number) => { setPage(n); invoke("set_widget_page", { page: n }).catch(() => { }); };
  const pick = (id: string) => { setStyle(id); localStorage.setItem(STYLE_KEY, id); };
  const add = (kind: string) => invoke("add_widget", { kind }).then(load).catch(() => { });
  const remove = (id: string) => invoke("remove_widget", { id }).then(load).catch(() => { });
  const here = placed.filter((w) => (w.page ?? 0) === page);
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-widgets" sticky>
      <div className="wl-top">
        <b>Widget'lar</b>
        <span className="wl-tabs">
          {[0, 1, 2].map((n) => <button key={n} className={n === page ? "on" : ""} onClick={() => goPage(n)}>{n + 1}</button>)}
        </span>
      </div>

      <div className="wl-label">Görünüm</div>
      <div className="wl-styles">
        {WIDGET_STYLES.map((s) => (
          <button key={s.id} className={`wl-style${style === s.id ? " on" : ""}`} onClick={() => pick(s.id)}>
            <span className={`wl-sw wl-sw-${s.id}`}><i>9:56</i></span>
            <em>{s.label}</em>
          </button>
        ))}
      </div>

      {WIDGET_GROUPS.map((g) => (
        <div key={g.title} className="wl-group">
          <div className="wl-label">{g.title}</div>
          <div className="wl-grid">
            {g.items.map(({ kind, name, desc, Icon }) => (
              <button key={kind} className="wl-tile" onClick={() => add(kind)}>
                <span className="wl-ic"><Icon size={19} strokeWidth={1.9} /></span>
                <span className="wl-tx"><b>{name}</b><em>{desc}</em></span>
                <i className="wl-plus"><Plus size={14} strokeWidth={2.4} /></i>
              </button>
            ))}
          </div>
        </div>
      ))}

      {here.length > 0 && (
        <div className="wl-group">
          <div className="wl-label">{`Bu sayfada (${here.length})`}</div>
          <div className="wl-placed">
            {here.map((w) => (
              <span key={w.id} className="wl-chip">
                {KIND_NAME[w.kind] ?? w.kind}
                <button onClick={() => remove(w.id)} aria-label="Kaldır"><Trash2 size={12} /></button>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="wl-hint">Widget'ı fareyle sürükle, sağ alt köşesinden tutup boyutunu değiştir.</div>
    </DockPop>
  );
}
