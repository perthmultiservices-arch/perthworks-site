import { audit } from "@/lib/server/audit";
import { getHalt, serverCaps, serverSpend, setHalt } from "@/lib/server/guard";
import { kvShared } from "@/lib/server/kv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** État des garde-fous du serveur : arrêt d'urgence, dépense du jour et du mois, plafonds. */
export async function GET() {
  const [halt, spend] = await Promise.all([getHalt(), serverSpend()]);
  return Response.json({ halt, spend, caps: serverCaps(), shared: kvShared() }, { headers: { "Cache-Control": "no-store" } });
}

/** POST { halted: boolean } : enclenche ou lève l'arrêt d'urgence pour tous les appareils. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { halted?: unknown } | null;
  if (typeof body?.halted !== "boolean") return Response.json({ error: "Requête invalide." }, { status: 400 });
  const halt = await setHalt(body.halted);
  await audit(body.halted ? "halt.on" : "halt.off", body.halted ? "Arrêt d'urgence enclenché" : "Travail repris", request);
  return Response.json({ ok: true, halt });
}
