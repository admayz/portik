// bun scripts/focus-schedule.check.ts
import { DEFAULT_SCHEDULE, focusStep, focusWanted, parseFocusSchedule, type FocusSchedule } from "../src/focusSchedule";
const ok = (fine: unknown, what: string) => { if (!fine) throw new Error(what); };

ok(parseFocusSchedule(null).meetings === "off" && !parseFocusSchedule(null).hours, "off until asked for");
ok(parseFocusSchedule("broken").from === "09:00", "a broken value falls back");
ok(parseFocusSchedule('{"from":"25:00","days":[1,9,"2"]}').days.join() === "1", "bad values are dropped");

// 4 January 2027 is a Monday.
const at = (day: number, time: string) => new Date(`2027-01-0${day}T${time}:00`);
const hours: FocusSchedule = { ...DEFAULT_SCHEDULE, hours: true };
ok(focusWanted(hours, [], at(4, "09:00")), "starts on its minute");
ok(!focusWanted(hours, [], at(4, "12:00")), "ends on its minute");
ok(!focusWanted(hours, [], at(3, "10:00")), "not on a Sunday");
const night = { ...hours, from: "22:00", to: "02:00", days: [1] };
ok(focusWanted(night, [], at(4, "23:00")), "before midnight");
ok(focusWanted(night, [], at(5, "01:00")), "after midnight it is still Monday's");
ok(!focusWanted(night, [], at(4, "01:00")), "Sunday night was not chosen");

const now = at(4, "15:00");
const event = { start: now.getTime() - 60_000, end: now.getTime() + 60_000, allDay: false, link: null as string | null };
const online: FocusSchedule = { ...DEFAULT_SCHEDULE, meetings: "online" };
ok(!focusWanted(online, [event], now), "no link, no online meeting");
ok(focusWanted(online, [{ ...event, link: "https://meet.google.com/a" }], now), "an online meeting");
ok(focusWanted({ ...online, meetings: "all" }, [event], now), "every timed event");
ok(!focusWanted({ ...online, meetings: "all" }, [{ ...event, allDay: true }], now), "not all-day events");
ok(!focusWanted({ ...online, meetings: "all" }, [{ ...event, end: now.getTime() }], now), "over");

const step = (...a: [boolean, boolean, boolean, boolean]) => Object.values(focusStep(...a)).join();
ok(step(true, false, false, false) === "true,true", "turns on at the start");
ok(step(false, true, true, true) === "false,false", "and off at the end");
ok(step(true, true, false, false) === "false,false", "switched off by hand, it stays off");
ok(step(true, false, true, false) === "true,false", "one already on is not taken over");
ok(step(false, true, true, false) === "true,false", "one turned on by hand stays on");
ok(step(false, false, true, false) === "true,false", "nothing happens between");
console.log("focus schedule ok");
