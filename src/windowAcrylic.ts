import { Effect, EffectState, type Window } from "@tauri-apps/api/window";
import { isLite } from "./lite";

/** The blur Windows draws behind an app window; Lite Mode goes without it. */
export function windowAcrylic(win: Pick<Window, "setEffects" | "clearEffects">) {
  return isLite() ? win.clearEffects() : win.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] });
}
