/** Which of OpenCode's models answers in the notch (questions and typed translation). */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Bot } from "lucide-react";
import { Picker } from "../components/Picker";
import { SettingRow } from "./SettingRow";
import { SettingSection } from "./SettingSection";

const DEFAULT = "openrouter/deepseek/deepseek-v4.1-flash";

export function AskModel() {
  const [model, setModel] = useState(() => localStorage.getItem("nectar-ask-model") || DEFAULT);
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => { invoke<string[]>("ask_models").then(setModels, () => { }); }, []);
  return (
    <SettingSection id="ask-model" title="Sor ve çeviri">
      <SettingRow icon={Bot} label="Model">
        <div style={{ width: 320, display: "flex" }}>
          <Picker fixed label="Model" value={model} choices={(models.length ? models : [model]).map((m) => ({ value: m, label: m }))}
            onChange={(v) => { setModel(v); localStorage.setItem("nectar-ask-model", v); }} />
        </div>
      </SettingRow>
    </SettingSection>
  );
}
