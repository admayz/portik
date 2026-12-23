/** The notch's question and translation panel: Alt+Shift+A asks OpenCode, Alt+Shift+Y translates what is typed. */
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Clipboard, Languages, Trash2, X } from "lucide-react";
import { Picker } from "./Picker";
import "./AskPanel.css";

export type AskTab = "ask" | "translate";
type Turn = { role: "me" | "it"; text: string; failed?: boolean };

// Kept here, not in the component, so closing the notch does not end the conversation.
const load = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") as T; } catch { return fallback; } };
let history: Turn[] = load("portik-ask-turns", []);
let session: string = load("portik-ask-session", "");
let typed = "";
const keep = () => localStorage.setItem("portik-ask-turns", JSON.stringify(history.slice(-30)));
const add = (turn: Turn) => { history = [...history, turn]; keep(); window.dispatchEvent(new Event("ask-turns")); };
// Something the notch was opened with: a selection to ask about, a text to translate, or a finished translation.
export type Fill = { kind: "context" | "source" | "result"; text: string };
let pending: Fill | null = null;
export const giveAsk = (fill: Fill) => { pending = fill; window.dispatchEvent(new Event("ask-pending")); };
const LANGS = ["Turkish", "English", "German", "French", "Spanish", "Italian", "Russian", "Arabic", "Japanese", "Korean", "Chinese", "Portuguese", "Dutch", "Polish", "Swedish", "Greek", "Ukrainian", "Persian", "Hindi", "Indonesian", "Azerbaijani", "Kurdish"];
const LANG_TR: Record<string, string> = { auto: "Algıla", Turkish: "Türkçe", English: "İngilizce", German: "Almanca", French: "Fransızca", Spanish: "İspanyolca", Italian: "İtalyanca", Russian: "Rusça", Arabic: "Arapça", Japanese: "Japonca", Korean: "Korece", Chinese: "Çince", Portuguese: "Portekizce", Dutch: "Felemenkçe", Polish: "Lehçe", Swedish: "İsveççe", Greek: "Yunanca", Ukrainian: "Ukraynaca", Persian: "Farsça", Hindi: "Hintçe", Indonesian: "Endonezce", Azerbaijani: "Azerice", Kurdish: "Kürtçe" };
const CHOICES = LANGS.map((l) => ({ value: l, label: LANG_TR[l] }));
const FROM = [{ value: "auto", label: LANG_TR.auto }, ...CHOICES];
const TO = [{ value: "auto", label: "Otomatik (TR ⇄ EN)" }, ...CHOICES];
// Chosen in Settings; empty means the built-in one.
const model = () => localStorage.getItem("portik-ask-model") || undefined;
let fromLang = "auto";
let toLang = "auto";
const LIMIT = 800;

const copy = (text: string) => invoke("copy_to_clipboard", { text }).catch(() => { });

export function AskPanel({ tab, onTab, onClose }: { tab: AskTab; onTab: (tab: AskTab) => void; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(history);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(typed);
  const [from, setFrom] = useState(fromLang);
  const [to, setTo] = useState(toLang);
  const [answer, setAnswer] = useState<{ text?: string; error?: string }>({});
  const [context, setContext] = useState("");
  const fromScreen = useRef(false);
  const asked = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const translating = tab === "translate";

  useEffect(() => {
    history = turns;
    keep();
  }, [turns]);
  useEffect(() => {
    const refresh = () => setTurns(history);
    window.addEventListener("ask-turns", refresh);
    return () => window.removeEventListener("ask-turns", refresh);
  }, []);
  // Whatever the notch was opened with goes where it belongs.
  useEffect(() => {
    const take = () => {
      const fill = pending;
      pending = null;
      if (!fill) return;
      if (fill.kind === "context") setContext(fill.text.slice(0, 4000));
      else if (fill.kind === "source") setSource(fill.text.slice(0, LIMIT));
      else { fromScreen.current = true; setSource(""); setAnswer({ text: fill.text }); }
    };
    take();
    window.addEventListener("ask-pending", take);
    return () => window.removeEventListener("ask-pending", take);
  }, []);
  useEffect(() => { typed = source; fromLang = from; toLang = to; }, [source, from, to]);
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
    if (!source.trim()) { if (!fromScreen.current) setAnswer({}); return; }
    fromScreen.current = false;
    const wait = setTimeout(async () => {
      const next = await invoke<string>("translate_to", { text: source, from, to, model: model() }).then((t) => ({ text: t }), (e) => ({ error: String(e) }));
      if (asked.current === mine) setAnswer(next);
    }, 600);
    return () => clearTimeout(wait);
  }, [source, from, to]);

  const send = async () => {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft("");
    const prompt = context ? `The user selected this text:\n"""\n${context}\n"""\n\n${question}` : question;
    add({ role: "me", text: context ? `«${context.slice(0, 60).replace(/\s+/g, " ")}${context.length > 60 ? "…" : ""}»  ${question}` : question });
    setBusy(true);
    const next = await invoke<{ text: string; session: string }>("ask_opencode", { prompt, session, model: model() }).then(
      (a) => { session = a.session; localStorage.setItem("portik-ask-session", JSON.stringify(session)); return { role: "it", text: a.text } as Turn; },
      (e) => ({ role: "it", text: String(e), failed: true }) as Turn,
    );
    add(next);
    setBusy(false);
    box.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    if (translating) { if (answer.text) copy(answer.text); } else send();
  };

  const addClipboard = () => invoke<string[]>("get_clipboard_history").then((h) => h[0] && setContext(h[0].slice(0, 4000))).catch(() => { });
  const swap = () => { if (from === "auto" || to === "auto") return; setFrom(to); setTo(from); if (answer.text) setSource(answer.text); };

  if (translating) {
    return (
      <div className="ap">
        <div className="ap-bar ap-top">
          <span className="ap-eyes" aria-hidden="true"><i /><i /></span>
          <b>Çeviri</b>
          <button className="on" onClick={() => onTab("ask")} aria-label="Sor" title="Sor (Alt+Shift+A)"><Languages size={17} /></button>
        </div>
        <div className="ap-langs">
          <Picker label="Kaynak dil" value={from} choices={FROM} onChange={setFrom} />
          <button className="ap-swap" onClick={swap} aria-label="Dilleri değiştir">⇄</button>
          <Picker label="Hedef dil" value={to} choices={TO} onChange={setTo} />
        </div>
        <div className="ap-pair">
          <div className="ap-box">
            <textarea ref={box} spellCheck={false} maxLength={LIMIT} value={source} placeholder="Çevrilecek yazıyı yaz" onChange={(e) => setSource(e.target.value)} onKeyDown={onKey} />
            <span className="ap-count">{source.length} / {LIMIT}</span>
          </div>
          <div className="ap-box" data-user-text>
            <div className={`ap-result${answer.text ? "" : " ap-quiet"}`}>{answer.text ?? answer.error ?? (source.trim() ? "Çevriliyor…" : "")}</div>
            <button className="ap-copy" disabled={!answer.text} onClick={() => answer.text && copy(answer.text)}>Kopyala</button>
          </div>
        </div>
        <div className="ap-hint">Enter çeviriyi kopyalar · Shift+Enter yeni satır · Esc kapat</div>
      </div>
    );
  }

  return (
    <div className="ap">
      <div className="ap-bar">
        <span className={`ap-eyes${busy ? " on" : ""}`} aria-hidden="true"><i /><i /></span>
        <textarea ref={box} rows={1} spellCheck={false} value={draft} placeholder="Bir şey sor" onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} />
        <button onClick={addClipboard} aria-label="Panoyu ekle" title="Panodaki yazıyı ekle"><Clipboard size={16} /></button>
        {turns.length > 0 && <button onClick={() => { setTurns([]); session = ""; localStorage.removeItem("portik-ask-session"); }} aria-label="Sohbeti temizle" title="Sohbeti temizle"><Trash2 size={16} /></button>}
        <button onClick={() => onTab("translate")} aria-label="Çeviri" title="Çeviri (Alt+Shift+Y)"><Languages size={17} /></button>
      </div>
      {context && <div className="ap-chip"><span>{context}</span><button onClick={() => setContext("")} aria-label="Kaldır"><X size={13} /></button></div>}
      <div className="ap-body" data-user-text>
        {turns.map((t, i) => (
          <div key={i} className={`ap-turn ${t.role}${t.failed ? " failed" : ""}`} onDoubleClick={() => t.role === "it" && copy(t.text)}>{t.text}</div>
        ))}
        {busy && <div className="ap-turn it ap-quiet">Düşünüyor…</div>}
        <div ref={end} />
      </div>
    </div>
  );
}
