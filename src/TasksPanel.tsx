import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Repeat, X } from "lucide-react";
import { useTodos, type Todo } from "./hooks/useTodos";
import { dateLocale, useT } from "./i18n";

const dayStart = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

function dueMs(value: string): number | null {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

const REPEATS = ["daily", "weekdays", "weekly", "monthly", "yearly"] as const;
const clock = (minutes: number) => new Date(2000, 0, 1, 0, minutes).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" });

export function TasksPanel() {
  const t = useT();
  const todos = useTodos();
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [time, setTime] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const today = dayStart(Date.now());

  const run = (command: string, args: Record<string, unknown>) =>
    invoke(command, args).catch((e) => setError(String(e)));

  const add = async () => {
    if (!text.trim()) return;
    setError(null);
    try {
      const [h, m] = time.split(":").map(Number);
      await invoke("todo_add", { text, due: dueMs(due), time: time ? h * 60 + m : null, repeat: repeat || null });
      setText("");
      setDue("");
      setTime("");
      setRepeat("");
    } catch (e) {
      setError(String(e));
    }
  };

  const open = todos.filter((x) => !x.done).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || a.createdAt - b.createdAt);
  const done = todos.filter((x) => x.done);
  const row = (todo: Todo) => {
    const overdue = !todo.done && todo.due !== null && todo.due < today;
    return (
      <li key={todo.id} className={todo.done ? "done" : ""}>
        <button
          className="cw-task-check"
          aria-label={t(todo.done ? "tasks.markOpen" : "tasks.markDone")}
          onClick={() => run("todo_set_done", { id: todo.id, done: !todo.done })}
        >
          {todo.done && <Check size={10} strokeWidth={3} />}
        </button>
        <span className="cw-task-text">
          {todo.text}
          {todo.due !== null && (
            <em className={overdue ? "overdue" : ""}>
              {new Date(todo.due).toLocaleDateString(dateLocale(), { month: "short", day: "numeric" })}
              {todo.time != null && ` · ${clock(todo.time)}`}
              {todo.repeat && <> · <Repeat size={9} /> {t(`tasks.repeat.${todo.repeat}`)}</>}
            </em>
          )}
        </span>
        <button className="cw-task-del" aria-label={t("tasks.delete")} onClick={() => run("todo_delete", { id: todo.id })}>
          <X size={11} />
        </button>
      </li>
    );
  };

  return (
    <div className="cw-tasks">
      <div className="cw-label">{t("tasks.title")}</div>
      <div className="cw-task-add">
        <input
          value={text}
          placeholder={t("tasks.placeholder")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <input type="date" value={due} aria-label={t("tasks.due")} onChange={(e) => setDue(e.target.value)} />
        {due && (
          <div className="cw-task-when">
            <input type="time" value={time} aria-label={t("tasks.time")} onChange={(e) => setTime(e.target.value)} />
            <select value={repeat} aria-label={t("tasks.repeat")} onChange={(e) => setRepeat(e.target.value)}>
              <option value="">{t("tasks.repeat.none")}</option>
              {REPEATS.map((r) => <option key={r} value={r}>{t(`tasks.repeat.${r}`)}</option>)}
            </select>
          </div>
        )}
      </div>
      {error && <div className="cw-error">{error}</div>}
      <ul className="cw-task-list">
        {open.map(row)}
        {done.map(row)}
        {todos.length === 0 && <li className="cw-muted">{t("tasks.empty")}</li>}
      </ul>
      {done.length > 0 && (
        <button className="cw-task-clear" onClick={() => run("todo_clear_done", {})}>
          {t("tasks.clearDone")}
        </button>
      )}
    </div>
  );
}
