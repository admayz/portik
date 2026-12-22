import { invoke } from "@tauri-apps/api/core";

export function saveWinterSetting(key: "portik-theme-winter" | "portik-winter-snow", on: boolean) {
  localStorage.setItem(key, String(on));
  invoke("save_setting", { key, value: String(on) }).catch(() => { });
}
