import "server-only";
import WebSocket from "ws";
import { recordSpendUsd } from "../guard";
import { callEnded, costPerMinute, updateCall, type CallRecord } from "./calls";
import { inServiceArea, mergeLead, PHONE_TOOLS, type CallContext, type CallLead } from "@/lib/telephony/agent";
import type { PhoneAgent } from "@/lib/types";

/**
 * Pilotage d'un appel SIP reçu par OpenAI Realtime (API « /v1/realtime/calls »).
 * Endpoints vérifiés dans la référence officielle (décembre 2026) : accept, reject, refer, hangup,
 * et canal serveur wss://api.openai.com/v1/realtime?call_id=… .
 * Noms d'événements de transcription et d'appel d'outil : lus de deux façons (événement dédié
 * ET contenu de « response.done ») car la documentation lue ne les confirmait pas mot pour mot.
 */
const API = "https://api.openai.com/v1/realtime/calls";

export const realtimeModel = () => process.env.OPENAI_REALTIME_MODEL?.trim() || "gpt-realtime-2.1";
export const transcribeModel = () => process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-transcribe";

function key(): string {
  const k = process.env.OPENAI_API_KEY?.trim();
  if (!k) throw new Error("OPENAI_API_KEY manquante");
  return k;
}

async function post(path: string, body?: unknown): Promise<void> {
  const res = await fetch(`${API}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`OpenAI ${path} → ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
}

const enc = encodeURIComponent;
export const rejectCall = (id: string, statusCode: number) => post(`${enc(id)}/reject`, { status_code: statusCode });
export const hangupCall = (id: string) => post(`${enc(id)}/hangup`);
/** Transfert : le numéro doit être au format international (+…). */
export const referCall = (id: string, e164: string) => post(`${enc(id)}/refer`, { target_uri: `tel:${e164}` });

export function sessionConfig(agent: PhoneAgent, instructions: string) {
  return {
    type: "realtime",
    model: realtimeModel(),
    instructions,
    audio: {
      input: { transcription: { model: transcribeModel() }, turn_detection: { type: "semantic_vad" } },
      output: { voice: agent.voice },
    },
    tools: PHONE_TOOLS,
    tool_choice: "auto",
  };
}

export const acceptCall = (id: string, agent: PhoneAgent, instructions: string) => post(`${enc(id)}/accept`, sessionConfig(agent, instructions));

interface ToolCall {
  call_id: string;
  name: string;
  arguments: string;
}

/** Fusionne une demande partielle sans effacer ce qui était déjà noté. */

/**
 * Suit l'appel jusqu'à sa fin : transcription, outils (demande, zone, transfert, fin), durée maximale.
 * `budgetMs` = temps que la fonction serveur peut encore tenir (au-delà, l'appel continue chez
 * OpenAI mais n'est plus suivi : c'est noté dans la fiche).
 */
export function followCall(callId: string, agent: PhoneAgent, ctx: CallContext, budgetMs: number): Promise<void> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`wss://api.openai.com/v1/realtime?call_id=${enc(callId)}`, { headers: { Authorization: `Bearer ${key()}` } });
    const handled = new Set<string>();
    const started = Date.now();
    let finalStatus: CallRecord["status"] | null = null;
    let note: string | undefined;
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const push = (role: "appelant" | "secretaire" | "outil", text: string) =>
      text.trim() && updateCall(callId, (c) => ({ ...c, transcript: [...c.transcript, { role, text: text.trim(), at: Date.now() }].slice(-400) })).catch(() => {});
    const send = (ev: unknown) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(ev));
    const reply = (callIdTool: string, output: unknown, continueTalking = true) => {
      send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callIdTool, output: JSON.stringify(output) } });
      if (continueTalking) send({ type: "response.create" });
    };

    async function runTool(t: ToolCall) {
      if (handled.has(t.call_id)) return;
      handled.add(t.call_id);
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(t.arguments || "{}");
      } catch {
        /* arguments illisibles : on répond quand même */
      }
      try {
        if (t.name === "enregistrer_demande") {
          const lead = args as CallLead;
          const area = agent.serviceArea ? inServiceArea(agent.serviceArea, lead.postcode ?? lead.address) : null;
          await updateCall(callId, (c) => ({ ...c, lead: mergeLead(c.lead, lead), inArea: area ?? c.inArea ?? null }));
          await push("outil", `Demande enregistrée (${lead.urgency ?? "urgence non précisée"})`);
          reply(t.call_id, { enregistre: true, dansLaZone: area });
        } else if (t.name === "verifier_zone") {
          const area = inServiceArea(agent.serviceArea, String(args.postcode ?? ""));
          await updateCall(callId, (c) => ({ ...c, inArea: area }));
          reply(t.call_id, { dansLaZone: area, consigne: area === false ? "Hors zone : explique-le poliment et prends quand même les coordonnées." : area === null ? "Zone inconnue : ne promets rien, un humain vérifiera." : "Dans la zone." });
        } else if (t.name === "transferer_vers_humain") {
          if (!ctx.transferTarget) {
            reply(t.call_id, { possible: false, consigne: "Personne n'est joignable : prends un message détaillé et dis qu'on rappellera." });
            return;
          }
          reply(t.call_id, { possible: true }, false);
          await push("outil", `Transfert demandé : ${String(args.reason ?? "")}`);
          timers.push(
            setTimeout(() => {
              referCall(callId, ctx.transferTarget!)
                .then(() => {
                  finalStatus = "transféré";
                  return updateCall(callId, (c) => ({ ...c, status: "transféré", transferredTo: ctx.transferTarget }));
                })
                .catch((err) => {
                  note = `Transfert impossible : ${String(err).slice(0, 150)}`;
                  send({ type: "response.create" });
                });
            }, 2500),
          );
        } else if (t.name === "terminer_appel") {
          reply(t.call_id, { ok: true }, false);
          timers.push(setTimeout(() => hangupCall(callId).catch(() => {}), 4000));
        } else {
          reply(t.call_id, { erreur: "outil inconnu" });
        }
      } catch (err) {
        reply(t.call_id, { erreur: "enregistrement impossible, continue et prends les informations oralement" });
        note = `Erreur d'outil : ${String(err).slice(0, 150)}`;
      }
    }

    async function finish(reason?: string) {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      const minutes = (Date.now() - started) / 60000;
      const price = costPerMinute();
      const cost = price === null ? null : Math.round(minutes * price * 100) / 100;
      if (cost) await recordSpendUsd(cost);
      await updateCall(callId, (c) => ({
        ...c,
        status: finalStatus ?? (c.status === "en cours" ? "terminé" : c.status),
        endedAt: Date.now(),
        costUsd: cost,
        reason: [c.reason, note, reason].filter(Boolean).join(" · ") || undefined,
      })).catch(() => {});
      await callEnded().catch(() => {});
      resolve();
    }

    ws.on("open", () => {
      // la secrétaire parle la première (message d'accueil)
      send({ type: "response.create" });
      const maxMs = Math.max(1, agent.maxCallMinutes) * 60_000;
      timers.push(
        setTimeout(() => {
          note = `Durée maximale atteinte (${agent.maxCallMinutes} min)`;
          hangupCall(callId).catch(() => {});
        }, maxMs),
      );
      if (budgetMs < maxMs) {
        timers.push(
          setTimeout(() => {
            void finish("Suivi interrompu (limite de durée de la fonction serveur) : l'appel a pu continuer sans être enregistré.");
            ws.close();
          }, budgetMs),
        );
      }
    });

    ws.on("message", (data) => {
      let ev: Record<string, unknown>;
      try {
        ev = JSON.parse(String(data));
      } catch {
        return;
      }
      const type = String(ev.type ?? "");
      if (type === "conversation.item.input_audio_transcription.completed") void push("appelant", String(ev.transcript ?? ""));
      else if (type === "response.output_audio_transcript.done") void push("secretaire", String(ev.transcript ?? ""));
      else if (type === "response.function_call_arguments.done") void runTool(ev as unknown as ToolCall);
      else if (type === "response.done") {
        const out = ((ev.response as { output?: unknown[] } | undefined)?.output ?? []) as Record<string, unknown>[];
        for (const item of out) if (item.type === "function_call") void runTool(item as unknown as ToolCall);
      } else if (type === "error") note = `Erreur OpenAI : ${JSON.stringify(ev.error ?? ev).slice(0, 200)}`;
    });

    ws.on("close", () => void finish());
    ws.on("error", (err) => {
      note = `Connexion de suivi perdue : ${String(err).slice(0, 150)}`;
      void finish();
    });
  });
}
