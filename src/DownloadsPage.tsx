/** Downloads window (Alt+Shift+I). The engine does the work; this lists it and adds to it. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { Plug, Download, FileUp, Folder, Pause, Play, Plus, X } from "lucide-react";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./DownloadsPage.css";

const appWindow = getCurrentWebviewWindow();

type Item = {
  gid: string;
  status: "active" | "waiting" | "paused" | "complete" | "error" | "removed";
  totalLength: string;
  completedLength: string;
  downloadSpeed: string;
  files: { path: string; uris: { uri: string }[] }[];
  bittorrent?: { info?: { name?: string } };
  errorMessage?: string;
};

const size = (n: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = n > 0 ? Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024))) : 0;
  return `${(n / 1024 ** i).toFixed(i < 2 ? 0 : 1)} ${units[i]}`;
};
const left = (seconds: number) =>
  seconds < 60 ? `${Math.ceil(seconds)} sn` : seconds < 3600 ? `${Math.round(seconds / 60)} dk` : `${Math.floor(seconds / 3600)} sa ${Math.round((seconds % 3600) / 60)} dk`;
const name = (d: Item) =>
  d.bittorrent?.info?.name || d.files?.[0]?.path.split(/[\\/]/).pop() || d.files?.[0]?.uris?.[0]?.uri || "İndirme";

function detail(d: Item) {
  const total = Number(d.totalLength), done = Number(d.completedLength), speed = Number(d.downloadSpeed);
  if (d.status === "complete") return `Bitti · ${size(total)}`;
  if (d.status === "error") return d.errorMessage || "İndirilemedi";
  const amount = total ? `${size(done)} / ${size(total)}` : size(done);
  if (d.status === "paused") return `Duraklatıldı · ${amount}`;
  if (d.status === "waiting") return `Sırada · ${amount}`;
  return `${amount} · ${size(speed)}/sn${speed && total ? ` · ${left((total - done) / speed)}` : ""}`;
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
  const [browser, setBrowser] = useState(false);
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
  const act = (gid: string, action: string) => invoke("downloads_action", { gid, action }).then(read).catch((e) => setError(String(e)));

  return (
    <div className="dl">
      <div className="dl-head" data-tauri-drag-region>
        <Download size={16} />
        <b data-tauri-drag-region>İndirmeler</b>
        <button onClick={() => setBrowser((v) => !v)} title="Tarayıcı eklentisi" aria-label="Tarayıcı eklentisi"><Plug size={15} /></button>
        <button onClick={() => invoke("popup_hide")} title="Kapat (Esc)" aria-label="Kapat"><X size={15} /></button>
      </div>
      {browser ? <Browser onBack={() => setBrowser(false)} /> : <>
      <form className="dl-add" onSubmit={(e) => { e.preventDefault(); if (url.trim()) add(url); }}>
        <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Bağlantı veya magnet yapıştır…" spellCheck={false} />
        <button type="submit" title="İndir" aria-label="İndir"><Plus size={16} /></button>
        <button type="button" onClick={() => file.current?.click()} title=".torrent dosyası ekle" aria-label=".torrent dosyası ekle"><FileUp size={16} /></button>
        <input ref={file} type="file" accept=".torrent" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addTorrent(f); e.target.value = ""; }} />
      </form>
      {error && <p className="dl-error">{error}</p>}
      <div className="dl-list">
        {items?.length === 0 && <p className="dl-empty">Henüz indirme yok</p>}
        {items === null && !error && <p className="dl-empty">Motor açılıyor…</p>}
        {items?.map((d) => {
          const total = Number(d.totalLength);
          const pct = d.status === "complete" ? 100 : total ? (Number(d.completedLength) * 100) / total : 0;
          const running = d.status === "active" || d.status === "waiting";
          return (
            <div key={d.gid} className={`dl-item ${d.status}`}>
              <div className="dl-main">
                <b title={name(d)}>{name(d)}</b>
                <div className="dl-track"><i style={{ width: `${pct}%` }} /></div>
                <span>{detail(d)}</span>
              </div>
              <div className="dl-act">
                {running && !d.gid.startsWith("video-") && <button onClick={() => act(d.gid, "pause")} title="Duraklat" aria-label="Duraklat"><Pause size={15} /></button>}
                {d.status === "paused" && <button onClick={() => act(d.gid, "resume")} title="Devam et" aria-label="Devam et"><Play size={15} /></button>}
                {d.status === "complete" && d.files?.[0]?.path && (
                  <button onClick={() => invoke("open_download", { path: d.files[0].path.replace(/\//g, "\\"), reveal: true }).catch((e) => setError(String(e)))} title="Klasörde göster" aria-label="Klasörde göster"><Folder size={15} /></button>
                )}
                <button onClick={() => act(d.gid, "remove")} title="Listeden kaldır (dosya silinmez)" aria-label="Listeden kaldır"><X size={15} /></button>
              </div>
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
