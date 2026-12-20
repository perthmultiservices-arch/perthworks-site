/** Utilisable dans le proxy (edge) comme dans les routes : uniquement Web Crypto. */

export const SESSION_COOKIE = "agence_session";

export function passwordConfigured(): boolean {
  return Boolean(process.env.WORKSPACE_PASSWORD?.trim());
}

export async function sessionToken(): Promise<string> {
  const pwd = process.env.WORKSPACE_PASSWORD?.trim() ?? "";
  const secret = process.env.SESSION_SECRET?.trim() ?? "agence-ia";
  const data = new TextEncoder().encode(`agence-ia:v1:${secret}:${pwd}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
