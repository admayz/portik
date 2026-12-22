import { useState } from "react";
import { Activity, Camera, ClipboardList, Download, Keyboard, Languages, MessageCircle, Pipette, Search, TextSelect, Video, Wrench } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { SettingRow } from "./SettingRow";
import { SettingSection } from "./SettingSection";
import { ShortcutRecorder } from "./ShortcutRecorder";
import { AskModel } from "./AskModel";

// The overlay would capture this window too, so it gets out of the way first.
const shot = async (mode?: string) => {
  await getCurrentWebviewWindow().hide();
  return invoke("shot_start", { mode });
};

type Tool = { name: string; desc: string; key?: string; keys?: string; icon: typeof Search; color?: string; run?: () => unknown };

// `key` is the setting that overrides the built-in shortcut in `keys` (see hotkeys.rs).
const TOOLS: Tool[] = [
  { name: "İndirmeler", desc: "Dosya, video, torrent", key: "portik-downloads-hotkey", keys: "Alt+Shift+I", icon: Download, color: "#5b8cff", run: () => invoke("downloads_open") },
  { name: "Pano geçmişi", desc: "Kopyaladıkların", key: "portik-clipboard-hotkey", keys: "Alt+\"", icon: ClipboardList, color: "#a78bfa", run: () => invoke("clip_open") },
  { name: "Ekran görüntüsü", desc: "Seç, çiz, paylaş", key: "portik-shot-hotkey", keys: "Alt+Shift+S", icon: Camera, color: "#34d399", run: () => shot() },
  { name: "Ekran kaydı", desc: "Seçili alanı MP4 yap", key: "portik-record-hotkey", keys: "Alt+Shift+V", icon: Video, color: "#f87171", run: () => shot("record") },
  { name: "Renk seçici", desc: "Ekrandan renk kodu al", key: "portik-color-hotkey", keys: "Alt+Shift+C", icon: Pipette, color: "#f472b6", run: () => shot("color") },
  { name: "Ekrandan çeviri", desc: "Yazıyı seç, çevir", key: "portik-translate-hotkey", keys: "Alt+Shift+T", icon: Languages, color: "#fbbf24", run: () => shot("translate") },
  { name: "Yazarak çeviri", desc: "Yaz, anında çevrilsin", key: "portik-typed-hotkey", keys: "Alt+Shift+Y", icon: Languages, color: "#fb923c", run: () => invoke("notch_ask", { tab: "translate" }) },
  { name: "Sor", desc: "OpenCode ile konuş", key: "portik-ask-hotkey", keys: "Alt+Shift+A", icon: MessageCircle, color: "#818cf8", run: () => invoke("notch_ask", { tab: "ask" }) },
  { name: "Sistem asistanı", desc: "Kullanım, bellek, paylaşımlar", icon: Activity, color: "#22d3ee", run: () => invoke("open_assistant_window") },
  { name: "Araç kutusu", desc: "JSON, portlar, pencere düzeni", icon: Wrench, color: "#94a3b8", run: () => invoke("open_devtools_window") },
  { name: "Hızlı arama", desc: "", key: "portik-search-hotkey", keys: "Shift+Alt+Space", icon: Search },
  { name: "Seçili yazıyı çevir", desc: "", key: "portik-selection-hotkey", keys: "Alt+Shift+D", icon: TextSelect },
];

export function ToolsTab() {
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    Object.fromEntries(TOOLS.flatMap((tool) => (tool.key ? [[tool.key, localStorage.getItem(tool.key) || ""]] : []))),
  );

  const commit = (key: string, value: string) => {
    setCustom((c) => ({ ...c, [key]: value }));
    localStorage.setItem(key, value);
    invoke("save_setting", { key, value }).catch(() => {});
  };

  return (
    <>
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
      <AskModel />
      <SettingSection id="tools-shortcuts" title="Kısayolları değiştir">
        {TOOLS.filter((tool) => tool.key).map(({ name, key, keys }, i, all) => (
          <SettingRow key={key} icon={Keyboard} label={name} divider={i < all.length - 1}>
            <ShortcutRecorder value={custom[key!]} fallback={keys} onCommit={(v) => commit(key!, v)} />
          </SettingRow>
        ))}
      </SettingSection>
    </>
  );
}
