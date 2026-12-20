import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createXai } from "@ai-sdk/xai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createPerplexity } from "@ai-sdk/perplexity";
import { createDeepSeek } from "@ai-sdk/deepseek";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel, ToolSet } from "ai";
import { PROVIDERS, PROVIDER_ORDER } from "../models";
import type { ProviderId } from "../types";

const ENV_MODEL: Record<ProviderId, string> = {
  anthropic: "MODEL_ANTHROPIC",
  openai: "MODEL_OPENAI",
  xai: "MODEL_XAI",
  google: "MODEL_GOOGLE",
  perplexity: "MODEL_PERPLEXITY",
  deepseek: "MODEL_DEEPSEEK",
  ollama: "OLLAMA_MODEL",
};

export function isDemo(): boolean {
  return process.env.DEMO_MODE === "1" || process.env.DEMO_MODE === "true";
}

function key(provider: ProviderId): string | undefined {
  return process.env[PROVIDERS[provider].envKey]?.trim() || undefined;
}

export function hasKey(provider: ProviderId): boolean {
  return Boolean(key(provider));
}

export function providerStatus(): Record<ProviderId, boolean> {
  return Object.fromEntries(PROVIDER_ORDER.map((p) => [p, hasKey(p)])) as Record<ProviderId, boolean>;
}

export function defaultModel(provider: ProviderId): string {
  return process.env[ENV_MODEL[provider]]?.trim() || PROVIDERS[provider].defaultModel;
}

export function defaultModels(): Record<ProviderId, string> {
  return Object.fromEntries(PROVIDER_ORDER.map((p) => [p, defaultModel(p)])) as Record<ProviderId, string>;
}

function ollama() {
  const base = (key("ollama") ?? "http://localhost:11434").replace(/\/+$/, "");
  return createOpenAICompatible({
    name: "ollama",
    baseURL: base.endsWith("/v1") ? base : `${base}/v1`,
    apiKey: process.env.OLLAMA_API_KEY?.trim() || undefined,
  });
}

export function getModel(provider: ProviderId, modelId?: string): { model: LanguageModel; id: string } {
  const id = modelId?.trim() || defaultModel(provider);
  const apiKey = key(provider);
  switch (provider) {
    case "anthropic":
      return { model: createAnthropic({ apiKey })(id), id };
    case "openai":
      return { model: createOpenAI({ apiKey })(id), id };
    case "xai":
      return { model: createXai({ apiKey })(id), id };
    case "google":
      return { model: createGoogleGenerativeAI({ apiKey })(id), id };
    case "perplexity":
      return { model: createPerplexity({ apiKey })(id), id };
    case "deepseek":
      return { model: createDeepSeek({ apiKey })(id), id };
    case "ollama":
      return { model: ollama()(id), id };
  }
}

/** Ordre de préférence des remplaçants quand le cerveau d'un salarié n'est pas branché. */
const SUBSTITUTE_ORDER: ProviderId[] = ["anthropic", "openai", "google", "xai", "deepseek", "perplexity", "ollama"];

/** Choisit un remplaçant du même niveau (éco / standard / premium) parmi les cerveaux disponibles. */
export function pickSubstitute(provider: ProviderId, model?: string): { provider: ProviderId; model: string } | null {
  const tier = PROVIDERS[provider].models.find((m) => m.id === (model || PROVIDERS[provider].defaultModel))?.tier ?? "standard";
  for (const p of SUBSTITUTE_ORDER) {
    if (p === provider || !hasKey(p)) continue;
    const info = PROVIDERS[p];
    const m = tier === "premium" ? info.topModel : tier === "eco" ? info.fastModel : defaultModel(p);
    return { provider: p, model: m };
  }
  return null;
}

/** Ordre de préférence pour les petites tâches internes : le moins cher d'abord. */
const FAST_ORDER: ProviderId[] = ["anthropic", "openai", "google", "deepseek", "xai", "ollama"];

/** Le modèle rapide du premier cerveau disponible (aiguillage, mémoire, résumés). */
export function getFastModel(): { model: LanguageModel; id: string; provider: ProviderId } | null {
  for (const p of FAST_ORDER) {
    if (hasKey(p)) {
      const { model, id } = getModel(p, PROVIDERS[p].fastModel);
      return { model, id, provider: p };
    }
  }
  return null;
}

/** La recherche web « maison » de chaque cerveau (exécutée chez le fournisseur). */
export function webSearchTools(provider: ProviderId): ToolSet | undefined {
  const apiKey = key(provider);
  switch (provider) {
    case "anthropic":
      return { web_search: createAnthropic({ apiKey }).tools.webSearch_20260318({ maxUses: 4 }) } as ToolSet;
    case "openai":
      return { web_search: createOpenAI({ apiKey }).tools.webSearch({}) } as ToolSet;
    case "xai": {
      const x = createXai({ apiKey });
      return { web_search: x.tools.webSearch({}), x_search: x.tools.xSearch({}) } as ToolSet;
    }
    case "google":
      return { google_search: createGoogleGenerativeAI({ apiKey }).tools.googleSearch({}) } as ToolSet;
    default:
      // Perplexity cherche déjà sur le web à chaque réponse ; DeepSeek et Ollama n'ont pas de recherche intégrée.
      return undefined;
  }
}

/** Connecteurs externes : vrais seulement si leurs identifiants existent côté serveur. */
export function connectorStatus(): Record<string, boolean> {
  const has = (...names: string[]) => names.every((n) => Boolean(process.env[n]?.trim()));
  return {
    notion: has("NOTION_TOKEN"),
    shopify: has("SHOPIFY_STORE_DOMAIN", "SHOPIFY_ADMIN_TOKEN"),
    github: has("GITHUB_TOKEN"),
    netlify: has("NETLIFY_TOKEN"),
    vercel: has("VERCEL_TOKEN"),
    stripe: has("STRIPE_SECRET_KEY"),
    wordpress: has("WORDPRESS_URL", "WORDPRESS_APP_PASSWORD"),
    google: has("GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"),
    metricool: has("METRICOOL_TOKEN"),
    canva: has("CANVA_CLIENT_ID", "CANVA_CLIENT_SECRET"),
    meta: has("META_APP_ID", "META_APP_SECRET"),
    tiktok: has("TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"),
    linkedin: has("LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"),
    dropbox: has("DROPBOX_TOKEN"),
  };
}
