import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { ChevronLeft, ClipboardPaste, FolderOpen, Layers, MonitorSmartphone, Paperclip, Plus, X } from "lucide-react";
import { useT } from "../i18n";

interface Item { id: string; name: string; size: number; path: string | null }

interface Phone { name: string; code: string; allowed: boolean }

export interface PhoneState {
  /** Empty while the code is hidden. */
  qr: string;
  phone: Phone | null;
  /** The phone kept as the desk panel. */
  panel: Phone | null;
  sent: Item[];
  got: Item[];
}

const PAGE_TEXTS = ["compare", "over", "toPc", "pick", "sendText", "write", "fromPc", "nothing", "sent", "failed", "copy", "copied", "get",
  "files", "remote", "play", "previous", "next", "volume", "mute", "brightness", "silence", "slides", "slideBack", "slideNext", "slideEnd",
  "desk", "full", "away", "now", "today", "tomorrow"];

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

interface PinnedApp { name: string; path: string; args?: string | null }

const SKIES: [string, RegExp][] = [["storm", /Storm/], ["snow", /Snow/], ["rain", /Rain|Drizzle/], ["fog", /Fog/], ["sun", /Clear/]];

/** Tells the phone page its words, and a connected phone the weather, the next events and the pinned apps. */
export function usePhoneDesk(main: boolean, state: PhoneState | null, { hour12, weather, events }: {
  hour12: boolean;
  weather: { temp: string; condition: string; city: string } | null;
  events: { title: string; start: number; end: number; allDay: boolean }[];
}) {
  const t = useT();
  const active = main && !!(state?.panel || state?.phone?.allowed);
  const [apps, setApps] = useState<(PinnedApp & { icon: string | null })[]>([]);
  const [minute, setMinute] = useState(0);

  const words = JSON.stringify(Object.fromEntries(PAGE_TEXTS.map((k) => [k, t(`phone.page.${k}`)])));
  useEffect(() => {
    if (main) invoke("phone_words", { lang: document.documentElement.lang, texts: JSON.parse(words) }).catch(() => { });
  }, [main, words]);

  useEffect(() => {
    if (!active) return;
    let last = 0;
    const load = async () => {
      const mine = ++last;
      const pinned = (await invoke<PinnedApp[]>("load_pinned_apps").catch(() => [])).slice(0, 12);
      const icons = await Promise.all(pinned.map((a) => invoke<string | null>("get_app_icon", { path: a.path, name: a.name, hwnd: null }).catch(() => null)));
      if (mine === last) setApps(pinned.map((a, i) => ({ name: a.name, path: a.path, args: a.args ?? null, icon: icons[i] })));
    };
    void load();
    const un = listen("pinned-apps-changed", () => void load());
    const id = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => { last = -1; clearInterval(id); un.then((f) => f()); };
  }, [active]);

  const now = Date.now();
  const soon = events
    .filter((e) => e.end > now && e.start < now + 24 * 3600_000)
    .sort((a, b) => a.start - b.start)
    .slice(0, 5)
    .map(({ title, start, end, allDay }) => ({ title, start, end, allDay }));
  const show = JSON.stringify({
    hour12,
    weather: weather && { text: [weather.temp, weather.city].filter(Boolean).join(" "), sky: SKIES.find(([, is]) => is.test(weather.condition))?.[0] ?? "cloud" },
    events: soon,
  });
  useEffect(() => {
    if (active) invoke("phone_desk", { desk: { show: JSON.parse(show), apps } }).catch(() => { });
  }, [active, show, apps, minute]);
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
  const [adding, setAdding] = useState(false);
  const phone = state?.phone ?? null;
  const panel = state?.panel ?? null;
  const live = useRef({ open: false, allowed: false, code: false });

  const start = () => invoke("phone_start").then(() => setError(null)).catch((e) => setError(String(e)));
  useEffect(() => {
    // With a panel kept, the code only shows when another phone is to be added.
    invoke<PhoneState | null>("phone_state").then((s) => { if (!s?.panel) void start(); }).catch(() => void start());
    // Nobody is connected: a page left open would only be a door nobody watches.
    return () => { if (!live.current.allowed) invoke("phone_stop").catch(() => { }); };
  }, []);

  useEffect(() => {
    if (live.current.open && !state) onBack();
    // Connected, or the code went away because nobody scanned it.
    if (phone?.allowed || (live.current.code && !state?.qr && !phone)) setAdding(false);
    live.current = { open: !!state, allowed: !!phone?.allowed, code: !!state?.qr };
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
        <span className="cv-title">{phone?.allowed ? t("phone.connected", { name: phone.name || t("cc.layout.phone") }) : panel && !adding ? t("phone.panel", { name: panel.name || t("phone.panelName") }) : t("cc.phone")}</span>
        {phone?.allowed ? <button className="cv-link" onClick={() => void invoke("phone_stop")}>{t("connections.disconnect")}</button>
          : panel && !adding && <button className="cv-link" onClick={() => void invoke("phone_forget").catch(() => { })}>{t("phone.forget")}</button>}
      </div>

      {error ? (
        <div className="cv-hint">{t(error === "no-network" ? "phone.noNetwork" : "phone.noStart")}</div>
      ) : !state ? null : !phone && (!panel || adding) ? (
        <div className="ph-pair">
          {state.qr && <img src={state.qr} alt={t("phone.scan")} />}
          <div>
            <b>{t("phone.scan")}</b>
            <span>{t("phone.network")}</span>
            <span>{t("phone.warning")}</span>
            <span>{t("phone.firewall")}</span>
          </div>
        </div>
      ) : phone && !phone.allowed ? (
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
            {phone && !panel && <button className="ph-btn" {...tip(t("phone.keepHint"))} onClick={() => void invoke("phone_keep").catch(() => { })}><MonitorSmartphone size={12} />{t("phone.keep")}</button>}
            {!phone && <button className="ph-btn" onClick={() => { setAdding(true); void start(); }}><Plus size={12} />{t("phone.another")}</button>}
          </div>
          <div className="cv-list">
            {rows.length === 0 && <div className="cv-hint">{t(phone ? "phone.empty" : "phone.keepHint")}</div>}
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
