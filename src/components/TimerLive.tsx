/** Second line under the notch clock while a timer runs: the next one, and how long it has left. */
import { useEffect, useState } from "react";
import { left } from "../quickTimer";

export type Timer = { id: number; at: number; label: string };

export function TimerLive({ timers }: { timers: Timer[] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="agent-live">
      <span className="agent-dot working" />
      <span className="agent-live-text"><b>{timers[0].label || "Zamanlayıcı"}</b>{timers.length > 1 && <span>+{timers.length - 1}</span>}</span>
      <span className="agent-live-time">{left(timers[0].at - now)}</span>
    </div>
  );
}
