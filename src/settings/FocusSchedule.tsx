import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CalendarClock, Users } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { Dropdown } from "./Dropdown";
import { uiLocale, useT } from "../i18n";
import { useWeekStart } from "../weekStart";
import { FOCUS_SCHEDULE_KEY, parseFocusSchedule, type FocusSchedule as Schedule } from "../focusSchedule";

/** When focus mode turns on by itself. */
export function FocusSchedule() {
  const t = useT();
  const [schedule, setSchedule] = useState(() => parseFocusSchedule(localStorage.getItem(FOCUS_SCHEDULE_KEY)));

  const change = (part: Partial<Schedule>) => {
    const next = { ...schedule, ...part };
    setSchedule(next);
    const value = JSON.stringify(next);
    localStorage.setItem(FOCUS_SCHEDULE_KEY, value);
    invoke("save_setting", { key: FOCUS_SCHEDULE_KEY, value }).catch(console.error);
  };
  const flip = (day: number) => change({ days: schedule.days.includes(day) ? schedule.days.filter((d) => d !== day) : [...schedule.days, day] });
  const first = useWeekStart();
  // 3 January 2027 is a Sunday.
  const dayName = (day: number) => new Date(2027, 0, 3 + day).toLocaleDateString(uiLocale(), { weekday: "short" });

  return (
    <>
      <SettingRow icon={Users} label={t("notch.focusMeetings")} desc={t("notch.focusMeetings.desc")}>
        <Dropdown
          value={schedule.meetings}
          onChange={(meetings) => change({ meetings: meetings as Schedule["meetings"] })}
          options={(["off", "online", "all"] as const).map((value) => ({ value, label: t(`notch.focusMeetings.${value}`) }))}
        />
      </SettingRow>
      <SettingRow icon={CalendarClock} label={t("notch.focusHours")} desc={t("notch.focusHours.desc")}>
        <label className="toggle-switch">
          <input type="checkbox" checked={schedule.hours} onChange={() => change({ hours: !schedule.hours })} />
          <span className="slider"></span>
        </label>
      </SettingRow>
      {schedule.hours && (
        <div className="lite-choices focus-hours">
          <div>
            <input type="time" aria-label={t("notch.focusHours.from")} value={schedule.from} onChange={(e) => e.target.value && change({ from: e.target.value })} />
            –
            <input type="time" aria-label={t("notch.focusHours.to")} value={schedule.to} onChange={(e) => e.target.value && change({ to: e.target.value })} />
          </div>
          {Array.from({ length: 7 }, (_, i) => (first + i) % 7).map((day) => (
            <label key={day}>
              <input type="checkbox" checked={schedule.days.includes(day)} onChange={() => flip(day)} />
              {dayName(day)}
            </label>
          ))}
        </div>
      )}
    </>
  );
}
