/** What fills the disk (a map of folders), files that are there twice, and how the disks are doing. Removing only ever moves to the recycle bin. */
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { ChevronRight, File, Folder, HardDrive, Lock } from "lucide-react";
import { uiLocale } from "./i18n";
import { squarify } from "./treemap";
import { DiskHealth } from "./DiskHealth";

type Drive = { root: string; label: string; total: number; free: number };
type Scan = { phase: "idle" | "running" | "done" | "failed"; root: string; files: number; bytes: number; skipped: number; error: string };
type Entry = { folder: number | null; name: string; bytes: number; files: number; locked: boolean; rest: number };
type Level = { id: number; name: string; path: string; bytes: number; files: number; locked: boolean; crumbs: { id: number; name: string }[]; entries: Entry[] };
type Removed = { count: number; bytes: number; failed: { name: string; reason: string }[] };
type Copies = { phase: "idle" | "listing" | "comparing" | "done" | "failed"; root: string; files: number; done: number; total: number; error: string };
type Copy = { id: number; name: string; folder: string; modified: number };
type Group = { id: number; bytes: number; files: Copy[] };
type Found = { groups: Group[]; waste: number; more: number };
type Part = "map" | "copies" | "health";
type Busy = { busy: boolean; setBusy: Dispatch<SetStateAction<boolean>> };

const appWindow = getCurrentWebviewWindow();
const PARTS: [Part, string][] = [["map", "Harita"], ["copies", "Kopyalar"], ["health", "Sağlık"]];
const LOCKED = "Windows'un ya da programların klasörü; buradan silinmez";

const num = (n: number) => n.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
const size = (b: number) => (b >= 1099511627776 ? `${num(b / 1099511627776)} TB` : b >= 1073741824 ? `${num(b / 1073741824)} GB` : b >= 1048576 ? `${num(Math.round(b / 1048576))} MB` : `${num(Math.ceil(b / 1024))} KB`);
const day = (ms: number) => new Date(ms).toLocaleDateString(uiLocale(), { day: "numeric", month: "short", year: "numeric" });
const flip = (set: Set<string>, key: string) => { const next = new Set(set); if (!next.delete(key)) next.add(key); return next; };

/** A job in Rust: asked again while it works, and when the window comes back (closing it cancels the job). */
function useJob<S extends { phase: string }>(command: string) {
  const [state, setState] = useState<S | null>(null);
  const read = useCallback(() => invoke<S>(command).then(setState).catch(() => { }), [command]);
  const working = !!state && ["running", "listing", "comparing"].includes(state.phase);
  useEffect(() => {
    read();
    const un = appWindow.onFocusChanged(({ payload }) => { if (payload) read(); });
    return () => { un.then((f) => f()); };
  }, [read]);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(read, 500);
    return () => clearInterval(t);
  }, [working, read]);
  return [state, read, setState] as const;
}

/** What is picked, at the bottom of the window; moving it asks a second time. Its key is the selection, so another one is asked about anew. */
function Bar({ count, bytes, busy, run }: { count: number; bytes: number; busy: boolean; run: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  if (!count) return null;
  return (
    <div className="dk-bar">
      <b>{`${num(count)} öğe, ${size(bytes)}`}</b>
      <button className={sure ? "sure" : ""} onClick={() => { if (!sure) return setSure(true); setSure(false); run(); }}>{busy ? "Taşınıyor…" : sure ? "Emin misin?" : "Geri dönüşüm kutusuna taşı"}</button>
    </div>
  );
}

function Result({ of }: { of: Removed | null }) {
  if (!of) return null;
  return (
    <div className="dk-result" role="status" ref={(el) => el?.scrollIntoView({ block: "nearest" })}>
      {of.count > 0 && <div className="as-ok">{`${num(of.count)} öğe geri dönüşüm kutusuna taşındı (${size(of.bytes)}). Yer, kutu boşaltılınca açılır.`}</div>}
      {of.failed.map((f, i) => <div key={i} className="dk-error"><b data-user-text>{f.name}</b><span>{f.reason}</span></div>)}
    </div>
  );
}

function Treemap({ entries, open, show }: { entries: Entry[]; open: (id: number) => void; show: (name: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [[width, height], setRoom] = useState([0, 0]);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setRoom([e.contentRect.width, e.contentRect.height]));
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  // The biggest ones by themselves, everything else in one cell.
  const real = entries.filter((e) => !e.rest && e.bytes > 0), others = [...real.slice(24), ...entries.filter((e) => e.rest)];
  const bytes = others.reduce((n, e) => n + e.bytes, 0), rest = others.reduce((n, e) => n + (e.rest || 1), 0);
  const cells = [...real.slice(0, 24), ...(bytes ? [{ folder: null, name: "", bytes, files: 0, locked: true, rest }] : [])].sort((a, b) => b.bytes - a.bytes);
  const rects = squarify(cells.map((c) => c.bytes), width, height);
  return (
    <div className="dk-map" ref={box}>
      {cells.map((c, i) => {
        const r = rects[i], label = c.rest ? `${num(c.rest)} öğe daha` : c.name;
        const Cell = c.rest ? "div" : "button";
        return (
          <Cell key={c.rest ? "/rest" : c.name} className={`dk-cell ${c.rest ? "rest" : c.folder === null ? "file" : "folder"}`}
            style={{ left: r.x, top: r.y, width: r.w, height: r.h }} title={`${label} · ${size(c.bytes)}`} aria-label={`${label} · ${size(c.bytes)}`}
            onClick={c.rest ? undefined : () => (c.folder === null ? show(c.name) : open(c.folder))}>
            {r.w >= 56 && r.h >= 32 && <span>
              <b data-user-text={c.rest ? undefined : ""}>{c.folder !== null ? <Folder size={12} /> : !c.rest && <File size={12} />}{label}</b>
              {r.h >= 46 && <em>{size(c.bytes)}</em>}
            </span>}
          </Cell>
        );
      })}
    </div>
  );
}

let lastFolder = 0; // where the map was left, for a return to the tab

function MapPart({ busy, setBusy }: Busy) {
  const [scan, read, setScan] = useJob<Scan>("disk_state");
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [id, setId] = useState(lastFolder);
  const [level, setLevel] = useState<Level | null>(null);
  const [picked, setPicked] = useState(new Set<string>());
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const phase = scan?.phase;

  useEffect(() => { lastFolder = id; setPicked(new Set()); }, [id]);
  useEffect(() => {
    if (phase !== "idle" && phase !== "failed") return;
    setLevel(null); setId(0);
    invoke<Drive[]>("disk_drives").then(setDrives).catch((e) => { setDrives([]); setError(String(e)); });
  }, [phase]);
  const load = useCallback(() => invoke<Level>("disk_level", { id }).then(setLevel)
    .catch((e) => { if (id) setId(0); else setError(String(e)); }), [id]);
  // On the state itself, not the phase: a small folder is scanned before the first time the state is read.
  useEffect(() => { if (scan?.phase === "done") load(); }, [scan, load]);

  const start = async (root: string) => {
    setError(""); setRemoved(null); setLevel(null); setId(0); setPicked(new Set());
    setScan({ phase: "running", root, files: 0, bytes: 0, skipped: 0, error: "" }); // the old map is not asked for any more
    await invoke("disk_scan", { root }).catch((e) => setError(String(e)));
    read();
  };
  const choose = async () => { const root = await pick({ directory: true }); if (typeof root === "string") start(root); };
  const cancel = async () => { setError(""); setRemoved(null); await invoke("disk_cancel").catch(() => { }); read(); };
  const go = (to: number) => { setError(""); setRemoved(null); setId(to); };
  const reveal = (name: string) => invoke("disk_reveal", { id: level!.id, name }).catch((e) => setError(String(e)));
  const show = (name: string) => {
    const row = list.current?.querySelector(`[data-name="${CSS.escape(name)}"]`);
    row?.scrollIntoView({ block: "center" });
    row?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
  };

  const over = drives?.some((d) => d.root === scan?.root && !!level && level.bytes > (d.total - d.free) * 1.02);
  const chosen = level?.entries.filter((e) => !e.rest && !e.locked && picked.has(e.name)) ?? [];
  const move = async () => {
    if (!level) return;
    setBusy(true); setError(""); setRemoved(null);
    try { setRemoved(await invoke<Removed>("disk_recycle", { id: level.id, names: chosen.map((e) => e.name) })); setPicked(new Set()); }
    catch (e) { setError(String(e)); }
    await load();
    setBusy(false);
  };

  if (!scan) return <div className="cu-muted">Okunuyor…</div>;
  if (scan.phase === "running") return (
    <div className="dk-progress" role="status">
      <b>Taranıyor…</b>
      <span data-user-text>{scan.root}</span>
      <span>{`${num(scan.files)} dosya · ${size(scan.bytes)}`}</span>
      <button onClick={cancel}>Vazgeç</button>
    </div>
  );
  const failure = error || (scan.phase === "failed" ? scan.error : "");
  if (scan.phase !== "done") return (
    <>
      <div className="as-note">Bir sürücü ya da klasör seç; neyin ne kadar yer kapladığını görürsün. Silmek istediklerin geri dönüşüm kutusuna taşınır, yer kutu boşaltılınca açılır. Windows'un ve programların klasörleri buradan silinmez.</div>
      {failure && <div className="dk-error" role="alert">{failure}</div>}
      {!drives && <div className="cu-muted">Okunuyor…</div>}
      <div className="dk-drives">
        {drives?.map((d) => (
          <div key={d.root} className="dk-card">
            <div className="dk-drive"><HardDrive size={18} /><b data-user-text={d.label ? "" : undefined}>{d.label || "Yerel disk"}</b><em data-user-text>{d.root.replace("\\", "")}</em></div>
            <i className="dk-share"><u style={{ width: `${((d.total - d.free) / d.total) * 100}%` }} /></i>
            <span>{`${size(d.free)} boş / ${size(d.total)}`}</span>
            <button onClick={() => start(d.root)}>Tara</button>
          </div>
        ))}
      </div>
      <button className="as-wide" onClick={choose}>Klasör seç…</button>
    </>
  );

  return (
    <>
      <div className="dk-tools">
        <nav className="dk-crumbs" aria-label="Klasör yolu">
          {level?.crumbs.map((c, i) => (
            <span key={c.id}>
              {i > 0 && <ChevronRight size={13} />}
              {i === level.crumbs.length - 1 ? <b data-user-text aria-current="page">{c.name}</b> : <button data-user-text onClick={() => go(c.id)}>{c.name}</button>}
            </span>
          ))}
        </nav>
        <button onClick={() => start(scan.root)}>Yeniden tara</button>
        <button onClick={cancel}>Başka disk</button>
      </div>
      {failure && <div className="dk-error" role="alert">{failure}</div>}
      <Result of={removed} />
      {!level && !failure && <div className="cu-muted">Okunuyor…</div>}
      {level && <>
        <div className="as-total">Toplam: <b>{size(level.bytes)}</b><small>{`${num(level.files)} dosya`}</small></div>
        {scan.skipped > 0 && <div className="as-note">{`${num(scan.skipped)} klasör okunamadı; boyutları toplamda yok.`}</div>}
        {level.id === 0 && over && <div className="as-note">Windows aynı dosyayı birkaç klasörde gösterdiğinden toplam, diskteki dolu yerden fazla çıkabilir.</div>}
        {level.entries.length === 0 ? <div className="as-empty">Bu klasör boş.</div> : <Treemap entries={level.entries} open={go} show={show} />}
        <div className="dk-list" ref={list}>
          {level.entries.map((e) => (
            <div key={e.rest ? "/rest" : e.name} className="dk-row" data-name={e.name}>
              {e.rest ? <span /> : e.locked ? <span className="dk-lock" title={LOCKED}><Lock size={13} /></span>
                : <input type="checkbox" aria-label={e.name} checked={picked.has(e.name)} onChange={() => setPicked((p) => flip(p, e.name))} />}
              {e.folder !== null ? <Folder size={15} className="dk-kind folder" /> : e.rest ? <span /> : <File size={15} className="dk-kind" />}
              {e.folder !== null ? <button className="dk-name" data-user-text onClick={() => go(e.folder!)}>{e.name}</button>
                : <span className="dk-name" data-user-text={e.rest ? undefined : ""}>{e.rest ? `${num(e.rest)} öğe daha` : e.name}</span>}
              <i className="dk-share"><u style={{ width: `${level.bytes ? (e.bytes / level.bytes) * 100 : 0}%` }} /></i>
              <em>{size(e.bytes)}</em>
              {e.rest ? <span /> : <button className="dk-reveal" onClick={() => reveal(e.name)}>Klasörde göster</button>}
            </div>
          ))}
        </div>
      </>}
      <Bar key={chosen.map((e) => e.name).join("/")} count={chosen.length} bytes={chosen.reduce((n, e) => n + e.bytes, 0)} busy={busy} run={move} />
    </>
  );
}

const SIZES = [1, 10, 100];

function CopiesPart({ busy, setBusy }: Busy) {
  const [job, read] = useJob<Copies>("copies_state");
  const [root, setRoot] = useState<string | null>(null);
  const [min, setMin] = useState(10);
  const [found, setFound] = useState<Found | null>(null);
  const [picked, setPicked] = useState(new Set<string>());
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => invoke<Found>("copies_list").then(setFound).catch((e) => setError(String(e))), []);
  useEffect(() => {
    if (job?.phase === "done") load();
    else { setFound(null); setPicked(new Set()); }
  }, [job, load]);

  const start = async () => {
    setError(""); setRemoved(null); setFound(null); setPicked(new Set());
    // What was found before must not show up under the new folder.
    await invoke("copies_scan", { root, minMb: min }).catch((e) => { setError(String(e)); return invoke("copies_cancel"); }).catch(() => { });
    read();
  };
  const choose = async () => { const folder = await pick({ directory: true }); if (typeof folder === "string") setRoot(folder); };
  const cancel = async () => { await invoke("copies_cancel").catch(() => { }); read(); };
  const reveal = (group: number, file: number) => invoke("copies_reveal", { group, file }).catch((e) => setError(String(e)));
  const chosen = found?.groups.flatMap((g) => g.files.filter((f) => picked.has(`${g.id}:${f.id}`)).map((f) => ({ pick: [g.id, f.id], bytes: g.bytes }))) ?? [];
  const keepOldest = () => setPicked(new Set(found?.groups.flatMap((g) => {
    const oldest = g.files.reduce((a, b) => (b.modified < a.modified ? b : a));
    return g.files.filter((f) => f !== oldest).map((f) => `${g.id}:${f.id}`);
  })));
  const move = async () => {
    setBusy(true); setError(""); setRemoved(null);
    try { setRemoved(await invoke<Removed>("copies_recycle", { picks: chosen.map((c) => c.pick) })); setPicked(new Set()); }
    catch (e) { setError(String(e)); }
    await load();
    setBusy(false);
  };

  if (!job) return <div className="cu-muted">Okunuyor…</div>;
  if (job.phase === "listing" || job.phase === "comparing") return (
    <div className="dk-progress" role="status">
      <b>{job.phase === "listing" ? "Dosyalar listeleniyor…" : "Dosyalar karşılaştırılıyor…"}</b>
      <span data-user-text>{job.root}</span>
      {job.phase === "comparing" && <i className="dk-share"><u style={{ width: `${job.total ? Math.min(100, (job.done / job.total) * 100) : 0}%` }} /></i>}
      <span>{job.phase === "listing" ? `${num(job.files)} dosya` : `${size(job.done)} / ${size(job.total)}`}</span>
      <button onClick={cancel}>Vazgeç</button>
    </div>
  );
  const failure = error || (job.phase === "failed" ? job.error : "");
  return (
    <>
      <div className="as-note">İçeriği birebir aynı olan dosyaları bulur. Seçtiklerin geri dönüşüm kutusuna taşınır, yer kutu boşaltılınca açılır; her gruptan en az bir kopya kalır. Windows ve program klasörlerine bakılmaz. Oyun ve proje klasörlerindeki kopyalar gerekli olabilir, işaretlemeden önce bak.</div>
      <div className="dk-options">
        <span>Nerede</span>
        <div className="cu-ranges">
          <button className={root ? "" : "on"} aria-pressed={!root} onClick={() => setRoot(null)}>Kullanıcı klasörüm</button>
          <button className={root ? "on" : ""} aria-pressed={!!root} onClick={choose}>Klasör seç…</button>
        </div>
        {root && <><span /><span className="dk-path" data-user-text>{root}</span></>}
        <span>En küçük boyut</span>
        <div className="cu-ranges">{SIZES.map((s) => <button key={s} className={s === min ? "on" : ""} aria-pressed={s === min} onClick={() => setMin(s)}>{`${s} MB`}</button>)}</div>
      </div>
      <button className="as-wide dk-go" onClick={start}>Kopyaları bul</button>
      {failure && <div className="dk-error" role="alert">{failure}</div>}
      <Result of={removed} />
      {job.phase === "done" && found && <>
        {found.groups.length === 0 ? <div className="as-empty">Kopya dosya bulunamadı.</div> : <>
          <div className="as-total">Boşaltılabilecek toplam: <b>{size(found.waste)}</b></div>
          <div className="dk-tools">
            <button onClick={keepOldest}>En eskisi kalsın, diğerlerini işaretle</button>
            <button disabled={!picked.size} onClick={() => setPicked(new Set())}>Seçimi temizle</button>
          </div>
        </>}
        {found.groups.map((g) => {
          const left = g.files.filter((f) => !picked.has(`${g.id}:${f.id}`)).length;
          return (
            <div key={g.id} className="dk-group">
              <div className="dk-head">{`${num(g.files.length)} kopya · her biri ${size(g.bytes)}`}</div>
              {g.files.map((f) => {
                const key = `${g.id}:${f.id}`, on = picked.has(key), last = !on && left === 1;
                return (
                  <div key={f.id} className="dk-file">
                    <input type="checkbox" aria-label={f.name} checked={on} disabled={last} title={last ? "En az bir kopya kalmalı" : ""} onChange={() => setPicked((p) => flip(p, key))} />
                    <div><b data-user-text>{f.name}</b><span data-user-text title={f.folder}>{f.folder}</span></div>
                    <time>{day(f.modified)}</time>
                    <button className="dk-reveal" onClick={() => reveal(g.id, f.id)}>Klasörde göster</button>
                  </div>
                );
              })}
            </div>
          );
        })}
        {found.more > 0 && <div className="as-note">{`${num(found.more)} grup daha var; en çok yer kaplayanlar gösteriliyor.`}</div>}
      </>}
      <Bar key={chosen.map((c) => c.pick.join(":")).join()} count={chosen.length} bytes={chosen.reduce((n, c) => n + c.bytes, 0)} busy={busy} run={move} />
    </>
  );
}

/** The part the quick search asked for, if any. */
const wanted = () => localStorage.getItem("portik-disk-part") as Part | null;

export function DiskView() {
  const [part, setPart] = useState<Part>(() => wanted() ?? "map");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    localStorage.removeItem("portik-disk-part");
    const un = appWindow.onFocusChanged(({ payload }) => {
      const to = wanted();
      if (!payload || !to) return;
      localStorage.removeItem("portik-disk-part");
      setPart(to);
    });
    return () => { un.then((f) => f()); };
  }, []);
  const Shown = part === "map" ? MapPart : part === "copies" ? CopiesPart : DiskHealth;
  return (
    <div className="cu-view">
      <fieldset className="dk" disabled={busy}>
        <div className="cu-ranges">{PARTS.map(([k, l]) => <button key={k} className={k === part ? "on" : ""} aria-pressed={k === part} onClick={() => setPart(k)}>{l}</button>)}</div>
        <Shown busy={busy} setBusy={setBusy} />
      </fieldset>
    </div>
  );
}
