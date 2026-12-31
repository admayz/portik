import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useT } from "./i18n";
import type { CalEvent, CaldavState } from "./hooks/useCaldav";

export interface EventDraft {
  /** A Portik event's id. */
  id?: string;
  /** The event on a calendar server that is being changed. */
  synced?: CalEvent;
  title: string;
  location: string;
  allDay: boolean;
  date: string;
  /** The last day, that day included. */
  endDate: string;
  startTime: string;
  endTime: string;
}

const DAY = 86_400_000;
/** The days synced calendars are read for (LOOKBACK_DAYS and LOOKAHEAD_DAYS in calendar_sync.rs). */
const SHOWN_BACK = 35;
const SHOWN_AHEAD = 95;
const CALENDAR_KEY = "portik-event-calendar";
/** Answers of the server side that have words of their own in events.error. */
const ERRORS = ["series", "changed", "zone", "unreadable", "readonly"];

const pad = (n: number) => String(n).padStart(2, "0");
const dateValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeValue = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function newDraft(day: Date): EventDraft {
  const now = new Date();
  const hour = day.toDateString() === now.toDateString() ? Math.min(now.getHours() + 1, 22) : 9;
  return { title: "", location: "", allDay: false, date: dateValue(day), endDate: dateValue(day), startTime: `${pad(hour)}:00`, endTime: `${pad(hour + 1)}:00` };
}

export function draftFromEvent(e: CalEvent): EventDraft {
  const start = new Date(e.start);
  // An all-day event ends at the next midnight. Half a day back, because a clock change can move that by an hour.
  const end = new Date(e.allDay ? Math.max(e.start, e.end - DAY / 2) : e.end);
  return {
    ...(e.href ? { synced: e } : { id: e.uid.replace(/^local:/, "") }),
    title: e.title,
    location: e.location ?? "",
    allDay: e.allDay,
    date: dateValue(start),
    endDate: dateValue(end),
    startTime: e.allDay ? "09:00" : timeValue(start),
    endTime: e.allDay ? "10:00" : timeValue(end),
  };
}

function toMs(date: string, time: string, days = 0): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d + days, h, min).getTime();
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const plusDays = (date: string, days: number) => dateValue(new Date(toMs(date, "12:00", days)));

/** Start and end of what the form says, with `date` in place of its first day. */
function timesOf(form: EventDraft, date = form.date) {
  const length = daysBetween(form.date, form.endDate);
  const dayStart = toMs(date, "00:00");
  if (form.allDay) return { allDay: true, start: dayStart, end: toMs(date, "00:00", length + 1) };
  const start = toMs(date, form.startTime || "00:00");
  // Midnight as the end is the next day's; a day itself is not always 24 hours long.
  const nextDay = length === 0 && form.endTime === "00:00" && start > dayStart;
  return { allDay: false, start, end: toMs(date, form.endTime || form.startTime || "00:00", length + (nextDay ? 1 : 0)) };
}

export function EventEditor({ draft, state, onClose }: { draft: EventDraft; state: CaldavState; onClose: (note?: string | null) => void }) {
  const t = useT();
  const [form, setForm] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [all, setAll] = useState(false);
  const [uid] = useState(() => crypto.randomUUID());
  const { synced } = draft;
  // The server can know that an event repeats when its one day shown here doesn't tell.
  const [day, setDay] = useState(synced?.repeats);
  const isNew = !draft.id && !synced;

  const targets = state.calendars.filter((c) => c.url && c.account);
  const keyOf = (c: { account?: string; url?: string }) => `${c.account} ${c.url}`;
  const [target, setTarget] = useState(() => localStorage.getItem(CALENDAR_KEY) ?? "");
  const chosen = isNew ? targets.find((c) => keyOf(c) === target) : undefined;
  const nameOf = (c: (typeof targets)[number]) =>
    targets.filter((o) => o.name === c.name).length > 1 ? `${c.name} (${state.accounts.find((a) => a.id === c.account)?.host ?? ""})` : c.name;

  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setDate = (date: string) => setForm((f) => ({ ...f, date, endDate: date && f.date && f.endDate ? plusDays(date, daysBetween(f.date, f.endDate)) : date }));

  const run = async (work: () => Promise<string | null | undefined>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onClose(await work());
    } catch (e) {
      const said = String(e);
      if (said === "repeats" && synced) setDay(synced.start);
      setError(said === "repeats" ? t("events.repeats") : ERRORS.includes(said) ? t(`events.error.${said}`) : said);
      setSure(false);
      setBusy(false);
    }
  };

  const save = () => {
    if (!form.date || !form.endDate) return setError(t("events.needDate"));
    if (!form.title.trim()) return setError(t("events.needTitle"));
    const times = timesOf(form);
    if (times.allDay ? times.end <= times.start : times.end < times.start) return setError(t("events.endFirst"));
    const moved = (["allDay", "date", "endDate", "startTime", "endTime"] as const).some((k) => form[k] !== draft[k]);
    // A day that was moved by hand says nothing about when the series is. Its title and place can still go to all of them.
    if (synced && all && moved && day !== undefined && day !== synced.start) return setError(t("events.error.series"));
    // Synced calendars are only read around today, so an event far away is saved without showing up.
    const far = times.start > Date.now() + SHOWN_AHEAD * DAY || times.end < Date.now() - SHOWN_BACK * DAY;
    const note = (read: boolean) => (!read ? t("events.savedUnread") : far ? t("events.savedFar") : null);
    void run(async () => {
      if (synced) {
        const change = {
          title: form.title !== draft.title ? form.title : undefined,
          location: form.location !== draft.location ? form.location : undefined,
          times: moved ? (all && day !== undefined ? timesOf(form, dateValue(new Date(day))) : times) : undefined,
        };
        if (Object.values(change).every((v) => v === undefined)) return undefined;
        return note(await invoke<boolean>("caldav_event_edit", { href: synced.href, occurrence: day ?? null, all, change }));
      }
      if (isNew) localStorage.setItem(CALENDAR_KEY, chosen ? target : "");
      if (chosen) {
        return note(await invoke<boolean>("caldav_event_create", { account: chosen.account, calendar: chosen.url, uid, title: form.title, location: form.location, times }));
      }
      await invoke("local_event_save", { event: { id: form.id ?? "", title: form.title, location: form.location, ...times } });
      return null;
    });
  };

  const remove = () => {
    // Gone from the server means gone from the phone and everywhere else, so this one asks.
    if (synced && !sure) return setSure(true);
    void run(async () => {
      if (!synced) {
        await invoke("local_event_delete", { id: form.id });
        return null;
      }
      return (await invoke<boolean>("caldav_event_delete", { href: synced.href, occurrence: day ?? null, all })) ? null : t("events.savedUnread");
    });
  };

  const close = () => !busy && onClose();
  const heading = t(isNew ? "events.new" : "events.edit");

  return (
    <div className="cw-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="cw-modal" role="dialog" aria-label={heading}>
        <div className="cw-modal-title">{heading}</div>
        <input autoFocus value={form.title} placeholder={t("events.titlePlaceholder")} onChange={(e) => set("title", e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        <input value={form.location} placeholder={t("events.location")} onChange={(e) => set("location", e.target.value)} />
        {isNew && targets.length > 0 && (
          <select value={chosen ? target : ""} aria-label={t("events.calendar")} onChange={(e) => setTarget(e.target.value)}>
            <option value="">{t("events.thisComputer")}</option>
            {targets.map((c) => <option key={keyOf(c)} value={keyOf(c)}>{nameOf(c)}</option>)}
          </select>
        )}
        {synced && <div className="cw-note">{t("events.calendar")}: {synced.calendar}</div>}
        {day !== undefined && (
          <div className="cw-modal-field">
            {t("events.repeats")}
            <div className="cw-segment" role="radiogroup" aria-label={t("events.repeats")}>
              {[false, true].map((v) => (
                <button key={String(v)} role="radio" aria-checked={all === v} className={all === v ? "active" : ""} onClick={() => { setAll(v); setSure(false); }}>
                  {t(v ? "events.scope.all" : "events.scope.one")}
                </button>
              ))}
            </div>
          </div>
        )}
        {!all && (
          <>
            <div className="cw-modal-row">
              <input type="date" value={form.date} aria-label={t("events.start")} onChange={(e) => setDate(e.target.value)} />
              <span>–</span>
              <input type="date" value={form.endDate} min={form.date} aria-label={t("events.end")} onChange={(e) => set("endDate", e.target.value)} />
            </div>
            <label className="cw-modal-check">
              <input type="checkbox" checked={form.allDay} onChange={(e) => set("allDay", e.target.checked)} />
              {t("calendar.allDay")}
            </label>
          </>
        )}
        {!form.allDay && (
          <div className="cw-modal-row">
            <input type="time" value={form.startTime} aria-label={t("events.start")} onChange={(e) => set("startTime", e.target.value)} />
            <span>–</span>
            <input type="time" value={form.endTime} aria-label={t("events.end")} onChange={(e) => set("endTime", e.target.value)} />
          </div>
        )}
        {synced?.guests && <div className="cw-note">{t("events.guests")}</div>}
        {error && <div className="cw-error" role="alert">{error}</div>}
        <div className="cw-modal-actions">
          {!isNew && (
            <button className="cw-danger" disabled={busy} onClick={remove}>
              {t(sure ? "events.deleteSure" : "events.delete")}
            </button>
          )}
          <span />
          <button disabled={busy} onClick={close}>{t("events.cancel")}</button>
          <button className="cw-primary" disabled={busy} onClick={save}>
            {t(busy ? "events.saving" : "events.save")}
          </button>
        </div>
      </div>
    </div>
  );
}
