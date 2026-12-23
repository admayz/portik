import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";

type AppLike = { name: string; path: string; executable?: string };

const norm = (s: string) => s.toLowerCase().replace(/\.exe$/, "").trim();
const exeOf = (app: AppLike) => norm(app.executable || app.path.split(/[\\/]/).pop() || "");
/** "WhatsApp" matches "WhatsApp Beta"; names shorter than 3 chars only match exactly. */
export const sameApp = (a: string, b: string) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))));

/** Unread counts from Windows notifications, keyed by sender name. Cleared when the app is opened from the dock. */
export function useToastBadges() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    // Portik's own cards (screenshots, streams, alerts) carry no AUMID and get no badge.
    const un = listen<{ app: string; aumid?: string }>("notification-toast", (e) => {
      if (!e.payload.aumid || !e.payload.app || localStorage.getItem("portik-focus") === "1") return;
      const k = norm(e.payload.app);
      setCounts((c) => ({ ...c, [k]: (c[k] ?? 0) + 1 }));
    });
    return () => { un.then((f) => f()); };
  }, []);
  const keysFor = (app: AppLike) => Object.keys(counts).filter((k) => sameApp(k, norm(app.name)) || sameApp(k, exeOf(app)));
  return {
    count: (app: AppLike) => keysFor(app).reduce((n, k) => n + counts[k], 0),
    clear: (app: AppLike) => {
      const ks = keysFor(app);
      if (ks.length) setCounts((c) => { const n = { ...c }; ks.forEach((k) => delete n[k]); return n; });
    },
  };
}

type Media = { source_id: string; position_ms: number; duration_ms: number; is_playing: boolean; has_media: boolean };

/** Playback progress (0..1) for the app that owns the current media session. */
export function useMediaProgress() {
  const [m, setM] = useState<(Media & { at: number }) | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const un = listen<Media>("media-update", (e) => setM(e.payload.has_media ? { ...e.payload, at: Date.now() } : null));
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => {
    if (!m?.is_playing) return;
    const id = setInterval(() => tick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [m?.is_playing]);
  return (app: AppLike): number | null => {
    if (!m || m.duration_ms <= 0) return null;
    const src = norm(m.source_id);
    const exe = exeOf(app);
    if (!exe || !(src.includes(exe) || sameApp(src, norm(app.name)))) return null;
    const pos = m.position_ms + (m.is_playing ? Date.now() - m.at : 0);
    return Math.min(1, Math.max(0, pos / m.duration_ms));
  };
}

type Session = { pid: number; process_path: string | null; volume: number };

/** Mouse wheel over a running app's icon changes that app's own volume. Returns the level briefly for the overlay. */
export function useWheelVolume() {
  const [flash, setFlash] = useState<{ key: string; v: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wheel = useRef({ key: "", acc: 0 });
  const last = useRef({ key: "", v: 0, at: 0 });
  const onWheel = async (key: string, app: AppLike, deltaY: number) => {
    // A touchpad sends dozens of small steps where a wheel sends one of 100.
    if (wheel.current.key !== key) wheel.current = { key, acc: 0 };
    wheel.current.acc += deltaY;
    const steps = Math.trunc(wheel.current.acc / 100);
    if (!steps) return;
    wheel.current.acc -= steps * 100;
    const sessions = await invoke<Session[]>("get_audio_sessions").catch(() => [] as Session[]);
    const exe = exeOf(app);
    const s = sessions.find((x) => x.process_path && (norm(x.process_path) === norm(app.path) || norm(x.process_path).endsWith("\\" + exe)));
    if (!s) return;
    // Mid-scroll the level just set counts: the sessions were read before it reached Windows.
    const from = last.current.key === key && Date.now() - last.current.at < 1000 ? last.current.v : s.volume;
    const v = Math.round(Math.min(1, Math.max(0, from - steps * 0.05)) * 100) / 100;
    last.current = { key, v, at: Date.now() };
    invoke("set_app_volume", { pid: s.pid, volume: v }).catch(() => { });
    setFlash({ key, v });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(null), 1200);
  };
  return { flash, onWheel };
}

/** Thin ring around the icon showing playback progress. */
export function MediaRing({ p }: { p: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg className="dock-media-ring" viewBox="0 0 48 48" aria-hidden>
      <circle cx="24" cy="24" r={r} className="track" />
      <circle cx="24" cy="24" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - p)} />
    </svg>
  );
}

export function VolumeFlash({ v }: { v: number }) {
  return (
    <span className="dock-vol-flash" aria-hidden>
      <i style={{ height: `${Math.round(v * 100)}%` }} />
    </span>
  );
}
