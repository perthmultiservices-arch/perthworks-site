import { readAudit } from "@/lib/server/audit";
import { kvShared } from "@/lib/server/kv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?limit=200 : les dernières entrées du journal d'audit, la plus récente en premier. */
export async function GET(request: Request) {
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? 200) || 200;
  return Response.json({ events: await readAudit(limit), shared: kvShared() }, { headers: { "Cache-Control": "no-store" } });
}
