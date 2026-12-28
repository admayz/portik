/** The notch's question and translation panel: Alt+Shift+A asks the AI chosen in Settings, Alt+Shift+Y translates what is typed. */
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Clipboard, Languages, Trash2, X } from "lucide-react";
import { Picker } from "./Picker";
import { takeKeyboard } from "../keyboardHold";
import { english } from "../uiEnglish";
import { uiLanguage } from "../i18n";
import { fromDataUrl, shrink } from "../picture";
import "./AskPanel.css";

export type AskTab = "ask" | "translate";
/** `prompt`: what was sent, when the bubble shows less than that. */
type Turn = { role: "me" | "it"; text: string; prompt?: string; pictures?: string[]; failed?: boolean };

// Kept here, not in the component, so closing the notch does not end the conversation.
// Memory only: chats can hold selected text. Older versions wrote them to disk.
localStorage.removeItem("portik-ask-turns");
localStorage.removeItem("portik-ask-session");
let history: Turn[] = [];
let session = "";
let chat = 0; // goes up when the chat is cleared, so an answer still on its way does not bring it back
let typed = "";
const add = (turn: Turn) => { history = [...history, turn]; window.dispatchEvent(new Event("ask-turns")); };
// Something the notch was opened with: a selection to ask about, a text to translate, or a finished translation.
export type Fill = { kind: "context" | "source" | "result" | "picture"; text: string };
let pending: Fill | null = null;
export const giveAsk = (fill: Fill) => { pending = fill; window.dispatchEvent(new Event("ask-pending")); };
const LANGS = ["Turkish", "English", "German", "French", "Spanish", "Italian", "Russian", "Arabic", "Japanese", "Korean", "Chinese", "Portuguese", "Dutch", "Polish", "Swedish", "Greek", "Ukrainian", "Persian", "Hindi", "Indonesian", "Azerbaijani", "Kurdish"];
const LANG_TR: Record<string, string> = { auto: "Algıla", Turkish: "Türkçe", English: "İngilizce", German: "Almanca", French: "Fransızca", Spanish: "İspanyolca", Italian: "İtalyanca", Russian: "Rusça", Arabic: "Arapça", Japanese: "Japonca", Korean: "Korece", Chinese: "Çince", Portuguese: "Portekizce", Dutch: "Felemenkçe", Polish: "Lehçe", Swedish: "İsveççe", Greek: "Yunanca", Ukrainian: "Ukraynaca", Persian: "Farsça", Hindi: "Hintçe", Indonesian: "Endonezce", Azerbaijani: "Azerice", Kurdish: "Kürtçe" };
const CHOICES = LANGS.map((l) => ({ value: l, label: LANG_TR[l] }));
const FROM = [{ value: "auto", label: LANG_TR.auto }, ...CHOICES];
const TO = [{ value: "auto", label: "Otomatik (TR ⇄ EN)" }, ...CHOICES];
// Versions that kept OpenCode's model in this browser store only: Rust reads the settings file.
const oldModel = localStorage.getItem("portik-ask-model");
if (oldModel) invoke<Record<string, unknown>>("load_settings").then((s) => { if (s["portik-ask-model"] === undefined) return invoke("save_setting", { key: "portik-ask-model", value: oldModel }); }).catch(() => { });

const PICTURES = 4;
/** The conversation as it is sent: questions that got no answer are left out. */
const told = () => {
  let room = PICTURES; // the newest pictures go along, older ones are left behind
  return history
    .filter((t, i) => !t.failed && !history[i + 1]?.failed)
    .reverse()
    .map((t) => {
      const all = t.pictures ?? [];
      const pictures = all.slice(Math.max(0, all.length - room));
      room -= pictures.length;
      return { me: t.role === "me", text: t.prompt ?? t.text, pictures: pictures.map((p) => p.slice(p.indexOf(",") + 1)) };
    })
    .reverse();
};

// Failures from Rust are Turkish, and the panel's text is not translated because the rest of it is the user's.
const say = (e: unknown) => (uiLanguage() === "tr" ? String(e) : english(String(e)));
const SETUP = "Ayarlar › Sor ve çeviri";
const needsSetup = (text?: string) => !!text && (text.includes(SETUP) || text.includes(english(SETUP)));
const openSetup = async () => {
  // A Settings window that is only now being created misses the event.
  localStorage.setItem("settings-goto", "ask");
  await invoke("open_settings_window").catch(() => { });
  await emit("settings-navigate", "ask");
};
let fromLang = "auto";
let toLang = "auto";
// The last typed translation, so opening the panel again does not send the text again.
let translated: { key: string; text: string } | null = null;
// Another service or model may say it differently.
listen<{ key?: string }>("settings-changed", (e) => { if (/^portik-(ask|translate)-/.test(e.payload?.key ?? "")) translated = null; }).catch(() => { });
const LIMIT = 800;

const copy = (text: string) => invoke("copy_to_clipboard", { text }).catch(() => { });

/** What the panel holds, so the notch is only as tall as it needs: nothing yet, a text to ask about, or a chat. */
export type AskRoom = "empty" | "context" | "picture" | "chat";
export const askRoom = (): AskRoom => (history.length ? "chat" : "empty");

export function AskPanel({ tab, onTab, onRoom, onClose }: { tab: AskTab; onTab: (tab: AskTab) => void; onRoom: (room: AskRoom) => void; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(history);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(typed);
  const [from, setFrom] = useState(fromLang);
  const [to, setTo] = useState(toLang);
  const [answer, setAnswer] = useState<{ text?: string; error?: string }>({});
  const [context, setContext] = useState("");
  const [pictures, setPictures] = useState<string[]>([]);
  const fromScreen = useRef(false); // the answer came with the panel; typing replaces it
  const asked = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const translating = tab === "translate";
  const room: AskRoom = turns.length || busy ? "chat" : pictures.length ? "picture" : context ? "context" : "empty";
  const addPicture = (url: string) => setPictures((p) => (p.length < PICTURES ? [...p, url] : p));
  useEffect(() => onRoom(room), [room]);
  const type = (text: string) => { fromScreen.current = false; setSource(text); };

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
      if (fill.kind === "picture") addPicture(fill.text);
      else if (fill.kind === "context") setContext(fill.text.slice(0, 4000));
      else if (fill.kind === "source") type(fill.text.slice(0, LIMIT));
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
    const release = takeKeyboard();
    const opened = Date.now();
    // A flicker of focus (the Alt key, a click inside) does not count.
    const un = getCurrentWebviewWindow().onFocusChanged(({ payload }) => {
      if (payload || Date.now() - opened < 600) return;
      setTimeout(() => { if (!document.hasFocus()) onClose(); }, 300);
    });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => {
      release();
      un.then((f) => f());
      window.removeEventListener("keydown", key);
    };
  }, []);

  // Typed text translates once the hands pause.
  useEffect(() => {
    if (!translating) return;
    const mine = ++asked.current;
    if (fromScreen.current) return;
    if (!source.trim()) { setAnswer({}); return; }
    const key = JSON.stringify([source, from, to]);
    if (translated?.key === key) { setAnswer({ text: translated.text }); return; }
    const wait = setTimeout(async () => {
      const next = await invoke<string>("translate_to", { text: source, from, to }).then((t) => { translated = { key, text: t }; return { text: t }; }, (e) => ({ error: say(e) }));
      if (asked.current === mine) setAnswer(next);
    }, 600);
    return () => clearTimeout(wait);
  }, [source, from, to, translating]);

  const send = async () => {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft("");
    const prompt = context ? `The user selected this text:\n"""\n${context}\n"""\n\n${question}` : question;
    add({ role: "me", text: context ? `«${context.slice(0, 60).replace(/\s+/g, " ")}${context.length > 60 ? "…" : ""}»  ${question}` : question, prompt, pictures });
    setPictures([]);
    setBusy(true);
    const mine = chat;
    const next = await invoke<{ text: string; session: string }>("ask", { turns: told(), session }).then(
      (a) => { if (chat === mine) session = a.session; return { role: "it", text: a.text } as Turn; },
      (e) => ({ role: "it", text: say(e), failed: true }) as Turn,
    );
    if (chat === mine) add(next);
    setBusy(false);
    box.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    if (translating) { if (answer.text) copy(answer.text); } else send();
  };

  const addClipboard = async () => {
    const picture = await invoke<string | null>("clip_newest_picture").catch(() => null);
    if (picture) return addPicture(await shrink(fromDataUrl(picture)));
    const [text] = await invoke<string[]>("get_clipboard_history").catch(() => [] as string[]);
    if (text) setContext(text.slice(0, 4000));
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault();
    files.forEach((f) => shrink(f).then(addPicture).catch(() => { }));
  };
  const swap = () => { if (from === "auto" || to === "auto") return; setFrom(to); setTo(from); if (answer.text) type(answer.text); };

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
            <textarea ref={box} spellCheck={false} maxLength={LIMIT} value={source} placeholder="Çevrilecek yazıyı yaz" onChange={(e) => type(e.target.value)} onKeyDown={onKey} />
            <span className="ap-count">{source.length} / {LIMIT}</span>
          </div>
          <div className="ap-box" data-user-text>
            <div className={`ap-result${answer.text ? "" : " ap-quiet"}`}>{answer.text ?? answer.error ?? (source.trim() ? "Çevriliyor…" : "")}</div>
            {needsSetup(answer.error) && <button className="ap-setup" onClick={openSetup}>{say("Ayarları aç")}</button>}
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
        <textarea ref={box} rows={1} spellCheck={false} value={draft} placeholder="Bir şey sor" onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onPaste={onPaste} />
        <button onClick={addClipboard} aria-label="Panodakini ekle" title="Panodaki yazıyı ya da resmi ekle (Ctrl+V)"><Clipboard size={16} /></button>
        {turns.length > 0 && <button onClick={() => { chat++; history = []; session = ""; setTurns([]); }} aria-label="Sohbeti temizle" title="Sohbeti temizle"><Trash2 size={16} /></button>}
        <button onClick={() => onTab("translate")} aria-label="Çeviri" title="Çeviri (Alt+Shift+Y)"><Languages size={17} /></button>
      </div>
      {pictures.length > 0 && (
        <div className="ap-pictures">
          {pictures.map((p, i) => (
            <span key={i}><img src={p} alt="" /><button onClick={() => setPictures((all) => all.filter((_, n) => n !== i))} aria-label="Resmi kaldır" title="Resmi kaldır"><X size={12} /></button></span>
          ))}
        </div>
      )}
      {context && <div className="ap-chip"><span>{context}</span><button onClick={() => setContext("")} aria-label="Kaldır"><X size={13} /></button></div>}
      {room !== "chat" && <div className="ap-hint ap-start">Enter sorar · Shift+Enter yeni satır · Esc kapat</div>}
      <div className="ap-body" data-user-text>
        {turns.map((t, i) => (
          <div key={i} className={`ap-turn ${t.role}${t.failed ? " failed" : ""}`} onDoubleClick={() => t.role === "it" && copy(t.text)}>{t.pictures?.map((p, n) => <img key={n} src={p} alt="" />)}{t.text}{t.failed && needsSetup(t.text) && <button className="ap-setup" onClick={openSetup}>{say("Ayarları aç")}</button>}</div>
        ))}
        {busy && <div className="ap-turn it ap-quiet">Düşünüyor…</div>}
        <div ref={end} />
      </div>
    </div>
  );
}
