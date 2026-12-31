import { useMemo, useState } from "react";
import {
  Activity, AppWindow, Bot, BellRing, BookOpen, CalendarDays, Camera, ChevronDown, ClipboardList, Download, Gauge, Languages, Link2, MessageCircle,
  Monitor, Music, Palette, PanelTop, Search, ShieldCheck, Smile, FileOutput, Wrench,
} from "lucide-react";
import { uiLanguage, useT } from "../i18n";
import { english } from "../uiEnglish";
import { GUIDE, searchGuide } from "./guide";
import { TOOLS, useBuiltInKeys, useCustomKeys } from "./ToolsTab";

const LOOK: Record<string, [icon: typeof Search, color: string]> = {
  start: [BookOpen, "#5b8cff"],
  notch: [PanelTop, "#a78bfa"],
  cards: [BellRing, "#fb923c"],
  dock: [Monitor, "#34d399"],
  search: [Search, "#38bdf8"],
  emoji: [Smile, "#facc15"],
  clipboard: [ClipboardList, "#a78bfa"],
  shot: [Camera, "#34d399"],
  share: [Link2, "#2dd4bf"],
  downloads: [Download, "#5b8cff"],
  translate: [Languages, "#fbbf24"],
  ask: [MessageCircle, "#818cf8"],
  converter: [FileOutput, "#34d399"],
  toolbox: [Wrench, "#94a3b8"],
  calendar: [CalendarDays, "#f87171"],
  assistant: [Activity, "#22d3ee"],
  widgets: [AppWindow, "#f472b6"],
  song: [Music, "#f472b6"],
  agents: [Bot, "#fb923c"],
  look: [Palette, "#f472b6"],
  system: [Gauge, "#94a3b8"],
  privacy: [ShieldCheck, "#34d399"],
};

/** `Ctrl+K` in a text becomes a key. */
const withKeys = (text: string) => text.split("`").map((part, i) => (i % 2 ? <kbd key={i}>{part}</kbd> : part));

export function GuideTab() {
  useT(); // redraws when the language changes
  const lang = uiLanguage() === "tr" ? 0 : 1;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [custom] = useCustomKeys();
  const builtIn = useBuiltInKeys(custom);
  const topics = useMemo(() => searchGuide(query, lang), [query, lang]);
  const searching = topics !== GUIDE;

  // The page carries its own English, so the swap in uiEnglish.ts leaves it alone.
  return (
    <div className="guide" dir="ltr" data-user-text>
      <label className="guide-search">
        <Search size={14} strokeWidth={1.75} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          placeholder={["Rehberde ara: QR, torrent, raf…", "Search the guide: QR, torrent, shelf…"][lang]}
          spellCheck={false}
        />
      </label>
      {topics.map(({ id, name, about, keys, items }) => {
        const [Icon, color] = LOOK[id];
        const shown = searching || open === id;
        return (
          <section key={id} className={`guide-topic${shown ? " open" : ""}`} style={{ ["--tool" as string]: color }}>
            <button className="guide-head" aria-expanded={shown} disabled={searching} onClick={() => setOpen(shown ? null : id)}>
              <span className="tool-icon"><Icon size={17} strokeWidth={1.75} /></span>
              <span className="tool-text">
                <span className="tool-name">{name[lang]}</span>
                <span className="tool-desc">{about[lang]}</span>
              </span>
              {!searching && <ChevronDown size={14} strokeWidth={1.75} className="guide-chevron" />}
            </button>
            {shown && (
              <div className="guide-body">
                {keys?.map((key) => {
                  const tool = TOOLS.find((x) => x.key === key)!;
                  const pressed = custom[key] || builtIn(tool);
                  return pressed && (
                    <p key={key} className="guide-keys">
                      <span>{lang ? english(tool.name) : tool.name}</span>
                      <kbd>{pressed}</kbd>
                    </p>
                  );
                })}
                {items.map((item) => (
                  <div key={item.name[1]} className="guide-item">
                    <h3>{item.name[lang]}</h3>
                    <p>{withKeys(item.text[lang])}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {!topics.length && <div className="settings-search-empty">{["Rehberde böyle bir şey yok.", "Nothing like that in the guide."][lang]}</div>}
    </div>
  );
}
