import { uiLocale } from "./i18n";
/** The assistant's speed tab. Nothing runs and nothing is contacted until the button is pressed. */
import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { speedTest, type Speed } from "./speedTest";

type Result = { t: number; down: number; up: number; ping?: number; server: string };

const POLICY = "https://www.measurementlab.net/privacy/";
const OURS = "https://github.com/admayz/portik/blob/main/PRIVACY.md";
const stored = (): Result[] => { try { return JSON.parse(localStorage.getItem("portik-speed-results") || "[]"); } catch { return []; } };
const num = (value?: number) => (value === undefined ? "–" : value.toLocaleString(uiLocale(), { maximumFractionDigits: value < 10 ? 1 : 0 }));

export function SpeedView() {
  const [agreed, setAgreed] = useState(() => localStorage.getItem("portik-speed-agreed") === "1");
  const [live, setLive] = useState<{ down?: number; up?: number; ping?: number; server?: string; phase?: Speed["phase"] }>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [past, setPast] = useState(stored);
  const stop = useRef<AbortController | null>(null);
  // Leaving the tab ends the test, and so does closing or minimising the window.
  useEffect(() => {
    const hide = () => { if (document.hidden) { stop.current?.abort(); setRunning(false); } };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); stop.current?.abort(); };
  }, []);

  const start = async () => {
    const mine = (stop.current = new AbortController());
    setRunning(true);
    setError("");
    setLive({});
    // The close button only hides the window, which the page is not told about, so it has to ask.
    const watch = setInterval(async () => {
      if (await getCurrentWebviewWindow().isVisible().catch(() => true)) return;
      mine.abort();
      setRunning(false);
    }, 500);
    try {
      const r = await speedTest(mine.signal, (s) => setLive((old) => ({ ...old, [s.phase]: s.mbps, ping: s.ping, server: s.server, phase: s.phase })));
      const next = [{ t: Date.now(), ...r }, ...stored()].slice(0, 5);
      localStorage.setItem("portik-speed-results", JSON.stringify(next));
      setPast(next);
      setLive(r);
    } catch (e) {
      if (!mine.signal.aborted) setError(e instanceof TypeError ? "İnternet bağlantısı yok ya da ölçüm sunucusuna ulaşılamıyor" : (e as Error).message);
    }
    clearInterval(watch);
    if (stop.current === mine) setRunning(false);
  };

  if (!agreed) return (
    <div className="cu-view">
      <p className="as-note">Ölçüm, açık bir internet ölçüm servisi olan M-Lab'in en yakın sunucusuyla yapılır. M-Lab her testin IP adresini, tarihini ve sonucunu herkese açık veri olarak kalıcı yayımlar. Bunu kabul etmiyorsan testi başlatma.</p>
      <p className="as-note">Hızlı bir bağlantıda bir test birkaç yüz MB, gigabit hızında 1 GB'tan fazla veri kullanabilir.</p>
      <div className="sp-links">
        <button onClick={() => openUrl(POLICY)}>M-Lab gizlilik ilkesi</button>
        <button onClick={() => openUrl(OURS)}>Portik gizlilik notu</button>
      </div>
      <button className="as-wide" onClick={() => { localStorage.setItem("portik-speed-agreed", "1"); setAgreed(true); }}>Kabul ediyorum</button>
    </div>
  );

  const tiles: [string, number | undefined, string, boolean][] = [
    ["İndirme", live.down, "Mbps", live.phase === "down"],
    ["Yükleme", live.up, "Mbps", live.phase === "up"],
    ["Gecikme", live.ping, "ms", false],
  ];
  return (
    <div className="cu-view">
      <div className="sp-tiles">
        {tiles.map(([name, value, unit, on]) => <div key={name} className={running && on ? "on" : ""}><span>{name}</span><b>{num(value)}</b><em>{unit}</em></div>)}
      </div>
      <button className="as-wide" onClick={() => (running ? (stop.current?.abort(), setRunning(false)) : start())}>{running ? "Durdur" : "Testi başlat"}</button>
      {error && <div className="as-empty">{error}</div>}
      <p className="as-note">{live.server && <>Sunucu: <span>{live.server}</span>. </>}Ölçüm M-Lab ile yapılır; sonuçlar IP adresinle birlikte herkese açık yayımlanır. Test hızlı bağlantıda birkaç yüz MB, gigabit hızında 1 GB'tan fazla veri kullanabilir.</p>
      {past.map((r) => (
        <div key={r.t} className="sp-row">
          <time>{new Date(r.t).toLocaleString(uiLocale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</time>
          <span>↓ <b>{num(r.down)}</b></span><span>↑ <b>{num(r.up)}</b></span><span><b>{num(r.ping)}</b> ms</span>
        </div>
      ))}
    </div>
  );
}
