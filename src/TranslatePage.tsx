import "./uiEnglish";
/** The translation window for selected or clipboard text: copy it, or paste it over the selection. */
import './platform';
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { ClipboardPaste, Copy, Languages, X } from "lucide-react";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./TranslatePage.css";

const appWindow = getCurrentWebviewWindow();
const hide = () => invoke("popup_hide").catch(() => { });
function Translate() {
  const [source, setSource] = useState("");
  const [answer, setAnswer] = useState<{ text?: string; error?: string }>({});
  const asked = useRef(0);
  const box = useRef<HTMLTextAreaElement>(null);

  const ask = async (text: string) => {
    const mine = ++asked.current;
    if (!text.trim()) return setAnswer({});
    const next = await invoke<string>("translate_text", { text }).then((t) => ({ text: t }), (e) => ({ error: String(e) }));
    if (asked.current === mine) setAnswer(next);
  };
  // The same text opened twice must still be asked for.
  const [round, setRound] = useState(0);
  // Typing translates once the hands pause.
  useEffect(() => {
    const wait = setTimeout(() => ask(source), 600);
    return () => clearTimeout(wait);
  }, [source, round]);

  useEffect(() => initTheme(), []);
  useEffect(() => {
    const load = async () => {
      const text = await invoke<string | null>("translate_pending");
      if (text === null) return;
      setSource(text);
      setAnswer({});
      setRound((n) => n + 1);
    };
    load();
    appWindow.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] }).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const un = appWindow.onFocusChanged(({ payload }) => { if (payload) load(); });
    return () => { un.then((f) => f()); };
  }, []);

  const copy = () => { if (answer.text) invoke("copy_to_clipboard", { text: answer.text }).finally(hide); };
  const paste = () => { if (answer.text) invoke("clip_paste_text", { text: answer.text }).catch(() => { }); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
      else if (e.key === "Enter" && e.shiftKey) paste();
      else if (e.key === "Enter") copy();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <div className="cw tl">
      <header data-tauri-drag-region><span className="ui-tile" style={{ ["--tool" as string]: "#fbbf24" }}><Languages size={17} /></span><b data-tauri-drag-region>Çeviri</b><button aria-label="Kapat" onClick={hide}><X size={15} /></button></header>
      <>
          <textarea ref={box} className="tl-source" value={source} onChange={(e) => { asked.current++; setAnswer({}); setSource(e.target.value); }} placeholder="Çevrilecek yazıyı yaz" spellCheck={false} />
          <div className={`tl-text${answer.text ? "" : " quiet"}`}>{answer.text ?? answer.error ?? (source.trim() ? "Çevriliyor…" : "")}</div>
          <footer>
            <button disabled={!answer.text} onClick={paste} title="Shift+Enter"><ClipboardPaste size={14} />Yerine yapıştır</button>
            <button className="go" disabled={!answer.text} onClick={copy} title="Enter"><Copy size={14} />Kopyala</button>
          </footer>
      </>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Translate /></Boundary></StrictMode>);
