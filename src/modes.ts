/** Work modes: programs, window layout, sound and focus set by one press. Applied in src-tauri/src/modes.rs. */
import { invoke } from "@tauri-apps/api/core";

export const MODES_KEY = "portik-modes";
// The same limits as in modes/plan.rs.
export const MODES_MAX = 12, APPS_MAX = 20;
export const MODE_ICONS = ["work", "game", "study", "film", "meeting", "home"] as const;

export type ModeIconName = typeof MODE_ICONS[number];
export type ModeApp = { name: string; path: string; args: string | null; exe: string | null };
/** `null` (and "" for the shortcut) means: leave as it is. */
export type Mode = {
  id: string; name: string; icon: ModeIconName; apps: ModeApp[]; layout: string | null;
  volume: number | null; output: { id: string; name: string } | null; focus: boolean | null; shortcut: string;
};

type Raw = Record<string, unknown>;
const object = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" && v ? v : null);

function parseApp(v: unknown): ModeApp[] {
  if (!object(v)) return [];
  const path = text(v.path)?.trim();
  if (!path) return [];
  return [{ name: text(v.name) ?? path.split(/[\\/]/).pop()!, path, args: text(v.args), exe: text(v.exe) }];
}

/** A broken value is an empty list; a broken mode or program is left out. */
export function parseModes(raw: string | null): Mode[] {
  let list: unknown;
  try { list = JSON.parse(raw ?? "[]"); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.filter((m): m is Raw => object(m) && !!text(m.id)).slice(0, MODES_MAX).map((m) => ({
    id: m.id as string,
    name: (text(m.name)?.trim() || "Mod").slice(0, 40),
    icon: MODE_ICONS.find((i) => i === m.icon) ?? "work",
    apps: (Array.isArray(m.apps) ? m.apps : []).flatMap(parseApp).slice(0, APPS_MAX),
    layout: text(m.layout),
    volume: typeof m.volume === "number" && Number.isFinite(m.volume) ? Math.min(100, Math.max(0, Math.round(m.volume))) : null,
    output: object(m.output) && text(m.output.id) ? { id: m.output.id as string, name: text(m.output.name) ?? "" } : null,
    focus: typeof m.focus === "boolean" ? m.focus : null,
    shortcut: text(m.shortcut) ?? "",
  }));
}

export const readModes = () => parseModes(localStorage.getItem(MODES_KEY));

export function saveModes(modes: Mode[]) {
  const value = JSON.stringify(parseModes(JSON.stringify(modes)));
  localStorage.setItem(MODES_KEY, value);
  return invoke("save_setting", { key: MODES_KEY, value }); // so Rust has them, and a settings backup
}

/** A browser store that lost them gets them back from the settings file. */
export async function restoreModes() {
  if (localStorage.getItem(MODES_KEY) !== null) return;
  const saved = (await invoke<Record<string, unknown>>("load_settings"))[MODES_KEY];
  if (typeof saved === "string" && localStorage.getItem(MODES_KEY) === null) localStorage.setItem(MODES_KEY, saved);
}

/** What a mode does, part by part: each part is its own text on screen, so it can be shown in English. */
export function summaryParts(mode: Mode): string[] {
  const parts = [
    mode.apps.length ? `${mode.apps.length} program açar` : "",
    mode.layout ? `düzen: ${mode.layout}` : "",
    mode.volume === null ? "" : `ses %${mode.volume}`,
    mode.output ? `çıkış: ${mode.output.name}` : "",
    mode.focus === null ? "" : mode.focus ? "odak açık" : "odak kapalı",
  ].filter(Boolean);
  return parts.length ? parts : ["Henüz bir şey seçilmedi"];
}

export const summary = (mode: Mode) => summaryParts(mode).join(" · ");
