import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Chiffrement AES-256-GCM des données sensibles stockées par le serveur
 * (sauvegardes aujourd'hui, jetons OAuth demain).
 * Clé : ENCRYPTION_KEY = 32 octets aléatoires, en base64 (44 caractères) ou en hexadécimal (64).
 * Générer une fois : `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
 * Perdre la clé = ne plus pouvoir relire ce qui a été chiffré avec.
 */

const PREFIX = "enc1";

export function encryptionKey(): Buffer | null {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const buf = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  return buf.length === 32 ? buf : null;
}

export function encryptionStatus(): "ok" | "missing" | "invalid" {
  if (!process.env.ENCRYPTION_KEY?.trim()) return "missing";
  return encryptionKey() ? "ok" : "invalid";
}

export function encrypt(plain: Buffer, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), ct.toString("base64")].join(":");
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(`${PREFIX}:`);
}

/** Lève une erreur si la clé est mauvaise ou si les données ont été modifiées. */
export function decrypt(value: string, key: Buffer): Buffer {
  const [prefix, iv, tag, ct] = value.split(":");
  if (prefix !== PREFIX || !iv || !tag || ct === undefined) throw new Error("Format chiffré inconnu.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]);
}
