/** Moving Portik to another computer with one file, and undoing it. The work is in transfer.rs; keys never reach this page. */
import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowRightLeft, FolderInput, KeyRound, Undo2 } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { replaceStore, snapshot } from "./transferStore";
import { uiLocale, useT } from "../i18n";

type Contents = {
  made: number; computer: string; apps: number; icons: number; widgets: number; calendar: number; snippets: number;
  ai: number; accounts: number; share: boolean; missing: string[]; moved: number;
};
type Pick = "closed" | "locked" | { ready: Contents };
type Panel = "save" | "password" | Contents | null;

const COUNTS = ["apps", "icons", "widgets", "calendar", "snippets", "ai", "accounts"] as const;
const ERRORS = ["password-short", "password-wrong", "damaged", "newer", "too-big", "backup", "half"];
const MIN_PASSWORD = 8;

export function Transfer() {
  const t = useT();
  const [panel, setPanel] = useState<Panel>(null);
  const [secrets, setSecrets] = useState(true);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [undoTime, setUndoTime] = useState<number | null>(null);
  const [sure, setSure] = useState(false);

  const readUndo = () => invoke<number | null>("transfer_undo_time").then(setUndoTime, () => {});
  useEffect(() => {
    readUndo();
    return () => { invoke("transfer_forget").catch(() => {}); };
  }, []);

  const show = (next: Panel) => {
    setPanel(next);
    setPassword("");
    setAgain("");
    setError("");
  };
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await work();
    } catch (e) {
      const code = ERRORS.find((c) => String(e).split(":")[0] === c);
      setError(code ? t(`transfer.error.${code}`) : t("transfer.error", { reason: String(e) }));
      readUndo();
    } finally {
      setBusy(false);
    }
  };

  const keys = () => Object.keys(localStorage);
  const restartWith = async (store: Record<string, string>) => {
    replaceStore(localStorage, keys(), store, await invoke<Record<string, unknown>>("load_settings"));
    // The browser engine writes localStorage a moment later.
    await new Promise((done) => setTimeout(done, 1000));
    await invoke("restart_portik");
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (await invoke<boolean>("transfer_save", { store: snapshot(localStorage, keys()), secrets, password })) {
        show(null);
        setSaved(true);
      }
    });
  };
  const pick = () => run(async () => {
    show(null);
    const file = await invoke<Pick>("transfer_pick");
    if (file !== "closed") show(file === "locked" ? "password" : file.ready);
  });
  const unlock = (e: FormEvent) => {
    e.preventDefault();
    run(async () => show(await invoke<Contents>("transfer_unlock", { password })));
  };
  const apply = () => run(async () => restartWith(await invoke("transfer_apply", { store: snapshot(localStorage, keys()) })));
  const cancel = () => {
    invoke("transfer_forget").catch(() => {});
    show(null);
  };
  const undo = () => {
    if (!sure) {
      setSure(true);
      setTimeout(() => setSure(false), 4000);
      return;
    }
    run(async () => restartWith(await invoke("transfer_undo")));
  };

  const when = (time: number) => new Date(time).toLocaleString(uiLocale(), { dateStyle: "long", timeStyle: "short" });
  const ready = panel !== null && typeof panel === "object" ? panel : null;
  // Counted in characters, as transfer_file.rs does.
  const short = [...password].length < MIN_PASSWORD;
  const needed = secrets || password !== "";
  const problem = password && short ? t("transfer.error.password-short") : again && again !== password ? t("transfer.password.differs") : "";
  const canSave = !busy && (!needed || (!short && password === again));

  return (
    <>
      <SettingRow
        icon={ArrowRightLeft}
        label={t("transfer.save")}
        desc={saved ? t("transfer.saved") : t("transfer.save.desc")}
        action
        divider={panel !== "save"}
        onClick={() => !busy && (panel === "save" ? show(null) : (cancel(), show("save"), setSaved(false)))}
      />
      {panel === "save" && (
        <>
          <SettingRow icon={KeyRound} label={t("transfer.secrets")} desc={t("transfer.secrets.desc")} divider={false}>
            <label className="toggle-switch">
              <input type="checkbox" checked={secrets} onChange={() => setSecrets((on) => !on)} aria-label={t("transfer.secrets")} />
              <span className="slider"></span>
            </label>
          </SettingRow>
          <form className="caldav-form" onSubmit={save}>
            <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password"
              placeholder={t(secrets ? "transfer.password" : "transfer.password.optional")} aria-label={t("transfer.password")} />
            {needed && (
              <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password"
                placeholder={t("transfer.password.again")} aria-label={t("transfer.password.again")} />
            )}
            {problem && <div className="caldav-detect bad">{problem}</div>}
            <div className="caldav-form-footer">
              <span className="caldav-hint">{t(needed ? "transfer.password.hint" : "transfer.password.none")}</span>
              <button type="submit" className="caldav-btn primary" disabled={!canSave}>{t(busy ? "transfer.saving" : "transfer.save.button")}</button>
            </div>
          </form>
          <div className="setting-divider" />
        </>
      )}

      <SettingRow icon={FolderInput} label={t("transfer.open")} desc={t("transfer.open.desc")} action divider={panel === null || panel === "save"} onClick={pick} />
      {panel === "password" && (
        <form className="caldav-form" onSubmit={unlock}>
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off"
            placeholder={t("transfer.password.file")} aria-label={t("transfer.password.file")} />
          <div className="caldav-form-footer">
            <span className="caldav-hint" />
            <span className="caldav-actions">
              <button type="button" className="caldav-btn" disabled={busy} onClick={cancel}>{t("transfer.cancel")}</button>
              <button type="submit" className="caldav-btn primary" disabled={busy || !password}>{t(busy ? "transfer.opening" : "transfer.unlock")}</button>
            </span>
          </div>
        </form>
      )}
      {ready && (
        <div className="caldav-form transfer-ready">
          {ready.made > 0 && <span className="caldav-hint">{t("transfer.from", { computer: ready.computer || "?", date: when(ready.made) })}</span>}
          <div className="caldav-account-calendars">
            <span>{t("transfer.count.settings")}</span>
            {COUNTS.filter((key) => ready[key] > 0).map((key) => <span key={key}>{t(`transfer.count.${key}`, { count: ready[key] })}</span>)}
            {ready.share && <span>{t("transfer.count.share")}</span>}
          </div>
          {ready.missing.length > 0 && <span className="caldav-hint">{t("transfer.missing", { names: ready.missing.join(", ") })}</span>}
          {ready.moved > 0 && <span className="caldav-hint">{t("transfer.moved", { count: ready.moved })}</span>}
          <div className="caldav-form-footer">
            <span className="caldav-hint">{t("transfer.apply.hint")}</span>
            <span className="caldav-actions">
              <button type="button" className="caldav-btn" disabled={busy} onClick={cancel}>{t("transfer.cancel")}</button>
              <button type="button" className="caldav-btn primary" disabled={busy} onClick={apply}>{t(busy ? "transfer.applying" : "transfer.apply")}</button>
            </span>
          </div>
        </div>
      )}
      {error && <div className="caldav-error" role="alert">{error}</div>}
      {(panel === "password" || ready) && <div className="setting-divider" />}

      {undoTime !== null && (
        <SettingRow icon={Undo2} label={sure ? t("about.confirmAgain") : t("transfer.undo")} desc={t("transfer.undo.desc", { date: when(undoTime) })} action danger={sure} onClick={undo} />
      )}
    </>
  );
}
