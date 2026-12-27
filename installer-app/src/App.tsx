import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Minus, X, FolderOpen, Check } from "lucide-react";
import Scene from "./Scene";
import { type Key, describeError, t } from "./lib/i18n";
import {
  type InitialState,
  type ProgressPayload,
  getInitialState,
  pickInstallDir,
  needsElevation,
  relaunchElevated,
  startInstall,
  launchApp,
  startUninstall,
  openUrl,
  minimizeWindow,
  closeWindow,
  uiReady,
  onInstallProgress,
  onUninstallProgress,
} from "./lib/api";

type Screen =
  | "loading"
  | "welcome"
  | "options"
  | "installing"
  | "finish"
  | "uninstall-confirm"
  | "uninstalling"
  | "uninstall-done"
  | "error";

const MIN_FEEDBACK_CHARS = 10;

// The feedback arrives on GitHub in English whatever language it was chosen in.
const FEEDBACK_REASONS: { label: Key; reason: string }[] = [
  { label: "reasonBug", reason: "Found a bug" },
  { label: "reasonFeature", reason: "Missing a feature I need" },
  { label: "reasonSwitch", reason: "Switching to something else" },
  { label: "reasonOther", reason: "Other" },
];

const STAGES: Record<string, Key> = {
  closing: "preparing",
  extracting: "copying",
  shortcuts: "shortcuts",
  registry: "registering",
  done: "registering",
  removing: "removing",
};

const screenMotion = {
  className: "screen",
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.18 },
};

function Working({ title, progress }: { title: string; progress: ProgressPayload }) {
  const percent = Math.round(progress.percent * 100);
  return (
    <>
      <h1>{title}</h1>
      <p className="soft" role="status">{t(STAGES[progress.stage] ?? "preparing")}</p>
      <div className="track" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div style={{ width: `${percent}%` }} />
      </div>
    </>
  );
}

function buildFeedbackUrl(reason: string, comment: string, appVersion: string): string {
  const params = new URLSearchParams({
    template: "uninstall_feedback.yml",
    title: `Uninstall feedback: ${reason}`,
    reason,
    comment: comment.trim(),
    version: appVersion || "unknown",
  });
  return `https://github.com/admayz/portik/issues/new?${params.toString()}`;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [state, setState] = useState<InitialState | null>(null);
  const [installDir, setInstallDir] = useState("");
  const [allUsers, setAllUsers] = useState(false);
  const [desktopShortcut, setDesktopShortcut] = useState(true);
  const [dirTouched, setDirTouched] = useState(false);
  const [progress, setProgress] = useState<ProgressPayload>({ stage: "", percent: 0 });
  const [exePath, setExePath] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [uninstalling, setUninstalling] = useState(false);
  const [feedbackReason, setFeedbackReason] = useState<string | null>(null);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const autoStarted = useRef(false);

  useEffect(() => {
    getInitialState().then((s) => {
      setState(s);
      if (s.uninstallMode) {
        setUninstalling(true);
        if (s.autoUninstall) {
          handleConfirmUninstall();
        } else {
          setScreen("uninstall-confirm");
        }
        return;
      }
      const dir = s.prefillInstallDir ?? s.defaultInstallDirUser;
      setInstallDir(dir);
      setAllUsers(s.prefillAllUsers);
      setDesktopShortcut(s.prefillDesktopShortcut);
      if (s.autoInstall && !autoStarted.current) {
        autoStarted.current = true;
        setScreen("installing");
        runInstall(dir, s.prefillAllUsers, s.prefillDesktopShortcut);
      } else {
        setScreen("welcome");
      }
    }).catch((e) => {
      setErrorMsg(String(e));
      setScreen("error");
    });
  }, []);

  const handleToggleAllUsers = (next: boolean) => {
    setAllUsers(next);
    if (!dirTouched && state) {
      setInstallDir(next ? state.defaultInstallDirAllUsers : state.defaultInstallDirUser);
    }
  };

  const handleBrowse = async () => {
    const picked = await pickInstallDir(installDir).catch(() => null);
    if (picked) {
      setInstallDir(picked);
      setDirTouched(true);
    }
  };

  const runInstall = async (dir: string, forAllUsers: boolean, withDesktopShortcut: boolean) => {
    const unlisten = await onInstallProgress((p) => setProgress(p));
    try {
      const exe = await startInstall(dir, forAllUsers, withDesktopShortcut);
      setExePath(exe);
      setScreen("finish");
    } catch (err) {
      setErrorMsg(String(err));
      setScreen("error");
    } finally {
      unlisten();
    }
  };

  const handleInstallClick = async () => {
    if (allUsers) {
      const elevationNeeded = await needsElevation(true).catch(() => false);
      if (elevationNeeded) {
        try {
          await relaunchElevated(installDir, allUsers, desktopShortcut);
        } catch (err) {
          setErrorMsg("elevation_required");
          setScreen("error");
        }
        return;
      }
    }
    setScreen("installing");
    setProgress({ stage: "starting", percent: 0 });
    runInstall(installDir, allUsers, desktopShortcut);
  };

  const handleLaunch = async () => {
    await launchApp(exePath).catch(() => {});
    closeWindow();
  };

  const handleConfirmUninstall = async () => {
    setProgress({ stage: "", percent: 0 });
    setScreen("uninstalling");
    const unlisten = await onUninstallProgress((p) => setProgress(p));
    try {
      await startUninstall();
      setScreen("uninstall-done");
    } catch (err) {
      setErrorMsg(String(err));
      setScreen("error");
    } finally {
      unlisten();
    }
  };

  const handleRetry = () => {
    if (!state) window.location.reload();
    else if (uninstalling) handleConfirmUninstall();
    else handleInstallClick();
  };

  const handleSendFeedback = async () => {
    if (!feedbackReason) return;
    const url = buildFeedbackUrl(feedbackReason, feedbackComment, state?.appVersion ?? "");
    await openUrl(url).catch(() => {});
    setFeedbackSent(true);
  };

  const title = t(uninstalling ? "uninstallTitle" : "windowTitle");
  const version = state?.appVersion ? t("version", { version: state.appVersion }) : "";
  const error = describeError(errorMsg);

  // The window stays hidden until there is something to show
  const loaded = screen !== "loading";
  useEffect(() => {
    if (loaded) uiReady(title).catch(() => {});
  }, [loaded]);

  const busy = screen === "installing" || screen === "uninstalling";

  return (
    <MotionConfig reducedMotion="user">
      <div className="window">
        <Scene
          progress={screen === "finish" ? 1 : busy ? progress.percent : 0}
          installed={screen === "finish"}
        />
        <div className="drag" data-tauri-drag-region />
        <div className="chrome">
          <button onClick={() => minimizeWindow()} title={t("minimize")} aria-label={t("minimize")}>
            <Minus size={15} strokeWidth={1.75} />
          </button>
          <button className="close" onClick={() => closeWindow()} title={t("close")} aria-label={t("close")}>
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>
        <main aria-label={title}>
          <AnimatePresence mode="wait">
            {screen === "welcome" && (
              <motion.div key="welcome" {...screenMotion}>
                <img className="logo" src="/portik.svg" alt="" />
                <h1>{t("welcome")}</h1>
                <p className="soft">{t("welcomeText")}</p>
                <div className="actions">
                  <button className="main" onClick={handleInstallClick}>{t("install")}</button>
                  <button className="plain" onClick={() => setScreen("options")}>{t("options")}</button>
                  <span className="soft version">{version}</span>
                </div>
              </motion.div>
            )}

            {screen === "options" && (
              <motion.div key="options" {...screenMotion}>
                <h1 className="small">{t("optionsTitle")}</h1>

                <fieldset className="who">
                  <legend>{t("who")}</legend>
                  {[false, true].map((everyone) => (
                    <label key={String(everyone)}>
                      <input
                        type="radio"
                        name="who"
                        checked={allUsers === everyone}
                        // Setup restarted as administrator may run in another account, whose "just me" is someone else
                        disabled={!everyone && state?.autoInstall}
                        onChange={() => handleToggleAllUsers(everyone)}
                      />
                      <b>{t(everyone ? "everyone" : "justMe")}</b>
                      <span className="soft">{t(everyone ? "everyoneText" : "justMeText")}</span>
                    </label>
                  ))}
                </fieldset>

                <label className="label" htmlFor="folder">{t("folder")}</label>
                <div className="folder">
                  <input
                    id="folder"
                    dir="ltr"
                    spellCheck={false}
                    value={installDir}
                    onChange={(e) => { setInstallDir(e.target.value); setDirTouched(true); }}
                  />
                  <button onClick={handleBrowse} title={t("browse")} aria-label={t("browse")}>
                    <FolderOpen size={17} strokeWidth={1.75} />
                  </button>
                </div>

                <label className="switch">
                  {t("desktopShortcut")}
                  <input
                    type="checkbox"
                    role="switch"
                    checked={desktopShortcut}
                    onChange={(e) => setDesktopShortcut(e.target.checked)}
                  />
                </label>

                <div className="actions">
                  <button className="main" disabled={!installDir.trim()} onClick={handleInstallClick}>{t("install")}</button>
                  <button className="plain" onClick={() => setScreen("welcome")}>{t("back")}</button>
                </div>
              </motion.div>
            )}

            {screen === "installing" && (
              <motion.div key="installing" {...screenMotion}>
                <Working title={t("installing")} progress={progress} />
              </motion.div>
            )}

            {screen === "finish" && (
              <motion.div key="finish" {...screenMotion}>
                <span className="done"><Check size={26} strokeWidth={2.5} /></span>
                <h1>{t("finished")}</h1>
                <p className="soft">{t("finishedText")}</p>
                <div className="actions">
                  <button className="main" onClick={handleLaunch}>{t("launch")}</button>
                  <button className="plain" onClick={() => closeWindow()}>{t("close")}</button>
                </div>
              </motion.div>
            )}

            {screen === "uninstall-confirm" && (
              <motion.div key="uninstall-confirm" {...screenMotion}>
                <img className="logo" src="/portik.svg" alt="" />
                <h1>{t("uninstallTitle")}</h1>
                <p className="soft">{t("uninstallText")}</p>
                <div className="actions">
                  <button className="main" onClick={handleConfirmUninstall}>{t("uninstall")}</button>
                  <button className="plain" onClick={() => closeWindow()}>{t("cancel")}</button>
                </div>
              </motion.div>
            )}

            {screen === "uninstalling" && (
              <motion.div key="uninstalling" {...screenMotion}>
                <Working title={t("uninstalling")} progress={progress} />
              </motion.div>
            )}

            {screen === "uninstall-done" && (
              <motion.div key="uninstall-done" {...screenMotion}>
                <h1 className="small">{t("removed")}</h1>
                {feedbackSent ? (
                  <>
                    <p className="soft">{t("thanks")}</p>
                    <div className="actions">
                      <button className="main" onClick={() => closeWindow()}>{t("close")}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="soft">{t("why")}</p>
                    <div className="reasons">
                      {FEEDBACK_REASONS.map(({ label, reason }) => (
                        <button key={reason} aria-pressed={feedbackReason === reason} onClick={() => setFeedbackReason(reason)}>
                          {t(label)}
                        </button>
                      ))}
                    </div>
                    {feedbackReason && (
                      <>
                        <textarea
                          placeholder={t("comment")}
                          aria-label={t("comment")}
                          value={feedbackComment}
                          onChange={(e) => setFeedbackComment(e.target.value)}
                        />
                        <p className="soft note">{t("feedbackNote")}</p>
                      </>
                    )}
                    <div className="actions">
                      {feedbackReason && (
                        <button
                          className="main"
                          disabled={feedbackComment.trim().length < MIN_FEEDBACK_CHARS}
                          onClick={handleSendFeedback}
                        >
                          {t("continueFeedback")}
                        </button>
                      )}
                      <button className={feedbackReason ? "plain" : "main"} onClick={() => closeWindow()}>{t("close")}</button>
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {screen === "error" && (
              <motion.div key="error" {...screenMotion}>
                <h1>{t(uninstalling ? "uninstallError" : "error")}</h1>
                {error.text && <p className="soft">{error.text}</p>}
                {error.detail && <p className="soft detail" dir="ltr">{error.detail}</p>}
                <div className="actions">
                  <button className="main" onClick={handleRetry}>{t("retry")}</button>
                  {state && !uninstalling && (
                    <button className="plain" onClick={() => setScreen("options")}>{t("options")}</button>
                  )}
                  <button className="plain" onClick={() => closeWindow()}>{t("close")}</button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}
