import { audit } from "@/lib/server/audit";
import { kvShared } from "@/lib/server/kv";
import { getRedis } from "@/lib/server/storage";
import { readMetaAndMemories } from "@/lib/server/workspace-store";
import {
  activeCalls,
  costPerMinute,
  deleteCall,
  getCall,
  listCalls,
  maxConcurrent,
  phoneOff,
  retentionDays,
  setPhoneOff,
  updateCall,
} from "@/lib/server/telephony/calls";
import { hangupCall, realtimeModel, referCall, transcribeModel } from "@/lib/server/telephony/openai-sip";
import { normalizeNumber } from "@/lib/telephony/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** État du standard et derniers appels (lecture réservée au patron connecté). */
export async function GET() {
  const calls = await listCalls(200).catch(() => []);
  return Response.json(
    {
      config: {
        openaiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
        webhookSecret: Boolean(process.env.OPENAI_WEBHOOK_SECRET?.trim()),
        projectId: process.env.OPENAI_PROJECT_ID?.trim() || null,
        redis: getRedis() !== null,
        sharedKv: kvShared(),
        costPerMinute: costPerMinute(),
        model: realtimeModel(),
        transcribeModel: transcribeModel(),
      },
      off: await phoneOff().catch(() => false),
      active: await activeCalls().catch(() => 0),
      maxConcurrent: maxConcurrent(),
      retentionDays: retentionDays(),
      calls,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

type Action = { action: "off" | "on" } | { action: "handled"; id: string; prospectId?: string } | { action: "transfer" | "hangup" | "delete"; id: string };

export async function POST(request: Request) {
  let body: Action;
  try {
    body = (await request.json()) as Action;
  } catch {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }
  switch (body?.action) {
    case "off":
    case "on": {
      await setPhoneOff(body.action === "off");
      await audit(body.action === "off" ? "phone.off" : "phone.on", body.action === "off" ? "Plus aucun appel n'est décroché" : "Le standard décroche de nouveau", request);
      return Response.json({ ok: true, off: body.action === "off" });
    }
    case "handled": {
      const c = await updateCall(String(body.id), (x) => ({ ...x, handled: true, prospectId: body.prospectId ?? x.prospectId }));
      return c ? Response.json({ ok: true }) : Response.json({ error: "Appel introuvable." }, { status: 404 });
    }
    case "transfer": {
      const call = await getCall(String(body.id));
      if (!call || call.status !== "en cours") return Response.json({ error: "Cet appel n'est plus en cours." }, { status: 409 });
      const { meta } = await readMetaAndMemories();
      const agent = meta?.phoneAgents?.find((a) => a.id === call.agentId);
      const target = normalizeNumber(agent?.transferNumber ?? "") ?? normalizeNumber(agent?.onCallNumber ?? "");
      if (!target) return Response.json({ error: "Aucun numéro de transfert configuré pour cette secrétaire." }, { status: 400 });
      try {
        await referCall(call.id, target);
      } catch (err) {
        return Response.json({ error: `Transfert refusé : ${String(err).slice(0, 200)}` }, { status: 502 });
      }
      await updateCall(call.id, (x) => ({ ...x, status: "transféré", transferredTo: target }));
      await audit("phone.transfer", `Appel ${call.id.slice(0, 12)} repris par un humain`, request);
      return Response.json({ ok: true });
    }
    case "hangup": {
      const call = await getCall(String(body.id));
      if (!call || call.status !== "en cours") return Response.json({ error: "Cet appel n'est plus en cours." }, { status: 409 });
      try {
        await hangupCall(call.id);
      } catch (err) {
        return Response.json({ error: `Raccrochage refusé : ${String(err).slice(0, 200)}` }, { status: 502 });
      }
      await audit("phone.hangup", `Appel ${call.id.slice(0, 12)} raccroché par le patron`, request);
      return Response.json({ ok: true });
    }
    case "delete": {
      await deleteCall(String(body.id));
      await audit("phone.delete", `Appel ${String(body.id).slice(0, 12)} effacé`, request);
      return Response.json({ ok: true });
    }
    default:
      return Response.json({ error: "Action inconnue." }, { status: 400 });
  }
}
