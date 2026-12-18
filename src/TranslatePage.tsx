import "./uiEnglish";
/** One small window, two jobs: translate (selected, copied or typed text) and ask a question to OpenCode. */
import './platform';
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { ClipboardPaste, Copy, Languages, MessageCircle, SendHorizontal, X } from "lucide-react";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./TranslatePage.css";

const appWindow = getCurrentWebviewWindow();
const hide = () => invoke("popup_hide").catch(() => { });
/** What the backend sends to open the question tab (see translate.rs). */
const ASK = "\u0001ask";

type Tab = "translate" | "ask";
type Turn = { role: "me" | "it"; text: string; failed?: boolean };

function Ask({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const session = useRef("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);

  const send = async () => {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft("");
    setTurns((t) => [...t, { role: "me", text: question }]);
    setBusy(true);
    const next = await invoke<{ text: string; session: string }>("ask_opencode", { prompt: question, session: session.current }).then(
      (a) => { session.current = a.session; return { role: "it", text: a.text } as Turn; },
      (e) => ({ role: "it", text: String(e), failed: true }) as Turn,
    );
    setTurns((t) => [...t, next]);
    setBusy(false);
    box.current?.focus();
  };
  const last = [...turns].reverse().find((t) => t.role === "it" && !t.failed);

  return (
    <>
      <div className="tl-chat" data-user-text>
        {turns.length === 0 && <p className="quiet">Bir şey sor. Cevabı OpenCode verir; dosyalarına dokunmaz.</p>}
        {turns.map((t, i) => <div key={i} className={`tl-turn ${t.role}${t.failed ? " failed" : ""}`}>{t.text}</div>)}
        {busy && <div className="tl-turn it quiet">Düşünüyor…</div>}
        <div ref={end} />
      </div>
      <div className="tl-ask">
        <textarea ref={box} value={draft} rows={1} spellCheck={false} placeholder="Sor ve Enter'a bas"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); send(); } }} />
        <button className="go" disabled={busy || !draft.trim()} onClick={send} aria-label="Gönder"><SendHorizontal size={15} /></button>
        <button disabled={!last} onClick={() => last && invoke("copy_to_clipboard", { text: last.text })} aria-label="Son cevabı kopyala" title="Son cevabı kopyala"><Copy size={14} /></button>
      </div>
    </>
  );
}

function Translate() {
  const [tab, setTab] = useState<Tab>("translate");
  const [thinking, setThinking] = useState(false);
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
  // Typing translates once the hands pause.
  useEffect(() => {
    const wait = setTimeout(() => ask(source), 600);
    return () => clearTimeout(wait);
  }, [source]);

  useEffect(() => initTheme(), []);
  useEffect(() => {
    const load = async () => {
      const text = await invoke<string | null>("translate_pending");
      if (text === null) return;
      if (text === ASK) return setTab("ask");
      setTab("translate");
      // An empty string is the window opened for typing.
      setSource(text);
      setAnswer({});
      if (!text) setTimeout(() => box.current?.focus(), 50);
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
      else if (tab !== "translate") return;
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
      <header data-tauri-drag-region>
        <span className={`tl-eyes${thinking ? " on" : ""}`} aria-hidden="true"><i /><i /></span>
        <div className="tl-tabs">
          <button className={tab === "translate" ? "on" : ""} onClick={() => setTab("translate")}><Languages size={14} />Çeviri</button>
          <button className={tab === "ask" ? "on" : ""} onClick={() => setTab("ask")}><MessageCircle size={14} />Sor</button>
        </div>
        <span data-tauri-drag-region style={{ flex: 1 }} />
        <button aria-label="Kapat" onClick={hide}><X size={15} /></button>
      </header>
      {tab === "ask" ? <Ask onBusy={setThinking} /> : (
        <>
          <textarea ref={box} className="tl-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Çevrilecek yazıyı yaz" spellCheck={false} />
          <div className={`tl-text${answer.text ? "" : " quiet"}`}>{answer.text ?? answer.error ?? (source.trim() ? "Çevriliyor…" : "")}</div>
          <footer>
            <button disabled={!answer.text} onClick={paste} title="Shift+Enter"><ClipboardPaste size={14} />Yerine yapıştır</button>
            <button className="go" disabled={!answer.text} onClick={copy} title="Enter"><Copy size={14} />Kopyala</button>
          </footer>
        </>
      )}
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Translate /></StrictMode>);
