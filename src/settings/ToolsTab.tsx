import { useEffect, useState } from "react";
import { Activity, Camera, Captions, ClipboardList, Download, FileOutput, GalleryVertical, Languages, Layers, MessageCircle, MicOff, Pin, Pipette, Search, Smile, TextSelect, Video, Wrench } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { scene } from "../../site/scene";
import { ShortcutRecorder } from "./ShortcutRecorder";

// The website's picture, cut to a strip.
const SCENE = scene("tools").replace("0 0 1600 1000", "0 340 1600 400");

// The overlay would capture this window too, so it gets out of the way first.
const shot = async (mode?: string) => {
  await getCurrentWebviewWindow().hide();
  return invoke("shot_start", { mode });
};

type Tool = { name: string; desc: string; key?: string; keys?: string; icon: typeof Search; color?: string; run?: () => unknown };

// `key` is the setting that overrides the built-in shortcut in `keys` (see hotkeys.rs).
export const TOOLS: Tool[] = [
  { name: "İndirmeler", desc: "Dosya, video, torrent", key: "portik-downloads-hotkey", keys: "Alt+Shift+I", icon: Download, color: "#5b8cff", run: () => invoke("downloads_open") },
  { name: "Pano geçmişi", desc: "Kopyaladıkların", key: "portik-clipboard-hotkey", keys: "Alt+\"", icon: ClipboardList, color: "#a78bfa", run: () => invoke("clip_open") },
  { name: "Emoji ve semboller", desc: "Bul, tıkla, yazılsın", key: "portik-emoji-hotkey", keys: "Alt+Shift+E", icon: Smile, color: "#facc15", run: () => invoke("emoji_open") },
  { name: "Ekran görüntüsü", desc: "Seç, çiz, paylaş", key: "portik-shot-hotkey", keys: "Alt+Shift+S", icon: Camera, color: "#34d399", run: () => shot() },
  { name: "Uzun ekran görüntüsü", desc: "Tek parça uzun resim", icon: GalleryVertical, color: "#2dd4bf", run: () => shot("long") },
  { name: "Ekran kaydı", desc: "Seçili alanı MP4 yap", key: "portik-record-hotkey", keys: "Alt+Shift+V", icon: Video, color: "#f87171", run: () => shot("record") },
  { name: "Renk seçici", desc: "Ekrandan renk kodu al", key: "portik-color-hotkey", keys: "Alt+Shift+C", icon: Pipette, color: "#f472b6", run: () => shot("color") },
  { name: "Ekrandan çeviri", desc: "Yazıyı seç, çevir", key: "portik-translate-hotkey", keys: "Alt+Shift+T", icon: Languages, color: "#fbbf24", run: () => shot("translate") },
  { name: "Yazarak çeviri", desc: "Yaz, anında çevrilsin", key: "portik-typed-hotkey", keys: "Alt+Shift+Y", icon: Languages, color: "#fb923c", run: () => invoke("notch_ask", { tab: "translate" }) },
  { name: "Sor", desc: "Seçtiğin yapay zekaya sor", key: "portik-ask-hotkey", keys: "Alt+Shift+A", icon: MessageCircle, color: "#818cf8", run: () => invoke("notch_ask", { tab: "ask" }) },
  { name: "Mikrofonu kapat", desc: "Her programda, tek tuşla", key: "portik-mic-hotkey", keys: "Alt+Shift+M", icon: MicOff, color: "#f87171", run: () => invoke("mic_toggle") },
  { name: "Üstte tut", desc: "Öndeki pencere hep üstte", key: "portik-ontop-hotkey", keys: "Alt+Shift+P", icon: Pin, color: "#5b8cff" },
  { name: "Sistem asistanı", desc: "Kullanım, bellek, paylaşımlar", icon: Activity, color: "#22d3ee", run: () => invoke("open_assistant_window") },
  { name: "Araç kutusu", desc: "JSON, portlar, pencere düzeni", icon: Wrench, color: "#94a3b8", run: () => invoke("open_devtools_window") },
  { name: "Çalışma modları", desc: "Program, düzen, ses ve odak", icon: Layers, color: "#a3e635", run: () => { localStorage.setItem("portik-tool", "modes"); return invoke("open_devtools_window"); } },
  { name: "Dönüştürücü", desc: "Resim, PDF, video, ses, belge", icon: FileOutput, color: "#34d399", run: () => invoke("converter_open") },
  { name: "Kaydı yazıya dök", desc: "Sesten yazı ve özet", icon: Captions, color: "#a78bfa", run: () => invoke("transcript_open") },
  { name: "Hızlı arama", desc: "Uygulama, hesap, birim ara", key: "portik-search-hotkey", keys: "Alt+Space", icon: Search, color: "#38bdf8" },
  { name: "Seçili yazıyı çevir", desc: "Her programda seç, çevir", key: "portik-selection-hotkey", keys: "Alt+Shift+D", icon: TextSelect, color: "#fbbf24" },
];

export function useCustomKeys() {
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    Object.fromEntries(TOOLS.flatMap((tool) => (tool.key ? [[tool.key, localStorage.getItem(tool.key) || ""]] : []))),
  );
  const commit = (key: string, value: string) => {
    setCustom((c) => ({ ...c, [key]: value }));
    localStorage.setItem(key, value);
    invoke("save_setting", { key, value }).catch(() => {});
  };
  return [custom, commit] as const;
}

/** The built-in shortcut of a tool, for when the user has not chosen one. */
export function useBuiltInKeys(custom: Record<string, string>) {
  // Alt+Space can belong to another launcher; Portik then takes Shift+Alt+Space, so ask which one it got.
  const [searchKeys, setSearchKeys] = useState<string | null>(null);
  const ownSearch = custom["portik-search-hotkey"];
  useEffect(() => {
    const ask = () => invoke<string>("search_shortcut").then(setSearchKeys).catch(() => {});
    ask();
    const later = setTimeout(ask, 500); // a shortcut just cleared here is registered a moment later
    return () => clearTimeout(later);
  }, [ownSearch]);
  return ({ key, keys }: Pick<Tool, "key" | "keys">) => (key === "portik-search-hotkey" ? searchKeys ?? keys : keys);
}

export function ShortcutsTab() {
  const [custom, commit] = useCustomKeys();
  const builtIn = useBuiltInKeys(custom);
  return (
    <div className="key-list">
      {TOOLS.filter((tool) => tool.key).map(({ name, desc, key, keys, icon: Icon, color }) => (
        <div key={key} className="key-card" style={{ ["--tool" as string]: color }}>
          <span className="tool-icon"><Icon size={17} strokeWidth={1.75} /></span>
          <span className="tool-text">
            <span className="tool-name">{name}</span>
            <span className="tool-desc">{desc}</span>
          </span>
          <ShortcutRecorder value={custom[key!]} fallback={builtIn({ key, keys })} onCommit={(v) => commit(key!, v)} />
        </div>
      ))}
    </div>
  );
}

export function ToolsTab() {
  const [custom] = useCustomKeys();

  return (
    <>
      <div className="page-scene" dangerouslySetInnerHTML={{ __html: SCENE }} />
      <div className="tool-grid">
        {TOOLS.filter((tool) => tool.run).map(({ name, desc, key, keys, icon: Icon, color, run }) => (
          <button key={name} className="tool-tile" onClick={() => void run?.()} style={{ ["--tool" as string]: color }}>
            <span className="tool-icon"><Icon size={18} strokeWidth={1.75} /></span>
            <span className="tool-text">
              <span className="tool-name">{name}</span>
              <span className="tool-desc">{desc}</span>
              {keys && (
                <span className="tool-keys">{(custom[key!] || keys).split("+").map((k) => <kbd key={k}>{k}</kbd>)}</span>
              )}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
