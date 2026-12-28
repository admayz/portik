import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Gamepad2, Gauge, type LucideIcon } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { useT } from "../i18n";

function Switch({ setting, name, icon }: { setting: string; name: string; icon: LucideIcon }) {
  const t = useT();
  const [on, setOn] = useState(() => localStorage.getItem(setting) === "true");

  const toggle = () => {
    const next = String(!on);
    setOn(!on);
    localStorage.setItem(setting, next);
    invoke("save_setting", { key: setting, value: next }).catch(() => { });
  };

  return (
    <SettingRow icon={icon} label={t(name)} desc={t(`${name}.desc`)}>
      <label className="toggle-switch">
        <input type="checkbox" checked={on} onChange={toggle} />
        <span className="slider"></span>
      </label>
    </SettingRow>
  );
}

export const GameMode = () => <Switch setting="portik-game-mode" name="general.gameMode" icon={Gamepad2} />;
export const GameBoost = () => <Switch setting="portik-game-boost" name="general.gameBoost" icon={Gauge} />;
