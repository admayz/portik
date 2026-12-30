import { motion, AnimatePresence, useAnimation } from "framer-motion";
import { useEffect, useLayoutEffect, useState, useCallback, useRef, useMemo, memo } from "react";
import { listen, emit } from "@tauri-apps/api/event";
import { useFocus } from "./components/DockMore";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { UpdateCheckResult } from "./updater";
import { useWhatsNew } from "./hooks/useWhatsNew";
import "./App.css";
import "./surfaces.css";
import { initTheme } from "./theme";
import { PlayIcon, PauseIcon, SkipBackIcon, SkipForwardIcon, VolumeLowIcon, VolumeHighIcon, VolumeLevelIcon, MusicNoteIcon } from "./icons";
import { CompactMediaPlayer } from "./CompactMediaPlayer";
import { artTheme, FALLBACK_THEME, type ArtTheme } from "./music/palette";
import { useWeather } from "./hooks/useWeather";
import { useAirQuality } from "./hooks/useAirQuality";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { useLite } from "./useLite";
import { METER_WIDGETS } from "./lite";
import { useTrailingThrottle } from "./hooks/useTrailingThrottle";
import { useCaldav } from "./hooks/useCaldav";
import { NotchCalendar } from "./components/NotchCalendar";
import { NotchClock, StopwatchReadout } from "./components/NotchClock";
import { MediaSourceButton, type MediaSession } from "./components/MediaSourceButton";
import { ConnectionsView } from "./components/ConnectionsView";
import { NotchMenu } from "./components/NotchMenu";
import { BatteryIcon } from "./components/BatteryIcon";
import { BluetoothDeviceIcon, useBluetoothBatteries } from "./components/BluetoothBattery";
import { PhoneView, usePhone, usePhoneDesk } from "./components/PhoneView";
import { NotchTour, TOUR_STEPS } from "./components/NotchTour";
import { useStopwatch } from "./hooks/useStopwatch";
import { duration, percent, t as translate, useT } from "./i18n";
import { NotchShelf, useShelf } from "./components/NotchShelf";
import { parseCcLayout, parsePanelOrder, resolveCcLayout, type CcKind } from "./panelOrder";
import { NotchProgressBorder } from "./components/NotchProgressBorder";
import { SurfaceShape } from "./components/SurfaceShape";
import { playAgentSound } from "./agentSounds";
import { ToastIcon } from "./components/AppIcon";
import { AgentLeft, AgentDot, AgentLive, AgentPanel, type AgentActivity } from "./components/AgentStatus";
import { TimerLive, type Timer } from "./components/TimerLive";
import { SystemPanel } from "./components/SystemPanel";
import { AskPanel, askRoom, giveAsk, type AskRoom, type AskTab, type Fill } from "./components/AskPanel";
import { NotificationsPanel, AppsPanel, ClipboardPanel, PanelTabs, SummaryPanel, NotchHud, useLyrics, openToast, type Hud, type ToastItem } from "./components/ExtraPanels";
import { PrivacyMarks, type PrivacyUse } from "./components/PrivacyMarks";
import type { WidgetConfig } from "./components/StatusWidgetConfig";
import {
  DEFAULT_DUAL_CLOCK_ZONE,
  dayShiftLabel,
  formatZoneTime,
  measureDualClock,
  measureNotchDate,
  zoneDayShift,
  zoneDifferenceLabel,
  zoneOffsetLabel,
  notchFontLoaded,
} from "./dualClock";
import {
  formatNotchDate,
  parseNotchDateFormat,
  parseNotchDatePosition,
  type NotchDateFormat,
  type NotchDatePosition,
} from "./notchDate";
import { BellRing, Headphones, Keyboard,
  ChevronRight,
  Cpu,
  MemoryStick,
  Leaf,
  Activity,
  HardDrive,
  ArrowUpDown,
  Wifi,
  WifiOff,
  EthernetPort,
  LayoutGrid,
  Bluetooth as BluetoothLucide,
  Settings as SettingsLucide,
  Moon,
  Smartphone,
  PanelBottom,
  PanelTop,
  Bell,
  RotateCw,
  BatteryCharging,
  Sunset,
} from "lucide-react";
import { isLinux } from "./platform";
import { setVisibleInterval } from "./hooks/visibleInterval";
import { LISTENING, SONG_APP } from "./components/songId";
import { weeklyNotice } from "./weekly";

// One critically damped spring for the notch's width, height and corners, so the shape settles
// together without overshooting or wobbling.
const SHELL_SPRING = { type: "spring", stiffness: 400, damping: 40 } as const;

// Timer chime, synthesized with Web Audio so there's no asset. The context is made on the
// Start click so autoplay lets it play when the timer ends.
let timerChimeCtx: AudioContext | null = null;

const getTimerChimeCtx = (): AudioContext | null => {
  try {
    if (!timerChimeCtx) timerChimeCtx = new AudioContext();
    if (timerChimeCtx.state === "suspended") timerChimeCtx.resume().catch(() => {});
    return timerChimeCtx;
  } catch {
    return null;
  }
};

const playTimerChime = () => {
  const ctx = getTimerChimeCtx();
  if (!ctx) return;
  const start = ctx.currentTime + 0.02;
  const master = ctx.createGain();
  master.gain.value = 0.45;
  master.connect(ctx.destination);

  // Rising bell (A5, C#6, E6) with a quiet harmonic.
  const notes = [
    { freq: 880.0, at: 0 },
    { freq: 1108.73, at: 0.18 },
    { freq: 1318.51, at: 0.36 },
  ];
  notes.forEach(({ freq, at }) => {
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmonicGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    harmonic.type = "sine";
    harmonic.frequency.value = freq * 2.01;
    harmonicGain.gain.value = 0.12;
    gain.gain.setValueAtTime(0.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(0.32, start + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 1.4);
    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(master);
    osc.start(start + at);
    harmonic.start(start + at);
    osc.stop(start + at + 1.5);
    harmonic.stop(start + at + 1.5);
  });
};

// Simple SVG icons
function WifiIcon({ enabled, connected }: { enabled: boolean; connected: boolean }) {
  return <Wifi size={16} strokeWidth={2} opacity={!enabled ? 0.4 : connected ? 1 : 0.7} />;
}

function formatDuration(seconds: number): string {
  return duration(Math.max(1, Math.round(seconds / 60)));
}

function batteryTooltip(charging: boolean, level: number, secondsLeft: number | null): string {
  if (charging && level >= 100) return translate("battery.full");
  const state = translate(charging ? "battery.charging" : "battery.onBattery");
  if (secondsLeft === null || secondsLeft <= 0) return translate("battery.status", { state, level });
  return translate(charging ? "battery.untilFull" : "battery.left", { state, level, duration: formatDuration(secondsLeft) });
}

function EthernetIcon() {
  return <EthernetPort size={16} strokeWidth={2} />;
}

function TrayIcon() {
  return <LayoutGrid size={16} strokeWidth={2} />;
}

function GreenDownArrowIcon() {
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '18px',
      height: '18px',
      borderRadius: '50%',
      background: 'rgba(50, 215, 75, 0.15)',
      border: '1px solid rgba(50, 215, 75, 0.35)',
      boxShadow: '0 0 8px rgba(50, 215, 75, 0.25)',
      flexShrink: 0,
      verticalAlign: 'middle'
    }}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#32D74B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <line x1="12" y1="4" x2="12" y2="16"></line>
        <polyline points="18 10 12 16 6 10"></polyline>
        <line x1="6" y1="20" x2="18" y2="20"></line>
      </svg>
    </div>
  );
}

export const Visualizer = memo(function Visualizer({ isPlaying, bars = 5, height = 20 }: { isPlaying: boolean; bars?: number; height?: number }) {
  const box = useRef<HTMLDivElement>(null);

  // The bars are moved directly: thirty React renders a second for five numbers would cost more than drawing them.
  // A layout effect, so that their first frame already has the right height.
  useLayoutEffect(() => {
    const draw = (data: number[]) => {
      Array.from(box.current?.children ?? []).forEach((bar, i) => {
        (bar as HTMLElement).style.transform = `scaleY(${isPlaying ? Math.max(0.2, data[i] ?? 0.18) : 0.1})`;
      });
    };
    draw([]);
    if (!isPlaying) return;

    // Frames can arrive in bursts faster than the screen refreshes; only the newest is drawn.
    let latest: number[] = [];
    let frame = 0;
    const unlisten = listen<{ frequencies: number[] }>("audio-visualization", (event) => {
      latest = event.payload.frequencies;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(latest); });
    });

    return () => {
      unlisten.then(fn => fn());
      cancelAnimationFrame(frame);
    };
  }, [isPlaying, bars]);

  return (
    <div ref={box} className="visualizer-horizontal" style={{ height: `${height}px`, width: `${bars * 6}px` }}>
      {Array.from({ length: bars }, (_, i) => (
        <div key={i} className="bar-horizontal" style={{ opacity: isPlaying ? 0.95 : 0.5 }} />
      ))}
    </div>
  );
});

function UpdateActivity() {
  return (
    <div className="update-activity">
      <motion.div
        className="update-activity-glow"
        animate={{ opacity: [1, 0.5, 1], scale: [1, 0.9, 1] }}
        transition={{ duration: 1.6, repeat: 3, ease: "easeInOut" }}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#32D74B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v11" />
          <path d="M6 12l6 6 6-6" />
        </svg>
      </motion.div>
    </div>
  );
}

interface WifiStatus {
  enabled: boolean;
  connected: boolean;
}

interface MediaInfo {
  title: string;
  artist: string;
  is_playing: boolean;
  has_media: boolean;
  artwork?: string[];
  position_ms?: number;
  duration_ms?: number;
  seek_enabled?: boolean;
  position_updated_at?: number;
}

const MARQUEE_SPEED = 30; // px/s — constant for all titles
const MARQUEE_MIN_DURATION = 5; // floor so short titles don't flicker

const TitleMarquee = ({ title }: { title: string }) => {
  const textRef = useRef<HTMLSpanElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [scrollDistance, setScrollDistance] = useState(0);
  const [scrollDuration, setScrollDuration] = useState(8);

  useEffect(() => {
    const check = () => {
      if (textRef.current && containerRef.current) {
        const textWidth = textRef.current.scrollWidth;
        const containerWidth = containerRef.current.clientWidth;
        const overflow = textWidth > containerWidth;
        setIsOverflowing(overflow);
        if (overflow) {
          const distance = textWidth - containerWidth;
          setScrollDistance(distance);
          setScrollDuration(Math.max(distance / MARQUEE_SPEED, MARQUEE_MIN_DURATION));
        }
      }
    };
    check();
    const observer = new ResizeObserver(check);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [title]);

  return (
    <div ref={containerRef} className="premium-title-wrap" style={{ width: '100%', overflow: 'hidden' }}>
      <span
        ref={textRef}
        className={`premium-title ${isOverflowing ? 'marquee' : ''}`}
        style={{
          '--scroll-distance': isOverflowing ? `-${scrollDistance}px` : undefined,
          '--scroll-duration': `${scrollDuration}s`,
        } as React.CSSProperties}
      >
        {title}
      </span>
    </div>
  );
};




function TimeDisplay({ hour12 }: { hour12: boolean }) {
  const format = () => new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12,
  });
  const [text, setText] = useState(format);

  useEffect(() => {
    let timer: number;
    const tick = () => {
      setText(format());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => clearTimeout(timer);
  }, [hour12]);

  return <>{text}</>;
}

function App() {
  const t = useT();
  useEffect(() => {
    return initTheme({ backdrop: true });
  }, []);

  const [time, setTime] = useState("");
  const [dualTime, setDualTime] = useState("");
  const [dualDayShift, setDualDayShift] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [scale, setScale] = useState(() => parseFloat(localStorage.getItem("portik-scale") || "1.0"));
  const [timeFormat24h, setTimeFormat24h] = useState(() => localStorage.getItem("portik-time-format-24h") === "true");


  const [batteryLevel, setBatteryLevel] = useState(100);
  const [isCharging, setIsCharging] = useState(false);
  const [batterySecondsLeft, setBatterySecondsLeft] = useState<number | null>(null);
  const [widgetTip, setWidgetTip] = useState<string | null>(null);
  const [hasBattery, setHasBattery] = useState(() => localStorage.getItem("portik-has-battery") !== "false");
  const [showPowerPulse, setShowPowerPulse] = useState(false);
  const [showLowBatteryPulse, setShowLowBatteryPulse] = useState(false);
  const [lowBatteryThreshold, setLowBatteryThreshold] = useState(() => parseInt(localStorage.getItem("portik-low-battery-threshold") || "20"));
  const prevChargingRef = useRef<boolean | null>(null);
  const powerPulseTimeoutRef = useRef<any>(null);
  const lowBatteryPulseShownRef = useRef<boolean>(false);
  const batteryLow = hasBattery && !isCharging && batteryLevel <= lowBatteryThreshold;

  const [eventPeek, setEventPeek] = useState(false);
  const eventPeekTimeoutRef = useRef<any>(null);
  const updatePulseTimerRef = useRef<any>(null);
  const triggerEventPeek = useCallback((duration = 3000) => {
    setEventPeek(true);
    if (eventPeekTimeoutRef.current) clearTimeout(eventPeekTimeoutRef.current);
    eventPeekTimeoutRef.current = setTimeout(() => setEventPeek(false), duration);
  }, []);

  const [notchMode, setNotchMode] = useState(() => {
    const raw = localStorage.getItem("portik-notch-mode") || "fixed";
    if (raw === "auto-hide") return "smart";
    return raw;
  });


  useEffect(() => {
    if (hasBattery && isReady && prevChargingRef.current !== null && prevChargingRef.current !== isCharging) {
      setShowPowerPulse(true);
      if (notchMode === 'peek') triggerEventPeek(4000);
      if (powerPulseTimeoutRef.current) clearTimeout(powerPulseTimeoutRef.current);
      powerPulseTimeoutRef.current = setTimeout(() => {
        setShowPowerPulse(false);
      }, 4000);
    }
    prevChargingRef.current = isCharging;
  }, [isCharging, isReady, notchMode, triggerEventPeek, hasBattery]);

  useEffect(() => {
    // Trigger pulse when dropping below threshold while discharging
    if (hasBattery && isReady && batteryLevel <= lowBatteryThreshold && !isCharging && !lowBatteryPulseShownRef.current) {
      setShowLowBatteryPulse(true);
      if (notchMode === 'peek') triggerEventPeek(5000);
      lowBatteryPulseShownRef.current = true;
      setTimeout(() => setShowLowBatteryPulse(false), 5000);
    }

    // Reset the "shown" state if battery is charged or threshold is lowered
    if (isCharging || batteryLevel > lowBatteryThreshold) {
      lowBatteryPulseShownRef.current = false;
    }
  }, [batteryLevel, isCharging, lowBatteryThreshold, isReady, notchMode, triggerEventPeek, hasBattery]);

  // A short line in the closed notch: the new track, or a device that came or went.
  const [notchToast, setNotchToast] = useState<{ device: boolean; text: string } | null>(null);
  const toastTimeoutRef = useRef<any>(null);
  const showNotchToast = useCallback((device: boolean, text: string) => {
    setNotchToast({ device, text });
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => setNotchToast(null), 3500);
    triggerEventPeek(3500);
  }, [triggerEventPeek]);

  useEffect(() => {
    const unlisten = listen<{ name: string; connected: boolean }>("device-changed", ({ payload }) => {
      if (localStorage.getItem("portik-notch-device-alerts") !== "true") return;
      showNotchToast(true, t(payload.connected ? "device.connected" : "device.disconnected", { name: payload.name }));
    });
    return () => { unlisten.then(f => f()); };
  }, [showNotchToast, t]);

  // Weather state (managed by useWeather hook)

  // Media state
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo>({
    title: "",
    artist: "",
    is_playing: false,
    has_media: false
  });
  const [albumArtUrl, setAlbumArtUrl] = useState<string | null>(null);
  const [albumArtKey, setAlbumArtKey] = useState(0);
  const [musicTheme, setMusicTheme] = useState<ArtTheme>(FALLBACK_THEME);
  const musicThemeCache = useRef(new Map<string, ArtTheme>());
  const [volume, setVolume] = useState(0.5);
  const [isMuted, setIsMuted] = useState(false);
  // Sliders show 0 while muted, like the overlay.
  const displayVolume = isMuted ? 0 : volume;
  // null until the first fetch so the pill doesn't flash a wrong default.
  const [wifiStatus, setWifiStatus] = useState<WifiStatus | null>(null);
  const wifiEnabled = wifiStatus?.enabled ?? false;
  const wifiConnected = wifiStatus?.connected ?? false;
  const [bluetoothEnabled, setBluetoothEnabled] = useState(true);
  const [settingsLegacyMode, setSettingsLegacyMode] = useState(() => localStorage.getItem("portik-legacy-mode") === "true");
  const [ccView, setCcView] = useState<'main' | 'wifi' | 'bluetooth' | 'audio' | 'phone' | 'menu'>('main');
  const menuFromRef = useRef<typeof portikMode>('status');
  const showConnections = !settingsLegacyMode && ccView !== 'main' && ccView !== 'menu';
  const [lanStatus, setLanStatus] = useState<{ present: boolean; connected: boolean; name: string } | null>(null);
  const showLan = !settingsLegacyMode && !!lanStatus?.connected && !(wifiStatus?.enabled && wifiStatus.connected);
  const [batterySaverEnabled, setBatterySaverEnabled] = useState(false);
  const [nightLight, setNightLight] = useState(false);
  const [currentBrightness, setCurrentBrightness] = useState(50);

  // System metrics for status widgets
  const [cpuUsage, setCpuUsage] = useState(0);
  const [ramUsage, setRamUsage] = useState(0);
  const [ramTotal, setRamTotal] = useState(0);
  const [cpuHist, setCpuHist] = useState<number[]>([]);
  const [ramHist, setRamHist] = useState<number[]>([]);
  const [gpuUsage, setGpuUsage] = useState<number | null>(null);
  const alertRef = useRef({ cpuSince: 0, last: {} as Record<string, number> });
  const alert = useCallback((kind: string, title: string, body: string) => {
    const now = Date.now();
    if (now - (alertRef.current.last[kind] ?? 0) < 10 * 60_000) return; // one card per kind per 10 min
    alertRef.current.last[kind] = now;
    emit("notification-toast", { app: "Sistem", title, body });
  }, []);
  const [gpuHist, setGpuHist] = useState<number[]>([]);
  const [diskSpace, setDiskSpace] = useState(0);
  const [netWidgetMode, setNetWidgetMode] = useState(() => localStorage.getItem("portik-net-widget-mode") === "status" ? "status" : "speed");
  const [netUpSpeed, setNetUpSpeed] = useState(0);
  const [netDownSpeed, setNetDownSpeed] = useState(0);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [notchEnabled, setNotchEnabled] = useState(() => localStorage.getItem("portik-notch-enabled") !== "false");
  const lite = useLite();
  const [chosenWidgets, setStatusWidgets] = useState<WidgetConfig>({ left: ["weather"], right: ["battery"] });
  const noMeters = lite.hides("meters");
  const statusWidgets = useMemo(() => noMeters
    ? { ...chosenWidgets, left: chosenWidgets.left.filter((id) => !METER_WIDGETS.includes(id)), right: chosenWidgets.right.filter((id) => !METER_WIDGETS.includes(id)) }
    : chosenWidgets, [chosenWidgets, noMeters]);

  const [windowLabel, setWindowLabel] = useState<string>("");
  const phone = usePhone(windowLabel === "main" || windowLabel.startsWith("main-"));
  useEffect(() => {
    setWindowLabel(getCurrentWebviewWindow().label);
  }, []);
  const isNotchWindow = windowLabel === 'main' || windowLabel.startsWith('main-');

  // Update state
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [showUpdateIndicator, setShowUpdateIndicator] = useState(() => localStorage.getItem("portik-show-update-indicator") !== "false");
  const [showUpdatePulse, setShowUpdatePulse] = useState(false);

  const [toast, setToast] = useState<{ app: string; title: string; body: string; icon?: string; aumid?: string; url?: string; path?: string; join?: boolean } | null>(null);
  const [toastHistory, setToastHistory] = useState<ToastItem[]>([]);
  // Event and task alerts wait their turn: one card at a time, and none is covered before it was seen.
  const toastNow = useRef<(typeof toast & { reminder?: boolean }) | null>(null);
  const reminders = useRef<NonNullable<typeof toastNow.current>[]>([]);
  // A notification waits while the pointer is on it, so it can be read and clicked.
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastHeld = useRef(false);
  const pointerOnNotch = useRef(false);
  const notchOpen = useRef(false);
  notchOpen.current = isHovered;
  const closeToastIn = useCallback((ms: number, blink = false) => {
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      // Also one that came while the pointer was already resting on the closed notch.
      if (!blink && pointerOnNotch.current && !notchOpen.current) toastHeld.current = true;
      if (!toastHeld.current) setToast(null);
    }, ms);
  }, []);

  // Who is using the microphone, camera or location, and whether the microphones are off.
  const [privacy, setPrivacy] = useState<PrivacyUse>({ mic: [], camera: [], location: [], muted: false });
  // Volume/brightness HUD inside the notch (replaces the edge overlays). The first event of each kind only seeds the value.
  const [hud, setHud] = useState<Hud | null>(null);
  useEffect(() => {
    if (windowLabel !== 'main' && !windowLabel.startsWith('main-')) return;
    let clear: ReturnType<typeof setTimeout> | undefined;
    const last: Record<string, string | undefined> = {};
    const show = (h: Hud) => {
      if (localStorage.getItem(`portik-${h.kind}-overlay-enabled`) === "false") return;
      const key = `${h.value}:${h.muted}`;
      const seen = last[h.kind];
      last[h.kind] = key;
      if (seen === undefined || seen === key) return;
      invoke("hide_native_osd").catch(() => { });
      setHud(h);
      clearTimeout(clear);
      clear = setTimeout(() => setHud(null), 1600);
    };
    const un1 = listen<{ volume: number; is_muted: boolean }>("volume-change", (e) => show({ kind: "volume", value: e.payload.volume * 100, muted: e.payload.is_muted }));
    const un2 = listen<{ brightness: number }>("brightness-change", (e) => show({ kind: "brightness", value: e.payload.brightness, muted: false }));
    // The shortcut was asked for, so it always shows, also the first time.
    const un3 = listen<boolean | null>("mic-muted", (e) => {
      setPrivacy((p) => ({ ...p, muted: e.payload === true }));
      setHud({ kind: "mic", value: e.payload === null ? 0 : 1, muted: e.payload === true });
      clearTimeout(clear);
      clear = setTimeout(() => setHud(null), 1600);
    });
    return () => { clearTimeout(clear); un1.then((f) => f()); un2.then((f) => f()); un3.then((f) => f()); };
  }, [windowLabel]);
  const [unseenToasts, setUnseenToasts] = useState(false);
  const [downloading, setDownloading] = useState<{ count: number; pct: number }>({ count: 0, pct: 0 });
  useEffect(() => {
    const un = listen<{ count: number; pct: number }>("downloads-progress", (e) => setDownloading(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => {
    const un = listen<PrivacyUse>("privacy-use", (e) => setPrivacy(e.payload));
    invoke<PrivacyUse>("privacy_state").then((now) => now && setPrivacy(now)).catch(() => {});
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => {
    toastNow.current = toast;
    const next = !toast && reminders.current.shift();
    if (!next) return;
    toastNow.current = next;
    toastHeld.current = false;
    setToast(next);
    if (notchMode === 'peek') triggerEventPeek(30_000);
    closeToastIn(30_000);
  }, [toast]);

  useEffect(() => {
    const unlisten = listen<{ app: string; title: string; body: string; icon?: string; aumid?: string; url?: string; path?: string; join?: boolean; reminder?: boolean }>("notification-toast", (event) => {
      // Focus mode (toggled from the dock, shared via localStorage): keep the history, skip the card.
      const song = event.payload.app === SONG_APP; // asked for by the user, so focus mode doesn't hide it
      // An event or task alert was asked for too, and a missed meeting costs more than the interruption.
      const reminder = !!event.payload.reminder;
      if (localStorage.getItem("portik-focus") === "1" && !song && !reminder) {
        setToastHistory((h) => [{ ...event.payload, at: Date.now() }, ...h].slice(0, 20));
        return;
      }
      const listening = song && event.payload.title === LISTENING;
      const key = event.payload.app === "Klavye"; // a blink, not a notification
      const stay = listening || reminder ? 30_000 : song ? 10_000 : key ? 1500 : event.payload.app === "Ekran çevirisi" ? 12_000 : 6000;
      if (key) toastHeld.current = false; // over a held notification it still goes away by itself
      // Alerts that arrive together reach here before React draws, so the card on screen is kept in a ref.
      const shown = toastNow.current;
      const wait = reminder && shown?.reminder;
      if (wait) reminders.current.push(event.payload);
      else {
        if (shown?.reminder) reminders.current.unshift(shown); // comes back after this one
        toastNow.current = event.payload;
        setToast(event.payload);
      }
      if (!listening && !key) {
        setToastHistory((h) => [{ ...event.payload, at: Date.now() }, ...h].slice(0, 20));
        setUnseenToasts(true);
      }
      if (wait) return;
      if (notchMode === 'peek') triggerEventPeek(stay);
      closeToastIn(stay, key);
    });
    return () => { unlisten.then((fn) => fn()); };
  }, [notchMode, triggerEventPeek, closeToastIn]);

  useEffect(() => {
    if (windowLabel !== 'main') return;

    let unlisten: (() => void) | undefined;
    let disposed = false;

    listen<UpdateCheckResult>("update-available", (event) => {
      setUpdateAvailable(event.payload.available);
      if (!event.payload.available) {
        setShowUpdatePulse(false);
        if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
        return;
      }
      setShowUpdatePulse(true);
      if (notchMode === 'peek') triggerEventPeek(6000);
      if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
      updatePulseTimerRef.current = setTimeout(() => {
        setShowUpdatePulse(false);
      }, 6000);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    invoke<UpdateCheckResult>("get_update_state")
      .then((state) => setUpdateAvailable(state.available))
      .catch((e) => console.error("Failed to read update state:", e));

    return () => {
      disposed = true;
      unlisten?.();
      if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
    };
  }, [windowLabel, notchMode, triggerEventPeek]);

  const [isVisible, setIsVisible] = useState(true);
  const [isImpacted, setIsImpacted] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [startupAnimating, setStartupAnimating] = useState(false);

  const [dockMode, setDockMode] = useState(() => {
    const raw = localStorage.getItem("portik-dock-mode") || "smart";
    if (raw === "auto-hide") return "smart";
    return raw;
  });
  const focus = useFocus();
  const [dockEnabled, setDockEnabled] = useState(() => localStorage.getItem("portik-dock-enabled") !== "false");
  const [isNotchHovered, setIsNotchHovered] = useState(false);
  const [agentActivity, setAgentActivity] = useState<AgentActivity | null>(null);
  const [timers, setTimers] = useState<Timer[]>([]);
  useEffect(() => {
    invoke<Timer[]>("timer_list").then(setTimers).catch(() => { });
    const un = listen<Timer[]>("timers", (e) => setTimers(e.payload));
    return () => { un.then((f) => f()); };
  }, []);
  const [agentPicks, setAgentPicks] = useState<{ id: number; choices: number[] }>({ id: 0, choices: [] });
  const lastAgentKey = useRef("");
  const windowLabelRef = useRef("");
  windowLabelRef.current = windowLabel;

  const [isEdgeHovered, setIsEdgeHovered] = useState(false);
  const [isOverlapped, setIsOverlapped] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hotkeyHidden, setHotkeyHidden] = useState(false);
  const [interactionState, setInteractionState] = useState<'active' | 'grace' | 'none'>('none');
  const portikRef = useRef<HTMLDivElement>(null);
  const [notchOffset, setNotchOffset] = useState(() => Number(localStorage.getItem("portik-notch-offset")) || 0);
  const dockEnabledInitial = useRef(true);
  const dockModeInitial = useRef(true);
  const notchModeInitial = useRef(true);

  const [portikMode, setPortikMode] = useState<'music' | 'calendar' | 'command-center' | 'status' | 'system' | 'shelf' | 'notifications' | 'apps' | 'clipboard' | 'lyrics' | 'agent' | 'ask'>('status');
  const [askTab, setAskTab] = useState<AskTab>('ask');
  const [askSpace, setAskSpace] = useState<AskRoom>(askRoom);
  const [pinnedCount, setPinnedCount] = useState(12);
  const [tourActive, setTourActive] = useState(false);

  const isAnyInteraction = isHovered || isNotchHovered || isEdgeHovered;
  const isHidden = hotkeyHidden || ((notchMode === 'smart' || notchMode === 'peek') && isFullscreen) ||
    (!startupAnimating && !tourActive && !(isNotchWindow && (agentActivity || timers.length > 0 || (toast && !toast.aumid))) && (
      (notchMode === 'smart' && isOverlapped && interactionState === 'none') ||
      (notchMode === 'peek' && interactionState === 'none' && !eventPeek)
    ));

  useEffect(() => {
    if (isAnyInteraction) {
      setInteractionState('active');
    } else if (interactionState !== 'none') {
      setInteractionState('grace');
      const timer = setTimeout(() => setInteractionState('none'), 800);
      return () => clearTimeout(timer);
    }
  }, [isAnyInteraction]);

  useEffect(() => {
    if (isNotchWindow) {
      invoke('set_notch_hovered', { hovered: isNotchHovered }).catch(() => { });
    }
  }, [isNotchHovered, isNotchWindow]);

  // Tell the backend when the notch is hidden (smart/peek) so it stays click-through.
  useEffect(() => {
    if (isNotchWindow) {
      invoke('set_notch_hidden', { hidden: !isVisible || isHidden }).catch(() => { });
    }
  }, [isVisible, isHidden, isNotchWindow]);

  useEffect(() => {
    let lastSent = "";
    const updateRect = () => {
      if (portikRef.current && isNotchWindow) {
        const rect = portikRef.current.getBoundingClientRect();
        const card = tourActive ? document.querySelector('.tour-bar')?.getBoundingClientRect() : undefined;
        const left = card ? Math.min(rect.left, card.left) : rect.left;
        const right = card ? Math.max(rect.right, card.right) : rect.right;
        const bottom = card ? Math.max(rect.bottom, card.bottom) : rect.bottom;
        const next = {
          x: Math.round(left),
          y: Math.round(rect.y),
          width: Math.round(right - left),
          height: Math.round(bottom - rect.y)
        };
        const key = `${next.x},${next.y},${next.width},${next.height}`;
        if (key === lastSent) return;
        lastSent = key;
        invoke('update_notch_rect', { rect: next }).catch(() => { lastSent = ""; });
      }
    };

    updateRect();
    window.addEventListener('resize', updateRect);
    const observer = new ResizeObserver(updateRect);
    if (portikRef.current) observer.observe(portikRef.current);

    const poll = setVisibleInterval(updateRect, 500);

    return () => {
      window.removeEventListener('resize', updateRect);
      observer.disconnect();
      clearInterval(poll);
    };
  }, [isExpanded, isHidden, windowLabel, scale, tourActive, notchOffset]);

  useEffect(() => {
    if (!windowLabel) return;

    // Only animate the main top-bar
    if (windowLabel !== 'main') {
      setIsReady(true);
      setIsImpacted(true);
      setIsExpanded(true);
      return;
    }

    const proceedWithStartup = () => {
      const checkVisibility = async () => {
        try {
          const win = getCurrentWebviewWindow();
          const visible = await win.isVisible();
          if (visible) {
            setStartupAnimating(true);
            setIsReady(true);
            setTimeout(() => {
              setIsImpacted(true);
              setIsExpanded(true);
            }, 240);
            setTimeout(() => setStartupAnimating(false), 1500);
            return true;
          }
        } catch (e) { }
        return false;
      };

      let attempts = 0;
      const interval = setInterval(async () => {
        attempts++;
        if (attempts > 50 && attempts % 10 !== 0) return;
        if (await checkVisibility()) clearInterval(interval);
      }, 100);

      checkVisibility();
      return interval;
    };

    const DOCK_SYNC_DELAY_MS = 400;
    let interval: any;
    const syncTimer = setTimeout(() => { interval = proceedWithStartup(); }, DOCK_SYNC_DELAY_MS);
    return () => {
      clearTimeout(syncTimer);
      if (interval) clearInterval(interval);
    };
  }, [windowLabel]);

  // Settings state
  const [settingsWeatherEnabled, setSettingsWeatherEnabled] = useState(() => localStorage.getItem("portik-weather-enabled") !== "false");
  const [settingsCalendarEnabled, setSettingsCalendarEnabled] = useState(() => localStorage.getItem("portik-calendar-enabled") !== "false");
  const [settingsTimerEnabled, setSettingsTimerEnabled] = useState(
    () => (localStorage.getItem("portik-timer-enabled") ?? localStorage.getItem("portik-calendar-enabled")) !== "false",
  );
  const [settingsTimerSoundEnabled, setSettingsTimerSoundEnabled] = useState(
    () => localStorage.getItem("portik-timer-sound-enabled") !== "false",
  );
  const [settingsTimerProgressEnabled, setSettingsTimerProgressEnabled] = useState(
    () => localStorage.getItem("portik-notch-timer-progress") !== "false",
  );
  const [settingsStopwatchEnabled, setSettingsStopwatchEnabled] = useState(
    () => (localStorage.getItem("portik-stopwatch-enabled") ?? localStorage.getItem("portik-calendar-enabled")) !== "false",
  );
  const [settingsPomodoroEnabled, setSettingsPomodoroEnabled] = useState(() => localStorage.getItem("portik-notch-pomodoro") === "true");
  const showClockColumn = settingsTimerEnabled || settingsStopwatchEnabled || settingsPomodoroEnabled;
  const [settingsDualClockEnabled, setSettingsDualClockEnabled] = useState(() => localStorage.getItem("portik-dual-clock-enabled") === "true");
  const [dualClockZone, setDualClockZone] = useState(() => localStorage.getItem("portik-dual-clock-zone") || DEFAULT_DUAL_CLOCK_ZONE);
  const [dualClockLabel, setDualClockLabel] = useState(() => localStorage.getItem("portik-dual-clock-label") || DEFAULT_DUAL_CLOCK_ZONE);
  const [settingsDateEnabled, setSettingsDateEnabled] = useState(() => localStorage.getItem("portik-notch-date-enabled") === "true");
  const [dateFormat, setDateFormat] = useState<NotchDateFormat>(() => parseNotchDateFormat(localStorage.getItem("portik-notch-date-format")));
  const [datePosition, setDatePosition] = useState<NotchDatePosition>(() => parseNotchDatePosition(localStorage.getItem("portik-notch-date-position")));
  const [dateText, setDateText] = useState("");
  const productivityEnabled = settingsCalendarEnabled || showClockColumn;
  const [settingsMusicModeEnabled, setSettingsMusicModeEnabled] = useState(() => localStorage.getItem("portik-music-mode-enabled") !== "false");
  const [settingsMusicCompactNotch, setSettingsMusicCompactNotch] = useState(() => localStorage.getItem("portik-music-compact-notch") !== "false");
  const [settingsScrollVolume, setSettingsScrollVolume] = useState(() => localStorage.getItem("portik-notch-scroll-volume") === "true");
  const [reversePanelScroll, setReversePanelScroll] = useState(() => localStorage.getItem("portik-notch-scroll-direction") === "up");
  const [openOnClick, setOpenOnClick] = useState(() => localStorage.getItem("portik-notch-open") === "click");
  const [settingsShelfPersist, setSettingsShelfPersist] = useState(() => localStorage.getItem("portik-shelf-persist") === "true");
  const [settingsRememberMode, setSettingsRememberMode] = useState(() => localStorage.getItem("portik-notch-remember-mode") === "true");
  const [panelControlCenter, setPanelControlCenter] = useState(() => localStorage.getItem("portik-panel-control-center-enabled") !== "false");
  const [panelShelf, setPanelShelf] = useState(() => localStorage.getItem("portik-panel-shelf-enabled") !== "false");
  const [panelStatus, setPanelStatus] = useState(() => localStorage.getItem("portik-panel-status-enabled") !== "false");
  const [panelOrder, setPanelOrder] = useState(() => parsePanelOrder(localStorage.getItem("portik-panel-order")));
  const [ccLayout, setCcLayout] = useState(() => parseCcLayout(localStorage.getItem("portik-cc-layout")));
  const ccResolved = resolveCcLayout(ccLayout);
  const ccStyle = (kind: CcKind, id: string) => {
    const index = ccResolved[kind].indexOf(id);
    return index < 0 ? { display: 'none' as const } : { order: index };
  };
  const rememberedModeRef = useRef<"command-center" | "calendar" | null>(null);
  const [visualizerChosen, setSettingsVisualizerEnabled] = useState(() => localStorage.getItem("portik-visualizer-enabled") !== "false");
  const settingsVisualizerEnabled = visualizerChosen && !lite.hides("bars");
  const [settingsAlbumArtEnabled, setSettingsAlbumArtEnabled] = useState(() => localStorage.getItem("portik-media-album-art-enabled") !== "false");
  const [settingsAmbienceEnabled, setSettingsAmbienceEnabled] = useState(() => localStorage.getItem("portik-media-ambience-enabled") !== "false");
  const [settingsCompactGlowEnabled, setSettingsCompactGlowEnabled] = useState(() => localStorage.getItem("portik-media-compact-glow-enabled") !== "false");
  const [settingsArtworkTheme, setSettingsArtworkTheme] = useState(() => localStorage.getItem("portik-media-artwork-theme") === "true");
  const [settingsCornersEnabled, setSettingsCornersEnabled] = useState(() => localStorage.getItem("portik-corners-enabled") === "true");
  const [mediaLayout, setMediaLayout] = useState<'classic' | 'compact'>(() => (localStorage.getItem("portik-media-layout") as 'classic' | 'compact') || 'classic');
  const [compactVolumeExpanded, setCompactVolumeExpanded] = useState(false);

  // Album-art color grading: extract the palette once per artwork URL and cache
  // it (Rust re-emits the same data URL for the same track, see services.rs).
  useEffect(() => {
    if (!albumArtUrl) {
      setMusicTheme(FALLBACK_THEME);
      return;
    }
    const cached = musicThemeCache.current.get(albumArtUrl);
    if (cached) {
      setMusicTheme(cached);
      return;
    }
    let cancelled = false;
    artTheme(albumArtUrl).then((theme) => {
      const cache = musicThemeCache.current;
      cache.set(albumArtUrl, theme);
      if (cache.size > 20) cache.delete(cache.keys().next().value!); // the keys are whole pictures
      if (!cancelled) setMusicTheme(theme);
    });
    return () => {
      cancelled = true;
    };
  }, [albumArtUrl, settingsArtworkTheme]);

  // Weather hook
  const { temperature, weatherCondition, weatherIcon: WeatherIcon, cityName, tempUnit } = useWeather(settingsWeatherEnabled);
  const air = useAirQuality(settingsWeatherEnabled && isNotchWindow && (portikMode === 'status' || statusWidgets.left.includes("air") || statusWidgets.right.includes("air")));
  const airText = air && `${t("widgets.air")}: ${t(air.label)} · ${t("air.index")} ${air.aqi}${air.pm25 === null ? "" : ` · PM2.5 ${air.pm25} µg/m³`}`;

  const refreshNotchMode = () => {
    invoke<string>('get_notch_mode_for_window').then(setNotchMode).catch(() => {});
  };

  const refreshDockMode = () => {
    invoke<string>('get_dock_mode_for_window').then(setDockMode).catch(() => {});
  };

  useEffect(() => {
    const unlisten = listen("monitors-changed", () => { refreshNotchMode(); refreshDockMode(); });
    return () => { unlisten.then(f => f()); };
  }, []);

  useWhatsNew(windowLabel === 'main');

  useEffect(() => {
    if (!windowLabel) return;

    invoke("load_settings").then((settings: any) => {
      const getVal = (key: string, fallback: string | null = null) => {
        const val = settings[key];
        if (val !== undefined && val !== null) return String(val);
        const local = localStorage.getItem(key);
        if (local !== null) return local;
        return fallback;
      };

      setSettingsWeatherEnabled(getVal("portik-weather-enabled", "true") !== "false");
      setSettingsCalendarEnabled(getVal("portik-calendar-enabled", "true") !== "false");
      setSettingsTimerEnabled((getVal("portik-timer-enabled") ?? getVal("portik-calendar-enabled", "true")) !== "false");
      setSettingsTimerSoundEnabled(getVal("portik-timer-sound-enabled", "true") !== "false");
      setSettingsStopwatchEnabled((getVal("portik-stopwatch-enabled") ?? getVal("portik-calendar-enabled", "true")) !== "false");
      setSettingsPomodoroEnabled(getVal("portik-notch-pomodoro", "false") === "true");
      setSettingsDualClockEnabled(getVal("portik-dual-clock-enabled", "false") === "true");
      setDualClockZone(getVal("portik-dual-clock-zone") || DEFAULT_DUAL_CLOCK_ZONE);
      setDualClockLabel(getVal("portik-dual-clock-label") || DEFAULT_DUAL_CLOCK_ZONE);
      setSettingsDateEnabled(getVal("portik-notch-date-enabled", "false") === "true");
      setDateFormat(parseNotchDateFormat(getVal("portik-notch-date-format")));
      setDatePosition(parseNotchDatePosition(getVal("portik-notch-date-position")));
      setSettingsMusicModeEnabled(getVal("portik-music-mode-enabled", "true") !== "false");
      setSettingsMusicCompactNotch(getVal("portik-music-compact-notch", "true") !== "false");
      const viz = getVal("portik-media-visualizer-enabled") ?? getVal("portik-visualizer-enabled", "true");
      setSettingsVisualizerEnabled(viz !== "false");
      setSettingsAlbumArtEnabled(getVal("portik-media-album-art-enabled", "true") !== "false");
      setSettingsAmbienceEnabled(getVal("portik-media-ambience-enabled", "true") !== "false");
      setSettingsCompactGlowEnabled(getVal("portik-media-compact-glow-enabled", "true") !== "false");
      setSettingsArtworkTheme(getVal("portik-media-artwork-theme", "false") === "true");
      setSettingsCornersEnabled(getVal("portik-corners-enabled", "false") === "true");
      const time24h = getVal("portik-time-format-24h");
      setTimeFormat24h(time24h === "true");
      // Not chosen yet: follow Windows. Kept in localStorage, where the calendar and Settings read it too.
      if (time24h === null) {
        invoke<boolean | null>("system_uses_24h").then((on) => {
          if (on === null || localStorage.getItem("portik-time-format-24h") !== null) return;
          localStorage.setItem("portik-time-format-24h", String(on));
          setTimeFormat24h(on);
        }).catch(() => {});
      }
      setSettingsLegacyMode(getVal("portik-legacy-mode") === "true");
      setReversePanelScroll(getVal("portik-notch-scroll-direction") === "up");
      const openWith = getVal("portik-notch-open") ?? "hover";
      localStorage.setItem("portik-notch-open", openWith);
      setOpenOnClick(openWith === "click");
      const offset = Number(getVal("portik-notch-offset")) || 0;
      localStorage.setItem("portik-notch-offset", String(offset));
      setNotchOffset(offset);
      const scrollVolume = getVal("portik-notch-scroll-volume") === "true";
      localStorage.setItem("portik-notch-scroll-volume", String(scrollVolume));
      setSettingsScrollVolume(scrollVolume);

      const thresholdStr = getVal("portik-low-battery-threshold", "20");
      if (thresholdStr) setLowBatteryThreshold(parseInt(thresholdStr as string));

      refreshNotchMode();
      refreshDockMode();

      if (windowLabel === 'main') {
        const firstRun = localStorage.getItem("portik-first-run") === null;
        if (firstRun) {
          invoke<boolean>("get_autostart").then(enabled => {
            if (!enabled) invoke("set_autostart", { enabled: true }).catch(() => { });
          }).catch(() => { });
          localStorage.setItem("portik-first-run", "done");
        }
        const rawDockMode = getVal("portik-dock-mode", "smart") as string;
        const dockMode = rawDockMode === "auto-hide" ? "smart" : rawDockMode;
        const syncWindows = async () => {
          const dockEnabled = getVal("portik-dock-enabled", "true") === "true";
          const resolvedNotchMode = await invoke<string>('get_notch_mode_for_window').catch(() => "fixed");
          await Promise.all([
            dockEnabled ? invoke("init_dock", { mode: dockMode }) : Promise.resolve(),
            invoke("change_notch_mode", { mode: resolvedNotchMode }),
          ]);
          await invoke("sync_appbar");
        };

        const dockEnabled = getVal("portik-dock-enabled", "true") === "true";
        const runDockInit = () => {
          // 1. Snappy initial sync
          setTimeout(syncWindows, 400);
          // 2. Safety-net dock retry
          if (dockEnabled) {
            setTimeout(() => invoke("init_dock", { mode: dockMode }).catch(() => {}), 1500);
          }
          // 3. Layout corrections
          setTimeout(() => invoke("sync_appbar"), 1000);
          setTimeout(() => invoke("sync_appbar"), 2500);
          setTimeout(() => invoke("sync_appbar"), 5000);
        };

        runDockInit();
      }

      const scaleVal = getVal("portik-scale");
      if (scaleVal !== null) setScale(parseFloat(scaleVal));

      setNetWidgetMode(getVal("portik-net-widget-mode") === "status" ? "status" : "speed");

      const widgetsVal = getVal("portik-status-widgets");
      if (widgetsVal) {
        try {
          const parsed = JSON.parse(widgetsVal);
          if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
            setStatusWidgets({ ...parsed, left: parsed.left.slice(0, 2), right: parsed.right.slice(0, 2) });
          }
        } catch {}
      }
    }).catch(console.error);
  }, [windowLabel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Disable context menu globally
    const preventContext = (e: MouseEvent) => e.preventDefault();
    document.addEventListener('contextmenu', preventContext);

    const unlistenVisibility = listen<boolean>("visibility-change", (event) => {
      setIsVisible(event.payload);
    });

    // Only this notch's events, the other monitor's notch shouldn't react.
    const thisWindow = getCurrentWebviewWindow();

    const unlistenNotchOverlap = thisWindow.listen<boolean>("notch-overlap", (event) => {
      setIsOverlapped(event.payload);
    });

    const unlistenNotchEdgeHover = thisWindow.listen<boolean>("notch-edge-hover", (event) => {
      setIsEdgeHovered(event.payload);
    });

    const unlistenHotkey = listen("notch-hotkey-toggle", () => {
      setHotkeyHidden(prev => !prev);
      setIsEdgeHovered(false);
      setIsNotchHovered(false);
    });

    const unlistenCycle = listen("notch-hotkey-cycle", () => cyclePanelRef.current());

    const unlistenAsk = listen<AskTab>("notch-ask", (event) => {
      if (thisWindow.label !== 'main') return;
      setHotkeyHidden(false);
      setAskTab(event.payload === 'translate' ? 'translate' : 'ask');
      setIsHovered(true);
      setPortikMode('ask');
    });

    const unlistenFill = listen<Fill>("notch-fill", (event) => { if (thisWindow.label === 'main') giveAsk(event.payload); });

    const unlistenNotchFullscreen = thisWindow.listen<boolean>("notch-fullscreen", (event) => {
      setIsFullscreen(event.payload);
      if (event.payload) {
        setIsEdgeHovered(false);
        setIsNotchHovered(false);
      }
    });

    const unlistenSettingsReset = listen("settings-reset", () => {
      localStorage.clear();
      window.location.reload();
    });

    return () => {
      unlistenVisibility.then(f => f());
      unlistenNotchOverlap.then(f => f());
      unlistenNotchEdgeHover.then(f => f());
      unlistenNotchFullscreen.then(f => f());
      unlistenHotkey.then(f => f());
      unlistenCycle.then(f => f());
      unlistenAsk.then(f => f());
      unlistenFill.then(f => f());
      unlistenSettingsReset.then(f => f());
      document.removeEventListener('contextmenu', preventContext);
    };
  }, [windowLabel]);

  // Settings sync — consolidated dispatch for all settings events
  useSettingsSync(
    {
      "portik-weather-enabled": setSettingsWeatherEnabled,
      "portik-calendar-enabled": setSettingsCalendarEnabled,
      "portik-timer-enabled": setSettingsTimerEnabled,
      "portik-timer-sound-enabled": setSettingsTimerSoundEnabled,
      "portik-notch-timer-progress": setSettingsTimerProgressEnabled,
      "portik-stopwatch-enabled": setSettingsStopwatchEnabled,
      "portik-notch-pomodoro": setSettingsPomodoroEnabled,
      "portik-dual-clock-enabled": setSettingsDualClockEnabled,
      "portik-dual-clock-zone": (value) => setDualClockZone(String(value)),
      "portik-dual-clock-label": (value) => setDualClockLabel(String(value)),
      "portik-notch-date-enabled": (value) => setSettingsDateEnabled(value === true || value === "true"),
      "portik-notch-date-format": (value) => setDateFormat(parseNotchDateFormat(value)),
      "portik-notch-date-position": (value) => setDatePosition(parseNotchDatePosition(value)),
      "portik-music-mode-enabled": setSettingsMusicModeEnabled,
      "portik-music-compact-notch": setSettingsMusicCompactNotch,
      "portik-notch-scroll-volume": setSettingsScrollVolume,
      "portik-notch-scroll-direction": (v) => setReversePanelScroll(v === "up"),
      "portik-notch-open": (v) => setOpenOnClick(v === "click"),
      "portik-notch-offset": (v) => setNotchOffset(Number(v) || 0),
      "portik-shelf-persist": setSettingsShelfPersist,
      "portik-notch-remember-mode": setSettingsRememberMode,
      "portik-panel-control-center-enabled": (v) => setPanelControlCenter(v !== false && v !== "false"),
      "portik-panel-shelf-enabled": (v) => setPanelShelf(v !== false && v !== "false"),
      "portik-panel-status-enabled": (v) => setPanelStatus(v !== false && v !== "false"),
      "portik-panel-order": (v) => setPanelOrder(parsePanelOrder(v === null ? null : String(v))),
      "portik-cc-layout": (v) => setCcLayout(parseCcLayout(v === null ? null : String(v))),
      "portik-media-visualizer-enabled": setSettingsVisualizerEnabled,
      "portik-visualizer-enabled": setSettingsVisualizerEnabled,
      "portik-media-album-art-enabled": setSettingsAlbumArtEnabled,
      "portik-media-ambience-enabled": setSettingsAmbienceEnabled,
      "portik-media-compact-glow-enabled": setSettingsCompactGlowEnabled,
      "portik-media-artwork-theme": setSettingsArtworkTheme,
      "portik-media-layout": setMediaLayout,
      "portik-corners-enabled": setSettingsCornersEnabled,
      "portik-scale": setScale,
      "portik-low-battery-threshold": setLowBatteryThreshold,
      "portik-dock-enabled": setDockEnabled,
      "portik-notch-enabled": (v) => setNotchEnabled(String(v) !== "false"),
      "portik-dock-mode": refreshDockMode,
      "portik-dock-mode-by-monitor": refreshDockMode,
      "portik-dock-monitor-mode": refreshDockMode,
      "portik-dock-monitor-id": refreshDockMode,
      "portik-notch-mode": refreshNotchMode,
      "portik-notch-mode-by-monitor": refreshNotchMode,
      "portik-notch-monitor-mode": refreshNotchMode,
      "portik-notch-monitor-id": refreshNotchMode,
      "portik-net-widget-mode": (value) => setNetWidgetMode(value === "status" ? "status" : "speed"),
      "portik-status-widgets": (value) => {
        try {
          const parsed = JSON.parse(value);
          if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
            setStatusWidgets({ ...parsed, left: parsed.left.slice(0, 2), right: parsed.right.slice(0, 2) });
          }
        } catch {}
      },
      "portik-show-update-indicator": (value) => setShowUpdateIndicator(String(value) === "true"),
      "portik-time-format-24h": setTimeFormat24h,
      "portik-legacy-mode": setSettingsLegacyMode,
    },
    [windowLabel]
  );

  // Side effects: dock-enabled (skip first render — startup code handles initial state)
  useEffect(() => {
    if (windowLabel !== 'main') return;
    if (dockEnabledInitial.current) { dockEnabledInitial.current = false; return; }
    if (dockEnabled) {
      invoke("init_dock", { mode: localStorage.getItem("portik-dock-mode") || "smart" });
    } else {
      invoke("toggle_dock", { enable: false });
    }
    setTimeout(() => invoke("sync_appbar"), 200);
  }, [dockEnabled, windowLabel]);

  // Side effects: dock-mode (skip first render)
  useEffect(() => {
    if (windowLabel !== 'main') return;
    if (dockModeInitial.current) { dockModeInitial.current = false; return; }
    invoke("change_dock_mode", { mode: dockMode });
    setTimeout(() => invoke("sync_appbar"), 200);
  }, [dockMode, windowLabel]);

  // Side effects: notch-mode (skip first render)
  useEffect(() => {
    if (windowLabel !== 'main') return;
    if (notchModeInitial.current) { notchModeInitial.current = false; return; }
    invoke("change_notch_mode", { mode: notchMode });
  }, [notchMode, windowLabel]);

  const [tourStep, setTourStep] = useState(0);
  const tourAutoStartedRef = useRef(false);

  const portikModeRef = useRef(portikMode);
  portikModeRef.current = portikMode;
  // What the open notch covered just before the last panel change: a shorter panel shrinks away from the pointer.
  const oldArea = useRef<{ rect: { x: number; y: number; width: number; height: number }; at: number } | null>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (!wasOpen.current || !portikRef.current) return;
    const r = portikRef.current.getBoundingClientRect(), pad = 12;
    oldArea.current = { rect: { x: Math.round(r.x - pad), y: 0, width: Math.round(r.width + pad * 2), height: Math.round(r.bottom + pad) }, at: Date.now() };
  }, [portikMode, askTab]);
  useLayoutEffect(() => {
    wasOpen.current = isHovered;
    if (!isHovered) { oldArea.current = null; clearTimeout(leftBehindTimer.current); }
  }, [isHovered]);
  const leftBehindTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The notch shrank and the pointer is still where the taller panel was: stay open until it leaves that area too. */
  const waitForPointer = () => {
    clearTimeout(leftBehindTimer.current);
    leftBehindTimer.current = setTimeout(async () => {
      const area = oldArea.current?.rect;
      if (!area) return;
      const near = await invoke<boolean>('pointer_over_notch', { area }).catch(() => false);
      if (!oldArea.current || portikModeRef.current === 'ask') return; // it came back, or the panel closes itself
      if (near) waitForPointer();
      else collapseNotchRef.current();
    }, 150);
  };
  const tourLiveRef = useRef({ volume: 0.5, brightness: 50, wifi: false, bluetooth: true, notchMode: 'smart', dockMode: 'smart' });
  tourLiveRef.current = { volume, brightness: currentBrightness, wifi: wifiEnabled, bluetooth: bluetoothEnabled, notchMode, dockMode };
  const tourSnapshotRef = useRef<{ mode: 'music' | 'calendar' | 'command-center' | 'status'; volume: number; brightness: number; wifi: boolean; bluetooth: boolean; notchMode: string; dockMode: string } | null>(null);
  const [tourDone, setTourDone] = useState<Set<string>>(() => new Set());
  const tourCountsRef = useRef<Record<string, number>>({});
  const tourStepRef = useRef(0);
  tourStepRef.current = tourStep;
  const tourActiveRef = useRef(false);
  tourActiveRef.current = tourActive;

  const tourSignal = useCallback((kind: string) => {
    if (!tourActiveRef.current) return;
    const def = TOUR_STEPS[tourStepRef.current];
    if (!def || def.signal !== kind) return;
    tourCountsRef.current[kind] = (tourCountsRef.current[kind] ?? 0) + 1;
    if (tourCountsRef.current[kind] >= (def.need ?? 1)) {
      setTourDone((prev) => (prev.has(def.key) ? prev : new Set(prev).add(def.key)));
    }
  }, []);
  const tourSignalRef = useRef(tourSignal);
  tourSignalRef.current = tourSignal;

  const startTour = useCallback(() => {
    const current = portikModeRef.current;
    const live = tourLiveRef.current;
    tourSnapshotRef.current = {
      mode: current === 'music' || current === 'calendar' || current === 'command-center' ? current : 'status',
      ...live,
    };
    tourCountsRef.current = {};
    setTourDone(new Set());
    setTourStep(0);
    setIsHovered(true);
    setPortikMode('status');
    setTourActive(true);
  }, []);

  const closeTour = useCallback(() => {
    const snap = tourSnapshotRef.current;
    tourSnapshotRef.current = null;
    if (snap) {
      const live = tourLiveRef.current;
      if (Math.abs(live.volume - snap.volume) > 0.001) {
        setVolume(snap.volume);
        invoke("set_volume", { volume: snap.volume }).catch(() => {});
      }
      if (Math.abs(live.brightness - snap.brightness) > 0.5) {
        setCurrentBrightness(snap.brightness);
        invoke("set_brightness", { brightness: snap.brightness }).catch(() => {});
      }
      if (live.wifi !== snap.wifi) invoke("set_wifi_state", { enabled: snap.wifi }).catch(() => {});
      if (live.bluetooth !== snap.bluetooth) {
        setBluetoothEnabled(snap.bluetooth);
        invoke("set_bluetooth_state", { enabled: snap.bluetooth }).catch(() => {});
      }
      if (live.notchMode !== snap.notchMode) {
        setNotchMode(snap.notchMode);
        invoke("set_notch_mode_for_window", { mode: snap.notchMode })
          .then(() => invoke("change_notch_mode", { mode: snap.notchMode }))
          .catch(() => {});
      }
      if (live.dockMode !== snap.dockMode) {
        setDockMode(snap.dockMode);
        localStorage.setItem("portik-dock-mode", snap.dockMode);
        invoke("set_dock_mode_for_window", { mode: snap.dockMode })
          .then(() => invoke("change_dock_mode", { mode: snap.dockMode }))
          .catch(() => {});
      }
    }
    setPortikMode(snap?.mode ?? 'status');
    setCcView('main');
    setTourActive(false);
    localStorage.setItem("portik-tour-seen", "1");
    invoke("save_setting", { key: "portik-tour-seen", value: "1" }).catch(console.error);
  }, []);

  useEffect(() => {
    if (windowLabel !== 'main' || settingsLegacyMode || !isReady || !isExpanded || tourAutoStartedRef.current) return;
    tourAutoStartedRef.current = true;
    if (localStorage.getItem("portik-tour-seen") === "1") return;
    const timer = setTimeout(startTour, 1500);
    return () => clearTimeout(timer);
  }, [windowLabel, settingsLegacyMode, isReady, isExpanded, startTour]);

  useEffect(() => {
    if (ccView !== 'main' && ccView !== 'menu') tourSignalRef.current('cc');
  }, [ccView]);

  useEffect(() => {
    if (tourActive && windowLabel === 'main' && TOUR_STEPS[tourStep].key === 'controlCenter') setPortikMode('command-center');
  }, [tourActive, tourStep, windowLabel]);

  useEffect(() => {
    if (!tourActive || windowLabel !== 'main') return;
    const win = getCurrentWebviewWindow();
    let original: number | null = null;
    let cancelled = false;
    (async () => {
      const [size, factor] = await Promise.all([win.innerSize(), win.scaleFactor()]);
      if (cancelled) return;
      original = size.height / factor;
      await invoke("set_window_height", { height: Math.max(original, 720) });
    })().catch(() => {});
    return () => {
      cancelled = true;
      if (original !== null) invoke("set_window_height", { height: original }).catch(() => {});
    };
  }, [tourActive, windowLabel]);

  useEffect(() => {
    if (windowLabel !== 'main') return;
    const unlisten = listen("shelf-drag-enter", () => tourSignalRef.current('shelf'));
    const unlistenDock = listen("tour-dock-action", () => tourSignalRef.current('dock'));
    return () => { unlisten.then(f => f()); unlistenDock.then(f => f()); };
  }, [windowLabel]);

  useEffect(() => {
    if (windowLabel !== 'main') return;
    const unlisten = listen("start-tour", startTour);
    return () => { unlisten.then(f => f()); };
  }, [windowLabel, startTour]);

  useEffect(() => {
    if (ccView !== 'main' && (!isHovered || portikMode !== 'command-center')) setCcView('main');
  }, [ccView, isHovered, portikMode]);
  const caldav = useCaldav();
  usePhoneDesk(windowLabel === "main", phone, {
    hour12: !timeFormat24h,
    weather: settingsWeatherEnabled && temperature !== null ? { temp: `${temperature}°`, condition: weatherCondition, city: cityName ?? "" } : null,
    events: caldav.events,
    focus,
  });

  // Window height is now kept constant to prevent rendering layout lag and sharp corners

  const wheelAccumRef = useRef(0);
  const wheelIdleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelGestureLockRef = useRef(false);
  const WHEEL_STEP_THRESHOLD = 60;
  const WHEEL_IDLE_RESET_MS = 180;

  // Music shifts position based on playing state:
  // Playing: command-center → music → status → calendar (active, near command-center)
  // Paused:  command-center → status → music → calendar (secondary, after status)
  const availableNotchModes = () => {
    const musicBeforeStatus = isPlaying && mediaInfo.has_media && settingsMusicModeEnabled;
    const modes: ('command-center' | 'status' | 'system' | 'music' | 'lyrics' | 'calendar' | 'shelf' | 'notifications' | 'apps' | 'clipboard')[] = panelOrder
      ? [...panelOrder]
      : musicBeforeStatus
        ? ['command-center', 'music', 'status', 'system', 'calendar', 'shelf', 'notifications', 'apps', 'clipboard']
        : ['command-center', 'status', 'system', 'music', 'calendar', 'shelf', 'notifications', 'apps', 'clipboard'];
    const noStatusWidgets = !panelStatus;
    return modes.filter(m => {
      if (m === 'status' && noStatusWidgets && portikMode !== 'status') return false;
      if (m === 'music' && (!settingsMusicModeEnabled || !mediaInfo.has_media)) return false;
      if (m === 'calendar' && !productivityEnabled) return false;
      if (m === 'shelf' && (!isNotchWindow || settingsLegacyMode || !panelShelf)) return false;
      if (m === 'command-center' && !panelControlCenter) return false;
      return true;
    });
  };

  // Wheel over the top bar (the clock row) changes the master volume, like the dock; a middle click there mutes.
  const topBarWheelAcc = useRef(0);
  const topBarVolume = (e: React.WheelEvent) => {
    topBarWheelAcc.current += e.deltaY;
    if (Math.abs(topBarWheelAcc.current) < 100) return;
    const steps = Math.trunc(topBarWheelAcc.current / 100);
    topBarWheelAcc.current -= steps * 100;
    handleVolumeChange(Math.min(1, Math.max(0, Math.round((displayVolume - steps * 0.02) * 100) / 100)));
  };

  const handleWheel = (e: React.WheelEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.main-row') && !target.closest('input, button, select, textarea')) {
      topBarVolume(e);
      return;
    }
    const scroller = target.closest('.cal-scroll, .cv-list, .xp-scroll, .ao-list, .ap-body, .ap-result, .ap textarea') as HTMLElement | null;
    if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) return;

    if (!isHovered) return;

    // Use absolute values to detect horizontal swipe gestures on trackpad
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (wheelIdleTimeoutRef.current) clearTimeout(wheelIdleTimeoutRef.current);
    wheelIdleTimeoutRef.current = setTimeout(() => { wheelAccumRef.current = 0; wheelGestureLockRef.current = false; }, WHEEL_IDLE_RESET_MS);
    if (wheelGestureLockRef.current) return;
    if (Math.abs(delta) < 2) return; // Ignore near-zero noise
    wheelAccumRef.current += delta;

    if (Math.abs(wheelAccumRef.current) < WHEEL_STEP_THRESHOLD) return;
    const direction = (wheelAccumRef.current > 0 ? 1 : -1) * (reversePanelScroll ? -1 : 1);
    wheelAccumRef.current = 0;
    const native = e.nativeEvent as WheelEvent & { wheelDeltaX?: number; wheelDeltaY?: number };
    const notch = Math.abs(native.wheelDeltaY || native.wheelDeltaX || 0);
    if (notch < 120 || notch % 120 !== 0) wheelGestureLockRef.current = true;

    const availableModes = availableNotchModes();

    if (portikMode === 'agent') { if (availableModes[0]) setPortikMode(availableModes[0]); return; }
    // Ask and Translate are the last two stops, after the panels.
    const stops: string[] = [...availableModes, 'ask', 'translate'];
    const currentIndex = stops.indexOf(portikMode === 'ask' ? askTab : portikMode);
    if (currentIndex === -1) return;

    const nextMode = stops[(currentIndex + direction + stops.length) % stops.length];
    if (nextMode === 'ask' || nextMode === 'translate') { setAskTab(nextMode); setPortikMode('ask'); return; }
    manualMusicRef.current = nextMode === 'music';
    setPortikMode(nextMode as typeof portikMode);
    tourSignal('panel');
  };



  // Timer state
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerTotalSeconds, setTimerTotalSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [isCompactTimerVisible, setIsCompactTimerVisible] = useState(false);
  const [isTimerFinished, setIsTimerFinished] = useState(false);
  const timerIntervalRef = useRef<any>(null);

  const formatTimerTime = (totalSeconds: number) => {
    const mins = Math.floor(Math.abs(totalSeconds) / 60);
    const secs = Math.abs(totalSeconds) % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // A running Pomodoro swaps between focus and break until it is reset.
  const [pomodoro, setPomodoro] = useState<{ work: number; rest: number; onBreak: boolean } | null>(null);

  const [countdown, setCountdown] = useState(0); // goes up with every new countdown, also one started over a running one
  const runCountdown = (seconds: number) => {
    setCountdown((n) => n + 1);
    // Unlock audio on this click so the chime can play later.
    getTimerChimeCtx();
    setTimerTotalSeconds(seconds);
    setTimerSeconds(seconds);
    setIsTimerRunning(true);
    setIsTimerFinished(false);
  };

  const startTimerSeconds = (seconds: number) => {
    setPomodoro(null);
    runCountdown(seconds);
  };

  const startFocus = (work: number, rest: number) => {
    setPomodoro({ work, rest, onBreak: false });
    runCountdown(work);
  };

  const toggleTimer = () => {
    if (!isTimerRunning) {
      getTimerChimeCtx();
      if (timerTotalSeconds === 0 && timerSeconds > 0) {
        setTimerTotalSeconds(timerSeconds);
      }
    }
    setIsTimerRunning(!isTimerRunning);
  };
  const resetTimer = () => {
    setPomodoro(null);
    setIsTimerRunning(false);
    setTimerSeconds(0);
    setTimerTotalSeconds(0);
    setIsTimerFinished(false);
  };

  const timerProgressRatio = timerTotalSeconds > 0
    ? Math.min(1, Math.max(0, (timerTotalSeconds - timerSeconds) / timerTotalSeconds))
    : (isTimerFinished ? 1 : 0);
  const timerProgressPercent = Math.round(timerProgressRatio * 1000) / 10;
  const showTimerProgressBar = settingsTimerProgressEnabled && (settingsTimerEnabled || settingsPomodoroEnabled) && (
    (timerTotalSeconds > 0 && (isTimerRunning || timerSeconds > 0)) || isTimerFinished
  );

  const stopwatch = useStopwatch();

  useEffect(() => {
    if (pomodoro ? !settingsPomodoroEnabled : !settingsTimerEnabled) resetTimer();
  }, [settingsTimerEnabled, settingsPomodoroEnabled]);

  useEffect(() => {
    if (!settingsStopwatchEnabled) stopwatch.reset();
  }, [settingsStopwatchEnabled]);

  useEffect(() => {
    if (isTimerRunning && timerSeconds > 0) {
      // Counts to a moment, not in ticks, which stop while the computer sleeps.
      const endAt = Date.now() + timerSeconds * 1000;
      timerIntervalRef.current = setInterval(() => {
        setTimerSeconds(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
      }, 1000);
    } else if (isTimerRunning && timerSeconds === 0) {
      setIsTimerRunning(false);
      setIsTimerFinished(true);
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [isTimerRunning, timerSeconds === 0, countdown]);

  // On finish: chime, and peek the notch.
  const prevTimerFinishedRef = useRef(false);
  useEffect(() => {
    if (isTimerFinished && !prevTimerFinishedRef.current) {
      if (settingsTimerSoundEnabled) playTimerChime();
      if (notchMode === 'peek') triggerEventPeek(6000);
    }
    prevTimerFinishedRef.current = isTimerFinished;
  }, [isTimerFinished, settingsTimerSoundEnabled, notchMode, triggerEventPeek]);

  useEffect(() => {
    if (!isTimerFinished) return;
    const dismiss = setTimeout(() => {
      if (!pomodoro) return resetTimer();
      const onBreak = !pomodoro.onBreak;
      setPomodoro({ ...pomodoro, onBreak });
      runCountdown(onBreak ? pomodoro.rest : pomodoro.work);
    }, 6000);
    return () => clearTimeout(dismiss);
  }, [isTimerFinished]);

  const lastTrackRef = useRef<string | null>(null);
  const lastPlayingRef = useRef<boolean>(false);
  const manualMusicRef = useRef<boolean>(false);

  // Auto-switch to music mode only when a *new* track starts while playing,
  // or when playback transitions from paused to playing.
  useEffect(() => {
    const isNewTrackWhilePlaying = mediaInfo.title !== lastTrackRef.current && isPlaying;
    const justStartedPlaying = isPlaying && !lastPlayingRef.current;

    // Peek notch on media events (play start or track change)
    if (notchMode === 'peek' && (isNewTrackWhilePlaying || justStartedPlaying)) {
      triggerEventPeek(3000);
    }

    if (settingsMusicModeEnabled && settingsMusicCompactNotch && mediaInfo.has_media && isPlaying
        && portikMode === 'status' && !isHovered && (isNewTrackWhilePlaying || justStartedPlaying)) {
      manualMusicRef.current = false;
      setPortikMode('music');
    }

    if (isNewTrackWhilePlaying && lastTrackRef.current !== null && mediaInfo.title && !isHovered
        && localStorage.getItem("portik-notch-track-popup") === "true") {
      showNotchToast(false, [mediaInfo.title, mediaInfo.artist].filter(Boolean).join(" • "));
    }

    lastTrackRef.current = mediaInfo.title;
    lastPlayingRef.current = isPlaying;
  }, [mediaInfo.has_media, isPlaying, mediaInfo.title, settingsMusicModeEnabled, settingsMusicCompactNotch, isHovered, portikMode, notchMode, triggerEventPeek]);

  // Auto-switch back from music if music stops for 5 seconds
  // Skip if user manually scrolled to music mode
  useEffect(() => {
    let timer: any;
    if (!isPlaying && portikMode === 'music' && !manualMusicRef.current) {
      timer = setTimeout(() => {
        setPortikMode('status');
      }, 5000);
    }
    return () => clearTimeout(timer);
  }, [isPlaying, portikMode]);

  useEffect(() => {
    if (!productivityEnabled && portikMode === 'calendar') {
      setPortikMode('status');
    }
  }, [productivityEnabled, portikMode]);

  useEffect(() => {
    if (!settingsMusicModeEnabled && portikMode === 'music') {
      setPortikMode('status');
    }
  }, [settingsMusicModeEnabled, portikMode]);

  useEffect(() => {
    if (!settingsMusicCompactNotch && portikMode === 'music' && !isHovered) {
      setPortikMode('status');
    }
  }, [settingsMusicCompactNotch, portikMode, isHovered]);

  useEffect(() => {
    if (settingsMusicModeEnabled && settingsMusicCompactNotch && mediaInfo.has_media && isPlaying && portikMode === 'status' && !isHovered) {
      setPortikMode('music');
    }
  }, [settingsMusicModeEnabled, settingsMusicCompactNotch, mediaInfo.has_media, isPlaying, portikMode, isHovered]);

  // Date beside the time. Re-read every 30s so it rolls over at midnight.
  useEffect(() => {
    if (!settingsDateEnabled) { setDateText(""); return; }
    const update = () => setDateText(formatNotchDate(new Date(), dateFormat));
    update();
    const interval = setVisibleInterval(update, 30000);
    return () => clearInterval(interval);
  }, [settingsDateEnabled, dateFormat]);

  // Update time
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      if (settingsDualClockEnabled) {
        setTime(
          now.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            hour12: !timeFormat24h,
          })
        );
        setDualTime(formatZoneTime(now, dualClockZone, !timeFormat24h));
        setDualDayShift(zoneDayShift(now, dualClockZone));
      }
    };

    updateTime();
    const interval = setVisibleInterval(updateTime, 1000);

    // Toggle compact timer view every 5 seconds if running
    let timerToggleInterval: any;
    if ((isTimerRunning || stopwatch.running) && portikMode !== 'calendar') {
      timerToggleInterval = setVisibleInterval(() => {
        setIsCompactTimerVisible(prev => !prev);
      }, 5000);
    } else {
      setIsCompactTimerVisible(false);
    }

    return () => {
      clearInterval(interval);
      if (timerToggleInterval) clearInterval(timerToggleInterval);
    };
  }, [isTimerRunning, stopwatch.running, portikMode, timeFormat24h, settingsDualClockEnabled, dualClockZone]);

  // Battery API
  useEffect(() => {
    let battery: any = null;

    const initBattery = async () => {
      try {
        if (import.meta.env.DEV) {
          const saved = (await invoke("load_settings").catch(() => ({}))) as Record<string, unknown>;
          const fake = String(saved["portik-debug-battery"] ?? "");
          if (fake) {
            const [level, charging] = fake.split(",");
            (window as any).__portikFakeBattery = true;
            setBatteryLevel(Number(level) || 0);
            setIsCharging(charging === "true");
            setHasBattery(true);
            return;
          }
        }
        battery = await (navigator as any).getBattery();

        const updateBattery = () => {
          setBatteryLevel(Math.round(battery.level * 100));
          setIsCharging(battery.charging);
          const seconds = battery.charging ? battery.chargingTime : battery.dischargingTime;
          setBatterySecondsLeft(Number.isFinite(seconds) ? seconds : null);
        };

        updateBattery();

        battery.addEventListener("levelchange", updateBattery);
        battery.addEventListener("chargingchange", updateBattery);
        battery.addEventListener("chargingtimechange", updateBattery);
        battery.addEventListener("dischargingtimechange", updateBattery);

        return () => {
          battery.removeEventListener("levelchange", updateBattery);
          battery.removeEventListener("chargingchange", updateBattery);
          battery.removeEventListener("chargingtimechange", updateBattery);
          battery.removeEventListener("dischargingtimechange", updateBattery);
        };
      } catch (e) {
        // Battery API not supported
      }
    };

    initBattery();
  }, []);

  // Listen for Volume Changes
  useEffect(() => {
    const unlisten = listen<{ volume: number; is_muted: boolean }>("volume-change", (event) => {
      setVolume(event.payload.volume);
      setIsMuted(event.payload.is_muted);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  // Wi-Fi has three states (off, on, connected) and the radio state can't tell them apart.
  // Returns false so startup can retry.
  const refreshWifiStatus = useCallback(async (): Promise<boolean> => {
    invoke<{ present: boolean; connected: boolean; name: string }>("get_lan_status").then(setLanStatus).catch(() => {});
    try {
      setWifiStatus(await invoke<WifiStatus>("get_wifi_status"));
      return true;
    } catch {
      return false;
    }
  }, []);

  // Seed the Wi-Fi pill. The first call can fail while the WLAN service is starting, so retry.
  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const initializeWifiStatus = async (attempt: number) => {
      const loaded = await refreshWifiStatus();
      if (!loaded && !cancelled && attempt < 3) {
        retryTimer = setTimeout(() => void initializeWifiStatus(attempt + 1), (attempt + 1) * 1000);
      }
    };
    void initializeWifiStatus(0);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [refreshWifiStatus]);

  // Keep Wi-Fi fresh while the command center is open (keyboard toggle, Windows quick settings).
  useEffect(() => {
    if (portikMode !== 'command-center') return;
    void refreshWifiStatus();
    const interval = setVisibleInterval(() => void refreshWifiStatus(), 5000);
    return () => clearInterval(interval);
  }, [portikMode, refreshWifiStatus]);

  // Load bluetooth/volume/brightness state on mount
  useEffect(() => {
    invoke<boolean>("get_bluetooth_state").then(setBluetoothEnabled).catch(() => { });
    invoke<boolean>("get_battery_saver_state").then(setBatterySaverEnabled).catch(() => { });
    invoke<boolean>("has_battery").then((present) => {
      if ((window as any).__portikFakeBattery) return;
      setHasBattery(present);
      localStorage.setItem("portik-has-battery", String(present));
    }).catch(() => { });
    invoke<{ volume: number; is_muted: boolean }>("get_volume_state")
      .then((state) => { setVolume(state.volume); setIsMuted(state.is_muted); })
      .catch(() => { });
    invoke<number>("get_brightness").then(setCurrentBrightness).catch(() => { });

    const interval = setVisibleInterval(() => {
      invoke<boolean>("get_battery_saver_state").then(setBatterySaverEnabled).catch(() => { });
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  // Live numbers only while the notch is open, the only time they show; otherwise a slow sample is enough for
  // the high-load alerts.
  const metricsFast = isHovered;
  useEffect(() => {
    interface SystemMetrics {
      cpu: number;
      ram: number;
      disk_free_gb: number;
      net_up: number;
      net_down: number;
      gpu: number | null;
      ram_total_gb: number;
    }

    const fetchMetrics = () => {
      invoke<SystemMetrics>("get_system_metrics").then((m) => {
        setCpuUsage(m.cpu);
        setRamUsage(m.ram);
        setRamTotal(m.ram_total_gb);
        setCpuHist(h => [...h.slice(-29), m.cpu]);
        setRamHist(h => [...h.slice(-29), m.ram]);
        setGpuUsage(m.gpu);
        if (windowLabelRef.current === 'main') {
          const a = alertRef.current;
          a.cpuSince = m.cpu >= 90 ? a.cpuSince || Date.now() : 0;
          if (a.cpuSince && Date.now() - a.cpuSince >= 30_000) alert('cpu', 'İşlemci yükü yüksek', `%${m.cpu} · 30 saniyedir %90'ın üzerinde`);
          if (m.ram >= 92) alert('ram', 'Bellek dolmak üzere', `RAM kullanımı %${Math.round(m.ram)}`);
          // GPU temp only while the GPU is busy, so a sleeping laptop dGPU isn't woken just to read it.
          if ((m.gpu ?? 0) >= 30 && Date.now() - (a.last.gpuCheck ?? 0) > 30_000) {
            a.last.gpuCheck = Date.now();
            invoke<{ temp_c: number } | null>("get_nvidia_stats").then((nv) => {
              if (nv && nv.temp_c >= 85) alert('gputemp', 'GPU çok ısındı', `${nv.temp_c}°C`);
            }).catch(() => { });
          }
        }
        if (m.gpu !== null) setGpuHist(h => [...h.slice(-29), m.gpu!]);
        setDiskSpace(m.disk_free_gb);
        setNetUpSpeed(m.net_up);
        setNetDownSpeed(m.net_down);
      }).catch((e) => console.warn("metrics:", e));
    };
    fetchMetrics();
    const interval = setVisibleInterval(fetchMetrics, metricsFast ? 3000 : 30_000);
    return () => clearInterval(interval);
  }, [metricsFast]);

  // Internet drop / back: two failed multi-host checks in a row (a minute) count as offline.
  useEffect(() => {
    if (windowLabel !== 'main') return;
    let fails = 0;
    let offline = false;
    const check = () => invoke<number | null>("check_internet").then((ms) => {
      if (ms === null) {
        fails += 1;
        if (fails === 2 && !offline) { offline = true; emit("notification-toast", { app: "Ağ", title: "İnternet bağlantısı koptu", body: "Bağlantı geri gelince haber vereceğim" }); }
      } else {
        fails = 0;
        if (offline) { offline = false; emit("notification-toast", { app: "Ağ", title: "İnternet geri geldi", body: `Gecikme ${ms} ms` }); }
      }
    }).catch(() => { });
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [windowLabel]);

  // Once a week, shortly after start, how last week went (one window only).
  useEffect(() => {
    if (windowLabel !== "main") return;
    const t = setTimeout(() => weeklyNotice().catch(() => { }), 25_000);
    return () => clearTimeout(t);
  }, [windowLabel]);

  const bluetoothWidget = [...statusWidgets.left, ...statusWidgets.right].includes("bluetooth");
  const bluetoothBatteries = useBluetoothBatteries(isNotchWindow && bluetoothWidget, isHovered);

  // Night light can also be changed in Windows, so it is read each time the Control Center opens.
  const controlCenterOpen = isHovered && portikMode === 'command-center';
  useEffect(() => {
    if (controlCenterOpen && !isLinux) invoke<boolean>("get_night_light").then(setNightLight).catch(() => { });
  }, [controlCenterOpen]);

  const pingActive = isHovered && (statusWidgets.left.includes("ping") || statusWidgets.right.includes("ping"));
  useEffect(() => {
    if (!pingActive) return;
    const measure = () => invoke<number | null>("get_ping_ms").then(setPingMs).catch(() => setPingMs(null));
    measure();
    const interval = setVisibleInterval(measure, 5000);
    return () => clearInterval(interval);
  }, [pingActive]);

  const [keyboardLanguage, setKeyboardLanguage] = useState<string | null>(null);
  const keyboardActive = !isLinux && isNotchWindow && (statusWidgets.left.includes("keyboard") || statusWidgets.right.includes("keyboard"));
  useEffect(() => {
    if (!keyboardActive) return;
    const read = () => invoke<string | null>("get_keyboard_language").then((language) => { if (language) setKeyboardLanguage(language); }).catch(() => { });
    read();
    const interval = setVisibleInterval(read, 700);
    return () => clearInterval(interval);
  }, [keyboardActive]);

  // Listen for brightness changes
  useEffect(() => {
    const unlisten = listen<{ brightness: number }>("brightness-change", (event) => {
      setCurrentBrightness(event.payload.brightness);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  const [mediaSessions, setMediaSessions] = useState<MediaSession[]>([]);
  useEffect(() => {
    const unlisten = listen<typeof mediaSessions>("media-sessions", (event) => setMediaSessions(event.payload ?? []));
    return () => { unlisten.then(fn => fn()); };
  }, []);

  useEffect(() => {
    let clear: ReturnType<typeof setTimeout> | undefined;
    const unlisten = listen<AgentActivity | null>("agent-activity", (event) => {
      clearTimeout(clear);
      const next = event.payload;
      const key = next ? `${next.state}:${next.ask?.id ?? ""}` : "";
      if (windowLabelRef.current === 'main' && next && key !== lastAgentKey.current && (next.state === 'needs_input' || next.state === 'done' || next.state === 'error')) {
        playAgentSound(next.state);
      }
      lastAgentKey.current = key;
      setAgentActivity((prev) => {
        if (next && prev?.ask && !next.ask && next.cancelled !== prev.ask.id && (next.state === 'working' || next.state === 'tool')) return prev;
        if (!next) return null;
        const running = (a?: AgentActivity | null) => a?.state === 'working' || a?.state === 'tool';
        return { ...next, since: running(next) ? (running(prev) && prev?.since ? prev.since : Date.now()) : undefined };
      });
      if (next && next.state === "done") clear = setTimeout(() => setAgentActivity(null), 8000);
    });
    return () => {
      clearTimeout(clear);
      unlisten.then((fn) => fn());
    };
  }, []);

  // Native Windows Media Controls - Listen for updates from background worker
  useEffect(() => {
    const applyMedia = (info: MediaInfo | null | undefined) => {
      if (!info) return;

      setMediaInfo(prev => {
        // Find if artwork changed by checking the first element
        const prevArt = prev.artwork?.[0];
        const nextArt = info.artwork?.[0];
        const artChanged = prevArt !== nextArt;

        if (prev.title === info.title &&
          prev.artist === info.artist &&
          prev.is_playing === info.is_playing &&
          prev.has_media === info.has_media &&
          !artChanged &&
          prev.position_ms === info.position_ms &&
          prev.duration_ms === info.duration_ms) {
          return prev;
        }

        // Update playing state separately for the hook triggers
        setIsPlaying(info.is_playing);

        if (info.artwork && info.artwork.length > 0) {
          const newArt = info.artwork[0];
          setAlbumArtUrl(prev => {
            if (prev !== newArt) {
              setAlbumArtKey(k => k + 1);
              return newArt;
            }
            return prev;
          });
        } else if (prev.title !== info.title || prev.artist !== info.artist) {
          setAlbumArtUrl(null);
        }

        return info.artwork && info.artwork.length > 0 ? info : { ...info, artwork: prev.artwork };
      });
    };
    const unlisten = listen<MediaInfo>("media-update", (event) => applyMedia(event.payload));
    invoke<MediaInfo | null>("get_media_info").then(applyMedia).catch(() => { });

    return () => {
      unlisten.then(fn => fn());
    };
  }, []);

  // Media controls via Tauri commands
  /* Unused saveAndBroadcast removed to fix TS build error */
  const togglePlayPause = useCallback(async () => {
    try {
      await invoke("media_play_pause");
      setIsPlaying(!isPlaying);
    } catch (e) {
      console.error("Failed to toggle play/pause:", e);
    }
  }, [isPlaying]);


  const skipNext = useCallback(async () => {
    try {
      await invoke("media_next");
    } catch (e) {
      console.error("Failed to skip next:", e);
    }
  }, []);

  const skipPrevious = useCallback(async () => {
    try {
      await invoke("media_previous");
    } catch (e) {
      console.error("Failed to skip previous:", e);
    }
  }, []);

  // Slide-push animation for prev/next buttons
  const prevFront = useAnimation();
  const prevBack = useAnimation();
  const nextFront = useAnimation();
  const nextBack = useAnimation();

  const animatePrev = useCallback(async () => {
    prevFront.set({ x: 0 });
    prevBack.set({ x: 30 });
    prevFront.start({ x: -30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    await prevBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    skipPrevious();
  }, [skipPrevious, prevFront, prevBack]);

  const animateNext = useCallback(async () => {
    nextFront.set({ x: 0 });
    nextBack.set({ x: -30 });
    nextFront.start({ x: 30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    await nextBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    skipNext();
  }, [skipNext, nextFront, nextBack]);

  const sendVolume = useTrailingThrottle((newVol: number) => {
    invoke("set_volume", { volume: newVol }).catch(() => {});
  }, 50);

  const handleVolumeChange = useCallback((newVol: number) => {
    setVolume(newVol);
    // set_volume unmutes for any non-zero level.
    setIsMuted(newVol === 0);
    sendVolume(newVol);
    tourSignalRef.current('slider');
  }, [sendVolume]);


  // Open WiFi settings
  const openWifiSettings = useCallback(async () => {
    try {
      await invoke("open_wifi_settings");
    } catch (e) {
      console.error("Failed to open WiFi settings:", e);
    }
  }, []);

  // WiFi toggle
  const toggleWifi = useCallback(async () => {
    const previous = wifiStatus;
    const newState = !(previous?.enabled ?? false);
    setWifiStatus({ enabled: newState, connected: newState ? (previous?.connected ?? false) : false });
    try {
      await invoke("set_wifi_state", { enabled: newState });
      // The radio and association take a moment to settle.
      setTimeout(() => void refreshWifiStatus(), 800);
    } catch (e) {
      setWifiStatus(previous);
      console.error("Failed to toggle WiFi:", e);
    }
  }, [wifiStatus, refreshWifiStatus]);

  // Bluetooth toggle
  const toggleBluetooth = useCallback(async () => {
    const newState = !bluetoothEnabled;
    setBluetoothEnabled(newState);
    try {
      await invoke("set_bluetooth_state", { enabled: newState });
    } catch (e) {
      setBluetoothEnabled(!newState);
      console.error("Failed to toggle Bluetooth:", e);
    }
  }, [bluetoothEnabled]);

  // Battery Saver - opens settings (no public API to toggle without admin)
  const openBatterySaverSettings = useCallback(async () => {
    try {
      await invoke("open_battery_saver_settings");
    } catch (e) {
      console.error("Failed to open Battery Saver settings:", e);
    }
  }, []);


  // Brightness change with throttling
  const sendBrightness = useTrailingThrottle((newVal: number) => {
    invoke("set_brightness", { brightness: newVal }).catch(() => {});
  }, 50);

  const handleBrightnessChange = useCallback((newVal: number) => {
    setCurrentBrightness(newVal);
    sendBrightness(newVal);
    tourSignalRef.current('slider');
  }, [sendBrightness]);

  const openSettingsWindow = useCallback(async () => {
    try {
      await invoke("open_settings_window");
    } catch (e) {
      console.error("Failed to open settings window:", e);
    }
  }, []);

  const handleWifiRightClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (settingsLegacyMode) openWifiSettings();
    else setCcView('wifi');
  }, [openWifiSettings, settingsLegacyMode]);

  const toggleDockModeSetting = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMode = dockMode === "fixed" ? "smart" : dockMode === "smart" ? "peek" : "fixed";
    setDockMode(nextMode);
    tourSignalRef.current('mode');
    localStorage.setItem("portik-dock-mode", nextMode);
    try {
      await invoke("set_dock_mode_for_window", { mode: nextMode });
      await invoke("change_dock_mode", { mode: nextMode });
    } catch (err) {
      console.error("Failed to change dock mode:", err);
    }
  }, [dockMode]);

  const applyNotchMode = useCallback(async (nextMode: string) => {
    setNotchMode(nextMode);
    tourSignalRef.current('mode');
    try {
      await invoke("set_notch_mode_for_window", { mode: nextMode });
      await invoke("change_notch_mode", { mode: nextMode });
    } catch (err) {
      console.error("Failed to change notch mode:", err);
    }
  }, []);

  const toggleNotchModeSetting = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    applyNotchMode(notchMode === "fixed" ? "smart" : notchMode === "smart" ? "peek" : "fixed");
  }, [notchMode, applyNotchMode]);

  const handleBluetoothRightClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (settingsLegacyMode) invoke("open_bluetooth_settings");
    else setCcView('bluetooth');
  }, [settingsLegacyMode]);



  const toggleCalendarMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTimerFinished) {
      resetTimer();
      return;
    }
    if (!productivityEnabled) return;

    setPortikMode(prev => {
      if (prev === 'calendar') {
        // Return to music mode if media is present and playing and music mode is enabled, otherwise status
        return (settingsMusicModeEnabled && mediaInfo.has_media && isPlaying) ? 'music' : 'status';
      }
      return 'calendar';
    });
  };

  const cycleNotchMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTimerFinished) {
      resetTimer();
      return;
    }
    if (portikMode === 'agent') { const first = availableNotchModes()[0]; if (first) setPortikMode(first); return; }
    const modes: string[] = [...availableNotchModes(), 'ask', 'translate'];
    const index = modes.indexOf(portikMode === 'ask' ? askTab : portikMode);
    if (index === -1 || modes.length < 2) return;
    const next = modes[(index + 1) % modes.length];
    if (next === 'ask' || next === 'translate') { setAskTab(next); setPortikMode('ask'); return; }
    manualMusicRef.current = next === 'music';
    setPortikMode(next as typeof portikMode);
  };

  const conditionLabel = (condition: string) => {
    const key = `weather.condition.${condition.toLowerCase().replace(/ /g, "")}`;
    const label = t(key);
    return label === key ? condition : label;
  };

  const handleVolumeWheel = (e: React.WheelEvent) => {
    if (!settingsScrollVolume) return;
    e.stopPropagation();
    const change = e.deltaY < 0 ? 0.02 : -0.02;
    handleVolumeChange(Math.min(1, Math.max(0, Math.round((displayVolume + change) * 100) / 100)));
  };

  const handleBrightnessWheel = (e: React.WheelEvent) => {
    if (!settingsScrollVolume) return;
    e.stopPropagation();
    handleBrightnessChange(Math.min(100, Math.max(0, Math.round(currentBrightness + (e.deltaY < 0 ? 2 : -2)))));
  };

  const tip = (text: string | undefined) =>
    settingsLegacyMode
      ? { "data-tooltip": text }
      : { onMouseEnter: () => setWidgetTip(text ?? null), onMouseLeave: () => setWidgetTip(null) };

  // Render a status widget by ID
  const renderStatusWidget = (id: string) => {
    switch (id) {
      case "weather":
        if (!settingsWeatherEnabled || temperature === null) return null;
        return (
          <div className="passive-feature" key="weather" {...tip(cityName ? `${conditionLabel(weatherCondition)} — ${cityName}` : conditionLabel(weatherCondition))}>
            <WeatherIcon size={12} strokeWidth={2.2} />
            <span className="label">{temperature}°{tempUnit === "fahrenheit" ? "F" : "C"}</span>
          </div>
        );
      case "air":
        if (!settingsWeatherEnabled || !air) return null;
        return (
          <div className="passive-feature" key="air" {...tip(airText ?? undefined)}>
            <Leaf size={12} strokeWidth={2.2} style={{ color: air.color }} />
            <span className="label">{air.aqi}</span>
          </div>
        );
      case "battery":
        if (!hasBattery) return null;
        return (
          <div className="passive-feature" key="battery" {...tip(batteryTooltip(isCharging, batteryLevel, batterySecondsLeft))}>
            <BatteryIcon charging={isCharging} level={batteryLevel} threshold={lowBatteryThreshold} />
            <span className="label">{percent(batteryLevel)}</span>
          </div>
        );
      case "bluetooth": {
        const [lowest] = bluetoothBatteries;
        if (!lowest) return null;
        return (
          <div className="passive-feature" key="bluetooth" {...tip(bluetoothBatteries.map((d) => `${d.name} ${percent(d.battery)}`).join(" · "))}>
            <BluetoothDeviceIcon kind={lowest.kind} size={12} />
            <span className="label" style={lowest.battery <= lowBatteryThreshold ? { color: "#FF453A" } : undefined}>{percent(lowest.battery)}</span>
          </div>
        );
      }
      case "cpu":
        return (
          <div className="passive-feature" key="cpu" {...tip(t("widgets.cpu.tip"))}>
            <Cpu size={12} strokeWidth={2} />
            <span className="label">{percent(cpuUsage)}</span>
          </div>
        );
      case "ram":
        return (
          <div className="passive-feature" key="ram" {...tip(t("widgets.ram.tip"))}>
            <MemoryStick size={12} strokeWidth={2} />
            <span className="label">{percent(Math.round(ramUsage))}</span>
          </div>
        );
      case "ping":
        return (
          <div className="passive-feature" key="ping" {...tip(t("widgets.ping.tip"))}>
            <Activity size={12} strokeWidth={2} />
            <span className="label">{pingMs === null ? "—" : `${pingMs}ms`}</span>
          </div>
        );
      case "keyboard":
        return keyboardLanguage && (
          <div className="passive-feature" key="keyboard" {...tip(t("widgets.keyboard.tip"))}>
            <Keyboard size={12} strokeWidth={2} />
            <span className="label">{keyboardLanguage}</span>
          </div>
        );
      case "disk":
        return (
          <div className="passive-feature" key="disk" {...tip(t("widgets.disk.tip"))}>
            <HardDrive size={12} strokeWidth={2} />
            <span className="label">{diskSpace}GB</span>
          </div>
        );
      case "net": {
        if (netWidgetMode === "status") {
          const online = wifiConnected || !!lanStatus?.connected;
          const Icon = showLan ? EthernetPort : online ? Wifi : WifiOff;
          const tipKey = showLan ? "widgets.net.ethernet" : online ? "widgets.net.wifi" : "widgets.net.offline";
          return (
            <div className="passive-feature" key="net" {...tip(t(tipKey))}>
              <Icon size={12} strokeWidth={2} />
            </div>
          );
        }
        return (
          <div className="passive-feature" key="net" {...tip(t("widgets.net.tip"))}>
            <ArrowUpDown size={12} strokeWidth={2} />
            <span className="label">↑{formatBytes(netUpSpeed)} ↓{formatBytes(netDownSpeed)}</span>
          </div>
        );
      }
      default:
        return null;
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
  };

  const collapseAfterShelfDrag = () => {
    setIsHovered(false);
    setIsNotchHovered(false);
    setPortikMode(mediaInfo.has_media && isPlaying && settingsMusicCompactNotch ? 'music' : 'status');
  };
  const shelfDrag = useRef({ active: false, until: 0 });
  const shelfCollapseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shelfHoldsOpen = () => shelfDrag.current.active || Date.now() < shelfDrag.current.until;
  const deferShelfCollapse = () => {
    clearTimeout(shelfCollapseTimer.current);
    const wait = Math.max(0, shelfDrag.current.until - Date.now());
    shelfCollapseTimer.current = setTimeout(async () => {
      if (shelfHoldsOpen()) return;
      const over = await invoke<boolean>('pointer_over_notch').catch(() => false);
      if (!over) collapseAfterShelfDrag();
    }, wait);
  };
  const shelf = useShelf(windowLabel, isNotchWindow && !settingsLegacyMode && panelShelf, settingsShelfPersist, {
    onDragEnter: () => {
      setIsHovered(true);
      setIsNotchHovered(true);
      setPortikMode('shelf');
    },
    onDragLeave: collapseAfterShelfDrag,
    onDrop: () => setPortikMode('shelf'),
  });

  useEffect(() => {
    if ((portikMode === 'command-center' && !panelControlCenter && ccView !== 'menu') || (portikMode === 'shelf' && !panelShelf)) {
      setPortikMode('status');
    }
  }, [portikMode, panelControlCenter, panelShelf, ccView]);

  useEffect(() => {
    if (portikMode === 'agent' && (!agentActivity || agentActivity.state === 'working' || agentActivity.state === 'tool' || agentActivity.state === 'done')) setPortikMode('status');
  }, [portikMode, agentActivity]);

  const expandNotch = () => {
    clearTimeout(shelfCollapseTimer.current);
    setIsHovered(true);
    if (portikMode !== 'shelf' && portikMode !== 'ask') {
      const remembered = settingsRememberMode ? rememberedModeRef.current : null;
      if (agentNeedsYou) setPortikMode('agent');
      else if (remembered && availableNotchModes().includes(remembered)) setPortikMode(remembered);
      else setPortikMode(mediaInfo.has_media && isPlaying ? 'music' : 'status');
    }
  };

  const openNotchMenu = (e: React.MouseEvent) => {
    if (e.defaultPrevented || tourActive || (e.target as HTMLElement).closest('input, textarea')) return;
    e.preventDefault();
    if (ccView !== 'menu') menuFromRef.current = portikMode;
    clearTimeout(shelfCollapseTimer.current);
    clearTimeout(keyboardCloseTimer.current);
    setIsHovered(true);
    setPortikMode('command-center');
    setCcView('menu');
  };

  const closeNotchMenu = () => {
    setCcView('main');
    setPortikMode(menuFromRef.current);
  };

  const collapseNotch = () => {
    clearTimeout(keyboardCloseTimer.current);
    setIsHovered(false);
    if ((portikMode === 'command-center' && ccView !== 'menu') || portikMode === 'calendar') rememberedModeRef.current = portikMode;
    setPortikMode(mediaInfo.has_media && isPlaying && settingsMusicCompactNotch ? 'music' : 'status');
  };
  const collapseNotchRef = useRef(collapseNotch);
  collapseNotchRef.current = collapseNotch;

  // Someone holding a phone up to the QR code isn't holding the pointer over the notch.
  const phoneWaits = useRef(false);
  const waits = showConnections && ccView === 'phone' && phone !== null && (phone.phone ? !phone.phone.allowed : !!phone.qr);
  useEffect(() => {
    phoneWaits.current = waits;
    if (!waits) return;
    return () => {
      phoneWaits.current = false;
      invoke<boolean>('pointer_over_notch').then((over) => { if (!over) collapseNotchRef.current(); }).catch(() => { });
    };
  }, [waits]);

  const keyboardCloseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cyclePanelRef = useRef(() => {});
  cyclePanelRef.current = () => {
    if (windowLabel !== 'main' || !notchEnabled || tourActive) return;
    setHotkeyHidden(false);
    if (!isHovered) {
      expandNotch();
    } else {
      const modes = availableNotchModes();
      const next = modes[(modes.indexOf(portikMode as typeof modes[number]) + 1) % modes.length];
      if (next) {
        manualMusicRef.current = next === 'music';
        setPortikMode(next);
      }
    }
    clearTimeout(keyboardCloseTimer.current);
    keyboardCloseTimer.current = setTimeout(async () => {
      const over = await invoke<boolean>('pointer_over_notch').catch(() => false);
      if (!over) collapseNotchRef.current();
    }, 5000);
  };

  // Music mode shows any time we have media info (playing or paused) and music mode setting is enabled
  const isMusicMode = mediaInfo.has_media && portikMode === 'music' && settingsMusicModeEnabled;
  // Lyrics beside the player: on or off, and it stays that way.
  const [lyricsOpen, setLyricsOpenState] = useState(() => localStorage.getItem("portik-lyrics-open") !== "false");
  const setLyricsOpen = (open: boolean) => { setLyricsOpenState(open); localStorage.setItem("portik-lyrics-open", String(open)); };
  const lyrics = useLyrics(mediaInfo.title, mediaInfo.artist, mediaInfo.duration_ms ?? 0, isMusicMode && isHovered && mediaLayout === 'compact');

  // Rule: when music starts the notch shows the player, and when it stops it goes back to where it was.
  // Never while the pointer is on the notch, and only from the quiet modes, so it can't yank a panel away.
  const autoMusicFrom = useRef<typeof portikMode | null>(null);
  const wasPlayingRef = useRef(false);
  useEffect(() => {
    const was = wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;
    if (!isNotchWindow || isHovered || localStorage.getItem("portik-auto-panels") === "false") return;
    if (isPlaying && !was && mediaInfo.has_media && settingsMusicModeEnabled && (portikMode === 'status' || portikMode === 'command-center')) {
      autoMusicFrom.current = portikMode;
      setPortikMode('music');
    } else if (!isPlaying && was && portikMode === 'music' && autoMusicFrom.current) {
      setPortikMode(autoMusicFrom.current);
      autoMusicFrom.current = null;
    }
  }, [isPlaying]);

  // Second clock beside the time
  const [fontLoaded, setFontLoaded] = useState(false);
  useEffect(() => { void notchFontLoaded().then(() => setFontLoaded(true)); }, []);
  const showDualClock = settingsDualClockEnabled && !settingsLegacyMode && dualTime !== "";
  const dualClockSize = useMemo(
    () => (showDualClock ? measureDualClock(time, dualClockLabel, dualTime, dualDayShift) : null),
    [showDualClock, time, dualClockLabel, dualTime, dualDayShift, fontLoaded]
  );
  const showDate = settingsDateEnabled && !settingsLegacyMode && dateText !== "";
  const dateExtra = useMemo(() => (showDate ? measureNotchDate(dateText) : 0), [showDate, dateText, fontLoaded]);
  // Room the dual clock and the date take beside the time.
  const dualClockExtra = (dualClockSize?.extra ?? 0) + dateExtra;
  const dualClockTooltip = useMemo(
    () => (showDualClock ? [dualClockLabel, zoneOffsetLabel(dualClockZone), zoneDifferenceLabel(dualClockZone)].filter(Boolean).join(" · ") : ""),
    // dualTime changes every minute, which picks up DST changes in either zone.
    [showDualClock, dualClockLabel, dualClockZone, dualTime]
  );

  // Calculate width dynamically based on enabled features
  const agentNeedsYou = !!agentActivity && isNotchWindow && (agentActivity.state === 'needs_input' || agentActivity.state === 'error');
  const toastOpen = !!toast && isNotchWindow && !isHovered;
  const albumGlow = isNotchWindow && mediaInfo.has_media && isPlaying && (musicTheme.accent || musicTheme.background) ? (musicTheme.accent || musicTheme.background) : null;
  const TABS_H = 38;
  // Now and then the eyes take the clock's place for a moment and blink; a timer, nothing animates in between.
  const [peekEyes, setPeekEyes] = useState(false);
  useEffect(() => {
    if (!isNotchWindow || isHovered) { setPeekEyes(false); return; }
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        setPeekEyes(true);
        timer = setTimeout(() => { setPeekEyes(false); next(); }, 1900);
      }, 40_000 + Math.random() * 50_000);
    };
    next();
    return () => clearTimeout(timer);
  }, [isNotchWindow, isHovered]);
  const showTabs = isHovered && isNotchWindow && isExpanded && !isHidden && !tourActive && portikMode !== 'agent';
  useEffect(() => { if (portikMode === 'notifications') setUnseenToasts(false); }, [portikMode]);
  const agentWings = !!agentActivity && isNotchWindow && !isHovered && (portikMode === 'status' || isMusicMode);
  // While the agent runs the notch grows a line under the clock with what it is doing.
  const agentLive = agentWings && (agentActivity?.state === 'working' || agentActivity?.state === 'tool') && !toastOpen && !hud;
  // A waiting timer takes the same second line when no agent is using it.
  const timerLive = !agentLive && timers.length > 0 && isNotchWindow && !isHovered && (portikMode === 'status' || isMusicMode) && !toastOpen && !hud;

  const getDynamicWidth = () => {
    const widgetsRowWidth = isHovered && statusWidgets.left.length + statusWidgets.right.length > 0
      ? Math.min(200 + Math.max(statusWidgets.left.length, statusWidgets.right.length) * 2 * 65, 530) + dualClockExtra
      : 0;
    if (portikMode === 'agent') return 340;
    if (portikMode === 'system') return 640;
    if (portikMode === 'status' && isHovered) return 400;
    if (portikMode === 'ask') return askTab === 'translate' ? 600 : 470;
    if (portikMode === 'notifications' || portikMode === 'clipboard' || portikMode === 'apps') return 400;
    if (portikMode === 'shelf') return Math.max(shelf.converting ? 400 : 300, Math.min(120 + shelf.items.length * 70, 460), widgetsRowWidth);
    if (isCalendarMode) return Math.max(settingsCalendarEnabled && showClockColumn ? 480 : settingsCalendarEnabled ? 310 : 270, 140 + dualClockExtra, widgetsRowWidth);
    if (portikMode === 'command-center' && isHovered) {
      const totalWidgets = Math.max(statusWidgets.left.length, statusWidgets.right.length) * 2;
      return Math.max(390, Math.min(200 + totalWidgets * 65, 530)) + dualClockExtra;
    }
    if (portikMode === 'status' && isHovered) {
      const totalWidgets = Math.max(statusWidgets.left.length, statusWidgets.right.length) * 2;
      return Math.min(200 + totalWidgets * 65, 530) + dualClockExtra;
    }
    if (isMusicMode && isHovered) return mediaLayout === 'compact' ? (lyricsOpen && lyrics ? 780 : 400) : 340;
    if (notchToast && !isHovered) return 360;
    if (toastOpen) return 360;
    if (agentLive || timerLive) return 340;
    if (hud && !isHovered) return 280;
    if ((showPowerPulse || showLowBatteryPulse || showUpdatePulse) && !isHovered) return 200;

    let w = 140 + dualClockExtra + (agentWings ? (isMusicMode ? 24 : 56) : 0);
    // Room for more than one privacy mark beside the clock.
    w += Math.max(0, [privacy.camera.length, privacy.mic.length, privacy.location.length, privacy.muted].filter(Boolean).length - 1) * 22;
    if (isMusicMode) {
      if (settingsVisualizerEnabled && isPlaying) w += 30;
      if (settingsAlbumArtEnabled) w += 30;

      if (isHovered) {
        w += 60;
      }
    }

    return w;
  };

  const getDynamicHeight = () => {
    if (!isExpanded || isHidden) {
      return isImpacted ? 28.9 : 44.2;
    }
    if (toastOpen) return (toast?.body ? (toast.app === "Ekran çevirisi" ? 190 : 128) : 104) + (toast?.path || toast?.join ? 32 : 0);
    if (agentLive || timerLive) return 62;
    if (portikMode === 'agent') {
      const ask = agentActivity?.ask;
      const qs = ask?.questions;
      const text = qs ? qs.reduce((a, q) => (q.question.length > a.length ? q.question : a), '') : ask?.detail ?? agentActivity?.detail ?? '';
      const lines = Math.min(8, Math.ceil(text.length / 44));
      const chipRows = qs ? Math.max(...qs.map(q => Math.ceil(q.options.reduce((n, o) => n + o.length * 6.5 + 36, 0) / 300))) : 0;
      if (qs) return Math.min(380, 100 + lines * 16 + chipRows * 30);
      const base = ask ? 184 : text ? 160 : 130;
      return Math.min(300, base + Math.max(0, lines - 2) * 16);
    }
    if (portikMode === 'system') return 172;
    if (portikMode === 'status' && isHovered) return 188;
    if (portikMode === 'notifications') return toastHistory.length ? 270 : 110;
    if (portikMode === 'ask') return askTab === 'translate' ? 290 : askSpace === 'chat' ? 330 : askSpace === 'picture' ? 196 : askSpace === 'context' ? 150 : 110;
    if (portikMode === 'clipboard') return 270;
    if (portikMode === 'apps') return pinnedCount > 6 ? 212 : pinnedCount > 0 ? 130 : 96;
    if (portikMode === 'shelf') return shelf.items.length === 0 ? 96 : shelf.converting ? 212 : 176;
    if (portikMode === 'calendar') return settingsCalendarEnabled ? (caldav.connected ? 350 : 310) : 262;
    if (portikMode === 'command-center') {
      if (!isHovered) return 36;
      if (ccView === 'menu') return 232;
      if (showConnections && ccView === 'phone') return 224;
      const tileRows = Math.ceil(ccResolved.tiles.length / 2);
      const tilesH = tileRows ? tileRows * 42 + (tileRows - 1) * 10 + 14 : 0;
      const buttonsH = ccResolved.buttons.length ? 44 : 0;
      const slidersH = ccResolved.sliders.length ? ccResolved.sliders.length * 22 + (ccResolved.sliders.length - 1) * 12 + 14 : 0;
      return 46 + tilesH + buttonsH + slidersH;
    }
    if (portikMode === 'status') return 36;
    if (isMusicMode && isHovered) {
      const hasProgressBar = (mediaInfo.duration_ms ?? 0) > 0;
      let h = mediaLayout === 'compact' ? (hasProgressBar ? 214 : 184) : 120;
      // Room for the lyric line, or for the opened lyrics.
      if (mediaLayout === 'compact' && lyrics && !lyricsOpen) h += 32; // the row plus the card's 10px gap
      return h;
    }
    return 36;
  };

  const isCalendarMode = portikMode === 'calendar';
  // Calendar, command center and shelf are big, dense panels; glass styles thicken the fill for them
  const isPanelOpen = isHovered && (isCalendarMode || portikMode === 'command-center' || portikMode === 'shelf');

  // Album tints the whole notch, collapsed pill included. The expanded state
  // reads --portik-bg-expanded and the muted/border vars live on :root, so all
  // of them have to be overridden or the panel loses the tint when hovered.
  const withAlpha = (color: string, alpha: number | string) => {
    const m = /^rgb\((.+)\)$/.exec(color.trim());
    return m ? `rgb(${m[1]} / ${alpha})` : color;
  };
  const musicTint =
    isMusicMode && settingsArtworkTheme && musicTheme.background
      ? ({
          "--portik-bg": withAlpha(musicTheme.background, "var(--portik-opacity, 0.8)"),
          "--portik-bg-expanded": withAlpha(musicTheme.background, "var(--portik-opacity-expanded, 0.92)"),
          "--portik-text": musicTheme.text,
          "--portik-text-muted": withAlpha(musicTheme.text, 0.65),
          "--portik-border": withAlpha(musicTheme.text, 0.12),
          "--music-accent": musicTheme.accent,
        } as React.CSSProperties)
      : undefined;

  // Close compact media player expansions when notch is unhovered or mode changes
  useEffect(() => {
    if (mediaLayout === 'compact') {
      setCompactVolumeExpanded(false);
    }
  }, [isHovered, mediaLayout, portikMode]);




  return (
    <div className="screen" style={{ overflow: 'hidden' }}>
      {/* Screen Corners (Top) */}
      <AnimatePresence>
        {isVisible && settingsCornersEnabled && notchEnabled && (
          <>
            <motion.div
              className="screen-corner top-left"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(10px)" }}
            />
            <motion.div
              className="screen-corner top-right"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(10px)" }}
            />
          </>
        )}
      </AnimatePresence>

      <div style={{ zoom: scale, width: '100%', display: notchEnabled ? 'flex' : 'none', justifyContent: 'center', position: 'relative', left: notchOffset / scale }}>
        <motion.div
          ref={portikRef}
          className={`portik ${isHovered ? 'expanded' : ''} ${isImpacted ? 'is-impacted' : ''} ${isPanelOpen ? 'panel-open' : ''}`}
          onMouseEnter={() => setIsNotchHovered(true)}
        onMouseLeave={() => setIsNotchHovered(false)}
        onWheel={handleWheel}
        onContextMenu={openNotchMenu}
        onMouseDown={(e) => { if (e.button === 1 && (e.target as HTMLElement).closest('.main-row')) e.preventDefault(); }}
        onAuxClick={(e) => { if (e.button === 1 && (e.target as HTMLElement).closest('.main-row')) { e.preventDefault(); invoke('toggle_mute').catch(() => { }); } }}
        initial={{ y: 250, width: 30.6, height: 44.2, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, scaleX: 1, scaleY: 1, opacity: 0 }}
        animate={{
          y: !isReady ? 250 : (isHidden ? -100 : 0),
          width: !isReady ? 34 : (isExpanded && !isHidden ? Math.max(getDynamicWidth(), showTabs ? 330 : 0) : (isImpacted ? 39.1 : 30.6)),
          height: !isReady ? 34 : getDynamicHeight() + (showTabs ? TABS_H : 0),
          opacity: isReady ? 1 : 0,
          scaleX: 1,
          scaleY: 1,
          borderTopLeftRadius: isImpacted ? 0 : 18,
          borderTopRightRadius: isImpacted ? 0 : 18,
          borderBottomLeftRadius: isCalendarMode ? 28 : 18,
          borderBottomRightRadius: isCalendarMode ? 28 : 18,
        }}
        onClickCapture={(e) => {
          if (!openOnClick || isHovered || isTimerFinished || (e.target as HTMLElement).closest('.toast-panel')) return;
          e.stopPropagation();
          expandNotch();
        }}
        onClick={(e) => {
          e.stopPropagation();
        }}
        onHoverStart={() => {
          pointerOnNotch.current = true;
          clearTimeout(shelfCollapseTimer.current);
          clearTimeout(keyboardCloseTimer.current);
          clearTimeout(leftBehindTimer.current);
          // A notification stays up to be read and clicked; the keyboard language blink isn't one.
          if (toastOpen && toast?.app !== "Klavye") { toastHeld.current = true; return; }
          // Already open (by a shortcut, or shrunk away from the pointer a moment ago): stay on this panel.
          if (!openOnClick && !isHovered) expandNotch();
        }}
        onHoverEnd={() => {
          pointerOnNotch.current = false;
          if (toastHeld.current) {
            toastHeld.current = false;
            closeToastIn(2500);
            if (notchMode === 'peek') triggerEventPeek(2500);
            if (!isHovered) return;
          }
          if (tourActive || portikMode === 'ask' || phoneWaits.current) return; // the panel closes itself (Esc, or another window taking the keyboard)
          if (portikMode === 'shelf' && shelfHoldsOpen()) {
            deferShelfCollapse();
            return;
          }
          if (openOnClick && !isHovered) return;
          if (oldArea.current) waitForPointer();
          else collapseNotch();
        }}
        onPointerMove={() => {
          // Moving inside the notch once it has its new size: the pointer was not left behind.
          if (oldArea.current && Date.now() - oldArea.current.at > 700) oldArea.current = null;
        }}
        style={{ originY: 0, ...musicTint, ['--tabs-h' as any]: showTabs ? `${TABS_H}px` : '0px', ...(albumGlow ? { boxShadow: `0 8px 30px -8px ${albumGlow}, 0 0 0 0.5px color-mix(in srgb, ${albumGlow} 33%, transparent)` } : {}) }}
        transition={{
          width: SHELL_SPRING,
          height: SHELL_SPRING,
          y: { type: "spring", stiffness: 550, damping: 45, mass: 0.8, restDelta: 0.001 },
          opacity: { duration: 0.2 },
          borderTopLeftRadius: SHELL_SPRING,
          borderTopRightRadius: SHELL_SPRING,
          borderBottomLeftRadius: SHELL_SPRING,
          borderBottomRightRadius: SHELL_SPRING,
          default: { type: "spring", stiffness: 500, damping: 30, mass: 1 }
        }}
      >
        {widgetTip && isHovered && <div className="widget-tip">{widgetTip}</div>}

        <AnimatePresence mode="wait">
          {isExpanded && (
            <motion.div
              key="portik-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1 }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', borderRadius: 'inherit' }}
            >
              {/* Faster Waiting Transition Area */}
              <AnimatePresence mode="wait">
                {isHovered && isMusicMode && !isCalendarMode ? (
                  <motion.div
                    key="expanded-music"
                    className="expanded-music-container"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
                    transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  >
                    {mediaLayout === 'compact' ? (
                      <CompactMediaPlayer
                        mediaInfo={mediaInfo}
                        albumArtUrl={albumArtUrl}
                        albumArtKey={albumArtKey}
                        isPlaying={isPlaying}
                        volume={displayVolume}
                        volumeExpanded={compactVolumeExpanded}
                        onVolumeExpandedChange={setCompactVolumeExpanded}
                        onTogglePlayPause={togglePlayPause}
                        onVolumeChange={handleVolumeChange}
                        prevFront={prevFront}
                        prevBack={prevBack}
                        nextFront={nextFront}
                        nextBack={nextBack}
                        onAnimatePrev={animatePrev}
                        onAnimateNext={animateNext}
                        sessions={mediaSessions}
                        onNextPanel={cycleNotchMode}
                        lyricsOpen={lyricsOpen}
                        onLyricsOpen={setLyricsOpen}
                        onLayoutChange={(layout) => {
                          setMediaLayout(layout);
                          localStorage.setItem("portik-media-layout", layout);
                          window.dispatchEvent(new CustomEvent("settings-changed", { detail: { key: "media-layout", value: layout } }));
                        }}
                      />
                    ) : (
                    <div className="compact-premium-layout">
                      <div className="album-art-section">
                        <motion.div
                          className="premium-album-art"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMediaLayout('compact');
                            localStorage.setItem("portik-media-layout", "compact");
                            window.dispatchEvent(new CustomEvent("settings-changed", { detail: { key: "media-layout", value: "compact" } }));
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            {albumArtUrl ? (
                              <motion.img
                                key={`art-${albumArtKey}`}
                                src={albumArtUrl}
                                alt={t("media.art")}
                                initial={{ rotateY: 90, opacity: 0 }}
                                animate={{ rotateY: 0, opacity: 1 }}
                                exit={{ rotateY: -90, opacity: 0 }}
                                transition={{ duration: 0.3, ease: "easeInOut" }}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            ) : (
                              <motion.div
                                key="placeholder"
                                className="art-placeholder-mini"
                                initial={{ rotateY: 90, opacity: 0 }}
                                animate={{ rotateY: 0, opacity: 1 }}
                                exit={{ rotateY: -90, opacity: 0 }}
                                transition={{ duration: 0.3, ease: "easeInOut" }}
                              >
                                <MusicNoteIcon size={32} className="music-placeholder-svg" />
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      </div>

                      <div className="metadata-controls-section-middle">
                        <div className="track-header-row">
                          <div className="track-info-middle" style={{ cursor: "pointer" }} {...tip(t("media.openApp"))} onClick={(e) => { e.stopPropagation(); invoke("open_media_source_app").catch(() => { }); }}>
                            <TitleMarquee title={mediaInfo.title} />
                            <span className="premium-artist">{mediaInfo.artist}</span>
                          </div>
                          <div className="header-visualizer-wrap">
                            <MediaSourceButton sessions={mediaSessions} />
                            <button className="music-calendar-btn" onClick={cycleNotchMode} {...tip(t("music.nextPanel"))} aria-label={t("music.nextPanel")}>
                              <ChevronRight size={16} strokeWidth={1.75} />
                            </button>
                            {!lite.hides("bars") && (
                              <div className="header-visualizer">
                                <Visualizer isPlaying={isPlaying && !isHidden} bars={5} height={18} />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="controls-row-sleek">
                          <motion.button
                            className="sleek-btn previous-btn"
                            onClick={(e) => { e.stopPropagation(); animatePrev(); }}
                            whileHover={{ scale: 1.2 }}
                            whileTap={{ scale: 0.9 }}
                            transition={{ type: "spring", stiffness: 400, damping: 25 }}
                          >
                            <div style={{ position: 'relative', width: 32, height: 16, overflow: 'hidden' }}>
                              <motion.div animate={prevBack} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipBackIcon size={32} />
                              </motion.div>
                              <motion.div animate={prevFront} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipBackIcon size={32} />
                              </motion.div>
                            </div>
                          </motion.button>

                          <motion.button
                            className="sleek-btn play-pause-btn-floating"
                            onClick={(e) => { e.stopPropagation(); togglePlayPause(); }}
                            whileHover={{ scale: 1.2 }}
                            whileTap={{ scale: 0.95 }}
                            transition={{ type: "spring", stiffness: 400, damping: 25 }}
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              <motion.div
                                key={isPlaying ? "pause" : "play"}
                                initial={{ opacity: 0, scale: 0.8 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.8 }}
                                transition={{ duration: 0.15 }}
                                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              >
                                {isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
                              </motion.div>
                            </AnimatePresence>
                          </motion.button>

                          <motion.button
                            className="sleek-btn next-btn"
                            onClick={(e) => { e.stopPropagation(); animateNext(); }}
                            whileHover={{ scale: 1.2 }}
                            whileTap={{ scale: 0.9 }}
                            transition={{ type: "spring", stiffness: 400, damping: 25 }}
                          >
                            <div style={{ position: 'relative', width: 32, height: 16, overflow: 'hidden' }}>
                              <motion.div animate={nextBack} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipForwardIcon size={32} />
                              </motion.div>
                              <motion.div animate={nextFront} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipForwardIcon size={32} />
                              </motion.div>
                            </div>
                          </motion.button>
                        </div>

                        <div className="volume-slider-container" onWheel={handleVolumeWheel}>
                          <button className="volume-end-btn" onClick={(e) => { e.stopPropagation(); handleVolumeChange(0); }} onPointerDown={(e) => e.stopPropagation()} aria-label={t("cc.volume")}>
                            <VolumeLowIcon size={14} style={{ opacity: 0.65 }} />
                          </button>
                          <div className="slider-track-premium">
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.01"
                              value={displayVolume}
                              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              className="premium-slider"
                            />
                            <div className="slider-progress-fill" style={{ width: `${displayVolume * 100}%` }} />
                          </div>
                          <button className="volume-end-btn" onClick={(e) => { e.stopPropagation(); handleVolumeChange(1); }} onPointerDown={(e) => e.stopPropagation()} aria-label={t("cc.volume")}>
                            <VolumeHighIcon size={16} style={{ opacity: 0.65 }} />
                          </button>
                        </div>
                      </div>

                    </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="standard-view-group"
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 5, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.2 }}
                    style={{ width: '100%' }}
                  >
                    <div className="main-row">
                      <AnimatePresence mode="wait">
                        {hud && !isHovered ? (
                          <motion.div
                            key="hud-view"
                            initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
                            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                            exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
                            className="power-pulse-content"
                          >
                            <NotchHud hud={hud} />
                          </motion.div>
                        ) : notchToast && !isHovered ? (
                          <motion.div
                            key="toast-view"
                            initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
                            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                            exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
                            className="power-pulse-content notch-toast"
                          >
                            {notchToast.device ? <Headphones size={16} /> : <MusicNoteIcon className="music-placeholder-svg-small" />}
                            <span className="label">{notchToast.text}</span>
                          </motion.div>
                        ) : (showPowerPulse || showLowBatteryPulse || showUpdatePulse) && !isHovered && !toast ? (
                          showUpdatePulse ? (
                            <motion.div
                              key="update-pulse-view"
                              initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
                              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                              exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
                              className="power-pulse-content"
                            >
                              <GreenDownArrowIcon />
                              <span className="label" style={{ color: "#32D74B" }}>
                                {t("battery.updateAvailable")}
                              </span>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="pulse-view"
                              initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
                              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                              exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
                              className="power-pulse-content"
                            >
                              {updateAvailable && <GreenDownArrowIcon />}
                              <BatteryIcon charging={isCharging} level={batteryLevel} threshold={lowBatteryThreshold} />
                              <span className="label" style={{ color: showLowBatteryPulse ? "#FF453A" : "inherit" }}>
                                {showLowBatteryPulse ? t("battery.low") : (isCharging ? t("battery.charging") : t("battery.onBatteryTitle"))} • {percent(batteryLevel)}
                              </span>
                            </motion.div>
                          )
                        ) : (
                          <motion.div
                            key="standard-view"
                            className="main-row-inner"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                          >
                            {/* Left: update activity (takes priority), visualizer (music), or weather (command-center, calendar) */}
                            <div className="side-content left">
                              {agentWings && agentActivity ? (
                                <AgentLeft activity={agentActivity} dot={isMusicMode} />
                              ) : updateAvailable && showUpdateIndicator ? (
                                <AnimatePresence>
                                  <motion.div
                                    key="update-activity"
                                    initial={{ scale: 0.8, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 0.8, opacity: 0 }}
                                  >
                                    <UpdateActivity />
                                  </motion.div>
                                </AnimatePresence>
                              ) : isMusicMode && settingsVisualizerEnabled ? (
                                <AnimatePresence>
                                  {settingsVisualizerEnabled && (
                                    <motion.div
                                      key="visualizer"
                                      initial={{ scale: 0.8, opacity: 0 }}
                                      animate={{ scale: 1, opacity: 1 }}
                                      exit={{ scale: 0.8, opacity: 0 }}
                                    >
                                      <Visualizer isPlaying={isPlaying && !isHidden} />
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              ) : (!isMusicMode && isHovered && portikMode !== 'status' && statusWidgets.left.length > 0) ? (
                                <motion.div
                                  key="left-widgets"
                                  className="passive-features-group"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.2, delay: 0.18 }}
                                >
                                  {statusWidgets.left.map(renderStatusWidget)}
                                </motion.div>
                              ) : null}
                            </div>

                            {/* Center - Time (always visible) */}
                            <div className="time-center">
                              {showDate && datePosition === "left" && (
                                <span className="time-date left" onClick={toggleCalendarMode}>{dateText}</span>
                              )}
                              <div
                                className="time-flip-container"
                                onClick={cycleNotchMode}
                                style={batteryLow || isTimerFinished ? { minWidth: Math.max(96, Math.ceil(t(batteryLow ? "battery.low" : "clock.done").length * 10), dualClockSize?.main ?? 0) } : dualClockSize ? { minWidth: dualClockSize.main } : undefined}
                              >
                                <AnimatePresence initial={false}>
                                  {isCompactTimerVisible || isTimerFinished ? (
                                    <motion.span
                                      key="timer"
                                      className={`time compact-timer ${isTimerFinished ? 'timer-finished' : ''}`}
                                      initial={{ rotateX: -90, opacity: 0 }}
                                      animate={{ rotateX: 0, opacity: 1 }}
                                      exit={{ rotateX: 90, opacity: 0 }}
                                      transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                    >
                                      {isTimerFinished ? (
                                        <><BellRing size={13} />{t(!pomodoro ? "clock.done" : pomodoro.onBreak ? "clock.focusPhase" : "clock.breakPhase")}</>
                                      ) : isTimerRunning
                                        ? formatTimerTime(timerSeconds)
                                        : <StopwatchReadout base={stopwatch.base} startedAt={stopwatch.startedAt} precise={false} />}
                                    </motion.span>
                                  ) : batteryLow ? (
                                    <motion.span
                                      key="low-battery"
                                      className="time low-battery-text"
                                      initial={{ rotateX: -90, opacity: 0 }}
                                      animate={{ rotateX: 0, opacity: 1 }}
                                      exit={{ rotateX: 90, opacity: 0 }}
                                      transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                    >
                                      {t("battery.low")}
                                    </motion.span>
                                  ) : peekEyes ? (
                                    <motion.span
                                      key="eyes"
                                      className="time notch-eyes"
                                      initial={{ rotateX: -90, opacity: 0 }}
                                      animate={{ rotateX: 0, opacity: 1 }}
                                      exit={{ rotateX: 90, opacity: 0 }}
                                      transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                    ><i /><i /></motion.span>
                                  ) : (
                                    <motion.span
                                      key="clock"
                                      className="time"
                                      initial={{ rotateX: -90, opacity: 0 }}
                                      animate={{ rotateX: 0, opacity: 1 }}
                                      exit={{ rotateX: 90, opacity: 0 }}
                                      transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                    >
                                      <TimeDisplay hour12={!timeFormat24h} />
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                              </div>
                              {showDualClock && (
                                <div className="time-secondary" onClick={toggleCalendarMode} data-tooltip={dualClockTooltip}>
                                  <span className="time-secondary-label">{dualClockLabel}</span>
                                  <span className="time-secondary-value">{dualTime}</span>
                                  {dualDayShift !== 0 && <span className="time-secondary-shift">{dayShiftLabel(dualDayShift)}</span>}
                                </div>
                              )}
                              {showDate && datePosition === "right" && (
                                <span className="time-date right" onClick={toggleCalendarMode}>{dateText}</span>
                              )}
                            </div>

                            {/* Right: album art (music) or battery (command-center, calendar) */}
                            <div className="side-content right">
                              {agentWings && !isMusicMode && agentActivity ? (
                                <AgentDot activity={agentActivity} />
                              ) : isMusicMode && settingsAlbumArtEnabled ? (
                                <AnimatePresence mode="wait">
                                  <motion.div
                                    key="album-art"
                                    className="album-art-glow-wrapper"
                                    initial={{ opacity: 0, scale: 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, y: -20, scale: 0.8, filter: "blur(8px)" }}
                                    transition={{ duration: 0.12 }}
                                  >
                                    {albumArtUrl && settingsCompactGlowEnabled && !lite.on && (
                                      <img
                                        src={albumArtUrl}
                                        alt=""
                                        className="album-art-glow-bg"
                                        draggable={false}
                                      />
                                    )}
                                    <button
                                      className={`album-art${isHovered ? ' album-art-large' : ''}${!isPlaying ? ' paused' : ''}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        togglePlayPause();
                                      }}
                                      onDoubleClick={(e) => {
                                        e.stopPropagation();
                                        skipNext();
                                      }}
                                      onContextMenu={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        skipPrevious();
                                      }}
                                    >
                                      <div className="album-art-inner">
                                        <AnimatePresence mode="wait" initial={false}>
                                          {albumArtUrl ? (
                                            <motion.img
                                              key={`compact-art-${albumArtKey}`}
                                              src={albumArtUrl}
                                              alt={t("media.art")}
                                              draggable={false}
                                              initial={{ rotateY: 90, opacity: 0 }}
                                              animate={{ rotateY: 0, opacity: 1 }}
                                              exit={{ rotateY: -90, opacity: 0 }}
                                              transition={{ duration: 0.25, ease: "easeInOut" }}
                                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                            />
                                          ) : (
                                            <motion.div
                                              key="compact-placeholder"
                                              className="album-art-placeholder"
                                              initial={{ rotateY: 90, opacity: 0 }}
                                              animate={{ rotateY: 0, opacity: 1 }}
                                              exit={{ rotateY: -90, opacity: 0 }}
                                              transition={{ duration: 0.25, ease: "easeInOut" }}
                                            >
                                              <MusicNoteIcon className="music-placeholder-svg-small" />
                                          </motion.div>
                                        )}
                                      </AnimatePresence>
                                      <div className="album-art-overlay">
                                        <div className="control-icon-small">
                                          {isPlaying ? <PauseIcon /> : <PlayIcon />}
                                        </div>
                                      </div>
                                    </div>
                                  </button>
                                  </motion.div>
                                </AnimatePresence>
                              ) : (!isMusicMode && isHovered && portikMode !== 'status' && statusWidgets.right.length > 0) ? (
                                <motion.div
                                  key="right-widgets"
                                  className="passive-features-group"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.2, delay: 0.18 }}
                                >
                                  {statusWidgets.right.map(renderStatusWidget)}
                                </motion.div>
                              ) : null}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Command Center Panel */}
              <AnimatePresence>
                {portikMode === 'command-center' && (
                  <motion.div
                    className="command-center-content-minimal"
                    onClick={e => e.stopPropagation()}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ type: "spring", stiffness: 400, damping: 30, delay: 0.12 }}
                  >
                    {ccView === 'menu' && <NotchMenu mode={notchMode} onMode={applyNotchMode} onBack={closeNotchMenu} />}
                    {showConnections && ccView === 'phone' && (
                      <PhoneView
                        state={phone}
                        shelf={shelf.items}
                        onBack={() => setCcView('main')}
                        tip={tip}
                      />
                    )}
                    {showConnections && ccView !== 'phone' && (
                      <ConnectionsView
                        kind={ccView}
                        onBack={() => setCcView('main')}
                        onBluetoothOn={() => setBluetoothEnabled(true)}
                        lowBattery={lowBatteryThreshold}
                        onOpenWindowsSettings={() => { invoke(ccView === 'wifi' ? 'open_wifi_settings' : ccView === 'audio' ? 'open_sound_settings' : 'open_bluetooth_settings'); }}
                        tip={tip}
                      />
                    )}

                    <div style={{ display: showConnections || ccView === 'menu' ? 'none' : 'contents' }}>
                    {/* Pills Grid */}
                    <div className="cc-pills-grid" style={ccResolved.tiles.length ? undefined : { display: 'none' }}>
                      {/* Wi-Fi Pill */}
                      <div
                        className={`cc-pill-tile t-net ${showLan || wifiEnabled ? 'active' : ''}`}
                        style={ccStyle("tiles", "network")}
                        {...tip(t(showLan ? "cc.tip.ethernet" : "cc.tip.wifi"))}
                        onClick={(e) => { e.stopPropagation(); if (showLan) invoke('open_ethernet_settings'); else toggleWifi(); }}
                        onContextMenu={handleWifiRightClick}
                      >
                        <div className="cc-pill-icon-wrapper">
                          {showLan ? <EthernetIcon /> : <WifiIcon enabled={wifiEnabled} connected={wifiConnected} />}
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">{showLan ? t('cc.ethernet') : t('cc.wifi')}</span>
                          <span className="cc-pill-status">{showLan ? t('connections.connected') : wifiStatus === null ? '…' : !wifiEnabled ? t('common.off') : wifiConnected ? t('connections.connected') : t('cc.notConnected')}</span>
                        </div>
                        {!settingsLegacyMode && !showLan && (
                          <span className="cc-pill-more" {...tip(t("cc.networks"))} onClick={(e) => { e.stopPropagation(); setCcView('wifi'); }}>›</span>
                        )}
                      </div>

                      {/* Dock Mode Pill */}
                      <div
                        className={`cc-pill-tile t-dock ${dockMode === 'fixed' ? 'active' : ''}`}
                        style={ccStyle("tiles", "dock-mode")}
                        {...tip(t("cc.tip.dockMode"))}
                        onClick={toggleDockModeSetting}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <DockIcon />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">{t("cc.dockMode")}</span>
                          <span className="cc-pill-status">{dockMode === 'fixed' ? t('common.fixed') : dockMode === 'smart' ? t('common.smart') : t('common.peek')}</span>
                        </div>
                      </div>

                      {/* Bluetooth Pill */}
                      <div
                        className={`cc-pill-tile t-bt ${bluetoothEnabled ? 'active' : ''}`}
                        style={ccStyle("tiles", "bluetooth")}
                        {...tip(t("cc.tip.bluetooth"))}
                        onClick={(e) => { e.stopPropagation(); toggleBluetooth(); }}
                        onContextMenu={handleBluetoothRightClick}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <BluetoothIcon />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">{t("cc.bluetooth")}</span>
                          <span className="cc-pill-status">{bluetoothEnabled ? t('common.on') : t('common.off')}</span>
                        </div>
                        {!settingsLegacyMode && (
                          <span className="cc-pill-more" {...tip(t("cc.devices"))} onClick={(e) => { e.stopPropagation(); setCcView('bluetooth'); }}>›</span>
                        )}
                      </div>

                      {/* Notch Mode Pill */}
                      <div
                        className={`cc-pill-tile t-notch ${notchMode === 'fixed' ? 'active' : ''}`}
                        style={ccStyle("tiles", "notch-mode")}
                        {...tip(t("cc.tip.notchMode"))}
                        onClick={toggleNotchModeSetting}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <NotchIcon />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">{t("cc.notchMode")}</span>
                          <span className="cc-pill-status">{notchMode === 'fixed' ? t('common.fixed') : notchMode === 'smart' ? t('common.smart') : t('common.peek')}</span>
                        </div>
                      </div>
                    </div>

                    {/* Circular Actions Row */}
                    <div className="cc-circular-actions-row" style={ccResolved.buttons.length ? undefined : { display: 'none' }}>
                      <button
                        className={`cc-circular-btn b-dnd ${focus.on ? 'active' : ''}`}
                        style={ccStyle("buttons", "dnd")}
                        {...tip(t("cc.dnd"))}
                        onClick={(e) => { e.stopPropagation(); focus.toggle(); }}
                      >
                        <MoonIcon />
                      </button>
                      {!isLinux && <button
                        className={`cc-circular-btn b-night ${nightLight ? 'active' : ''}`}
                        style={ccStyle("buttons", "night-light")}
                        {...tip(t("cc.layout.night-light"))}
                        onClick={(e) => {
                          e.stopPropagation();
                          const on = !nightLight;
                          setNightLight(on);
                          invoke("set_night_light", { on }).catch(() => setNightLight(!on));
                        }}
                      >
                        <Sunset size={16} strokeWidth={2} />
                      </button>}
                      <button
                        className={`cc-circular-btn b-power ${batterySaverEnabled ? 'active' : ''}`}
                        style={ccStyle("buttons", "battery-saver")}
                        {...tip(t("cc.batterySaver"))}
                        onClick={(e) => { e.stopPropagation(); openBatterySaverSettings(); }}
                      >
                        <BatterySaverIcon />
                      </button>
                      {!settingsLegacyMode && !isLinux && (
                        <button
                          className={`cc-circular-btn b-phone ${phone ? 'active' : ''}`}
                          style={ccStyle("buttons", "phone")}
                          {...tip(t("cc.phone"))}
                          onClick={(e) => { e.stopPropagation(); setCcView('phone'); }}
                        >
                          <Smartphone size={16} strokeWidth={2} />
                        </button>
                      )}
                      <button
                        className="cc-circular-btn b-tray"
                        style={ccStyle("buttons", "tray")}
                        {...tip(t("cc.tray"))}
                        onClick={(e) => { e.stopPropagation(); invoke("open_tray_window"); }}
                      >
                        <TrayIcon />
                      </button>
                      <button
                        className="cc-circular-btn b-bell"
                        style={ccStyle("buttons", "notifications")}
                        {...tip(t("cc.notifications"))}
                        onClick={(e) => { e.stopPropagation(); invoke("open_notification_center"); }}
                      >
                        <BellIcon />
                      </button>
                      <button
                        className="cc-circular-btn b-gear"
                        style={ccStyle("buttons", "settings")}
                        {...tip(t("cc.settings"))}
                        onClick={(e) => { e.stopPropagation(); openSettingsWindow(); }}
                      >
                        <SettingsIcon />
                      </button>
                      <button
                        className="cc-circular-btn b-restart"
                        style={ccStyle("buttons", "restart")}
                        {...tip(t("general.restart"))}
                        onClick={(e) => { e.stopPropagation(); invoke("restart_portik"); }}
                      >
                        <ReloadIcon />
                      </button>
                    </div>

                    {/* Classic Sliders Area */}
                    <div className="cc-classic-sliders-area" style={ccResolved.sliders.length ? undefined : { display: 'none' }}>
                      {/* Volume Slider */}
                      <div className="cc-classic-slider-row r-vol" style={ccStyle("sliders", "volume")} onWheel={handleVolumeWheel}>
                        <div
                          className={`cc-classic-slider-label${settingsLegacyMode ? '' : ' clickable'}`}
                          {...(settingsLegacyMode ? {} : tip(t('cc.outputDevice')))}
                          onClick={settingsLegacyMode ? undefined : (e) => { e.stopPropagation(); setCcView('audio'); }}
                        >
                          <VolumeLevelIcon level={displayVolume} style={{ opacity: 0.5 }} />
                          <span>{t("cc.volume")}</span>
                          {!settingsLegacyMode && <span className="cc-label-more">›</span>}
                        </div>
                        <div className="cc-classic-slider-track">
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={displayVolume}
                            onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="cc-classic-input"
                          />
                          <div className="cc-classic-fill" style={{ width: `${displayVolume * 100}%` }} />
                        </div>
                        <span className="cc-classic-percentage">{percent(Math.round(displayVolume * 100))}</span>
                      </div>

                      {/* Brightness Slider */}
                      <div className="cc-classic-slider-row r-sun" style={ccStyle("sliders", "brightness")} onWheel={handleBrightnessWheel}>
                        <div className="cc-classic-slider-label" {...tip(t("cc.tip.brightness"))}>
                          <BrightnessIcon level={currentBrightness} />
                          <span>{t("cc.brightness")}</span>
                        </div>
                        <div className="cc-classic-slider-track">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={currentBrightness}
                            onChange={(e) => handleBrightnessChange(parseInt(e.target.value))}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="cc-classic-input"
                          />
                          <div className="cc-classic-fill" style={{ width: `${currentBrightness}%` }} />
                        </div>
                        <span className="cc-classic-percentage">{percent(currentBrightness)}</span>
                      </div>
                    </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {portikMode === 'shelf' && (
                  <motion.div
                    key="shelf"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  >
                    <NotchShelf
                      items={shelf.items}
                      dropActive={shelf.dropActive}
                      onReorder={shelf.reorder}
                      onRemove={shelf.remove}
                      onClear={shelf.clear}
                      pictures={shelf.pictures}
                      converting={shelf.converting}
                      onConverting={shelf.setConverting}
                      onAdd={shelf.add}
                      onDragOutStart={() => {
                        clearTimeout(shelfCollapseTimer.current);
                        shelfDrag.current.active = true;
                      }}
                      onDragOutEnd={() => {
                        shelfDrag.current = { active: false, until: Date.now() + 2500 };
                        deferShelfCollapse();
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {tourActive && (
                  <motion.div
                    key="tour"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  >
                    <NotchTour
                      step={tourStep}
                      done={tourDone.has(TOUR_STEPS[tourStep].key)}
                      dockEnabled={dockEnabled}
                      onStep={setTourStep}
                      onClose={closeTour}
                      onAction={(id) => {
                        closeTour();
                        if (id === 'control-center') setPortikMode('command-center');
                        else openSettingsWindow();
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {showTabs && (
                <PanelTabs
                  modes={[...availableNotchModes(), 'ask', 'translate']}
                  current={portikMode === 'ask' ? askTab : portikMode}
                  badge={unseenToasts ? 'notifications' : undefined}
                  onSelect={(m) => {
                    if (m === 'ask' || m === 'translate') { setAskTab(m); setPortikMode('ask'); return; }
                    manualMusicRef.current = m === 'music';
                    setPortikMode(m as typeof portikMode);
                  }}
                />
              )}

              <AnimatePresence>
                {portikMode === 'status' && isHovered && isNotchWindow && (
                  <motion.div
                    key="summary-panel"
                    className="agent-panel xp-panel"
                    onClick={e => e.stopPropagation()}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.18, delay: 0.2 }}
                  >
                    <SummaryPanel
                      hour12={!timeFormat24h}
                      weather={settingsWeatherEnabled && temperature !== null ? { temp: `${temperature}°${tempUnit === "fahrenheit" ? "F" : "C"}`, label: conditionLabel(weatherCondition), city: cityName ?? "", Icon: WeatherIcon, air: air && { text: `${t("widgets.air")}: ${t(air.label)} (${air.aqi})`, tip: airText ?? "", color: air.color } } : null}
                      battery={hasBattery ? { level: batteryLevel, charging: isCharging, text: batteryTooltip(isCharging, batteryLevel, batterySecondsLeft) } : null}
                      events={caldav.events}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {(portikMode === 'notifications' || portikMode === 'apps' || portikMode === 'clipboard' || portikMode === 'ask') && isHovered && (
                  <motion.div
                    key={`xp-${portikMode}`}
                    className="agent-panel xp-panel"
                    onClick={e => e.stopPropagation()}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.12, delay: portikMode === 'ask' ? 0.05 : 0.2 }}
                  >
                    {portikMode === 'notifications' && <NotificationsPanel items={toastHistory} onClear={() => setToastHistory([])} />}
                    {portikMode === 'apps' && <AppsPanel onCount={setPinnedCount} />}
                    {portikMode === 'clipboard' && <ClipboardPanel />}
                    {portikMode === 'ask' && <AskPanel tab={askTab} onTab={setAskTab} onRoom={setAskSpace} onClose={() => collapseNotchRef.current()} />}
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {portikMode === 'system' && isHovered && (
                  <motion.div
                    key="system-panel"
                    className="agent-panel system-panel"
                    onClick={e => e.stopPropagation()}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.18, delay: 0.2 }}
                  >
                    <SystemPanel ramTotal={ramTotal} cpu={cpuUsage} ram={ramUsage} gpu={gpuUsage} cpuHist={cpuHist} ramHist={ramHist} gpuHist={gpuHist} diskFreeGb={diskSpace} netUp={netUpSpeed} netDown={netDownSpeed} />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {agentLive && agentActivity && (
                  <motion.div
                    key="agent-live"
                    className="agent-live-wrap"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.08 } }}
                    transition={{ duration: 0.2, delay: 0.12 }}
                  >
                    <AgentLive activity={agentActivity} />
                  </motion.div>
                )}
                {timerLive && (
                  <motion.div key="timer-live" className="agent-live-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.2, delay: 0.12 }}>
                    <TimerLive timers={timers} />
                  </motion.div>
                )}
              </AnimatePresence>

              {isNotchWindow && downloading.count > 0 && (
                <i className="notch-download" title={`${downloading.count} indirme · %${Math.round(downloading.pct)}`}><b style={{ width: `${downloading.pct}%` }} /></i>
              )}
              {isNotchWindow && !hud && !toastOpen && <PrivacyMarks use={privacy} />}

              <AnimatePresence>
                {toastOpen && toast && (
                  <motion.div
                    key={`toast-${toast.app}-${toast.title}-${toast.body}`}
                    className="toast-panel"
                    onClick={(e) => { e.stopPropagation(); openToast(toast); setToast(null); }}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.2, delay: 0.15 }}
                  >
                    <ToastIcon icon={toast.icon} app={toast.app} aumid={toast.aumid} size={40} />
                    <div className="toast-text">
                      <span className="toast-app">{toast.app}</span>
                      {toast.title && <b className="toast-title">{toast.title}</b>}
                      {toast.body && <span className={`toast-body${toast.app === "Ekran çevirisi" ? " long" : ""}`}>{toast.body}</span>}
                      {toast.join && toast.url && (
                        <div className="toast-actions">
                          <button onClick={(e) => { e.stopPropagation(); openToast(toast); setToast(null); }}>{t("alerts.join")}</button>
                        </div>
                      )}
                      {toast.path && (
                        <div className="toast-actions">
                          {([["Aç", false], ["Klasörde göster", true]] as const).map(([label, reveal]) => (
                            <button key={label} onClick={(e) => { e.stopPropagation(); invoke("open_download", { path: toast.path, reveal }).catch(() => { }); setToast(null); }}>{label}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {portikMode === 'agent' && agentActivity && (
                  <motion.div
                    key="agent-panel"
                    className="agent-panel"
                    onClick={e => e.stopPropagation()}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.18, delay: 0.22 }}
                  >
                    <AgentPanel
                      activity={agentActivity}
                      picks={agentPicks.id === agentActivity.ask?.id ? agentPicks.choices : []}
                      onPick={(choices) => setAgentPicks({ id: agentActivity.ask?.id ?? 0, choices })}
                      onOpen={() => { if (agentActivity.window) invoke('focus_agent_window', { window: agentActivity.window }).catch(() => { }); }}
                      onDismiss={() => { setAgentActivity(null); setPortikMode('status'); }}
                      onAnswer={(allow, choices) => {
                        if (agentActivity.ask) invoke('agent_answer', { id: agentActivity.ask.id, allow, choices }).catch(() => { });
                        setAgentActivity({ ...agentActivity, state: 'working', ask: undefined });
                        setPortikMode('status');
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Calendar & Timer Split View */}
              <AnimatePresence>
                {productivityEnabled && isCalendarMode && (
                  <motion.div
                    className="calendar-timer-content split-view"
                    onClick={e => e.stopPropagation()} /* Block mode switches when clicking inside */
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  >
                    {settingsCalendarEnabled && (
                      <div className="calendar-column">
                        <NotchCalendar caldav={caldav} hour12={!timeFormat24h} />
                      </div>
                    )}

                    {showClockColumn && (
                      <NotchClock
                        timerEnabled={settingsTimerEnabled}
                        stopwatchEnabled={settingsStopwatchEnabled}
                        pomodoroEnabled={settingsPomodoroEnabled}
                        pomodoro={pomodoro}
                        solo={!settingsCalendarEnabled}
                        timerSeconds={timerSeconds}
                        isTimerRunning={isTimerRunning}
                        formatTimerTime={formatTimerTime}
                        onStartTimer={startTimerSeconds}
                        onStartFocus={startFocus}
                        onToggleTimer={toggleTimer}
                        onResetTimer={resetTimer}
                        stopwatch={stopwatch}
                      />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

            </motion.div>
          )}
        </AnimatePresence>

        <SurfaceShape edge="top" flare={isImpacted ? 13 : 0} radius={isCalendarMode ? 28 : 18} edgeRadius={18}>
            <AnimatePresence>
              {isMusicMode && settingsAmbienceEnabled && !settingsArtworkTheme && albumArtUrl && isHovered && !isCalendarMode && (
                <motion.div
                  className="notch-ambient-glow"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <AnimatePresence mode="wait">
                    <motion.img
                      key={albumArtUrl}
                      src={albumArtUrl}
                      alt=""
                      draggable={false}
                      initial={{ opacity: 0, scale: 1.1 }}
                      animate={{ opacity: 1, scale: 1.8 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.3 }}
                    />
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
        </SurfaceShape>
        <span className="winter-icicles" aria-hidden="true" />

        {showTimerProgressBar && (
          <NotchProgressBorder
            progress={timerProgressPercent}
            topRadius={isImpacted ? 0 : 18}
            flare={isImpacted ? 13 : 0}
            bottomRadius={isCalendarMode ? 28 : 18}
            paused={!isTimerRunning}
            finished={isTimerFinished}
            title={`${formatTimerTime(timerSeconds)} (${Math.round(timerProgressRatio * 100)}%)`}
          />
        )}

      </motion.div>
    </div>

    </div>
  );
}

function BluetoothIcon() {
  return <BluetoothLucide size={16} strokeWidth={2} />;
}

function SettingsIcon() {
  return <SettingsLucide size={16} strokeWidth={2} />;
}

function BrightnessIcon({ level }: { level: number }) {
  const rays = [[12, 2.5, 12, 5], [12, 19, 12, 21.5], [2.5, 12, 5, 12], [19, 12, 21.5, 12], [5.3, 5.3, 7, 7], [17, 17, 18.7, 18.7], [5.3, 18.7, 7, 17], [17, 7, 18.7, 5.3]];
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}>
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <g opacity={0.35 + (Math.min(100, Math.max(0, level)) / 100) * 0.65}>
        {rays.map(([x1, y1, x2, y2], i) => <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />)}
      </g>
    </svg>
  );
}

function MoonIcon() {
  return <Moon size={16} strokeWidth={2} />;
}

function DockIcon() {
  return <PanelBottom size={16} strokeWidth={2} />;
}

function NotchIcon() {
  return <PanelTop size={16} strokeWidth={2} />;
}

function BellIcon() {
  return <Bell size={16} strokeWidth={2} />;
}

function ReloadIcon() {
  return <RotateCw size={16} strokeWidth={2} />;
}

function BatterySaverIcon() {
  return <BatteryCharging size={16} strokeWidth={2} />;
}

export default App;

