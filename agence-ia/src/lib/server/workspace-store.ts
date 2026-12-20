import "server-only";
import type { Memory, Message, UsageRecord, WorkspaceData } from "../types";
import { getRedis, MEMORY_KEY, META_KEY, msgKey, USAGE_KEY } from "./storage";
import type { Meta, PutBody } from "./validate";

/** Lecture et écriture de l'espace complet dans Redis (partagées par la synchro et les sauvegardes). */

export const MAX_MESSAGES_PER_CHANNEL = 500;
export const MAX_USAGE_RECORDS = 5000;
/** Date de la dernière restauration : un appareil synchronisé avant elle doit d'abord recharger. */
export const RESTORED_AT_KEY = "agence:restoredAt";

export async function readWorkspace(): Promise<WorkspaceData | null> {
  const redis = getRedis();
  if (!redis) return null;
  const [meta, memories, usage] = await Promise.all([
    redis.get<Meta>(META_KEY),
    redis.get<Memory[]>(MEMORY_KEY),
    redis.get<UsageRecord[]>(USAGE_KEY),
  ]);
  if (!meta) return null;
  const ids = Object.keys(meta.channels ?? {});
  const lists = ids.length ? await redis.mget<(Message[] | null)[]>(...ids.map(msgKey)) : [];
  const messages: Record<string, Message[]> = {};
  ids.forEach((id, i) => {
    messages[id] = lists[i] ?? [];
  });
  return { ...meta, messages, memories: memories ?? [], usage: usage ?? [] };
}

export async function readMetaAndMemories(): Promise<{ meta: Meta | null; memories: Memory[] | null }> {
  const redis = getRedis();
  if (!redis) return { meta: null, memories: null };
  const [meta, memories] = await Promise.all([redis.get<Meta>(META_KEY), redis.get<Memory[]>(MEMORY_KEY)]);
  return { meta, memories };
}

export async function writeWorkspace(body: PutBody): Promise<void> {
  const redis = getRedis();
  if (!redis) throw new Error("Stockage serveur non configuré.");
  const pipeline = redis.pipeline();
  if (body.meta) pipeline.set(META_KEY, body.meta);
  if (body.memories) pipeline.set(MEMORY_KEY, body.memories);
  if (body.usage) pipeline.set(USAGE_KEY, body.usage.slice(-MAX_USAGE_RECORDS));
  for (const [id, list] of Object.entries(body.messages ?? {})) {
    pipeline.set(msgKey(id), list.slice(-MAX_MESSAGES_PER_CHANNEL).filter((m) => m.status !== "streaming"));
  }
  for (const id of body.deletedChannels ?? []) pipeline.del(msgKey(id));
  await pipeline.exec();
}

/** Remplace tout l'espace (restauration). */
export async function replaceWorkspace(data: WorkspaceData): Promise<void> {
  const { messages, memories, usage, ...meta } = data;
  const current = await readWorkspace();
  const stale = Object.keys(current?.channels ?? {}).filter((id) => !(id in (meta.channels ?? {})));
  await writeWorkspace({ meta, messages, memories, usage, deletedChannels: stale });
}
