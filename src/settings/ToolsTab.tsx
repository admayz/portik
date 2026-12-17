import { Activity, Camera, ClipboardList, Download, Languages, Pipette, Search, TextSelect, Video } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

// The overlay would capture this window too, so it gets out of the way first.
const shot = async (mode?: string) => {
  await getCurrentWebviewWindow().hide();
  return invoke("shot_start", { mode });
};

const TOOLS = [
  { name: "İndirmeler", desc: "Dosya, video, torrent", keys: ["Alt", "Shift", "I"], icon: Download, color: "#5b8cff", run: () => invoke("downloads_open") },
  { name: "Pano geçmişi", desc: "Kopyaladıkların", keys: ["Alt", "\""], icon: ClipboardList, color: "#a78bfa", run: () => invoke("clip_open") },
  { name: "Ekran görüntüsü", desc: "Seç, çiz, paylaş", keys: ["Alt", "Shift", "S"], icon: Camera, color: "#34d399", run: () => shot() },
  { name: "Ekran kaydı", desc: "Seçili alanı MP4 yap", keys: ["Alt", "Shift", "V"], icon: Video, color: "#f87171", run: () => shot("record") },
  { name: "Renk seçici", desc: "Ekrandan renk kodu al", keys: ["Alt", "Shift", "C"], icon: Pipette, color: "#f472b6", run: () => shot("color") },
  { name: "Ekrandan çeviri", desc: "Yazıyı seç, çevir", keys: ["Alt", "Shift", "T"], icon: Languages, color: "#fbbf24", run: () => shot("translate") },
  { name: "Sistem asistanı", desc: "Kullanım, bellek, paylaşımlar", keys: [], icon: Activity, color: "#22d3ee", run: () => invoke("open_assistant_window") },
];

// Work only from their shortcut: they act on whatever is in front.
const KEYS_ONLY = [
  { name: "Hızlı arama", keys: ["Shift", "Alt", "Boşluk"], icon: Search },
  { name: "Seçili yazıyı çevir", keys: ["Alt", "Shift", "D"], icon: TextSelect },
];

const Keys = ({ keys }: { keys: string[] }) => (
  <span className="tool-keys">{keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>
);

export function ToolsTab() {
  return (
    <>
      <div className="tool-grid">
        {TOOLS.map(({ name, desc, keys, icon: Icon, color, run }) => (
          <button key={name} className="tool-tile" onClick={() => void run()} style={{ ["--tool" as string]: color }}>
            <span className="tool-icon"><Icon size={18} strokeWidth={1.75} /></span>
            <span className="tool-text">
              <span className="tool-name">{name}</span>
              <span className="tool-desc">{desc}</span>
              {keys.length > 0 && <Keys keys={keys} />}
            </span>
          </button>
        ))}
      </div>
      <div className="tool-list">
        {KEYS_ONLY.map(({ name, keys, icon: Icon }) => (
          <div key={name} className="tool-line">
            <Icon size={15} strokeWidth={1.5} />
            <span>{name}</span>
            <Keys keys={keys} />
          </div>
        ))}
      </div>
    </>
  );
}
