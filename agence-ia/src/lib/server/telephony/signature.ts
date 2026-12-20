import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Vérification d'un webhook « Standard Webhooks » (format utilisé par OpenAI) :
 * signature = base64(HMAC-SHA256(clé, `${webhook-id}.${webhook-timestamp}.${corps brut}`)),
 * en-tête `webhook-signature` = liste séparée par des espaces de « v1,<base64> ».
 * La clé est la partie après « whsec_ », décodée du base64. Pas d'import server-only : testé seul.
 */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function secretKey(secret: string): Buffer {
  const s = secret.trim();
  return Buffer.from(s.startsWith("whsec_") ? s.slice(6) : s, "base64");
}

export function signWebhook(secret: string, id: string, timestamp: number, body: string): string {
  return `v1,${createHmac("sha256", secretKey(secret)).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
}

export function verifyWebhook(
  rawBody: string,
  headers: Headers,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { ok: true; id: string } | { ok: false; reason: string } {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sig = headers.get("webhook-signature");
  if (!id || !ts || !sig) return { ok: false, reason: "en-têtes de signature absents" };
  const t = Number(ts);
  if (!Number.isInteger(t)) return { ok: false, reason: "horodatage invalide" };
  if (Math.abs(nowSeconds - t) > WEBHOOK_TOLERANCE_SECONDS) return { ok: false, reason: "horodatage trop ancien ou dans le futur" };
  const expected = Buffer.from(signWebhook(secret, id, t, rawBody).slice(3), "base64");
  const match = sig.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const got = Buffer.from(value, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
  return match ? { ok: true, id } : { ok: false, reason: "signature incorrecte" };
}
