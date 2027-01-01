/** Who answers questions, who translates, and the user's own sharing server. Each service is set up here, step by step. */
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, ExternalLink, Languages, MessageCircle } from "lucide-react";
import { Picker, type Choice } from "../components/Picker";
import { NAMES } from "../aiNames";

type Model = { id: string; name: string; images: boolean | null };
type Status = {
  ask: { provider: string; model: string } | null;
  translate: string;
  translate_model: string;
  ready: string[];
  custom_url: string | null;
  cloudflare: string | null;
};

type Service = { name: string; group: string; hint?: string; keys?: string; get?: string; steps?: string; note: string };
const FREE = "Ücretsiz başlanabilenler";
const PAID = "Bakiye yüklenenler";
const HERE = "Bu bilgisayarda çalışanlar";

/** In the order of the list. `hint`: beside the name there. `keys`: the page where the user makes a key.
 *  `get` and `steps`: for a program on this computer, where it comes from and what to do in it. `note`: what surprises people about it. */
const SERVICES: Record<string, Service> = {
  gemini: { name: NAMES.gemini, group: FREE, hint: "Google hesabı yeter", keys: "https://aistudio.google.com/apikey", note: "Google hesabı yeter; ücretsiz kullanım sınırı vardır." },
  groq: { name: NAMES.groq, group: FREE, hint: "Çok hızlı", keys: "https://console.groq.com/keys", note: "Açık modelleri çok hızlı çalıştırır. Ücretsiz planda günlük istek sayısı sınırlıdır." },
  mistral: { name: NAMES.mistral, group: FREE, hint: "Kart istemez", keys: "https://console.mistral.ai/api-keys", note: "Ücretsiz plan kart istemez, telefon doğrulaması ister. Bu planda yazdıkların modellerin eğitiminde kullanılabilir." },
  nvidia: { name: NAMES.nvidia, group: FREE, hint: "Deneme amaçlı", keys: "https://build.nvidia.com/settings/api-keys", note: "NVIDIA hesabıyla birçok şirketin açık modeli. Ücretsiz erişim deneme amaçlıdır, sınırı modele göre değişir." },
  openrouter: { name: NAMES.openrouter, group: PAID, hint: "Tek anahtarla hepsi", keys: "https://openrouter.ai/settings/keys", note: "Tek anahtarla bütün şirketlerin modelleri. Hesaba bakiye yüklenir, bazı modeller ücretsizdir." },
  openai: { name: NAMES.openai, group: PAID, keys: "https://platform.openai.com/api-keys", note: "ChatGPT Plus ya da Pro aboneliği burada geçmez: API ayrı bir hesaptır ve bakiye ister." },
  claude: { name: NAMES.claude, group: PAID, keys: "https://platform.claude.com/settings/keys", note: "Claude Pro ya da Max aboneliği burada geçmez: API ayrı bir hesaptır ve bakiye ister." },
  deepseek: { name: NAMES.deepseek, group: PAID, keys: "https://platform.deepseek.com/api_keys", note: "Hesaba bakiye yüklenir." },
  moonshot: { name: NAMES.moonshot, group: PAID, keys: "https://platform.kimi.ai/console/api-keys", note: "Hesaba bakiye yüklenir. Anahtar platform.kimi.ai'den alınmalı; platform.kimi.com'un anahtarı burada geçmez." },
  minimax: { name: NAMES.minimax, group: PAID, keys: "https://platform.minimax.io/user-center/basic-information/interface-key", note: "Hesaba bakiye yüklenir." },
  zai: { name: NAMES.zai, group: PAID, hint: "Ücretsiz modeli de var", keys: "https://z.ai/manage-apikey/apikey-list", note: "Hesaba bakiye yüklenir; GLM-4.7-Flash modeli ücretsizdir. GLM Coding Plan aboneliği burada geçmez." },
  ollama: { name: NAMES.ollama, group: HERE, hint: "Anahtarsız, ücretsiz", get: "https://ollama.com/download", steps: "Ollama'yı aç ve bir model indir", note: "Model bu bilgisayarda çalışır: anahtar istemez, ücretsizdir ve yazdıkların dışarı çıkmaz. Güçlü bir bilgisayar ister." },
  lmstudio: { name: NAMES.lmstudio, group: HERE, hint: "Anahtarsız, ücretsiz", get: "https://lmstudio.ai/download", steps: "Bir model indir, sonra Developer sayfasında “Start server”ı aç", note: "Model bu bilgisayarda çalışır: anahtar istemez, ücretsizdir ve yazdıkların dışarı çıkmaz. Güçlü bir bilgisayar ister." },
  opencode: { name: NAMES.opencode, group: HERE, hint: "Kendi anahtarlarıyla", note: "Bilgisayarındaki OpenCode programı cevaplar; anahtarları kendisi tutar." },
  custom: { name: NAMES.custom, group: "Listede olmayanlar", hint: "Adresini yazarsın", note: "OpenAI biçimini konuşan her hizmet ya da ev ağındaki bir model olur." },
};
/** Only translates, so it is not among the ones that answer. */
const DEEPL: Service = { name: "DeepL", group: "Çeviri hizmeti", hint: "Yalnız çeviri", keys: "https://www.deepl.com/your-account/keys", note: "Yalnız çeviri yapar. Ücretsiz API planına artık yeni kayıt alınmıyor; eski ücretsiz anahtarın varsa çalışır. Yeni hesapta Developer planının 1.000.000 harflik denemesi var." };
const service = (id: string): Service | undefined => (id === "deepl" ? DEEPL : SERVICES[id]);
const choice = ([value, s]: [string, Service]): Choice => ({ value, label: s.name, hint: s.hint, group: s.group });
const PROVIDERS = Object.entries(SERVICES).map(choice);
const TRANSLATORS: Choice[] = [{ value: "ask", label: "Sor ile aynı" }, { value: "cloudflare", label: "Cloudflare sunucum", hint: "Türkçe ve İngilizce" }, choice(["deepl", DEEPL]), ...PROVIDERS];

const CF_TOKEN = `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent(JSON.stringify([
  { key: "workers_scripts", type: "edit" }, { key: "workers_r2", type: "edit" }, { key: "account_settings", type: "read" },
]))}&accountId=*&zoneId=all&name=Portik`;

/** Failures point to this page for the other windows; here that part is left out. */
const why = (e: unknown) => String(e).replace(" Ayarlar › Sor ve çeviri", "");
const save = (key: string, value: string) => invoke("save_setting", { key, value });

export function Out({ to, children }: { to: string; children: ReactNode }) {
  return <button type="button" className="ai-out" onClick={() => openUrl(to).catch(console.error)}>{children}<ExternalLink size={13} /></button>;
}

/** The steps to a key, or the word that it is there. */
function Key({ id, status, onChange }: { id: string; status: Status; onChange: (models?: Model[]) => Promise<void> }) {
  const chosen = service(id);
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!chosen) return null;

  if (id === "opencode") {
    return status.ready.includes(id) ? <p>{chosen.note}</p> : (
      <div className="ai-steps">
        <p>OpenCode bu bilgisayarda bulunamadı. Kurmak istemiyorsan listeden başka birini seç; onlar için program gerekmez.</p>
        <Out to="https://opencode.ai">OpenCode'u indir</Out>
      </div>
    );
  }
  if (status.ready.includes(id)) {
    return (
      <div className="ai-ready">
        <Check size={15} /><span>{chosen.get ? "Bağlı" : "Anahtar kayıtlı"}</span>
        {id === "custom" && <code>{status.custom_url}</code>}
        <button type="button" onClick={() => invoke("ai_forget", { provider: id }).then(() => onChange(), (e) => setError(why(e)))}>{chosen.get ? "Bağlantıyı kaldır" : "Anahtarı sil"}</button>
        {error && <p className="ai-error">{error}</p>}
      </div>
    );
  }
  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    // An accepted key doesn't stay in the field, where it would still be after "Anahtarı sil".
    await invoke<Model[]>("ai_connect", { provider: id, key, url }).then((models) => { setKey(""); return onChange(models); }, (e) => setError(why(e)));
    setBusy(false);
  };
  return (
    <form className="ai-steps" onSubmit={connect}>
      <p>{chosen.note}</p>
      {chosen.get ? (
        <ol>
          <li><span>Programı indir ve kur. Kuruluysa bu adımı geç.</span><Out to={chosen.get}>İndir</Out></li>
          <li><span>{chosen.steps}</span></li>
          <li><span>“Bağla”ya bas</span></li>
        </ol>
      ) : chosen.keys ? (
        <ol>
          <li><span>Anahtar sayfasını aç ve giriş yap</span><Out to={chosen.keys}>Sayfayı aç</Out></li>
          <li><span>Yeni bir anahtar oluştur ve kopyala</span></li>
          <li><span>Buraya yapıştır</span></li>
        </ol>
      ) : <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Adres, örneğin http://localhost:11434/v1" aria-label="Adres" spellCheck={false} />}
      <div className="ai-line">
        {!chosen.get && <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={chosen.keys ? "API anahtarı" : "API anahtarı (istemiyorsa boş bırak)"} aria-label="API anahtarı" autoComplete="off" />}
        <button type="submit" className="ai-go" disabled={busy || !(chosen.get || (chosen.keys ? key : url).trim())}>{busy ? "Deneniyor…" : "Bağla"}</button>
      </div>
      {error && <p className="ai-error" role="alert">{error}</p>}
    </form>
  );
}

function ModelPicker({ id, value, onPick }: { id: string; value: string; onPick: (model: string) => void }) {
  const [models, setModels] = useState<Model[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let gone = false;
    setModels([]);
    setError("");
    invoke<Model[]>("ai_models", { provider: id }).then((m) => { if (!gone) setModels(m); }, (e) => { if (!gone) setError(why(e)); });
    return () => { gone = true; };
  }, [id]);
  const choices = models.map((m) => ({ value: m.id, label: m.name }));
  if (!choices.some((c) => c.value === value)) choices.unshift({ value, label: value || "Model seç" });
  return (
    <>
      <label>Model</label>
      <div className="ask-model"><Picker fixed label="Model" value={value} choices={choices} onChange={(v) => v && onPick(v)} /></div>
      {error && <p className="ai-error">{error}</p>}
    </>
  );
}

/** The user's own server for links, put together over Cloudflare's API with a token that is used once. */
function Server({ status, onChange }: { status: Status; onChange: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const run = async (account: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await invoke<{ accounts: { id: string; name: string }[]; url: string; open: boolean }>("cloudflare_setup", { token, account });
      setAccounts(r.accounts);
      if (r.url) {
        setToken("");
        setOpen(false);
        setDone(r.open ? "Hazır. Ekran görüntüsünde ve panoda “Bağlantı al” artık çalışır." : "Kuruldu. Yeni adresin açılması birkaç dakika sürebilir.");
        await onChange();
      }
    } catch (e) {
      setError(why(e));
    }
    setBusy(false);
  };

  return (
    <section className="ai-card">
      <h2>Paylaşım sunucun (Cloudflare)</h2>
      <p>Ekran görüntüsü ve dosyalara bağlantı almak içindir. Dosyalar senin Cloudflare hesabında durur; Sor ve çeviri bunsuz da çalışır.</p>
      {status.cloudflare && <div className="ai-ready"><Check size={15} /><span>Kurulu</span><code>{status.cloudflare}</code>{!open && <button type="button" onClick={() => { setDone(""); setOpen(true); }}>Yeniden kur</button>}</div>}
      {done && <p role="status">{done}</p>}
      {!status.cloudflare && !open && <button type="button" className="ai-go" onClick={() => setOpen(true)}>Kurulumu başlat</button>}
      {open && (
        <form className="ai-steps" onSubmit={(e) => { e.preventDefault(); run(""); }}>
          <ol>
            <li><span>Ücretsiz bir Cloudflare hesabı aç. Hesabın varsa bu adımı geç.</span><Out to="https://dash.cloudflare.com/sign-up">Hesap aç</Out></li>
            <li><span>R2 depolamayı etkinleştir. Kart ister; ayda 10 GB'a kadar depolama ücretsizdir.</span><Out to="https://dash.cloudflare.com/?to=/:account/r2/overview">R2'yi aç</Out></li>
            <li><span>Anahtar oluştur. İzinler hazır gelir: “Continue to summary”, sonra “Create Token” de ve çıkan anahtarı kopyala.</span><Out to={CF_TOKEN}>Anahtar oluştur</Out></li>
            <li><span>Buraya yapıştır; gerisini Portik kurar.</span></li>
          </ol>
          <div className="ai-line">
            <input type="password" value={token} onChange={(e) => { setToken(e.target.value); setAccounts([]); }} placeholder="Cloudflare anahtarı" aria-label="Cloudflare anahtarı" autoComplete="off" />
            <button type="submit" className="ai-go" disabled={busy || !token.trim()}>{busy ? "Kuruluyor…" : "Kur"}</button>
          </div>
          {busy && <p role="status">Bir iki dakika sürebilir, pencereyi kapatma.</p>}
          {accounts.length > 0 && !busy && <div className="ai-accounts"><span>Hangi hesaba kurulsun?</span>{accounts.map((a) => <button type="button" key={a.id} data-user-text onClick={() => run(a.id)}>{a.name}</button>)}</div>}
          {error && <p className="ai-error" role="alert">{error}</p>}
          <p>Anahtar yalnız kurulumda kullanılır, kaydedilmez; sonra Cloudflare'den silebilirsin. Aynı sunucuyu başka bir bilgisayarda kurduysan orada da yeniden kurman gerekir.</p>
        </form>
      )}
    </section>
  );
}

export function AskModel() {
  const [status, setStatus] = useState<Status | null>(null);
  // Chosen in a list but without a key yet: nothing changes for Sor or Çeviri until the key is accepted.
  const [asking, setAsking] = useState<string | null>(null);
  const [translating, setTranslating] = useState<string | null>(null);
  const load = () => invoke<Status>("ai_status").then(setStatus, console.error);
  useEffect(() => { load(); }, []);
  if (!status) return null;

  const provider = asking ?? status.ask?.provider ?? "";
  const translator = translating ?? status.translate;

  const pickAsk = async (id: string) => {
    if (!status.ready.includes(id)) return setAsking(id);
    await save("portik-ask-provider", id);
    await load();
    setAsking(null);
  };
  const pickTranslate = async (id: string) => {
    if (service(id) && !status.ready.includes(id)) return setTranslating(id);
    await save("portik-translate-provider", id);
    await load();
    setTranslating(null);
  };
  const modelKey = (kind: "ask" | "translate", id: string) => (kind === "ask" && id === "opencode" ? "portik-ask-model" : `portik-${kind}-model-${id}`);
  const pickModel = async (kind: "ask" | "translate", id: string, model: string) => {
    if (modelKey(kind, id) === "portik-ask-model") localStorage.setItem("portik-ask-model", model);
    await save(modelKey(kind, id), model);
    await load();
  };
  /** A key was accepted (with its models) or removed. */
  const keyed = (kind: "ask" | "translate", id: string) => async (models?: Model[]) => {
    if (models) {
      // Only these have no model of their own to start with; NVIDIA's first one has just answered.
      if ((id === "custom" || id === "nvidia" || service(id)?.get) && models[0]) for (const k of ["ask", "translate"] as const) await save(modelKey(k, id), models[0].id);
      await save(`portik-${kind}-provider`, id);
      setAsking((a) => (a === id ? null : a));
      setTranslating((t) => (t === id ? null : t));
    }
    await load();
  };

  return (
    <div className="ask-page">
      <section className="ai-card">
        <h2>Sor</h2>
        <label>Kim cevaplasın</label>
        <div className="ask-model"><Picker fixed label="Kim cevaplasın" value={provider} choices={provider ? PROVIDERS : [{ value: "", label: "Bir yapay zeka seç" }, ...PROVIDERS]} onChange={(v) => v && pickAsk(v)} /></div>
        <Key key={provider} id={provider} status={status} onChange={keyed("ask", provider)} />
        {!asking && status.ask && status.ready.includes(provider) && <ModelPicker id={provider} value={status.ask.model} onPick={(m) => pickModel("ask", provider, m)} />}
        <div className="ask-actions"><button style={{ ["--tool" as string]: "#818cf8" }} onClick={() => void invoke("notch_ask", { tab: "ask" })}><MessageCircle size={15} />Sor'u aç</button></div>
      </section>

      <section className="ai-card">
        <h2>Çeviri</h2>
        <label>Kim çevirsin</label>
        <div className="ask-model"><Picker fixed label="Kim çevirsin" value={translator} choices={TRANSLATORS} onChange={pickTranslate} /></div>
        {translator === "ask" && <p>Sor bölümünde seçtiğin yapay zeka ve model çevirir.</p>}
        {translator === "cloudflare" && <p>{status.cloudflare ? "Türkçe ve İngilizceyi kendi sunucun çevirir; diğer dilleri Sor'daki yapay zeka." : "Sunucun daha kurulu değil: aşağıdan kur ya da başka birini seç."}</p>}
        <Key key={translator} id={translator} status={status} onChange={keyed("translate", translator)} />
        {!translating && SERVICES[translator] && status.ready.includes(translator) && <ModelPicker id={translator} value={status.translate_model} onPick={(m) => pickModel("translate", translator, m)} />}
        <div className="ask-actions"><button style={{ ["--tool" as string]: "#fb923c" }} onClick={() => void invoke("notch_ask", { tab: "translate" })}><Languages size={15} />Çeviriyi aç</button></div>
      </section>

      <Server status={status} onChange={load} />
      <p>Anahtarlar bu bilgisayarda, Windows'un kimlik kasasında durur ve yalnız kendi hizmetine gönderilir. Kullanım ücretini o hizmet senden alır.</p>
    </div>
  );
}
