/** The page of own buttons on the phone that is the desk panel: what each looks like and what it does. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AppWindow, ArrowUp, Camera, CircleMinus, Coffee, Copy, Folder, Globe, Hourglass, ImagePlus, Keyboard, LayoutGrid, Lock, MicOff, Monitor, Moon, MoonStar, Play, Plus, SkipBack, SkipForward, Trash2, Type, Volume1, Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import { Picker, type Choice } from "../components/Picker";
import { uiLanguage } from "../i18n";
import { english } from "../uiEnglish";
import { ShortcutRecorder } from "./ShortcutRecorder";

type Step = { kind: string; value: string; args: string | null; name: string };
type Key = { id: string; title: string; icon: string; auto: string; color: string; steps: Step[] };
type Page = { id: string; name: string; columns: number; keys: Key[] };
type Deck = { pages: Page[] };
type App = { name: string; path: string; args?: string | null };

// The same limits as in phone_deck.rs.
const PAGES_MAX = 8, KEYS_MAX = 48, STEPS_MAX = 8;
const COLORS = ["", "#1f6f86", "#3f7d5a", "#c0562f", "#b03a48", "#6d4aa3", "#2f4f8f", "#d9a441", "#3a4048"];

const ACTIONS: Choice[] = [
  { value: "app", label: "Uygulama aç", group: "Aç" },
  { value: "path", label: "Dosya ya da klasör aç", group: "Aç" },
  { value: "site", label: "Site aç", group: "Aç" },
  { value: "keys", label: "Tuşlara bas", group: "Klavye" },
  { value: "type", label: "Yazı yaz", group: "Klavye" },
  { value: "do:play", label: "Oynat ya da duraklat", group: "Ses ve müzik" },
  { value: "do:next", label: "Sonraki şarkı", group: "Ses ve müzik" },
  { value: "do:previous", label: "Önceki şarkı", group: "Ses ve müzik" },
  { value: "do:louder", label: "Sesi aç", group: "Ses ve müzik" },
  { value: "do:quieter", label: "Sesi kıs", group: "Ses ve müzik" },
  { value: "volume", label: "Sesi bir düzeye getir", group: "Ses ve müzik" },
  { value: "do:mute", label: "Sesi kapat ya da aç", group: "Ses ve müzik" },
  { value: "do:mic", label: "Mikrofonu kapat ya da aç", group: "Ses ve müzik" },
  { value: "do:screenshot", label: "Ekran görüntüsü al", group: "Bilgisayar" },
  { value: "do:show-desktop", label: "Masaüstünü göster", group: "Bilgisayar" },
  { value: "do:windows", label: "Açık pencereleri göster", group: "Bilgisayar" },
  { value: "do:focus", label: "Rahatsız etme", group: "Bilgisayar" },
  { value: "do:night", label: "Gece ışığı", group: "Bilgisayar" },
  { value: "do:awake", label: "Uyanık tut", group: "Bilgisayar" },
  { value: "do:lock", label: "Bilgisayarı kilitle", group: "Bilgisayar" },
  { value: "do:sleep", label: "Bilgisayarı uyut", group: "Bilgisayar" },
  { value: "wait", label: "Bekle", group: "Sıra" },
];
const ICONS: Record<string, LucideIcon> = {
  app: AppWindow, path: Folder, site: Globe, keys: Keyboard, type: Type, volume: Volume2, wait: Hourglass,
  "do:play": Play, "do:next": SkipForward, "do:previous": SkipBack, "do:louder": Volume2, "do:quieter": Volume1, "do:mute": VolumeX, "do:mic": MicOff,
  "do:screenshot": Camera, "do:show-desktop": Monitor, "do:windows": LayoutGrid, "do:focus": CircleMinus, "do:night": MoonStar, "do:awake": Coffee, "do:lock": Lock, "do:sleep": Moon,
};

const id = () => crypto.randomUUID();
const own = (text: string) => (uiLanguage() === "tr" ? text : english(text));
const isPicture = (icon: string) => icon.startsWith("data:");
const actionOf = (step: Step) => (step.kind === "do" ? `do:${step.value}` : step.kind);
const lastPart = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** What a button would be called by itself. */
function nameOf(step: Step | undefined) {
  if (!step) return "";
  if (step.kind === "do") return own(ACTIONS.find((a) => a.value === actionOf(step))?.label ?? "");
  if (step.kind === "site") { try { return new URL(step.value).hostname.replace(/^www\./, ""); } catch { return ""; } }
  if (step.kind === "app" || step.kind === "path") return step.name.replace(/\.(exe|lnk)$/i, "");
  return step.kind === "volume" ? `%${step.value}` : step.kind === "wait" ? "" : step.value.slice(0, 40);
}

/** A picture as the phone shows it, sharp and small. */
const shrink = (src: string) => new Promise<string>((done, fail) => {
  const img = new Image();
  img.onload = () => {
    const side = 144, canvas = document.createElement("canvas"), by = Math.min(side / (img.width || side), side / (img.height || side));
    const width = (img.width || side) * by, height = (img.height || side) * by;
    canvas.width = canvas.height = side;
    const paper = canvas.getContext("2d");
    if (!paper) return fail(new Error("canvas"));
    paper.imageSmoothingQuality = "high";
    paper.drawImage(img, (side - width) / 2, (side - height) / 2, width, height);
    done(canvas.toDataURL("image/webp", 0.9));
  };
  img.onerror = () => fail(new Error("picture"));
  img.src = src;
});
const iconOf = (path: string, name: string) => invoke<string | null>("get_app_icon", { path, name, hwnd: null }).then((src) => (src ? shrink(src) : "")).catch(() => "");

function Face({ of }: { of: Key }) {
  const src = of.icon || of.auto, Icon = (of.steps[0] && ICONS[actionOf(of.steps[0])]) || AppWindow;
  return (
    <>
      {isPicture(src) ? <img src={src} alt="" draggable={false} /> : src ? <b data-user-text>{src}</b> : <Icon size={24} strokeWidth={1.8} />}
      {of.title && <span data-user-text>{of.title}</span>}
    </>
  );
}

/** Dark or light writing, whichever reads on the colour. */
function inkOn(color: string): CSSProperties {
  if (!color) return {};
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return { background: color, color: r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#17303b" : "#fff" };
}

function KeyTile({ of, on, onPick }: { of: Key; on: boolean; onPick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: of.id });
  return (
    <button ref={setNodeRef} type="button" {...attributes} {...listeners} className={`pd-key${on ? " on" : ""}`} aria-label={of.title || nameOf(of.steps[0]) || "Yeni tuş"} aria-pressed={on}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 5 : undefined, ...inkOn(of.color) }} onClick={onPick}>
      <Face of={of} />
    </button>
  );
}

function StepFields({ step, apps, onChange }: { step: Step; apps: App[]; onChange: (step: Step) => void }) {
  const set = (value: string, name = "", args: string | null = null) => onChange({ ...step, value, name, args });
  const choose = async (directory: boolean) => {
    const path = await pick({ directory, multiple: false }).catch(() => null);
    if (typeof path === "string") set(path, lastPart(path));
  };
  switch (step.kind) {
    case "app": {
      const mark = (a: { path: string; args?: string | null }) => JSON.stringify([a.path, a.args ?? null]);
      const list = apps.map((a) => ({ value: mark(a), label: a.name }));
      const now = mark({ path: step.value, args: step.args });
      if (step.value && !list.some((c) => c.value === now)) list.unshift({ value: now, label: step.name || step.value });
      return <Picker fixed label="Uygulama" value={step.value ? now : "Uygulama seç"} choices={list} onChange={(v) => { const [path, args] = JSON.parse(v) as [string, string | null]; set(path, list.find((c) => c.value === v)?.label ?? "", args); }} />;
    }
    case "path":
      return (
        <div className="pd-path">
          {step.value && <code data-user-text title={step.value}>{step.name || step.value}</code>}
          <button type="button" className="pd-pill" onClick={() => void choose(false)}>Dosya seç</button>
          <button type="button" className="pd-pill" onClick={() => void choose(true)}>Klasör seç</button>
        </div>
      );
    case "site":
      return (
        <>
          <input value={step.value} placeholder="https://" aria-label="Site adresi" spellCheck={false} maxLength={1990} onChange={(e) => set(e.target.value)}
            onBlur={() => { const address = step.value.trim(); if (address) set(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`); }} />
          {/^(?!https?:)[a-z][a-z\d+.-]*:\/\//i.test(step.value.trim()) && <p className="ai-error" role="alert">Yalnız http ve https adresleri açılır</p>}
        </>
      );
    case "keys":
      return <ShortcutRecorder single value={step.value} onCommit={(keys) => set(keys)} />;
    case "type":
      return <textarea rows={2} value={step.value} maxLength={2000} placeholder="Bilgisayara yazılacak metin" aria-label="Bilgisayara yazılacak metin" onChange={(e) => set(e.target.value)} />;
    case "volume":
      return <label className="pd-range"><input type="range" min={0} max={100} step={5} value={step.value} aria-label="Ses düzeyi" onChange={(e) => set(e.target.value)} /><span>%{step.value}</span></label>;
    case "wait":
      return <label className="pd-range"><input type="range" min={250} max={10000} step={250} value={step.value} aria-label="Bekleme süresi" onChange={(e) => set(e.target.value)} /><span>{`${Number(step.value) / 1000} sn`}</span></label>;
    default:
      return null;
  }
}

function KeyEditor({ of, apps, onChange, onCopy, onDelete }: { of: Key; apps: App[]; onChange: (change: (key: Key) => Key) => void; onCopy?: () => void; onDelete: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  /** The first step names the button and gives it its icon until the user says otherwise. */
  const steps = (next: Step[]) => {
    const before = of.steps[0], first = next[0];
    onChange((key) => ({ ...key, steps: next, title: !key.title || key.title === nameOf(before) ? nameOf(first).slice(0, 60) : key.title }));
    const program = (s?: Step) => (s && (s.kind === "app" || s.kind === "path") ? s.value : "");
    if (program(before) === program(first)) return;
    onChange((key) => ({ ...key, auto: "" }));
    if (first && program(first)) void iconOf(first.value, first.name).then((auto) => onChange((key) => (program(key.steps[0]) === first.value ? { ...key, auto } : key)));
  };
  const act = (n: number, action: string) => {
    const [kind, value] = action.split(":");
    const start: Record<string, string> = { volume: "50", wait: "1000" };
    steps(of.steps.map((s, i) => (i === n ? { kind, value: value ?? start[kind] ?? "", args: null, name: "" } : s)));
  };
  const picture = (chosen?: File) => {
    if (!chosen) return;
    setError("");
    const reader = new FileReader();
    reader.onload = () => shrink(String(reader.result)).then((icon) => onChange((key) => ({ ...key, icon })), () => setError("Bu dosya resim olarak açılamadı"));
    reader.readAsDataURL(chosen);
  };

  return (
    <div className="pd-edit">
      <div className="pd-top">
        <div className="pd-key" style={inkOn(of.color)}><Face of={of} /></div>
        <div className="pd-looks">
          <input value={of.title} maxLength={60} placeholder="Tuşun adı" aria-label="Tuşun adı" onChange={(e) => onChange((key) => ({ ...key, title: e.target.value }))} />
          <div className="pd-icon">
            <input value={isPicture(of.icon) ? "" : of.icon} maxLength={8} placeholder="Emoji" aria-label="Simge olarak emoji" onChange={(e) => onChange((key) => ({ ...key, icon: e.target.value.trim() }))} />
            <button type="button" className="pd-pill" onClick={() => file.current?.click()}><ImagePlus size={14} />Resim seç</button>
            {of.icon && <button type="button" className="pd-pill" onClick={() => onChange((key) => ({ ...key, icon: "" }))}>Kendi simgesine dön</button>}
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { picture(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <div className="pd-colors" role="radiogroup" aria-label="Tuşun rengi">
            {COLORS.map((color) => <button key={color} type="button" role="radio" aria-checked={of.color === color} aria-label={color || "Renksiz"} style={{ background: color || undefined }} onClick={() => onChange((key) => ({ ...key, color }))} />)}
          </div>
        </div>
      </div>
      {error && <p className="ai-error" role="alert">{error}</p>}
      <h3>Basınca ne yapsın?</h3>
      {of.steps.map((step, n) => (
        <div className="pd-step" key={n}>
          <div className="pd-line">
            {of.steps.length > 1 && <i>{n + 1}</i>}
            <Picker fixed label="Ne yapsın" value={actionOf(step)} choices={ACTIONS} onChange={(action) => act(n, action)} />
            {n > 0 && <button type="button" className="pd-small" aria-label="Öne al" title="Öne al" onClick={() => steps(arrayMove(of.steps, n, n - 1))}><ArrowUp size={14} /></button>}
            {of.steps.length > 1 && <button type="button" className="pd-small" aria-label="Adımı sil" title="Adımı sil" onClick={() => steps(of.steps.filter((_, i) => i !== n))}><X size={14} /></button>}
          </div>
          <StepFields step={step} apps={apps} onChange={(next) => steps(of.steps.map((s, i) => (i === n ? next : s)))} />
        </div>
      ))}
      <div className="pd-foot">
        {of.steps.length < STEPS_MAX && <button type="button" className="pd-pill" onClick={() => steps([...of.steps, { kind: "app", value: "", args: null, name: "" }])}><Plus size={14} />Adım ekle</button>}
        <span />
        {onCopy && <button type="button" className="pd-pill" onClick={onCopy}><Copy size={14} />Çoğalt</button>}
        <button type="button" className="pd-pill" onClick={onDelete}><Trash2 size={14} />Tuşu sil</button>
      </div>
    </div>
  );
}

/** Deleting a page of buttons takes a second click. */
function Sure({ children, onSure }: { children: ReactNode; onSure: () => void }) {
  const [asked, setAsked] = useState(false);
  return <button type="button" className="pd-pill" onBlur={() => setAsked(false)} onClick={() => (asked ? onSure() : setAsked(true))}><Trash2 size={14} />{asked ? "Emin misin?" : children}</button>;
}

export function PhoneDeck() {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [apps, setApps] = useState<App[]>([]);
  const [at, setAt] = useState("");
  const [picked, setPicked] = useState("");
  const [error, setError] = useState(false);
  const waits = useRef<{ timer: number; deck: Deck } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const save = () => {
    if (!waits.current) return;
    clearTimeout(waits.current.timer);
    const now = waits.current.deck;
    waits.current = null;
    invoke("deck_save", { deck: now }).then(() => setError(false), (e) => { console.error(e); setError(true); });
  };
  useEffect(() => {
    invoke<Deck>("deck_load").then((d) => { setDeck(d); setAt(d.pages[0]?.id ?? ""); }, console.error);
    invoke<App[]>("get_installed_apps").then((all) => setApps(all.filter((a) => a.path !== "start")), console.error);
    // The settings window is hidden rather than closed, so a hidden one saves too.
    window.addEventListener("blur", save);
    return () => { window.removeEventListener("blur", save); save(); };
  }, []);
  // Written a moment after the last change, not at every letter.
  const loaded = useRef<Deck | null>(null);
  useEffect(() => {
    if (!deck) return;
    if (!loaded.current) { loaded.current = deck; return; }
    if (loaded.current === deck) return;
    loaded.current = deck;
    if (waits.current) clearTimeout(waits.current.timer);
    waits.current = { deck, timer: window.setTimeout(save, 500) };
  }, [deck]);

  if (!deck) return null;
  const page = deck.pages.find((p) => p.id === at) ?? deck.pages[0];
  const key = page?.keys.find((k) => k.id === picked);
  const setPage = (change: (page: Page) => Page) => setDeck((d) => d && { pages: d.pages.map((p) => (p.id === page.id ? change(p) : p)) });
  const addPage = () => { const next = { id: id(), name: "", columns: 0, keys: [] }; setDeck({ pages: [...deck.pages, next] }); setAt(next.id); setPicked(""); };
  const addKey = () => {
    const next: Key = { id: id(), title: "", icon: "", auto: "", color: "", steps: [{ kind: "app", value: "", args: null, name: "" }] };
    if (page) setPage((p) => ({ ...p, keys: [...p.keys, next] }));
    else { const first = { id: id(), name: "", columns: 0, keys: [next] }; setDeck({ pages: [first] }); setAt(first.id); }
    setPicked(next.id);
  };
  const dropped = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setPage((p) => ({ ...p, keys: arrayMove(p.keys, p.keys.findIndex((k) => k.id === active.id), p.keys.findIndex((k) => k.id === over.id)) }));
  };

  return (
    <section className="ai-card pd">
      <h2>Tuş takımı</h2>
      <p>Telefonda Stream Deck gibi bir sayfa açılır. Tuşları burada hazırla, telefonda bas; bir tuş birkaç işi sırayla da yapabilir. Sıralarını sürükleyerek değiştir.</p>
      {deck.pages.length > 0 && (
        <div className="pd-pages" role="tablist">
          {deck.pages.map((p, n) => <button key={p.id} type="button" role="tab" className="pd-pill" aria-selected={p.id === page.id} onClick={() => { setAt(p.id); setPicked(""); }}>{p.name ? <span data-user-text>{p.name}</span> : `${n + 1}. takım`}</button>)}
          {deck.pages.length < PAGES_MAX && page.keys.length > 0 && <button type="button" className="pd-pill" onClick={addPage}><Plus size={14} />Yeni takım</button>}
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dropped}>
        <SortableContext items={page?.keys.map((k) => k.id) ?? []} strategy={rectSortingStrategy}>
          <div className="pd-grid" style={page?.columns ? { gridTemplateColumns: `repeat(${page.columns}, minmax(0, 92px))` } : undefined}>
            {page?.keys.map((k) => <KeyTile key={k.id} of={k} on={k.id === picked} onPick={() => setPicked(k.id === picked ? "" : k.id)} />)}
            {(page?.keys.length ?? 0) < KEYS_MAX && <button type="button" className="pd-key pd-add" onClick={addKey}><Plus size={22} /><span>Tuş ekle</span></button>}
          </div>
        </SortableContext>
      </DndContext>
      {key && (
        <KeyEditor key={key.id} of={key} apps={apps}
          onChange={(change) => setPage((p) => ({ ...p, keys: p.keys.map((k) => (k.id === key.id ? change(k) : k)) }))}
          onCopy={page.keys.length < KEYS_MAX ? () => { const twin = { ...key, id: id() }; setPage((p) => ({ ...p, keys: p.keys.flatMap((k) => (k.id === key.id ? [k, twin] : [k])) })); setPicked(twin.id); } : undefined}
          onDelete={() => { setPage((p) => ({ ...p, keys: p.keys.filter((k) => k.id !== key.id) })); setPicked(""); }} />
      )}
      {page && !key && (page.keys.length > 0 || deck.pages.length > 1) && (
        <div className="pd-line">
          <input value={page.name} maxLength={40} placeholder="Takımın adı" aria-label="Takımın adı" onChange={(e) => setPage((p) => ({ ...p, name: e.target.value }))} />
          <Picker fixed label="Yan yana tuş sayısı" value={String(page.columns)} choices={[{ value: "0", label: "Telefona göre dizilsin" }, ...[2, 3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: `Yan yana ${n} tuş` }))]} onChange={(n) => setPage((p) => ({ ...p, columns: Number(n) }))} />
          <Sure key={page.id} onSure={() => { setDeck({ pages: deck.pages.filter((p) => p.id !== page.id) }); setAt(""); }}>Takımı sil</Sure>
        </div>
      )}
      {error && <p className="ai-error" role="alert">Tuşlar kaydedilemedi</p>}
    </section>
  );
}
