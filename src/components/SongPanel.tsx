/** The "Dinle" button and the songs found so far; shown by the desktop widget and the dock's Tools popup. */
import { AudioLines, Music2, X } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { identifySong, removeSong, useSongs, type Song } from "./songId";
import "./SongPanel.css";

const search = (site: "spotify" | "ytmusic", s: Song) => {
  const q = encodeURIComponent(`${s.artist} ${s.title}`);
  openUrl(site === "ytmusic" ? `https://music.youtube.com/search?q=${q}` : `https://open.spotify.com/search/${q}`).catch(() => { });
};

const Spotify = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#1ed760" />
    <path d="M6.5 9.2c3.800-1.1 8-.7 11.200 1.100M7.200 12.400c3.100-.9 6.500-.5 9.100 1M7.900 15.4c2.500-.7 5-.4 7.100.8" fill="none" stroke="#000" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);
const YouTubeMusic = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#ff0033" />
    <circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff" strokeWidth="1.3" />
    <path d="M10 8.8 15.200 12 10 15.2z" fill="#fff" />
  </svg>
);

function Cover({ url }: { url: string | null }) {
  return <i className="sg-cover"><Music2 size={15} />{url && <img src={url} alt="" onError={(e) => e.currentTarget.remove()} />}</i>;
}

export function SongPanel() {
  const { songs, listening, message } = useSongs();
  return (
    <div className="sg">
      <button className="sg-listen" onClick={identifySong} disabled={listening}>
        <AudioLines size={18} />{listening ? "Dinliyorum…" : "Dinle"}
      </button>
      {message && !listening && <span className="sg-note">{message}</span>}
      <div className="sg-list">
        {songs.map((s) => (
          <div key={s.at} className="sg-row">
            <Cover url={s.cover} />
            <span title={`${s.title} - ${s.artist}`}><b>{s.title}</b><em>{s.artist}</em></span>
            <button onClick={() => search("spotify", s)} title="Spotify'da ara" aria-label="Spotify'da ara"><Spotify /></button>
            <button onClick={() => search("ytmusic", s)} title="YouTube Music'te ara" aria-label="YouTube Music'te ara"><YouTubeMusic /></button>
            <button className="sg-remove" onClick={() => removeSong(s.at)} title="Listeden kaldır" aria-label="Listeden kaldır"><X size={15} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
