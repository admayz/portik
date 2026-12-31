import { useEffect } from "react";
import { FOCUS_AUTO_KEY, focusOn, setFocus } from "../components/DockMore";
import { FOCUS_SCHEDULE_KEY, focusLook, parseFocusSchedule, scheduleUsed } from "../focusSchedule";
import { EMPTY, type CaldavState } from "./useCaldav";

/** Until when the schedule wanted focus mode at the last look, 0 if it did not. */
const UNTIL_KEY = "portik-focus-until";

/** Runs in one window only (the notch). Looks at the clock every 15 seconds, and only while there is something to do. */
export function useFocusSchedule(main: boolean, caldav: CaldavState) {
  useEffect(() => {
    // Judged without the calendar, a running meeting would look over.
    if (!main || caldav === EMPTY) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const look = () => {
      const schedule = parseFocusSchedule(localStorage.getItem(FOCUS_SCHEDULE_KEY));
      const on = focusOn();
      const last = { until: Number(localStorage.getItem(UNTIL_KEY)) || 0, on, auto: localStorage.getItem(FOCUS_AUTO_KEY) === "1" };
      const next = focusLook(schedule, caldav.events, new Date(), last);
      if (next.until !== last.until) localStorage.setItem(UNTIL_KEY, String(next.until));
      if (next.on !== on) setFocus(next.on, next.auto);
      if (!scheduleUsed(schedule)) { clearInterval(timer); timer = undefined; }
      else timer ??= setInterval(look, 15_000);
    };
    const changed = (e: StorageEvent) => { if (e.key === FOCUS_SCHEDULE_KEY) look(); };
    window.addEventListener("storage", changed);
    look();
    return () => { window.removeEventListener("storage", changed); clearInterval(timer); };
  }, [main, caldav]);
}
