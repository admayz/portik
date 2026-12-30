import { useEffect, useState, type CSSProperties, type ReactNode, type WheelEvent, type MouseEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight } from "lucide-react";
import { setVisibleInterval } from "../hooks/visibleInterval";
import { percent } from "../i18n";
import type { BluetoothDeviceInfo } from "./BluetoothBattery";
import type { OutDevice } from "./AudioOutputs";
import "./QuickPanel.css";

/** What the tiles say below their titles: the connected Bluetooth device and the sound output. Read only while they show. */
export function useQuickNames(active: boolean, bluetoothOn: boolean) {
  const [device, setDevice] = useState("");
  const [output, setOutput] = useState("");
  useEffect(() => {
    if (!active) return;
    let stale = false;
    const load = () => {
      invoke<OutDevice[]>("get_audio_devices").then((all) => { if (!stale) setOutput(all.find((d) => d.is_default)?.name ?? ""); }).catch(() => { });
      if (!bluetoothOn) return setDevice("");
      invoke<BluetoothDeviceInfo[]>("bluetooth_devices").then((all) => {
        if (stale) return;
        const on = all.filter((d) => d.connected);
        const first = on.find((d) => d.kind === "audio") ?? on[0];
        setDevice(first ? first.name + (on.length > 1 ? ` +${on.length - 1}` : "") : "");
      }).catch(() => { if (!stale) setDevice(""); });
    };
    load();
    const timer = setVisibleInterval(load, 10_000);
    return () => { stale = true; clearInterval(timer); };
  }, [active, bluetoothOn]);
  return { device, output };
}

type Common = { icon: ReactNode; label: string; style?: CSSProperties; hint?: Record<string, unknown> };

export function QuickTile({ icon, label, status, on, onClick, onContextMenu, more, style, hint }: Common & {
  status: string; on: boolean; onClick: (e: MouseEvent) => void; onContextMenu?: (e: MouseEvent) => void;
  /** The list behind the tile, opened by the arrow. */
  more?: { label: string; open: () => void };
}) {
  return (
    <div className={`qp-tile${on ? " on" : ""}`} style={style} onContextMenu={onContextMenu}>
      <button type="button" className="qp-main" {...hint} onClick={(e) => { e.stopPropagation(); onClick(e); }}>
        <span className="qp-icon">{icon}</span>
        <span className="qp-text"><b>{label}</b><i>{status}</i></span>
      </button>
      {more && (
        <button type="button" className="qp-more" aria-label={more.label} onClick={(e) => { e.stopPropagation(); more.open(); }}>
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}

/** A thick bar; `value` is 0 to 100. The filled layer repeats the content in the opposite colour and is clipped at the value. */
export function QuickBar({ icon, label, note, value, onChange, onIcon, onWheel, style, hint }: Common & {
  note?: string; value: number; onChange: (value: number) => void; onIcon?: () => void; onWheel?: (e: WheelEvent) => void;
}) {
  const face = <>{icon}{note && <span>{note}</span>}<em>{percent(value)}</em></>;
  return (
    <div className="qp-bar" style={{ ...style, ["--v" as string]: value / 100 }} {...hint} onWheel={onWheel}>
      <div className="qp-face" aria-hidden>{face}</div>
      <div className="qp-face full" aria-hidden>{face}</div>
      <input
        type="range" min={0} max={100} value={value} aria-label={note ? `${label}, ${note}` : label}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      />
      {onIcon && <button type="button" className="qp-mute" aria-label={label} onClick={(e) => { e.stopPropagation(); onIcon(); }} />}
    </div>
  );
}

export function QuickButton({ icon, label, on, onClick, style, hint }: Common & { on?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`qp-btn${on ? " on" : ""}`} style={style} aria-label={label} aria-pressed={on} {...(hint ?? { title: label })} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {icon}
    </button>
  );
}
