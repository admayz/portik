import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronLeft, FileImage, Loader2 } from "lucide-react";
import { useT } from "../i18n";
import type { ShelfItem } from "./NotchShelf";

const FORMATS = ["pdf", "jpg", "png", "webp", "ico"];
const SIZES = ["full", "medium", "small"];

export const isPicture = (item: ShelfItem) => item.kind === "file" && /\.(png|jpe?g|webp|bmp|gif|ico|tiff?|hei[cf]|avif)$/i.test(item.path ?? "");

/** What the converter window can take (kind_of in converter.rs). */
export const isConvertible = (item: ShelfItem) => item.kind === "file" && /\.(png|jpe?g|webp|bmp|gif|ico|tiff?|hei[cf]|avif|pdf|mp4|m4v|mov|mkv|webm|flv|ts|3gp|avi|wmv|asf|mp3|m4a|aac|wav|flac|ogg|opus|ac3|wma|docx?|rtf|odt|xlsx?|ods|csv|pptx?|odp|txt|md|html?)$/i.test(item.path ?? "");

type Props = { pictures: ShelfItem[]; onAdd: (paths: string[]) => void; onClose: () => void };

/** Pictures on the shelf to PDF, JPG, PNG, WebP or ICO; the results land beside them on the shelf. */
export function ShelfConvert({ pictures: onShelf, onAdd, onClose }: Props) {
  const t = useT();
  // Results land on the shelf too; they are not offered here.
  const [asked] = useState(() => onShelf.map((p) => p.id));
  const pictures = onShelf.filter((p) => asked.includes(p.id));
  const [off, setOff] = useState<string[]>([]);
  const [format, setFormat] = useState("pdf");
  const [size, setSize] = useState("full");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = pictures.filter((p) => !off.includes(p.id));

  const toggle = (id: string) => setOff((prev) => (prev.includes(id) ? prev.filter((o) => o !== id) : [...prev, id]));

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { paths, failed } = await invoke<{ paths: string[]; failed: string[] }>("shelf_convert", { paths: chosen.map((p) => p.path), target: format, size });
      if (paths.length) onAdd(paths);
      if (failed.length) {
        setError(t("shelf.convert.failed", { names: pictures.filter((p) => failed.includes(p.path!)).map((p) => p.name).join(", ") }));
        setOff(pictures.filter((p) => !failed.includes(p.path!)).map((p) => p.id));
      } else onClose();
    } catch (e) {
      setError(t("shelf.convert.failed", { names: String(e) }));
    }
    setBusy(false);
  };

  const chips = (values: string[], value: string, pick: (v: string) => void, label: (v: string) => string) => (
    <div className="shelf-chips">
      {values.map((v) => <button key={v} className={v === value ? "on" : ""} aria-pressed={v === value} disabled={busy} onClick={() => pick(v)}>{label(v)}</button>)}
    </div>
  );

  return (
    <div className="shelf-convert">
      <div className="shelf-pics">
        {pictures.map((p) => (
          <button key={p.id} className={off.includes(p.id) ? "off" : ""} aria-pressed={!off.includes(p.id)} title={p.name} disabled={busy} onClick={() => toggle(p.id)}>
            {p.thumb ? <img src={p.thumb} alt={p.name} draggable={false} /> : <FileImage size={16} />}
          </button>
        ))}
      </div>
      {chips(FORMATS, format, setFormat, (f) => (f === "webp" ? "WebP" : f.toUpperCase()))}
      {format !== "ico" && chips(SIZES, size, setSize, (s) => t(`shelf.convert.${s}`))}
      <div className="shelf-convert-foot">
        <button className="shelf-btn" onClick={onClose} disabled={busy}><ChevronLeft size={12} />{t("shelf.convert.back")}</button>
        <span className={error ? "error" : ""} title={error ?? undefined}>{error ?? (format === "pdf" && chosen.length > 1 ? t("shelf.convert.onePdf") : t("shelf.convert.where"))}</span>
        <button className="shelf-btn go" onClick={run} disabled={busy || chosen.length === 0}>
          {busy && <Loader2 size={12} className="shelf-busy" />}{t("shelf.convert.go", { count: chosen.length })}
        </button>
      </div>
    </div>
  );
}
