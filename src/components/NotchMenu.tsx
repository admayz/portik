import { invoke } from "@tauri-apps/api/core";
import { CalendarDays, ChevronLeft, PanelTop, Power, RotateCw, Settings } from "lucide-react";
import { useT } from "../i18n";

const MODES = [["fixed", "common.fixed"], ["smart", "common.smart"], ["peek", "common.peek"]] as const;

/** What a right click on the notch opens. */
export function NotchMenu({ mode, onMode, onBack }: { mode: string; onMode: (mode: string) => void; onBack: () => void }) {
  const t = useT();
  const open = (command: string) => { void invoke(command); onBack(); };

  return (
    <div className="cv-root" onClick={(e) => e.stopPropagation()}>
      <div className="cv-header">
        <button className="cv-back" onClick={onBack} aria-label={t("common.back")}><ChevronLeft size={16} /></button>
        <span className="cv-title">Portik</span>
      </div>
      <div className="cv-list">
        <div className="cv-row" onClick={() => open("open_settings_window")}>
          <Settings size={13} className="cv-bt-icon" />
          <span className="cv-name">{t("dockmenu.openSettings")}</span>
        </div>
        <div className="cv-row" onClick={() => open("open_calendar_window")}>
          <CalendarDays size={13} className="cv-bt-icon" />
          <span className="cv-name">{t("dockmenu.openCalendar")}</span>
        </div>
        <div className="cv-row cv-mode-row">
          <PanelTop size={13} className="cv-bt-icon" />
          <span className="cv-name">{t("cc.layout.notch-mode")}</span>
          {MODES.map(([id, key]) => (
            <button key={id} className={`cv-chip${mode === id ? " on" : ""}`} aria-pressed={mode === id} onClick={() => onMode(id)}>{t(key)}</button>
          ))}
        </div>
        <div className="cv-row" onClick={() => void invoke("restart_portik")}>
          <RotateCw size={13} className="cv-bt-icon" />
          <span className="cv-name">{t("general.restart")}</span>
        </div>
        <div className="cv-row" onClick={() => void invoke("quit_portik")}>
          <Power size={13} className="cv-bt-icon" />
          <span className="cv-name">{t("general.quit")}</span>
        </div>
      </div>
    </div>
  );
}
