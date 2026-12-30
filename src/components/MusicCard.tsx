import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Music, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import "./MusicCard.css";

export interface MusicCardProps {
  title: string;
  artist: string;
  source?: string;
  artUrl?: string | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  /** Epoch ms at which `positionMs` was true; 0 means "when it arrived". */
  updatedAt: number;
  seekEnabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onArt?: () => void;
  /** Click on the song's name: brings up the player. */
  onTitle?: () => void;
  /** Small controls pinned to the top right (source switcher, next panel). */
  top?: ReactNode;
  /** Replaces the plain previous/next icons, e.g. with the notch's slide animation. */
  prevNode?: ReactNode;
  nextNode?: ReactNode;
  size?: "s" | "m" | "l";
  /** How often the progress bar moves, in ms. */
  tickMs?: number;
  children?: ReactNode;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The one music player design, used by the notch and by the desktop widget so the two always match. */
export function MusicCard(p: MusicCardProps) {
  const base = useRef(p.positionMs);
  const stamp = useRef(p.updatedAt || Date.now());
  const [, tick] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);

  useEffect(() => {
    base.current = p.positionMs;
    stamp.current = p.updatedAt || Date.now();
  }, [p.positionMs, p.updatedAt]);

  useEffect(() => {
    if (!p.playing) return;
    const t = setInterval(() => tick((n) => n + 1), p.tickMs ?? 500);
    return () => clearInterval(t);
  }, [p.playing, p.tickMs]);

  const live = Math.min(p.durationMs || Infinity, base.current + (p.playing ? Date.now() - stamp.current : 0));
  const shown = drag ?? live;
  const pct = p.durationMs > 0 ? Math.min(100, (shown / p.durationMs) * 100) : 0;

  const commit = () => {
    if (drag === null) return;
    base.current = drag;
    stamp.current = Date.now();
    invoke("media_seek", { positionMs: drag }).catch(() => { });
    setDrag(null);
  };

  const size = p.size ?? "m";
  const times = size !== "s" && p.durationMs > 0;
  return (
    <div className={`mc mc-${size}`}>
      <div className={`mc-art${p.onArt ? " click" : ""}`} onClick={p.onArt}>
        {p.artUrl ? <img src={p.artUrl} alt="" draggable={false} /> : <Music size={28} strokeWidth={1.6} />}
      </div>
      <div className="mc-top">
        <div className="mc-meta">
          {p.source && <span className="mc-src">{p.source}</span>}
          <b className="mc-title" title={p.title} style={p.onTitle ? { cursor: "pointer" } : undefined} onClick={p.onTitle ? (e) => { e.stopPropagation(); p.onTitle!(); } : undefined}>{p.title}</b>
          <span className="mc-artist">{p.artist}</span>
        </div>
        {p.top && <div className="mc-topright" onClick={(e) => e.stopPropagation()}>{p.top}</div>}
      </div>

      {p.durationMs > 0 && (
        <div className="mc-progress">
          <div className="mc-bar">
            <div className="mc-fill" style={{ width: `${pct}%` }} />
            <div className="mc-dot" style={{ left: `${pct}%` }} />
            {p.seekEnabled && (
              <input
                className="mc-seek"
                type="range"
                min={0}
                max={p.durationMs}
                step={100}
                value={shown}
                onChange={(e) => setDrag(Number(e.target.value))}
                onPointerUp={commit}
                onKeyUp={commit}
                onClick={(e) => e.stopPropagation()}
              />
            )}
          </div>
        </div>
      )}

      <div className="mc-ctl">
        {times && <span className="mc-time">{clock(shown)}</span>}
        <button className="mc-btn" onClick={(e) => { e.stopPropagation(); p.onPrev(); }} aria-label="Önceki">
          {p.prevNode ?? <SkipBack size={20} fill="currentColor" strokeWidth={2.4} strokeLinejoin="round" />}
        </button>
        <button className="mc-btn mc-play" onClick={(e) => { e.stopPropagation(); p.onToggle(); }} aria-label={p.playing ? "Duraklat" : "Oynat"}>
          {p.playing ? <Pause size={18} fill="currentColor" strokeWidth={1.5} strokeLinejoin="round" /> : <Play size={18} fill="currentColor" strokeWidth={1.5} strokeLinejoin="round" />}
        </button>
        <button className="mc-btn" onClick={(e) => { e.stopPropagation(); p.onNext(); }} aria-label="Sonraki">
          {p.nextNode ?? <SkipForward size={20} fill="currentColor" strokeWidth={2.4} strokeLinejoin="round" />}
        </button>
        {times && <span className="mc-time">{clock(p.durationMs)}</span>}
      </div>
      {p.children && <div className="mc-more">{p.children}</div>}
    </div>
  );
}
