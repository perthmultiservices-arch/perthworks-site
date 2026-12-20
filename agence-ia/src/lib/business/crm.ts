import type { Prospect, ProspectStage, Quote } from "../types";
import { quoteTotals } from "./quotes";

const DAY = 86_400_000;

export const STAGES: { id: ProspectStage; label: string; color: string }[] = [
  { id: "nouveau", label: "Nouveau", color: "#64748b" },
  { id: "contacte", label: "Contacté", color: "#2563eb" },
  { id: "qualifie", label: "Qualifié", color: "#7c3aed" },
  { id: "proposition", label: "Proposition", color: "#d97706" },
  { id: "gagne", label: "Gagné", color: "#16a34a" },
  { id: "perdu", label: "Perdu", color: "#dc2626" },
];

export const stageLabel = (s: ProspectStage) => STAGES.find((x) => x.id === s)?.label ?? s;

export interface ScorePart {
  label: string;
  points: number;
}

/**
 * Note de 0 à 100, calculée par des règles fixes (pas par une IA) pour que chaque
 * point soit explicable : besoin, budget, échéance, coordonnées, avancement, fraîcheur.
 */
export function scoreProspect(p: Prospect, now = Date.now()): { score: number; parts: ScorePart[] } {
  if (p.optOut) return { score: 0, parts: [{ label: "A refusé ou s'est désinscrit", points: 0 }] };
  if (p.stage === "perdu") return { score: 0, parts: [{ label: "Marqué perdu", points: 0 }] };
  const parts: ScorePart[] = [];
  if (p.need && p.need.trim().length >= 10) parts.push({ label: "Besoin décrit", points: 20 });
  if (p.budgetCents && p.budgetCents > 0) {
    parts.push({ label: "Budget annoncé", points: 15 });
    if (p.budgetCents >= 500_000) parts.push({ label: "Budget ≥ 5 000", points: 10 });
  }
  if (p.deadline) {
    const days = (Date.parse(p.deadline) - now) / DAY;
    if (days >= 0 && days <= 90) parts.push({ label: "Échéance dans les 3 mois", points: 15 });
    else if (days > 90) parts.push({ label: "Échéance connue", points: 5 });
  }
  if (p.email || p.phone) parts.push({ label: "Coordonnées connues", points: 10 });
  const stagePts: Record<ProspectStage, number> = { nouveau: 0, contacte: 5, qualifie: 15, proposition: 20, gagne: 30, perdu: 0 };
  if (stagePts[p.stage]) parts.push({ label: `Étape : ${stageLabel(p.stage)}`, points: stagePts[p.stage] });
  if (p.lastContactAt) {
    const idle = (now - p.lastContactAt) / DAY;
    if (idle <= 14) parts.push({ label: "Contact récent (≤ 14 j)", points: 10 });
    else if (idle > 45) parts.push({ label: "Sans contact depuis plus de 45 j", points: -10 });
  }
  const score = Math.max(0, Math.min(100, parts.reduce((a, x) => a + x.points, 0)));
  return { score, parts };
}

export type OpportunityKind = "devis-sans-reponse" | "devis-expire-bientot" | "devis-expire" | "prospect-oublie" | "action-en-retard" | "nouveau-non-traite";

export interface Opportunity {
  kind: OpportunityKind;
  label: string;
  detail: string;
  prospectId?: string;
  quoteId?: string;
  /** Montant en jeu en centimes (TTC du devis) si connu. */
  amountCents?: number;
  /** Ancienneté en jours (pour trier). */
  days: number;
}

export interface RecoveryRules {
  quoteNoReplyDays: number;
  forgottenDays: number;
  newUntreatedDays: number;
  expiringWithinDays: number;
}

export const DEFAULT_RECOVERY: RecoveryRules = { quoteNoReplyDays: 7, forgottenDays: 21, newUntreatedDays: 3, expiringWithinDays: 5 };

/**
 * Repère ce qui peut encore être récupéré. Les prospects qui ont refusé ou se sont
 * désinscrits ne sont JAMAIS proposés, ni leurs devis.
 */
export function findOpportunities(
  prospects: Prospect[],
  quotes: Quote[],
  now = Date.now(),
  rules: RecoveryRules = DEFAULT_RECOVERY,
): Opportunity[] {
  const byId = new Map(prospects.map((p) => [p.id, p]));
  const blocked = (id?: string) => (id ? byId.get(id)?.optOut === true : false);
  const out: Opportunity[] = [];
  const today = new Date(now).toISOString().slice(0, 10);

  for (const q of quotes) {
    if (blocked(q.prospectId)) continue;
    const who = q.prospectId ? byId.get(q.prospectId)?.name : undefined;
    const amount = quoteTotals(q).total;
    if (q.status === "envoye") {
      const sentDays = q.sentAt ? Math.floor((now - q.sentAt) / DAY) : 0;
      if (q.validUntil && q.validUntil < today) {
        out.push({ kind: "devis-expire", label: `Devis ${q.number} expiré sans réponse`, detail: `${who ?? "Client"} — valable jusqu'au ${q.validUntil}`, quoteId: q.id, prospectId: q.prospectId, amountCents: amount, days: sentDays });
        continue;
      }
      if (q.validUntil) {
        const left = Math.ceil((Date.parse(q.validUntil) - now) / DAY);
        if (left >= 0 && left <= rules.expiringWithinDays) {
          out.push({ kind: "devis-expire-bientot", label: `Devis ${q.number} expire dans ${left} j`, detail: `${who ?? "Client"} — pas encore de réponse`, quoteId: q.id, prospectId: q.prospectId, amountCents: amount, days: sentDays });
          continue;
        }
      }
      if (sentDays >= rules.quoteNoReplyDays) {
        out.push({ kind: "devis-sans-reponse", label: `Devis ${q.number} sans réponse depuis ${sentDays} j`, detail: who ?? "Client non renseigné", quoteId: q.id, prospectId: q.prospectId, amountCents: amount, days: sentDays });
      }
    }
  }

  const withOpenQuote = new Set(out.map((o) => o.prospectId).filter(Boolean));
  for (const p of prospects) {
    if (p.optOut || p.stage === "gagne" || p.stage === "perdu") continue;
    if (p.nextActionAt && p.nextActionAt < today) {
      const late = Math.floor((now - Date.parse(p.nextActionAt)) / DAY);
      out.push({ kind: "action-en-retard", label: `Action prévue en retard de ${late} j`, detail: `${p.name}${p.nextAction ? ` — ${p.nextAction}` : ""}`, prospectId: p.id, amountCents: p.budgetCents, days: late });
      continue;
    }
    if (withOpenQuote.has(p.id)) continue;
    if (p.stage === "nouveau" && !p.lastContactAt) {
      const age = Math.floor((now - p.createdAt) / DAY);
      if (age >= rules.newUntreatedDays) out.push({ kind: "nouveau-non-traite", label: `Demande non traitée depuis ${age} j`, detail: p.name, prospectId: p.id, amountCents: p.budgetCents, days: age });
      continue;
    }
    const last = p.lastContactAt ?? p.createdAt;
    const idle = Math.floor((now - last) / DAY);
    if (idle >= rules.forgottenDays) out.push({ kind: "prospect-oublie", label: `Sans contact depuis ${idle} j`, detail: `${p.name} — étape ${stageLabel(p.stage)}`, prospectId: p.id, amountCents: p.budgetCents, days: idle });
  }

  return out.sort((a, b) => (b.amountCents ?? 0) - (a.amountCents ?? 0) || b.days - a.days);
}

/** Chiffres du tunnel commercial d'une entreprise. Montants en centimes. */
export function pipelineStats(prospects: Prospect[], quotes: Quote[]) {
  const totals = quotes.map((q) => ({ q, total: quoteTotals(q).total }));
  const sum = (st: Quote["status"]) => totals.filter((x) => x.q.status === st).reduce((a, x) => a + x.total, 0);
  const decided = quotes.filter((q) => q.status === "accepte" || q.status === "refuse").length;
  const won = quotes.filter((q) => q.status === "accepte").length;
  return {
    prospects: prospects.length,
    active: prospects.filter((p) => !p.optOut && p.stage !== "gagne" && p.stage !== "perdu").length,
    pendingCents: sum("envoye"),
    wonCents: sum("accepte"),
    lostCents: sum("refuse"),
    /** Taux de transformation des devis décidés, en points de base, ou null si aucun. */
    winRateBp: decided ? Math.round((won / decided) * 10_000) : null,
  };
}
