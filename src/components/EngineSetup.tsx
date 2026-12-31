/** Offers the download engine, which doesn't come with Portik: engine.rs fetches it on this click. */
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./EngineSetup.css";

/** `percent` while it is being fetched, 100 while it is unpacked. */
export type Engine = { installed: boolean; percent: number | null; error: string; start: () => void };

/** Asked when the window gets the focus, and twice a second only while the engine is on its way. */
export function useEngine(): Engine | null {
  const [state, setState] = useState<Omit<Engine, "start"> | null>(null);
  const read = useCallback(() => invoke<Omit<Engine, "start">>("engine_state").then(setState).catch(() => { }), []);
  const working = state != null && state.percent !== null;
  useEffect(() => {
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [read]);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(read, 500);
    return () => clearInterval(timer);
  }, [read, working]);
  const start = () => {
    setState({ installed: false, percent: 0, error: "" });
    invoke("engine_install").catch(() => { }).finally(read);
  };
  return state && { ...state, start };
}

export function EngineSetup({ engine: { percent, error, start }, why = "Dosya, video ve torrent indirmek için bir kez kurulur." }: { engine: Engine; why?: string }) {
  return (
    <div className="es">
      <b>İndirme yöneticisini kur</b>
      <p>{why}</p>
      <small>Yaklaşık 40 MB iner, diskte 80 MB yer tutar.</small>
      {percent === null ? <button className="es-main" onClick={start}>İndir ve kur</button> : <>
        <div className="es-track" role="progressbar" aria-valuenow={percent}><i style={{ width: `${percent}%` }} /></div>
        <span>{percent === 100 ? "Kuruluyor…" : `İndiriliyor… %${percent}`}</span>
        {percent < 100 && <button onClick={() => invoke("engine_cancel").catch(() => { })}>İptal</button>}
      </>}
      {error && <p className="es-error" role="alert">{error}</p>}
      <small>Mister Download Manager, açık kaynak. Kendi GitHub sayfasından iner ve doğrulanır.</small>
    </div>
  );
}
