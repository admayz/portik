import "./uiEnglish";
/** Clipboard history window (Alt + the key left of 1). Each kind looks like itself; Enter pastes into the app you came from. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ClipboardList, Check, File, Folder, Globe, MoreHorizontal, Pause, Pin, Play, Trash2, X } from "lucide-react";
import { colorFormats, textActions } from "./components/clipActions";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./ClipboardPage.css";

const appWindow = getCurrentWebviewWindow();

type Item = { id: number; kind: "text" | "link" | "color" | "image" | "file"; time: number; app: string; pinned: boolean; folder: string; text: string; ocr: string; width: number; height: number };
type List = { items: Item[]; total: number; paused: boolean; keep_days: number; folders: string[] };
type Action = { label: string; hint?: string; run: () => void };

const KINDS: [string, string][] = [["", "Tümü"], ["text", "Yazı"], ["image", "Resim"], ["color", "Renk"], ["link", "Bağlantı"], ["file", "Dosya"], ["pinned", "Sabit"]];
const NAME: Record<Item["kind"], string> = { text: "Yazı", link: "Bağlantı", color: "Renk", image: "Resim", file: "Dosya" };

const ago = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60000);
  return m < 1 ? "şimdi" : m < 60 ? `${m} dk` : m < 1440 ? `${Math.floor(m / 60)} sa` : `${Math.floor(m / 1440)} g`;
};
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

const thumbs = new Map<number, Promise<string | null>>();
function Thumb({ id }: { id: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let ask = thumbs.get(id);
    if (!ask) {
      thumbs.set(id, (ask = invoke<string | null>("clip_thumb", { id })));
      if (thumbs.size > 200) thumbs.delete(thumbs.keys().next().value!);
      // A picture that is not there now may be the next time.
      ask.then((t) => { if (!t) thumbs.delete(id); }, () => thumbs.delete(id));
    }
    ask.then(setSrc).catch(() => { });
  }, [id]);
  return <div className="cb-shot">{src && <img src={src} alt="" draggable={false} />}</div>;
}

function Body({ item }: { item: Item }) {
  if (item.kind === "image") return (<><Thumb id={item.id} />{item.ocr && <span className="cb-ocr">{item.ocr}</span>}</>);
  if (item.kind === "color") return (<div className="cb-color"><i style={{ background: item.text.trim() }} /><code>{item.text.trim()}</code></div>);
  if (item.kind === "link") return (<div className="cb-link"><Globe size={16} /><div><b>{host(item.text)}</b><span>{item.text}</span></div></div>);
  if (item.kind === "file") {
    const paths = item.text.split("\n");
    return (
      <div className="cb-files">
        {paths.slice(0, 3).map((p) => <span key={p} title={p}><File size={13} />{p.split("\\").pop()}</span>)}
        {paths.length > 3 && <em>+{paths.length - 3} dosya</em>}
      </div>
    );
  }
  return <p className="cb-text">{item.text}</p>;
}

const fullText = (id: number) => invoke<string | null>("clip_text", { id }).then((t) => t ?? "");
const pasteText = (text: string) => invoke("clip_paste_text", { text }).catch(() => { });

/** The actions for one entry: converted pastes, then its folder. `naming` swaps the list for a name field. */
function Menu({ item, folders, onClose }: { item: Item; folders: string[]; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [naming, setNaming] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { fullText(item.id).then(setText); }, [item.id]);
  useEffect(() => { if (!naming) box.current?.focus(); }, [naming]);
  if (text === null) return null;

  const file = (folder: string) => { invoke("clip_file", { id: item.id, folder }); onClose(); };
  const actions: Action[] = [
    ...(item.kind === "color" ? colorFormats(text).map(([label, out]) => ({ label: `${label} olarak yapıştır`, hint: out, run: () => pasteText(out) })) : []),
    ...(item.kind === "text" || item.kind === "link" ? textActions(text).map(([label, out]) => ({ label, hint: out.slice(0, 40), run: () => pasteText(out) })) : []),
    ...(item.kind === "image" && text ? [{ label: "Resimdeki yazıyı yapıştır", hint: text.slice(0, 40), run: () => pasteText(text) }] : []),
    ...folders.filter((f) => f !== item.folder).map((f) => ({ label: `Klasöre taşı: ${f}`, run: () => file(f) })),
    ...(item.kind !== "color" && item.kind !== "file" && text.trim() ? [{ label: "Çevir", run: () => { invoke("translate_open", { text }).catch(() => { }); onClose(); } }] : []),
    ...(item.kind === "file" ? [1, 7].map((days) => ({ label: `Bağlantı al (${days} gün)`, hint: "internete yükler", run: () => { invoke("share_clip", { id: item.id, days }).catch(() => { }); onClose(); } })) : []),
    ...((item.kind === "link" || item.kind === "text") && text.length <= 1200 ? [{ label: "QR kod göster", hint: "telefondan okut", run: () => { invoke("qr_show", { text }).catch(() => { }); onClose(); } }] : []),
    { label: "Yeni klasör…", run: () => setNaming(true) },
    ...(item.folder ? [{ label: "Klasörden çıkar", run: () => file("") }] : []),
  ];
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "ArrowDown") setAt((at + 1) % actions.length);
    else if (e.key === "ArrowUp") setAt((at + actions.length - 1) % actions.length);
    else if (e.key === "Enter") actions[at]?.run();
    else if (e.key === "Escape") onClose();
    else return;
    e.preventDefault();
  };
  return (
    <div className="cb-shade" onClick={onClose}>
      <div className="cb-menu" ref={box} tabIndex={-1} onKeyDown={onKey} onClick={(e) => e.stopPropagation()}>
        {naming ? (
          <input autoFocus placeholder="Klasör adı, sonra Enter" maxLength={30} onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") onClose();
            if (e.key === "Enter" && e.currentTarget.value.trim()) file(e.currentTarget.value);
          }} />
        ) : actions.map((a, i) => (
          <button key={a.label} className={i === at ? "at" : ""} onMouseMove={() => setAt(i)} onClick={a.run}><span>{a.label}</span>{a.hint && <em>{a.hint}</em>}</button>
        ))}
      </div>
    </div>
  );
}

function Clipboard() {
  const [list, setList] = useState<List | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [at, setAt] = useState(0);
  const [sure, setSure] = useState(false);
  const [picked, setPicked] = useState<number[]>([]); // several entries, pasted together in this order
  const [menu, setMenu] = useState<Item | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLDivElement>(null);
  const items = list?.items ?? [];

  const read = useCallback(() => { invoke<List>("clip_list", { query, filter }).then(setList).catch(() => { }); }, [query, filter]);
  useEffect(() => { read(); }, [read]);
  useEffect(() => { setAt(0); }, [query, filter]);
  useEffect(() => { const un = listen("clips-changed", read); return () => { un.then((f) => f()); }; }, [read]);
  // Every time the window is shown again it starts clean.
  useEffect(() => {
    const un = appWindow.onFocusChanged(({ payload: focused }) => {
      if (!focused) return;
      setQuery(""); setFilter(""); setAt(0); setSure(false); setPicked([]); setMenu(null);
      invoke<List>("clip_list", { query: "", filter: "" }).then(setList).catch(() => { });
      requestAnimationFrame(() => input.current?.focus());
    });
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => { selected.current?.scrollIntoView({ block: "nearest" }); }, [at, list]);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 3000); return () => clearTimeout(t); }, [sure]);

  const paste = async (item: Item | undefined, plain: boolean) => {
    if (picked.length) return pasteText((await Promise.all(picked.map(fullText))).filter(Boolean).join("\n"));
    if (item) invoke("clip_paste", { id: item.id, plain }).catch(() => { });
  };
  const pick = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const closeMenu = () => { setMenu(null); requestAnimationFrame(() => input.current?.focus()); };
  const onKey = (e: React.KeyboardEvent) => {
    const item = items[at];
    if (e.key === "ArrowDown") setAt(Math.min(items.length - 1, at + 1));
    else if (e.key === "ArrowUp") setAt(Math.max(0, at - 1));
    else if (e.key === "Enter") paste(item, e.shiftKey);
    else if (e.key === "Escape") { if (picked.length) setPicked([]); else invoke("clip_hide"); }
    else if (e.ctrlKey && e.key.toLowerCase() === "k" && item) setMenu(item);
    else if (e.ctrlKey && e.key === " " && item) pick(item.id);
    else if (e.ctrlKey && /^[1-9]$/.test(e.key)) paste(items[Number(e.key) - 1], e.shiftKey);
    else if (e.ctrlKey && e.key.toLowerCase() === "p" && item) invoke("clip_pin", { id: item.id });
    else if (e.key === "Delete" && item && (e.ctrlKey || !query)) invoke("clip_delete", { id: item.id });
    else return;
    e.preventDefault();
  };

  return (
    <div className="cw cb" onKeyDown={onKey}>
      <div className="cb-head" data-tauri-drag-region>
        <span className="ui-tile" style={{ ["--tool" as string]: "#a78bfa" }}><ClipboardList size={17} /></span>
        <input ref={input} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ara (resimlerdeki yazıda da)" />
        <button onClick={() => invoke("clip_hide")} title="Kapat (Esc)" aria-label="Kapat"><X size={15} /></button>
      </div>
      <div className="cb-kinds">
        {[...KINDS, ...(list?.folders ?? []).map((f) => [`folder:${f}`, f])].map(([k, l]) => (
          <button key={k} className={k === filter ? "on" : ""} onClick={() => { setFilter(k); input.current?.focus(); }}>
            {k.startsWith("folder:") && <Folder size={11} />}{l}
          </button>
        ))}
      </div>
      <div className="cb-list">
        {list && items.length === 0 && <div className="cb-empty">{query || filter ? "Eşleşen kayıt yok." : "Bir şey kopyaladığında burada görünür."}</div>}
        {items.map((item, i) => (
          <div key={item.id} ref={i === at ? selected : null} className={`cb-item ${item.kind}${i === at ? " at" : ""}${picked.includes(item.id) ? " picked" : ""}`}
            onClick={(e) => (e.ctrlKey ? pick(item.id) : paste(item, e.shiftKey))} onContextMenu={(e) => { e.preventDefault(); setMenu(item); }} onMouseMove={() => i !== at && setAt(i)}>
            <span className="cb-no">{picked.includes(item.id) ? <Check size={12} /> : i < 9 ? i + 1 : ""}</span>
            <div className="cb-main">
              <Body item={item} />
              <div className="cb-meta">
                <span className="cb-kind">{NAME[item.kind]}{item.kind === "image" && ` ${item.width}×${item.height}`}</span>
                {item.folder && <span>{item.folder}</span>}<span>{item.app}</span><span>{ago(item.time)}</span>
              </div>
            </div>
            <div className="cb-act">
              <button className={item.pinned ? "on" : ""} title="Sabitle (Ctrl+P)" aria-label="Sabitle" onClick={(e) => { e.stopPropagation(); invoke("clip_pin", { id: item.id }); }}><Pin size={14} /></button>
              <button title="Diğer işlemler (sağ tık, Ctrl+K)" aria-label="Diğer işlemler" onClick={(e) => { e.stopPropagation(); setMenu(item); }}><MoreHorizontal size={14} /></button>
              <button title="Sil (Ctrl+Delete)" aria-label="Sil" onClick={(e) => { e.stopPropagation(); invoke("clip_delete", { id: item.id }); }}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
      {menu && <Menu item={menu} folders={list?.folders ?? []} onClose={closeMenu} />}
      <div className="cb-foot">
        <span title={`Sabitlenmeyenler ${list?.keep_days ?? 30} gün saklanır`}>{list?.paused ? "Kayıt duraklatıldı" : picked.length ? `${picked.length} seçili · Enter birlikte yapıştır` : `${list?.total ?? 0} kayıt · Enter yapıştır`}</span>
        <button onClick={() => invoke("clip_pause", { on: !list?.paused })} title={list?.paused ? "Kaydı sürdür" : "Kaydı duraklat"} aria-label={list?.paused ? "Kaydı sürdür" : "Kaydı duraklat"}>{list?.paused ? <Play size={14} /> : <Pause size={14} />}</button>
        <button className={sure ? "sure" : ""} onClick={() => { if (!sure) return setSure(true); setSure(false); invoke("clear_clipboard_history"); }}>{sure ? "Sabitler hariç hepsi silinsin mi?" : "Temizle"}</button>
      </div>
    </div>
  );
}

function Root() {
  useEffect(() => initTheme(), []);
  useEffect(() => {
    appWindow.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] }).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => e.preventDefault();
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  return <Clipboard />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Root /></Boundary></StrictMode>);
