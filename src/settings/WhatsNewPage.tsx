import { ChevronLeft } from "lucide-react";
import { dateLocale, useT } from "../i18n";
import { CHANGELOG, notesOf } from "../changelog";

export function WhatsNewPage({ appVersion, onBack }: { appVersion: string; onBack: () => void }) {
  const t = useT();
  return (
    <>
      <div className="caldav-page-header">
        <button className="caldav-back" onClick={onBack}>
          <ChevronLeft size={14} /> {t("tabs.about")}
        </button>
      </div>
      {CHANGELOG.map((entry) => {
        const notes = notesOf(entry);
        return (
          <section key={entry.version} className="whats-new">
            <h2>
              {t("about.version", { version: entry.version })}
              {entry.version === appVersion && <span className="whats-new-current">{t("whatsNew.current")}</span>}
              <time>{new Date(`${entry.date}T12:00:00`).toLocaleDateString(dateLocale(), { dateStyle: "long" })}</time>
            </h2>
            {(["added", "fixed"] as const).map((kind) => notes[kind].length > 0 && (
              <div key={kind}>
                <div className="setting-group-label">{t(`whatsNew.${kind}`)}</div>
                <ul className={`setting-group whats-new-${kind}`}>
                  {notes[kind].map((line) => <li key={line}>{line}</li>)}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}
