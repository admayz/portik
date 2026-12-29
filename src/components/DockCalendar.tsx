import { invoke } from "@tauri-apps/api/core";
import { useMemo, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useCaldav, type CalEvent } from "../hooks/useCaldav";
import { useHolidays } from "../holidays";
import { withHolidays } from "../holidayDates";
import { daysSinceWeekStart, useWeekStart } from "../weekStart";
import { dateLocale, weekdayNames } from "../i18n";
import { DockPop } from "./DockStatus";

type View = "day" | "week" | "month" | "agenda";
const VIEWS: { id: View; label: string }[] = [{ id: "day", label: "Gün" }, { id: "week", label: "Hafta" }, { id: "month", label: "Ay" }, { id: "agenda", label: "Ajanda" }];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Events touching `day`, all-day first. */
export function eventsOn(events: CalEvent[], day: Date): CalEvent[] {
  const from = day.getTime();
  const to = addDays(day, 1).getTime();
  return events.filter((e) => e.start < to && e.end > from).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
}

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit", hour12: false });

function EventRow({ e }: { e: CalEvent }) {
  return (
    <div className="dc-ev">
      <i style={{ background: e.color ?? "var(--portik-accent, #0a84ff)" }} />
      <span>{e.title}</span>
      <em>{e.allDay ? "Tüm gün" : hhmm(e.start)}</em>
    </div>
  );
}

/** Compact Portik calendar for the dock: Day, Week, Month and Agenda over the same CalDAV events as the big window. */
export function CalendarPopover({ anchor, containerRef, onClose }: { anchor: DOMRect; containerRef: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const weekStart = useWeekStart();
  const { events: own } = useCaldav();
  const holidays = useHolidays();
  const events = useMemo(() => withHolidays(own, holidays), [own, holidays]);
  const today = startOfDay(new Date());
  const [view, setView] = useState<View>("month");
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [sel, setSel] = useState(today);
  const names = weekdayNames("narrow", weekStart);

  const cells = useMemo(() => {
    const lead = daysSinceWeekStart(month, weekStart);
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))] as (Date | null)[];
  }, [month, weekStart]);

  const step = (d: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + d, 1));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(addDays(sel, -daysSinceWeekStart(sel, weekStart)), i));
  const soon = addDays(today, 60).getTime();
  const upcoming = withHolidays(own, holidays.filter((h) => h.start < soon)).filter((e) => e.end > today.getTime()).sort((a, b) => a.start - b.start).slice(0, 8);
  const selLabel = sel.toLocaleDateString(dateLocale(), { day: "numeric", month: "short", weekday: "short" });
  const selEvents = eventsOn(events, sel);

  return (
    <DockPop anchor={anchor} containerRef={containerRef} onClose={onClose} className="ds-calpop">
      <div className="dc-top">
        <b>{month.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })}</b>
        <span>
          <button onClick={() => invoke("open_calendar_window").catch(() => { }).then(onClose)} aria-label="Tam takvimi aç" title="Tam takvimi aç"><ExternalLink size={14} /></button>
          <button onClick={() => step(-1)} aria-label="Önceki ay"><ChevronLeft size={15} /></button>
          <button onClick={() => step(1)} aria-label="Sonraki ay"><ChevronRight size={15} /></button>
        </span>
      </div>
      <div className="dc-tabs">
        {VIEWS.map((v) => <button key={v.id} className={v.id === view ? "on" : ""} onClick={() => setView(v.id)}>{v.label}</button>)}
      </div>

      {view === "month" && (
        <div className="dc-grid">
          {names.map((n, i) => <span key={i} className="dc-dow">{n}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={i} />;
            const evs = eventsOn(events, d);
            return (
              <button key={i} className={`dc-day${sameDay(d, today) ? " today" : ""}${sameDay(d, sel) ? " sel" : ""}`} onClick={() => setSel(d)}>
                {d.getDate()}
                {evs.length > 0 && <i style={{ background: evs[0].color ?? "var(--portik-accent, #0a84ff)" }} />}
              </button>
            );
          })}
        </div>
      )}

      {view === "week" && (
        <div className="dc-week">
          {weekDays.map((d) => {
            const evs = eventsOn(events, d);
            return (
              <div key={d.getTime()} className={`dc-wrow${sameDay(d, today) ? " today" : ""}`} onClick={() => setSel(d)}>
                <b>{d.toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric" })}</b>
                <div>{evs.length ? evs.map((e) => <EventRow key={e.uid + e.start} e={e} />) : <span className="dc-none">—</span>}</div>
              </div>
            );
          })}
        </div>
      )}

      {view === "agenda" && (
        <div className="dc-list">
          {upcoming.length === 0 && <div className="ds-empty">Yaklaşan etkinlik yok</div>}
          {upcoming.map((e) => (
            <div key={e.uid + e.start} className="dc-agenda">
              <b>{new Date(e.start).toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })}</b>
              <EventRow e={e} />
            </div>
          ))}
        </div>
      )}

      {(view === "month" || view === "day") && (
        <div className="dc-sel">
          <span className="dc-chip">{selLabel} <ChevronRight size={12} /></span>
          <div className="dc-list">
            {selEvents.length === 0 ? <span className="dc-none">Etkinlik yok</span> : selEvents.map((e) => <EventRow key={e.uid + e.start} e={e} />)}
          </div>
          {view === "day" && (
            <div className="dc-daynav">
              <button onClick={() => setSel(addDays(sel, -1))}><ChevronLeft size={14} /></button>
              <button onClick={() => setSel(today)}>Bugün</button>
              <button onClick={() => setSel(addDays(sel, 1))}><ChevronRight size={14} /></button>
            </div>
          )}
        </div>
      )}
    </DockPop>
  );
}
