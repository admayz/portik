import { useState } from 'react';
import { useAnimation, motion } from 'framer-motion';
import { SkipBack, SkipForward, ChevronRight, AudioLines, MicVocal, Languages } from 'lucide-react';
import { identifySong, useSongs } from './components/songId';
import { useT } from './i18n';
import { MediaSourceButton, type MediaSession } from "./components/MediaSourceButton";
import { invoke } from "@tauri-apps/api/core";
import { MusicCard } from "./components/MusicCard";
import { LyricLine, LyricsPanel, useLyrics, useLyricsTranslation } from "./components/ExtraPanels";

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

interface CompactMediaPlayerProps {
  mediaInfo: MediaInfo;
  albumArtUrl: string | null;
  albumArtKey: number;
  isPlaying: boolean;
  volume: number;
  volumeExpanded: boolean;
  onVolumeExpandedChange: (expanded: boolean) => void;
  onTogglePlayPause: () => void;
  onVolumeChange: (vol: number) => void;
  prevFront: ReturnType<typeof useAnimation>;
  prevBack: ReturnType<typeof useAnimation>;
  nextFront: ReturnType<typeof useAnimation>;
  nextBack: ReturnType<typeof useAnimation>;
  onAnimatePrev: () => void;
  onAnimateNext: () => void;
  onLayoutChange: (layout: 'classic' | 'compact') => void;
  sessions: MediaSession[];
  onNextPanel: (e: React.MouseEvent) => void;
  lyricsOpen: boolean;
  onLyricsOpen: (open: boolean) => void;
}

/** The notch's compact player: the shared MusicCard plus the notch's skip animation and panel buttons. */
export function CompactMediaPlayer({
  mediaInfo, albumArtUrl, isPlaying, onTogglePlayPause, prevFront, prevBack, nextFront, nextBack,
  onAnimatePrev, onAnimateNext, onLayoutChange, sessions, onNextPanel, lyricsOpen, onLyricsOpen,
}: CompactMediaPlayerProps) {
  const lyrics = useLyrics(mediaInfo.title, mediaInfo.artist, mediaInfo.duration_ms ?? 0);
  const at = { positionMs: mediaInfo.position_ms ?? 0, updatedAt: mediaInfo.position_updated_at ?? 0, playing: isPlaying };
  const t = useT();
  const side = lyricsOpen && !!lyrics;
  const [trOn, setTrOn] = useState(() => localStorage.getItem("portik-lyrics-tr") === "true");
  const tr = useLyricsTranslation(mediaInfo.title, mediaInfo.artist, lyrics, side && trOn);
  // While recognising (and just after a match) the small label over the title says so.
  const { songs, listening, message } = useSongs();
  const fresh = songs[0] && Date.now() - songs[0].at < 15_000 ? `${songs[0].title} · ${songs[0].artist}` : "";
  const source = (listening ? message : fresh || message) || (sessions.find((x) => x.active) ?? sessions[0])?.name;
  const slide = (front: ReturnType<typeof useAnimation>, back: ReturnType<typeof useAnimation>, icon: React.ReactNode) => (
    <div className="cmp-slide-wrap">
      <motion.div animate={back} className="cmp-slide-layer">{icon}</motion.div>
      <motion.div animate={front} className="cmp-slide-layer">{icon}</motion.div>
    </div>
  );
  return (
    <div className={`cmp-notch${side ? " cmp-with-lyrics" : ""}`}>
    <div className="cmp-main">
    <MusicCard
      title={mediaInfo.title}
      artist={mediaInfo.artist}
      source={source}
      artUrl={albumArtUrl}
      playing={isPlaying}
      positionMs={mediaInfo.position_ms ?? 0}
      durationMs={mediaInfo.duration_ms ?? 0}
      updatedAt={mediaInfo.position_updated_at ?? 0}
      seekEnabled={mediaInfo.seek_enabled ?? false}
      onPrev={onAnimatePrev}
      onNext={onAnimateNext}
      onToggle={onTogglePlayPause}
      onArt={() => onLayoutChange('classic')}
      onTitle={() => { invoke("open_media_source_app").catch(() => { }); }}
      prevNode={slide(prevFront, prevBack, <SkipBack size={22} fill="currentColor" strokeWidth={2.4} strokeLinejoin="round" />)}
      nextNode={slide(nextFront, nextBack, <SkipForward size={22} fill="currentColor" strokeWidth={2.4} strokeLinejoin="round" />)}
      top={
        <>
          <MediaSourceButton sessions={sessions} />
          {side && !!lyrics?.synced.length && (
            <button className={`music-calendar-btn${trOn ? " on" : ""}`} onClick={() => { localStorage.setItem("portik-lyrics-tr", String(!trOn)); setTrOn(!trOn); }} title="Sözleri Türkçeye çevir" aria-label="Sözleri çevir">
              <Languages size={15} strokeWidth={1.9} />
            </button>
          )}
          {lyrics && (
            <button className={`music-calendar-btn${side ? " on" : ""}`} onClick={() => onLyricsOpen(!lyricsOpen)} title={side ? "Sözleri kapat" : "Sözleri aç"} aria-label="Sözler">
              <MicVocal size={15} strokeWidth={1.9} />
            </button>
          )}
          <button className="music-calendar-btn" onClick={identifySong} title="Şarkıyı tanı" aria-label="Şarkıyı tanı">
            <AudioLines size={15} strokeWidth={1.9} />
          </button>
          <button className="music-calendar-btn" onClick={onNextPanel} title={t("music.nextPanel")} aria-label={t("music.nextPanel")}>
            <ChevronRight size={16} strokeWidth={1.75} />
          </button>
        </>
      }
    >
      {lyrics && !side && <LyricLine lyrics={lyrics} onClick={() => onLyricsOpen(true)} {...at} />}
    </MusicCard>
    </div>
    {side && (
      <div className="lyr-side" title="Sözleri kapat" onClick={(e) => { e.stopPropagation(); onLyricsOpen(false); }}>
        <LyricsPanel title={mediaInfo.title} artist={mediaInfo.artist} durationMs={mediaInfo.duration_ms ?? 0} tr={tr} {...at} />
      </div>
    )}
    </div>
  );
}
