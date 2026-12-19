/** A drop-down with a search box. Not a <select>: its popup is another window, which closes the notch. */
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import "./Picker.css";

export type Choice = { value: string; label: string };

export function Picker({ value, choices, onChange, label, fixed }: { value: string; choices: Choice[]; onChange: (v: string) => void; label: string; fixed?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  // `fixed`: the list floats over the page (settings sections clip what hangs out of them); it opens up when the room below is short.
  const [at, setAt] = useState<React.CSSProperties>({});
  const fold = (s: string) => s.toLocaleLowerCase("tr");
  const found = choices.filter((c) => fold(`${c.label} ${c.value}`).includes(fold(query.trim())));
  const toggle = () => {
    if (!open && fixed && root.current) {
      const r = root.current.getBoundingClientRect();
      const up = innerHeight - r.bottom < 260;
      setAt({ position: "fixed", left: r.left, width: r.width, ...(up ? { bottom: innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
    }
    setOpen(!open);
  };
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
      <button type="button" className="pk-btn" aria-label={label} aria-expanded={open} onClick={toggle}>
        <span>{choices.find((c) => c.value === value)?.label ?? value}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className={`pk-pop${fixed ? " fixed" : ""}`} style={fixed ? at : undefined}>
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
