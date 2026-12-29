import { uiLocale } from "./i18n";
/** Heat map of key and mouse presses. Data comes from input_stats.rs: counts only, never text. */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useDays } from "./UsageView";

type History = Record<string, Record<string, number>>;
type Report = { enabled: boolean; history: History };
/** [scan code, legend, width in keys]; code 0 is a gap. */
type Key = [number, string, number?];

const E = 0xe000;
// ponytail: Turkish Q legends; a second layout table if another keyboard is ever used.
const MAIN: Key[][] = [
  [[1, "Esc"], [0, "", 1], [59, "F1"], [60, "F2"], [61, "F3"], [62, "F4"], [0, "", 0.5], [63, "F5"], [64, "F6"], [65, "F7"], [66, "F8"], [0, "", 0.5], [67, "F9"], [68, "F10"], [87, "F11"], [88, "F12"]],
  [[41, "\""], [2, "1"], [3, "2"], [4, "3"], [5, "4"], [6, "5"], [7, "6"], [8, "7"], [9, "8"], [10, "9"], [11, "0"], [12, "*"], [13, "-"], [14, "⌫", 2]],
  [[15, "Tab", 1.5], [16, "Q"], [17, "W"], [18, "E"], [19, "R"], [20, "T"], [21, "Y"], [22, "U"], [23, "I"], [24, "O"], [25, "P"], [26, "Ğ"], [27, "Ü"], [28, "Enter", 1.5]],
  [[58, "Caps", 1.75], [30, "A"], [31, "S"], [32, "D"], [33, "F"], [34, "G"], [35, "H"], [36, "J"], [37, "K"], [38, "L"], [39, "Ş"], [40, "İ"], [43, ","], [0, "", 1.25]],
  [[42, "Shift", 1.25], [86, "<"], [44, "Z"], [45, "X"], [46, "C"], [47, "V"], [48, "B"], [49, "N"], [50, "M"], [51, "Ö"], [52, "Ç"], [53, "."], [54, "Shift", 2.75]],
  [[29, "Ctrl", 1.25], [E + 91, "Win", 1.25], [56, "Alt", 1.25], [57, "Boşluk", 6.25], [E + 56, "AltGr", 1.25], [E + 92, "Win", 1.25], [E + 93, "Menü", 1.25], [E + 29, "Ctrl", 1.25]],
];
const NAV: Key[][] = [
  [[E + 55, "PrtSc"], [70, "ScrLk"], [0, "", 1]],
  [[E + 82, "Ins"], [E + 71, "Home"], [E + 73, "PgUp"]],
  [[E + 83, "Del"], [E + 79, "End"], [E + 81, "PgDn"]],
  [[0, "", 3]],
  [[0, "", 1], [E + 72, "↑"], [0, "", 1]],
  [[E + 75, "←"], [E + 80, "↓"], [E + 77, "→"]],
];
const PAD: Key[][] = [
  [[0, "", 4]],
  [[69, "Num"], [E + 53, "/"], [55, "*"], [74, "−"]],
  [[71, "7"], [72, "8"], [73, "9"], [78, "+"]],
  [[75, "4"], [76, "5"], [77, "6"], [0, "", 1]],
  [[79, "1"], [80, "2"], [81, "3"], [E + 28, "Ent"]],
  [[82, "0", 2], [83, ","], [0, "", 1]],
];
const MOUSE: [string, string][] = [["left", "Sol tık"], ["right", "Sağ tık"], ["middle", "Orta tık"], ["wheel", "Tekerlek"], ["back", "Geri"], ["forward", "İleri"]];
const NAMES = new Map<string, string>([...MAIN, ...NAV, ...PAD].flat().filter(([c]) => c).map(([c, l]) => [String(c), c === E + 29 ? "Sağ Ctrl" : c === E + 28 ? "Sayısal Enter" : c === E + 53 ? "Sayısal /" : l]));
[[E + 91, "Win"], [E + 82, "Ins"], [E + 83, "Del"], [E + 71, "Home"], [E + 79, "End"], [E + 73, "PgUp"], [E + 81, "PgDn"], [E + 72, "↑"], [E + 80, "↓"], [E + 75, "←"], [E + 77, "→"], [E + 55, "PrtSc"], [57, "Boşluk"]].forEach(([c, l]) => NAMES.set(String(c), String(l)));

const nice = (n: number) => n.toLocaleString(uiLocale());
const short = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}b` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")}b` : String(n));
const isMouse = (id: string) => MOUSE.some(([m]) => m === id);
const keys = (day: Record<string, number>) => Object.entries(day).reduce((n, [id, c]) => (isMouse(id) ? n : n + c), 0);
/** Square root, so rarely used keys still show next to the space bar. */
const heat = (n: number, max: number) => (n ? `color-mix(in srgb, var(--k-accent) ${Math.round(12 + 48 * Math.sqrt(n / max))}%, transparent)` : undefined);

function Block({ rows, width, counts, max }: { rows: Key[][]; width: number; counts: Record<string, number>; max: number }) {
  return (
    <div className="kb-block" style={{ flexGrow: width }}>
      {rows.map((row, i) => (
        <div key={i} className="kb-row">
          {row.map(([code, legend, w = 1], j) => {
            const n = counts[String(code)] ?? 0;
            return code === 0
              ? <span key={j} className="kb-gap" style={{ flexGrow: w }} />
              : <span key={j} className="kb-key" style={{ flexGrow: w, background: heat(n, max) }} title={`${legend}: ${nice(n)}`}><b>{legend}</b><em>{n ? short(n) : ""}</em></span>;
          })}
        </div>
      ))}
    </div>
  );
}

export function InputView() {
  const [report, setReport] = useState<Report | null>(null);
  const history = report?.history ?? {};
  const { days, picker } = useDays(Object.keys(history).sort(), (d) => keys(history[d]), (n) => `${nice(n)} tuş`);
  const read = () => invoke<Report>("input_stats").then(setReport).catch(() => { });
  useEffect(() => {
    read();
    const t = setInterval(read, 3000);
    return () => clearInterval(t);
  }, []);
  if (!report) return <div className="cu-view"><div className="cu-muted">Okunuyor…</div></div>;

  const counts: Record<string, number> = {};
  for (const d of days) for (const [id, n] of Object.entries(history[d] ?? {})) counts[id] = (counts[id] ?? 0) + n;
  const pressed = Object.entries(counts).filter(([id]) => !isMouse(id)).sort((a, b) => b[1] - a[1]);
  const max = pressed[0]?.[1] ?? 1;
  const mouseMax = Math.max(1, counts.left ?? 0, counts.right ?? 0, counts.wheel ?? 0);
  return (
    <div className="cu-view">
      <div className="as-note">
        Yalnızca kaç kez basıldığı sayılır; sıra ve yazılan metin kaydedilmez.
        <button className="kb-switch" onClick={() => invoke("input_stats_enable", { on: !report.enabled }).then(read)}>
          {report.enabled ? "Saymayı durdur" : "Saymayı başlat"}
        </button>
      </div>
      {!report.enabled && <div className="as-ok">Sayım kapalı: tuşlar dinlenmiyor.</div>}
      {picker}
      <div className="as-total">Toplam: <b>{nice(keys(counts))}</b> tuş, <b>{nice((counts.left ?? 0) + (counts.right ?? 0) + (counts.middle ?? 0))}</b> tık</div>
      <div className="kb">
        <Block rows={MAIN} width={15} counts={counts} max={max} />
        <Block rows={NAV} width={3} counts={counts} max={max} />
        <Block rows={PAD} width={4} counts={counts} max={max} />
      </div>
      <div className="kb-mouse">
        {MOUSE.map(([id, name]) => (
          <span key={id} style={{ background: heat(counts[id] ?? 0, mouseMax) }}><em>{name}</em><b>{nice(counts[id] ?? 0)}</b></span>
        ))}
      </div>
      {pressed.length > 0 && (
        <div className="kb-top">
          <em>En çok bastıkların</em>
          {pressed.slice(0, 8).map(([id, n]) => <span key={id}><b>{NAMES.get(id) ?? `#${id}`}</b>{nice(n)}</span>)}
        </div>
      )}
    </div>
  );
}
