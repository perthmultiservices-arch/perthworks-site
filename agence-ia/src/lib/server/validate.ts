/**
 * Contrôle de la forme des données reçues avant de les écrire sur le serveur.
 * But : qu'un envoi abîmé (bogue, vieil onglet, requête trafiquée) ne puisse
 * jamais écraser l'espace avec n'importe quoi.
 * Fonctions pures, sans dépendance serveur : testées dans tests/validate.test.ts.
 */
import type { Memory, Message, UsageRecord, WorkspaceData } from "../types";

export type Meta = Omit<WorkspaceData, "messages" | "memories" | "usage">;

export interface PutBody {
  meta?: Meta;
  messages?: Record<string, Message[]>;
  memories?: Memory[];
  usage?: UsageRecord[];
  deletedChannels?: string[];
}

/** Limite de Vercel pour le corps d'une requête : 4,5 Mo. */
export const MAX_BODY_BYTES = 4_500_000;
export const CHANNEL_ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";

export type Validation = { ok: true; body: PutBody } | { ok: false; error: string };

export function validateMeta(meta: unknown): string | null {
  if (!isObj(meta)) return "meta doit être un objet";
  if (typeof meta.version !== "number") return "meta.version manquant";
  if (typeof meta.updatedAt !== "number") return "meta.updatedAt manquant";
  if (!isObj(meta.settings)) return "meta.settings manquant";
  if (!Array.isArray(meta.companies) || meta.companies.length === 0) return "meta.companies vide ou absent";
  if (!isObj(meta.employees) || Object.keys(meta.employees).length === 0) return "meta.employees vide ou absent";
  if (!Array.isArray(meta.employeeOrder)) return "meta.employeeOrder absent";
  if (!isObj(meta.channels)) return "meta.channels absent";
  for (const id of Object.keys(meta.channels)) if (!CHANNEL_ID_RE.test(id)) return `identifiant de canal refusé : ${id.slice(0, 40)}`;
  if (!Array.isArray(meta.docs)) return "meta.docs absent";
  if (!Array.isArray(meta.tasks)) return "meta.tasks absent";
  for (const k of ["prospects", "quotes", "simulations", "phoneAgents"] as const) {
    if (meta[k] !== undefined && (!Array.isArray(meta[k]) || !(meta[k] as unknown[]).every((x) => isObj(x) && isStr(x.id) && isStr(x.companyId))))
      return `meta.${k} mal formé`;
  }
  if ("messages" in meta || "memories" in meta || "usage" in meta) return "meta ne doit pas contenir messages, memories ou usage";
  return null;
}

function validMessage(m: unknown): boolean {
  return isObj(m) && isStr(m.id) && isStr(m.channelId) && isStr(m.content) && typeof m.createdAt === "number";
}

function validMemory(m: unknown): boolean {
  return isObj(m) && isStr(m.id) && isStr(m.text);
}

function validUsage(u: unknown): boolean {
  return isObj(u) && isStr(u.id) && typeof u.at === "number" && isStr(u.provider);
}

export function validatePutBody(raw: unknown): Validation {
  if (!isObj(raw)) return { ok: false, error: "corps de requête invalide" };
  const body: PutBody = {};
  if (raw.meta !== undefined) {
    const err = validateMeta(raw.meta);
    if (err) return { ok: false, error: err };
    body.meta = raw.meta as unknown as Meta;
  }
  if (raw.messages !== undefined) {
    if (!isObj(raw.messages)) return { ok: false, error: "messages doit être un objet" };
    for (const [id, list] of Object.entries(raw.messages)) {
      if (!CHANNEL_ID_RE.test(id)) return { ok: false, error: `identifiant de canal refusé : ${id.slice(0, 40)}` };
      if (!Array.isArray(list) || !list.every(validMessage)) return { ok: false, error: `messages du canal ${id} mal formés` };
    }
    body.messages = raw.messages as Record<string, Message[]>;
  }
  if (raw.memories !== undefined) {
    if (!Array.isArray(raw.memories) || !raw.memories.every(validMemory)) return { ok: false, error: "mémoire mal formée" };
    body.memories = raw.memories as Memory[];
  }
  if (raw.usage !== undefined) {
    if (!Array.isArray(raw.usage) || !raw.usage.every(validUsage)) return { ok: false, error: "consommation mal formée" };
    body.usage = raw.usage as UsageRecord[];
  }
  if (raw.deletedChannels !== undefined) {
    if (!Array.isArray(raw.deletedChannels) || !raw.deletedChannels.every((id) => isStr(id) && CHANNEL_ID_RE.test(id)))
      return { ok: false, error: "liste de canaux supprimés mal formée" };
    body.deletedChannels = raw.deletedChannels as string[];
  }
  return { ok: true, body };
}

/** Taille d'un ensemble (pour repérer une forte baisse). */
function counts(meta: Partial<Meta> | null | undefined, memories?: unknown[] | null) {
  return {
    employees: meta?.employees ? Object.keys(meta.employees).length : 0,
    channels: meta?.channels ? Object.keys(meta.channels).length : 0,
    docs: meta?.docs?.length ?? 0,
    tasks: meta?.tasks?.length ?? 0,
    companies: meta?.companies?.length ?? 0,
    prospects: meta?.prospects?.length ?? 0,
    quotes: meta?.quotes?.length ?? 0,
    simulations: meta?.simulations?.length ?? 0,
    phoneAgents: meta?.phoneAgents?.length ?? 0,
    memories: memories?.length ?? 0,
  };
}

/**
 * Vrai si l'envoi ferait disparaître une part importante de l'espace
 * (réinitialisation, import d'une vieille sauvegarde, appareil en retard…).
 * Dans ce cas, le serveur prend une sauvegarde juste avant d'écrire.
 */
export function isLargeShrink(
  current: { meta: Partial<Meta> | null; memories: unknown[] | null },
  incoming: { meta?: Partial<Meta>; memories?: unknown[] },
): boolean {
  if (!current.meta) return false;
  const before = counts(current.meta, current.memories);
  const after = counts(incoming.meta ?? current.meta, incoming.memories ?? current.memories);
  return (Object.keys(before) as (keyof typeof before)[]).some((k) => {
    const lost = before[k] - after[k];
    return lost >= 3 && lost >= before[k] * 0.2;
  });
}
