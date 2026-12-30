/* Lite Mode (Hafif mod), for weak computers. It overrides what is shown and never writes over the user's own settings,
   so turning it off brings every earlier choice back by itself. The Rust side reads the same two keys (lite.rs). */

export const LITE_KEY = "portik-lite";
export const LITE_OFF_KEY = "portik-lite-off";

// What the user can leave on or off; glass, blur, animations and glows always go.
export const LITE_CHOICES = ["bars", "meters", "previews", "widgets"] as const;
export type LiteChoice = (typeof LITE_CHOICES)[number];

// Desktop widgets are things the user put there, so hiding them is for the user to ask.
const DEFAULT_OFF: LiteChoice[] = ["bars", "meters", "previews"];

export const METER_WIDGETS = ["cpu", "ram", "disk", "net", "ping"];

export function parseLiteOff(value: unknown): LiteChoice[] {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? LITE_CHOICES.filter((c) => parsed.includes(c)) : DEFAULT_OFF;
  } catch {
    return DEFAULT_OFF;
  }
}

type Store = Pick<Storage, "getItem">;

export const isLite = (store: Store = localStorage) => store.getItem(LITE_KEY) === "true";

export const liteHides = (choice: LiteChoice, store: Store = localStorage) =>
  isLite(store) && parseLiteOff(store.getItem(LITE_OFF_KEY)).includes(choice);
