/**
 * Sessions signées. Utilisable dans le proxy comme dans les routes : uniquement Web Crypto.
 *
 * Jeton (cookie httpOnly) : `v2.<émis>.<expire>.<empreinte du mot de passe>.<signature>`
 * - signature HMAC-SHA256 avec SESSION_SECRET : impossible à fabriquer sans le secret ;
 * - date d'expiration vérifiée par le serveur (et pas seulement par le navigateur) ;
 * - empreinte du mot de passe : changer WORKSPACE_PASSWORD déconnecte tous les appareils ;
 * - changer SESSION_SECRET déconnecte aussi tout le monde.
 * Le mot de passe lui-même n'est jamais dans le cookie.
 */

export const SESSION_COOKIE = "agence_session";
export const SESSION_DAYS = 30;
const DEV_SECRET = "agence-ia-dev-uniquement-ne-pas-utiliser-en-ligne";
export const MIN_SECRET_LENGTH = 32;

export function passwordConfigured(): boolean {
  return Boolean(process.env.WORKSPACE_PASSWORD?.trim());
}

/**
 * Secret de signature. En ligne (production), il est obligatoire et doit faire
 * au moins 32 caractères : sans lui, la connexion est refusée.
 */
export function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET?.trim() ?? "";
  if (s.length >= MIN_SECRET_LENGTH) return s;
  return process.env.NODE_ENV === "production" ? null : DEV_SECRET;
}

export function sessionSecretStatus(): "ok" | "dev" | "missing" {
  const s = process.env.SESSION_SECRET?.trim() ?? "";
  if (s.length >= MIN_SECRET_LENGTH) return "ok";
  return process.env.NODE_ENV === "production" ? "missing" : "dev";
}

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

async function passwordTag(secret: string): Promise<string> {
  const pwd = process.env.WORKSPACE_PASSWORD?.trim() ?? "";
  return (await hmac(secret, `pwd:${pwd}`)).slice(0, 16);
}

/** Crée un jeton de session. `now` en millisecondes (paramètre pour les tests). */
export async function createSession(now = Date.now()): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const iat = Math.floor(now / 1000);
  const exp = iat + SESSION_DAYS * 24 * 3600;
  const body = `v2.${iat}.${exp}.${await passwordTag(secret)}`;
  return `${body}.${await hmac(secret, body)}`;
}

/** Vérifie la signature, l'expiration et le mot de passe en vigueur. */
export async function verifySession(token: string | undefined, now = Date.now()): Promise<boolean> {
  const secret = sessionSecret();
  if (!secret || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 5 || parts[0] !== "v2") return false;
  const [, iatS, expS, tag, sig] = parts;
  const body = parts.slice(0, 4).join(".");
  if (!safeEqual(sig, await hmac(secret, body))) return false;
  const iat = Number(iatS);
  const exp = Number(expS);
  const t = Math.floor(now / 1000);
  if (!Number.isFinite(iat) || !Number.isFinite(exp) || exp <= t || iat > t + 300) return false;
  return safeEqual(tag, await passwordTag(secret));
}

/** Comparaison à temps constant (évite de deviner un secret caractère par caractère). */
export function safeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Adresse IP du visiteur (Vercel remplit x-forwarded-for). */
export function clientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || headers.get("x-real-ip")?.trim() || "local";
}
