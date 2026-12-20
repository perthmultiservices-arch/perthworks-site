import { audit } from "@/lib/server/audit";
import { BACKUP_ID_RE, createBackup, listBackups, readBackup, restoreBackup } from "@/lib/server/backup";
import { encryptionStatus } from "@/lib/server/crypto";
import { kvSet } from "@/lib/server/kv";
import { getRedis } from "@/lib/server/storage";
import { RESTORED_AT_KEY } from "@/lib/server/workspace-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const noStore = { "Cache-Control": "no-store" };

/** GET : liste des sauvegardes. GET ?id=… : téléchargement d'une sauvegarde au format JSON de l'appli. */
export async function GET(request: Request) {
  if (!getRedis()) return Response.json({ enabled: false, backups: [] }, { headers: noStore });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return Response.json({ enabled: true, encryption: encryptionStatus(), backups: await listBackups() }, { headers: noStore });
  }
  if (!BACKUP_ID_RE.test(id)) return Response.json({ error: "Identifiant invalide." }, { status: 400 });
  try {
    const data = await readBackup(id);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        ...noStore,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="agence-ia-sauvegarde-${id}.json"`,
      },
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 404 });
  }
}

/** POST { action: "create" } ou { action: "restore", id } */
export async function POST(request: Request) {
  if (!getRedis()) return Response.json({ error: "Les sauvegardes serveur demandent Upstash Redis." }, { status: 400 });
  const body = (await request.json().catch(() => null)) as { action?: string; id?: string } | null;

  if (body?.action === "create") {
    try {
      const info = await createBackup("manuelle");
      if (!info) return Response.json({ error: "Rien à sauvegarder : l'espace n'a pas encore été envoyé sur le serveur." }, { status: 400 });
      await audit("backup.create", `Sauvegarde manuelle ${info.id}`, request);
      return Response.json({ ok: true, backup: info });
    } catch (err) {
      return Response.json({ error: `Sauvegarde impossible : ${(err as Error).message}` }, { status: 500 });
    }
  }

  if (body?.action === "restore" && body.id && BACKUP_ID_RE.test(body.id)) {
    try {
      const { safety, restoredAt } = await restoreBackup(body.id);
      await kvSet(RESTORED_AT_KEY, restoredAt);
      await audit("backup.restore", `Sauvegarde ${body.id} restaurée (état précédent gardé : ${safety?.id ?? "aucun"})`, request);
      return Response.json({ ok: true, restoredAt, safety });
    } catch (err) {
      return Response.json({ error: `Restauration impossible : ${(err as Error).message}` }, { status: 500 });
    }
  }

  return Response.json({ error: "Action inconnue." }, { status: 400 });
}
