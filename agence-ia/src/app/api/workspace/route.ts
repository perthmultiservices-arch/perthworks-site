import { audit } from "@/lib/server/audit";
import { createBackup, maybeAutoBackup } from "@/lib/server/backup";
import { kvGet } from "@/lib/server/kv";
import { getRedis } from "@/lib/server/storage";
import { isLargeShrink, MAX_BODY_BYTES, validatePutBody } from "@/lib/server/validate";
import { readMetaAndMemories, readWorkspace, RESTORED_AT_KEY, writeWorkspace } from "@/lib/server/workspace-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const redis = getRedis();
  if (!redis) return Response.json({ enabled: false });
  const data = await readWorkspace();
  return Response.json({ enabled: true, data, serverTime: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const redis = getRedis();
  if (!redis) return Response.json({ enabled: false }, { status: 400 });

  const text = await request.text().catch(() => "");
  if (!text || text.length > MAX_BODY_BYTES) {
    return Response.json({ error: "Envoi vide ou trop gros (4,5 Mo maximum)." }, { status: 413 });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }
  const check = validatePutBody(raw);
  if (!check.ok) {
    await audit("workspace.rejected", check.error, request);
    return Response.json({ error: `Données refusées : ${check.error}.` }, { status: 422 });
  }
  const body = check.body;

  // L'espace a été restauré depuis la dernière synchro de cet appareil : il doit recharger avant d'écrire.
  const restoredAt = Number((await kvGet<number>(RESTORED_AT_KEY)) ?? 0);
  const base = Number(request.headers.get("x-base-time") ?? 0);
  if (restoredAt && base < restoredAt) {
    return Response.json({ error: "L'espace a été restauré depuis un autre appareil : rechargement.", conflict: "restored" }, { status: 409 });
  }

  // Sauvegarde juste avant un changement qui ferait disparaître beaucoup de données, sinon toutes les 6 h.
  if (body.meta || body.memories) {
    const current = await readMetaAndMemories();
    if (isLargeShrink(current, { meta: body.meta, memories: body.memories })) {
      const info = await createBackup("avant un gros changement").catch(() => null);
      if (info) await audit("backup.auto", `Sauvegarde ${info.id} avant un gros changement`, request);
    } else {
      const info = await maybeAutoBackup();
      if (info) await audit("backup.auto", `Sauvegarde automatique ${info.id}`, request);
    }
  }

  await writeWorkspace(body);
  return Response.json({ ok: true, savedAt: Date.now() });
}
