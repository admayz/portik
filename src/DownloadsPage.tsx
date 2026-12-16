/** Downloads window (Alt+Shift+I). The engine does the work; this lists it, shows its details and adds to it. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { ChevronDown, ChevronUp, Download, FileUp, Film, Folder, Music, Pause, Play, Plug, Plus, SlidersHorizontal, X } from "lucide-react";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./DownloadsPage.css";

const appWindow = getCurrentWebviewWindow();

type Item = {
  gid: string;
  status: "active" | "waiting" | "paused" | "complete" | "error" | "removed" | "ask" | "after";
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
  status?: { connections?: string; dir?: string; files?: { path: string; uris?: { uri: string }[] }[] };
  servers?: { servers: { uri: string; currentUri: string; downloadSpeed: string }[] }[];
  option?: Record<string, string>;
  segments?: { size: number; list: Seg[] } | null;
  label?: string;
  streams?: { size: number; list: Seg[] }[];
};
type Seg = { start: number; cursor: number; end: number };
type Choice = { format: string; label: string; size: number | null; approx: boolean; height: number | null };
type Info = { title: string; choices: Choice[] };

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
  useEffect(() => {
    let live = true;
    invoke<Info>("downloads_video_info", { url }).then((i) => live && setInfo(i)).catch((e) => live && setError(String(e)));
    return () => { live = false; };
  }, [url]);
  const isAudio = (c: Choice) => /^audio only/i.test(c.label);
  const shown = info?.choices.filter((c) => isAudio(c) === audio) ?? [];
  const label = (c: Choice) => c.label.replace(/^Audio only/i, "Yalnız ses").replace(/^Most compatible/i, "En uyumlu").replace(/ · /g, " · ");
  const start = (format: string, quality: string) => {
    invoke("downloads_video_start", { url, format, container: audio ? null : container, title: info?.title, label: quality });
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
  const [ping, setPing] = useState<number | null>(null);
  const target = more?.url || address(d);
  useEffect(() => { if (target) invoke<number | null>("downloads_ping", { url: target }).then(setPing).catch(() => { }); }, [target]);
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
  const row = (k: string, v: string) => v ? <><dt>{k}</dt><dd title={v}>{v}</dd></> : null;
  return (
    <div className="dl-more">
      <dl>
        {row("Durum", STATUS[d.status] ?? d.status)}
        {row("Dosya boyutu", total ? size(total) : "")}
        {row("İndirilen", total ? `${size(done)} (%${((done * 100) / total).toFixed(1)})` : size(done))}
        {row("Hız", d.status === "active" ? `${size(speed)}/sn` : "")}
        {row("Kalan süre", d.status === "active" && speed && total ? left((total - done) / speed) : "")}
        {row("Sunucu", host(url) + (ping === null ? "" : ` · yaklaşık ${ping} ms (${ping < 60 ? "yakın" : ping < 150 ? "orta" : "uzak"})`))}
        {row("Devam edilebilir", segs.length > 0 ? "Evet" : "")}
        {row("Adres", url)}
        {row("Kalite", more?.label ?? "")}
        {row("Konum", more?.status?.dir?.replace(/\//g, "\\") ?? "")}
        {row("Bağlantı", more?.status?.connections && d.status === "active" ? `${more.status.connections} parça` : "")}
      </dl>
      {d.status === "active" && !d.video && <Parts size={whole} list={segs} />}
      {d.status === "active" && d.video && more?.streams?.map((s, i) => <Parts key={i} size={s.size} list={s.list} title={more.streams!.length > 1 ? `${i + 1}. akış` : undefined} />)}
      {d.status === "active" && !d.video && segs.length === 0 && conns.length > 1 && (
        <div className="dl-conns" title="Her çubuk bir bağlantı; yükseklik hızı gösterir">
          {conns.map((c, i) => <i key={i} style={{ height: `${Math.max(8, (Number(c.downloadSpeed) * 100) / peak)}%` }} />)}
        </div>
      )}
      {!d.video && d.status !== "complete" && d.status !== "error" && <Rename d={d} onError={onError} />}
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

type QueueCfg = { concurrent: number; enabled: boolean; start: string; stop: string; after: string; wake: boolean };
/** The queue: how many run at once, a daily start and stop time, and what to do when everything is done. */
function QueueSettings({ onError }: { onError: (e: string) => void }) {
  const [q, setQ] = useState<QueueCfg | null>(null);
  useEffect(() => { invoke<QueueCfg>("downloads_queue").then(setQ); }, []);
  if (!q) return null;
  const save = (next: QueueCfg) => { setQ(next); invoke("downloads_queue_set", { queue: next }).catch((e) => onError(String(e))); };
  const run = (on: boolean) => invoke("downloads_queue_run", { on }).catch((e) => onError(String(e)));
  return (
    <div className="dl-settings">
      <div><span>Aynı anda inen sayısı</span>
        <div className="dl-seg">{[1, 2, 3, 4, 6, 8].map((n) => <button key={n} className={q.concurrent === n ? "on" : ""} onClick={() => save({ ...q, concurrent: n })}>{n}</button>)}</div>
      </div>
      <div><span>Zamanlayıcı</span>
        <div className="dl-seg">
          <button className={q.enabled ? "on" : ""} onClick={() => save({ ...q, enabled: !q.enabled })}>{q.enabled ? "Açık" : "Kapalı"}</button>
          <label className="dl-time">Başlangıç <input type="time" value={q.start} onChange={(e) => e.target.value && save({ ...q, start: e.target.value })} /></label>
          <button className={q.wake ? "on" : ""} onClick={() => save({ ...q, wake: !q.wake })} title="Bilgisayar uykudaysa başlangıç saatinde uyandırır">Uyandır</button>
          <label className="dl-time">Bitiş <input type="time" value={q.stop} onChange={(e) => save({ ...q, stop: e.target.value })} /></label>
        </div>
      </div>
      <div><span>Hepsi bitince</span>
        <div className="dl-seg">{[["none", "Hiçbir şey"], ["sleep", "Uyku"], ["shutdown", "Bilgisayarı kapat"]].map(([k, l]) => <button key={k} className={q.after === k ? "on" : ""} onClick={() => save({ ...q, after: k })}>{l}</button>)}</div>
      </div>
      <div className="dl-seg"><button onClick={() => run(true)}>Hepsini başlat</button><button onClick={() => run(false)}>Hepsini durdur</button></div>
      <p>Zamanlayıcı açıkken, bitiş saati dışında eklenenler başlangıç saatini bekler. Bitiş boşsa pencere 8 saat sürer. Uyku ve kapatma öncesi 60 saniye iptal edebilirsin.</p>
    </div>
  );
}

/** Parts per download and a speed ceiling for all downloads. */
function Settings() {
  const [s, setS] = useState<{ split: number; limitKb: number } | null>(null);
  useEffect(() => { invoke<{ split: number; limitKb: number }>("downloads_settings").then(setS); }, []);
  const save = (next: { split: number; limitKb: number }) => { setS(next); invoke("downloads_settings_set", { split: next.split, limitKb: next.limitKb }); };
  if (!s) return null;
  return (
    <div className="dl-settings">
      <div><span>Parça sayısı</span>
        <div className="dl-seg">{[1, 2, 4, 6, 8, 12, 16].map((n) => <button key={n} className={s.split === n ? "on" : ""} onClick={() => save({ ...s, split: n })}>{n}</button>)}</div>
      </div>
      <div><span>Hız sınırı (hepsi için)</span>
        <div className="dl-seg">{LIMITS.map((m) => <button key={m} className={s.limitKb === m * 1024 ? "on" : ""} onClick={() => save({ ...s, limitKb: m * 1024 })}>{m === 0 ? "Sınırsız" : `${m} MB/sn`}</button>)}</div>
      </div>
      <p>Parçalar yeni başlayan indirmelere uygulanır; bir dosyayı aynı anda o kadar parçadan çeker.</p>
    </div>
  );
}

/** Connects the browser extension: the engine serves a small remote control on this computer, and the extension pairs with it. */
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
      <label className="dl-switch"><input type="checkbox" checked={!!on} onChange={toggle} /><span>Tarayıcıdan indirmeleri yakala</span></label>
      <p>Açıkken indirme motoru sürekli çalışır (yaklaşık 30 MB). Yalnız bu bilgisayardan erişilir.</p>
      {error && <p className="dl-error">{error}</p>}
      {on && pairing && (
        <ol>
          <li>Tarayıcıda eklentinin menüsünü aç, <b>Gönderilecek yer</b> altında <b>Başka bir Mister Download Manager</b>'ı seç.</li>
          <li>Adres: <code>{pairing.address}</code> Tarayıcı bir kez sertifika uyarısı verir; devam et.</li>
          <li>Kod: <code className="dl-code">{pairing.code}</code> <button className="dl-link" onClick={code}>Yeni kod</button></li>
        </ol>
      )}
      {on && !pairing && !error && <p>Hazırlanıyor…</p>}
      <p className="dl-note">Giriş gerektiren indirmeler tarayıcıda kalır (çerezler gönderilmez).</p>
    </div>
  );
}

function Downloads() {
  const [view, setView] = useState<"list" | "browser">("list");
  const [prefs, setPrefs] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const [items, setItems] = useState<Item[] | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const read = useCallback(
    () => invoke<Item[]>("downloads_list").then((l) => { setItems(l); }).catch((e) => setError(String(e))),
    [],
  );
  // Once a second, only while the window is on screen: a hidden one must not keep the engine awake.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let live = true;
    const tick = async () => {
      if (await appWindow.isVisible()) await read();
      if (live) timer = setTimeout(tick, 1000);
    };
    tick();
    return () => { live = false; clearTimeout(timer); };
  }, [read]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") invoke("popup_hide"); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const add = (address: string, torrent?: string) => {
    setError("");
    return invoke("downloads_add", { url: address, torrent }).then(() => { setUrl(""); read(); }).catch((e) => setError(String(e)));
  };
  const addTorrent = (f: File) => {
    const reader = new FileReader();
    reader.onload = () => add("", String(reader.result).split(",")[1]);
    reader.readAsDataURL(f);
  };
  // A download that starts shows its details straight away, once; closing them keeps them closed.
  useEffect(() => {
    const fresh = items?.find((d) => d.status === "active" && !seen.current.has(d.gid));
    if (fresh) { seen.current.add(fresh.gid); setOpen(fresh.gid); }
  }, [items]);
  const act = (gid: string, action: string) => invoke("downloads_action", { gid, action }).then(read).catch((e) => setError(String(e)));
  const speed = items?.filter((d) => d.status === "active").reduce((s, d) => s + Number(d.downloadSpeed), 0) ?? 0;

  return (
    <div className="dl">
      <div className="dl-head" data-tauri-drag-region>
        <Download size={16} />
        <b data-tauri-drag-region>İndirmeler</b>
        {speed > 0 && <span className="dl-speed">{size(speed)}/sn</span>}
        <button onClick={() => { setPrefs((v) => !v); setView("list"); }} className={prefs ? "on" : ""} title="Parça sayısı ve hız sınırı" aria-label="Ayarlar"><SlidersHorizontal size={15} /></button>
        <button onClick={() => setView((v) => (v === "list" ? "browser" : "list"))} title="Tarayıcı eklentisi" aria-label="Tarayıcı eklentisi"><Plug size={15} /></button>
        <button onClick={() => invoke("popup_hide")} title="Kapat (Esc)" aria-label="Kapat"><X size={15} /></button>
      </div>
      {view === "browser" ? <Browser onBack={() => setView("list")} /> : <>
        <form className="dl-add" onSubmit={(e) => { e.preventDefault(); if (url.trim()) add(url); }}>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Bağlantı, video veya magnet yapıştır…" spellCheck={false} />
          <button type="submit" title="İndir" aria-label="İndir"><Plus size={16} /></button>
          <button type="button" onClick={() => file.current?.click()} title=".torrent dosyası ekle" aria-label=".torrent dosyası ekle"><FileUp size={16} /></button>
          <input ref={file} type="file" accept=".torrent" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addTorrent(f); e.target.value = ""; }} />
        </form>
        {prefs && <><Settings /><QueueSettings onError={setError} /></>}
        {error && <p className="dl-error">{error}</p>}
        <div className="dl-list">
          {items?.length === 0 && <p className="dl-empty">Henüz indirme yok</p>}
          {items === null && !error && <p className="dl-empty">Motor açılıyor…</p>}
          {items?.map((d) => {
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
            const total = Number(d.totalLength);
            const pct = d.status === "complete" ? 100 : total ? (Number(d.completedLength) * 100) / total : 0;
            const running = d.status === "active" || d.status === "waiting";
            const shown = open === d.gid;
            return (
              <div key={d.gid} className={`dl-item ${d.status}${shown ? " open" : ""}`}>
                <div className="dl-row" onClick={() => setOpen(shown ? null : d.gid)}>
                  <div className="dl-main">
                    <b title={name(d)}>{name(d)}</b>
                    <div className="dl-track"><i style={{ width: `${pct}%` }} /></div>
                    <span>{summary(d)}</span>
                  </div>
                  <div className="dl-act" onClick={(e) => e.stopPropagation()}>
                    {d.queued && (
                      <>
                        <button onClick={() => invoke("downloads_move", { gid: d.gid, delta: -1 }).then(read)} disabled={d.queued === 1} title="Yukarı al" aria-label="Yukarı al"><ChevronUp size={15} /></button>
                        <button onClick={() => invoke("downloads_move", { gid: d.gid, delta: 1 }).then(read)} title="Aşağı al" aria-label="Aşağı al"><ChevronDown size={15} /></button>
                      </>
                    )}
                    {running && !d.video && <button onClick={() => act(d.gid, "pause")} title="Duraklat" aria-label="Duraklat"><Pause size={15} /></button>}
                    {d.status === "paused" && <button onClick={() => act(d.gid, "resume")} title="Devam et" aria-label="Devam et"><Play size={15} /></button>}
                    {d.status === "complete" && d.files?.[0]?.path && (
                      <button onClick={() => invoke("open_download", { path: d.files[0].path.replace(/\//g, "\\"), reveal: true }).catch((e) => setError(String(e)))} title="Klasörde göster" aria-label="Klasörde göster"><Folder size={15} /></button>
                    )}
                    <button onClick={() => act(d.gid, "remove")} title={d.video ? "Durdur" : "Listeden kaldır (dosya silinmez)"} aria-label="Kaldır"><X size={15} /></button>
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
    appWindow.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] }).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); };
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  return <Downloads />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Root /></StrictMode>);
