import { uiLocale } from "../i18n";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useWeather } from "../hooks/useWeather";
import { percent, useT } from "../i18n";
import { isLinux } from "../platform";
import { FOCUS_AUTO_KEY, takeScreenshot } from "./DockMore";
import { ModeIcon } from "./ModeIcon";
import { readModes, restoreModes } from "../modes";
import { iconFor } from "./AudioOutputs";
import { ConnectionsView } from "./ConnectionsView";
import { QuickBar, QuickButton, QuickTile, useQuickNames } from "./QuickPanel";
import { Braces, Coffee,
  ArrowDownToLine, BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, ChevronUp, EthernetPort,
  Activity, AudioLines, Bell, Bluetooth, Camera, ClipboardList, Droplet, LayoutGrid, Lock, MoonStar, Power, RotateCw, Settings, Sunset, File, Folder, Moon, Sun, Trash, Trash2, Volume, Volume1, Volume2, VolumeX, Wifi, WifiOff, FileOutput, Languages, Pipette, ShieldCheck } from "lucide-react";

type Net = "wifi" | "lan" | "off";
type Bat = { level: number; charging: boolean } | null;
type Vol = { volume: number; is_muted: boolean } | null;

/** Shared live state for the status cluster and its popover (both live in the dock window). */
export function useDockStatus() {
  const [vol, setVol] = useState<Vol>(null);
  const [net, setNet] = useState<Net>("wifi");
  const [vpn, setVpn] = useState(false);
  const [bat, setBat] = useState<Bat>(null);
  const [brightness, setBrightness] = useState<number | null>(null);
  useEffect(() => {
    invoke<{ volume: number; is_muted: boolean }>("get_volume_state").then(setVol).catch(() => { });
    invoke<number>("get_brightness").then(setBrightness).catch(() => { });
    const un = [
      listen<{ volume: number; is_muted: boolean }>("volume-change", (e) => setVol(e.payload)),
      listen<{ brightness: number }>("brightness-change", (e) => setBrightness(e.payload.brightness)),
    ];
    const readVpn = () => invoke<boolean>("vpn_connected").then(setVpn).catch(() => { });
    readVpn();
    const vpnId = setInterval(readVpn, 5000);
    const readNet = () => Promise.all([
      invoke<{ connected: boolean }>("get_lan_status").catch(() => null),
      invoke<{ connected: boolean }>("get_wifi_status").catch(() => null),
    ]).then(([lan, wifi]) => setNet(lan?.connected ? "lan" : wifi?.connected ? "wifi" : "off"));
    readNet();
    const netId = setInterval(readNet, 15000);
    const nav = navigator as Navigator & { getBattery?: () => Promise<any> };
    invoke<boolean>("has_battery").then((has) => (has ? nav.getBattery?.() : undefined)).then((b) => {
      if (!b) return;
      const read = () => setBat({ level: Math.round(b.level * 100), charging: b.charging });
      read();
      b.addEventListener("levelchange", read);
      b.addEventListener("chargingchange", read);
    }).catch(() => { });
    return () => { clearInterval(netId); clearInterval(vpnId); un.forEach((u) => u.then((f) => f())); };
  }, []);
  return { vol, setVol, net, vpn, bat, brightness, setBrightness };
}

const volIcon = (v: Vol) => {
  const p = v ? Math.round(v.volume * 100) : 50;
  return v?.is_muted || p === 0 ? VolumeX : p < 34 ? Volume : p < 67 ? Volume1 : Volume2;
};
const netIcon = (n: Net) => (n === "lan" ? EthernetPort : n === "wifi" ? Wifi : WifiOff);
const batIcon = (b: Bat) => (b?.charging ? BatteryCharging : !b ? BatteryFull : b.level < 20 ? BatteryLow : b.level < 70 ? BatteryMedium : BatteryFull);

type Part = { open: boolean; onOpen: (anchor: DOMRect) => void };

/** One of the bar's own buttons. It hands over where it is, so its panel opens above it. A right click shows the dock's menu only with `barMenu`. */
function BarButton({ className, open, onOpen, label, barMenu, children }: { className: string; open: boolean; onOpen: (anchor: DOMRect, e: MouseEvent) => void; label?: string; barMenu?: boolean; children: ReactNode }) {
  return (
    <button
      className={`${className}${open ? " on" : ""}`} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onOpen(e.currentTarget.getBoundingClientRect(), e); }}
      onContextMenu={barMenu ? undefined : (e) => e.stopPropagation()}
    >
      {children}
    </button>
  );
}

/** Everything that is not a status lives in one Tools menu, so the bar stays short next to the app icons. */
export function ToolsButton({ focusOn, ...part }: Part & { focusOn: boolean }) {
  return (
    <BarButton className={`ds-btn ds-stack${focusOn ? " focus-on" : ""}`} label="Araçlar" {...part}>
      <LayoutGrid size={16} strokeWidth={2} />
    </BarButton>
  );
}

/** The Recycle Bin only shows up while files are being dragged, as a drop target. */
export function TrashDrop() {
  useTrashDrop();
  if (!useFileDrag()) return null;
  return (
    <button className="ds-btn ds-stack ds-trashdrop" data-trash aria-label="Geri dönüşüm kutusu" onContextMenu={(e) => e.stopPropagation()}>
      <Trash2 size={16} strokeWidth={2} />
    </button>
  );
}

export function TrayButton(part: { open: boolean; onOpen: (anchor: DOMRect, e: MouseEvent) => void }) {
  const t = useT();
  return (
    <BarButton className="ds-btn ds-tray" label={t("dockmenu.hiddenIcons")} {...part}>
      <ChevronUp size={15} strokeWidth={2.2} />
    </BarButton>
  );
}

/** Network, VPN, volume and battery; opens Portik's quick panel. */
export function StatusButton({ status, ...part }: Part & { status: ReturnType<typeof useDockStatus> }) {
  const NetIcon = netIcon(status.net);
  const VolIcon = volIcon(status.vol);
  const BatIcon = batIcon(status.bat);
  return (
    <BarButton className="ds-btn ds-group" {...part}>
      <NetIcon size={15} strokeWidth={2} />
      {status.vpn && <span className="ds-vpn" role="img" aria-label="VPN" title="VPN"><ShieldCheck size={15} strokeWidth={2} /></span>}
      <VolIcon size={15} strokeWidth={2} />
      {status.bat && (
        <span className={`ds-bat${status.bat.charging ? " charging" : status.bat.level < 20 ? " low" : ""}`}>
          <BatIcon size={16} strokeWidth={2} />
        </span>
      )}
    </BarButton>
  );
}

/** The clock; opens Portik's calendar. */
export function ClockButton(part: Part) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Shows minutes only: returning the same value skips the re-render.
    const id = setInterval(() => setNow((p) => (new Date().getMinutes() === p.getMinutes() ? p : new Date())), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <BarButton className="ds-btn ds-clock" {...part}>
      <b>{now.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" })}</b>
      <span>{now.toLocaleDateString(uiLocale(), { day: "2-digit", month: "short" })} {now.toLocaleDateString(uiLocale(), { weekday: "short" })}</span>
    </BarButton>
  );
}

export function BellButton({ unseen, ...part }: Part & { unseen: number }) {
  return (
    <BarButton className="ds-btn ds-bell" label="Bildirimler" {...part}>
      <Bell size={16} strokeWidth={2} />
      {unseen > 0 && <span className="ds-unseen">{unseen > 9 ? "9+" : unseen}</span>}
    </BarButton>
  );
}

export function PowerButton(part: Part) {
  return (
    <BarButton className="ds-btn ds-power" label="Kapat" barMenu {...part}>
      <Power size={16} strokeWidth={2.1} />
    </BarButton>
  );
}

/** True while files are dragged over the dock window. */
function useFileDrag() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const un = [listen("dock-file-drag", () => setOn(true)), listen("dock-file-drag-end", () => setOn(false)), listen("dock-file-drop", () => setOn(false))];
    return () => { un.forEach((u) => u.then((f) => f())); };
  }, []);
  return on;
}

export type ToolKind = "widgets" | "downloads" | "song";

/** The dock's tool menu: focus mode, widget library, clipboard, screenshot, downloads and the Recycle Bin. */
export function ToolsPopover({ anchor, containerRef, onClose, focus, onPick }: {
  anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void;
  focus: { on: boolean; toggle: () => void }; onPick: (k: ToolKind) => void;
}) {
  const trash = useTrash();
  const [modes, setModes] = useState(readModes);
  useEffect(() => { restoreModes().then(() => setModes(readModes())).catch(() => { }); }, []);
  const [awake, setAwake] = useState(false);
  useEffect(() => { invoke<boolean>("keep_awake", { on: null }).then(setAwake).catch(() => { }); }, []);
  // Emptying can't be undone: the first right click asks on the row, a second one within 4 seconds does it.
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);
  const emptyTrash = () => {
    if (!trash.full) return;
    if (!sure) { setSure(true); trash.refresh(); return; }
    setSure(false);
    invoke("empty_recycle_bin", { asked: true }).then(() => setTimeout(trash.refresh, 4000)).catch(() => { });
  };
  const rows: { key: string; label: string; sub?: string; danger?: boolean; Icon: typeof Moon; on?: boolean; run: () => void; ctx?: () => void; toggle?: boolean }[] = [
    { key: "focus", label: "Odak modu", sub: focus.on && localStorage.getItem(FOCUS_AUTO_KEY) === "1" ? "Kendiliğinden açık" : "Bildirimleri sustur", Icon: Moon, on: focus.on, run: focus.toggle, toggle: true },
    { key: "awake", label: "Uyanık tut", sub: "Bilgisayar uykuya geçmesin", Icon: Coffee, on: awake, run: () => { invoke<boolean>("keep_awake", { on: !awake }).then(setAwake).catch(() => { }); }, toggle: true },
    { key: "widgets", label: "Widget'lar", sub: "Masaüstüne ekle", Icon: LayoutGrid, run: () => onPick("widgets") },
    { key: "song", label: "Şarkı tanı", sub: "Çalan şarkıyı bulur", Icon: AudioLines, run: () => onPick("song") },
    { key: "assist", label: "Sistem asistanı", sub: "Kayıt, neden, temizlik", Icon: Activity, run: () => { invoke("open_assistant_window").catch(() => { }); onClose(); } },
    { key: "clip", label: "Pano geçmişi", sub: "Alt + \"", Icon: ClipboardList, run: () => { invoke("clip_open").catch(() => { }); onClose(); } },
    { key: "shot", label: "Ekran görüntüsü", sub: "Alt+Shift+S · seç, çiz, kopyala", Icon: Camera, run: () => { takeScreenshot(); onClose(); } },
    { key: "color", label: "Renk seçici", sub: "Alt+Shift+C", Icon: Pipette, run: () => { invoke("shot_start", { mode: "color" }).catch(() => { }); onClose(); } },
    { key: "translate", label: "Ekrandan çeviri", sub: "Alt+Shift+T · seç, çevir", Icon: Languages, run: () => { invoke("shot_start", { mode: "translate" }).catch(() => { }); onClose(); } },
    { key: "dev", label: "Araç kutusu", sub: "JSON, portlar, pencere düzeni…", Icon: Braces, run: () => { invoke("open_devtools_window").catch(() => { }); onClose(); } },
    { key: "convert", label: "Dönüştürücü", sub: "Resim, PDF, video, ses, belge", Icon: FileOutput, run: () => { invoke("converter_open").catch(() => { }); onClose(); } },
    { key: "dl", label: "İndirilenler", sub: "Son dosyalar", Icon: ArrowDownToLine, run: () => onPick("downloads") },
    {
      key: "trash", label: "Çöp kutusu", Icon: trash.full ? Trash2 : Trash, danger: sure && trash.full,
      sub: !trash.full ? "Boş" : sure ? `${trash.count} öğe silinecek · tekrar sağ tıkla` : "Dolu · sağ tık boşaltır",
      run: () => { invoke("open_app", { appName: "shell:RecycleBinFolder", args: null }).catch(() => { }); onClose(); },
      ctx: emptyTrash,
    },
  ];
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-tools">
      {modes.length > 0 && (
        <div className="tl-modes">
          {modes.map((m) => (
            <button key={m.id} onClick={() => { invoke("mode_apply", { id: m.id }).catch(() => { }); onClose(); }}><ModeIcon name={m.icon} size={15} /><span data-user-text>{m.name}</span></button>
          ))}
        </div>
      )}
      {rows.map(({ key, label, sub, danger, Icon, on, run, ctx, toggle }) => (
        <button key={key} className={`tl-row${danger ? " sure" : ""}`} onClick={run} onContextMenu={(e) => { e.preventDefault(); ctx?.(); }}>
          <span className="tl-ic"><Icon size={18} strokeWidth={2} fill={key === "focus" && on ? "currentColor" : "none"} /></span>
          <span className="tl-tx"><b>{label}</b><em>{sub}</em></span>
          {toggle && <span className={`tl-sw${on ? " on" : ""}`}><i /></span>}
        </button>
      ))}
    </DockPop>
  );
}

/** Lock, sleep, shut down, restart. The last two need a second click so a stray touch can't turn the PC off. */
export function PowerPopover({ anchor, containerRef, onClose }: { anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(null), 4000);
    return () => clearTimeout(t);
  }, [confirm]);
  const rows: { key: string; label: string; Icon: typeof Lock; danger?: boolean }[] = [
    { key: "lock", label: "Kilitle", Icon: Lock },
    { key: "sleep", label: "Uyku", Icon: MoonStar },
    { key: "shutdown", label: "Bilgisayarı kapat", Icon: Power, danger: true },
    { key: "restart", label: "Yeniden başlat", Icon: RotateCw, danger: true },
  ];
  const go = (r: typeof rows[number]) => {
    if (r.danger && confirm !== r.key) { setConfirm(r.key); return; }
    invoke("power_action", { kind: r.key }).catch(() => { });
    onClose();
  };
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-powerpop" side="left">
      {rows.map((r) => (
        <button key={r.key} className={`pw-row${confirm === r.key ? " sure" : ""}`} onClick={() => go(r)}>
          <r.Icon size={17} strokeWidth={1.9} />
          <span>{confirm === r.key ? "Emin misin? Tekrar tıkla" : r.label}</span>
        </button>
      ))}
    </DockPop>
  );
}

/** Recycle Bin state; files dropped on the button are recycled (undoable). */
function useTrash() {
  const [count, setCount] = useState(0);
  const refresh = () => invoke<number>("recycle_bin_count").then(setCount).catch(() => { });
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 30000);
    return () => clearInterval(id);
  }, []);
  return { full: count > 0, count, refresh };
}

/** Files dropped on the Recycle Bin target go to the bin (undoable). One listener, in the bar. */
function useTrashDrop() {
  useEffect(() => {
    const un = listen<{ x: number; y: number; paths: string[] }>("dock-file-drop", (e) => {
      const r = window.devicePixelRatio || 1;
      const hit = document.elementFromPoint(e.payload.x / r, e.payload.y / r)?.closest("[data-trash]");
      if (hit && e.payload.paths.length) invoke<boolean>("recycle_paths", { paths: e.payload.paths }).catch(() => { });
    });
    return () => { un.then((f) => f()); };
  }, []);
}

/** Frame shared by the dock's panels: anchored above its button, closes on Esc or shortly after the mouse leaves. */
export function DockPop({ anchor, containerRef, onClose, className, children, side = "right", sticky = false }: {
  anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void; className?: string; children: ReactNode;
  side?: "left" | "center" | "right"; sticky?: boolean; // sticky: stays open when the pointer leaves (closes on outside click / Esc)
}) {
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("keydown", esc); clearTimeout(leaveTimer.current); };
  }, [onClose]);
  const bottom = window.innerHeight - anchor.top + 14;
  const maxHeight = Math.max(160, window.innerHeight - bottom - 10);
  // The user can put a button at either end: a panel that would leave the screen opens the other way.
  const middle = (anchor.left + anchor.width / 2) / window.innerWidth;
  const way = side === "center" ? (middle < 0.2 ? "left" : middle > 0.8 ? "right" : side) : middle < 0.35 ? "left" : middle > 0.65 ? "right" : side;
  const pos = way === "left" ? { left: Math.max(8, anchor.left - 14) }
    : way === "center" ? { left: anchor.left + anchor.width / 2, x: "-50%" }
    : { right: Math.max(8, window.innerWidth - anchor.right - 60) };
  return (
    <motion.div
      ref={containerRef}
      className={`ds-pop ${className ?? ""}`}
      style={{ ...pos, bottom, maxHeight, overflowY: "auto" }}
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.97, transition: { duration: 0.12 } }}
      transition={{ type: "spring", stiffness: 520, damping: 36 }}
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => clearTimeout(leaveTimer.current)}
      onMouseLeave={() => { if (!sticky) leaveTimer.current = setTimeout(onClose, 700); }}
    >
      {children}
    </motion.div>
  );
}

type RecentFile = { name: string; path: string; is_dir: boolean; modified: number };

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "şimdi" : m < 60 ? `${m} dk` : m < 1440 ? `${Math.round(m / 60)} sa` : `${Math.round(m / 1440)} g`;
};

function FileIcon({ f }: { f: RecentFile }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!f.is_dir) invoke<string | null>("get_app_icon", { path: f.path, name: null, hwnd: null }).then(setSrc).catch(() => { });
  }, [f.path, f.is_dir]);
  if (src) return <img src={src} alt="" />;
  return f.is_dir ? <Folder size={18} /> : <File size={18} />;
}

/** Downloads stack: newest files, click to open. */
export function DownloadsPopover({ anchor, containerRef, onClose }: { anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const [files, setFiles] = useState<RecentFile[] | null>(null);
  useEffect(() => { invoke<RecentFile[]>("recent_downloads").then(setFiles).catch(() => setFiles([])); }, []);
  const open = (path: string) => { invoke("open_app", { appName: path, args: null }).catch(() => { }); onClose(); };
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-dl">
      <div className="ds-head">İndirilenler</div>
      <div className="ds-files">
        {files?.length === 0 && <div className="ds-empty">Klasör boş</div>}
        {files?.map((f) => (
          <button key={f.path} className="ds-file" onClick={() => open(f.path)}>
            <span className="ds-fic"><FileIcon f={f} /></span>
            <span className="ds-fname">{f.name}</span>
            <span className="ds-fago">{ago(f.modified)}</span>
          </button>
        ))}
      </div>
      <div className="ds-foot">
        <span />
        <button className="ds-link" onClick={() => invoke<string | null>("downloads_dir").then((d) => d && open(d))}>Klasörü aç</button>
      </div>
    </DockPop>
  );
}

type MonB = { id: string; label: string; internal: boolean; brightness: number; primary: boolean };

/** One brightness bar per screen: the laptop panel and each external monitor are set independently. */
function MonitorBrightness({ fallback, onFallback }: { fallback: number | null; onFallback: (n: number) => void }) {
  const t = useT();
  const [mons, setMons] = useState<MonB[] | null>(null);
  useEffect(() => {
    invoke<MonB[]>("list_monitor_brightness").then(setMons).catch(() => setMons([]));
    const un = listen<{ id: string; brightness: number }>("monitor-brightness", (e) =>
      setMons((l) => l?.map((m) => (m.id === e.payload.id ? { ...m, brightness: e.payload.brightness } : m)) ?? l));
    return () => { un.then((f) => f()); };
  }, []);
  if (mons === null) return null;
  // No screen could be listed (no DDC, no laptop panel): keep the old single bar.
  if (mons.length === 0) return fallback === null ? null : <QuickBar icon={<Sun />} label={t("cc.brightness")} value={fallback} onChange={onFallback} />;
  return mons.map((m) => (
    <QuickBar
      key={m.id}
      icon={<Sun />}
      label={t("cc.brightness")}
      note={mons.length > 1 ? m.label : undefined}
      value={m.brightness}
      onChange={(n) => {
        setMons((l) => l?.map((x) => (x.id === m.id ? { ...x, brightness: n } : x)) ?? l);
        invoke("set_monitor_brightness", { id: m.id, internal: m.internal, value: n }).catch(() => { });
      }}
    />
  ));
}

/** Portik's own quick panel, the same as the notch's. Windows' Quick Settings flyout is anchored to the (hidden) taskbar and misbehaves, so it is not used. */
export function StatusPopover({ status, focus, anchor, containerRef, onClose }: {
  status: ReturnType<typeof useDockStatus>; focus: { on: boolean; toggle: () => void };
  anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void;
}) {
  const t = useT();
  const { vol, net, bat, brightness } = status;
  const [view, setView] = useState<"main" | "wifi" | "bluetooth" | "audio">("main");
  const [wifi, setWifi] = useState<{ enabled: boolean; connected: boolean; name: string | null } | null>(null);
  const [bluetooth, setBluetooth] = useState(true);
  const [nightLight, setNightLight] = useState(false);
  const [saver, setSaver] = useState(false);
  const names = useQuickNames(view === "main", bluetooth);
  const readWifi = () => { invoke<typeof wifi>("get_wifi_status").then(setWifi).catch(() => { }); };
  useEffect(() => {
    if (view !== "main") return;
    readWifi();
    invoke<boolean>("get_bluetooth_state").then(setBluetooth).catch(() => { });
    const id = setInterval(readWifi, 5000);
    return () => clearInterval(id);
  }, [view]);
  useEffect(() => {
    if (!isLinux) invoke<boolean>("get_night_light").then(setNightLight).catch(() => { });
    invoke<boolean>("get_battery_saver_state").then(setSaver).catch(() => { });
  }, []);

  const lan = net === "lan" && !wifi?.connected;
  const v = vol && !vol.is_muted ? Math.round(vol.volume * 100) : 0;
  const VolIcon = volIcon(vol);
  const BatIcon = batIcon(bat);
  const OutIcon = iconFor(names.output);
  const flip = (command: string, to: boolean, set: (on: boolean) => void, arg: string) => {
    set(to);
    invoke(command, { [arg]: to }).catch(() => set(!to));
  };
  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-quick" sticky={view !== "main"}>
      {view !== "main" ? (
        <ConnectionsView
          kind={view}
          onBack={() => setView("main")}
          onBluetoothOn={() => setBluetooth(true)}
          tip={(title) => ({ title })}
          lowBattery={parseInt(localStorage.getItem("portik-low-battery-threshold") || "20")}
          onOpenWindowsSettings={() => { invoke(view === "wifi" ? "open_wifi_settings" : view === "audio" ? "open_sound_settings" : "open_bluetooth_settings").catch(() => { }); }}
        />
      ) : (
        <>
          <div className="qp-tiles">
            <QuickTile
              icon={lan ? <EthernetPort /> : wifi?.enabled ? <Wifi /> : <WifiOff />}
              label={t(lan ? "cc.ethernet" : "cc.wifi")}
              status={lan ? t("connections.connected") : wifi === null ? "…" : !wifi.enabled ? t("common.off") : wifi.connected ? wifi.name || t("connections.connected") : t("cc.notConnected")}
              on={lan || !!wifi?.enabled}
              onClick={() => {
                if (lan) return void invoke("open_ethernet_settings").catch(() => { });
                const enabled = !wifi?.enabled;
                setWifi({ enabled, connected: false, name: null });
                // The radio and the network take a moment to settle.
                invoke("set_wifi_state", { enabled }).catch(() => { }).finally(() => setTimeout(readWifi, 800));
              }}
              more={lan ? undefined : { label: t("cc.networks"), open: () => setView("wifi") }}
            />
            <QuickTile
              icon={<Bluetooth />}
              label={t("cc.bluetooth")}
              status={!bluetooth ? t("common.off") : names.device || t("common.on")}
              on={bluetooth}
              onClick={() => flip("set_bluetooth_state", !bluetooth, setBluetooth, "enabled")}
              more={{ label: t("cc.devices"), open: () => setView("bluetooth") }}
            />
            <QuickTile
              icon={<OutIcon />}
              label={t("cc.layout.volume")}
              status={names.output || t("cc.outputDevice")}
              on={v > 0}
              style={{ gridColumn: "1 / -1" }}
              onClick={() => setView("audio")}
              more={{ label: t("cc.outputDevice"), open: () => setView("audio") }}
            />
          </div>
          <div className="qp-bars">
            <MonitorBrightness fallback={brightness} onFallback={(n) => { status.setBrightness(n); invoke("set_brightness", { brightness: n }).catch(() => { }); }} />
            <QuickBar
              icon={<VolIcon />}
              label={t("cc.volume")}
              value={v}
              onChange={(n) => {
                status.setVol({ volume: n / 100, is_muted: n === 0 });
                invoke("set_volume", { volume: n / 100 }).catch(() => { });
              }}
              onIcon={() => { invoke("toggle_mute").catch(() => { }); }}
            />
          </div>
          <div className="qp-buttons">
            <QuickButton icon={<Moon />} label={t("cc.dnd")} on={focus.on} onClick={focus.toggle} />
            {!isLinux && <QuickButton icon={<Sunset />} label={t("cc.layout.night-light")} on={nightLight} onClick={() => flip("set_night_light", !nightLight, setNightLight, "on")} />}
            <QuickButton icon={<BatteryCharging />} label={t("cc.batterySaver")} on={saver} onClick={() => { invoke("open_battery_saver_settings").catch(() => { }); }} />
            <QuickButton icon={<Bell />} label={t("cc.notifications")} onClick={() => { invoke("open_notification_center").catch(() => { }); }} />
            <QuickButton icon={<Settings />} label={t("cc.settings")} onClick={() => { invoke("open_settings_window").catch(() => { }); }} />
            <QuickButton icon={<RotateCw />} label={t("general.restart")} onClick={() => { invoke("restart_portik").catch(() => { }); }} />
          </div>
          {bat && <div className="ds-foot"><span><BatIcon size={15} /> {percent(bat.level)}{bat.charging ? ` · ${t("battery.charging")}` : ""}</span></div>}
        </>
      )}
    </DockPop>
  );
}

/** The current weather; opens the forecast. */
export function DockWeather({ rainSoon, ...part }: Part & { rainSoon: boolean }) {
  const t = useT();
  const { temperature, weatherCondition, weatherIcon: Icon, cityName, tempUnit } = useWeather(true);
  const key = `weather.condition.${weatherCondition.toLowerCase().replace(/ /g, "")}`;
  const label = t(key) === key ? weatherCondition : t(key);
  if (temperature === null) return null;
  return (
    <BarButton className="dock-weather" barMenu {...part}>
      <span className="dw-icw">
        <Icon size={20} strokeWidth={1.9} className="dw-ic" />
        {rainSoon && <Droplet size={9} className="dw-drop" fill="currentColor" />}
      </span>
      <span className="dw-txt">
        <b>{temperature}°{tempUnit === "fahrenheit" ? "F" : "C"}</b>
        <i>{label}{cityName ? ` · ${cityName}` : ""}</i>
      </span>
    </BarButton>
  );
}
