import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import { CHANGELOG } from "../changelog";

const KEY = "portik-last-version";
/** Long enough for the startup animation and the dock to settle. */
const DELAY_MS = 6000;

/** The first start of a new version opens Settings on what changed. A first install shows nothing: there is no "before". */
export function useWhatsNew(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const newInstall = localStorage.getItem("portik-first-run") === null;
    const timer = setTimeout(async () => {
      try {
        const [version, settings] = await Promise.all([getVersion(), invoke<Record<string, unknown>>("load_settings")]);
        if (settings[KEY] === version) return;
        await invoke("save_setting", { key: KEY, value: version });
        if (newInstall || !CHANGELOG.some((entry) => entry.version === version)) return;
        localStorage.setItem("settings-goto", "whats-new");
        await invoke("open_settings_window");
        await emit("settings-navigate", "whats-new");
      } catch (e) {
        console.error("What's new:", e);
      }
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [active]);
}
