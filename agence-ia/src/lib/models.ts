import type { ProviderId } from "./types";

export interface ModelOption {
  id: string;
  label: string;
  /** USD par million de jetons [entrée, sortie] — indicatif */
  price?: [number, number];
  tier: "eco" | "standard" | "premium";
}

export interface ProviderInfo {
  id: ProviderId;
  /** Nom grand public du « cerveau » */
  label: string;
  company: string;
  envKey: string;
  color: string;
  defaultModel: string;
  /** Modèle rapide et économique (aiguillage, mémoire, résumés) */
  fastModel: string;
  /** Modèle le plus puissant (missions complexes) */
  topModel: string;
  models: ModelOption[];
  keyUrl: string;
  /** Points forts, pour le routeur et l'affichage */
  strengths: string;
}

/**
 * Prix indicatifs relevés sur llm-stats.com (décembre 2026), en USD par million de jetons.
 * À vérifier sur la page de prix de chaque fournisseur.
 */
export const PRICES_SOURCE = "llm-stats.com, décembre 2026";

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    id: "anthropic",
    label: "Claude",
    company: "Anthropic",
    envKey: "ANTHROPIC_API_KEY",
    color: "#D97757",
    defaultModel: "claude-sonnet-5-5",
    fastModel: "claude-haiku-5-5",
    topModel: "claude-opus-5-5",
    keyUrl: "https://console.anthropic.com/settings/keys",
    strengths: "rédaction, raisonnement, organisation, consignes longues",
    models: [
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — équilibré", price: [2, 10], tier: "standard" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5 — très puissant", price: [4, 20], tier: "premium" },
      { id: "claude-fable-5-2", label: "Claude Fable 5.2 — le plus puissant", price: [8, 40], tier: "premium" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 — rapide et économique", price: [0.1, 0.5], tier: "eco" },
    ],
  },
  openai: {
    id: "openai",
    label: "ChatGPT",
    company: "OpenAI",
    envKey: "OPENAI_API_KEY",
    color: "#10A37F",
    defaultModel: "gpt-6.2-sol",
    fastModel: "gpt-6-luna",
    topModel: "gpt-6.3-astra",
    keyUrl: "https://platform.openai.com/api-keys",
    strengths: "créativité, polyvalence, idées",
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol — équilibré", price: [2, 10], tier: "standard" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra — le plus puissant", price: [8, 40], tier: "premium" },
      { id: "gpt-6-luna", label: "GPT-6 Luna — rapide et économique", price: [0.1, 0.5], tier: "eco" },
      { id: "gpt-5.5", label: "GPT-5.5", price: [5, 30], tier: "premium" },
    ],
  },
  xai: {
    id: "xai",
    label: "Grok",
    company: "xAI",
    envKey: "XAI_API_KEY",
    color: "#1F2937",
    defaultModel: "grok-4.7",
    fastModel: "grok-4.20-non-reasoning",
    topModel: "grok-4.7",
    keyUrl: "https://console.x.ai",
    strengths: "ton direct, humour, culture internet, recherche sur X",
    models: [
      { id: "grok-4.7", label: "Grok 4.7 — le plus récent", price: [2, 6], tier: "standard" },
      { id: "grok-latest", label: "Grok (toujours la dernière version)", tier: "standard" },
      { id: "grok-4.20-non-reasoning", label: "Grok 4.20 — rapide", tier: "eco" },
    ],
  },
  google: {
    id: "google",
    label: "Gemini",
    company: "Google",
    envKey: "GOOGLE_GENERATIVE_AI_API_KEY",
    color: "#4285F4",
    defaultModel: "gemini-4-neon",
    fastModel: "gemini-3.8-flash",
    topModel: "gemini-4-carbon",
    keyUrl: "https://aistudio.google.com/app/apikey",
    strengths: "recherche Google, données, analyse de documents longs",
    models: [
      { id: "gemini-4-neon", label: "Gemini 4 Neon — équilibré", price: [3, 15], tier: "standard" },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon — très puissant", price: [4, 20], tier: "premium" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash — rapide et économique", price: [0.75, 3.75], tier: "eco" },
      { id: "gemini-pro-latest", label: "Gemini Pro (alias dernière version)", tier: "standard" },
    ],
  },
  perplexity: {
    id: "perplexity",
    label: "Perplexity",
    company: "Perplexity",
    envKey: "PERPLEXITY_API_KEY",
    color: "#20808D",
    defaultModel: "perplexity/sonar",
    fastModel: "perplexity/sonar",
    topModel: "perplexity/sonar",
    keyUrl: "https://www.perplexity.ai/account/api",
    strengths: "recherche web sourcée, veille, faits récents",
    models: [{ id: "perplexity/sonar", label: "Sonar — recherche web avec sources", tier: "standard" }],
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    company: "DeepSeek",
    envKey: "DEEPSEEK_API_KEY",
    color: "#4D6BFE",
    defaultModel: "deepseek-v4-pro",
    fastModel: "deepseek-v4-flash",
    topModel: "deepseek-v4-pro",
    keyUrl: "https://platform.deepseek.com/api_keys",
    strengths: "calcul, logique, code, très économique",
    models: [
      { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro — raisonnement", price: [1.3, 2.6], tier: "standard" },
      { id: "deepseek-v4-flash", label: "DeepSeek V4 Flash — très économique", price: [0.09, 0.18], tier: "eco" },
    ],
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local)",
    company: "Ollama",
    envKey: "OLLAMA_BASE_URL",
    color: "#111827",
    defaultModel: "llama3.3",
    fastModel: "llama3.3",
    topModel: "llama3.3",
    keyUrl: "https://ollama.com/download",
    strengths: "modèles sur ta propre machine, gratuit, données privées",
    models: [
      { id: "llama3.3", label: "Llama 3.3", price: [0, 0], tier: "eco" },
      { id: "qwen3", label: "Qwen 3", price: [0, 0], tier: "eco" },
      { id: "mistral", label: "Mistral", price: [0, 0], tier: "eco" },
    ],
  },
};

export const PROVIDER_ORDER: ProviderId[] = ["anthropic", "openai", "xai", "google", "perplexity", "deepseek", "ollama"];

export function modelLabel(provider: ProviderId, model?: string): string {
  const info = PROVIDERS[provider];
  const id = model || info.defaultModel;
  return info.models.find((m) => m.id === id)?.label.split(" — ")[0] ?? id;
}

/** Coût en USD d'un appel, ou null si le prix du modèle est inconnu. */
export function costOf(provider: ProviderId, model: string, inputTokens: number, outputTokens: number): number | null {
  const opt = PROVIDERS[provider]?.models.find((m) => m.id === model);
  if (!opt?.price) return provider === "ollama" ? 0 : null;
  return (inputTokens * opt.price[0] + outputTokens * opt.price[1]) / 1_000_000;
}

export function formatUsd(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  if (v === 0) return "0 $";
  if (v < 0.01) return "< 0,01 $";
  return `${v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
}
