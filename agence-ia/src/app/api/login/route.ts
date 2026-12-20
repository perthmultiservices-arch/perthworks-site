import { cookies } from "next/headers";
import { passwordConfigured, safeEqual, SESSION_COOKIE, sessionToken } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!passwordConfigured()) {
    return Response.json(
      { error: "Aucun mot de passe n'est configuré : ajoute WORKSPACE_PASSWORD dans Vercel." },
      { status: 400 },
    );
  }
  const body = (await request.json().catch(() => null)) as { password?: string } | null;
  const given = body?.password ?? "";
  const expected = process.env.WORKSPACE_PASSWORD!.trim();
  // petite pause contre les essais en rafale
  await new Promise((r) => setTimeout(r, 400));
  if (!safeEqual(given, expected)) {
    return Response.json({ error: "Mot de passe incorrect." }, { status: 401 });
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await sessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return Response.json({ ok: true });
}

export async function DELETE() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
