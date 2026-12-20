import { generateText } from "ai";
import { aiGuard, recordSpend } from "@/lib/server/guard";
import { getFastModel, isDemo } from "@/lib/server/providers";
import type { UsageReport } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

interface SummarizeRequest {
  previous?: string;
  transcript: string;
  channelName: string;
}

/** Résumé glissant : condense les vieux messages d'un fil pour ne jamais les oublier. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as SummarizeRequest | null;
  if (!body?.transcript) return Response.json({ summary: null }, { status: 400 });

  if (isDemo()) {
    return Response.json({
      summary: `${body.previous ? body.previous + "\n" : ""}- (démo) ${body.transcript.split("\n").length} lignes résumées du fil #${body.channelName}.`,
    });
  }

  const blocked = await aiGuard(request);
  if (blocked) return blocked;
  const fast = getFastModel();
  if (!fast) return Response.json({ summary: null }, { status: 503 });

  try {
    const { text, usage: u } = await generateText({
      model: fast.model,
      instructions: `Tu résumes un fil de discussion d'une agence marketing pour que l'équipe s'en souvienne plus tard.
Fusionne le résumé existant et les nouveaux messages en UN résumé à puces, en français, de 25 lignes maximum.
Garde en priorité : décisions, demandes du patron, qui fait quoi, chiffres, noms de clients et de projets, questions restées ouvertes.
Supprime les politesses et les détails sans suite.`,
      prompt: `RÉSUMÉ EXISTANT DU FIL #${body.channelName} :\n${body.previous || "(aucun)"}\n\nNOUVEAUX MESSAGES À INTÉGRER :\n${body.transcript.slice(-30000)}`,
      maxOutputTokens: 1500,
      abortSignal: request.signal,
    });
    const usage: UsageReport = { provider: fast.provider, model: fast.id, inputTokens: u.inputTokens ?? 0, outputTokens: u.outputTokens ?? 0 };
    await recordSpend(usage);
    return Response.json({ summary: text.trim(), usage });
  } catch {
    return Response.json({ summary: null }, { status: 502 });
  }
}
