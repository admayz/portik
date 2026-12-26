import { invoke } from "@tauri-apps/api/core";

let owner = 0;

/**
 * Gives this window the keyboard and returns how to let go of it. A page that fades out unmounts after the next one
 * is already open, so letting go does nothing once something else has taken the keyboard.
 */
export function takeKeyboard(onTaken?: () => void): () => void {
  const mine = ++owner;
  invoke("set_window_keyboard_focus", { enabled: true }).catch(() => {}).finally(onTaken);
  return () => {
    if (owner !== mine) return;
    owner++;
    invoke("set_window_keyboard_focus", { enabled: false }).catch(() => {});
  };
}
