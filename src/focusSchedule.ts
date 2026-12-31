/** Focus mode that turns on by itself: during calendar meetings and at chosen hours. */
export const FOCUS_SCHEDULE_KEY = "portik-focus-schedule";

export interface FocusSchedule {
  /** Which timed calendar events count: none, those with an online meeting link, or every one. */
  meetings: "off" | "online" | "all";
  hours: boolean;
  from: string;
  to: string;
  /** Days the hours start on, 0 is Sunday. */
  days: number[];
}

export const DEFAULT_SCHEDULE: FocusSchedule = { meetings: "off", hours: false, from: "09:00", to: "12:00", days: [1, 2, 3, 4, 5] };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseFocusSchedule(raw: string | null): FocusSchedule {
  let v: Partial<FocusSchedule> = {};
  try { v = JSON.parse(raw ?? "{}") ?? {}; } catch { /* a broken value is the default */ }
  const time = (x: unknown, fallback: string) => (typeof x === "string" && TIME.test(x) ? x : fallback);
  return {
    meetings: v.meetings === "online" || v.meetings === "all" ? v.meetings : "off",
    hours: v.hours === true,
    from: time(v.from, DEFAULT_SCHEDULE.from),
    to: time(v.to, DEFAULT_SCHEDULE.to),
    days: Array.isArray(v.days) ? v.days.filter((d) => Number.isInteger(d) && d >= 0 && d < 7) : DEFAULT_SCHEDULE.days,
  };
}

export const scheduleUsed = (s: FocusSchedule) => s.meetings !== "off" || s.hours;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Hours that end before they start run over midnight and belong to the day they started on. */
function inHours(s: FocusSchedule, now: Date): boolean {
  if (!s.hours) return false;
  const from = minutes(s.from), to = minutes(s.to), at = now.getHours() * 60 + now.getMinutes();
  const today = s.days.includes(now.getDay());
  if (from <= to) return today && at >= from && at < to;
  return (today && at >= from) || (s.days.includes((now.getDay() + 6) % 7) && at < to);
}

type Meeting = { start: number; end: number; allDay: boolean; link?: string | null };

const counts = (s: FocusSchedule, e: Meeting, ms: number) =>
  s.meetings !== "off" && !e.allDay && e.start <= ms && ms < e.end && (s.meetings === "all" || !!e.link);

/** When the schedule stops wanting focus mode, counting what follows on without a gap. 0 if it does not want it now. */
export function focusUntil(s: FocusSchedule, events: Meeting[], now: Date): number {
  let at = now.getTime();
  // Hours on every day round the clock would never end; a week ahead is as good.
  for (let i = 0; i < 100; i++) {
    const t = new Date(at);
    let end = Math.max(at, ...events.filter((e) => counts(s, e, at)).map((e) => e.end));
    if (inHours(s, t)) {
      const stop = new Date(t);
      stop.setHours(0, minutes(s.to), 0, 0);
      if (stop.getTime() <= at) stop.setDate(stop.getDate() + 1);
      end = Math.max(end, stop.getTime());
    }
    if (end === at) break;
    at = end;
  }
  return at > now.getTime() ? at : 0;
}

/**
 * Acts only where the schedule starts or stops wanting focus mode, so what is switched by hand in between stays.
 * `auto` marks a focus mode the schedule turned on: only that one is turned off again.
 */
export function focusStep(wanted: boolean, was: boolean, on: boolean, auto: boolean): { on: boolean; auto: boolean } {
  if (wanted && !was && !on) return { on: true, auto: true };
  if (!wanted && was && auto) return { on: false, auto: false };
  return { on, auto };
}

/** One look at the clock. `until` is what the last look returned: kept, so an end that passed while Portik was closed counts. */
export function focusLook(s: FocusSchedule, events: Meeting[], now: Date, last: { until: number; on: boolean; auto: boolean }) {
  const was = last.until > now.getTime();
  // That stretch is over, even if another one has begun since.
  const base = last.until && !was ? focusStep(false, true, last.on, last.auto) : last;
  const until = focusUntil(s, events, now);
  return { until, ...focusStep(until > 0, was, base.on, base.auto) };
}
