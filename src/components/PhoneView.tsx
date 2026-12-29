import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { ChevronLeft, ClipboardPaste, FolderOpen, Layers, Paperclip, X } from "lucide-react";
import { useT } from "../i18n";

interface Item { id: string; name: string; size: number; path: string | null }

export interface PhoneState {
  qr: string;
  phone: { name: string; code: string; allowed: boolean } | null;
  sent: Item[];
  got: Item[];
}

const PAGE_TEXTS = ["compare", "over", "toPc", "pick", "sendText", "write", "fromPc", "nothing", "sent", "failed", "copy", "copied", "get",
  "files", "remote", "play", "previous", "next", "volume", "mute", "brightness", "silence", "slides", "slideBack", "slideNext", "slideEnd"];

/** The open phone page, or null. */
export function usePhone(enabled: boolean): PhoneState | null {
  const [state, setState] = useState<PhoneState | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    const load = () => {
      const mine = ++last;
      invoke<PhoneState | null>("phone_state").then((s) => { if (mine === last) setState(s ?? null); }).catch(() => { });
    };
    load();
    const un = listen("phone-changed", load);
    return () => { last = -1; un.then((f) => f()); };
  }, [enabled]);
  return state;
}

type Props = {
  state: PhoneState | null;
  shelf: { path?: string; text?: string }[];
  onBack: () => void;
  tip: (text: string | undefined) => Record<string, unknown>;
};

export function PhoneView({ state, shelf, onBack, tip }: Props) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const phone = state?.phone ?? null;
  const live = useRef({ open: false, allowed: false });

  useEffect(() => {
    let alive = true;
    const texts = Object.fromEntries(PAGE_TEXTS.map((k) => [k, t(`phone.page.${k}`)]));
    invoke("phone_start", { lang: document.documentElement.lang, texts }).catch((e) => { if (alive) setError(String(e)); });
    return () => {
      alive = false;
      // Nobody is connected: a page left open would only be a door nobody watches.
      if (!live.current.allowed) invoke("phone_stop").catch(() => { });
    };
  }, []);

  useEffect(() => {
    if (live.current.open && !state) onBack();
    live.current = { open: !!state, allowed: !!phone?.allowed };
  }, [state]);

  const sendClipboard = async () => {
    const [text] = await invoke<string[]>("get_clipboard_history").catch(() => [] as string[]);
    if (text) await invoke("phone_send_text", { text });
  };
  const chooseFiles = async () => {
    const paths = await pick({ multiple: true }).catch(() => null);
    if (paths?.length) await invoke("phone_send_files", { paths });
  };

  const sendShelf = async () => {
    const paths = shelf.flatMap((i) => i.path ?? []);
    if (paths.length) await invoke("phone_send_files", { paths });
    for (const { text } of shelf) if (text) await invoke("phone_send_text", { text });
  };

  const rows = [...(state?.sent ?? []).map((i) => ({ ...i, mine: true })), ...(state?.got ?? []).map((i) => ({ ...i, mine: false }))];

  return (
    <div className="cv-root ph-root">
      <div className="cv-header">
        <button className="cv-back" aria-label={t("common.back")} onClick={onBack}><ChevronLeft size={14} /></button>
        <span className="cv-title">{phone?.allowed ? t("phone.connected", { name: phone.name || t("cc.layout.phone") }) : t("cc.phone")}</span>
        {phone?.allowed && <button className="cv-link" onClick={() => void invoke("phone_stop")}>{t("connections.disconnect")}</button>}
      </div>

      {error ? (
        <div className="cv-hint">{t(error === "no-network" ? "phone.noNetwork" : "phone.noStart")}</div>
      ) : !state ? null : !phone ? (
        <div className="ph-pair">
          <img src={state.qr} alt={t("phone.scan")} />
          <div>
            <b>{t("phone.scan")}</b>
            <span>{t("phone.network")}</span>
            <span>{t("phone.firewall")}</span>
          </div>
        </div>
      ) : !phone.allowed ? (
        <div className="ph-ask">
          <span>{t("phone.asks", { name: phone.name || t("cc.layout.phone") })}</span>
          <b>{phone.code}</b>
          <div>
            <button className="ph-btn" onClick={() => void invoke("phone_answer", { allow: false })}>{t("phone.deny")}</button>
            <button className="ph-btn go" onClick={() => void invoke("phone_answer", { allow: true })}>{t("phone.allow")}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="ph-send">
            <button className="ph-btn" onClick={() => void chooseFiles()}><Paperclip size={12} />{t("phone.files")}</button>
            <button className="ph-btn" onClick={() => void sendClipboard()}><ClipboardPaste size={12} />{t("phone.clipboard")}</button>
            {shelf.length > 0 && <button className="ph-btn" onClick={() => void sendShelf()}><Layers size={12} />{t("phone.shelf")}</button>}
          </div>
          <div className="cv-list">
            {rows.length === 0 && <div className="cv-hint">{t("phone.empty")}</div>}
            {rows.map((i) => (
              <div key={i.id} className="cv-row ph-row">
                <span className="cv-name" data-user-text>{i.name}</span>
                <span className="cv-status">{t(i.mine ? "phone.sent" : i.path ? "phone.got" : "phone.gotText")}</span>
                {i.mine ? (
                  <button className="cv-icon-btn" aria-label={t("phone.takeBack")} {...tip(t("phone.takeBack"))} onClick={() => void invoke("phone_take_back", { id: i.id })}><X size={12} /></button>
                ) : i.path ? (
                  <button className="cv-icon-btn" aria-label={t("phone.show")} {...tip(t("phone.show"))} onClick={() => void invoke("open_download", { path: i.path, reveal: true })}><FolderOpen size={12} /></button>
                ) : null}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
