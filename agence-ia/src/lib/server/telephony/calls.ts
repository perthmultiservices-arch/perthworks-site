import "server-only";
import { kvDel, kvGet, kvIncr, kvIncrFloat, kvPushCapped, kvRange, kvSet } from "../kv";
import type { CallRecord } from "@/lib/telephony/agent";

/**
 * Journal des appels, gardé à part de l'espace de travail (clés Redis séparées),
 * pour que le serveur écrive sans jamais écraser ce que le patron modifie dans l'appli.
 */
export type { CallRecord, CallStatus } from "@/lib/telephony/agent";

const INDEX = "agence:calls";
const rec = (id: string) => `agence:call:${id}`;
export const PHONE_OFF_KEY = "agence:phone:off";
const ACTIVE_KEY = "agence:phone:active";

export function retentionDays(): number {
  const n = Number(process.env.PHONE_RETENTION_DAYS);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 3650) : 90;
}

export async function saveCall(c: CallRecord): Promise<void> {
  await kvSet(rec(c.id), c, retentionDays() * 86400);
}

export async function createCall(c: CallRecord): Promise<void> {
  await saveCall(c);
  await kvPushCapped(INDEX, c.id, 2000);
}

export async function getCall(id: string): Promise<CallRecord | null> {
  return kvGet<CallRecord>(rec(id));
}

export async function updateCall(id: string, patch: (c: CallRecord) => CallRecord): Promise<CallRecord | null> {
  const c = await getCall(id);
  if (!c) return null;
  const next = patch(c);
  await saveCall(next);
  return next;
}

/** Derniers appels encore conservés (ceux qui ont dépassé la durée de conservation ont disparu). */
export async function listCalls(limit = 200): Promise<CallRecord[]> {
  const ids = await kvRange<string>(INDEX, limit);
  const all = await Promise.all(ids.map((id) => getCall(String(id))));
  return all.filter((c): c is CallRecord => c !== null);
}

export async function deleteCall(id: string): Promise<void> {
  await kvDel(rec(id));
}

export async function phoneOff(): Promise<boolean> {
  return (await kvGet<boolean>(PHONE_OFF_KEY)) === true;
}
export async function setPhoneOff(off: boolean): Promise<void> {
  await kvSet(PHONE_OFF_KEY, off);
}

/** Appels simultanés en cours (compteur avec expiration de sécurité si un appel se termine mal). */
export async function activeCalls(): Promise<number> {
  return Math.max(0, Number((await kvGet<number>(ACTIVE_KEY)) ?? 0));
}
export async function callStarted(): Promise<number> {
  return kvIncrFloat(ACTIVE_KEY, 1, 3 * 3600);
}
export async function callEnded(): Promise<void> {
  const n = await kvIncrFloat(ACTIVE_KEY, -1, 3 * 3600);
  if (n < 0) await kvSet(ACTIVE_KEY, 0, 3 * 3600);
}

export function maxConcurrent(): number {
  const n = Number(process.env.PHONE_MAX_CONCURRENT_CALLS);
  return Number.isFinite(n) && n >= 1 ? n : 3;
}

/** Limite anti-abus par numéro appelant (par heure). */
export async function callerTooFrequent(from: string | undefined): Promise<boolean> {
  if (!from) return false;
  const n = Number(process.env.PHONE_MAX_CALLS_PER_HOUR_PER_CALLER);
  const max = Number.isFinite(n) && n >= 1 ? n : 5;
  return (await kvIncr(`agence:phone:caller:${from}`, 3600)) > max;
}

/** Une même notification (webhook-id) n'est traitée qu'une fois. */
export async function alreadySeen(webhookId: string): Promise<boolean> {
  return (await kvIncr(`agence:webhook:${webhookId}`, 86400)) > 1;
}

export function costPerMinute(): number | null {
  const raw = process.env.PHONE_COST_PER_MINUTE_USD?.trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
