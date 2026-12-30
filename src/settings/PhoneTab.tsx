/** Own buttons, Discord and Slack for the phone that is the desk panel. Each of the last two is connected through an app of the user's own, step by step. */
import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check } from "lucide-react";
import { Out } from "./AskModel";
import { PhoneDeck } from "./PhoneDeck";

/** The account's name, or null while it is not connected. */
type Status = Record<"discord" | "slack", string | null>;

// Everything here only reads.
const SLACK_APP = {
  display_information: { name: "Portik" },
  oauth_config: { scopes: { user: ["search:read", "users:read", "channels:read", "groups:read", "im:read", "mpim:read", "channels:history", "groups:history", "im:history", "mpim:history"] } },
  settings: { org_deploy_enabled: false, socket_mode_enabled: false, token_rotation_enabled: false },
};
const SLACK_NEW = "https://api.slack.com/apps?new_app=1&manifest_json=" + encodeURIComponent(JSON.stringify(SLACK_APP));

function Account({ id, name, onChange }: { id: keyof Status; name: string | null; onChange: () => Promise<void> }) {
  const [client, setClient] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const discord = id === "discord";

  const forget = () => invoke("chat_forget", { id }).then(onChange, (e) => setError(String(e)));
  const connect = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    await invoke("chat_connect", { id, client, secret }).then(() => { setClient(""); setSecret(""); return onChange(); }, (e) => setError(String(e)));
    setBusy(false);
  };

  return (
    <section className="ai-card">
      <h2>{discord ? "Discord" : "Slack"}</h2>
      <p>{discord ? "Telefonda bulunduğun ses kanalını ve konuşanları görürsün; mikrofonu ve sesi kapatır, kanala girer, kanaldan çıkarsın." : "Telefonda okunmamış mesajları ve senden bahsedilenleri görürsün. Mesaja dokununca bilgisayardaki Slack'te açılır."}</p>
      {name !== null ? (
        <div className="ai-ready"><Check size={15} /><span>Bağlı</span><code data-user-text>{name}</code><button type="button" onClick={() => void forget()}>Bağlantıyı kaldır</button></div>
      ) : (
        <form className="ai-steps" onSubmit={connect}>
          {discord ? (
            <ol>
              <li><span>Discord'un geliştirici sayfasını aç, giriş yap, “New Application”a bas ve ad olarak Portik yaz</span><Out to="https://discord.com/developers/applications">Sayfayı aç</Out></li>
              <li><span>Soldaki OAuth2 sayfasında “Add Redirect”e bas, şu adresi yaz ve kaydet:</span> <code data-user-text>http://127.0.0.1</code></li>
              <li><span>Aynı sayfadaki Client ID'yi kopyala. “Reset Secret”a bas ve çıkan Client Secret'ı da kopyala</span></li>
              <li><span>İkisini buraya yapıştır ve “Bağla”ya bas. Discord'un masaüstü uygulaması açık olmalı; orada çıkan pencerede izin ver</span></li>
            </ol>
          ) : (
            <ol>
              <li><span>Slack'te uygulama oluşturma sayfasını aç. İzinler hazır gelir: çalışma alanını seç, “Next”, sonra “Create” de</span><Out to={SLACK_NEW}>Sayfayı aç</Out></li>
              <li><span>“Install App” sayfasında uygulamayı çalışma alanına kur ve izin ver</span></li>
              <li><span>Çıkan “User OAuth Token”ı kopyala (xoxp- ile başlar) ve buraya yapıştır</span></li>
            </ol>
          )}
          <div className="ai-line">
            {discord && <input value={client} onChange={(e) => setClient(e.target.value)} placeholder="Client ID" aria-label="Client ID" autoComplete="off" spellCheck={false} />}
            <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={discord ? "Client Secret" : "User OAuth Token"} aria-label={discord ? "Client Secret" : "User OAuth Token"} autoComplete="off" />
            <button type="submit" className="ai-go" disabled={busy || !secret.trim() || (discord && !client.trim())}>{busy ? "Deneniyor…" : "Bağla"}</button>
          </div>
          {busy && discord && <p role="status">Discord'da açılan pencerede izin ver.</p>}
          <p>{discord ? "Anahtar bu bilgisayarda Windows'un kasasında durur, telefona gitmez." : "Bu anahtar Slack'te gördüğün her mesajı okuyabilir, hiçbir şey yazamaz. Bu bilgisayarda Windows'un kasasında durur, telefona gitmez. Bazı iş yerlerinde uygulamayı bir yöneticinin onaylaması gerekir."}</p>
        </form>
      )}
      {error && <p className="ai-error" role="alert">{error}</p>}
    </section>
  );
}

export function PhoneTab() {
  const [status, setStatus] = useState<Status | null>(null);
  const load = () => invoke<Status>("chat_status").then(setStatus, console.error);
  useEffect(() => { void load(); }, []);
  if (!status) return null;
  return (
    <div className="ask-page">
      <p>Buradakiler, masa paneli yaptığın telefonda birer sayfa olur. Telefonu bağlamak için çentikteki Denetim Merkezi'nde telefon düğmesine bas ve bağlanınca “Masa paneli yap” de.</p>
      <PhoneDeck />
      <Account id="discord" name={status.discord} onChange={load} />
      <Account id="slack" name={status.slack} onChange={load} />
    </div>
  );
}
