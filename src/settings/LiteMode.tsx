import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Feather } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { useT } from "../i18n";
import { useLite } from "../useLite";
import { LITE_CHOICES, LITE_KEY, LITE_OFF_KEY, parseLiteOff, type LiteChoice } from "../lite";

function save(key: string, value: string) {
  localStorage.setItem(key, value);
  invoke("save_setting", { key, value }).catch(console.error);
}

export function LiteMode() {
  const t = useT();
  const lite = useLite();
  // Redraws at once: waiting for the saved event, a quick second click would act on the old choices.
  const [, redraw] = useState(0);
  const change = (key: string, value: string) => {
    save(key, value);
    redraw((n) => n + 1);
  };
  const off = parseLiteOff(localStorage.getItem(LITE_OFF_KEY));
  const choose = (choice: LiteChoice) =>
    change(LITE_OFF_KEY, JSON.stringify(off.includes(choice) ? off.filter((c) => c !== choice) : [...off, choice]));

  return (
    <>
      <SettingRow icon={Feather} label={t("general.lite")} desc={t("general.lite.desc")}>
        <label className="toggle-switch">
          <input type="checkbox" checked={lite.on} onChange={() => change(LITE_KEY, String(!lite.on))} />
          <span className="slider"></span>
        </label>
      </SettingRow>
      {lite.on && (
        <div className="lite-choices">
          <span>{t("general.lite.also")}</span>
          {LITE_CHOICES.map((choice) => (
            <label key={choice}>
              <input type="checkbox" checked={off.includes(choice)} onChange={() => choose(choice)} />
              {t(`general.lite.${choice}`)}
            </label>
          ))}
        </div>
      )}
    </>
  );
}
