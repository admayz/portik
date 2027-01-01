import { uiLocale } from "./i18n";
import "./uiEnglish";
/** Quick search (Alt+Space): apps, files, sums, conversions, clipboard entries, Portik's own tools and the web. */
import { isLinux } from './platform';
import { StrictMode, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { windowAcrylic } from "./windowAcrylic";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { GalleryVertical, Activity, AlarmClock, Captions, Braces, ArrowRightLeft, Calculator, Camera, ClipboardList, FileUp, Bluetooth, Globe, Languages, Link2, Pipette, Sun, Sunset, Volume2, Wifi, QrCode, Search, TextQuote, Trash2, Video, Download, FileOutput, File, FileArchive, FileImage, FileMusic, FileText, FileVideo, Folder, Package, Rocket, Smile, Files, HardDrive, HeartPulse } from "lucide-react";
import { AppIcon } from "./components/AppIcon";
import { ModeIcon } from "./components/ModeIcon";
import { readModes, restoreModes } from "./modes";
import { initTheme } from "./theme";
import { readArray } from "./stored";
import { calculate, convertUnit, moneyQuestion, plain } from "./quickCalc";
import { left, parseTimer } from "./quickTimer";
import { parseCommand } from "./quickCommands";
import type { Timer } from "./components/TimerLive";
import "./Calendar.css";
import "./SearchPage.css";

const appWindow = getCurrentWebviewWindow();

type App = { name: string; path: string; args?: string };
type Snippet = { name: string; text: string };
type FoundFile = { path: string; name: string; folder: boolean };
const KINDS: [RegExp, typeof File][] = [
  [/\.(png|jpe?g|gif|webp|bmp|svg|heic|tiff?)$/i, FileImage],
  [/\.(mp4|mkv|mov|avi|webm|wmv)$/i, FileVideo],
  [/\.(mp3|wav|flac|m4a|ogg|aac|wma)$/i, FileMusic],
  [/\.(zip|rar|7z|tar|gz|iso)$/i, FileArchive],
  [/\.(txt|md|pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv)$/i, FileText],
];
const fileIcon = (f: FoundFile) => {
  const Icon = f.folder ? Folder : KINDS.find(([ext]) => ext.test(f.name))?.[1] ?? File;
  return <Icon size={18} />;
};
const SNIPPETS = "portik-snippets";
const snippets = () => readArray<Snippet>(SNIPPETS);
// a run that gives "stay" keeps the window open; `other` is what Ctrl+Enter does instead
type Result = { key: string; title: string; hint: string; icon: ReactNode; run: () => unknown; other?: () => unknown };

const hide = () => invoke("popup_hide").catch(() => { });
const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");

/** Lower is better; null when the name does not match. */
function score(name: string, q: string): number | null {
  const n = fold(name);
  if (n.startsWith(q)) return 0;
  if (n.split(/[\s\-_.]+/).some((w) => w.startsWith(q))) return 1;
  if (n.includes(q)) return 2;
  let i = 0;
  for (const c of n) if (c === q[i]) i++;
  return q.length > 1 && i === q.length ? 3 : null;
}

const toolbox = (tool: string) => { localStorage.setItem("portik-tool", tool); return invoke("open_devtools_window"); };
const assistant = (tab: string) => { localStorage.setItem("portik-assistant-tab", tab); return invoke("open_assistant_window"); };
const disk = (part: string) => { localStorage.setItem("portik-disk-part", part); return assistant("disk"); };
const TOOLS: [string, string, ReactNode, () => unknown][] = [
  ["Ekran görüntüsü", "ss screenshot", <Camera size={18} />, () => invoke("shot_start")],
  ["Uzun ekran görüntüsü", "ss kaydırarak sayfa long scrolling screenshot", <GalleryVertical size={18} />, () => invoke("shot_start", { mode: "long" })],
  ["Ekran kaydı", "video kaydet record", <Video size={18} />, () => invoke("shot_start", { mode: "record" })],
  ["Kaydı yazıya dök", "ses yazı transkript transcribe özet toplantı", <Captions size={18} />, () => invoke("transcript_open")],
  ["Renk seçici", "color hex pipet", <Pipette size={18} />, () => invoke("shot_start", { mode: "color" })],
  ["Ekrandan çeviri", "translate tercüme çevir", <Languages size={18} />, () => invoke("shot_start", { mode: "translate" })],
  ["İndirmeler", "indir download torrent", <Download size={18} />, () => invoke("downloads_open")],
  ["Dönüştürücü", "dönüştür convert çevir biçim format pdf jpg png webp heic mp4 mp3 gif word docx", <FileOutput size={18} />, () => invoke("converter_open")],
  ["Pano geçmişi", "clipboard kopyala", <ClipboardList size={18} />, () => invoke("clip_open")],
  ["Emoji ve semboller", "emoji symbol sembol simge işaret smiley yüz", <Smile size={18} />, () => invoke("emoji_open")],
  ["Dosya paylaş (1 gün)", "bağlantı yükle upload gönder", <FileUp size={18} />, () => invoke("share_pick", { days: 1 })],
  ["Dosya paylaş (7 gün)", "bağlantı yükle upload gönder", <FileUp size={18} />, () => invoke("share_pick", { days: 7 })],
  ["Paylaşımlarım", "bağlantı link paylaşım", <Link2 size={18} />, () => assistant("shares")],
  ["Araç kutusu", "geliştirici json base64 jwt hash uuid cron şifre parola lorem timestamp zaman devtools", <Braces size={18} />, () => invoke("open_devtools_window")],
  ["Metin karşılaştır", "diff fark", <Braces size={18} />, () => toolbox("diff")],
  ["Portlar", "port 3000 kim kullanıyor kapat", <Braces size={18} />, () => toolbox("ports")],
  ["Dosya kilidi", "kim kilitliyor silinemiyor kullanımda", <Braces size={18} />, () => toolbox("lock")],
  ["Çalışma modları", "mod mode iş oyun profil work modes", <Braces size={18} />, () => toolbox("modes")],
  ["Pencere düzeni", "layout yerleşim kod oyun monitör ekran monitor screen", <Braces size={18} />, () => toolbox("layout")],
  ["İnternet hız testi", "speed test speedtest ping indirme yükleme bağlantı", <Activity size={18} />, () => { localStorage.setItem("portik-assistant-tab", "speed"); return invoke("open_assistant_window"); }],
  ["Disk haritası", "disk doluluk yer kaplayan büyük dosya depolama boyut", <HardDrive size={18} />, () => disk("map")],
  ["Kopya dosyalar", "kopya aynı çift duplicate tekrar", <Files size={18} />, () => disk("copies")],
  ["Disk sağlığı", "disk sağlık health smart ssd nvme sıcaklık ömür", <HeartPulse size={18} />, () => disk("health")],
  ["Sistem asistanı", "özet kullanım bellek temizlik", <Activity size={18} />, () => invoke("open_assistant_window")],
  ["Açılış programları", "başlangıç otomatik açılan startup autostart boot", <Rocket size={18} />, () => assistant("startup")],
  ["Program kaldırma", "uygulama sil kaldır yüklü uninstall remove", <Package size={18} />, () => assistant("programs")],
];

async function rates(): Promise<Record<string, number>> {
  const saved = JSON.parse(localStorage.getItem("portik-rates") || "null");
  if (saved && Date.now() - saved.at < 6 * 3600_000) return saved.rates;
  const fresh = (await (await fetch("https://open.er-api.com/v6/latest/USD")).json()).rates;
  if (!fresh) throw new Error("no rates"); // an error reply must not be cached for six hours
  localStorage.setItem("portik-rates", JSON.stringify({ at: Date.now(), rates: fresh }));
  return fresh;
}

function QuickSearch() {
  const [query, setQuery] = useState("");
  const [apps, setApps] = useState<App[]>([]);
  const [used, setUsed] = useState<Record<string, number>>({}); // app name -> seconds, to rank by habit
  const [clips, setClips] = useState<{ id: number; kind: string; text: string }[]>([]);
  const [money, setMoney] = useState<{ q: string; value: number; to: string } | null>(null);
  const [at, setAt] = useState(0);
  const [shareBase, setShareBase] = useState<string | null>(null);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [ready, setReady] = useState<Snippet[]>(snippets);
  const [modes, setModes] = useState(readModes);
  const [sure, setSure] = useState(false); // the first Enter on deleting a share only asks
  const [copied, setCopied] = useState(""); // what "+name" would save
  const [files, setFiles] = useState<{ q: string; found: FoundFile[] }>({ q: "", found: [] });
  const [sounds, setSounds] = useState<{ pid: number; name: string }[]>([]); // programs with sound, for "spotify 20"
  const input = useRef<HTMLInputElement>(null);
  const q = fold(query.trim());

  useEffect(() => {
    const load = () => {
      invoke<string | null>("share_base").then(setShareBase).catch(() => { });
      invoke<Timer[]>("timer_list").then(setTimers).catch(() => { });
      invoke<string>("clip_current").then(setCopied).catch(() => { });
      setReady(snippets());
      setModes(readModes());
      restoreModes().then(() => setModes(readModes())).catch(() => { });
      if (localStorage.getItem(SNIPPETS) === null) invoke<Record<string, unknown>>("load_settings").then((s) => {
        if (typeof s[SNIPPETS] !== "string" || localStorage.getItem(SNIPPETS) !== null) return;
        localStorage.setItem(SNIPPETS, s[SNIPPETS]);
        setReady(snippets());
      }).catch(() => { });
      invoke<App[]>("get_installed_apps").then((a) => setApps(a.filter((x) => x.path !== "start"))).catch(() => { });
      invoke<Record<string, Record<string, { name: string; secs: number }>>>("usage_history").then((h) => {
        const total: Record<string, number> = {};
        for (const day of Object.values(h)) for (const a of Object.values(day)) total[fold(a.name)] = (total[fold(a.name)] ?? 0) + a.secs;
        setUsed(total);
      }).catch(() => { });
    };
    load();
    const un = appWindow.onFocusChanged(({ payload }) => {
      if (!payload) return;
      setQuery(""); setAt(0); load();
      requestAnimationFrame(() => input.current?.focus());
    });
    return () => { un.then((f) => f()); };
  }, []);

  useEffect(() => {
    setAt(0);
    if (q.length < 3) { setClips([]); return; }
    let live = true;
    invoke<{ items: { id: number; kind: string; text: string }[] }>("clip_list", { query: query.trim(), filter: "" }).then((l) => live && setClips(l.items.slice(0, 4))).catch(() => { });
    return () => { live = false; };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  // Asked of Windows' own search index once typing pauses; links and "+name", "-name", "qr …" are not file names.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 3 || /^([+-]|qr\s|https?:)/i.test(text)) return;
    let live = true;
    const wait = setTimeout(() => {
      invoke<FoundFile[]>("file_search", { query: text }).then((found) => live && setFiles({ q: text, found })).catch(() => { });
    }, 180);
    return () => { live = false; clearTimeout(wait); };
  }, [query]);

  const wantsSounds = /\S\s+%?\d{1,3}%?$/.test(query.trim());
  useEffect(() => {
    if (!wantsSounds) return;
    let live = true;
    invoke<{ pid: number; name: string }[]>("get_audio_sessions").then((s) => live && setSounds(s)).catch(() => { });
    return () => { live = false; };
  }, [wantsSounds]);

  useEffect(() => {
    setSure(false);
    const ask = moneyQuestion(query);
    setMoney(null);
    if (!ask) return;
    let live = true;
    rates().then((r) => { if (live && r[ask.from] && r[ask.to]) setMoney({ q: query, value: (ask.n / r[ask.from]) * r[ask.to], to: ask.to }); }).catch(() => { });
    return () => { live = false; };
  }, [query]);

  const results = useMemo(() => {
    const out: Result[] = [];
    const copy = (key: string, text: string, hint: string, icon: ReactNode) => out.push({ key, title: text, hint, icon, run: () => invoke("copy_to_clipboard", { text: text.split(" ")[0] }) });
    // A pasted link of one's own: taking it down comes first, above the clipboard entry holding the same link.
    if (shareBase && query.trim().startsWith(`${shareBase}/`)) out.push({ key: "unshare", title: sure ? "Emin misin? Silmek için tekrar Enter" : "Bu paylaşımı sil", hint: "Sunucudan kaldırır", icon: <Trash2 size={18} />, run: () => (sure ? invoke("share_delete", { link: query.trim() }) : (setSure(true), "stay")) });
    const sum = calculate(query);
    if (sum !== null) copy("sum", plain(sum), "Enter: kopyala", <Calculator size={18} />);
    const unit = convertUnit(query);
    if (unit) copy("unit", `${plain(Math.round(unit.value * 1000) / 1000)} ${unit.unit}`, "Enter: kopyala", <ArrowRightLeft size={18} />);
    if (money && money.q === query) copy("money", `${plain(Math.round(money.value * 100) / 100)} ${money.to}`, "Güncel kur · Enter: kopyala", <ArrowRightLeft size={18} />);

    const timer = parseTimer(query, Date.now());
    if (timer) out.push({ key: "timer", title: timer.label || "Zamanlayıcı", hint: `${new Date(timer.at).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" })}'de uyar · Enter: kur`, icon: <AlarmClock size={18} />, run: () => invoke("timer_add", timer) });

    const command = parseCommand(query, sounds);
    if (command) {
      const enter = "Enter: uygula";
      if (command.kind === "volume") out.push({ key: "command", title: `Sesi %${command.value} yap`, hint: enter, icon: <Volume2 size={18} />, run: () => invoke("set_volume", { volume: command.value / 100 }) });
      else if (command.kind === "brightness") out.push({ key: "command", title: `Parlaklığı %${command.value} yap`, hint: enter, icon: <Sun size={18} />, run: () => invoke("set_brightness", { brightness: command.value }) });
      else if (command.kind === "app-volume") out.push({ key: "command", title: `${command.name} sesini %${command.value} yap`, hint: enter, icon: <Volume2 size={18} />, run: () => Promise.all(command.pids.map((pid) => invoke("set_app_volume", { pid, volume: command.value / 100 }))) });
      else if (command.kind === "wifi") out.push({ key: "command", title: command.on ? "Wi-Fi'yi aç" : "Wi-Fi'yi kapat", hint: enter, icon: <Wifi size={18} />, run: () => invoke("set_wifi_state", { enabled: command.on }) });
      else if (command.kind === "bluetooth") out.push({ key: "command", title: command.on ? "Bluetooth'u aç" : "Bluetooth'u kapat", hint: enter, icon: <Bluetooth size={18} />, run: () => invoke("set_bluetooth_state", { enabled: command.on }) });
      else if (!isLinux) out.push({ key: "command", title: command.on ? "Gece ışığını aç" : "Gece ışığını kapat", hint: enter, icon: <Sunset size={18} />, run: () => invoke("set_night_light", { on: command.on }) });
    }

    // "+adres" keeps the copied text under that name, "-adres" forgets it.
    const keep = (list: Snippet[]) => {
      const value = JSON.stringify(list);
      localStorage.setItem(SNIPPETS, value);
      setReady(list);
      invoke("save_setting", { key: SNIPPETS, value }).catch(console.error); // so a settings backup has them
    };
    const named = /^([+-])\s*(\S.*)$/.exec(query.trim());
    if (named && named[1] === "+") {
      const name = named[2];
      out.push(copied.trim()
        ? { key: "save", title: `“${name}” adıyla kaydet`, hint: copied.length >= 5000 ? "Uzun yazı: yalnızca ilk 5000 harf kaydedilir" : copied.replace(/\s+/g, " ").slice(0, 60), icon: <TextQuote size={18} />, run: () => keep([...ready.filter((s) => fold(s.name) !== fold(name)), { name, text: copied }]) }
        : { key: "save", title: "Önce kaydedilecek yazıyı kopyala", hint: "Sonra +ad yaz", icon: <TextQuote size={18} />, run: () => { } });
    }
    for (const s of ready) {
      if (named && named[1] === "-" && score(s.name, fold(named[2])) !== null) out.push({ key: `drop:${s.name}`, title: `“${s.name}” metnini sil`, hint: s.text.replace(/\s+/g, " ").slice(0, 60), icon: <Trash2 size={18} />, run: () => keep(ready.filter((x) => x.name !== s.name)) });
      else if (q && !named && score(`${s.name} hazır metin`, q) !== null) out.push({ key: `text:${s.name}`, title: s.name, hint: "Hazır metin · Enter: yapıştır", icon: <TextQuote size={18} />, run: () => invoke("snippet_paste", { text: s.text }) });
    }

    // (fold turns ı into i.) Pressing Enter changes the whole desktop, so a mode comes before the programs only when its name is typed out.
    const modeHits = q && !named ? modes.filter((m) => /^(mod|çaliş)/.test(q) || (score(m.name, q) ?? 9) < 2) : [];
    const addModes = (whole: boolean) => { for (const m of modeHits) if ((fold(m.name) === q) === whole) out.push({ key: `mode:${m.id}`, title: m.name, hint: "Çalışma modu · Enter: başlat", icon: <ModeIcon name={m.icon} size={18} />, run: () => invoke("mode_apply", { id: m.id }) }); };
    addModes(true);

    const habit = (a: App) => used[fold(a.name)] ?? 0;
    const found = q
      ? apps.map((a) => ({ a, s: score(a.name, q) })).filter((x): x is { a: App; s: number } => x.s !== null).sort((x, y) => x.s - y.s || habit(y.a) - habit(x.a) || x.a.name.length - y.a.name.length).map((x) => x.a)
      : [...apps].filter((a) => habit(a) > 0).sort((a, b) => habit(b) - habit(a));
    for (const a of found.slice(0, 6)) out.push({ key: `app:${a.path}:${a.args ?? ""}`, title: a.name, hint: "Uygulama", icon: <AppIcon path={a.path} name={a.name} size={24} />, run: () => invoke("open_app", { appName: a.path, args: a.args ?? null }) });

    addModes(false);
    for (const [name, words, icon, run] of TOOLS) if (q && score(`${name} ${words}`, q) !== null) out.push({ key: name, title: name, hint: "Portik", icon, run });
    // Names that begin with what was typed first; Windows already sent the newest first.
    if (files.q === query.trim()) for (const file of [...files.found].sort((a, b) => (score(a.name, q) ?? 4) - (score(b.name, q) ?? 4)).slice(0, 6)) {
      const parent = file.path.split("\\").slice(-2, -1)[0] ?? "";
      out.push({ key: `file:${file.path}`, title: file.name, hint: `${file.folder ? "Klasör" : "Dosya"} · ${parent}`, icon: fileIcon(file), run: () => invoke("file_open", { path: file.path, reveal: false }), other: () => invoke("file_open", { path: file.path, reveal: true }) });
    }
    for (const c of clips) out.push({ key: `clip:${c.id}`, title: c.kind === "image" ? "Resim" : c.text.replace(/\s+/g, " ").slice(0, 90), hint: "Panodan yapıştır", icon: <ClipboardList size={18} />, run: () => invoke("clip_paste", { id: c.id, plain: false }) });

    // Waiting timers: at the bottom of an empty search, or when asked for by name.
    for (const t of timers) if (!q || score(`zamanlayıcı hatırlatıcı timer iptal ${t.label}`, q) !== null) out.push({ key: `timer:${t.id}`, title: `${t.label || "Zamanlayıcı"} · ${left(t.at - Date.now())} kaldı`, hint: "Enter: iptal et", icon: <AlarmClock size={18} />, run: () => invoke("timer_cancel", { id: t.id }) });

    // "qr <text>" floats a code for a phone to read; a pasted address offers the same.
    const wanted = /^qr\s+(.+)$/i.exec(query.trim())?.[1] ?? (/^https?:\/\/\S+$/i.test(query.trim()) ? query.trim() : "");
    if (wanted) out.push({ key: "qr", title: wanted.slice(0, 80), hint: "QR kod göster", icon: <QrCode size={18} />, run: () => invoke("qr_show", { text: wanted }) });

    if (q) {
      const url = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(query.trim()) && !/^[\d.,]+$/.test(query.trim());
      if (url) out.push({ key: "url", title: query.trim(), hint: "Siteyi aç", icon: <Globe size={18} />, run: () => openUrl(query.includes("://") ? query.trim() : `https://${query.trim()}`) });
      out.push({ key: "web", title: query.trim(), hint: "Google'da ara", icon: <Search size={18} />, run: () => openUrl(`https://www.google.com/search?q=${encodeURIComponent(query.trim())}`) });
    }
    return out;
  }, [query, q, apps, used, clips, files, money, shareBase, timers, ready, copied, sure, sounds, modes]);

  const run = async (r: Result | undefined, other = false) => {
    if (!r) return;
    try { if ((await (other && r.other ? r.other : r.run)()) === "stay") return; } catch (e) { console.error(e); }
    hide();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setAt((at + 1) % Math.max(1, results.length));
    else if (e.key === "ArrowUp") setAt((at + results.length - 1) % Math.max(1, results.length));
    else if (e.key === "Enter") run(results[at], e.ctrlKey);
    else if (e.key === "Escape") hide();
    else return;
    e.preventDefault();
  };

  return (
    <div className="cw qs" onKeyDown={onKey}>
      <div className="qs-head">
        <span className="ui-tile" style={{ ["--tool" as string]: "#5b8cff" }}><Search size={18} /></span>
        <input ref={input} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Uygulama, dosya, hesap, “100 dolar”…" spellCheck={false} />
      </div>
      <div className="qs-list">
        {results.map((r, i) => (
          <button key={r.key} className={i === at ? "at" : ""} ref={i === at ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined} onMouseMove={() => i !== at && setAt(i)} title={r.other ? "Ctrl + Enter: klasörde göster" : undefined} onClick={(e) => run(r, e.ctrlKey)}>
            <span className="qs-ic">{r.icon}</span><b>{r.title}</b><em>{r.hint}</em>
          </button>
        ))}
      </div>
    </div>
  );
}

function Root() {
  useEffect(() => initTheme(), []);
  useEffect(() => {
    windowAcrylic(appWindow).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
  }, []);
  return <QuickSearch />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Root /></Boundary></StrictMode>);
