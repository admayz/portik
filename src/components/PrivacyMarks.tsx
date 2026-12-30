import { useLayoutEffect, useRef, useState } from "react";
import { MicOff } from "lucide-react";

export type PrivacyUse = { mic: string[]; camera: string[]; location: string[]; muted: boolean };

const KINDS = [
  ["camera", "Kamera"],
  ["mic", "Mikrofon"],
  ["location", "Konum"],
] as const;

/** The notch's standing marks: a dot for each thing in use, and a struck microphone while it is off. Still, on purpose. */
export function PrivacyMarks({ use }: { use: PrivacyUse }) {
  const self = useRef<HTMLSpanElement>(null);
  // How far from the middle the clock ends: "03:28 PM" is wider than "15:28", and a date or second clock moves it.
  // An offset from the middle holds while the notch changes width.
  const [end, setEnd] = useState(20);
  useLayoutEffect(() => {
    const box = self.current?.offsetParent as HTMLElement | null;
    const clock = [...(box?.querySelectorAll(".time-center .time") ?? [])].pop();
    if (!box?.offsetWidth || !clock) return;
    const outer = box.getBoundingClientRect();
    const scale = outer.width / box.offsetWidth; // the rects are scaled, CSS pixels are not
    const next = Math.round((clock.getBoundingClientRect().right - outer.left - outer.width / 2) / scale);
    if (next !== end) setEnd(next);
  });
  return (
    <span ref={self} className="privacy-marks" style={{ left: `calc(50% + ${end + 8}px)` }}>
      {KINDS.map(([kind, name]) => use[kind].length > 0 && <i key={kind} className={`privacy-dot ${kind}`} title={`${name}: ${use[kind].join(", ")}`} />)}
      {use.muted && <span className="privacy-muted" title="Mikrofon kapalı"><MicOff size={11} strokeWidth={2.6} /></span>}
    </span>
  );
}
