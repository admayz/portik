/** Which parts of localStorage move to another computer. The rest describes this one: its battery, caches, files on the shelf. */
const STAYS = /^portik-(has-battery$|first-run$|last-version$|app-version$|air-cache$|weather-cached-|weather-ip-location$|rates$|focus$|focus-auto$|focus-until$|tool$|assistant-tab$|disk-part$|shelf-items$|week-notice$|settings-section-|debug-)/;

export const carried = (key: string) => key.startsWith("portik-") && !STAYS.test(key);

type Keys = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function snapshot(store: Keys, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.filter(carried).map((key) => [key, store.getItem(key) ?? ""]));
}

/** Replaces what is carried with `next`, then with settings.json, which wins as it does everywhere else. */
export function replaceStore(store: Keys, keys: string[], next: Record<string, string>, settings: Record<string, unknown>) {
  keys.filter(carried).forEach((key) => store.removeItem(key));
  for (const [key, value] of [...Object.entries(next), ...Object.entries(settings)]) {
    if (!carried(key)) continue;
    if (value === null) store.removeItem(key);
    else store.setItem(key, typeof value === "object" ? JSON.stringify(value) : String(value));
  }
}
