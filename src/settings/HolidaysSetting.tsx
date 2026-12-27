import { invoke } from "@tauri-apps/api/core";
import { PartyPopper } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { dateLocale, useT } from "../i18n";
import { HOLIDAYS_KEY, holidaysOn, useHolidaysChoice } from "../holidays";

export function HolidaysSetting() {
  const t = useT();
  const [raw, setRaw] = useHolidaysChoice();
  const on = holidaysOn(raw, dateLocale());

  const toggle = () => {
    const next = String(!on);
    setRaw(next);
    localStorage.setItem(HOLIDAYS_KEY, next);
    invoke("save_setting", { key: HOLIDAYS_KEY, value: next }).catch(() => { });
  };

  return (
    <SettingRow icon={PartyPopper} label={t("notch.holidays")} desc={t("notch.holidays.desc")}>
      <label className="toggle-switch">
        <input type="checkbox" checked={on} onChange={toggle} />
        <span className="slider"></span>
      </label>
    </SettingRow>
  );
}
