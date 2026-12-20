import "server-only";
import { getRedis } from "./storage";

/**
 * Petites opérations clé-valeur pour la sécurité (compteurs, drapeaux, journaux).
 * Avec Upstash Redis : partagé entre tous les serveurs et durable.
 * Sans Redis : gardé en mémoire du processus (suffisant sur ton ordinateur ;
 * en ligne, chaque serveur aurait son propre compteur : branche Redis).
 */

interface Entry {
  value: unknown;
  expiresAt?: number;
}

const mem = new Map<string, Entry>();

function memGet(key: string): unknown {
  const e = mem.get(key);
  if (!e) return undefined;
  if (e.expiresAt && e.expiresAt <= Date.now()) {
    mem.delete(key);
    return undefined;
  }
  return e.value;
}

export function kvShared(): boolean {
  return getRedis() !== null;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (redis) return (await redis.get<T>(key)) ?? null;
  return (memGet(key) as T | undefined) ?? null;
}

export async function kvSet(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const redis = getRedis();
  if (redis) {
    if (ttlSeconds) await redis.set(key, value, { ex: ttlSeconds });
    else await redis.set(key, value);
    return;
  }
  mem.set(key, { value, expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined });
}

export async function kvDel(key: string): Promise<void> {
  const redis = getRedis();
  if (redis) await redis.del(key);
  else mem.delete(key);
}

/** Incrémente un compteur entier ; la durée de vie démarre au premier incrément. */
export async function kvIncr(key: string, ttlSeconds: number): Promise<number> {
  const redis = getRedis();
  if (redis) {
    const n = await redis.incr(key);
    if (n === 1) await redis.expire(key, ttlSeconds);
    return n;
  }
  const cur = Number(memGet(key) ?? 0) + 1;
  const prev = mem.get(key);
  mem.set(key, { value: cur, expiresAt: prev && cur > 1 ? prev.expiresAt : Date.now() + ttlSeconds * 1000 });
  return cur;
}

/** Ajoute un montant décimal (dépenses en dollars). */
export async function kvIncrFloat(key: string, amount: number, ttlSeconds: number): Promise<number> {
  const redis = getRedis();
  if (redis) {
    const n = Number(await redis.incrbyfloat(key, amount));
    await redis.expire(key, ttlSeconds);
    return n;
  }
  const cur = Number(memGet(key) ?? 0) + amount;
  mem.set(key, { value: cur, expiresAt: Date.now() + ttlSeconds * 1000 });
  return cur;
}

/** Ajoute en tête d'une liste et ne garde que les `keep` plus récents. */
export async function kvPushCapped(key: string, item: unknown, keep: number): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.pipeline().lpush(key, JSON.stringify(item)).ltrim(key, 0, keep - 1).exec();
    return;
  }
  const list = ((memGet(key) as string[] | undefined) ?? []).slice();
  list.unshift(JSON.stringify(item));
  mem.set(key, { value: list.slice(0, keep) });
}

export async function kvRange<T>(key: string, count: number): Promise<T[]> {
  const redis = getRedis();
  const raw: unknown[] = redis
    ? await redis.lrange(key, 0, count - 1)
    : ((memGet(key) as string[] | undefined) ?? []).slice(0, count);
  // Upstash décode parfois le JSON tout seul : on accepte les deux formes.
  return raw
    .map((r) => {
      if (typeof r !== "string") return r as T;
      try {
        return JSON.parse(r) as T;
      } catch {
        return null;
      }
    })
    .filter((r): r is T => r !== null);
}

/** Pour les tests uniquement. */
export function __resetMemoryKv() {
  mem.clear();
}
