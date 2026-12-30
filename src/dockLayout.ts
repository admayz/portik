/** Which part of the dock sits where. Saved in `portik-dock-layout`; parts it doesn't name keep their usual place. */
export const DOCK_ZONES = ["left", "middle", "right"] as const;
export type DockZone = (typeof DOCK_ZONES)[number];

const DEFAULTS = {
  left: ["power", "weather", "desktops"],
  middle: ["start", "search", "calendar", "tray-icon", "taskview", "drives", "recycle", "apps", "folders"],
  right: ["tools", "tray", "status", "clock", "notifications"],
} as const;

export type DockPart = (typeof DEFAULTS)[DockZone][number];
/** `off` holds the parts taken out of the dock. */
export type DockLayout = Record<DockZone | "off", DockPart[]>;

export const defaultDockLayout = (): DockLayout => ({ left: [...DEFAULTS.left], middle: [...DEFAULTS.middle], right: [...DEFAULTS.right], off: [] });

export function parseDockLayout(raw: unknown): DockLayout {
  let saved: Partial<Record<keyof DockLayout, unknown>> | null = null;
  try {
    saved = JSON.parse(String(raw || "null"));
  } catch { /* the usual layout */ }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return defaultDockLayout();
  const known: readonly string[] = DOCK_ZONES.flatMap((zone) => DEFAULTS[zone]);
  const seen = new Set<unknown>();
  const take = (list: unknown, not?: DockPart) => (Array.isArray(list) ? list : []).filter((id): id is DockPart => id !== not && known.includes(id) && !seen.has(id) && !!seen.add(id));
  // A dock without its apps is no dock, so they can't be off.
  const layout: DockLayout = { left: take(saved.left), middle: take(saved.middle), right: take(saved.right), off: take(saved.off, "apps") };
  // A part the saved layout doesn't name (one added later) goes after the one it usually follows.
  for (const zone of DOCK_ZONES) {
    DEFAULTS[zone].forEach((id, i) => {
      if (seen.has(id)) return;
      const before = DEFAULTS[zone].slice(0, i).reverse().find((x) => (layout[zone] as string[]).includes(x));
      layout[zone].splice(before ? layout[zone].indexOf(before) + 1 : 0, 0, id);
    });
  }
  return layout;
}

export const isDefaultDockLayout = (layout: DockLayout) => JSON.stringify(layout) === JSON.stringify(defaultDockLayout());

export const zoneOf = (layout: DockLayout, id: DockPart) => DOCK_ZONES.find((zone) => layout[zone].includes(id));

/** Puts a part in a zone, before the part at `index` once it is out of its old place. */
export function placePart(layout: DockLayout, id: DockPart, to: keyof DockLayout, index = Infinity): DockLayout {
  const next = { left: [], middle: [], right: [], off: [] } as DockLayout;
  for (const key of Object.keys(next) as (keyof DockLayout)[]) next[key] = layout[key].filter((x) => x !== id);
  next[to].splice(Math.min(index, next[to].length), 0, id);
  return next;
}

/** Moves the app icons, with the buttons beside them, to the left end or back to the middle. */
export function moveApps(layout: DockLayout, to: "left" | "middle"): DockLayout {
  const from = zoneOf(layout, "apps")!;
  if (from === to) return layout;
  const icons = layout[from].filter((id) => (DEFAULTS.middle as readonly string[]).includes(id));
  const next: DockLayout = { ...layout, [from]: layout[from].filter((id) => !icons.includes(id)) };
  if (to === "left") {
    // The icons start at the edge, so what was there goes to the other end and nothing moves when an app opens.
    return { ...next, left: icons, right: [...next.left, ...next.right] };
  }
  const ends = next.right.filter((id) => (DEFAULTS.left as readonly string[]).includes(id));
  if (from === "left") return { ...next, left: [...next.left, ...ends], middle: [...next.middle, ...icons], right: next.right.filter((id) => !ends.includes(id)) };
  return { ...next, middle: [...next.middle, ...icons] };
}

/** auto: as wide as today. wide: to the sides, with a small gap. full: from edge to edge, flat on the screen's bottom. */
export const DOCK_WIDTHS = ["auto", "wide", "full"] as const;
export type DockWidth = (typeof DOCK_WIDTHS)[number];
export const parseDockWidth = (raw: unknown): DockWidth => DOCK_WIDTHS.find((w) => w === raw) ?? "auto";
