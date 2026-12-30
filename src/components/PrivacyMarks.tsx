import { MicOff } from "lucide-react";

export type PrivacyUse = { mic: string[]; camera: string[]; location: string[]; muted: boolean };

const KINDS = [
  ["camera", "Kamera"],
  ["mic", "Mikrofon"],
  ["location", "Konum"],
] as const;

/** The notch's standing marks: a dot for each thing in use, and a struck microphone while it is off. Still, on purpose. */
export function PrivacyMarks({ use }: { use: PrivacyUse }) {
  return (
    <span className="privacy-marks">
      {KINDS.map(([kind, name]) => use[kind].length > 0 && <i key={kind} className={`privacy-dot ${kind}`} title={`${name}: ${use[kind].join(", ")}`} />)}
      {use.muted && <span className="privacy-muted" title="Mikrofon kapalı"><MicOff size={11} strokeWidth={2.6} /></span>}
    </span>
  );
}
