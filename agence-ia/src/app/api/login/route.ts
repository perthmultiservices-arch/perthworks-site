import { cookies } from "next/headers";
import { clientIp, createSession, passwordConfigured, safeEqual, SESSION_COOKIE, SESSION_DAYS, sessionSecret } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { LOGIN_WINDOW_SECONDS, loginFailed, loginLocked, loginSucceeded } from "@/lib/server/ratelimit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!passwordConfigured()) {
    return Response.json({ error: "Aucun mot de passe n'est configuré : ajoute WORKSPACE_PASSWORD dans Vercel." }, { status: 400 });
  }
  if (!sessionSecret()) {
    return Response.json(
      { error: "SESSION_SECRET manque ou fait moins de 32 caractères : ajoute-le dans Vercel avant de te connecter." },
      { status: 400 },
    );
  }
  const ip = clientIp(request.headers);
  if (await loginLocked(ip)) {
    await audit("login.locked", "Essai pendant le blocage", request);
    return Response.json(
      { error: `Trop d'essais ratés. Réessaie dans ${Math.round(LOGIN_WINDOW_SECONDS / 60)} minutes.` },
      { status: 429, headers: { "Retry-After": String(LOGIN_WINDOW_SECONDS) } },
    );
  }

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const given = typeof body?.password === "string" ? body.password : "";
  const expected = process.env.WORKSPACE_PASSWORD!.trim();
  // petite pause contre les essais en rafale
  await new Promise((r) => setTimeout(r, 400));
  if (!safeEqual(given, expected)) {
    const left = await loginFailed(ip);
    await audit(left === 0 ? "login.locked" : "login.fail", left === 0 ? "Blocage après 5 essais ratés" : `Mot de passe incorrect (${left} essai(s) restant(s))`, request);
    return Response.json(
      { error: left === 0 ? "Trop d'essais ratés : connexion bloquée 15 minutes." : `Mot de passe incorrect. Encore ${left} essai(s) avant blocage.` },
      { status: left === 0 ? 429 : 401 },
    );
  }

  await loginSucceeded(ip);
  const token = await createSession();
  if (!token) return Response.json({ error: "Session impossible à créer." }, { status: 500 });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
  await audit("login.ok", "Connexion réussie", request);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  await audit("logout", "Déconnexion", request);
  return Response.json({ ok: true });
}
