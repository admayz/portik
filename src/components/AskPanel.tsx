/** The notch's question and translation panel: Alt+Shift+A asks OpenCode, Alt+Shift+Y translates what is typed. */
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Copy, Languages, MessageCircle, SendHorizontal } from "lucide-react";
import "./AskPanel.css";

export type AskTab = "ask" | "translate";
type Turn = { role: "me" | "it"; text: string; failed?: boolean };

// Kept here, not in the component, so closing the notch does not end the conversation.
let history: Turn[] = [];
let session = "";
let typed = "";

const copy = (text: string) => invoke("copy_to_clipboard", { text }).catch(() => { });

function Chat({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const [turns, setTurns] = useState<Turn[]>(history);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { history = turns; }, [turns]);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);
  useEffect(() => { const t = setTimeout(() => box.current?.focus(), 120); return () => clearTimeout(t); }, []);

  const send = async () => {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft("");
    setTurns((t) => [...t, { role: "me", text: question }]);
    setBusy(true);
    const next = await invoke<{ text: string; session: string }>("ask_opencode", { prompt: question, session }).then(
      (a) => { session = a.session; return { role: "it", text: a.text } as Turn; },
      (e) => ({ role: "it", text: String(e), failed: true }) as Turn,
    );
    setTurns((t) => [...t, next]);
    setBusy(false);
    box.current?.focus();
  };
  const last = [...turns].reverse().find((t) => t.role === "it" && !t.failed);

  return (
    <>
      <div className="ap-chat" data-user-text>
        {turns.length === 0 && <p className="ap-quiet">Bir şey sor. Cevabı OpenCode verir; dosyalarına dokunmaz.</p>}
        {turns.map((t, i) => <div key={i} className={`ap-turn ${t.role}${t.failed ? " failed" : ""}`}>{t.text}</div>)}
        {busy && <div className="ap-turn it ap-quiet">Düşünüyor…</div>}
        <div ref={end} />
      </div>
      <div className="ap-row">
        <textarea ref={box} value={draft} rows={1} spellCheck={false} placeholder="Sor ve Enter'a bas"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="go" disabled={busy || !draft.trim()} onClick={send} aria-label="Gönder"><SendHorizontal size={15} /></button>
        <button disabled={!last} onClick={() => last && copy(last.text)} aria-label="Son cevabı kopyala" title="Son cevabı kopyala"><Copy size={14} /></button>
      </div>
    </>
  );
}

function Typed() {
  const [source, setSource] = useState(typed);
  const [answer, setAnswer] = useState<{ text?: string; error?: string }>({});
  const asked = useRef(0);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { typed = source; }, [source]);
  useEffect(() => { const t = setTimeout(() => box.current?.focus(), 120); return () => clearTimeout(t); }, []);
  // Typing translates once the hands pause.
  useEffect(() => {
    const mine = ++asked.current;
    if (!source.trim()) { setAnswer({}); return; }
    const wait = setTimeout(async () => {
      const next = await invoke<string>("translate_text", { text: source }).then((t) => ({ text: t }), (e) => ({ error: String(e) }));
      if (asked.current === mine) setAnswer(next);
    }, 600);
    return () => clearTimeout(wait);
  }, [source]);

  return (
    <>
      <textarea ref={box} className="ap-source" value={source} spellCheck={false} placeholder="Çevrilecek yazıyı yaz"
        onChange={(e) => setSource(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && answer.text) { e.preventDefault(); copy(answer.text); } }} />
      <div className={`ap-out${answer.text ? "" : " ap-quiet"}`} data-user-text>
        {answer.text ?? answer.error ?? (source.trim() ? "Çevriliyor…" : "Enter çeviriyi kopyalar")}
      </div>
    </>
  );
}

export function AskPanel({ tab, onTab, onClose }: { tab: AskTab; onTab: (tab: AskTab) => void; onClose: () => void }) {
  const [thinking, setThinking] = useState(false);

  // The notch takes the keyboard while it is open, and closes when something else gets it.
  useEffect(() => {
    invoke("set_window_keyboard_focus", { enabled: true }).catch(() => { });
    const opened = Date.now();
    const un = getCurrentWebviewWindow().onFocusChanged(({ payload }) => { if (!payload && Date.now() - opened > 600) onClose(); });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => {
      invoke("set_window_keyboard_focus", { enabled: false }).catch(() => { });
      un.then((f) => f());
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
    <div className="ap">
      <div className="ap-head">
        <span className={`ap-eyes${thinking ? " on" : ""}`} aria-hidden="true"><i /><i /></span>
        <button className={tab === "ask" ? "on" : ""} onClick={() => onTab("ask")}><MessageCircle size={13} />Sor</button>
        <button className={tab === "translate" ? "on" : ""} onClick={() => onTab("translate")}><Languages size={13} />Çeviri</button>
      </div>
      {tab === "ask" ? <Chat onBusy={setThinking} /> : <Typed />}
    </div>
  );
}
