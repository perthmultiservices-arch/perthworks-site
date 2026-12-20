import "server-only";
import { Redis } from "@upstash/redis";

/**
 * Stockage partagé optionnel (Upstash Redis via Vercel Marketplace).
 * Sans ces variables, l'espace reste enregistré dans le navigateur.
 */
let client: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}

export const META_KEY = "agence:meta";
export const msgKey = (channelId: string) => `agence:msgs:${channelId}`;
export const MEMORY_KEY = "agence:memories";
export const USAGE_KEY = "agence:usage";
