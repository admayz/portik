import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useT } from "../i18n";
import { DockPop } from "./DockStatus";

// reachable: false for an icon Portik only knows from Windows' notes; a click on it needs Windows' own list.
type TrayItem = { reachable: boolean; id: number; name: string; icon: string | null };

// What the panel showed last, so it opens full; the fresh list follows within a moment.
let last: TrayItem[] = [];
const load = () => invoke<TrayItem[] | null>("tray_list").catch(() => null);

export const trayReady = async () => {
  const items = await load();
  if (items?.length) last = items;
  return !!items?.length;
};

/** Windows' own list, above the button. */
export const openWindowsTray = (button: DOMRect, pointer: { x: number; y: number }) =>
  invoke("open_tray_from_button", {
    dx: (button.left + button.width / 2 - pointer.x) * window.devicePixelRatio,
    dy: (button.top - pointer.y) * window.devicePixelRatio,
  }).catch((err) => console.error("Failed to open tray:", err));

/** Small icons are drawn for their size: they stay sharp as long as they aren't enlarged. */
const fitIcon = (img: HTMLImageElement) => {
  const size = Math.min(20, Math.max(16, img.naturalWidth / window.devicePixelRatio));
  img.style.width = img.style.height = `${size}px`;
};

/** The hidden tray icons, in Portik's look. A click reaches the program as it would on the taskbar. */
export function TrayPopover({ anchor, containerRef, onClose, side }: {
  anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void; side: "center" | "right";
}) {
  const t = useT();
  const [items, setItems] = useState(last);
  const [over, setOver] = useState<number | null>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    let gone = false;
    // Programs change their icons while the panel is open (unread counts, progress).
    const refresh = () => load().then((l) => { if (l && !gone) { last = l; setItems(l); } });
    const timer = setInterval(refresh, 1000);
    return () => { gone = true; clearInterval(timer); clearTimeout(closing.current); };
  }, []);

  const windowsList = (e: { clientX: number; clientY: number }) => {
    openWindowsTray(anchor, { x: e.clientX, y: e.clientY });
    onClose();
  };
  const press = (item: TrayItem, button: "left" | "double" | "right" | "middle", e: { clientX: number; clientY: number }) => {
    if (!item.reachable) return windowsList(e);
    invoke("tray_click", { id: item.id, button }).catch((err) => console.error("Tray click failed:", err));
    clearTimeout(closing.current);
    // Some programs open on a double click, so the panel waits for a second one. The menu of a right click needs the panel's place.
    if (button === "left") closing.current = setTimeout(onClose, 450);
    if (button === "double") onClose();
  };
  const name = items.find((i) => i.id === over)?.name.split(/\s*[\r\n]+\s*/).filter(Boolean).join(" · ");

  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-traypop" side={side} sticky>
      <div className="ds-head">{t("dockmenu.hiddenIcons")}</div>
      <div className="tr-grid" onMouseLeave={() => setOver(null)}>
        {items.map((item) => (
          <button
            key={item.id} className="tr-item" aria-label={item.name}
            onMouseEnter={() => setOver(item.id)} onFocus={() => setOver(item.id)}
            onClick={(e) => press(item, e.detail === 2 ? "double" : "left", e)}
            onAuxClick={(e) => { if (e.button === 1) press(item, "middle", e); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); press(item, "right", e); }}
          >
            {item.icon ? <img src={item.icon} alt="" draggable={false} onLoad={(e) => fitIcon(e.currentTarget)} /> : <b>{item.name.slice(0, 1)}</b>}
          </button>
        ))}
      </div>
      <div className="tr-foot">
        <span>{name ?? `${items.length} simge`}</span>
        <button className="ds-link" onClick={windowsList}>Windows listesi</button>
      </div>
    </DockPop>
  );
}
