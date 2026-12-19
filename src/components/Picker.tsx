/** A drop-down with a search box. Not a <select>: its popup is another window, which closes the notch. */
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import "./Picker.css";

export type Choice = { value: string; label: string };

export function Picker({ value, choices, onChange, label }: { value: string; choices: Choice[]; onChange: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const fold = (s: string) => s.toLocaleLowerCase("tr");
  const found = choices.filter((c) => fold(`${c.label} ${c.value}`).includes(fold(query.trim())));
  const pick = (v: string) => { onChange(v); setOpen(false); };

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  return (
    <div className="pk" ref={root} onWheel={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="pk-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{choices.find((c) => c.value === value)?.label ?? value}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="pk-pop">
          <input autoFocus value={query} placeholder="Ara" spellCheck={false} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
              if (e.key === "Enter" && found[0]) pick(found[0].value);
            }} />
          <div className="pk-list">
            {found.map((c) => (
              <button type="button" key={c.value} className={c.value === value ? "on" : ""} onClick={() => pick(c.value)}>
                <span>{c.label}</span>{c.value === value && <Check size={13} />}
              </button>
            ))}
            {!found.length && <p>Sonuç yok</p>}
          </div>
        </div>
      )}
    </div>
  );
}
