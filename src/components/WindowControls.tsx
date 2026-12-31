import { useEffect, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Minus, X } from "lucide-react";
import { useT } from "../i18n";
import "./WindowControls.css";

/** `close`: for a window that has more to put away than itself. */
export function WindowControls({ close }: { close?: () => void }) {
  const t = useT();
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    const unlisten = getCurrentWebviewWindow().onFocusChanged(({ payload }) => setFocused(payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const win = getCurrentWebviewWindow();

  return (
    <div className={`wc${focused ? "" : " blurred"}`}>
      <button className="wc-btn minimize" aria-label={t("window.minimize")} onClick={() => win.minimize().catch(() => {})}>
        <Minus size={15} strokeWidth={1.75} />
      </button>
      <button className="wc-btn close" aria-label={t("window.close")} onClick={close ?? (() => win.hide().catch(() => {}))}>
        <X size={15} strokeWidth={1.75} />
      </button>
    </div>
  );
}
