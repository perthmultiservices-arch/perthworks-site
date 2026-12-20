import { NextResponse, type NextRequest } from "next/server";
import { passwordConfigured, safeEqual, SESSION_COOKIE, sessionToken } from "@/lib/server/auth";

/**
 * Protège tout l'espace par mot de passe (WORKSPACE_PASSWORD).
 * En ligne sans mot de passe, l'accès est bloqué : sinon n'importe qui
 * pourrait utiliser tes clés API.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/login" || pathname.startsWith("/api/login")) return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const deny = (reason: "setup" | "auth") => {
    if (isApi) {
      return NextResponse.json(
        { error: reason === "setup" ? "Espace non configuré : ajoute WORKSPACE_PASSWORD." : "Non connecté." },
        { status: 401 },
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = reason === "setup" ? "?setup=1" : "";
    return NextResponse.redirect(url);
  };

  if (!passwordConfigured()) {
    return process.env.NODE_ENV === "production" ? deny("setup") : NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  if (token && safeEqual(token, await sessionToken())) return NextResponse.next();
  return deny("auth");
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
