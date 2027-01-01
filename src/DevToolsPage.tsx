import { uiLocale } from "./i18n";
import { shown } from "./uiEnglish";
/** The toolbox: converters, generators and a few system helpers. Nothing leaves the computer. */
import './platform';
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { windowAcrylic } from "./windowAcrylic";
import { invoke } from "@tauri-apps/api/core";
import { Binary, Braces, CalendarClock, CaseSensitive, Clock, FileLock2, Fingerprint, GitCompare, Hash, KeyRound, Layers, LayoutGrid, Link2, Lock, Pipette, Plug, Regex, Search, TextQuote } from "lucide-react";
import { WindowControls } from "./components/WindowControls";
import { initTheme } from "./theme";
import { base64, cronDescribe, cronNext, detect, formatJson, hashes, jwtDecode, lorem, password, timestamp } from "./devTools";
import { attempt, In, Num, Out, Problem, Row, Toggle, type Text } from "./devToolsUi";
import { ModesTool } from "./ModesTool";
import { CaseTool, ColorTool, DiffTool, LayoutTool, LockTool, PortTool, RegexTool, UrlTool } from "./ToolboxTools";
import "./Calendar.css";
import "./DevToolsPage.css";

const appWindow = getCurrentWebviewWindow();

// Colors and icon tiles follow the Tools tab in Settings.
const GROUPS = [
  ["Dönüştür", [
    ["time", "Zaman damgası", Clock, "#5b8cff", "Unix zamanı ile tarih arasında"],
    ["base64", "Base64", Binary, "#a78bfa", "Metni kodla ya da çöz"],
    ["url", "URL", Link2, "#22d3ee", "Adreslerde güvenli yazım"],
    ["color", "Renk", Pipette, "#f472b6", "HEX, RGB ve HSL"],
    ["case", "Harf biçimi", CaseSensitive, "#fb923c", "Büyük, küçük, camel, snake"],
  ]],
  ["İncele", [
    ["json", "JSON", Braces, "#fbbf24", "Biçimlendir ve sırala"],
    ["jwt", "JWT", KeyRound, "#f87171", "Belirtecin içini gör"],
    ["diff", "Karşılaştır", GitCompare, "#34d399", "İki metin ya da JSON arasındaki fark"],
    ["regex", "Regex", Regex, "#818cf8", "Eşleşmeleri yazarken gör"],
    ["cron", "Cron", CalendarClock, "#2dd4bf", "Zamanlama ifadesini oku"],
  ]],
  ["Üret", [
    ["hash", "Hash", Fingerprint, "#94a3b8", "MD5 ve SHA özetleri"],
    ["password", "Şifre", Lock, "#34d399", "Rastgele, güçlü parolalar"],
    ["uuid", "UUID", Hash, "#a78bfa", "Benzersiz kimlikler"],
    ["lorem", "Lorem Ipsum", TextQuote, "#fbbf24", "Yer tutucu metin"],
  ]],
  ["Sistem", [
    ["ports", "Portlar", Plug, "#5b8cff", "Hangi program hangi portu dinliyor"],
    ["lock", "Dosya kilidi", FileLock2, "#f87171", "Dosyayı kim kullanıyor"],
    ["modes", "Çalışma modları", Layers, "#a3e635", "Programlar, pencereler, ses ve odak tek basışta"],
    ["layout", "Pencere düzeni", LayoutGrid, "#22d3ee", "Pencere yerlerini kaydet ve geri getir"],
  ]],
] as const;
const TOOLS = GROUPS.flatMap(([, tools]) => [...tools]);
type Tool = typeof GROUPS[number][1][number][0];
function TimeTool({ value, set }: Text) {
  const d = timestamp(value);
  const local = d?.toLocaleString(uiLocale(), { dateStyle: "full", timeStyle: "medium" }) ?? "";
  return <>
    <In label="Zaman damgası ya da tarih" value={value} set={set} placeholder="1797964496 · 2026-12-22 21:34" />
    <Row><button className="dt-main" onClick={() => set(String(Math.floor(Date.now() / 1000)))}>Şimdi</button></Row>
    <Problem text={value.trim() && !d ? "Tarih okunamadı" : undefined} />
    <Out label="Yerel saat" text={local} />
    <Out label="UTC (ISO 8601)" text={d?.toISOString() ?? ""} />
    <Out label="Saniye" text={d ? String(Math.floor(d.getTime() / 1000)) : ""} />
    <Out label="Milisaniye" text={d ? String(d.getTime()) : ""} />
  </>;
}

function CronTool({ value, set }: Text) {
  const [count, setCount] = useState(10);
  const r = value.trim() ? attempt(() => ({ text: cronDescribe(value), next: cronNext(value, count) })) : {};
  const next = r.out?.next.map((d) => d.toLocaleString(uiLocale(), { weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })).join("\n") ?? "";
  return <>
    <In label="Cron ifadesi (5 ya da 6 bölüm)" value={value} set={set} placeholder="*/15 9-17 * * MON-FRI" />
    <Row><Num label="Tarih sayısı" value={count} set={setCount} max={100} /></Row>
    <Problem text={r.error} />
    <Out label="Açıklama" text={r.out?.text ?? ""} />
    <Out label="Sonraki zamanlar" text={next} rows={12} />
  </>;
}

function Base64Tool({ value, set }: Text) {
  const [encode, setEncode] = useState(true);
  const r = attempt(() => base64(value, encode));
  return <>
    <Row><div className="dt-seg"><button className={encode ? "on" : ""} onClick={() => setEncode(true)}>Kodla</button><button className={encode ? "" : "on"} onClick={() => setEncode(false)}>Çöz</button></div></Row>
    <In label="Girdi" value={value} set={set} rows={8} />
    <Problem text={r.error ? "Geçerli bir Base64 metni değil" : undefined} />
    <Out label="Çıktı" text={r.out ?? ""} rows={8} />
  </>;
}

function JwtTool({ value, set }: Text) {
  const r = value.trim() ? attempt(() => jwtDecode(value)) : {};
  const exp = Number(r.out?.claims.exp);
  return <>
    <In label="Belirteç" value={value} set={set} rows={4} />
    <Problem text={r.error ? "Geçerli bir JWT değil" : undefined} />
    {exp > 0 && <div className={exp * 1000 < Date.now() ? "dt-error" : "dt-note"}>{exp * 1000 < Date.now() ? "Süresi dolmuş" : "Geçerlilik sonu"}: {new Date(exp * 1000).toLocaleString(uiLocale())}</div>}
    <div className="dt-note">İmza doğrulanmaz, yalnızca içerik çözülür.</div>
    <Out label="Başlık" text={r.out?.header ?? ""} rows={4} />
    <Out label="Yük" text={r.out?.payload ?? ""} rows={10} />
  </>;
}

function JsonTool({ value, set }: Text) {
  const [indent, setIndent] = useState("2");
  const [sort, setSort] = useState(false);
  const r = value.trim() ? attempt(() => formatJson(value, indent === "tab" ? "\t" : Number(indent), sort)) : {};
  return <>
    <Row>
      <label className="dt-check">Girinti<select value={indent} onChange={(e) => setIndent(e.target.value)}><option value="2">2 boşluk</option><option value="4">4 boşluk</option><option value="tab">Sekme</option><option value="0">Tek satır</option></select></label>
      <Toggle label="Anahtarları sırala" on={sort} set={setSort} />
    </Row>
    <In label="Girdi" value={value} set={set} rows={8} />
    <Problem text={r.error} />
    {r.out?.rounded && <div className="dt-error">Çok büyük sayılar yuvarlandı; çıktıyı kopyalamadan önce kontrol et.</div>}
    <Out label="Çıktı" text={r.out?.text ?? ""} rows={12} />
  </>;
}

function HashTool({ value, set }: Text) {
  const [upper, setUpper] = useState(false);
  const [sums, setSums] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    hashes(value).then((h) => live && setSums(h));
    return () => { live = false; };
  }, [value]);
  return <>
    <In label="Girdi" value={value} set={set} rows={5} />
    <Row><Toggle label="Büyük harf" on={upper} set={setUpper} /></Row>
    {["MD5", "SHA1", "SHA256", "SHA512"].map((k) => <Out key={k} label={k} text={upper ? (sums[k] ?? "").toUpperCase() : sums[k] ?? ""} />)}
  </>;
}

const SETS: [string, string][] = [["Küçük harf", "abcdefghijklmnopqrstuvwxyz"], ["Büyük harf", "ABCDEFGHIJKLMNOPQRSTUVWXYZ"], ["Rakam", "0123456789"], ["Özel karakter", "!@#$%^&*"]];

function PasswordTool() {
  const [length, setLength] = useState(20);
  const [count, setCount] = useState(1);
  const [on, setOn] = useState([true, true, true, true]);
  const [exclude, setExclude] = useState("");
  const [r, setR] = useState<{ out?: string; error?: string }>({});
  const make = () => setR(attempt(() => Array.from({ length: count }, () => password(length, SETS.filter((_, i) => on[i]).map((s) => s[1]), exclude)).join("\n")));
  useEffect(make, [length, count, on, exclude]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <Row><Num label="Uzunluk" value={length} set={setLength} max={256} /><Num label="Adet" value={count} set={setCount} max={50} /></Row>
    <Row>{SETS.map(([label], i) => <Toggle key={label} label={label} on={on[i]} set={(v) => setOn(on.map((x, j) => (j === i ? v : x)))} />)}</Row>
    <In label="Hariç tutulacak karakterler" value={exclude} set={setExclude} />
    <Row><button className="dt-main" onClick={make}>Yeniden oluştur</button></Row>
    <Problem text={r.error} />
    <Out label="Parolalar" text={r.out ?? ""} rows={6} secret />
    <div className="dt-note">Kopyalanan parola pano geçmişine yazılmaz.</div>
  </>;
}

function UuidTool() {
  const [count, setCount] = useState(5);
  const [dashes, setDashes] = useState(true);
  const [upper, setUpper] = useState(false);
  const make = (n: number) => Array.from({ length: n }, () => crypto.randomUUID());
  const [ids, setIds] = useState(() => make(5));
  const text = ids.map((id) => (dashes ? id : id.replace(/-/g, ""))).map((id) => (upper ? id.toUpperCase() : id)).join("\n");
  return <>
    <Row><Num label="Adet" value={count} set={(n) => { setCount(n); setIds(make(n)); }} max={200} /><Toggle label="Tireli" on={dashes} set={setDashes} /><Toggle label="Büyük harf" on={upper} set={setUpper} /></Row>
    <Row><button className="dt-main" onClick={() => setIds(make(count))}>Yeniden oluştur</button></Row>
    <Out label="UUID (v4)" text={text} rows={14} />
  </>;
}

function LoremTool() {
  const [kind, setKind] = useState<"words" | "sentences" | "paragraphs">("paragraphs");
  const [count, setCount] = useState(2);
  const [start, setStart] = useState(true);
  const [text, setText] = useState("");
  const make = () => setText(lorem(kind, count, start));
  useEffect(make, [kind, count, start]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <Row>
      <label className="dt-check">Tür<select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="words">Kelime</option><option value="sentences">Cümle</option><option value="paragraphs">Paragraf</option></select></label>
      <Num label="Adet" value={count} set={setCount} max={200} />
      <Toggle label="'Lorem ipsum…' ile başla" on={start} set={setStart} />
    </Row>
    <Row><button className="dt-main" onClick={make}>Yeniden oluştur</button></Row>
    <Out label="Çıktı" text={text} rows={14} />
  </>;
}

function DevTools() {
  const [tool, setTool] = useState<Tool>("time");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const seen = useRef("");
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase("tr-TR");
  const matches = (label: string) => label.toLocaleLowerCase("tr-TR").includes(q) || shown(label).toLocaleLowerCase(uiLocale()).includes(query.trim().toLocaleLowerCase(uiLocale()));
  const [, title, Icon, color, about] = TOOLS.find(([k]) => k === tool) ?? TOOLS[0];
  const text = (k: Tool | "diff2"): Text => ({ value: inputs[k] ?? "", set: (v) => setInputs((all) => ({ ...all, [k]: v })) });

  const requested = useRef(false);
  useEffect(() => initTheme(), []);
  // The quick search can ask for a tool before opening the window.
  useEffect(() => {
    const jump = () => {
      const want = localStorage.getItem("portik-tool");
      if (!want) return;
      localStorage.removeItem("portik-tool");
      requested.current = true;
      setTool(want as Tool);
    };
    jump();
    const un = appWindow.onFocusChanged(({ payload }) => { if (payload) jump(); });
    return () => { un.then((f) => f()); };
  }, []);
  useEffect(() => {
    // A newly copied JSON, JWT or timestamp opens its tool; the same one is not pushed in twice.
    const fromClipboard = async () => {
      // A tool that was asked for by name stays; the clipboard only fills, never switches away from it.
      const wanted = requested.current;
      requested.current = false;
      const clip = (await invoke<string>("clip_current").catch(() => "")).trim();
      const kind = detect(clip);
      if (!kind || clip === seen.current) return;
      const before = seen.current;
      seen.current = clip;
      if (wanted) return;
      // What was typed by hand is not replaced.
      setInputs((all) => (all[kind] && all[kind] !== before ? all : { ...all, [kind]: clip }));
      setTool(kind);
    };
    fromClipboard();
    windowAcrylic(appWindow).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
    const un = appWindow.onFocusChanged(({ payload }) => { if (payload) fromClipboard(); });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") invoke("popup_hide").catch(() => { }); };
    window.addEventListener("keydown", key);
    return () => { un.then((f) => f()); window.removeEventListener("keydown", key); };
  }, []);

  return (
    <div className="cw dt">
      <div className="cw-titlebar" data-tauri-drag-region>
        <span className="cw-title-text" data-tauri-drag-region>Araç kutusu</span>
        <WindowControls />
      </div>
      <div className="dt-body">
        <nav>
          <label className="dt-search"><Search size={14} /><input value={query} placeholder="Araç ara" spellCheck={false} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { const hit = TOOLS.find(([, l]) => matches(l)); if (e.key === "Enter" && hit) { setTool(hit[0]); setQuery(""); } }} /></label>
          {GROUPS.map(([group, tools]) => {
            const found = tools.filter(([, l]) => matches(l));
            return found.length > 0 && (
              <div key={group} className="dt-group">
                <h2>{group}</h2>
                {found.map(([k, l, I, c]) => (
                  <button key={k} className={tool === k ? "on" : ""} style={{ ["--tool" as string]: c }} onClick={() => setTool(k)}><I size={15} strokeWidth={1.75} /><span>{l}</span></button>
                ))}
              </div>
            );
          })}
        </nav>
        <main key={tool} style={{ ["--tool" as string]: color }}>
          <header>
            <span className="dt-tile"><Icon size={20} strokeWidth={1.75} /></span>
            <div><h1>{title}</h1><p>{about}</p></div>
          </header>
          {tool === "time" ? <TimeTool {...text("time")} /> : tool === "cron" ? <CronTool {...text("cron")} /> : tool === "base64" ? <Base64Tool {...text("base64")} />
            : tool === "jwt" ? <JwtTool {...text("jwt")} /> : tool === "json" ? <JsonTool {...text("json")} /> : tool === "hash" ? <HashTool {...text("hash")} />
              : tool === "password" ? <PasswordTool /> : tool === "uuid" ? <UuidTool /> : tool === "lorem" ? <LoremTool />
                : tool === "diff" ? <DiffTool {...text("diff")} other={text("diff2")} /> : tool === "regex" ? <RegexTool {...text("regex")} /> : tool === "url" ? <UrlTool {...text("url")} />
                  : tool === "color" ? <ColorTool {...text("color")} /> : tool === "case" ? <CaseTool {...text("case")} /> : tool === "ports" ? <PortTool /> : tool === "lock" ? <LockTool {...text("lock")} /> : tool === "modes" ? <ModesTool /> : <LayoutTool />}
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><DevTools /></Boundary></StrictMode>);
