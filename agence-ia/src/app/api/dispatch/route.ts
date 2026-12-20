import { generateText } from "ai";
import { aiGuard, recordSpend } from "@/lib/server/guard";
import { getFastModel, isDemo } from "@/lib/server/providers";
import type { RosterItem, UsageReport } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface DispatchRequest {
  message: string;
  recent?: string;
  roster: RosterItem[];
  facilitator?: string;
}

const KEYWORDS: Record<string, string[]> = {
  Commercial: ["devis", "client", "prospect", "vente", "vendre", "relance", "prix", "tarif", "offre", "dm", "prospection", "rdv", "rendez-vous", "lead", "b2b"],
  "Administration & Finance": ["facture", "impayé", "compta", "comptabilité", "trésorerie", "dépense", "recette", "chiffre d'affaires", "ca", "urssaf", "tva", "rentabilité", "marge", "courrier", "administratif", "agenda", "contrat"],
  "Vidéo & Réseaux": ["vidéo", "video", "reel", "reels", "tiktok", "instagram", "insta", "montage", "drone", "short", "facebook", "vues", "algorithme", "hook", "publication", "communauté", "commentaire"],
  "Web & SEO": ["site", "seo", "google", "référencement", "fiche google", "avis", "mots-clés", "page", "wordpress", "netlify", "vercel", "code", "bug", "maps", "business profile"],
  "E-commerce": ["boutique", "shopify", "produit", "fournisseur", "chine", "e-commerce", "ecommerce", "fiche produit", "panier", "commande", "stock", "niche", "sourcing"],
  Création: ["slogan", "nom", "logo", "campagne", "idée", "concept", "texte", "script", "illustration", "image", "bd", "visuel", "rédaction", "affiche", "flyer", "charte"],
  "Data & Automatisation": ["chiffre", "marché", "concurrent", "tendance", "data", "étude", "statistique", "kpi", "automatisation", "automatiser", "workflow", "zapier", "make", "n8n", "tableau", "rapport"],
  Direction: ["plan", "stratégie", "priorité", "organiser", "projet", "mission", "planning", "réunion", "budget", "qualité", "sécurité", "risque", "décision"],
};

/** Mot entier uniquement (« ca » ne doit pas trouver « cadeau »). */
function has(text: string, word: string) {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-zà-ÿ0-9])${esc}([^a-zà-ÿ0-9]|$)`).test(text);
}

function heuristic(message: string, roster: RosterItem[], facilitator?: string): string[] {
  const text = message.toLowerCase();
  const scored = roster
    .map((r) => {
      const words = KEYWORDS[r.department ?? ""] ?? [];
      const roleWords = r.role.toLowerCase().split(/[^a-zà-ÿ0-9-]+/).filter((w) => w.length > 3);
      const score =
        words.filter((w) => has(text, w)).length * 2 + roleWords.filter((w) => has(text, w)).length;
      return { id: r.id, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) {
    const fallback = roster.find((r) => r.id === facilitator) ?? roster[0];
    return fallback ? [fallback.id] : [];
  }
  return scored.slice(0, 2).map((s) => s.id);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as DispatchRequest | null;
  if (!body?.message || !Array.isArray(body.roster) || body.roster.length === 0) {
    return Response.json({ ids: [] });
  }
  const { message, roster, recent, facilitator } = body;
  const valid = new Set(roster.map((r) => r.id));

  // garde-fou serveur : si l'IA est bloquée, on aiguille par mots-clés (gratuit) ; la réponse sera refusée ensuite
  const fast = isDemo() || (await aiGuard(request)) ? null : getFastModel();
  if (!fast) return Response.json({ ids: heuristic(message, roster, facilitator), via: "mots-clés" });

  try {
    const { text, usage: u } = await generateText({
      model: fast.model,
      instructions: `Tu es l'accueil d'une agence marketing. On te donne un message du patron posté dans le canal commun et la liste de l'équipe.
Choisis qui doit répondre : 1 personne si la demande est simple, 2 ou 3 si elle touche plusieurs métiers. Jamais plus de 3.
Réponds UNIQUEMENT avec les identifiants séparés par des virgules, sans rien d'autre. Exemple : max,nina`,
      prompt: `ÉQUIPE :\n${roster.map((r) => `${r.id} — ${r.name}, ${r.role}`).join("\n")}\n\n${
        recent ? `DERNIERS ÉCHANGES :\n${recent.slice(-2000)}\n\n` : ""
      }MESSAGE DU PATRON :\n${message.slice(0, 3000)}`,
      maxOutputTokens: 200,
      abortSignal: request.signal,
    });
    const usage: UsageReport = { provider: fast.provider, model: fast.id, inputTokens: u.inputTokens ?? 0, outputTokens: u.outputTokens ?? 0 };
    await recordSpend(usage);
    const ids = Array.from(new Set((text.toLowerCase().match(/[a-z0-9_-]+/g) ?? []).filter((id) => valid.has(id)))).slice(0, 3);
    if (ids.length > 0) return Response.json({ ids, via: fast.id, usage });
  } catch {
    // on retombe sur l'aiguillage par mots-clés
  }
  return Response.json({ ids: heuristic(message, roster, facilitator), via: "mots-clés" });
}
