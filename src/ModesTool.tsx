/** The toolbox page of work modes: the list, and what one mode sets. */
import { Fragment, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Plus, X } from "lucide-react";
import { AppIcon } from "./components/AppIcon";
import { ModeIcon, MODE_LOOKS } from "./components/ModeIcon";
import { Picker } from "./components/Picker";
import { Problem, Row, Toggle } from "./devToolsUi";
import { APPS_MAX, MODE_ICONS, MODES_KEY, MODES_MAX, readModes, restoreModes, saveModes, summaryParts, type Mode, type ModeApp } from "./modes";
import { ShortcutRecorder } from "./settings/ShortcutRecorder";
import "./ModesTool.css";

type Installed = { name: string; path: string; args?: string | null; executable?: string | null };
type Device = { id: string; name: string };

const mark = (a: { path: string; args?: string | null }) => JSON.stringify([a.path.toLowerCase(), a.args ?? null]);

/** Those not in the mode yet, by what they start or by name. */
const joined = (apps: ModeApp[], more: ModeApp[]) => more.reduce((all, a) =>
  (all.length >= APPS_MAX || all.some((b) => mark(a) === mark(b) || a.name.toLowerCase() === b.name.toLowerCase()) ? all : [...all, a]), apps);

/** Deleting takes a second click. */
function Delete({ onSure }: { onSure: () => void }) {
  const [sure, setSure] = useState(false);
  return <button type="button" className={sure ? "sure" : ""} onBlur={() => setSure(false)} onClick={() => (sure ? onSure() : setSure(true))}>{sure ? "Emin misin?" : "Sil"}</button>;
}

function Editor({ mode, change, saveNow }: { mode: Mode; change: (part: Partial<Mode>) => void; saveNow: () => Promise<unknown> }) {
  const [installed, setInstalled] = useState<Installed[]>([]);
  const [layouts, setLayouts] = useState<string[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [taken, setTaken] = useState(false);
  const [sure, setSure] = useState(false); // saving over a layout takes a second click
  const [error, setError] = useState("");
  // What comes back later is added to the list as it is then.
  const apps = useRef(mode.apps);
  apps.current = mode.apps;

  useEffect(() => {
    invoke<Installed[]>("get_installed_apps").then((all) => setInstalled(all.filter((a) => a.path !== "start"))).catch(() => { });
    invoke<{ name: string }[]>("layout_list").then((all) => setLayouts(all.map((l) => l.name))).catch(() => { });
    invoke<Device[]>("get_audio_devices").then(setDevices).catch(() => { });
  }, []);
  // Rust registers it when the save arrives, so it is asked a moment later.
  useEffect(() => {
    let live = true;
    const ask = () => invoke<string[]>("mode_keys_taken").then((ids) => live && setTaken(ids.includes(mode.id))).catch(() => { });
    void saveNow();
    const later = setTimeout(ask, 500);
    return () => { live = false; clearTimeout(later); };
  }, [mode.shortcut]); // eslint-disable-line react-hooks/exhaustive-deps

  const addOpen = () => invoke<ModeApp[]>("mode_open_apps").then((open) => change({ apps: joined(apps.current, open) }), (e) => setError(String(e)));
  const layoutName = mode.layout ?? (mode.name.trim() || "Mod");
  const saveLayout = () => {
    if (layouts.includes(layoutName) && !sure) return setSure(true);
    setSure(false);
    invoke<{ name: string }[]>("layout_save", { name: layoutName }).then((all) => { setLayouts(all.map((l) => l.name)); change({ layout: layoutName }); setError(""); }, (e) => setError(String(e)));
  };
  const same = (name: string) => ({ value: name, label: name });
  const layoutChoices = [{ value: "", label: "Değiştirme" }, ...(mode.layout && !layouts.includes(mode.layout) ? [same(mode.layout)] : []), ...layouts.map(same)];
  const outputChoices = [
    { value: "", label: "Değiştirme" },
    ...(mode.output && !devices.some((d) => d.id === mode.output!.id) ? [{ value: mode.output.id, label: mode.output.name, hint: "bağlı değil" }] : []),
    ...devices.map((d) => ({ value: d.id, label: d.name })),
  ];

  return <>
    <div className="dt-field">
      <div className="dt-head"><span>Ad</span></div>
      <input value={mode.name} maxLength={40} placeholder="İş · Oyun" aria-label="Modun adı" spellCheck={false} onChange={(e) => change({ name: e.target.value })} />
    </div>
    <div className="mt-icons" role="radiogroup" aria-label="Simge">
      {MODE_ICONS.map((icon) => (
        <button key={icon} type="button" role="radio" aria-checked={mode.icon === icon} title={MODE_LOOKS[icon][1]} aria-label={MODE_LOOKS[icon][1]} onClick={() => change({ icon })}>
          <ModeIcon name={icon} size={18} />
        </button>
      ))}
    </div>

    <h3 className="mt-h">Programlar</h3>
    {mode.apps.map((a, n) => (
      <div key={`${a.path}\n${a.args}`} className="dt-item">
        <AppIcon path={a.path} name={a.name} />
        <span data-user-text>{a.name}</span>
        <button type="button" aria-label="Kaldır" title="Kaldır" onClick={() => change({ apps: mode.apps.filter((_, i) => i !== n) })}><X size={13} /></button>
      </div>
    ))}
    {!mode.apps.length && <div className="dt-note">Program eklenmedi</div>}
    {mode.apps.length < APPS_MAX && (
      <Row>
        <Picker fixed label="Program ekle" value="Program ekle" choices={installed.map((a) => ({ value: mark(a), label: a.name }))}
          onChange={(v) => { const a = installed.find((x) => mark(x) === v); if (a) change({ apps: joined(mode.apps, [{ name: a.name, path: a.path, args: a.args ?? null, exe: a.executable ?? null }]) }); }} />
        <button type="button" className="dt-main" onClick={addOpen}>Açık programları ekle</button>
      </Row>
    )}

    <h3 className="mt-h">Pencere düzeni</h3>
    <Row>
      <Picker fixed label="Pencere düzeni" value={mode.layout ?? ""} choices={layoutChoices} onChange={(v) => { setSure(false); change({ layout: v || null }); }} />
      <button type="button" className="dt-main" onBlur={() => setSure(false)} onClick={saveLayout}>{sure ? "Emin misin?" : "Şu anki pencereleri kaydet"}</button>
    </Row>
    <Problem text={error} />

    <h3 className="mt-h">Ses</h3>
    <Row><Toggle label="Sesi ayarla" on={mode.volume !== null} set={(on) => change({ volume: on ? 40 : null })} /></Row>
    {mode.volume !== null && (
      <label className="mt-range"><input type="range" min={0} max={100} step={5} value={mode.volume} aria-label="Ses düzeyi" onChange={(e) => change({ volume: Number(e.target.value) })} /><span>{`%${mode.volume}`}</span></label>
    )}
    <Row><span className="mt-label">Ses çıkışı</span><Picker fixed label="Ses çıkışı" value={mode.output?.id ?? ""} choices={outputChoices} onChange={(v) => change({ output: v ? { id: v, name: outputChoices.find((c) => c.value === v)!.label } : null })} /></Row>

    <h3 className="mt-h">Odak modu</h3>
    <Row>
      <div className="dt-seg">
        {([[null, "Değiştirme"], [true, "Odağı aç"], [false, "Odağı kapat"]] as const).map(([value, label]) => (
          <button key={label} type="button" className={mode.focus === value ? "on" : ""} onClick={() => change({ focus: value })}>{label}</button>
        ))}
      </div>
    </Row>

    <h3 className="mt-h">Kısayol</h3>
    <Row><ShortcutRecorder value={mode.shortcut} onCommit={(shortcut) => { setTaken(false); change({ shortcut }); }} /></Row>
    {taken && <Problem text="Bu kısayolu başka bir program kullanıyor" />}
  </>;
}

export function ModesTool() {
  const [modes, setModes] = useState(readModes);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const waits = useRef<{ timer: number; modes: Mode[] } | null>(null);
  const saving = useRef<Promise<unknown>>(Promise.resolve()); // a start waits for the last save to arrive

  const save = () => {
    if (!waits.current) return saving.current;
    clearTimeout(waits.current.timer);
    const now = waits.current.modes;
    waits.current = null;
    return (saving.current = saveModes(now).then(() => setError(""), (e) => { console.error(e); setError("Modlar kaydedilemedi"); }));
  };
  // Written a moment after the last change, not at every letter.
  const keep = (next: Mode[]) => {
    setModes(next);
    if (waits.current) clearTimeout(waits.current.timer);
    waits.current = { modes: next, timer: window.setTimeout(save, 500) };
  };
  useEffect(() => {
    restoreModes().then(() => { if (!waits.current) setModes(readModes()); }).catch(() => { });
    const changed = (e: StorageEvent) => { if (e.key === MODES_KEY && !waits.current) setModes(readModes()); };
    window.addEventListener("storage", changed);
    window.addEventListener("blur", save);
    return () => { window.removeEventListener("storage", changed); window.removeEventListener("blur", save); void save(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A change can come back after other ones (the open programs, a saved layout): it is made to the list as it is then.
  const current = useRef(modes);
  current.current = modes;
  const mode = modes.find((m) => m.id === editing);
  const add = () => {
    const next: Mode = { id: crypto.randomUUID(), name: "", icon: "work", apps: [], layout: null, volume: null, output: null, focus: null, shortcut: "" };
    keep([...modes, next]);
    setEditing(next.id);
  };
  const start = (id: string) => save().then(() => invoke("mode_apply", { id })).catch((e) => setError(String(e)));

  return (
    <div className="mt">
      {mode ? <>
        <Row><button type="button" className="mt-back" onClick={() => { void save(); setEditing(""); }}><ArrowLeft size={14} />Modlar</button></Row>
        <Editor key={mode.id} mode={mode} saveNow={save} change={(part) => keep(current.current.map((m) => (m.id === mode.id ? { ...m, ...part } : m)))} />
      </> : <>
        <div className="dt-note">Bir mod hiçbir programı kapatmaz; yalnız seçtiklerini açar ve ayarlar.</div>
        {modes.map((m) => (
          <div key={m.id} className="dt-item">
            <ModeIcon name={m.icon} size={18} />
            <span><span data-user-text>{m.name.trim() || "Mod"}</span><em>{summaryParts(m).map((part, i) => <Fragment key={i}>{i > 0 && " · "}{part}</Fragment>)}</em></span>
            <button type="button" onClick={() => start(m.id)}>Başlat</button>
            <button type="button" onClick={() => setEditing(m.id)}>Düzenle</button>
            <Delete onSure={() => keep(modes.filter((x) => x.id !== m.id))} />
          </div>
        ))}
        {modes.length < MODES_MAX && <Row><button type="button" className="dt-main" onClick={add}><Plus size={13} />Yeni mod</button></Row>}
      </>}
      <Problem text={error} />
    </div>
  );
}
