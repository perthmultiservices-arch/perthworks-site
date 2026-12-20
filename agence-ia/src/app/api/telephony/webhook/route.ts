import { after } from "next/server";
import { audit } from "@/lib/server/audit";
import { currentBlock } from "@/lib/server/guard";
import { readMetaAndMemories } from "@/lib/server/workspace-store";
import { verifyWebhook } from "@/lib/server/telephony/signature";
import {
  activeCalls,
  alreadySeen,
  callerTooFrequent,
  callStarted,
  createCall,
  maxConcurrent,
  phoneOff,
  updateCall,
  type CallRecord,
} from "@/lib/server/telephony/calls";
import { acceptCall, followCall, rejectCall } from "@/lib/server/telephony/openai-sip";
import { buildInstructions, callContext, findAgentForNumber, normalizeNumber, sipHeader } from "@/lib/telephony/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Le suivi d'un appel tourne dans cette fonction : on lui laisse le maximum permis par l'hébergeur. */
export const maxDuration = 800;

const MAX_BODY = 64_000;

interface IncomingEvent {
  id?: string;
  type?: string;
  data?: { call_id?: string; sip_headers?: { name: string; value: string }[] };
}

export async function POST(request: Request) {
  const secret = process.env.OPENAI_WEBHOOK_SECRET?.trim();
  if (!secret || !process.env.OPENAI_API_KEY?.trim()) return Response.json({ error: "Standard non configuré." }, { status: 503 });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "Trop gros." }, { status: 413 });
  const check = verifyWebhook(raw, request.headers, secret);
  if (!check.ok) {
    await audit("webhook.invalid", check.reason, request);
    return Response.json({ error: "Signature refusée." }, { status: 400 });
  }
  // OpenAI peut renvoyer la même notification : une seule prise en compte
  if (await alreadySeen(check.id)) return Response.json({ ok: true, duplicate: true });

  let event: IncomingEvent;
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ error: "JSON invalide." }, { status: 400 });
  }
  if (event.type !== "realtime.call.incoming" || !event.data?.call_id) return Response.json({ ok: true, ignored: event.type });

  const callId = event.data.call_id;
  const fromRaw = sipHeader(event.data.sip_headers, "From");
  const toRaw = sipHeader(event.data.sip_headers, "To");
  const from = fromRaw ? (normalizeNumber(fromRaw) ?? undefined) : undefined;
  const to = toRaw ? (normalizeNumber(toRaw) ?? undefined) : undefined;

  const { meta } = await readMetaAndMemories().catch(() => ({ meta: null }));
  const agent = findAgentForNumber(meta?.phoneAgents ?? [], to);
  const company = agent ? meta?.companies.find((c) => c.id === agent.companyId) : undefined;
  const ctx = agent ? callContext(agent) : { open: false };

  const record: CallRecord = {
    id: callId,
    companyId: agent?.companyId ?? null,
    agentId: agent?.id ?? null,
    agentName: agent?.name,
    from,
    to,
    startedAt: Date.now(),
    status: "en cours",
    open: ctx.open,
    transcript: [],
    costUsd: null,
    handled: false,
  };

  // Ordre des refus : chaque refus libère la ligne pour le renvoi de secours de l'opérateur.
  const refusal = await (async (): Promise<{ code: number; status: CallRecord["status"]; reason: string } | null> => {
    if (!agent || !company) return { code: 404, status: "refusé", reason: `Numéro appelé non attribué (${to ?? "inconnu"})` };
    if (await phoneOff()) return { code: 480, status: "manqué", reason: "Standard coupé par le patron" };
    if (!agent.enabled) return { code: 480, status: "manqué", reason: `Secrétaire « ${agent.name} » désactivée` };
    const block = await currentBlock();
    if (block) return { code: 480, status: "manqué", reason: block };
    if (!ctx.open && agent.afterHours === "refuser") return { code: 480, status: "manqué", reason: "Hors horaires (réglé sur « ne pas décrocher »)" };
    if (await callerTooFrequent(from)) return { code: 486, status: "refusé", reason: "Trop d'appels de ce numéro en une heure" };
    if ((await activeCalls()) >= maxConcurrent()) return { code: 486, status: "manqué", reason: `Toutes les lignes sont occupées (${maxConcurrent()} appels simultanés)` };
    return null;
  })();

  if (refusal) {
    await createCall({ ...record, status: refusal.status, reason: refusal.reason, endedAt: Date.now() });
    await rejectCall(callId, refusal.code).catch((err) => console.error("[téléphone] refus impossible", err));
    await audit("phone.rejected", refusal.reason, request);
    return Response.json({ ok: true, rejected: refusal.code });
  }

  const instructions = buildInstructions(agent!, company!, ctx);
  try {
    await acceptCall(callId, agent!, instructions);
  } catch (err) {
    await createCall({ ...record, status: "erreur", reason: String(err).slice(0, 300), endedAt: Date.now() });
    return Response.json({ error: "Décroché impossible." }, { status: 502 });
  }
  await createCall(record);
  await callStarted();

  const budgetMs = (maxDuration - 20) * 1000;
  after(() =>
    followCall(callId, agent!, ctx, budgetMs).catch(async (err) => {
      await updateCall(callId, (c) => ({ ...c, status: "erreur", reason: String(err).slice(0, 300), endedAt: Date.now() }));
    }),
  );
  return Response.json({ ok: true, accepted: true });
}
