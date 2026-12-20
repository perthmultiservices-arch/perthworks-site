import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import type { WorkspaceData } from "../types";
import { decrypt, encrypt, encryptionKey, isEncrypted } from "./crypto";
import { kvGet, kvSet } from "./kv";
import { getRedis } from "./storage";
import { readWorkspace, replaceWorkspace } from "./workspace-store";

/**
 * Sauvegardes de l'espace sur le serveur (Upstash Redis).
 * - automatiques : au plus toutes les 6 heures pendant que tu travailles,
 *   et toujours juste avant un changement qui ferait disparaître beaucoup de données ;
 * - manuelles : bouton dans Réglages ;
 * - avant chaque restauration, l'état actuel est lui-même sauvegardé.
 * Chaque sauvegarde est compressée, et chiffrée (AES-256-GCM) si ENCRYPTION_KEY est défini.
 * Les 40 plus récentes sont gardées.
 */

export const BACKUP_INDEX = "agence:backups";
const backupKey = (id: string) => `agence:backup:${id}`;
const LAST_AUTO_KEY = "agence:backup:lastAuto";
export const BACKUP_KEEP = 40;
export const AUTO_INTERVAL_MS = 6 * 3600 * 1000;
export const BACKUP_ID_RE = /^\d{13}-[a-z0-9]{4}$/;

export type BackupReason = "manuelle" | "automatique" | "avant un gros changement" | "avant restauration";

export interface BackupInfo {
  id: string;
  at: number;
  reason: BackupReason;
  bytes: number;
  encrypted: boolean;
  counts: { channels: number; messages: number; memories: number; docs: number; tasks: number };
}

/** Compresse puis chiffre (si une clé est fournie). */
export function packBackup(data: WorkspaceData, key: Buffer | null): string {
  const gz = gzipSync(Buffer.from(JSON.stringify(data), "utf8"));
  return key ? encrypt(gz, key) : `gz1:${gz.toString("base64")}`;
}

export function unpackBackup(packed: string, key: Buffer | null): WorkspaceData {
  let gz: Buffer;
  if (isEncrypted(packed)) {
    if (!key) throw new Error("Cette sauvegarde est chiffrée : ENCRYPTION_KEY est nécessaire pour la relire.");
    gz = decrypt(packed, key);
  } else if (packed.startsWith("gz1:")) {
    gz = Buffer.from(packed.slice(4), "base64");
  } else {
    throw new Error("Format de sauvegarde inconnu.");
  }
  return JSON.parse(gunzipSync(gz).toString("utf8")) as WorkspaceData;
}

function countsOf(data: WorkspaceData): BackupInfo["counts"] {
  return {
    channels: Object.keys(data.channels ?? {}).length,
    messages: Object.values(data.messages ?? {}).reduce((n, l) => n + (l?.length ?? 0), 0),
    memories: data.memories?.length ?? 0,
    docs: data.docs?.length ?? 0,
    tasks: data.tasks?.length ?? 0,
  };
}

export async function listBackups(): Promise<BackupInfo[]> {
  return (await kvGet<BackupInfo[]>(BACKUP_INDEX)) ?? [];
}

/** Sauvegarde l'état actuel du serveur. Renvoie null s'il n'y a encore rien à sauvegarder. */
export async function createBackup(reason: BackupReason): Promise<BackupInfo | null> {
  const redis = getRedis();
  if (!redis) throw new Error("Les sauvegardes serveur demandent Upstash Redis.");
  const data = await readWorkspace();
  if (!data) return null;
  const key = encryptionKey();
  const packed = packBackup(data, key);
  const now = Date.now();
  const info: BackupInfo = {
    id: `${now}-${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`,
    at: now,
    reason,
    bytes: packed.length,
    encrypted: Boolean(key),
    counts: countsOf(data),
  };
  await redis.set(backupKey(info.id), packed);
  const index = [info, ...(await listBackups())];
  const kept = index.slice(0, BACKUP_KEEP);
  const dropped = index.slice(BACKUP_KEEP);
  await kvSet(BACKUP_INDEX, kept);
  if (dropped.length) await redis.del(...dropped.map((b) => backupKey(b.id)));
  if (reason === "automatique") await kvSet(LAST_AUTO_KEY, now);
  return info;
}

/** Sauvegarde automatique si la dernière date de plus de 6 heures. Ne lève jamais d'erreur. */
export async function maybeAutoBackup(): Promise<BackupInfo | null> {
  try {
    const last = Number((await kvGet<number>(LAST_AUTO_KEY)) ?? 0);
    if (Date.now() - last < AUTO_INTERVAL_MS) return null;
    return await createBackup("automatique");
  } catch (err) {
    console.error("[backup] sauvegarde automatique impossible", err);
    return null;
  }
}

export async function readBackup(id: string): Promise<WorkspaceData> {
  if (!BACKUP_ID_RE.test(id)) throw new Error("Identifiant de sauvegarde invalide.");
  const redis = getRedis();
  if (!redis) throw new Error("Les sauvegardes serveur demandent Upstash Redis.");
  const packed = await redis.get<string>(backupKey(id));
  if (!packed) throw new Error("Sauvegarde introuvable (elle a peut-être été remplacée par des plus récentes).");
  return unpackBackup(packed, encryptionKey());
}

/** Restaure une sauvegarde : l'état actuel est d'abord sauvegardé, puis remplacé. */
export async function restoreBackup(id: string): Promise<{ safety: BackupInfo | null; restoredAt: number }> {
  const data = await readBackup(id);
  const safety = await createBackup("avant restauration");
  const restoredAt = Date.now();
  // updatedAt plus récent que tout : chaque appareil reprendra la version restaurée à sa prochaine synchro
  await replaceWorkspace({ ...data, updatedAt: restoredAt });
  return { safety, restoredAt };
}
