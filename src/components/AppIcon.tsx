import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

const cache = new Map<string, Promise<string | null>>();

/** Icon of an exe, fetched once per path. */
const load = (path: string) => {
  if (!cache.has(path)) cache.set(path, invoke<string | null>("get_app_icon", { path, name: null, hwnd: null }).catch(() => null));
  return cache.get(path)!;
};

export function AppIcon({ path, name, size = 20 }: { path?: string | null; name: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (path) load(path).then((s) => live && setSrc(s));
    return () => { live = false; };
  }, [path]);
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.28), flex: "none" as const };
  return src
    ? <img src={src} alt="" draggable={false} style={{ ...box, objectFit: "contain" }} />
    : <span style={{ ...box, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.12)", fontSize: size * 0.5, fontWeight: 700 }}>{name.charAt(0).toUpperCase()}</span>;
}

/** Icon tile for a notification. Same size and shape everywhere: the app's own icon, Portik's logo for cards Portik makes
 *  itself (screenshots, alerts, webhooks), or the app's first letter when Windows gave no icon. */
export function ToastIcon({ icon, app, aumid, size = 32 }: { icon?: string | null; app: string; aumid?: string; size?: number }) {
  const tile = {
    width: size, height: size, flex: "none" as const, borderRadius: Math.round(size * 0.26), overflow: "hidden",
    display: "grid", placeItems: "center", background: "rgba(255,255,255,0.12)",
  };
  const own = !icon && !aumid;
  if (icon || own) {
    return (
      <span style={tile}>
        <img src={icon ?? "/nectar.png"} alt="" draggable={false} style={{ width: Math.round(size * 0.76), height: Math.round(size * 0.76), objectFit: "contain" }} />
      </span>
    );
  }
  return <span style={{ ...tile, color: "#fff", fontWeight: 700, fontSize: size * 0.44 }}>{app.charAt(0).toUpperCase()}</span>;
}
