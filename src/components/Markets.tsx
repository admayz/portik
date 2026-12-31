import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Bell, ChevronLeft, Plus, Settings2, X } from "lucide-react";
import { percent, uiLanguage, uiLocale } from "../i18n";
import { parsePrice } from "../marketNumbers";
import { Head, useLive } from "../Widget";

type Item = { id: string; name: string };
type Alert = Item & { above: boolean; price: number };
type Config = { items: Item[]; alerts: Alert[] };
type Quote = { id: string; price: number; currency: "TRY" | "USD"; change: number | null };
type Coin = { id: string; name: string; symbol: string };

/** What can be added without searching. */
const READY: Item[] = [
  { id: "gold:gram", name: "Gram altın" },
  { id: "gold:oz", name: "Ons altın" },
  { id: "silver:gram", name: "Gram gümüş" },
  { id: "silver:oz", name: "Ons gümüş" },
  { id: "fx:USD", name: "USD / TRY" },
  { id: "fx:EUR", name: "EUR / TRY" },
  { id: "fx:GBP", name: "GBP / TRY" },
  { id: "fx:CHF", name: "CHF / TRY" },
];
const LIMIT = 12;
/** The alert card is written by the Rust side, which the on-screen translation does not reach. */
const ENGLISH: Record<string, string> = { "Gram altın": "Gold (gram)", "Ons altın": "Gold (ounce)", "Gram gümüş": "Silver (gram)", "Ons gümüş": "Silver (ounce)" };

function money(price: number, currency: Quote["currency"]): string {
  const digits = price < 1 ? 6 : price >= 10_000 ? 0 : 2;
  const n = price.toLocaleString(uiLocale(), { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits });
  return currency === "TRY" ? `${n} ₺` : `$${n}`;
}

export function Markets() {
  const [config, setConfig] = useState<Config | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [view, setView] = useState<"list" | "edit" | Item>("list");
  const [round, setRound] = useState(0);
  // An answer asked for before the last change must not bring the old list back.
  const version = useRef(0);

  useLive(() => {
    const asked = version.current;
    invoke<{ config: Config; quotes: Quote[] }>("markets_get").then((b) => {
      if (asked !== version.current) return;
      setConfig(b.config);
      // Nothing came back (offline): what was shown stays.
      setQuotes((old) => (b.quotes.length ? b.quotes : old));
    }).catch(() => { });
  }, 60_000, [round]);

  // An alert that rang, or another widget, changed the list: saving the old one would bring it back.
  useEffect(() => {
    const un = listen<{ key: string; value: string }>("settings-changed", (e) => {
      if (e.payload.key !== "portik-markets") return;
      version.current++;
      setConfig(JSON.parse(e.payload.value));
    });
    return () => { un.then((f) => f()); };
  }, []);

  const save = (next: Config) => {
    version.current++;
    setConfig(next);
    invoke("markets_save", { config: next }).then(() => setRound((r) => r + 1)).catch(() => { });
  };

  if (!config) return <div className="w-markets"><Head title="Piyasa" /><span className="w-tempty">Yükleniyor…</span></div>;
  const quote = (id: string) => quotes.find((q) => q.id === id);

  if (view === "edit") return <Edit config={config} save={save} back={() => setView("list")} />;
  if (view !== "list") return <AlertEdit item={view} quote={quote(view.id)} config={config} save={save} back={() => setView("list")} />;

  return (
    <div className="w-markets">
      <Head title="Piyasa" />
      <div className="w-mlist">
        {config.items.length === 0 && <span className="w-tempty">Liste boş</span>}
        {config.items.map((item) => {
          const q = quote(item.id);
          const change = q?.change ?? null;
          return (
            <button key={item.id} className="w-qrow" onClick={() => setView(item)} title="Fiyat uyarısı kur">
              <span>{item.name}{config.alerts.some((a) => a.id === item.id) && <Bell size={11} />}</span>
              <b>{q ? money(q.price, q.currency) : "—"}</b>
              <em className={change === null ? "" : change >= 0 ? "up" : "down"}>{change === null ? "" : `${change >= 0 ? "+" : "-"}${percent(Math.abs(change).toFixed(1))}`}</em>
            </button>
          );
        })}
      </div>
      <div className="w-mfoot">
        <span className="w-unote">Bilgi amaçlıdır, gecikmeli olabilir</span>
        <button onClick={() => setView("edit")} aria-label="Listeyi düzenle" title="Listeyi düzenle"><Settings2 size={13} /></button>
      </div>
    </div>
  );
}

const Back = ({ title, back }: { title: string; back: () => void }) => (
  <button className="w-mback" onClick={back}><ChevronLeft size={14} /><span>{title}</span></button>
);

function Edit({ config, save, back }: { config: Config; save: (c: Config) => void; back: () => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Coin[] | null>(null);
  const [busy, setBusy] = useState("");
  const full = config.items.length >= LIMIT;
  const has = (id: string) => config.items.some((i) => i.id === id);
  const add = (item: Item) => { if (!full && !has(item.id)) save({ ...config, items: [...config.items, item] }); };
  // Its alerts go with it: a row that is gone should not ring.
  const remove = (id: string) => save({ items: config.items.filter((i) => i.id !== id), alerts: config.alerts.filter((a) => a.id !== id) });
  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy("Aranıyor…");
    invoke<Coin[]>("markets_search", { query: text })
      .then((c) => { setFound(c); setBusy(c.length ? "" : "Sonuç yok"); })
      .catch(() => { setFound(null); setBusy("Aranamadı, biraz sonra dene"); });
  };
  return (
    <div className="w-markets">
      <Back title="Listeyi düzenle" back={back} />
      <div className="w-mlist">
        {config.items.map((i) => (
          <div key={i.id} className="w-mrow">
            <span>{i.name}</span>
            <button onClick={() => remove(i.id)} aria-label="Listeden çıkar" title="Listeden çıkar"><X size={12} /></button>
          </div>
        ))}
        {full ? <span className="w-unote">Liste dolu</span> : (
          <>
            <div className="w-mchips">
              {READY.filter((r) => !has(r.id)).map((r) => <button key={r.id} onClick={() => add(r)}><Plus size={11} /><span>{r.name}</span></button>)}
            </div>
            <form className="w-mform" onSubmit={search}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Coin ara" maxLength={40} />
              <button type="submit">Ara</button>
            </form>
            {busy && <span className="w-unote">{busy}</span>}
            {found?.filter((c) => !has(c.id)).map((c) => (
              <button key={c.id} className="w-mrow" onClick={() => add({ id: c.id, name: c.name })}>
                <span>{c.name} <em>{c.symbol}</em></span><Plus size={12} />
              </button>
            ))}
          </>
        )}
        <span className="w-unote">Veriler: xaus.com, ExchangeRate-API, CoinGecko</span>
      </div>
    </div>
  );
}

function AlertEdit({ item, quote, config, save, back }: { item: Item; quote?: Quote; config: Config; save: (c: Config) => void; back: () => void }) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const comma = uiLocale() === "tr-TR";
  const mine = config.alerts.filter((a) => a.id === item.id);
  const add = (above: boolean) => {
    const price = parsePrice(text, comma);
    setBad(price === null);
    if (price === null) return;
    save({ ...config, alerts: [...config.alerts.filter((a) => !(a.id === item.id && a.above === above)), { id: item.id, name: uiLanguage() === "tr" ? item.name : ENGLISH[item.name] ?? item.name, above, price }] });
    setText("");
  };
  const currency = quote?.currency ?? (item.id.endsWith(":oz") || item.id.startsWith("coin:") ? "USD" : "TRY");
  return (
    <div className="w-markets">
      <Back title={item.name} back={back} />
      <div className="w-mlist">
        {quote && <span className="w-unote">{`Şimdi: ${money(quote.price, quote.currency)}`}</span>}
        {mine.map((a) => (
          <div key={String(a.above)} className="w-mrow">
            <span>{a.above ? "Üstüne çıkınca" : "Altına inince"} <em>{money(a.price, currency)}</em></span>
            <button onClick={() => save({ ...config, alerts: config.alerts.filter((x) => x !== a) })} aria-label="Uyarıyı sil" title="Uyarıyı sil"><X size={12} /></button>
          </div>
        ))}
        <form className="w-mform" onSubmit={(e) => e.preventDefault()}>
          <input value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} placeholder={currency === "TRY" ? "Fiyat (₺)" : "Fiyat ($)"} inputMode="decimal" maxLength={20} />
        </form>
        <div className="w-mchips">
          <button onClick={() => add(true)}>Üstüne çıkınca</button>
          <button onClick={() => add(false)}>Altına inince</button>
        </div>
        {bad && <span className="w-unote">Geçerli bir fiyat yaz</span>}
        <span className="w-unote">Uyarı bir kez çalar</span>
      </div>
    </div>
  );
}
