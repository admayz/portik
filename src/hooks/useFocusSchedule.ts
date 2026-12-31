import { useEffect } from "react";
import { FOCUS_AUTO_KEY, focusOn, setFocus } from "../components/DockMore";
import { FOCUS_SCHEDULE_KEY, focusStep, focusWanted, parseFocusSchedule, scheduleUsed } from "../focusSchedule";
import { EMPTY, type CaldavState } from "./useCaldav";

/** Whether the schedule wanted focus mode at the last look; kept, so an end that passed while Portik was closed counts. */
const WAS_KEY = "portik-focus-wanted";

/** Runs in one window only (the notch). Looks at the clock every 15 seconds, and only while there is something to do. */
export function useFocusSchedule(main: boolean, caldav: CaldavState) {
  useEffect(() => {
    // Judged without the calendar, a running meeting would look over.
    if (!main || caldav === EMPTY) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const look = () => {
      const schedule = parseFocusSchedule(localStorage.getItem(FOCUS_SCHEDULE_KEY));
      const was = localStorage.getItem(WAS_KEY) === "1";
      const wanted = focusWanted(schedule, caldav.events, new Date());
      const on = focusOn();
      const next = focusStep(wanted, was, on, localStorage.getItem(FOCUS_AUTO_KEY) === "1");
      if (wanted !== was) localStorage.setItem(WAS_KEY, wanted ? "1" : "0");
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
