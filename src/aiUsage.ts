/** What the usage widget and the usage window show about each AI service: ai_usage.rs and claude_usage.rs. */
import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { percent, uiLocale } from "./i18n";

export type Service = { id: string; tokens: number; requests: number };
export type Meter = { kind: "characters" | "free" | "requests" | "budget"; model: string | null; used: number; limit: number | null; resets_at_ms: number | null };
export type Account = { reports: boolean; balance: { amount: number; currency: string }[]; spent_today: number | null; spent_month: number | null; meters: Meter[]; error: string | null };
export type Lim = { used_pct: number; resets_at_ms: number | null };
export type Limits = { five_hour: Lim | null; seven_day: Lim | null; seven_day_opus: Lim | null; seven_day_sonnet: Lim | null; plan: string | null; error: string | null };
export type Win = { input: number; output: number; cache_read: number; messages: number };
export type Usage = { last_5h: Win; last_24h: Win; per_hour_5h: number };

export const CLAUDE_CODE = "claude-code";

/** Name, and the page where the service itself shows what was used. */
const SERVICES: Record<string, [string, string?]> = {
  [CLAUDE_CODE]: ["Claude Code"],
  openrouter: ["OpenRouter", "https://openrouter.ai/activity"],
  gemini: ["Gemini", "https://aistudio.google.com/usage"],
  openai: ["ChatGPT (OpenAI)", "https://platform.openai.com/usage"],
  claude: ["Claude API", "https://platform.claude.com/usage"],
  groq: ["Groq", "https://console.groq.com/dashboard/usage"],
  mistral: ["Mistral", "https://console.mistral.ai/usage"],
  nvidia: ["NVIDIA", "https://build.nvidia.com"],
  deepseek: ["DeepSeek", "https://platform.deepseek.com/usage"],
  moonshot: ["Kimi (Moonshot AI)", "https://platform.kimi.ai/console"],
  minimax: ["MiniMax", "https://platform.minimax.io"],
  zai: ["GLM (Z.ai)", "https://z.ai/manage-apikey/billing"],
  ollama: ["Ollama"],
  lmstudio: ["LM Studio"],
  deepl: ["DeepL", "https://www.deepl.com/your-account/usage"],
  opencode: ["OpenCode"],
  custom: ["Başka bir hizmet"],
};
export const serviceName = (id: string) => SERVICES[id]?.[0] ?? id;
export const servicePage = (id: string) => SERVICES[id]?.[1];

export const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
export const money = (amount: number, currency: string) => new Intl.NumberFormat(uiLocale(), { style: "currency", currency }).format(amount);
const count = (n: number) => Math.round(n).toLocaleString(uiLocale());

/** "2 sa 14 dk", "3 g 4 sa": time left until a reset. */
export function until(ms: number, now: number) {
  const m = Math.max(0, Math.round((ms - now) / 60000));
  if (m >= 1440) return `${Math.floor(m / 1440)} g ${Math.floor((m % 1440) / 60)} sa`;
  if (m >= 60) return `${Math.floor(m / 60)} sa ${m % 60} dk`;
  return `${m} dk`;
}

export const METER: Record<Meter["kind"], string> = { characters: "Karakter", free: "Ücretsiz modeller, bugün", requests: "Günlük istek", budget: "Anahtar sınırı" };

/** How full a meter is (0-100, or null without a limit) and its figures. */
export function reading(m: Meter): { pct: number | null; text: string } {
  const value = (n: number) => (m.kind === "budget" ? money(n, "USD") : count(n));
  if (m.limit === null || m.limit <= 0) return { pct: null, text: value(m.used) };
  const pct = Math.min(100, Math.max(0, (m.used / m.limit) * 100));
  return { pct, text: `${value(m.used)} / ${value(m.limit)} · ${percent(Math.round(pct))}` };
}

/** Why a service shows no limit, or nothing when it shows one. */
export function silence(id: string, account: Account | undefined): string | null {
  if (!account || account.error) return null;
  if (id === "ollama" || id === "lmstudio") return "Bu bilgisayarda çalışır, sınırı yok";
  if (id === "opencode") return "OpenCode kendi anahtarlarını kullanır";
  if (!account.reports) return "Kalan kullanımı anahtara bildirmiyor";
  if (account.balance.length || account.meters.length || account.spent_month !== null) return null;
  return id === "groq" ? "Günlük sınır, Portik'ten bir istek geçince görünür" : "Henüz bilgi yok";
}

/** Everything both screens show. `load(true)` asks the services again instead of taking the last answer. */
export function useAiUsage() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [accounts, setAccounts] = useState<Record<string, Account>>({});
  const [limits, setLimits] = useState<Limits | null>(null);
  const [local, setLocal] = useState<Usage | null>(null);
  const load = useCallback((fresh = false) => {
    invoke<Service[]>("usage_services").then((list) => {
      setServices(list);
      for (const { id } of list) {
        if (id === CLAUDE_CODE) {
          invoke<Limits>("claude_limits").then(setLimits).catch(() => { });
          invoke<Usage>("claude_usage").then(setLocal).catch(() => { });
        } else {
          // One by one: a slow service does not hold up the others.
          invoke<Account>("usage_account", { provider: id, fresh }).then((a) => setAccounts((all) => ({ ...all, [id]: a }))).catch(() => { });
        }
      }
    }).catch(() => { });
  }, []);
  return { services, accounts, limits, local, load };
}
