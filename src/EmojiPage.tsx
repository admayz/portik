import "./uiEnglish";
/** Emoji and symbol picker (Alt+Shift+E). Enter or a click types the sign into the app you came from. */
import './platform';
import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boundary } from "./components/Boundary";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { windowAcrylic } from "./windowAcrylic";
import { invoke } from "@tauri-apps/api/core";
import { Apple, Car, Clock3, Flag, Lightbulb, PawPrint, Search, Shapes, Sigma, Smile, Trophy, Users, X } from "lucide-react";
import { EMOJI, SYMBOLS, search, type Pick } from "./emoji";
import { uiLanguage } from "./i18n";
import { initTheme } from "./theme";
import "./Calendar.css";
import "./EmojiPage.css";

const appWindow = getCurrentWebviewWindow();
const COLUMNS = 8;
const RECENT = "portik-emoji-recent";
const TONE = "portik-emoji-tone";

// Flag pictures (flag-icons, MIT): Windows draws no flag emoji. Each stays its own file, fetched only when shown.
const flags = import.meta.glob<string>("../node_modules/flag-icons/flags/4x3/*.svg", { eager: true, query: "?url&no-inline", import: "default" });
/** The flag-icons file a flag emoji stands for. A country's is two "regional letters"; England, Scotland and Wales are
 * a black flag followed by invisible "tag" letters. */
const flagOf = (char: string) => {
  const points = [...char].map((c) => c.codePointAt(0)!);
  const letters = (from: number[], a: number) => (from.every((n) => n >= a && n < a + 26) ? String.fromCharCode(...from.map((n) => 97 + n - a)) : "");
  let code = points.length === 2 ? letters(points, 0x1f1e6) : "";
  if (points[0] === 0x1f3f4 && points[points.length - 1] === 0xe007f) {
    const tag = letters(points.slice(1, -1), 0xe0061);
    code = tag && `${tag.slice(0, 2)}-${tag.slice(2)}`;
  }
  // Ascension and Tristan da Cunha are filed under Saint Helena; Ceuta and Melilla fly Spain's.
  code = ({ ac: "sh-ac", ta: "sh-ta", ea: "es" } as Record<string, string>)[code] ?? code;
  return code ? flags[`../node_modules/flag-icons/flags/4x3/${code}.svg`] : undefined;
};

/** An older Windows draws a newer emoji as a black box, or a joined one as its separate parts: try one of each release. */
function newestDrawn(): number {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return 99;
  const font = "18px 'Segoe UI Emoji', sans-serif";
  const drawn = (char: string) => {
    g.clearRect(0, 0, 24, 24);
    g.font = font;
    g.textBaseline = "top";
    g.fillStyle = "#000";
    if (g.measureText(char).width > g.measureText("😀").width * 1.5) return false;
    g.fillText(char, 0, 0);
    const d = g.getImageData(0, 0, 24, 24).data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && Math.max(d[i], d[i + 1], d[i + 2]) > 60) return true;
    return false;
  };
  if (!drawn("😀")) return 99; // no colour font at all: hide nothing
  const probes: [number, string][] = [[12.1, "🧑‍🦰"], [13, "🥲"], [13.1, "😮‍💨"], [14, "🫠"], [15, "🩷"], [15.1, "🙂‍↕️"]];
  const missing = probes.find(([, char]) => !drawn(char));
  return missing ? missing[0] - 0.05 : 99;
}

const newest = newestDrawn();
// Skin tones this Windows cannot draw are left off; the emoji itself stays.
const groups = EMOJI.map((group) => group.filter((p) => p.version <= newest).map((p) => ((p.skinsSince ?? 0) > newest ? { ...p, skins: undefined } : p)));
const everything = [...groups.flat(), ...SYMBOLS];
const symbols = new Set(SYMBOLS.map((p) => p.char));
// Every skin tone too, so a recent one still has its name.
const byChar = new Map(everything.flatMap((p) => [p.char, ...(p.skins ?? [])].map((char) => [char, p] as const)));

const ICONS = [Smile, Users, PawPrint, Apple, Car, Trophy, Lightbulb, Shapes, Flag];
const NAMES = ["Yüzler", "İnsanlar", "Hayvanlar ve doğa", "Yiyecek ve içecek", "Yolculuk ve yerler", "Etkinlikler", "Nesneler", "İşaretler", "Bayraklar"];
// Recent first, then the emoji groups, then the typographic symbols.
const TABS = [
  { name: "Son kullanılanlar", Icon: Clock3 },
  ...NAMES.map((name, i) => ({ name, Icon: ICONS[i] })),
  { name: "Semboller", Icon: Sigma },
];
const HANDS = ["✋", "✋🏻", "✋🏼", "✋🏽", "✋🏾", "✋🏿"];

const recentChars = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
};
/** The tab a fresh window starts on: what was used before, else the faces. */
const startTab = () => (recentChars().length ? 0 : 1);

function Emoji() {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState(startTab);
  const [at, setAt] = useState(0);
  const [tone, setTone] = useState(() => Number(localStorage.getItem(TONE)) || 0);
  const [recent, setRecent] = useState(recentChars);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const turkish = uiLanguage() === "tr";

  const shown = useMemo(() => {
    if (query.trim()) return search(everything, query);
    // A recent sign keeps the skin tone it was typed with.
    if (tab === 0) return recent.map((char) => ({ tr: "", en: "", words: "", version: 0, ...byChar.get(char), char, skins: undefined }));
    return tab === TABS.length - 1 ? SYMBOLS : groups[tab - 1];
  }, [query, tab, recent]);
  const toned = (p: Pick) => (tone && p.skins ? p.skins[tone - 1] : p.char);

  useEffect(() => { setAt(0); setCopied(false); }, [query, tab]);
  useEffect(() => { selected.current?.scrollIntoView({ block: "nearest" }); }, [at, shown]);
  // Every time the window is shown again it starts clean.
  useEffect(() => {
    const un = appWindow.onFocusChanged(({ payload: focused }) => {
      if (!focused) return;
      setQuery(""); setAt(0); setCopied(false); setRecent(recentChars()); setTab(startTab());
      requestAnimationFrame(() => input.current?.focus());
    });
    return () => { un.then((f) => f()); };
  }, []);

  const use = (p: Pick | undefined, copy: boolean) => {
    if (!p) return;
    const text = toned(p);
    const next = [text, ...recentChars().filter((c) => c !== text)].slice(0, COLUMNS * 4);
    localStorage.setItem(RECENT, JSON.stringify(next));
    if (copy) {
      // The window stays: the first tab follows, and "copied" is only said when it is true.
      setRecent(next);
      if (!query.trim() && tab === 0) setAt(0); // it moved to the front
      invoke<boolean>("copy_to_clipboard", { text }).then(setCopied).catch(() => { });
    } else {
      invoke("emoji_insert", { text }).catch(() => { });
    }
  };
  const nextTone = () => {
    const next = (tone + 1) % HANDS.length;
    localStorage.setItem(TONE, String(next));
    setTone(next);
    setCopied(false);
    input.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const last = shown.length - 1;
    const move = (by: number) => { setCopied(false); setAt(Math.max(0, Math.min(last, at + by))); };
    if (e.key === "ArrowRight") move(1);
    else if (e.key === "ArrowLeft") move(-1);
    else if (e.key === "ArrowDown") move(COLUMNS);
    else if (e.key === "ArrowUp") move(-COLUMNS);
    else if (e.key === "Enter") use(shown[at], e.ctrlKey);
    else if (e.key === "Tab") { setQuery(""); setTab((tab + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length); }
    else if (e.key === "Escape") { if (query) setQuery(""); else invoke("popup_hide").catch(() => { }); }
    else return;
    e.preventDefault();
  };

  const active = shown[at];
  return (
    <div className="cw em" onKeyDown={onKey}>
      <div className="em-head" data-tauri-drag-region>
        <Search size={16} />
        <input ref={input} autoFocus value={query} onChange={(e) => { setCopied(false); setQuery(e.target.value); }} placeholder="Ara (gülen, kalp, ok, euro…)" />
        <button onClick={() => invoke("popup_hide").catch(() => { })} title="Kapat (Esc)" aria-label="Kapat"><X size={15} /></button>
      </div>
      <div className="em-tabs">
        {TABS.map(({ name, Icon }, i) => (
          <button key={name} className={!query && i === tab ? "on" : ""} title={name} aria-label={name} onClick={() => { setQuery(""); setTab(i); input.current?.focus(); }}>
            <Icon size={15} />
          </button>
        ))}
      </div>
      <div className="em-title">{query.trim() ? "Arama sonuçları" : TABS[tab].name}</div>
      <div className="em-grid">
        {shown.length === 0 && <div className="em-empty">{query.trim() ? "Eşleşen yok." : "Seçtiklerin burada görünür."}</div>}
        {shown.map((p, i) => {
          const char = toned(p);
          const flag = flagOf(char);
          return (
            <button key={p.char} ref={i === at ? selected : null} className={i === at ? "at" : ""} tabIndex={-1} aria-label={turkish ? p.tr : p.en}
              onMouseMove={() => i !== at && setAt(i)} onClick={(e) => use(p, e.ctrlKey)}>
              {flag ? <img src={flag} alt="" draggable={false} loading="lazy" /> : <span className={symbols.has(char) ? "em-sign" : undefined} data-user-text>{symbols.has(char) ? `${char}\uFE0E` : char}</span>}
            </button>
          );
        })}
      </div>
      <div className="em-foot">
        <span className="em-name" data-user-text>{copied ? "" : active ? (turkish ? active.tr : active.en) : ""}</span>
        {copied ? <span className="em-hint">Kopyalandı</span> : <span className="em-hint">Enter yazar · Ctrl+Enter kopyalar</span>}
        <button onClick={nextTone} title="Ten rengi" aria-label="Ten rengi"><span data-user-text>{HANDS[tone]}</span></button>
      </div>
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
  return <Emoji />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Boundary><Root /></Boundary></StrictMode>);
