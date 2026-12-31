/** The small window of a long screenshot: how far it has got while the page scrolls, then the picture and what to do
 *  with it. While it scrolls, clicks go through this window (see long_shot.rs). */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./LongShot.css";
import { Copy, Download, GalleryVertical, Link2, X } from "lucide-react";

type Done = { w: number; h: number; size: number; end: "page" | "user" | "full" | "lost" };

/** Said only when the picture may be shorter than the page. */
const ENDS: Record<Done["end"], string> = {
  page: "",
  user: "Sen durdurduğun için burada bitti.",
  full: "En büyük boya ulaştığı için burada bitti.",
  lost: "Sayfa izlenemeyecek kadar değişti, burada bitti.",
};

export function LongShot() {
  const [rows, setRows] = useState(0);
  const [done, setDone] = useState<Done | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (done) return;
    const id = setInterval(() => invoke<{ rows: number; done: Done | null }>("long_status").then((s) => { setRows(s.rows); if (s.done) setDone(s.done); }).catch(() => { }), 300);
    return () => clearInterval(id);
  }, [done]);

  useEffect(() => {
    if (!done) return;
    let url = "";
    invoke<ArrayBuffer>("long_preview").then((b) => {
      url = URL.createObjectURL(new Blob([b], { type: "image/png" }));
      setPreview(url);
    }).catch(() => { }).finally(() => invoke("long_show").catch(() => { }));
    return () => URL.revokeObjectURL(url);
  }, [done]);

  const close = () => invoke("long_close").catch(() => { });
  const finish = (to: "copy" | "save" | "link", days?: number) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    // For a link the window stays open: the picture is still needed if the upload fails.
    invoke("long_done", { to, days }).then(() => { if (to === "link") setNote("Yükleme başladı. Sonucu çentikteki bildirimde görürsün."); }, (e) => setNote(String(e))).finally(() => setBusy(false));
  };

  useEffect(() => {
    if (!done) return;
    const key = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey && e.key.toLowerCase();
      if (e.key === "Escape") close();
      else if (ctrl === "c" || (e.key === "Enter" && !(e.target as HTMLElement).closest?.("button"))) finish("copy");
      else if (ctrl === "s") finish("save");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }); // finish and busy change with every render

  const big = (done?.size ?? 0) > 20 * 1024 * 1024; // what the share server takes for a picture
  const link = (time: string) => (big ? "Görüntü 20 MB'tan büyük, bağlantı alınamaz" : `Yükler, bağlantıyı kopyalar (${time})`);
  if (!done) return <div className="rec"><i className="scrolls" /><b>{rows} px</b><span>Esc'e basınca ya da fareyi oynatınca durur</span></div>;
  return (
    <div className="long">
      <header data-tauri-drag-region>
        <GalleryVertical size={16} /><b>Uzun ekran görüntüsü</b>
        <span>{done.w} × {done.h}</span>
        <button title="Kapat (Esc)" aria-label="Kapat" onClick={close}><X size={15} /></button>
      </header>
      <div className="long-picture">{preview && <img src={preview} alt="Uzun ekran görüntüsü" draggable={false} />}</div>
      {(note || ENDS[done.end]) && <p role="status">{note || ENDS[done.end]}</p>}
      <footer>
        <button title={link("1 gün")} disabled={busy || big} onClick={() => finish("link", 1)}><Link2 size={14} />1 gün</button>
        <button title={link("7 gün")} disabled={busy || big} onClick={() => finish("link", 7)}><Link2 size={14} />7 gün</button>
        <button title="Kaydet (Ctrl+S)" disabled={busy} onClick={() => finish("save")}><Download size={14} />Kaydet</button>
        <button className="go" title="Kopyala (Enter)" disabled={busy} onClick={() => finish("copy")}><Copy size={14} />Kopyala</button>
      </footer>
    </div>
  );
}
