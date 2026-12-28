/**
 * Portik's own look: the wide floating bar and the graphite Material theme. Filled in for whatever the user has not
 * chosen, so a fresh install, a reset and an import without these settings all start from it. Every window runs this
 * before it draws (platform.ts), and every place that reads a setting falls back to localStorage.
 */
const DOCK: Record<string, string> = {
  "portik-dock-float-gap": "16",
  "portik-dock-icons-bare": "true",
  "portik-dock-taskview-enabled": "true",
  // The wide bar has its own tray and clock at the right end.
  "portik-dock-tray-enabled": "false",
  "portik-dock-calendar-enabled": "false",
  "portik-start-icon": "windows",
};

/** The dock always floats. "0" was the removed choice that joined it to the screen edge. */
export function dockGap(value: unknown): number {
  const gap = Number(value);
  return gap > 0 ? gap : Number(DOCK["portik-dock-float-gap"]);
}

/** One theme, so it is all or nothing: someone who picked a light mode must not get half of this one. */
const THEME: Record<string, string> = {
  "portik-theme-style": "material",
  "portik-theme-mode": "custom",
  "portik-theme-color": "#8e8e93",
  "portik-theme-brightness": "0.09",
  "portik-theme-saturation": "0.04",
  "portik-theme-opacity": "0.9",
  "portik-theme-accent": "custom",
  "portik-theme-accent-color": "#0a84ff",
};

export function fillDefaultLook(store: Pick<Storage, "getItem" | "setItem">) {
  // Until 1.0.3 the wide bar drew the tiles behind the icons only in the frosted and liquid styles, whatever the old
  // setting said, and never in Legacy Mode or the winter theme. An update must not change the look, so only those who
  // saw the tiles keep them.
  if (store.getItem("portik-dock-icons-bare") === null && store.getItem("portik-dock-icon-only") === "false"
    && ["frosted", "liquid"].includes(store.getItem("portik-theme-style") ?? "")
    && store.getItem("portik-legacy-mode") !== "true" && store.getItem("portik-theme-winter") !== "true") {
    store.setItem("portik-dock-icons-bare", "false");
  }
  for (const [key, value] of Object.entries(DOCK)) {
    if (store.getItem(key) === null) store.setItem(key, value);
  }
  if (Object.keys(THEME).every((key) => store.getItem(key) === null)) {
    for (const [key, value] of Object.entries(THEME)) store.setItem(key, value);
  }
}
