/** The programs that open with Windows, and the installed ones with a way to remove them. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Search } from "lucide-react";
import { uiLocale } from "./i18n";

type Startup = { id: string; name: string; path: string; icon: string; on: boolean; admin: boolean; missing: boolean; locked: boolean };
type Program = { id: string; name: string; publisher: string; version: string; bytes: number; date: string; icon: string; store: boolean };
type Order = "name" | "bytes" | "date";

const size = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1048576))} MB`);
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(uiLocale(), { day: "numeric", month: "short", year: "numeric" });

const icons = new Map<string, Promise<string | null>>();

/** The icon is asked for once its row comes near the screen: a computer can have hundreds of programs. */
function Icon({ from, name }: { from: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!from || !box.current) return;
    let live = true;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      if (!icons.has(from)) icons.set(from, invoke<string | null>("program_icon", { icon: from }).catch(() => null));
      icons.get(from)!.then((s) => live && setSrc(s));
    }, { rootMargin: "200px" });
    seen.observe(box.current);
    return () => { live = false; seen.disconnect(); };
  }, [from]);
  return <span ref={box} className={`pg-icon${src ? " has" : ""}`}>{src ? <img src={src} alt="" draggable={false} /> : name.charAt(0).toUpperCase()}</span>;
}

export function StartupView() {
  const [items, setItems] = useState<Startup[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => invoke<Startup[]>("startup_list").then(setItems).catch((e) => { setItems([]); setError(String(e)); }), []);
  useEffect(() => { load(); }, [load]);
  const flip = async (item: Startup) => {
    setBusy(item.id); setError("");
    await invoke("startup_set", { id: item.id, on: !item.on }).catch((e) => setError(String(e)));
    await load();
    setBusy("");
  };
  const on = items?.filter((i) => i.on).length ?? 0;
  return (
    <div className="cu-view">
      <div className="as-note">Bilgisayar açılırken başlayan programlar. Kapattığın program silinmez, yalnız kendiliğinden açılmaz; istediğinde yeniden açarsın. Değişiklik bir sonraki açılışta geçerli olur.</div>
      {error && <div className="pg-error" role="alert">{error}</div>}
      {items === null && <div className="cu-muted">Okunuyor…</div>}
      {items?.length === 0 && !error && <div className="as-empty">Bilgisayarla birlikte açılan program yok.</div>}
      {!!items?.length && <div className="as-total">Açılışta başlayan: <b>{on} / {items.length}</b></div>}
      <div className="pg-list">
        {items?.map((i) => (
          <div key={i.id} className={`pg-row${i.on ? "" : " off"}`}>
            <Icon from={i.icon} name={i.name} />
            <div>
              <b data-user-text>{i.name}</b>
              <span title={i.path} data-user-text={i.missing || i.locked ? undefined : ""}>{i.missing ? "Programı artık yok, kapatabilirsin" : i.locked ? "Kuruluşunun bir kuralı belirliyor" : i.path}</span>
            </div>
            {i.admin && <em title="Bu bilgisayardaki herkes için kurulu. Değiştirirken Windows izin sorabilir.">Yönetici</em>}
            <button className={`as-switch${i.on ? " on" : ""}`} role="switch" aria-checked={i.on} aria-label={i.name} disabled={i.locked || busy !== ""} onClick={() => flip(i)}><i /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

const ORDERS: [Order, string][] = [["name", "Ad"], ["bytes", "Boyut"], ["date", "Tarih"]];
const WATCH_FOR = 10 * 60_000;

export function InstalledView() {
  const [items, setItems] = useState<Program[] | null>(null);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("name");
  const [sure, setSure] = useState("");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState<Program | null>(null); // its uninstaller is on the screen
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => invoke<Program[]>("programs_list").then(setItems).catch((e) => { setItems([]); setError(String(e)); }), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(""), 4000); return () => clearTimeout(t); }, [sure]);
  const removed = useCallback((p: Program) => { setItems((all) => all?.filter((x) => x.id !== p.id) ?? null); setDone(p.name); }, []);
  // Most uninstallers hand over to a copy of themselves and end at once, so the entry is watched, not the program.
  useEffect(() => {
    if (!open) return;
    const until = Date.now() + WATCH_FOR;
    const t = setInterval(async () => {
      if (Date.now() > until) { setOpen(null); return; }
      if (await invoke<boolean>("program_present", { id: open.id }).catch(() => true)) return;
      clearInterval(t);
      removed(open);
      setOpen(null);
    }, 2500);
    return () => clearInterval(t);
  }, [open, removed]);

  const shown = useMemo(() => {
    const words = query.toLocaleLowerCase(uiLocale()).split(/\s+/).filter(Boolean);
    const found = (items ?? []).filter((p) => { const text = `${p.name} ${p.publisher}`.toLocaleLowerCase(uiLocale()); return words.every((w) => text.includes(w)); });
    return found.sort((a, b) => (order === "bytes" ? b.bytes - a.bytes : order === "date" ? b.date.localeCompare(a.date) : 0) || a.name.localeCompare(b.name, uiLocale()));
  }, [items, query, order]);

  const remove = async (p: Program) => {
    if (sure !== p.id) { setSure(p.id); return; }
    setSure(""); setDone(""); setError(""); setOpen(null); setBusy(p.id);
    try {
      if (await invoke<boolean>("program_uninstall", { id: p.id })) removed(p);
      else setOpen(p);
    } catch (e) { setError(String(e)); }
    setBusy("");
  };
  return (
    <div className="cu-view">
      <div className="as-note">Kaldır, programın kendi kaldırma penceresini açar; son onayı orada verirsin. Microsoft Store uygulamaları ikinci tıklamada hemen kaldırılır.</div>
      <div className="pg-tools">
        <label className="pg-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Program ara" spellCheck={false} /></label>
        <div className="cu-ranges">{ORDERS.map(([k, l]) => <button key={k} className={k === order ? "on" : ""} onClick={() => setOrder(k)}>{l}</button>)}</div>
      </div>
      {error && <div className="pg-error" role="alert">{error}</div>}
      {done && <div className="as-ok">{`${done} kaldırıldı`}</div>}
      {open && <div className="as-note" role="status">{`${open.name} programının kaldırma penceresi açıldı.`}</div>}
      {items === null && <div className="cu-muted">Okunuyor…</div>}
      {items && !shown.length && !error && <div className="as-empty">Program bulunamadı.</div>}
      <div className="pg-list">
        {shown.map((p) => (
          <div key={p.id} className="pg-row">
            <Icon from={p.icon} name={p.name} />
            <div>
              <b data-user-text>{p.name}</b>
              <span data-user-text>{[p.publisher, p.version, p.date && day(p.date)].filter(Boolean).join(" · ")}</span>
            </div>
            <em>{p.store ? "Store" : p.bytes ? size(p.bytes) : ""}</em>
            <button className={`pg-remove${sure === p.id ? " sure" : ""}`} disabled={busy !== ""} onClick={() => remove(p)}>{busy === p.id ? "Kaldırılıyor…" : sure === p.id ? "Emin misin?" : "Kaldır"}</button>
          </div>
        ))}
      </div>
    </div>
  );
}
