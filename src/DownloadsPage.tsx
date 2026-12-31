import "./uiEnglish";
/** Downloads window (Alt+Shift+I). The engine does the work; this lists it, shows its details and adds to it. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { EngineSetup, useEngine } from "./components/EngineSetup";
import { FileTile } from "./components/FileTile";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { windowAcrylic } from "./windowAcrylic";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ChevronDown, ChevronUp, Download, ExternalLink, FileUp, Film, Lock, ScanSearch, Folder, Music, Pause, Play, Plug, Plus, SlidersHorizontal, X } from "lucide-react";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./DownloadsPage.css";

const appWindow = getCurrentWebviewWindow();

type Item = {
  startAt?: string;
  gid: string;
  status: "active" | "waiting" | "paused" | "complete" | "error" | "removed" | "ask" | "found" | "after";
  video?: boolean;
  /** Place in the line of held downloads (1 starts first). */
  queued?: number;
  totalLength: string;
  completedLength: string;
  downloadSpeed: string;
  files: { path: string; uris: { uri: string }[] }[];
  bittorrent?: { info?: { name?: string } };
  errorMessage?: string;
};
type Details = {
  video?: boolean;
  url?: string;
  status?: { connections?: string; dir?: string; infoHash?: string; numSeeders?: string; files?: { path: string; length?: string; completedLength?: string; selected?: string; uris?: { uri: string }[] }[] };
  peers?: { cc?: string | null; ip: string; down: number; up: number; pct: number; seeder: boolean }[];
  servers?: { servers: { uri: string; currentUri: string; downloadSpeed: string }[] }[];
  option?: Record<string, string>;
  segments?: { size: number; list: Seg[] } | null;
  label?: string;
  streams?: { size: number; list: Seg[] }[];
};
type TorrentFile = { index: number; path: string; length: number };
type TorrentData = { name: string; files: TorrentFile[]; base64?: string; magnet?: string };
type Seg = { start: number; cursor: number; end: number };
type Choice = { format: string; label: string; size: number | null; approx: boolean; height: number | null };
type Info = { list?: string; title: string; choices: Choice[]; subtitles?: { code: string; name: string; automatic: boolean }[] };

const regions = new Intl.DisplayNames(["tr"], { type: "region" });
const country = (cc: string) => regions.of(cc) ?? cc;
// Flag pictures (flag-icons, MIT): Windows draws no flag emoji. Each stays its own file, fetched only when shown.
const flags = import.meta.glob<string>("../node_modules/flag-icons/flags/4x3/*.svg", { eager: true, query: "?url&no-inline", import: "default" });
/** A country's flag (its two letters if there is no picture), named on hover. */
const Cc = ({ cc }: { cc?: string | null }) => {
  if (!cc) return null;
  const src = flags[`../node_modules/flag-icons/flags/4x3/${cc.toLowerCase()}.svg`];
  const title = `${country(cc)} · IP Geolocation by DB-IP`;
  return src ? <img className="dl-flag" src={src} alt={cc} title={title} /> : <i className="dl-cc" title={title}>{cc}</i>;
};

const size = (n: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = n > 0 ? Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024))) : 0;
  return `${(n / 1024 ** i).toFixed(i < 2 ? 0 : 1)} ${units[i]}`;
};
const left = (seconds: number) =>
  seconds < 60 ? `${Math.ceil(seconds)} sn` : seconds < 3600 ? `${Math.round(seconds / 60)} dk` : `${Math.floor(seconds / 3600)} sa ${Math.round((seconds % 3600) / 60)} dk`;
const address = (d: Item) => d.files?.[0]?.uris?.[0]?.uri || "";
const name = (d: Item) =>
  d.bittorrent?.info?.name || d.files?.[0]?.path.split(/[\\/]/).pop() || address(d) || "İndirme";
const host = (u: string) => { try { return new URL(u).host; } catch { return ""; } };
const STATUS: Record<string, string> = { active: "İndiriliyor", waiting: "Sırada", paused: "Duraklatıldı", complete: "Tamamlandı", error: "Hata", removed: "Kaldırıldı" };

function summary(d: Item) {
  const total = Number(d.totalLength), done = Number(d.completedLength), speed = Number(d.downloadSpeed);
  if (d.status === "complete") return `Bitti · ${size(total)}`;
  if (d.status === "error") return d.errorMessage || "İndirilemedi";
  const amount = total ? `${size(done)} / ${size(total)}` : size(done);
  if (d.queued) return `Sırada ${d.queued}. · ${amount}`;
  if (d.status === "paused") return `Duraklatıldı · ${amount}`;
  if (d.status === "waiting") return `Sırada · ${amount}`;
  return `${amount} · ${size(speed)}/sn${speed && total ? ` · ${left((total - done) / speed)}` : ""}`;
}

/** Quality, sound or MP3: what the page offers, asked before anything is downloaded. */
function VideoPicker({ url, onDone }: { url: string; onDone: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [audio, setAudio] = useState(false);
  const [container, setContainer] = useState<"mp4" | "mkv">("mp4");
  const [subs, setSubs] = useState<string[]>([]);
  const [chapters, setChapters] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => setSlow(true), 6000);
    invoke<Info>("downloads_video_info", { url }).then((i) => live && setInfo(i)).catch((e) => live && setError(String(e)));
    return () => { live = false; window.clearTimeout(timer); };
  }, [url]);
  // A list of videos gets its own card.
  if (info?.list !== undefined) return <PlaylistPicker url={url} onDone={onDone} />;
  const isAudio = (c: Choice) => /^audio only/i.test(c.label);
  const shown = info?.choices.filter((c) => isAudio(c) === audio) ?? [];
  const label = (c: Choice) => c.label.replace(/^Audio only/i, "Yalnız ses").replace(/^Most compatible/i, "En uyumlu").replace(/ · /g, " · ");
  const start = (format: string, quality: string) => {
    invoke("downloads_video_start", { url, format, container: audio ? null : container, title: info?.title, label: quality, subs: audio ? null : subs.join(","), chapters });
    onDone();
  };
  const cancel = () => { invoke("downloads_video_cancel", { url }); onDone(); };
  return (
    <div className="dl-ask">
      <div className="dl-ask-head">
        <Film size={16} />
        <div><b>{info?.title ?? "Video aranıyor…"}</b><span>{host(url)}</span></div>
        <button onClick={cancel} title="Vazgeç" aria-label="Vazgeç"><X size={15} /></button>
      </div>
      {error && <p className="dl-error">{error}</p>}
      {slow && !info && !error && <p className="dl-empty">İlk videoda gereken araçlar indirilir, bu biraz sürebilir.</p>}
      {info && (
        <>
          <div className="dl-seg">
            <button className={!audio ? "on" : ""} onClick={() => setAudio(false)}><Film size={13} /> Video</button>
            <button className={audio ? "on" : ""} onClick={() => setAudio(true)}><Music size={13} /> Ses (MP3…)</button>
            {!audio && (
              <span className="dl-box">
                <button className={container === "mp4" ? "on" : ""} onClick={() => setContainer("mp4")}>MP4</button>
                <button className={container === "mkv" ? "on" : ""} onClick={() => setContainer("mkv")}>MKV</button>
              </span>
            )}
          </div>
          <div className="dl-extra">
            {!audio && !!info.subtitles?.length && (
              <div><span>Altyazı</span>
                <div className="dl-kinds">{info.subtitles.slice(0, 24).map((x) => <button key={x.code} className={subs.includes(x.code) ? "on" : ""} onClick={() => setSubs((v) => (v.includes(x.code) ? v.filter((c) => c !== x.code) : [...v, x.code]))}>{x.name}{x.automatic ? " (otomatik)" : ""}</button>)}</div>
              </div>
            )}
            <label><span>Bölümlere ayır (her bölüm ayrı dosya)</span><Switch on={chapters} onClick={() => setChapters((v) => !v)} label="Bölümlere ayır" /></label>
          </div>
          <div className="dl-choices">
            {shown.map((c, i) => (
              <button key={c.format} className={i === 0 ? "best" : ""} onClick={() => start(c.format, label(c))}>
                <span>{label(c)}</span>
                <em>{c.size ? `${c.approx ? "≈ " : ""}${size(c.size)}` : ""}</em>
              </button>
            ))}
            {shown.length === 0 && <p className="dl-empty">Bu sayfada seçenek yok</p>}
          </div>
        </>
      )}
    </div>
  );
}

const LIMITS = [0, 1, 2, 5, 10, 20];
/** Where each connection started and how far it has got: a bar of the whole file, and a row per connection. */
const QUALITIES: [string, string][] = [["1080", "1080p"], ["720", "720p"], ["480", "480p"], ["mp3", "Ses (MP3)"]];
function PlaylistPicker({ url, onDone }: { url: string; onDone: () => void }) {
  const [list, setList] = useState<{ title: string; entries: { title: string | null; url: string }[] } | null>(null);
  const [error, setError] = useState("");
  const [quality, setQuality] = useState("1080");
  const [off, setOff] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    invoke<NonNullable<typeof list>>("downloads_playlist", { url }).then((l) => live && setList(l)).catch((e) => live && setError(String(e)));
    return () => { live = false; };
  }, [url]);
  const chosen = list?.entries.filter((e) => !off.includes(e.url)) ?? [];
  const cancel = () => { invoke("downloads_video_cancel", { url }); onDone(); };
  const start = async () => {
    const audio = quality === "mp3";
    const format = audio ? "mp3:0" : `bv*[height<=${quality}]+ba/b[height<=${quality}]`;
    for (const e of chosen) {
      await invoke("downloads_video_start", { url: e.url, format, container: audio ? null : "mp4", title: e.title, label: audio ? "Yalnız ses MP3" : `${quality}p MP4`, folder: list?.title });
    }
    cancel();
  };
  return (
    <div className="dl-ask">
      <div className="dl-ask-head">
        <Film size={16} />
        <div><b>{list?.title ?? "Liste okunuyor…"}</b><span>{list ? `${chosen.length} / ${list.entries.length} video` : host(url)}</span></div>
        <button onClick={cancel} title="Vazgeç" aria-label="Vazgeç"><X size={15} /></button>
      </div>
      {error && <p className="dl-error">{error}</p>}
      {list && (
        <>
          <div className="dl-seg">{QUALITIES.map(([v, l]) => <button key={v} className={quality === v ? "on" : ""} onClick={() => setQuality(v)}>{l}</button>)}</div>
          <div className="dl-list-pick">
            {list.entries.map((e) => <label key={e.url}><input type="checkbox" checked={!off.includes(e.url)} onChange={() => setOff((o) => (o.includes(e.url) ? o.filter((u) => u !== e.url) : [...o, e.url]))} /><span>{e.title ?? e.url}</span></label>)}
          </div>
          <div className="dl-gallery">
            <button onClick={() => setOff(off.length ? [] : list.entries.map((e) => e.url))}>{off.length ? "Hepsini seç" : "Hiçbirini seçme"}</button>
            <button className="go" disabled={!chosen.length} onClick={start}>{chosen.length} videoyu indir</button>
          </div>
        </>
      )}
    </div>
  );
}

function Parts({ size: whole, list, title }: { size: number; list: Seg[]; title?: string }) {
  if (!list?.length || !whole) return null;
  return (
    <div className="dl-parts">
      <span>{title ?? "Bağlantılara göre ilerleme"}</span>
      <div className="dl-bar">
        {list.map((g, i) => <i key={i} style={{ left: `${(g.start * 100) / whole}%`, width: `${((g.cursor - g.start) * 100) / whole}%` }} />)}
        {list.slice(1).map((g, i) => <b key={i} style={{ left: `${(g.start * 100) / whole}%` }} />)}
      </div>
      <table>
        <thead><tr><th>#</th><th>İndirilen</th><th>Durum</th></tr></thead>
        <tbody>
          {list.map((g, i) => <tr key={i}><td>{i + 1}</td><td>{size(g.cursor - g.start)}</td><td>{g.cursor >= g.end ? "Bitti" : "Veri alınıyor…"}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** A name for a download that has not finished. */
function Rename({ d, onError }: { d: Item; onError: (e: string) => void }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const go = () => { if (text.trim()) invoke("downloads_rename", { gid: d.gid, name: text }).then(() => { setDone(true); setText(""); }).catch((e) => onError(String(e))); };
  return (
    <form className="dl-rename" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <span>Yeniden adlandır</span>
      <input value={text} onChange={(e) => { setText(e.target.value); setDone(false); }} placeholder={name(d)} spellCheck={false} />
      <button type="submit" disabled={!text.trim()}>{done ? "Tamam" : "Onayla"}</button>
      {done && <em>İndirme bitince bu adla kaydedilir</em>}
    </form>
  );
}
/** The details of one download (like a download manager's properties box), live while it is open. */
function More({ d, onError }: { d: Item; onError: (e: string) => void }) {
  const [more, setMore] = useState<Details | null>(null);
  const [server, setServer] = useState<{ ms: number; cc: string | null } | null>(null);
  const target = more?.url || address(d);
  useEffect(() => { if (target) invoke<{ ms: number; cc: string | null } | null>("downloads_ping", { url: target }).then(setServer).catch(() => { }); }, [target]);
  useEffect(() => {
    if (d.status === "complete" || d.status === "error") { invoke<Details>("downloads_details", { gid: d.gid }).then(setMore).catch(() => { }); return; }
    let live = true;
    const tick = () => invoke<Details>("downloads_details", { gid: d.gid }).then((m) => live && setMore(m)).catch(() => { });
    tick();
    const t = setInterval(tick, 1000);
    return () => { live = false; clearInterval(t); };
  }, [d.gid, d.status]);
  const total = Number(d.totalLength), done = Number(d.completedLength), speed = Number(d.downloadSpeed);
  const url = more?.url || address(d);
  const conns = more?.servers?.flatMap((f) => f.servers) ?? [];
  const segs = more?.segments?.list ?? [];
  const whole = more?.segments?.size || total;
  const peak = Math.max(1, ...conns.map((c) => Number(c.downloadSpeed)));
  const limit = Math.round(Number(more?.option?.["max-download-limit"] ?? 0) / 1048576);
  const torrent = !!more?.status?.infoHash;
  const row = (k: string, v: string) => v ? <><dt>{k}</dt><dd title={v}>{v}</dd></> : null;
  return (
    <div className="dl-more">
      <dl>
        {row("Durum", STATUS[d.status] ?? d.status)}
        {row("Dosya boyutu", total ? size(total) : "")}
        {row("İndirilen", total ? `${size(done)} (%${((done * 100) / total).toFixed(1)})` : size(done))}
        {row("Hız", d.status === "active" ? `${size(speed)}/sn` : "")}
        {row("Kalan süre", d.status === "active" && speed && total ? left((total - done) / speed) : "")}
        {row("Sunucu", host(url) + (server ? ` · yaklaşık ${server.ms} ms (${server.ms < 60 ? "yakın" : server.ms < 150 ? "orta" : "uzak"})` : ""))}
        {server?.cc && <><dt>Ülke</dt><dd title="IP Geolocation by DB-IP"><Cc cc={server.cc} /> {country(server.cc)}</dd></>}
        {row("Devam edilebilir", segs.length > 0 ? "Evet" : "")}
        {row("Adres", url)}
        {row("Kalite", more?.label ?? "")}
        {row("Konum", more?.status?.dir?.replace(/\//g, "\\") ?? "")}
        {row(torrent ? "Eşler" : "Bağlantı", more?.status?.connections && d.status === "active" ? (torrent ? `${more.status.connections} bağlantı · ${more.status.numSeeders ?? 0} tohumlayıcı` : `${more.status.connections} parça`) : "")}
      </dl>
      {torrent && <TorrentView more={more!} active={d.status === "active"} />}
      {!d.video && d.status !== "complete" && d.status !== "error" && <Later d={d} onError={onError} />}
      {d.status === "complete" && !torrent && d.files?.[0]?.path && <Check path={d.files[0].path} onError={onError} />}
      {d.status === "active" && !d.video && !torrent && <Parts size={whole} list={segs} />}
      {d.status === "active" && d.video && more?.streams?.map((s, i) => <Parts key={i} size={s.size} list={s.list} title={more.streams!.length > 1 ? `${i + 1}. akış` : undefined} />)}
      {d.status === "active" && !d.video && !torrent && segs.length === 0 && conns.length > 1 && (
        <div className="dl-conns" title="Her çubuk bir bağlantı; yükseklik hızı gösterir">
          {conns.map((c, i) => <i key={i} style={{ height: `${Math.max(8, (Number(c.downloadSpeed) * 100) / peak)}%` }} />)}
        </div>
      )}
      {!d.video && !torrent && d.status !== "complete" && d.status !== "error" && <Rename d={d} onError={onError} />}
      {!d.video && d.status !== "complete" && d.status !== "error" && (
        <div className="dl-limit"><span>Bu indirmenin hızı</span>
          {LIMITS.map((m) => (
            <button key={m} className={limit === m ? "on" : ""} onClick={() => invoke("downloads_limit", { gid: d.gid, limitKb: m * 1024 }).then(() => setMore((x) => x && { ...x, option: { ...x.option, "max-download-limit": String(m * 1048576) } })).catch((e) => onError(String(e)))}>
              {m === 0 ? "Sınırsız" : `${m} MB/sn`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** For one download not yet finished: watch what has arrived, or start it at a time of its own. */
function Later({ d, onError }: { d: Item; onError: (e: string) => void }) {
  const [at, setAt] = useState(d.startAt ?? "");
  const video = /\.(mp4|mkv|webm|avi|mov|m4v|ts)$/i.test(d.files?.[0]?.path ?? "");
  // Applied with the button: each key press in the box would otherwise pause and re-time it.
  const apply = () => invoke("downloads_start_at", { gid: d.gid, at }).catch((e) => onError(String(e)));
  return (
    <div className="dl-later">
      {video && d.status === "active" && <div className="dl-gallery"><button onClick={() => invoke("downloads_preview", { gid: d.gid }).catch((e) => onError(String(e)))}>İnerken izle (baş kısmı)</button></div>}
      <div><span>Saatinde başlat</span><TimeField value={at} onPick={setAt} clearable />{at !== (d.startAt ?? "") && <span className="dl-gallery"><button className="go" onClick={apply}>{at ? "Kur" : "Saati kaldır"}</button></span>}</div>
    </div>
  );
}

/** A finished file's SHA-256: to compare with the site's, or to look up on VirusTotal (only the code leaves the computer). */
function Check({ path, onError }: { path: string; onError: (e: string) => void }) {
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState(false);
  const [want, setWant] = useState("");
  const wanted = want.trim().toLowerCase();
  const [verdict, setVerdict] = useState("");
  useEffect(() => { if (hash) invoke<boolean>("downloads_vt_has_key").then(async (k) => { if (k) setVerdict(await invoke<string>("downloads_vt", { hash })); }).catch((e) => setVerdict(String(e))); }, [hash]);
  if (!hash) {
    return <div className="dl-gallery"><button disabled={busy} onClick={() => { setBusy(true); invoke<string>("downloads_hash", { path }).then(setHash).catch((e) => onError(String(e))).finally(() => setBusy(false)); }}>{busy ? "Hesaplanıyor…" : "Doğrula / VirusTotal"}</button></div>;
  }
  return (
    <div className="dl-check">
      <code title="SHA-256">{hash}</code>
      <input value={want} onChange={(e) => setWant(e.target.value)} placeholder="Sitedeki SHA-256 kodunu yapıştır" spellCheck={false} />
      {wanted && <b className={wanted === hash ? "ok" : "bad"}>{wanted === hash ? "Eşleşiyor" : "Eşleşmiyor"}</b>}
      {verdict && <b className={verdict.startsWith("Temiz") ? "ok" : "bad"}>{verdict}</b>}
      <div className="dl-gallery">
        <button className="go" onClick={() => openUrl(`https://www.virustotal.com/gui/file/${hash}`).catch((e) => onError(String(e)))}>VirusTotal'da ara</button>
      </div>
    </div>
  );
}

/** What a torrent is made of: its files with their progress, and the peers it is coming from. */
function TorrentView({ more, active }: { more: Details; active: boolean }) {
  const files = (more.status?.files ?? []).filter((f) => f.selected !== "false");
  const peers = more.peers ?? [];
  return (
    <>
      {files.length > 1 && (
        <div className="dl-parts">
          <span>Dosyalar</span>
          <table>
            <thead><tr><th>Dosya</th><th>Boyut</th><th>İlerleme</th></tr></thead>
            <tbody>{files.slice(0, 50).map((f, i) => {
              const len = Number(f.length), done = Number(f.completedLength);
              return <tr key={i}><td title={f.path}>{f.path.split(/[\\/]/).pop()}</td><td>{size(len)}</td><td>{len ? `%${Math.floor((done * 100) / len)}` : "-"}</td></tr>;
            })}</tbody>
          </table>
        </div>
      )}
      {active && peers.length > 0 && (
        <div className="dl-parts">
          <span>Bağlı eşler (parçalar bunlardan gelir)</span>
          <table>
            <thead><tr><th>Adres</th><th>İndirme</th><th>Sahip olduğu</th></tr></thead>
            <tbody>{peers.map((p, i) => <tr key={i}><td><Cc cc={p.cc} />{p.ip}{p.seeder ? " ·  tohum" : ""}</td><td>{p.down ? `${size(p.down)}/sn` : "-"}</td><td>%{Math.floor(p.pct)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Chooses which files of a .torrent to take before it starts. */
function TorrentPicker({ data, onBack, onAdded }: { data: TorrentData; onBack: () => void; onAdded: () => void }) {
  const [picked, setPicked] = useState<Set<number>>(new Set(data.files.map((f) => f.index)));
  const [error, setError] = useState("");
  const chosen = data.files.filter((f) => picked.has(f.index));
  const flip = (ids: number[], on: boolean) => setPicked((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  const start = () => invoke("downloads_add", { url: data.magnet ?? "", torrent: data.base64, select: chosen.length === data.files.length ? null : chosen.map((f) => f.index).join(",") }).then(() => { onAdded(); onBack(); }).catch((e) => setError(String(e)));
  return (
    <div className="dl-browser dl-grab">
      <button className="dl-back" onClick={onBack}>← Listeye dön</button>
      <div className="dl-tname"><b>{data.name}</b><small>{data.files.length} dosya · {size(data.files.reduce((s, f) => s + f.length, 0))}</small></div>
      {error && <p className="dl-error">{error}</p>}
      <div className="dl-found">
        {data.files.map((f) => (
          <label key={f.index} className={picked.has(f.index) ? "on" : ""}>
            <input type="checkbox" checked={picked.has(f.index)} onChange={(e) => flip([f.index], e.target.checked)} />
            <span className="dl-tick" />
            <div><b title={f.path}>{f.path}</b></div>
            <em>{size(f.length)}</em>
          </label>
        ))}
      </div>
      <div className="dl-grabbar">
        <button onClick={() => flip(data.files.map((f) => f.index), chosen.length !== data.files.length)}>{chosen.length === data.files.length ? "Seçimi kaldır" : "Hepsini seç"}</button>
        <button className="go" disabled={!chosen.length} onClick={start}><Download size={14} />{chosen.length} dosya · {size(chosen.reduce((s, f) => s + f.length, 0))} indir</button>
      </div>
    </div>
  );
}

type QueueCfg = { concurrent: number; enabled: boolean; start: string; stop: string; after: string; wake: boolean };
/** The queue: how many run at once, a daily start and stop time, and what to do when everything is done. */
function QueueSettings({ onError }: { onError: (e: string) => void }) {
  const [q, setQ] = useState<QueueCfg | null>(null);
  useEffect(() => { invoke<QueueCfg>("downloads_queue").then(setQ); }, []);
  if (!q) return null;
  const save = (next: QueueCfg) => { setQ(next); invoke("downloads_queue_set", { queue: next }).catch((e) => onError(String(e))); };
  const run = (on: boolean) => invoke("downloads_queue_run", { on }).catch((e) => onError(String(e)));
  return (
    <>
      <Pref name="Aynı anda" hint="En fazla kaç indirme birlikte sürer (1–16)">
        <Num value={q.concurrent} min={1} max={16} onPick={(n) => save({ ...q, concurrent: n })} />
      </Pref>
      <Pref name="Zamanlayıcı" hint="Belirli saatlerde indir">
        <Switch on={q.enabled} onClick={() => save({ ...q, enabled: !q.enabled })} label="Zamanlayıcı" />
      </Pref>
      {q.enabled && (
        <div className="dl-sub">
          <label>Başlangıç <TimeField value={q.start} onPick={(v) => v && save({ ...q, start: v })} /></label>
          <label>Bitiş <TimeField value={q.stop} clearable onPick={(v) => save({ ...q, stop: v })} /></label>
          <label>Uyandır <Switch on={q.wake} onClick={() => save({ ...q, wake: !q.wake })} label="Bilgisayarı uyandır" /></label>
        </div>
      )}
      <Pref name="Hepsi bitince">
        <Seg value={q.after} options={[["none", "Bir şey yapma"], ["sleep", "Uyku"], ["shutdown", "Kapat"]]} onPick={(k) => save({ ...q, after: k })} />
      </Pref>
      <div className="dl-runall"><button onClick={() => run(true)}><Play size={13} />Hepsini başlat</button><button onClick={() => run(false)}><Pause size={13} />Hepsini durdur</button></div>
    </>
  );
}

/** Parts per download and a speed ceiling for all downloads. */
/** One setting: name (and a hint) on the left, its control on the right. */
function Pref({ name, hint, children }: { name: string; hint?: string; children: React.ReactNode }) {
  return <div className="dl-pref"><div><b>{name}</b>{hint && <small>{hint}</small>}</div>{children}</div>;
}
/** A row of choices in one pill track. */
function Seg<T extends string | number>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return <div className="dl-seg">{options.map(([v, label]) => <button key={String(v)} className={value === v ? "on" : ""} onClick={() => onPick(v)}>{label}</button>)}</div>;
}
function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <span className="dl-sw">
      <em>{on ? "Açık" : "Kapalı"}</em>
      <button className={`dl-switch${on ? " on" : ""}`} onClick={onClick} role="switch" aria-checked={on} aria-label={label}><i /></button>
    </span>
  );
}
type Found = { url: string; name: string; kind: string };
/** Links to other sites: opened in the browser, not downloaded. */
const OPEN = "dış bağlantı";
/** Link grabber: scans a page (or a pasted text) for files and lets the person pick which ones to download. */
function Grabber({ onBack, onAdded }: { onBack: () => void; onAdded: () => void }) {
  const [input, setInput] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState("hepsi");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scan = () => {
    if (!input.trim() || busy) return;
    setBusy(true); setError(""); setFound(null);
    invoke<Found[]>("downloads_grab", { input })
      .then((r) => { r = [...r.filter((f) => f.kind === "torrent" || f.kind === OPEN), ...r.filter((f) => f.kind !== "torrent" && f.kind !== OPEN)]; setFound(r); setKind("hepsi"); setPicked(new Set(r.filter((f) => f.kind !== OPEN).map((f) => f.url))); })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };
  const kinds = found ? Object.entries(found.reduce<Record<string, number>>((m, f) => ({ ...m, [f.kind]: (m[f.kind] ?? 0) + 1 }), {})) : [];
  const shown = found?.filter((f) => kind === "hepsi" || f.kind === kind) ?? [];
  const chosen = shown.filter((f) => picked.has(f.url) && f.kind !== OPEN);
  const pickable = shown.filter((f) => f.kind !== OPEN);
  const flip = (urls: string[], on: boolean) => setPicked((p) => { const n = new Set(p); urls.forEach((u) => (on ? n.add(u) : n.delete(u))); return n; });
  const start = async () => {
    setBusy(true);
    let failed = 0;
    for (const f of chosen) await invoke("downloads_add", { url: f.url }).catch(() => failed++);
    setBusy(false);
    if (failed) setError(`${failed} bağlantı eklenemedi`); else onBack();
    onAdded();
  };
  return (
    <div className="dl-browser dl-grab">
      <button className="dl-back" onClick={onBack}>← Listeye dön</button>
      <form className="dl-add" onSubmit={(e) => { e.preventDefault(); scan(); }}>
        <input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="Sayfa adresi yapıştır ya da bağlantıları içeren metin" spellCheck={false} />
        <button type="submit" disabled={busy} title="Tara" aria-label="Tara"><ScanSearch size={16} /></button>
      </form>
      <div className="dl-gallery">
        <button disabled={!input.trim().startsWith("http")} onClick={() => invoke("downloads_gallery", { url: input.trim() }).then(() => { onAdded(); onBack(); }).catch((e) => setError(String(e)))}>Resim galerisi olarak indir</button>
        {error === "gallery-dl kurulu değil" && <button className="go" disabled={busy} onClick={() => { setBusy(true); invoke("downloads_gallery_install").then(() => setError("")).catch((e) => setError(String(e))).finally(() => setBusy(false)); }}>{busy ? "Kuruluyor…" : "gallery-dl'i indir ve kur"}</button>}
      </div>
      {busy && !found && <p className="dl-note">Çalışıyor…</p>}
      {error && <p className="dl-error">{error}</p>}
      {found && (
        <>
          <div className="dl-kinds">
            {[["hepsi", found.length] as [string, number], ...kinds].map(([k, n]) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k === "hepsi" ? "Hepsi" : k[0].toUpperCase() + k.slice(1)} <small>{n}</small></button>)}
          </div>
          <div className="dl-found">
            {shown.map((f) => f.kind === OPEN ? (
              <button key={f.url} className="dl-ext" onClick={() => openUrl(f.url)} title={f.url}>
                <div><b>{f.name}</b><small>{new URL(f.url).host}</small></div><ExternalLink size={14} />
              </button>
            ) : (
              <label key={f.url} className={picked.has(f.url) ? "on" : ""}>
                <input type="checkbox" checked={picked.has(f.url)} onChange={(e) => flip([f.url], e.target.checked)} />
                <span className="dl-tick" />
                <div><b title={f.name}>{f.name}</b><small title={f.url}>{f.url.startsWith("magnet:") ? "magnet bağlantısı" : new URL(f.url).host}</small></div>
                <em>{f.kind}</em>
              </label>
            ))}
          </div>
          <div className="dl-grabbar">
            <button onClick={() => flip(pickable.map((f) => f.url), chosen.length !== pickable.length)}>{chosen.length === pickable.length ? "Seçimi kaldır" : "Hepsini seç"}</button>
            <button className="go" disabled={!chosen.length || busy} onClick={start}><Download size={14} />{chosen.length} dosyayı indir</button>
          </div>
        </>
      )}
    </div>
  );
}

type Prefs = { categories: boolean; rules: { host: string; split: number; limit: number }[]; clipboard: boolean; extract: boolean; proxy: string };
/** Folders by type, rules per site, statistics and the engine's own window. */
function Extras({ onError }: { onError: (e: string) => void }) {
  const [p, setP] = useState<Prefs | null>(null);
  const [stats, setStats] = useState<{ count: number; bytes: number }[]>([]);
  const [host, setHost] = useState("");
  useEffect(() => { invoke<Prefs>("downloads_prefs").then(setP); invoke<{ count: number; bytes: number }[]>("downloads_stats").then(setStats); }, []);
  if (!p) return null;
  const save = (next: Prefs) => { setP(next); invoke("downloads_prefs_set", { prefs: next }).catch((e) => onError(String(e))); };
  const rule = (i: number, change: Partial<Prefs["rules"][number]>) => save({ ...p, rules: p.rules.map((r, k) => (k === i ? { ...r, ...change } : r)) });
  return (
    <>
      <Pref name="Kopyalanan bağlantıyı yakala" hint="Dosya, video ya da magnet kopyalayınca pencerede bekler (pano geçmişi açıkken)">
        <Switch on={p.clipboard} onClick={() => save({ ...p, clipboard: !p.clipboard })} label="Kopyalanan bağlantıyı yakala" />
      </Pref>
      <Pref name="Arşivleri otomatik aç" hint="İnen ZIP, RAR, 7z yanındaki yeni klasöre açılır; arşiv durur">
        <Switch on={p.extract} onClick={() => save({ ...p, extract: !p.extract })} label="Arşivleri otomatik aç" />
      </Pref>
      <Pref name="Proxy" hint="HTTP proxy, host:port. Boşsa doğrudan. Torrent'e uygulanmaz">
        <form className="dl-rule-add" onSubmit={(e) => { e.preventDefault(); save(p); }}>
          <input value={p.proxy ?? ""} onChange={(e) => setP({ ...p, proxy: e.target.value })} onBlur={() => save(p)} placeholder="yok" spellCheck={false} />
        </form>
      </Pref>
      <Pref name="Türüne göre klasörle" hint="Video, Müzik, Resimler, Arşivler, Belgeler, Programlar">
        <Switch on={p.categories} onClick={() => save({ ...p, categories: !p.categories })} label="Türüne göre klasörle" />
      </Pref>
      <Pref name="Siteye özel kurallar" hint="Parça sayısı ve hız sınırı (MB/sn, 0 sınırsız)">
        <form className="dl-rule-add" onSubmit={(e) => { e.preventDefault(); const h = host.trim().replace(/^https?:\/\//, "").split("/")[0]; if (h) save({ ...p, rules: [...p.rules, { host: h, split: 4, limit: 0 }] }); setHost(""); }}>
          <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="ornek.com" spellCheck={false} />
          <button type="submit" aria-label="Kural ekle"><Plus size={14} /></button>
        </form>
      </Pref>
      {p.rules.map((r, i) => (
        <div className="dl-rule" key={r.host + i}>
          <b title={r.host}>{r.host}</b>
          <Num value={r.split} min={1} max={16} unit="parça" onPick={(n) => rule(i, { split: n })} />
          <Num value={r.limit} min={0} max={1000} unit="MB/sn" onPick={(n) => rule(i, { limit: n })} />
          <button onClick={() => save({ ...p, rules: p.rules.filter((_, k) => k !== i) })} aria-label="Kuralı sil"><X size={13} /></button>
        </div>
      ))}
      <VirusKey onError={onError} />
      <div className="dl-stats">
        {["Bugün", "7 gün", "30 gün", "Toplam"].map((l, i) => <div key={l}><span>{l}</span><b>{size(stats[i]?.bytes ?? 0)}</b><small>{stats[i]?.count ?? 0} dosya</small></div>)}
      </div>
      <div className="dl-runall"><button onClick={() => invoke("downloads_open_engine").catch((e) => onError(String(e)))}>Debrid hesapları ve gelişmiş ayarlar (MDM penceresi)</button></div>
    </>
  );
}

/** The person's own VirusTotal key: saved in Windows' credential store, never shown again. */
function VirusKey({ onError }: { onError: (e: string) => void }) {
  const [has, setHas] = useState(false);
  const [key, setKey] = useState("");
  useEffect(() => { invoke<boolean>("downloads_vt_has_key").then(setHas); }, []);
  const save = (value: string) => invoke("downloads_vt_key", { key: value }).then(() => { setHas(!!value); setKey(""); }).catch((e) => onError(String(e)));
  return (
    <Pref name="Otomatik VirusTotal" hint="Kendi API anahtarın. Biten dosyanın yalnızca kodu sorulur (resim, ses, video hariç)">
      {has ? <div className="dl-gallery"><button onClick={() => save("")}>Anahtarı sil</button></div> : (
        <form className="dl-rule-add" onSubmit={(e) => { e.preventDefault(); if (key.trim()) save(key.trim()); }}>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="API anahtarı" autoComplete="off" />
          <button type="submit" aria-label="Kaydet"><Plus size={14} /></button>
        </form>
      )}
    </Pref>
  );
}

/** One box of a time. It saves on leaving, so the second digit can still be typed. */
function TimePart({ v, max, set, label }: { v: string; max: number; set: (n: string) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? v;
  const step = (d: number) => { setDraft(null); set(String((((parseInt(shown || "0", 10) + d) % (max + 1)) + max + 1) % (max + 1))); };
  return (
    <input
      value={shown} placeholder="--" maxLength={2} inputMode="numeric" aria-label={label}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 2); if (d === "" || Number(d) <= max) setDraft(d); }}
      onBlur={() => { if (draft !== null && draft !== v) set(draft); setDraft(null); }}
      onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); step(e.key === "ArrowUp" ? 1 : -1); } if (e.key === "Enter") e.currentTarget.blur(); }}
      onWheel={(e) => e.currentTarget === document.activeElement && step(e.deltaY < 0 ? 1 : -1)}
    />
  );
}

/** A time of day, "HH:MM" ("" for none): two typed boxes, changed with the arrow keys or the wheel too. */
function TimeField({ value, onPick, clearable }: { value: string; onPick: (v: string) => void; clearable?: boolean }) {
  const [h, m] = value ? value.split(":") : ["", ""];
  const put = (nh: string, nm: string) => onPick(nh === "" && nm === "" ? "" : `${(nh || "0").padStart(2, "0")}:${(nm || "0").padStart(2, "0")}`);
  return (
    <div className="dl-time">
      <TimePart v={h} max={23} set={(n) => put(n, m)} label="Saat" /><b>:</b><TimePart v={m} max={59} set={(n) => put(h, n)} label="Dakika" />
      {clearable && value && <button onClick={() => onPick("")} aria-label="Temizle" title="Temizle"><X size={12} /></button>}
    </div>
  );
}
/** A number typed by hand or stepped with − and +, always kept between min and max. */
function Num({ value, min, max, unit, onPick }: { value: number; min: number; max: number; unit?: string; onPick: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (raw: number) => {
    const n = Number.isFinite(raw) ? Math.min(max, Math.max(min, Math.round(raw))) : value;
    setText(String(n));
    if (n !== value) onPick(n);
  };
  return (
    <div className="dl-num">
      <button onClick={() => commit(value - 1)} disabled={value <= min} aria-label="Azalt">−</button>
      <input value={text} inputMode="numeric" onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 4))} onBlur={() => commit(parseInt(text, 10))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      {unit && <span>{unit}</span>}
      <button onClick={() => commit(value + 1)} disabled={value >= max} aria-label="Artır">+</button>
    </div>
  );
}

function Settings() {
  const [s, setS] = useState<{ split: number; limitKb: number } | null>(null);
  useEffect(() => { invoke<{ split: number; limitKb: number }>("downloads_settings").then(setS); }, []);
  const save = (next: { split: number; limitKb: number }) => { setS(next); invoke("downloads_settings_set", { split: next.split, limitKb: next.limitKb }); };
  if (!s) return null;
  return (
    <>
      <Pref name="Parça sayısı" hint="Bir dosya aynı anda bu kadar parçadan iner (1–16)">
        <Num value={s.split} min={1} max={16} onPick={(n) => save({ ...s, split: n })} />
      </Pref>
      <Pref name="Hız sınırı" hint="Tüm indirmeler için, 0 sınırsız (en fazla 1000)">
        <Num value={Math.round(s.limitKb / 1024)} min={0} max={1000} unit="MB/sn" onPick={(m) => save({ ...s, limitKb: m * 1024 })} />
      </Pref>
    </>
  );
}

/** Connects the browser extension: the engine serves a small remote control on this computer, and the extension pairs with it. */
/** The engine's web page for phones on the same network. */
function Phone() {
  const [address, setAddress] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  const [pairing, setPairing] = useState<{ address: string; code: string } | null>(null);
  const [error, setError] = useState("");
  const code = useCallback(() => invoke<{ address: string; code: string }>("downloads_pair").then(setPairing).catch((e) => setError(String(e))), []);
  useEffect(() => { invoke<string | null>("downloads_phone_on").then((a) => { setAddress(a); setOn(!!a); }).catch((e) => setError(String(e))); }, []);
  const toggle = () => {
    const next = !on;
    setError(""); setPairing(null); setOn(next);
    invoke<string | null>("downloads_phone_set", { on: next }).then((a) => { setAddress(a); if (next) code(); }).catch((e) => { setError(String(e)); setOn(!next); });
  };
  return (
    <>
      <div className="dl-prefs">
        <Pref name="Telefondan erişim" hint="Aynı Wi-Fi'daki telefonun tarayıcısından yönet. Eşleştirme kodu olmadan girilemez.">
          <Switch on={!!on} onClick={toggle} label="Telefondan erişim" />
        </Pref>
      </div>
      {error && <p className="dl-error">{error}</p>}
      {on && !pairing && <div className="dl-gallery"><button onClick={code}>Adresi ve kodu göster</button></div>}
      {on && pairing && (
        <div className="dl-steps">
          <div><i>1</i><p>Telefonda <code>{address}</code> adresini aç. Sertifika uyarısı bir kez çıkar, devam et. Windows güvenlik duvarı sorarsa özel ağlara izin ver.</p></div>
          <div><i>2</i><p>Bu kodu gir:</p></div>
          <div className="dl-codebox"><code className="dl-code">{pairing.code}</code><button onClick={code}>Yeni kod</button></div>
        </div>
      )}
    </>
  );
}

function Browser({ onBack }: { onBack: () => void }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [pairing, setPairing] = useState<{ address: string; code: string } | null>(null);
  const [error, setError] = useState("");
  const code = useCallback(() => invoke<{ address: string; code: string }>("downloads_pair").then(setPairing).catch((e) => setError(String(e))), []);
  useEffect(() => { invoke<boolean>("downloads_browser_on").then((v) => { setOn(v); if (v) code(); }); }, [code]);
  const toggle = () => {
    const next = !on;
    setError(""); setPairing(null); setOn(next);
    invoke("downloads_browser_set", { on: next }).then(() => { if (next) code(); }).catch((e) => { setError(String(e)); setOn(!next); });
  };
  return (
    <div className="dl-browser">
      <button className="dl-back" onClick={onBack}>← Listeye dön</button>
      <div className="dl-prefs">
        <Pref name="Tarayıcıdan indirmeleri yakala" hint="Açıkken indirme motoru sürekli çalışır (yaklaşık 30 MB). Yalnız bu bilgisayardan erişilir.">
          <Switch on={!!on} onClick={toggle} label="Tarayıcıdan indirmeleri yakala" />
        </Pref>
      </div>
      {error && <p className="dl-error">{error}</p>}
      {on && pairing && (
        <div className="dl-steps">
          <div><i>1</i><p>Tarayıcıda eklentinin menüsünü aç, <b>Gönderilecek yer</b> altında <b>Başka bir Mister Download Manager</b>'ı seç.</p></div>
          <div><i>2</i><p>Adres olarak <code>{pairing.address}</code> yaz. Tarayıcı bir kez sertifika uyarısı verir, devam et.</p></div>
          <div><i>3</i><p>Bu kodu gir:</p></div>
          <div className="dl-codebox"><code className="dl-code">{pairing.code}</code><button onClick={code}>Yeni kod</button></div>
        </div>
      )}
      {on && !pairing && !error && <p className="dl-note">Hazırlanıyor…</p>}
      <p className="dl-note">Giriş gerektiren indirmeler tarayıcıda kalır (çerezler gönderilmez).</p>
      <Phone />
    </div>
  );
}

function Downloads() {
  const [view, setView] = useState<"list" | "browser" | "grab" | "torrent">("list")
  const [tor, setTor] = useState<TorrentData | null>(null);
  const [looking, setLooking] = useState("");
  const [again, setAgain] = useState("");
  const [find, setFind] = useState("");
  const [login, setLogin] = useState<{ user: string; password: string } | null>(null);
  const [prefs, setPrefs] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const [items, setItems] = useState<Item[] | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const readError = useRef("");
  const engine = useEngine();
  const ready = engine?.installed;

  const read = useCallback(
    () => invoke<Item[]>("downloads_list").then((l) => {
      setItems(l);
      // Only its own message goes away; one about something the user did stays.
      const old = readError.current;
      readError.current = "";
      if (old) setError((now) => (now === old ? "" : now));
    }).catch((e) => { readError.current = String(e); setError(String(e)); }),
    [],
  );
  // Once a second, only while the window is on screen: a hidden one must not keep the engine awake.
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    let live = true;
    const tick = async () => {
      if (await appWindow.isVisible()) await read();
      if (live) timer = setTimeout(tick, 1000);
    };
    tick();
    return () => { live = false; clearTimeout(timer); };
  }, [read, ready]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") invoke("popup_hide"); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const add = (address: string, torrent?: string, force?: boolean) => {
    setError("");
    setAgain("");
    // A magnet link's files are looked up first, so they can be chosen.
    if (!torrent && address.trim().startsWith("magnet:?")) {
      const magnet = address.trim();
      setLooking(magnet);
      setUrl("");
      return invoke<{ name: string; files: TorrentFile[] }>("downloads_magnet_info", { url: magnet })
        .then((i) => setLooking((now) => { if (now !== magnet) return now; setTor({ ...i, magnet }); setView("torrent"); return ""; }))
        .catch((e) => setLooking((now) => { if (now === magnet) { setError(String(e)); return ""; } return now; }));
    }
    return invoke("downloads_add", { url: address, torrent, user: login?.user, password: login?.password, force }).then(() => { setUrl(""); setLogin(null); setAgain(""); read(); })
      .catch((e) => { const why = String(e); if (why.startsWith("AYNI:")) { setAgain(address); setError(why.slice(6)); } else setError(why); });
  };
  const addTorrent = (f: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result).split(",")[1];
      invoke<{ name: string; files: TorrentFile[] }>("downloads_torrent_info", { data: base64 })
        .then((i) => { setTor({ ...i, base64 }); setView("torrent"); })
        .catch(() => add("", base64)); // not readable here: the engine gets it as it is
    };
    reader.readAsDataURL(f);
  };
  // A download that starts shows its details straight away, once; closing them keeps them closed.
  useEffect(() => {
    const fresh = items?.find((d) => d.status === "active" && !seen.current.has(d.gid));
    if (fresh) { seen.current.add(fresh.gid); setOpen(fresh.gid); }
  }, [items]);
  const act = (gid: string, action: string) => invoke("downloads_action", { gid, action }).then(read).catch((e) => setError(String(e)));
  const speed = items?.filter((d) => d.status === "active").reduce((s, d) => s + Number(d.downloadSpeed), 0) ?? 0;

  if (engine && !ready) return (
    <div className="dl">
      <div className="dl-head" data-tauri-drag-region>
        <span className="ui-tile" style={{ ["--tool" as string]: "#5b8cff" }}><Download size={17} /></span>
        <b data-tauri-drag-region>İndirmeler</b>
        <button onClick={() => invoke("popup_hide")} title="Kapat (Esc)" aria-label="Kapat"><X size={15} /></button>
      </div>
      <EngineSetup engine={engine} />
    </div>
  );
  return (
    <div className="dl" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      e.preventDefault();
      const f = Array.from(e.dataTransfer.files).find((f) => /\.torrent$/i.test(f.name));
      if (f) return addTorrent(f);
      const link = (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain")).split(/\r?\n/).find((l) => /^(https?:|magnet:|ftp:)/i.test(l.trim()));
      if (link) add(link.trim());
      else setError("Buraya bir bağlantı ya da .torrent dosyası bırak");
    }}>
      <div className="dl-head" data-tauri-drag-region>
        <span className="ui-tile" style={{ ["--tool" as string]: "#5b8cff" }}><Download size={17} /></span>
        <b data-tauri-drag-region>İndirmeler</b>
        {speed > 0 && <span className="dl-speed">{size(speed)}/sn</span>}
        <button onClick={() => { setPrefs((v) => !v); setView("list"); }} className={prefs ? "on" : ""} title="Parça sayısı ve hız sınırı" aria-label="Ayarlar"><SlidersHorizontal size={15} /></button>
        <button onClick={() => setView((v) => (v === "list" ? "browser" : "list"))} title="Tarayıcı eklentisi ve telefon" aria-label="Tarayıcı eklentisi ve telefon"><Plug size={15} /></button>
        <button onClick={() => invoke("popup_hide")} title="Kapat (Esc)" aria-label="Kapat"><X size={15} /></button>
      </div>
      {view === "browser" ? <Browser onBack={() => setView("list")} /> : view === "torrent" && tor ? <TorrentPicker data={tor} onBack={() => setView("list")} onAdded={read} /> : view === "grab" ? <Grabber onBack={() => setView("list")} onAdded={read} /> : <>
        <form className="dl-add" onSubmit={(e) => { e.preventDefault(); if (url.trim()) add(url); }}>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Bağlantı, video veya magnet yapıştır…" title="Aynı dosyanın yedek adresleri için: adres | yedek | yedek" spellCheck={false} />
          <button type="submit" title="İndir" aria-label="İndir"><Plus size={16} /></button>
          <button type="button" onClick={() => setView("grab")} title="Sayfadan link yakala" aria-label="Sayfadan link yakala"><ScanSearch size={16} /></button>
          <button type="button" onClick={() => file.current?.click()} title=".torrent dosyası ekle" aria-label=".torrent dosyası ekle"><FileUp size={16} /></button>
          <button type="button" onClick={() => setLogin(login ? null : { user: "", password: "" })} title="Kullanıcı adı ve şifre isteyen site" aria-label="Kullanıcı adı ve şifre" aria-pressed={!!login}><Lock size={16} /></button>
          <input ref={file} type="file" accept=".torrent" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addTorrent(f); e.target.value = ""; }} />
        </form>
        {login && (
          <div className="dl-login">
            <input value={login.user} onChange={(e) => setLogin({ ...login, user: e.target.value })} placeholder="Kullanıcı adı" autoComplete="off" spellCheck={false} />
            <input type="password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} placeholder="Şifre" autoComplete="off" />
          </div>
        )}
        {prefs && <div className="dl-prefs"><Settings /><hr /><QueueSettings onError={setError} /><hr /><Extras onError={setError} /></div>}
        {error && <p className="dl-error">{error}</p>}
        {again && <div className="dl-gallery"><button className="go" onClick={() => add(again, undefined, true)}>Yine de indir</button></div>}
        {((items?.length ?? 0) > 5 || find || items?.some((d) => d.status === "complete" || d.status === "error")) && (
          <div className="dl-tools">
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Listede ara" spellCheck={false} />
            <button onClick={() => invoke("downloads_clear").then(read).catch((e) => setError(String(e)))} title="Biten ve hatalıları listeden kaldırır, dosyalar kalır">Bitenleri temizle</button>
          </div>
        )}
        {looking && (
          <div className="dl-after">
            <span>Magnet'in dosyaları aranıyor… (en çok 3 dakika)</span>
            <button onClick={() => { const m = looking; setLooking(""); invoke("downloads_add", { url: m, select: "" }).then(read).catch((e) => setError(String(e))); }}>Beklemeden hepsini indir</button>
          </div>
        )}
        <div className="dl-list">
          {items?.length === 0 && <p className="dl-empty">Henüz indirme yok</p>}
          {items === null && !error && <p className="dl-empty">Motor açılıyor…</p>}
          {items?.filter((d) => !find || d.status === "after" || name(d).toLocaleLowerCase("tr").includes(find.toLocaleLowerCase("tr"))).map((d) => {
            if (d.status === "after") {
              const kind = d.files[0].path === "shutdown" ? "kapanacak" : "uykuya geçecek";
              return (
                <div key="after" className="dl-after">
                  <span>İndirmeler bitti. Bilgisayar {d.totalLength} sn içinde {kind}.</span>
                  <button onClick={() => invoke("downloads_after_cancel").then(read)}>İptal</button>
                </div>
              );
            }
            if (d.status === "ask") return <VideoPicker key={d.gid} url={address(d)} onDone={read} />;
            if (d.status === "found") {
              const link = address(d);
              const drop = () => invoke("downloads_video_cancel", { url: link }).then(read);
              return (
                <div key={d.gid} className="dl-after">
                  <span title={link}>Kopyalanan: {link}</span>
                  <button onClick={() => { drop(); add(link); }}>İndir</button>
                  <button onClick={drop}>Yok say</button>
                </div>
              );
            }
            const total = Number(d.totalLength);
            const pct = d.status === "complete" ? 100 : total ? (Number(d.completedLength) * 100) / total : 0;
            const running = d.status === "active" || d.status === "waiting";
            const shown = open === d.gid;
            return (
              <div key={d.gid} className={`dl-item ${d.status}${shown ? " open" : ""}`}>
                <div className="dl-row" onClick={() => setOpen(shown ? null : d.gid)} onDoubleClick={() => { if (d.status === "complete" && d.files?.[0]?.path) invoke("open_download", { path: d.files[0].path.replace(/\//g, "\\"), reveal: false }).catch((e) => setError(String(e))); }} title={d.status === "complete" ? "Açmak için çift tıkla" : undefined}>
                  <FileTile name={name(d)} />
                  <div className="dl-main">
                    <b title={name(d)}>{name(d)}</b>
                    <div className="dl-track"><i style={{ width: `${pct}%` }} /></div>
                    <span>{d.startAt ? `${d.startAt} saatinde başlayacak · ` : ""}{summary(d)}</span>
                  </div>
                  <div className="dl-act" onClick={(e) => e.stopPropagation()}>
                    {d.queued && (
                      <>
                        <button onClick={() => invoke("downloads_move", { gid: d.gid, delta: -1 }).then(read)} disabled={d.queued === 1} title="Yukarı al" aria-label="Yukarı al"><ChevronUp size={15} /></button>
                        <button onClick={() => invoke("downloads_move", { gid: d.gid, delta: 1 }).then(read)} title="Aşağı al" aria-label="Aşağı al"><ChevronDown size={15} /></button>
                      </>
                    )}
                    {running && <button onClick={() => act(d.gid, "pause")} title="Duraklat" aria-label="Duraklat"><Pause size={15} /></button>}
                    {(d.status === "paused" || (d.video && d.status === "waiting")) && <button onClick={() => act(d.gid, "resume")} title={d.status === "paused" ? "Devam et" : "Şimdi başlat"} aria-label="Devam et"><Play size={15} /></button>}
                    {d.status === "complete" && d.files?.[0]?.path && (
                      <button onClick={() => invoke("open_download", { path: d.files[0].path.replace(/\//g, "\\"), reveal: true }).catch((e) => setError(String(e)))} title="Klasörde göster" aria-label="Klasörde göster"><Folder size={15} /></button>
                    )}
                    <button onClick={() => act(d.gid, "remove")} title={d.video ? "Durdur" : d.status === "complete" ? "Listeden kaldır (dosya silinmez)" : "İptal et (yarım dosya silinir)"} aria-label="Kaldır"><X size={15} /></button>
                  </div>
                  <ChevronDown size={15} className="dl-chev" />
                </div>
                {shown && <More d={d} onError={setError} />}
              </div>
            );
          })}
        </div>
      </>}
    </div>
  );
}

function Root() {
  useEffect(() => initTheme(), []);
  useEffect(() => {
    windowAcrylic(appWindow).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); };
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  return <Downloads />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Root /></Boundary></StrictMode>);
