/** How each disk says it is doing. Reads only; asked when the part is opened and when "Yenile" is pressed. */
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { HardDrive } from "lucide-react";
import { percent, uiLocale } from "./i18n";

type Nvme = { spare: number; spare_limit: number; used: number; written: number; power_cycles: number; hours: number; unsafe_shutdowns: number; media_errors: number };
type Disk = {
  number: number; model: string; kind: "nvme" | "ssd" | "hdd" | "usb" | ""; bytes: number;
  volumes: { letter: string; total: number; free: number }[];
  celsius: number | null; verdict: "good" | "watch" | "bad" | "unknown"; reasons: string[]; nvme: Nvme | null;
};

const KIND = { nvme: "NVMe SSD", ssd: "SSD", hdd: "HDD", usb: "USB", "": "" };
const VERDICT = { good: "İyi", watch: "Dikkat", bad: "Riskli", unknown: "Bilinmiyor" };
const REASON: Record<string, string> = {
  predict: "Disk kendisi arıza uyarısı veriyor. Önemli dosyalarını hemen yedekle.",
  reliability: "Disk güvenilirliğinin düştüğünü bildiriyor. Önemli dosyalarını yedekle.",
  readonly: "Disk salt okunur duruma geçmiş, artık üstüne yazılamıyor.",
  backup: "Diskin elektrik kesintisine karşı yedeği arızalı.",
  spare: "Arızalanan bölümlerin yerine geçecek yedek alan tükeniyor.",
  wear: "Disk, yazma ömrünün sonuna yaklaşıyor.",
  hot: "Disk fazla ısınmış.",
  media: "Disk, okuma ya da yazma hatası kaydetmiş.",
};

const num = (n: number) => n.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
// Disks are sold in thousands, their room is counted by Windows in 1024s; this follows Windows, like the map.
const size = (b: number) => (b >= 1099511627776 ? `${num(b / 1099511627776)} TB` : b >= 1073741824 ? `${num(b / 1073741824)} GB` : `${num(Math.round(b / 1048576))} MB`);

function facts(d: Disk): [string, string][] {
  const n = d.nvme;
  const list: [string, string][] = [];
  if (n) list.push(["Kalan ömür", percent(Math.max(0, 100 - n.used))]);
  if (d.celsius !== null) list.push(["Sıcaklık", `${d.celsius} °C`]);
  if (n) list.push(
    ["Çalışma (saat)", num(n.hours)],
    ["Toplam yazılan", size(n.written)],
    ["Açılış sayısı", num(n.power_cycles)],
    ["Beklenmedik kapanma", num(n.unsafe_shutdowns)],
    ["Ortam hatası", num(n.media_errors)],
  );
  // A drive that reports neither an amount nor a limit has not told.
  if (n && (n.spare || n.spare_limit)) list.push(["Yedek alan", percent(n.spare)]);
  return list;
}

export function DiskHealth() {
  const [disks, setDisks] = useState<Disk[] | null>(null);
  const [error, setError] = useState("");
  const read = useCallback(() => {
    setDisks(null); setError("");
    invoke<Disk[]>("disk_health").then(setDisks).catch((e) => { setDisks([]); setError(String(e)); });
  }, []);
  useEffect(read, [read]);

  return (
    <>
      <div className="as-note">Hiçbir şeyi değiştirmez; yalnız disklerin kendi bildirdiklerini gösterir.</div>
      {error && <div className="dk-error" role="alert">{error}</div>}
      {!disks && <div className="cu-muted">Okunuyor…</div>}
      {disks?.length === 0 && !error && <div className="as-empty">Disk bulunamadı.</div>}
      <div className="dk-disks">
        {disks?.map((d) => (
          <div key={d.number} className="dk-card">
            <div className="dk-drive">
              <HardDrive size={18} />
              <b data-user-text={d.model ? "" : undefined}>{d.model || "Yerel disk"}</b>
              <em className={d.verdict}>{VERDICT[d.verdict]}</em>
            </div>
            <span data-user-text>{[KIND[d.kind], size(d.bytes)].filter(Boolean).join(" · ")}</span>
            {d.reasons.map((r) => <div key={r} className="dk-error">{REASON[r]}</div>)}
            {!d.nvme && d.verdict === "good" && <span>Arıza uyarısı yok. Bu disk daha fazla ayrıntı vermiyor.</span>}
            {d.verdict === "unknown" && <span>Bu diskin sağlık bilgisi okunamıyor. USB kutuları ve bazı diskler bunu yönetici izni olmadan vermez.</span>}
            {facts(d).length > 0 && <dl className="dk-facts">{facts(d).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
            {d.volumes.map((v) => (
              <div key={v.letter} className="dk-volume">
                <b data-user-text>{v.letter}</b>
                <i className="dk-share"><u style={{ width: `${v.total ? ((v.total - v.free) / v.total) * 100 : 0}%` }} /></i>
                <span>{`${size(v.free)} boş / ${size(v.total)}`}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <button className="as-wide" onClick={read}>Yenile</button>
    </>
  );
}
