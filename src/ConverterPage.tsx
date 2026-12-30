import "./uiEnglish";
/** The converter: any file it is given, into a format picked here. The work is done by converter.rs, on this computer. */
import './platform';
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { EngineSetup, useEngine } from "./components/EngineSetup";
import { FileTile } from "./components/FileTile";
import { WindowControls } from "./components/WindowControls";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { windowAcrylic } from "./windowAcrylic";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { ExternalLink, Folder, Plus, X } from "lucide-react";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./ConverterPage.css";

const appWindow = getCurrentWebviewWindow();

type Look = { path: string; name: string; bytes: number; kind: string; targets: string[]; note: string };
type State = { at: "waiting" } | { at: "busy"; percent: number } | { at: "done"; result: string } | { at: "failed"; error: string };
type Item = Look & { state: State };
type Choice = { target: string; size: string; onePdf: boolean };

const KINDS: Record<string, string> = { picture: "Resimler", pdf: "PDF", video: "Videolar", audio: "Sesler", document: "Belgeler", sheet: "Tablolar", slides: "Sunumlar", text: "Yazılar", other: "Diğer dosyalar" };
const SIZES = [["full", "Tam boyut"], ["medium", "Orta boy"], ["small", "Küçük boy"]] as const;
/** converter.rs says this when a video or sound file waits for the engine. */
const NO_FFMPEG = "Video ve sesler için indirme yöneticisi kurulu olmalı";
const MOVING = ["mp4", "mkv", "webm", "mov", "gif"];

const label = (target: string) => (target === "webm" ? "WebM" : target === "webp" ? "WebP" : target === "opus" ? "Opus" : target.toUpperCase());
const size = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
/** Files that can become the same things are set together. */
const groupOf = (item: Look) => `${item.kind}:${item.targets.join()}`;
const resizes = (kind: string, target: string) => (kind === "picture" && target !== "ico") || (kind === "pdf" && target !== "docx") || (kind === "video" && MOVING.includes(target));
const first = (item: Look): Choice => ({ target: item.targets[0] ?? "", size: "full", onePdf: true });

/** What is known about the chosen format before it starts. */
function hint(kind: string, target: string) {
  if (target === "gif" && kind === "video") return "En çok ilk 60 saniye alınır";
  if (target === "csv" && kind === "sheet") return "Yalnız ilk sayfa yazılır";
  if (kind === "pdf" && target !== "docx") return "Her sayfa ayrı resim olur; birden çok sayfa kendi klasörüne girer";
  if (kind === "pdf") return "Yazılar aktarılır, sayfa düzeni biraz değişebilir";
  return "";
}

function Converter() {
  const [items, setItems] = useState<Item[]>([]);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const stop = useRef(false);

  const add = useCallback(async (paths: string[]) => {
    if (!paths.length) return;
    const looks = await invoke<Look[]>("converter_look", { paths }).catch(() => []);
    setItems((all) => {
      const known = new Set(all.map((i) => i.path));
      return [...all, ...looks.filter((l) => !known.has(l.path) && known.add(l.path)).map((l) => ({ ...l, state: { at: "waiting" } as State }))];
    });
  }, []);

  useEffect(() => {
    const take = () => invoke<string[]>("converter_take").then(add).catch(() => { });
    take();
    const un = [
      listen("converter-files", take),
      listen<[string, number]>("converter-progress", ({ payload: [id, percent] }) => setItems((all) => all.map((i) => (i.path === id && i.state.at === "busy" ? { ...i, state: { at: "busy", percent } } : i)))),
      appWindow.onDragDropEvent(({ payload }) => {
        setOver(payload.type === "enter" || payload.type === "over");
        if (payload.type === "drop") add(payload.paths);
      }),
    ];
    return () => { un.forEach((u) => u.then((f) => f())); };
  }, [add]);

  // Files that waited for the engine can be converted once it is there.
  const engine = useEngine();
  const ready = engine?.installed;
  const waiting = useRef<string[]>([]);
  waiting.current = items.filter((i) => i.note === NO_FFMPEG).map((i) => i.path);
  useEffect(() => {
    if (!ready || !waiting.current.length) return;
    invoke<Look[]>("converter_look", { paths: waiting.current })
      .then((looks) => setItems((all) => all.map((i) => ({ ...i, ...looks.find((l) => l.path === i.path) }))))
      .catch(() => { });
  }, [ready]);

  const choose = () => pick({ multiple: true }).then((p) => add(p ?? [])).catch(() => { });
  const mark = (paths: string[], state: State) => setItems((all) => all.map((i) => (paths.includes(i.path) ? { ...i, state } : i)));
  // Another format makes finished files ready again.
  const change = (group: string, item: Look, to: Partial<Choice>) => {
    setChoices((all) => ({ ...all, [group]: { ...(all[group] ?? first(item)), ...to } }));
    setItems((all) => all.map((i) => (groupOf(i) === group ? { ...i, state: { at: "waiting" } } : i)));
  };

  const groups = [...new Set(items.map(groupOf))].map((key) => {
    const members = items.filter((i) => groupOf(i) === key);
    return { key, members, choice: choices[key] ?? first(members[0]) };
  });
  const left = items.filter((i) => i.targets.length && i.state.at !== "done").length;

  const run = async () => {
    stop.current = false;
    setBusy(true);
    for (const { members, choice } of groups) {
      const todo = members.filter((i) => i.targets.length && i.state.at !== "done").map((i) => i.path);
      // One PDF holds every picture of the list, also those that were in an earlier one.
      const jobs = members[0].kind === "picture" && choice.target === "pdf" && choice.onePdf ? (todo.length ? [members.map((i) => i.path)] : []) : todo.map((p) => [p]);
      for (const paths of jobs) {
        if (stop.current) break;
        mark(paths, { at: "busy", percent: 0 });
        await invoke<string>("converter_run", { id: paths[0], paths, target: choice.target, size: choice.size }).then(
          (result) => mark(paths, { at: "done", result }),
          (e) => mark(paths, stop.current ? { at: "waiting" } : { at: "failed", error: String(e) }),
        );
      }
    }
    setBusy(false);
  };
  const cancel = () => { stop.current = true; invoke("converter_cancel").catch(() => { }); };

  return (
    <div className={`cw fc${over ? " over" : ""}`}>
      <div className="cw-titlebar" data-tauri-drag-region>
        <span className="cw-title-text" data-tauri-drag-region>Dönüştürücü</span>
        <WindowControls />
      </div>
      {!items.length ? (
        <div className="fc-start">
          <h1>Ne dönüştürelim?</h1>
          <p>Resim, PDF, video, ses ya da belge. Dosyaları buraya bırak ya da seç.</p>
          <button className="fc-main" onClick={choose}>Dosya seç</button>
          <small>Her şey bu bilgisayarda yapılır, asıl dosya değişmez.</small>
        </div>
      ) : (
        <div className="fc-list">
          {groups.map(({ key, members, choice }) => {
            const [one] = members;
            const note = one.note || hint(one.kind, choice.target);
            return (
              <section key={key}>
                <h2>{KINDS[one.kind]}</h2>
                {one.targets.length > 0 && (
                  <div className="fc-chips" role="group" aria-label="Biçim">
                    {one.targets.map((target) => <button key={target} className={target === choice.target ? "on" : ""} aria-pressed={target === choice.target} disabled={busy} onClick={() => change(key, one, { target })}>{label(target)}</button>)}
                  </div>
                )}
                {resizes(one.kind, choice.target) && (
                  <div className="fc-chips" role="group" aria-label="Boyut">
                    {SIZES.map(([value, text]) => <button key={value} className={value === choice.size ? "on" : ""} aria-pressed={value === choice.size} disabled={busy} onClick={() => change(key, one, { size: value })}>{text}</button>)}
                  </div>
                )}
                {one.kind === "picture" && choice.target === "pdf" && members.length > 1 && (
                  <label className="fc-check"><input type="checkbox" checked={choice.onePdf} disabled={busy} onChange={(e) => change(key, one, { onePdf: e.target.checked })} />Hepsini tek PDF yap</label>
                )}
                {note === NO_FFMPEG && engine && !ready ? <EngineSetup engine={engine} why={note} /> : note && <p className="fc-note">{note}</p>}
                {members.map((item) => <Row key={item.path} item={item} busy={busy} onRemove={() => setItems((all) => all.filter((i) => i.path !== item.path))} />)}
              </section>
            );
          })}
        </div>
      )}
      {items.length > 0 && (
        <footer>
          <button onClick={choose} disabled={busy}><Plus size={16} />Dosya ekle</button>
          <button onClick={() => setItems([])} disabled={busy}>Temizle</button>
          <span />
          {busy ? <button onClick={cancel}>Durdur</button> : <button className="fc-main" disabled={!left} onClick={run}>Dönüştür</button>}
        </footer>
      )}
    </div>
  );
}

function Row({ item, busy, onRemove }: { item: Item; busy: boolean; onRemove: () => void }) {
  const { state } = item;
  const [lost, setLost] = useState(false);
  useEffect(() => setLost(false), [state]);
  const act = (command: string, path: string) => invoke(command, { path }).catch(() => setLost(true));
  return (
    <div className={`fc-row ${state.at}`}>
      <FileTile name={item.name} />
      <div className="fc-text">
        <b title={item.path} data-user-text>{item.name}</b>
        {state.at === "busy" ? <div className={`fc-track${state.percent ? "" : " unknown"}`}><i style={{ width: `${state.percent}%` }} /></div>
          : state.at === "failed" ? <span title={state.error}>{state.error}</span>
            : state.at === "done" ? (lost ? <span>Dosya artık yerinde değil</span> : <span title={state.result} data-user-text>{baseName(state.result)}</span>)
              : <span>{size(item.bytes)}</span>}
      </div>
      {state.at === "done" && <>
        <button onClick={() => act("shelf_open", state.result)} title="Aç" aria-label="Aç"><ExternalLink size={16} /></button>
        <button onClick={() => act("converter_reveal", state.result)} title="Klasörde göster" aria-label="Klasörde göster"><Folder size={16} /></button>
      </>}
      {!busy && <button onClick={onRemove} title="Listeden çıkar" aria-label="Listeden çıkar"><X size={16} /></button>}
    </div>
  );
}

function Root() {
  useEffect(() => initTheme(), []);
  useEffect(() => {
    windowAcrylic(appWindow).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const prevent = (e: MouseEvent) => e.preventDefault();
    document.addEventListener("contextmenu", prevent);
    return () => document.removeEventListener("contextmenu", prevent);
  }, []);
  return <Converter />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Root /></Boundary></StrictMode>);
