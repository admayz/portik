/** The notch's question and translation panel: Alt+Shift+A asks OpenCode, Alt+Shift+Y translates what is typed. */
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Languages } from "lucide-react";
import "./AskPanel.css";

export type AskTab = "ask" | "translate";
type Turn = { role: "me" | "it"; text: string; failed?: boolean };

// Kept here, not in the component, so closing the notch does not end the conversation.
let history: Turn[] = [];
let session = "";
let typed = "";

const copy = (text: string) => invoke("copy_to_clipboard", { text }).catch(() => { });

export function AskPanel({ tab, onTab, onClose }: { tab: AskTab; onTab: (tab: AskTab) => void; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(history);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(typed);
  const [answer, setAnswer] = useState<{ text?: string; error?: string }>({});
  const asked = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const translating = tab === "translate";

  useEffect(() => { history = turns; }, [turns]);
  useEffect(() => { typed = source; }, [source]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);
  useEffect(() => { const t = setTimeout(() => box.current?.focus(), 120); return () => clearTimeout(t); }, [tab]);

  // The notch takes the keyboard while it is open, and closes when something else gets it.
  useEffect(() => {
    invoke("set_window_keyboard_focus", { enabled: true }).catch(() => { });
    const opened = Date.now();
    // A flicker of focus (the Alt key, a click inside) does not count.
    const un = getCurrentWebviewWindow().onFocusChanged(({ payload }) => {
      if (payload || Date.now() - opened < 600) return;
      setTimeout(() => { if (!document.hasFocus()) onClose(); }, 300);
    });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => {
      invoke("set_window_keyboard_focus", { enabled: false }).catch(() => { });
      un.then((f) => f());
      window.removeEventListener("keydown", key);
    };
  }, []);

  // Typed text translates once the hands pause.
  useEffect(() => {
    const mine = ++asked.current;
    if (!source.trim()) { setAnswer({}); return; }
    const wait = setTimeout(async () => {
      const next = await invoke<string>("translate_text", { text: source }).then((t) => ({ text: t }), (e) => ({ error: String(e) }));
      if (asked.current === mine) setAnswer(next);
    }, 600);
    return () => clearTimeout(wait);
  }, [source]);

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

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    if (translating) { if (answer.text) copy(answer.text); } else send();
  };

  return (
    <div className="ap">
      <div className="ap-bar">
        <span className={`ap-eyes${busy ? " on" : ""}`} aria-hidden="true"><i /><i /></span>
        <textarea ref={box} rows={1} spellCheck={false} value={translating ? source : draft}
          placeholder={translating ? "Çevrilecek yazıyı yaz" : "Bir şey sor"}
          onChange={(e) => (translating ? setSource(e.target.value) : setDraft(e.target.value))}
          onKeyDown={onKey} />
        <button className={translating ? "on" : ""} onClick={() => onTab(translating ? "ask" : "translate")} aria-label="Çeviri" title="Çeviri (Alt+Shift+Y)"><Languages size={17} /></button>
      </div>
      {translating ? (
        <div className={`ap-body ap-out${answer.text ? "" : " ap-quiet"}`} data-user-text>
          {answer.text ?? answer.error ?? (source.trim() ? "Çevriliyor…" : "Enter çeviriyi kopyalar")}
        </div>
      ) : (
        <div className="ap-body" data-user-text>
          {turns.length === 0 && <p className="ap-quiet">Cevabı OpenCode verir; dosyalarına dokunmaz.</p>}
          {turns.map((t, i) => (
            <div key={i} className={`ap-turn ${t.role}${t.failed ? " failed" : ""}`} onDoubleClick={() => t.role === "it" && copy(t.text)}>{t.text}</div>
          ))}
          {busy && <div className="ap-turn it ap-quiet">Düşünüyor…</div>}
          <div ref={end} />
        </div>
      )}
    </div>
  );
}
