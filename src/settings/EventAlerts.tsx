import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlarmClock } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { Dropdown } from "./Dropdown";
import { useT } from "../i18n";

const KEY = "portik-event-alerts";
const MINUTES = ["0", "5", "10", "15", "30", "60"];

/** How long before an event its card comes. Tasks ring at their own time unless this is off. */
export function EventAlerts() {
  const t = useT();
  const [value, setValue] = useState(() => localStorage.getItem(KEY) ?? "10");

  const change = (next: string) => {
    setValue(next);
    localStorage.setItem(KEY, next);
    invoke("save_setting", { key: KEY, value: next }).then(() => invoke("reminders_changed")).catch(() => { });
  };

  return (
    <SettingRow icon={AlarmClock} label={t("notch.eventAlerts")} desc={t("notch.eventAlerts.desc")}>
      <Dropdown
        value={value}
        onChange={change}
        options={[
          { value: "off", label: t("notch.eventAlerts.off") },
          ...MINUTES.map((m) => ({ value: m, label: m === "0" ? t("notch.eventAlerts.atStart") : t("notch.eventAlerts.before", { n: m }) })),
        ]}
      />
    </SettingRow>
  );
}
