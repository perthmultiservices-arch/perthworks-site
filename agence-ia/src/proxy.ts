import { NextResponse, type NextRequest } from "next/server";
import { passwordConfigured, SESSION_COOKIE, sessionSecret, verifySession } from "@/lib/server/auth";

/**
 * Protège tout l'espace par mot de passe (WORKSPACE_PASSWORD) et session signée (SESSION_SECRET).
 * En ligne sans mot de passe ni secret, l'accès est bloqué : sinon n'importe qui
 * pourrait utiliser tes clés API.
 * Les requêtes qui modifient quelque chose (POST, PUT, DELETE…) doivent venir de l'appli
 * elle-même (contrôle de l'origine, contre les sites piégés).
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Navigateurs récents : Sec-Fetch-Site indique si la requête vient d'un autre site.
    const site = request.headers.get("sec-fetch-site");
    return !site || site === "same-origin" || site === "none";
  }
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host);
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // Webhook d'OpenAI : pas de cookie ni d'origine, il est authentifié par sa signature (vérifiée dans la route).
  if (pathname === "/api/telephony/webhook") return NextResponse.next();

  if (isApi && !SAFE_METHODS.has(request.method) && !sameOrigin(request)) {
    return NextResponse.json({ error: "Requête refusée : elle ne vient pas de l'appli." }, { status: 403 });
  }

  if (pathname === "/login" || pathname.startsWith("/api/login")) return NextResponse.next();

  const deny = (reason: "setup" | "auth") => {
    if (isApi) {
      return NextResponse.json(
        { error: reason === "setup" ? "Espace non configuré : ajoute WORKSPACE_PASSWORD et SESSION_SECRET." : "Non connecté." },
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
  if (!sessionSecret()) return deny("setup");

  if (await verifySession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  return deny("auth");
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
