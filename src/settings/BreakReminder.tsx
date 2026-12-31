import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Coffee } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { Dropdown } from "./Dropdown";
import { useT } from "../i18n";

const KEY = "portik-break-reminder";
const MINUTES = ["20", "30", "45", "60", "90"];

/** After how long at the computer without a pause the break card comes. */
export function BreakReminder() {
  const t = useT();
  const [value, setValue] = useState(() => localStorage.getItem(KEY) ?? "off");

  const change = (next: string) => {
    setValue(next);
    localStorage.setItem(KEY, next);
    invoke("save_setting", { key: KEY, value: next }).catch(console.error);
  };

  return (
    <SettingRow icon={Coffee} label={t("notch.break")} desc={t("notch.break.desc")}>
      <Dropdown
        value={value}
        onChange={change}
        options={[
          { value: "off", label: t("notch.break.off") },
          ...MINUTES.map((m) => ({ value: m, label: t("notch.break.every", { n: m }) })),
        ]}
      />
    </SettingRow>
  );
}
