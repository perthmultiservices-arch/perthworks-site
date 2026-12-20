import type { Quote, QuoteLine } from "../types";
import { applyBp, divRound } from "./money";

export interface QuoteTotals {
  /** Total HT des lignes avant remise. */
  subtotal: number;
  discount: number;
  /** Total HT après remise. */
  net: number;
  /** TVA par taux (points de base → centimes), calculée après remise. */
  vatByRate: { vatBp: number; base: number; vat: number }[];
  vat: number;
  total: number;
  deposit: number;
  balance: number;
}

/** Montant HT d'une ligne : quantité (millièmes) × prix unitaire, arrondi au centime. */
export function lineTotal(line: Pick<QuoteLine, "qtyMilli" | "unitCents">): number {
  return divRound(line.qtyMilli * line.unitCents, 1000);
}

/**
 * Totaux d'un devis. La remise globale est répartie sur chaque taux de TVA
 * au prorata, et le reste d'arrondi est porté par le dernier taux : la somme
 * des bases est toujours exactement égale au net.
 */
export function quoteTotals(q: Pick<Quote, "lines" | "discountBp" | "depositBp">): QuoteTotals {
  const byRate = new Map<number, number>();
  for (const l of q.lines) byRate.set(l.vatBp, (byRate.get(l.vatBp) ?? 0) + lineTotal(l));
  const subtotal = [...byRate.values()].reduce((a, b) => a + b, 0);
  const discount = applyBp(subtotal, Math.min(Math.max(q.discountBp, 0), 10_000));
  const net = subtotal - discount;

  const rates = [...byRate.entries()].sort((a, b) => a[0] - b[0]);
  const vatByRate: QuoteTotals["vatByRate"] = [];
  let allotted = 0;
  rates.forEach(([vatBp, gross], i) => {
    const base = i === rates.length - 1 ? net - allotted : subtotal === 0 ? 0 : divRound(gross * net, subtotal);
    allotted += base;
    vatByRate.push({ vatBp, base, vat: applyBp(base, vatBp) });
  });
  const vat = vatByRate.reduce((a, r) => a + r.vat, 0);
  const total = net + vat;
  const deposit = applyBp(total, Math.min(Math.max(q.depositBp, 0), 10_000));
  return { subtotal, discount, net, vatByRate, vat, total, deposit, balance: total - deposit };
}

/** Prochain numéro de devis pour une entreprise : D-AAAA-NNN (suite propre à chaque année). */
export function nextQuoteNumber(existing: Pick<Quote, "number" | "companyId">[], companyId: string, now = new Date()): string {
  const year = now.getFullYear();
  const prefix = `D-${year}-`;
  const max = existing
    .filter((q) => q.companyId === companyId && q.number.startsWith(prefix))
    .reduce((m, q) => Math.max(m, Number(q.number.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/** Devis en texte (Markdown) pour export ou copie. Aucun envoi n'est fait. */
export function quoteMarkdown(q: Quote, companyName: string, prospectName: string | undefined, fmt: (c: number) => string): string {
  const t = quoteTotals(q);
  const rows = q.lines
    .map((l) => `| ${l.label.replace(/\|/g, "/")} | ${(l.qtyMilli / 1000).toLocaleString("fr-FR")} | ${fmt(l.unitCents)} | ${(l.vatBp / 100).toLocaleString("fr-FR")} % | ${fmt(lineTotal(l))} |`)
    .join("\n");
  return [
    `# Devis ${q.number} — ${q.title}`,
    ``,
    `**Émetteur :** ${companyName}  `,
    prospectName ? `**Client :** ${prospectName}  ` : "",
    `**Date :** ${new Date(q.createdAt).toLocaleDateString("fr-FR")}  `,
    q.validUntil ? `**Valable jusqu'au :** ${new Date(q.validUntil).toLocaleDateString("fr-FR")}` : "",
    ``,
    `| Désignation | Qté | Prix unitaire HT | TVA | Total HT |`,
    `|---|---|---|---|---|`,
    rows,
    ``,
    `- Total HT : ${fmt(t.subtotal)}`,
    t.discount ? `- Remise : −${fmt(t.discount)}\n- Net HT : ${fmt(t.net)}` : "",
    ...t.vatByRate.map((r) => `- TVA ${(r.vatBp / 100).toLocaleString("fr-FR")} % sur ${fmt(r.base)} : ${fmt(r.vat)}`),
    `- **Total TTC : ${fmt(t.total)}**`,
    t.deposit ? `- Acompte à la commande : ${fmt(t.deposit)}\n- Solde : ${fmt(t.balance)}` : "",
    q.notes ? `\n${q.notes}` : "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}
