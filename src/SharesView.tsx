import { uiLocale } from "./i18n";
/** The pictures uploaded to the user's own server: copy the link, open or delete. */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Copy, ExternalLink, File, QrCode, Trash2 } from "lucide-react";

type Share = { url: string; size: number; uploaded: number; expires: number };

const when = (ms: number) => new Date(ms).toLocaleString(uiLocale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
function left(expires: number) {
  if (!expires) return "Silene kadar";
  const hours = Math.max(0, Math.round((expires - Date.now()) / 3600_000));
  return hours >= 48 ? `${Math.round(hours / 24)} gün kaldı` : hours >= 1 ? `${hours} saat kaldı` : "1 saatten az kaldı";
}

/** A shared file's name; screenshots have none. */
const fileName = (link: string) => (/\/\d\/[\w-]{22}\/([^/]+)$/.exec(link)?.[1] ?? "");

function Thumb({ link }: { link: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (fileName(link)) return; // only pictures have a preview
    let url = "";
    let gone = false;
    invoke<ArrayBuffer>("share_image", { link }).then((b) => { if (!gone) setSrc((url = URL.createObjectURL(new Blob([b], { type: "image/png" })))); }).catch(() => { });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [link]);
  return src ? <img src={src} alt="" /> : <span>{fileName(link) && <File size={20} />}</span>;
}

export function SharesView() {
  const [items, setItems] = useState<Share[] | null>(null);
  const [error, setError] = useState("");
  const [sure, setSure] = useState("");
  const load = () => invoke<Share[]>("share_list").then((s) => { setItems(s.sort((a, b) => b.uploaded - a.uploaded)); setError(""); }).catch((e) => setError(String(e)));
  useEffect(() => { load(); }, []);

  if (error) return <div className="cu-view"><div className="as-empty">{error}</div></div>;
  if (!items) return <div className="cu-view"><div className="cu-muted">Okunuyor…</div></div>;
  if (!items.length) return <div className="cu-view"><div className="as-empty">Paylaşım yok. Ekran görüntüsündeki zincir simgesi ya da hızlı aramada "dosya paylaş" ile eklenir.</div></div>;
  return (
    <div className="cu-view">
      {items.map((s) => (
        <div key={s.url} className="sh-row">
          <Thumb link={s.url} />
          <div><b>{fileName(s.url) ? decodeURIComponent(fileName(s.url)) : when(s.uploaded)}</b><em>{fileName(s.url) ? `${when(s.uploaded)} · ` : ""}{left(s.expires)} · {s.size >= 1048576 ? `${(s.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(s.size / 1024))} KB`}</em></div>
          <button title="Bağlantıyı kopyala" aria-label="Bağlantıyı kopyala" onClick={() => invoke("copy_to_clipboard", { text: s.url })}><Copy size={15} /></button>
          <button title="QR kodunu göster (telefondan açmak için)" aria-label="QR kodu göster" onClick={() => invoke("qr_show", { text: s.url })}><QrCode size={15} /></button>
          <button title="Tarayıcıda aç" aria-label="Tarayıcıda aç" onClick={() => openUrl(s.url)}><ExternalLink size={15} /></button>
          <button className={sure === s.url ? "sure" : ""} title="Sil" aria-label="Sil" onBlur={() => setSure("")}
            onClick={() => (sure === s.url ? invoke("share_delete", { link: s.url }).then(load) : setSure(s.url))}>
            {sure === s.url ? "Sil?" : <Trash2 size={15} />}
          </button>
        </div>
      ))}
    </div>
  );
}
