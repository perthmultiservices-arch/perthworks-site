import "server-only";
import { costOf, PROVIDERS } from "../models";
import type { ProviderId, UsageReport } from "../types";
import { audit } from "./audit";
import { kvGet, kvIncrFloat, kvSet } from "./kv";

/**
 * Garde-fous côté serveur, valables même si le navigateur est trafiqué ou bogué :
 * 1. arrêt d'urgence global (partagé entre tous les appareils) ;
 * 2. plafonds de dépense du serveur, jour et mois (UTC), calculés avec les jetons réels.
 * Les budgets fins (entreprise, salarié, réunion) restent vérifiés dans l'appli ;
 * ceux-ci sont la dernière barrière.
 */

export const HALT_KEY = "agence:halted";
const dayKey = (d = new Date()) => `agence:spend:day:${d.toISOString().slice(0, 10)}`;
const monthKey = (d = new Date()) => `agence:spend:month:${d.toISOString().slice(0, 7)}`;

/** Valeurs par défaut prudentes, modifiables dans les variables d'environnement (0 = pas de limite). */
export const DEFAULT_DAILY_CAP = 25;
export const DEFAULT_MONTHLY_CAP = 300;

function envCap(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function serverCaps() {
  return {
    daily: envCap("SERVER_DAILY_CAP_USD", DEFAULT_DAILY_CAP),
    monthly: envCap("SERVER_MONTHLY_CAP_USD", DEFAULT_MONTHLY_CAP),
  };
}

export interface HaltState {
  on: boolean;
  at?: number;
}

export async function getHalt(): Promise<HaltState> {
  return (await kvGet<HaltState>(HALT_KEY)) ?? { on: false };
}

export async function setHalt(on: boolean): Promise<HaltState> {
  const state: HaltState = { on, at: Date.now() };
  await kvSet(HALT_KEY, state);
  return state;
}

export async function serverSpend(): Promise<{ today: number; month: number }> {
  const [today, month] = await Promise.all([kvGet<number>(dayKey()), kvGet<number>(monthKey())]);
  return { today: Number(today ?? 0), month: Number(month ?? 0) };
}

/**
 * Coût d'un appel. Pour un modèle sans prix connu, on compte prudemment avec le prix
 * le plus élevé de ce fournisseur (mieux vaut bloquer trop tôt que dépenser sans le savoir).
 */
export function prudentCost(report: UsageReport): number {
  if (report.model === "demo") return 0;
  const known = costOf(report.provider, report.model, report.inputTokens, report.outputTokens);
  if (known !== null) return known;
  const prices = PROVIDERS[report.provider as ProviderId]?.models.map((m) => m.price).filter((p): p is [number, number] => Boolean(p)) ?? [];
  const [pin, pout] = prices.reduce<[number, number]>((acc, p) => [Math.max(acc[0], p[0]), Math.max(acc[1], p[1])], [8, 40]);
  return (report.inputTokens * pin + report.outputTokens * pout) / 1_000_000;
}

export async function recordSpend(report: UsageReport | undefined): Promise<void> {
  if (!report) return;
  const cost = prudentCost(report);
  if (cost <= 0) return;
  try {
    await Promise.all([kvIncrFloat(dayKey(), cost, 3 * 24 * 3600), kvIncrFloat(monthKey(), cost, 40 * 24 * 3600)]);
  } catch (err) {
    console.error("[guard] enregistrement de la dépense impossible", err);
  }
}

/** Ajoute une dépense déjà chiffrée en dollars (ex. minutes de téléphone). */
export async function recordSpendUsd(usd: number): Promise<void> {
  if (!(usd > 0)) return;
  try {
    await Promise.all([kvIncrFloat(dayKey(), usd, 3 * 24 * 3600), kvIncrFloat(monthKey(), usd, 40 * 24 * 3600)]);
  } catch (err) {
    console.error("[guard] enregistrement de la dépense impossible", err);
  }
}

/** Raison de bloquer un travail d'IA (arrêt d'urgence ou plafond), sans requête HTTP. */
export async function currentBlock(): Promise<string | null> {
  const [halt, spent] = await Promise.all([getHalt(), serverSpend()]);
  return blockedReason(halt, spent);
}

export function blockedReason(halt: HaltState, spent: { today: number; month: number }, caps = serverCaps()): string | null {
  if (halt.on) return "Arrêt d'urgence enclenché : aucune IA ne travaille. Reprends le travail depuis l'appli pour relancer.";
  if (caps.daily > 0 && spent.today >= caps.daily)
    return `Plafond de sécurité du serveur atteint pour aujourd'hui (${spent.today.toFixed(2)} $ sur ${caps.daily} $). Il se remet à zéro à minuit UTC ou se change avec SERVER_DAILY_CAP_USD.`;
  if (caps.monthly > 0 && spent.month >= caps.monthly)
    return `Plafond de sécurité du serveur atteint pour ce mois (${spent.month.toFixed(2)} $ sur ${caps.monthly} $). Il se change avec SERVER_MONTHLY_CAP_USD.`;
  return null;
}

/**
 * À appeler au début de chaque route qui appelle une IA.
 * Renvoie une réponse d'erreur si le travail doit s'arrêter, sinon null.
 */
export async function aiGuard(request: Request): Promise<Response | null> {
  const [halt, spent] = await Promise.all([getHalt(), serverSpend()]);
  const reason = blockedReason(halt, spent);
  if (!reason) return null;
  if (!halt.on) await audit("budget.blocked", reason, request);
  return Response.json({ error: reason, halted: halt.on }, { status: halt.on ? 423 : 402 });
}
