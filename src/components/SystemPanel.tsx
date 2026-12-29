import { percent } from "../i18n";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

type Nvidia = { temp_c: number; vram_used_mb: number; vram_total_mb: number };

/** Filled sparkline pinned to the bottom of a card. `max` scales the line (100 for percentages). */
export function Spark({ data, max = 100 }: { data: number[]; max?: number }) {
  if (data.length < 2) return <svg className="sys-spark" />;
  const top = Math.max(max, 1);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${34 - (Math.min(top, v) / top) * 30}`).join(" ");
  return (
    <svg className="sys-spark" viewBox="0 0 100 34" preserveAspectRatio="none">
      <polygon points={`0,34 ${pts} 100,34`} fill="currentColor" opacity={0.14} />
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Card({ label, value, unit, sub, children }: { label: string; value: string; unit?: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="sys-card">
      <span className="sys-label">{label}</span>
      <div className="sys-value">{unit === "%" ? percent(value) : <>{value}{unit && <small>{unit}</small>}</>}</div>
      <div className="sys-sub">{sub}</div>
      {children}
    </div>
  );
}

const rate = (b: number) => (b >= 1048576 ? { v: (b / 1048576).toFixed(1), u: "MB/sn" } : { v: String(Math.round(b / 1024)), u: "KB/sn" });

export function SystemPanel({ cpu, ram, ramTotal, gpu, cpuHist, ramHist, gpuHist, netDown, netUp }: {
  cpu: number; ram: number; ramTotal: number; gpu: number | null; cpuHist: number[]; ramHist: number[]; gpuHist: number[]; diskFreeGb: number; netUp: number; netDown: number;
}) {
  // Only polled while this panel is open: NVML can wake a sleeping laptop dGPU.
  const [nv, setNv] = useState<Nvidia | null>(null);
  useEffect(() => {
    const read = () => invoke<Nvidia | null>("get_nvidia_stats").then(setNv).catch(() => setNv(null));
    read();
    const id = setInterval(read, 3000);
    return () => clearInterval(id);
  }, []);
  const [netHist, setNetHist] = useState<number[]>([]);
  const last = useRef(0);
  useEffect(() => {
    if (Date.now() - last.current < 800) return;
    last.current = Date.now();
    setNetHist((h) => [...h.slice(-29), netDown]);
  }, [netDown]);
  const used = ramTotal ? (ramTotal * ram) / 100 : 0;
  const d = rate(netDown);
  return (
    <div className="sys-grid">
      <Card label="CPU" value={String(cpu)} unit="%" sub=" "><Spark data={cpuHist} /></Card>
      <Card label="GPU" value={gpu === null ? "—" : String(gpu)} unit={gpu === null ? "" : "%"} sub={nv ? `${nv.temp_c}°C · ${(nv.vram_used_mb / 1024).toFixed(1)}/${Math.round(nv.vram_total_mb / 1024)} GB` : " "}>
        <Spark data={gpuHist} />
      </Card>
      <Card label="RAM" value={used ? used.toFixed(1) : String(Math.round(ram))} unit={used ? "GB" : "%"} sub={ramTotal ? `/ ${Math.round(ramTotal)} GB` : " "}>
        <Spark data={ramHist} />
      </Card>
      <Card label="Ağ" value={d.v} unit={d.u} sub={`↑ ${rate(netUp).v} ${rate(netUp).u}`}>
        <Spark data={netHist} max={Math.max(...netHist, 100 * 1024)} />
      </Card>
    </div>
  );
}
