import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useT } from "../i18n";

export type AgentState = "working" | "tool" | "needs_input" | "done" | "error";

export interface AgentActivity {
  state: AgentState;
  name?: string;
  project?: string;
  window?: number;
  detail?: string;
  ask?: { id: number; tool?: string; detail?: string; questions?: { question: string; options: string[] }[] };
  cancelled?: number;
  /** When the current run started (ms); kept across tool and thinking steps, set by the notch. */
  since?: number;
}

export function useAgentLabel(activity: AgentActivity) {
  const t = useT();
  const { state, name, project } = activity;
  const status = t(`agent.${state}`);
  return `${name ?? t("agent.default")} · ${project ? `${status} · ${project}` : status}`;
}

export function AgentDot({ activity }: { activity: AgentActivity }) {
  return <span className={`agent-dot ${activity.state}`} title={useAgentLabel(activity)} />;
}

export function AgentLeft({ activity, dot }: { activity: AgentActivity; dot: boolean }) {
  return dot ? <AgentDot activity={activity} /> : null;
}

export function AgentPanel({ activity, picks, onPick, onOpen, onDismiss, onAnswer }: { activity: AgentActivity; picks: number[]; onPick: (choices: number[]) => void; onOpen: () => void; onDismiss: () => void; onAnswer: (allow: boolean, choices?: number[]) => void }) {
  const t = useT();
  const { ask } = activity;
  const questions = ask?.questions;
  const step = picks.length;
  const current = questions?.[step];
  const options = current?.options;
  const choose = (i: number) => {
    const next = [...picks, i];
    if (questions && next.length >= questions.length) onAnswer(true, next);
    else onPick(next);
  };
  return (
    <>
      <div className="agent-panel-head">
        <div className="agent-panel-text">
          <b>{activity.name ?? t("agent.default")}</b>
          <span>{activity.project ? `${t(`agent.${activity.state}`)} · ${activity.project}` : t(`agent.${activity.state}`)}</span>
        </div>
        <span className={`agent-dot ${activity.state}`} />
      </div>
      {ask && current && options && (
        <div className="agent-ask">
          <span className="agent-ask-text">
            {questions!.length > 1 && <em className="agent-step">{step + 1}/{questions!.length}</em>}
            {current.question}
          </span>
          <div className="agent-options">
            {options.map((label, i) => (
              <button key={i} className="agent-btn agent-option" onClick={() => choose(i)}>{label}</button>
            ))}
          </div>
        </div>
      )}
      {ask && !questions && (
        <div className="agent-ask">
          {ask.tool && <b>{ask.tool}</b>}
          {ask.detail && <code>{ask.detail}</code>}
        </div>
      )}
      {!ask && activity.detail && (
        <div className="agent-ask">
          <span className="agent-ask-text">{activity.detail}</span>
        </div>
      )}
      {!questions && <div className="agent-panel-actions">
        {ask ? (
          <>
            <button className="agent-btn primary" onClick={() => onAnswer(true)}>{t("agent.allow")}</button>
            <button className="agent-btn" onClick={() => onAnswer(false)}>{t("agent.deny")}</button>
          </>
        ) : null}
        <button className={`agent-btn${ask ? "" : " primary"}`} onClick={onOpen} disabled={!activity.window}>{t("agent.open")}</button>
        {!ask && <button className="agent-btn" onClick={onDismiss}>{t("agent.dismiss")}</button>}
      </div>}
    </>
  );
}

const VERB: Record<string, string> = {
  Bash: "agent.verb.bash", Edit: "agent.verb.edit", MultiEdit: "agent.verb.edit", NotebookEdit: "agent.verb.edit",
  Write: "agent.verb.write", Read: "agent.verb.read", Grep: "agent.verb.search", Glob: "agent.verb.search",
  WebSearch: "agent.verb.web", WebFetch: "agent.verb.fetch", Task: "agent.verb.task", Agent: "agent.verb.task", TodoWrite: "agent.verb.plan",
};

/** "Edit · App.tsx" from the hook becomes a verb plus its target; no detail means the agent is thinking. */
export function agentStep(activity: AgentActivity, t: (k: string) => string) {
  if (activity.state !== "tool" || !activity.detail) return { verb: t("agent.thinking"), target: "" };
  const [tool, ...rest] = activity.detail.split(" · ");
  return { verb: VERB[tool] ? t(VERB[tool]) : tool, target: rest.join(" · ") };
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Second line under the notch clock while an agent runs: what it is doing right now, and for how long. */
export function AgentLive({ activity }: { activity: AgentActivity }) {
  const t = useT();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const { verb, target } = agentStep(activity, t);
  return (
    <div className="agent-live">
      <span className={`agent-dot ${activity.state}`} />
      <motion.span key={verb + target} className="agent-live-text" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }}>
        <b>{verb}</b>
        {target && <span>{target}</span>}
      </motion.span>
      {activity.since && <span className="agent-live-time">{clock(now - activity.since)}</span>}
    </div>
  );
}
