import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { ChevronLeft, ClipboardPaste, FolderOpen, Layers, MonitorSmartphone, MousePointer2, Paperclip, Plus, X } from "lucide-react";
import { useForecast } from "../hooks/useForecast";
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
  /** Whether the panel may move the pointer and type. */
  input: boolean;
}

const PAGE_TEXTS = ["compare", "over", "toPc", "pick", "sendText", "write", "fromPc", "nothing", "sent", "failed", "copy", "copied", "get",
  "files", "remote", "play", "previous", "next", "volume", "mute", "brightness", "silence", "slides", "slideBack", "slideNext", "slideEnd",
  "desk", "full", "away", "now", "today", "tomorrow",
  "computer", "top", "drives", "free", "down", "up", "ping", "battery", "charging", "sound", "apps", "noSound", "micOn", "micOff",
  "controls", "night", "focus", "awake", "showDesktop", "windows", "desktops", "newDesktop", "power", "lock", "sleep", "restart", "shutdown", "holdIt",
  "day", "agenda", "noEvents", "allDay", "todos", "newTodo", "add", "remove", "timer", "minutes", "break", "work", "stopwatch", "start", "pause", "reset", "weather", "rain",
  "ai", "noAgents", "asks", "allow", "deny", "limits", "noLimits", "hours5", "days7", "resets",
  "alerts", "noAlerts", "clear", "pad", "padHint", "padOff", "typeHere", "paste", "undo", "options", "pages", "nightClock", "nightAuto",
  "position", "deck", "move", "rooms", "noVoice", "call", "hearOn", "hearOff", "leave", "noUnread", "connecting", "discordOff", "offline", "chatLogin"];
const AGENT_TEXTS = ["working", "tool", "needs_input", "done", "error"];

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
/** The same skies from Open-Meteo's weather codes. */
const skyOf = (code: number) => code < 2 ? "sun" : code < 45 ? "cloud" : code < 51 ? "fog" : code < 71 || (code > 79 && code < 85) ? "rain" : code < 95 ? "snow" : "storm";

/** Tells the phone page its words, and a connected phone the weather, the next events and the pinned apps. */
export function usePhoneDesk(main: boolean, state: PhoneState | null, { hour12, weather, events, focus }: {
  hour12: boolean;
  weather: { temp: string; condition: string; city: string } | null;
  events: { title: string; start: number; end: number; allDay: boolean }[];
  focus: { on: boolean; toggle: () => void };
}) {
  const t = useT();
  const active = main && !!(state?.panel || state?.phone?.allowed);
  const [apps, setApps] = useState<(PinnedApp & { icon: string | null })[]>([]);
  const [minute, setMinute] = useState(0);
  const forecast = useForecast(active);

  const words = JSON.stringify(Object.fromEntries(PAGE_TEXTS.map((k) => [k, t(`phone.page.${k}`)]).concat(AGENT_TEXTS.map((k) => [`agent_${k}`, t(`agent.${k}`)]))));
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
  const day = JSON.stringify({
    events: events
      .filter((e) => e.end > now && e.start < now + 7 * 24 * 3600_000)
      .sort((a, b) => a.start - b.start)
      .slice(0, 30)
      .map(({ title, start, end, allDay }) => ({ title, start, end, allDay })),
    forecast: forecast && {
      hours: forecast.hours.map(({ t, temp, code, rain }) => ({ t, temp, rain, sky: skyOf(code) })),
      days: forecast.days.map(({ d, max, min, code, rain }) => ({ d, max, min, rain, sky: skyOf(code) })),
    },
  });
  const show = JSON.stringify({
    hour12,
    weather: weather && { text: [weather.temp, weather.city].filter(Boolean).join(" "), sky: SKIES.find(([, is]) => is.test(weather.condition))?.[0] ?? "cloud" },
    events: soon,
    focus: focus.on,
  });
  useEffect(() => {
    if (active) invoke("phone_desk", { desk: { show: JSON.parse(show), day: JSON.parse(day), apps } }).catch(() => { });
  }, [active, show, day, apps, minute]);

  // The panel's own switch for it: the notch and the dock keep this one.
  const flip = useRef(focus.toggle);
  flip.current = focus.toggle;
  useEffect(() => {
    if (!active) return;
    const un = listen("phone-focus", () => flip.current());
    return () => { un.then((f) => f()); };
  }, [active]);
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
    // The network is back: the page opened without this view's help.
    if (state) setError(null);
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
            {!phone && panel && <button className={`ph-btn${state.input ? " go" : ""}`} aria-pressed={state.input} {...tip(t("phone.inputHint"))} onClick={() => void invoke("phone_input", { on: !state.input }).catch(() => { })}><MousePointer2 size={12} />{t("phone.input")}</button>}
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
