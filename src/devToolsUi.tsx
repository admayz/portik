/** The toolbox window's shared fields and buttons. */
import { useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy } from "lucide-react";

export type Text = { value: string; set: (v: string) => void };

/** The result, or the reason there is none. */
export function attempt<T>(f: () => T): { out?: T; error?: string } {
  try { return { out: f() }; } catch (e) { return { error: (e as Error).message }; }
}

export function CopyButton({ text, secret }: { text: string; secret?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = () => invoke(secret ? "copy_secret" : "copy_to_clipboard", { text }).then(() => { setDone(true); setTimeout(() => setDone(false), 1200); }).catch(() => { });
  return <button className="dt-copy" aria-label="Kopyala" title="Kopyala" disabled={!text} onClick={copy}>{done ? <Check size={14} /> : <Copy size={14} />}</button>;
}

export function Out({ label, text, rows, secret }: { label: string; text: string; rows?: number; secret?: boolean }) {
  return (
    <div className="dt-field">
      <div className="dt-head"><span>{label}</span><CopyButton text={text} secret={secret} /></div>
      {rows ? <textarea readOnly rows={rows} value={text} spellCheck={false} /> : <input readOnly value={text} />}
    </div>
  );
}

export function In({ label, value, set, rows, placeholder }: Text & { label: string; rows?: number; placeholder?: string }) {
  return (
    <div className="dt-field">
      <div className="dt-head"><span>{label}</span></div>
      {rows
        ? <textarea autoFocus rows={rows} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => set(e.target.value)} />
        : <input autoFocus value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => set(e.target.value)} />}
    </div>
  );
}

export const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => <label className="dt-check"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />{label}</label>;
export const Num = ({ label, value, set, max }: { label: string; value: number; set: (v: number) => void; max: number }) => <label className="dt-check">{label}<input type="number" min={1} max={max} value={value} onChange={(e) => set(Math.min(max, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} /></label>;
export const Problem = ({ text }: { text?: string }) => (text ? <div className="dt-error">{text}</div> : null);
export const Row = ({ children }: { children: ReactNode }) => <div className="dt-row">{children}</div>;
