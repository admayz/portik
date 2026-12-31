import "./uiEnglish";
/** The speech of a recording as text, and a summary of it. transcribe.rs does the work; nothing is sent before Başlat. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { Copy, Folder, Save, Sparkles } from "lucide-react";
import { Boundary } from "./components/Boundary";
import { FileTile } from "./components/FileTile";
import { Picker } from "./components/Picker";
import { WindowControls } from "./components/WindowControls";
import { NAMES } from "./aiNames";
import { uiLanguage } from "./i18n";
import { initTheme } from "./theme";
import { windowAcrylic } from "./windowAcrylic";
import "./Calendar.css";
import "./ConverterPage.css";
import "./TranscriptPage.css";

const appWindow = getCurrentWebviewWindow();

type State = {
  id: number; name: string; seconds: number; provider: string | null; services: string[]; asker: string | null;
  state: "idle" | "busy" | "done" | "failed" | "stopped"; percent: number; text: string; error: string;
  summary: { busy: boolean; text: string; error: string };
};

const FILES = ["mp4", "m4v", "mov", "mkv", "webm", "avi", "wmv", "asf", "3gp", "mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "wma"];
const clock = (s: number) => [s >= 3600 ? Math.floor(s / 3600) : null, Math.floor(s / 60) % 60, Math.floor(s) % 60].filter((n) => n !== null).map((n, i) => (i ? String(n).padStart(2, "0") : n)).join(":");
const needsSetup = (text: string) => text.includes("Ayarlar › Sor ve çeviri");
const openSetup = async () => {
  // A Settings window that is only now being created misses the event.
  localStorage.setItem("settings-goto", "ask");
  await invoke("open_settings_window").catch(() => { });
  await emit("settings-navigate", "ask");
};
const copy = (text: string) => invoke("copy_to_clipboard", { text }).catch(() => { });

function Transcript() {
  const [s, setS] = useState<State | null>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState("");
  const [over, setOver] = useState(false);
  const [summing, setSumming] = useState(false);
  const [saved, setSaved] = useState(0); // the file it was saved for
  const [problem, setProblem] = useState("");
  const seen = useRef({ id: 0, text: "" });
  const box = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(() => invoke<State>("transcript_state").then((next) => {
    const before = seen.current;
    seen.current = { id: next.id, text: next.text };
    if (next.id !== before.id) setProblem("");
    // What is new is added below, so the user's corrections stay.
    setText((mine) => (next.id === before.id && next.text.startsWith(before.text) ? mine + next.text.slice(before.text.length) : next.text));
    setS(next);
  }).catch(() => { }), []);
  const give = useCallback((path: string) => invoke("transcript_open", { path }).then(refresh).catch(() => { }), [refresh]);

  useEffect(() => {
    refresh();
    const un = [
      listen("transcript", refresh),
      // A key may have been entered meanwhile.
      appWindow.onFocusChanged(({ payload }) => { if (payload) refresh(); }),
      appWindow.onDragDropEvent(({ payload }) => {
        setOver(payload.type === "enter" || payload.type === "over");
        if (payload.type === "drop" && payload.paths[0]) give(payload.paths[0]);
      }),
    ];
    return () => { un.forEach((u) => u.then((f) => f())); };
  }, [refresh, give]);

  const busy = s?.state === "busy";
  const summarising = summing || !!s?.summary.busy;
  useEffect(() => {
    if (!busy && !summarising) return;
    const id = setInterval(refresh, 500);
    return () => clearInterval(id);
  }, [busy, summarising, refresh]);
  useEffect(() => { if (busy && box.current) box.current.scrollTop = box.current.scrollHeight; }, [busy, text]);

  const choose = () => pick({ filters: [{ name: uiLanguage() === "tr" ? "Video ve ses" : "Video and sound", extensions: FILES }] }).then((p) => { if (p) give(p); }).catch(() => { });
  const provider = s && (s.services.includes(picked) && !busy ? picked : s.provider ?? "");
  const service = NAMES[provider ?? ""] ?? provider;
  const start = () => { setProblem(""); setSumming(false); invoke("transcript_start", { provider }).then(refresh).catch((e) => setProblem(String(e))); };
  const stop = () => invoke("transcript_stop").then(refresh).catch(() => { });
  const summarise = () => {
    setSumming(true);
    const language = new Intl.DisplayNames(["en"], { type: "language" }).of(uiLanguage());
    invoke("transcript_summary", { text, language }).catch((e) => setProblem(String(e))).finally(() => { setSumming(false); refresh(); });
  };
  const save = () => invoke("transcript_save", { text, summary: s?.summary.text ?? "" }).then(() => { setProblem(""); setSaved(s?.id ?? 0); }, (e) => setProblem(String(e)));
  const reveal = () => invoke("transcript_reveal").catch((e) => setProblem(String(e)));

  const open = !!s?.name;
  const again = s?.state === "failed" || s?.state === "stopped";
  const asking = open && !busy && s?.state !== "done";
  const go = again && s?.text ? "Devam et" : again ? "Yeniden dene" : "Başlat";
  const errors = [problem, s?.state === "failed" ? s.error : "", s?.summary.error ?? ""].filter(Boolean);

  return (
    <div className={`cw fc tr${over ? " over" : ""}`}>
      <div className="cw-titlebar" data-tauri-drag-region>
        <span className="cw-title-text" data-tauri-drag-region>Yazıya dökme</span>
        <WindowControls />
      </div>
      {!s ? null : !open ? (
        <div className="fc-start">
          <h1>Hangi kaydı yazıya dökelim?</h1>
          <p>Video ya da ses dosyası. Buraya bırak ya da seç.</p>
          <button className="fc-main" onClick={choose}>Dosya seç</button>
          <small>Sen Başlat'a basmadan hiçbir yere bir şey gönderilmez.</small>
        </div>
      ) : (
        <div className="fc-list">
          <div className="fc-row">
            <FileTile name={s.name} />
            <div className="fc-text">
              <b data-user-text>{s.name}</b>
              {s.seconds > 0 && <span>{clock(s.seconds)}</span>}
            </div>
            <button className="tr-other" disabled={busy} onClick={choose}>Başka dosya</button>
          </div>
          {asking && (s.services.length ? (
            <div className="tr-ask">
              <div className="tr-picker"><Picker fixed label="Hizmet" value={provider ?? ""} choices={s.services.map((value) => ({ value, label: NAMES[value] }))} onChange={setPicked} /></div>
              <p>{again && s.text ? `Devam et'e basınca kalan ses ${service} hizmetine gönderilir. Görüntü gönderilmez.` : `Başlat'a basınca kaydın sesi ${service} hizmetine gönderilir. Görüntü gönderilmez.`}</p>
              {(provider === "gemini" || provider === "mistral") && <p>Ücretsiz planda gönderdiklerin hizmetin geliştirilmesinde kullanılabilir.</p>}
            </div>
          ) : (
            <div className="tr-ask">
              <p>Yazıya dökmek için kendi yapay zeka anahtarın gerekir: Gemini, Groq, Mistral, OpenAI ya da OpenRouter.</p>
              <button onClick={openSetup}>Ayarları aç</button>
            </div>
          ))}
          {busy && <div className="tr-busy">
            <span>{`Yazıya dökülüyor… %${s.percent}`}</span>
            <div className={`fc-track${s.percent ? "" : " unknown"}`}><i style={{ width: `${s.percent}%` }} /></div>
          </div>}
          {s.state === "stopped" && <p className="fc-note">Durduruldu</p>}
          {errors.map((error, i) => <div key={i} className="tr-error"><span>{error}</span>{needsSetup(error) && <button onClick={openSetup}>Ayarları aç</button>}</div>)}
          {(summarising || s.summary.text) && (
            <section className="tr-summary">
              <header><h2>Özet</h2>{s.summary.text && <button onClick={() => copy(s.summary.text)}><Copy size={15} />Kopyala</button>}</header>
              {summarising ? <p className="fc-note">Özetleniyor…</p> : <div data-user-text>{s.summary.text}</div>}
            </section>
          )}
          {(busy || text || s.text) && <textarea ref={box} aria-label="Yazı" value={text} readOnly={busy} spellCheck={false} onChange={(e) => setText(e.target.value)} />}
          {!busy && !!s.text && (
            <p className="fc-note">{s.asker ? `Özeti ${NAMES[s.asker] ?? s.asker} yazar: yazı oraya gönderilir.` : "Özet için Ayarlar › Sor ve çeviri'den bir yapay zeka seç."}{!s.asker && <> <button onClick={openSetup}>Ayarları aç</button></>}</p>
          )}
        </div>
      )}
      {open && (
        <footer>
          {!busy && !!text && <>
            <button onClick={() => copy(text)}><Copy size={16} />Kopyala</button>
            <button onClick={save}><Save size={16} />Kaydet (.txt)</button>
            {saved === s?.id && <button onClick={reveal}><Folder size={16} />Klasörde göster</button>}
          </>}
          <span />
          {!busy && !!text && <button className={s?.state === "done" ? "fc-main" : ""} disabled={!s?.asker || summarising} onClick={summarise}><Sparkles size={16} />Özetle</button>}
          {busy ? <button onClick={stop}>Durdur</button> : asking && <button className="fc-main" disabled={!s?.services.length} onClick={start}>{go}</button>}
        </footer>
      )}
    </div>
  );
}

function Root() {
  useEffect(() => initTheme(), []);
  useEffect(() => {
    windowAcrylic(appWindow).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => { if (!(e.target instanceof HTMLTextAreaElement)) e.preventDefault(); };
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  return <Transcript />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Root /></Boundary></StrictMode>);
