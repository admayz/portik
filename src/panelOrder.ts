export const DEFAULT_PANEL_ORDER = ["command-center", "status", "system", "music", "calendar", "shelf", "notifications", "apps", "clipboard", "ask", "translate"] as const;

export type PanelId = (typeof DEFAULT_PANEL_ORDER)[number];

export function parsePanelOrder(raw: string | null | undefined): PanelId[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const known = parsed.filter((id): id is PanelId => (DEFAULT_PANEL_ORDER as readonly string[]).includes(id));
    const unique = Array.from(new Set(known));
    return [...unique, ...DEFAULT_PANEL_ORDER.filter((id) => !unique.includes(id))];
  } catch {
    return null;
  }
}

/** Pages without a switch of their own (`portik-panel-…-enabled`) that the user took out of the notch. */
export function parseHiddenPanels(raw: unknown): PanelId[] {
  try {
    const parsed = JSON.parse(String(raw || "[]"));
    return Array.isArray(parsed) ? DEFAULT_PANEL_ORDER.filter((id) => parsed.includes(id)) : [];
  } catch {
    return [];
  }
}

export const CC_TILES = ["network", "bluetooth", "audio", "dock-mode", "notch-mode"] as const;
export const CC_BUTTONS = ["dnd", "night-light", "battery-saver", "phone", "tray", "notifications", "settings", "restart"] as const;
export const CC_SLIDERS = ["brightness", "volume"] as const;

export type CcKind = "tiles" | "buttons" | "sliders";
export type CcLayout = Partial<Record<CcKind, string[]>>;

/** Shown until the user arranges them; the dock and notch modes wait in the settings. */
export const CC_DEFAULTS: Record<CcKind, readonly string[]> = {
  tiles: ["network", "bluetooth", "audio"],
  buttons: CC_BUTTONS,
  sliders: CC_SLIDERS,
};

function valid(saved: unknown, defaults: readonly string[]): string[] | undefined {
  if (!Array.isArray(saved)) return undefined;
  return Array.from(new Set(saved.filter((id): id is string => defaults.includes(id as string))));
}

export function parseCcLayout(raw: string | null | undefined): CcLayout {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return {
      tiles: valid(parsed?.tiles, CC_TILES),
      buttons: valid(parsed?.buttons, CC_BUTTONS),
      sliders: valid(parsed?.sliders, CC_SLIDERS),
    };
  } catch {
    return {};
  }
}

export function resolveCcLayout(layout: CcLayout): Record<CcKind, string[]> {
  return {
    tiles: layout.tiles ?? [...CC_DEFAULTS.tiles],
    buttons: layout.buttons ?? [...CC_BUTTONS],
    sliders: layout.sliders ?? [...CC_SLIDERS],
  };
}
