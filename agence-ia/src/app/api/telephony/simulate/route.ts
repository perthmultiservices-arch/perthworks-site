import { generateText, jsonSchema, stepCountIs, tool } from "ai";
import { aiGuard, recordSpend } from "@/lib/server/guard";
import { getFastModel, isDemo } from "@/lib/server/providers";
import {
  buildInstructions,
  callContext,
  inServiceArea,
  mergeLead,
  PHONE_TOOLS,
  TEST_PROFILES,
  type CallLead,
  type CallTurn,
} from "@/lib/telephony/agent";
import type { PhoneAgent, UsageReport } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

interface SimulateRequest {
  /** "secretaire" : la secrétaire répond. "appelant" : une IA joue l'appelant du profil choisi. */
  role: "secretaire" | "appelant";
  agent: PhoneAgent;
  company: { name: string; description?: string };
  turns: CallTurn[];
  lead?: CallLead;
  profileId?: string;
}

function complete(b: SimulateRequest | null): b is SimulateRequest {
  return Boolean(
    b &&
      (b.role === "secretaire" || b.role === "appelant") &&
      b.agent &&
      typeof b.agent.name === "string" &&
      Array.isArray(b.agent.hours) &&
      b.company &&
      typeof b.company.name === "string" &&
      Array.isArray(b.turns) &&
      b.turns.length <= 80,
  );
}

const clip = (s: unknown, n = 4000) => String(s ?? "").slice(0, n);

/**
 * Appel test en texte : mêmes consignes et mêmes outils que la vraie secrétaire,
 * mais rien ne part au téléphone (transfert et raccrochage sont seulement notés).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as SimulateRequest | null;
  if (!complete(body)) return Response.json({ error: "Demande incomplète." }, { status: 400 });
  const { agent, company } = body;
  const turns = body.turns.map((t) => ({ role: t.role, text: clip(t.text, 2000) }));
  const profile = TEST_PROFILES.find((p) => p.id === body.profileId);

  if (isDemo()) {
    if (body.role === "appelant") {
      return Response.json({ text: "(démo) Bonjour, j'ai un souci et j'aimerais qu'on me rappelle. Je m'appelle Paul Martin, 06 12 34 56 78.", simulated: true });
    }
    const first = !turns.some((t) => t.role === "secretaire");
    const lead = first ? body.lead : mergeLead(body.lead, { need: clip(turns.filter((t) => t.role === "appelant").map((t) => t.text).join(" "), 300) || "Demande de rappel", urgency: "normale", summary: "(démo) Réponse simulée : l'appelant souhaite être rappelé. Aucune IA n'a été appelée." });
    return Response.json({
      text: first ? agent.greeting || `Bonjour, je suis ${agent.name}, l'assistante virtuelle de ${company.name}.` : "(démo) Merci, je note votre demande et un conseiller vous rappellera. Pouvez-vous me confirmer votre numéro ?",
      lead,
      events: first ? [] : ["Demande enregistrée (réponse simulée)"],
      simulated: true,
    });
  }

  const blocked = await aiGuard(request);
  if (blocked) return blocked;
  const fast = getFastModel();
  if (!fast) return Response.json({ error: "Aucune clé d'IA configurée : le test a besoin d'un cerveau (ou lance l'appli en DEMO_MODE=1)." }, { status: 503 });

  const usage = (u: { inputTokens?: number; outputTokens?: number }): UsageReport => ({ provider: fast.provider, model: fast.id, inputTokens: u.inputTokens ?? 0, outputTokens: u.outputTokens ?? 0 });

  try {
    if (body.role === "appelant") {
      const { text, totalUsage } = await generateText({
        model: fast.model,
        instructions: `Tu joues un appelant pour entraîner une secrétaire virtuelle de l'entreprise « ${company.name} ». ${profile?.brief ?? "Tu es un client ordinaire avec une demande réaliste pour cette entreprise."}
Invente des coordonnées fictives cohérentes (jamais de vraies personnes). Réponds seulement par ta prochaine phrase d'appelant, à l'oral, 1 à 3 phrases, sans didascalies.`,
        messages: turns.length
          ? turns.filter((t) => t.role !== "outil").map((t) => ({ role: t.role === "appelant" ? ("assistant" as const) : ("user" as const), content: t.text }))
          : [{ role: "user" as const, content: "(la ligne sonne, la secrétaire n'a pas encore parlé : commence par une phrase d'attente comme « Allô ? »)" }],
        maxOutputTokens: 300,
        abortSignal: request.signal,
      });
      const report = usage(totalUsage);
      await recordSpend(report);
      return Response.json({ text: text.trim(), usage: report });
    }

    const ctx = callContext(agent);
    let lead: CallLead | undefined = body.lead;
    const events: string[] = [];
    const def = (name: string) => PHONE_TOOLS.find((t) => t.name === name)!;
    const tools = {
      enregistrer_demande: tool({
        description: def("enregistrer_demande").description,
        inputSchema: jsonSchema<CallLead>(def("enregistrer_demande").parameters as never),
        execute: async (args: CallLead) => {
          lead = mergeLead(lead, args);
          const area = inServiceArea(agent.serviceArea, args.postcode);
          events.push(`Demande enregistrée (${args.urgency ?? "urgence non précisée"})`);
          return { enregistre: true, dansLaZone: area };
        },
      }),
      verifier_zone: tool({
        description: def("verifier_zone").description,
        inputSchema: jsonSchema<{ postcode: string }>(def("verifier_zone").parameters as never),
        execute: async ({ postcode }: { postcode: string }) => {
          const area = inServiceArea(agent.serviceArea, postcode);
          events.push(`Zone vérifiée : ${postcode} → ${area === null ? "inconnue" : area ? "desservie" : "hors zone"}`);
          return { dansLaZone: area };
        },
      }),
      transferer_vers_humain: tool({
        description: def("transferer_vers_humain").description,
        inputSchema: jsonSchema<{ reason: string }>(def("transferer_vers_humain").parameters as never),
        execute: async ({ reason }: { reason: string }) => {
          events.push(ctx.transferTarget ? `Transfert demandé vers ${ctx.transferTarget} (test : non effectué) — ${reason}` : `Transfert demandé mais personne n'est joignable — ${reason}`);
          return ctx.transferTarget ? { possible: true } : { possible: false, consigne: "Personne n'est joignable : prends un message détaillé et dis qu'on rappellera." };
        },
      }),
      terminer_appel: tool({
        description: def("terminer_appel").description,
        inputSchema: jsonSchema<Record<string, never>>(def("terminer_appel").parameters as never),
        execute: async () => {
          events.push("Fin d'appel demandée (test)");
          return { ok: true };
        },
      }),
    };

    const { text, totalUsage } = await generateText({
      model: fast.model,
      instructions: `${buildInstructions(agent, { name: company.name, description: company.description ?? "" }, ctx)}

MODE TEST : cet appel est un entraînement écrit. Réponds comme à l'oral, phrases courtes, sans mise en forme. Si la conversation commence, dis ton message d'accueil.`,
      messages: turns.length
        ? turns.filter((t) => t.role !== "outil").map((t) => ({ role: t.role === "appelant" ? ("user" as const) : ("assistant" as const), content: t.text }))
        : [{ role: "user" as const, content: "(l'appel vient d'être décroché)" }],
      tools,
      stopWhen: stepCountIs(4),
      maxOutputTokens: 600,
      abortSignal: request.signal,
    });
    const report = usage(totalUsage);
    await recordSpend(report);
    return Response.json({ text: text.trim(), lead, events, usage: report });
  } catch {
    return Response.json({ error: "Le cerveau n'a pas répondu. Réessaie." }, { status: 502 });
  }
}
