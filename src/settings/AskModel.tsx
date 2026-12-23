/** Which of OpenCode's models answers in the notch (questions and typed translation). */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Languages, MessageCircle } from "lucide-react";
import { Picker } from "../components/Picker";

const DEFAULT = "openrouter/deepseek/deepseek-v4.1-flash";

export function AskModel() {
  const [model, setModel] = useState(() => localStorage.getItem("portik-ask-model") || DEFAULT);
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => { invoke<string[]>("ask_models").then(setModels, () => { }); }, []);
  return (
    <div className="ask-page">
      <label>Model</label>
      <div className="ask-model">
        <Picker fixed label="Model" value={model} choices={(models.length ? models : [model]).map((m) => ({ value: m, label: m }))}
          onChange={(v) => { setModel(v); localStorage.setItem("portik-ask-model", v); invoke("save_setting", { key: "portik-ask-model", value: v }).catch(console.error); }} />
      </div>
      <p>Cevabı bilgisayarındaki OpenCode verir; Portik'te anahtar durmaz.</p>
      <div className="ask-actions">
        <button style={{ ["--tool" as string]: "#818cf8" }} onClick={() => void invoke("notch_ask", { tab: "ask" })}><MessageCircle size={15} />Sor'u aç</button>
        <button style={{ ["--tool" as string]: "#fb923c" }} onClick={() => void invoke("notch_ask", { tab: "translate" })}><Languages size={15} />Çeviriyi aç</button>
      </div>
    </div>
  );
}
