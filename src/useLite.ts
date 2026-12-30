import { useState } from "react";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { LITE_KEY, LITE_OFF_KEY, isLite, liteHides, type LiteChoice } from "./lite";

/** `lite.on`, `lite.hides("bars")`; follows the switch while the window is open. */
export function useLite() {
  const read = () => `${localStorage.getItem(LITE_KEY)}|${localStorage.getItem(LITE_OFF_KEY)}`;
  const [, setSeen] = useState(read);
  // The settings window saves to localStorage, which every window shares, before the event arrives.
  const refresh = () => setSeen(read());
  useSettingsSync({ [LITE_KEY]: refresh, [LITE_OFF_KEY]: refresh });
  return { on: isLite(), hides: (choice: LiteChoice) => liteHides(choice) };
}
