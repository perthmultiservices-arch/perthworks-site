import { generateText } from "ai";
import { aiGuard, recordSpend } from "@/lib/server/guard";
import { getFastModel, isDemo } from "@/lib/server/providers";
import { MEMORY_CATEGORIES as CATEGORIES, type RosterItem, type UsageReport } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ExtractRequest {
  transcript: string;
  known: string[];
  roster: RosterItem[];
  bossName: string;
}

/**
 * Lit le dernier échange et en extrait les faits durables à retenir
 * (décisions, préférences du patron, infos clients, chiffres validés…).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as ExtractRequest | null;
  if (!body?.transcript) return Response.json({ memories: [] });
  const ids = new Set(body.roster.map((r) => r.id));

  if (isDemo()) {
    const firstLine = body.transcript.split("\n").find((l) => l.startsWith(`[${body.bossName}]`));
    const text = firstLine?.replace(/^\[[^\]]+\]\s*/, "").slice(0, 160);
    return Response.json({ memories: text ? [{ text: `${body.bossName} a demandé : ${text}`, scope: "team", category: "projet" }] : [] });
  }

  if (await aiGuard(request)) return Response.json({ memories: [] });
  const fast = getFastModel();
  if (!fast) return Response.json({ memories: [] });

  try {
    const { text, usage: u } = await generateText({
      model: fast.model,
      instructions: `Tu tiens la mémoire longue durée d'une agence marketing.
On te donne le dernier échange entre le patron (${body.bossName}) et l'équipe, et la liste de ce qui est DÉJÀ en mémoire.
Extrais de 0 à 5 informations DURABLES qui serviront plus tard : décisions prises, préférences ou consignes du patron, infos sur un client ou un projet, chiffres validés, règles de travail.
N'extrais PAS : les idées non validées, les politesses, ce qui est déjà en mémoire, ce qui ne servira plus demain.
Chaque info : une phrase autonome, compréhensible sans contexte, avec les noms propres et les dates.
Format : une ligne par info, "portée | catégorie | info". Portée : "equipe" (utile à tous) ou l'identifiant d'un salarié (utile surtout à lui). Catégorie parmi : décision, préférence, entreprise, client, projet, document, erreur, stratégie gagnante, autre. Identifiants possibles : ${body.roster
        .map((r) => r.id)
        .join(", ")}.
S'il n'y a rien à retenir, réponds exactement : RIEN`,
      prompt: `DÉJÀ EN MÉMOIRE :\n${body.known.slice(0, 30).map((k) => `- ${k}`).join("\n") || "(rien)"}\n\nDERNIER ÉCHANGE :\n${body.transcript.slice(-8000)}`,
      maxOutputTokens: 600,
      abortSignal: request.signal,
    });
    const usage: UsageReport = { provider: fast.provider, model: fast.id, inputTokens: u.inputTokens ?? 0, outputTokens: u.outputTokens ?? 0 };
    await recordSpend(usage);
    if (/^\s*RIEN\s*$/i.test(text)) return Response.json({ memories: [], usage });
    const memories = text
      .split("\n")
      .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
      .map((line) => {
        const parts = line.split("|").map((p) => p.trim());
        if (parts.length < 2) return null;
        const rawScope = parts[0].toLowerCase();
        const text = parts.slice(parts.length >= 3 ? 2 : 1).join(" | ").trim();
        const rawCat = parts.length >= 3 ? parts[1].toLowerCase() : "autre";
        const category = (CATEGORIES as string[]).includes(rawCat) ? rawCat : "autre";
        const scope = rawScope.startsWith("equip") || rawScope.startsWith("équip") || !ids.has(rawScope) ? "team" : rawScope;
        return { text, scope, category };
      })
      .filter((m): m is { text: string; scope: string; category: string } => Boolean(m && m.text.length > 8))
      .slice(0, 5);
    return Response.json({ memories, usage });
  } catch {
    return Response.json({ memories: [] });
  }
}
