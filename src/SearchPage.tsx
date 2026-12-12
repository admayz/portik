/** Quick search (Alt+Space): apps, sums, conversions, clipboard entries, Nectar's own tools and the web. */
import './platform';
import { StrictMode, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect, EffectState } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Activity, ArrowRightLeft, Calculator, Camera, ClipboardList, FileUp, Globe, Languages, Link2, Pipette, Search, Trash2 } from "lucide-react";
import { AppIcon } from "./components/AppIcon";
import { initTheme } from "./theme";
import { calculate, convertUnit, moneyQuestion, plain } from "./quickCalc";
import "./Calendar.css";
import "./SearchPage.css";

const appWindow = getCurrentWebviewWindow();

type App = { name: string; path: string; args?: string };
type Result = { key: string; title: string; hint: string; icon: ReactNode; run: () => unknown };

const hide = () => invoke("popup_hide").catch(() => { });
const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");

/** Lower is better; null when the name does not match. */
function score(name: string, q: string): number | null {
  const n = fold(name);
  if (n.startsWith(q)) return 0;
  if (n.split(/[\s\-_.]+/).some((w) => w.startsWith(q))) return 1;
  if (n.includes(q)) return 2;
  let i = 0;
  for (const c of n) if (c === q[i]) i++;
  return q.length > 1 && i === q.length ? 3 : null;
}

const TOOLS: [string, string, ReactNode, () => unknown][] = [
  ["Ekran görüntüsü", "ss screenshot", <Camera size={18} />, () => invoke("shot_start")],
  ["Renk seçici", "color hex pipet", <Pipette size={18} />, () => invoke("shot_start", { mode: "color" })],
  ["Ekrandan çeviri", "translate tercüme çevir", <Languages size={18} />, () => invoke("shot_start", { mode: "translate" })],
  ["Pano geçmişi", "clipboard kopyala", <ClipboardList size={18} />, () => invoke("clip_open")],
  ["Dosya paylaş (1 gün)", "bağlantı yükle upload gönder", <FileUp size={18} />, () => invoke("share_pick", { days: 1 })],
  ["Dosya paylaş (7 gün)", "bağlantı yükle upload gönder", <FileUp size={18} />, () => invoke("share_pick", { days: 7 })],
  ["Paylaşımlarım", "bağlantı link paylaşım", <Link2 size={18} />, () => { localStorage.setItem("nectar-assistant-tab", "shares"); return invoke("open_assistant_window"); }],
  ["Sistem asistanı", "özet kullanım bellek temizlik", <Activity size={18} />, () => invoke("open_assistant_window")],
];

async function rates(): Promise<Record<string, number>> {
  const saved = JSON.parse(localStorage.getItem("nectar-rates") || "null");
  if (saved && Date.now() - saved.at < 6 * 3600_000) return saved.rates;
  const fresh = (await (await fetch("https://open.er-api.com/v6/latest/USD")).json()).rates;
  localStorage.setItem("nectar-rates", JSON.stringify({ at: Date.now(), rates: fresh }));
  return fresh;
}

function QuickSearch() {
  const [query, setQuery] = useState("");
  const [apps, setApps] = useState<App[]>([]);
  const [used, setUsed] = useState<Record<string, number>>({}); // app name -> seconds, to rank by habit
  const [clips, setClips] = useState<{ id: number; kind: string; text: string }[]>([]);
  const [money, setMoney] = useState<{ q: string; value: number; to: string } | null>(null);
  const [at, setAt] = useState(0);
  const [shareBase, setShareBase] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const q = fold(query.trim());

  useEffect(() => {
    const load = () => {
      invoke<string | null>("share_base").then(setShareBase).catch(() => { });
      invoke<App[]>("get_installed_apps").then((a) => setApps(a.filter((x) => x.path !== "start"))).catch(() => { });
      invoke<Record<string, Record<string, { name: string; secs: number }>>>("usage_history").then((h) => {
        const total: Record<string, number> = {};
        for (const day of Object.values(h)) for (const a of Object.values(day)) total[fold(a.name)] = (total[fold(a.name)] ?? 0) + a.secs;
        setUsed(total);
      }).catch(() => { });
    };
    load();
    const un = appWindow.onFocusChanged(({ payload }) => {
      if (!payload) return;
      setQuery(""); setAt(0); load();
      requestAnimationFrame(() => input.current?.focus());
    });
    return () => { un.then((f) => f()); };
  }, []);

  useEffect(() => {
    setAt(0);
    if (q.length < 3) { setClips([]); return; }
    let live = true;
    invoke<{ items: { id: number; kind: string; text: string }[] }>("clip_list", { query: query.trim(), filter: "" }).then((l) => live && setClips(l.items.slice(0, 4))).catch(() => { });
    return () => { live = false; };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ask = moneyQuestion(query);
    setMoney(null);
    if (!ask) return;
    let live = true;
    rates().then((r) => { if (live && r[ask.from] && r[ask.to]) setMoney({ q: query, value: (ask.n / r[ask.from]) * r[ask.to], to: ask.to }); }).catch(() => { });
    return () => { live = false; };
  }, [query]);

  const results = useMemo(() => {
    const out: Result[] = [];
    const copy = (key: string, text: string, hint: string, icon: ReactNode) => out.push({ key, title: text, hint, icon, run: () => invoke("copy_to_clipboard", { text: text.split(" ")[0] }) });
    const sum = calculate(query);
    if (sum !== null) copy("sum", plain(sum), "Enter: kopyala", <Calculator size={18} />);
    const unit = convertUnit(query);
    if (unit) copy("unit", `${plain(Math.round(unit.value * 1000) / 1000)} ${unit.unit}`, "Enter: kopyala", <ArrowRightLeft size={18} />);
    if (money && money.q === query) copy("money", `${plain(Math.round(money.value * 100) / 100)} ${money.to}`, "Güncel kur · Enter: kopyala", <ArrowRightLeft size={18} />);

    const habit = (a: App) => used[fold(a.name)] ?? 0;
    const found = q
      ? apps.map((a) => ({ a, s: score(a.name, q) })).filter((x): x is { a: App; s: number } => x.s !== null).sort((x, y) => x.s - y.s || habit(y.a) - habit(x.a) || x.a.name.length - y.a.name.length).map((x) => x.a)
      : [...apps].filter((a) => habit(a) > 0).sort((a, b) => habit(b) - habit(a));
    for (const a of found.slice(0, 6)) out.push({ key: `app:${a.path}:${a.args ?? ""}`, title: a.name, hint: "Uygulama", icon: <AppIcon path={a.path} name={a.name} size={24} />, run: () => invoke("open_app", { appName: a.path, args: a.args ?? null }) });

    for (const [name, words, icon, run] of TOOLS) if (q && score(`${name} ${words}`, q) !== null) out.push({ key: name, title: name, hint: "Nectar", icon, run });
    for (const c of clips) out.push({ key: `clip:${c.id}`, title: c.kind === "image" ? "Resim" : c.text.replace(/\s+/g, " ").slice(0, 90), hint: "Panodan yapıştır", icon: <ClipboardList size={18} />, run: () => invoke("clip_paste", { id: c.id, plain: false }) });

    if (q) {
      const url = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(query.trim()) && !/^[\d.,]+$/.test(query.trim());
      // A pasted screenshot link of one's own: offer to take it down.
      if (shareBase && query.trim().startsWith(`${shareBase}/`)) out.push({ key: "unshare", title: "Bu paylaşımı sil", hint: "Sunucudan kaldırır", icon: <Trash2 size={18} />, run: () => invoke("share_delete", { link: query.trim() }) });
      if (url) out.push({ key: "url", title: query.trim(), hint: "Siteyi aç", icon: <Globe size={18} />, run: () => openUrl(query.includes("://") ? query.trim() : `https://${query.trim()}`) });
      out.push({ key: "web", title: query.trim(), hint: "Google'da ara", icon: <Search size={18} />, run: () => openUrl(`https://www.google.com/search?q=${encodeURIComponent(query.trim())}`) });
    }
    return out;
  }, [query, q, apps, used, clips, money, shareBase]);

  const run = async (r: Result | undefined) => {
    if (!r) return;
    try { await r.run(); } catch (e) { console.error(e); }
    hide();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setAt((at + 1) % Math.max(1, results.length));
    else if (e.key === "ArrowUp") setAt((at + results.length - 1) % Math.max(1, results.length));
    else if (e.key === "Enter") run(results[at]);
    else if (e.key === "Escape") hide();
    else return;
    e.preventDefault();
  };

  return (
    <div className="cw qs" onKeyDown={onKey}>
      <div className="qs-head">
        <Search size={20} />
        <input ref={input} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Uygulama, hesap, “100 dolar”, “10 km mil”…" spellCheck={false} />
      </div>
      <div className="qs-list">
        {results.map((r, i) => (
          <button key={r.key} className={i === at ? "at" : ""} ref={i === at ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined} onMouseMove={() => i !== at && setAt(i)} onClick={() => run(r)}>
            <span className="qs-ic">{r.icon}</span><b>{r.title}</b><em>{r.hint}</em>
          </button>
        ))}
      </div>
    </div>
  );
}

function Root() {
  useEffect(() => initTheme(), []);
  useEffect(() => {
    appWindow.setEffects({ effects: [Effect.Acrylic], state: EffectState.Active, color: [10, 10, 15, 20] }).catch(() => { })
      .finally(() => { requestAnimationFrame(() => requestAnimationFrame(() => invoke("on_demand_window_ready").catch(() => { }))); });
  }, []);
  return <QuickSearch />;
}

createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Root /></StrictMode>);
