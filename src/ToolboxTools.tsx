/** The toolbox's text and system tools. */
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open as pick } from "@tauri-apps/plugin-dialog";
import { uiLocale } from "./i18n";
import { attempt, In, Out, Problem, Row, Toggle, type Text } from "./devToolsUi";
import { caseForms, colorForms, diffLines, type Match } from "./textTools";

export function DiffTool({ value, set, other }: Text & { other: Text }) {
  const r = attempt(() => diffLines(value, other.value));
  const changed = r.out?.some((l) => l.mark !== " ");
  return <>
    <div className="dt-two"><In label="İlk metin" value={value} set={set} rows={8} /><In label="İkinci metin" value={other.value} set={other.set} rows={8} /></div>
    <Problem text={r.error} />
    {r.out && r.out.length > 0 && (changed
      ? <pre className="dt-diff">{r.out.map((l, i) => <div key={i} className={l.mark === "+" ? "add" : l.mark === "-" ? "del" : ""}>{l.mark} {l.text}</div>)}</pre>
      : <div className="dt-note">Fark yok</div>)}
  </>;
}

/** A pattern can take forever on the wrong text, so it runs where it can be stopped. */
function useMatches(pattern: string, flags: string, text: string) {
  const [r, setR] = useState<{ found?: Match[]; error?: string }>({});
  useEffect(() => {
    if (!pattern) return setR({});
    const worker = new Worker(new URL("./regexWorker.ts", import.meta.url), { type: "module" });
    const stop = setTimeout(() => { worker.terminate(); setR({ error: "Desen çok uzun sürdü" }); }, 1000);
    worker.onmessage = (e) => { clearTimeout(stop); setR(e.data); worker.terminate(); };
    worker.postMessage({ pattern, flags, text });
    return () => { clearTimeout(stop); worker.terminate(); };
  }, [pattern, flags, text]);
  return r;
}

export function RegexTool({ value, set }: Text) {
  const [flags, setFlags] = useState("g");
  const [text, setText] = useState("");
  const r = useMatches(value, flags, text);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [i, m] of (r.found ?? []).entries()) {
    if (!m.text) continue;
    parts.push(text.slice(at, m.at), <mark key={i}>{m.text}</mark>);
    at = m.at + m.text.length;
  }
  parts.push(text.slice(at));
  return <>
    <In label="Desen" value={value} set={set} placeholder="(\d+)-(\d+)" />
    <div className="dt-field"><div className="dt-head"><span>Bayraklar</span></div><input value={flags} onChange={(e) => setFlags(e.target.value)} placeholder="g i m s u" /></div>
    <div className="dt-field"><div className="dt-head"><span>Metin</span></div><textarea rows={6} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} /></div>
    <Problem text={r.error} />
    {r.found && (r.found.length
      ? <>
        <pre className="dt-diff">{parts}</pre>
        <Out label="Eşleşmeler" text={r.found.map((m) => (m.groups.length ? `${m.text}   [${m.groups.join(" | ")}]` : m.text)).join("\n")} rows={6} />
      </>
      : <div className="dt-note">Eşleşme yok</div>)}
  </>;
}

export function UrlTool({ value, set }: Text) {
  const decoded = attempt(() => decodeURIComponent(value));
  return <>
    <In label="Girdi" value={value} set={set} rows={5} />
    <Out label="Kodlanmış hali" text={attempt(() => encodeURIComponent(value)).out ?? ""} rows={4} />
    <Out label="Çözülmüş hali" text={decoded.out ?? ""} rows={4} />
  </>;
}

export function ColorTool({ value, set }: Text) {
  const c = colorForms(value);
  return <>
    <In label="Renk (hex, rgb ya da hsl)" value={value} set={set} placeholder="#0a84ff · rgb(10, 132, 255)" />
    <Problem text={value.trim() && !c ? "Renk okunamadı" : undefined} />
    <div className="dt-swatch" style={{ background: c?.hex ?? "transparent" }} />
    <Out label="HEX" text={c?.hex ?? ""} />
    <Out label="RGB" text={c?.rgb ?? ""} />
    <Out label="HSL" text={c?.hsl ?? ""} />
  </>;
}

export function CaseTool({ value, set }: Text) {
  const c = caseForms(value, uiLocale());
  return <>
    <In label="Metin" value={value} set={set} rows={4} />
    <Out label="BÜYÜK" text={c.upper} />
    <Out label="küçük" text={c.lower} />
    <Out label="Baş Harfler" text={c.title} />
    <Out label="camelCase" text={c.camel} />
    <Out label="snake_case" text={c.snake} />
    <Out label="kebab-case" text={c.kebab} />
  </>;
}

type Port = { port: number; pid: number; name: string; open: boolean };

export function PortTool() {
  const [ports, setPorts] = useState<Port[] | null>(null);
  const [query, setQuery] = useState("");
  const [sure, setSure] = useState("");
  const [error, setError] = useState<string>();
  const load = useCallback(() => invoke<Port[]>("port_list").then(setPorts).catch((e) => setError(String(e))), []);
  useEffect(() => { load(); }, [load]);
  const kill = (p: Port) => {
    const key = `${p.port}:${p.pid}`;
    if (sure !== key) return setSure(key);
    setSure("");
    setError(undefined);
    invoke("port_kill", { port: p.port, pid: p.pid }).then(() => setTimeout(load, 400), (e) => setError(String(e)));
  };
  const q = query.trim().toLowerCase();
  const shown = (ports ?? []).filter((p) => !q || String(p.port).startsWith(q) || p.name.toLowerCase().includes(q));
  return <>
    <In label="Port ya da program ara" value={query} set={setQuery} placeholder="3000 · node" />
    <Row><button className="dt-main" onClick={load}>Yenile</button></Row>
    <Problem text={error} />
    {shown.map((p) => (
      <div key={`${p.port}:${p.pid}`} className="dt-item">
        <b>{p.port}</b><span>{p.name || "?"} <em>PID {p.pid}</em></span><em>{p.open ? "Ağa açık" : "Yalnızca bu bilgisayar"}</em>
        <button className={sure === `${p.port}:${p.pid}` ? "sure" : ""} disabled={p.pid <= 4} onClick={() => kill(p)}>{sure === `${p.port}:${p.pid}` ? "Emin misin?" : "Kapat"}</button>
      </div>
    ))}
    {ports && !shown.length && <div className="dt-note">Dinleyen program yok</div>}
  </>;
}

type Holder = { pid: number; name: string; exe: string };

export function LockTool({ value, set }: Text) {
  const [r, setR] = useState<{ found?: Holder[]; error?: string }>({});
  const look = (path: string) => {
    if (!path.trim()) return;
    setR({});
    invoke<Holder[]>("file_holders", { path: path.trim().replace(/^"|"$/g, "") }).then((found) => setR({ found }), (e) => setR({ error: String(e) }));
  };
  useEffect(() => {
    const un = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
      if (payload.type === "drop" && payload.paths[0]) { set(payload.paths[0]); look(payload.paths[0]); }
    });
    return () => { un.then((f) => f()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (directory: boolean) => pick({ directory }).then((p) => { if (typeof p === "string") { set(p); look(p); } }).catch(() => { });
  return <>
    <In label="Dosya ya da klasör yolu" value={value} set={set} />
    <Row><button className="dt-main" onClick={() => look(value)}>Kim kullanıyor?</button><button className="dt-main" onClick={() => choose(false)}>Dosya seç</button><button className="dt-main" onClick={() => choose(true)}>Klasör seç</button></Row>
    <div className="dt-note">Sürükleyip bu pencereye de bırakabilirsin. Klasörlerde ilk 1000 dosyaya bakılır.</div>
    <Problem text={r.error} />
    {r.found?.map((h) => <div key={h.pid} className="dt-item"><b>{h.pid}</b><span>{h.name} <em>{h.exe}</em></span></div>)}
    {r.found && !r.found.length && <div className="dt-note">Kullanan program bulunamadı</div>}
  </>;
}

type Layouts = { name: string; windows: number; screens: number; auto: boolean }[];

export function LayoutTool() {
  const [layouts, setLayouts] = useState<Layouts | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ text?: string; error?: string }>({});
  const run = (command: string, args?: Record<string, unknown>) => invoke<Layouts>(command, args).then((l) => { setLayouts(l); setMsg({}); }, (e) => setMsg({ error: String(e) }));
  useEffect(() => { run("layout_list"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const apply = (n: string) => invoke<[number, number]>("layout_apply", { name: n }).then(([moved, all]) => setMsg({ text: `${moved} / ${all} pencere yerleştirildi` }), (e) => setMsg({ error: String(e) }));
  return <>
    <div className="dt-note">Açık programları kayıtlı yerlerine taşır; kapalı olanları açmaz.</div>
    <div className="dt-note">Kendiliğinden: kaydederken takılı olan ekranlar yeniden takılınca ve Portik açılınca pencereler yerine döner.</div>
    <In label="Düzen adı" value={name} set={setName} placeholder="Kod · Oyun" />
    <Row><button className="dt-main" disabled={!name.trim()} onClick={() => run("layout_save", { name })}>Şu anki pencereleri kaydet</button></Row>
    <Problem text={msg.error} />
    {msg.text && <div className="dt-note">{msg.text}</div>}
    {layouts?.map(({ name: n, windows, screens, auto }) => (
      <div key={n} className="dt-item">
        <span>{n}</span><em>{screens ? `${windows} pencere, ${screens} ekran` : `${windows} pencere`}</em>
        <Toggle label="Kendiliğinden" on={auto} set={(on) => run("layout_auto", { name: n, on })} />
        <button onClick={() => apply(n)}>Uygula</button><button onClick={() => run("layout_delete", { name: n })}>Sil</button>
      </div>
    ))}
    {layouts && !layouts.length && <div className="dt-note">Henüz kayıtlı düzen yok</div>}
  </>;
}
