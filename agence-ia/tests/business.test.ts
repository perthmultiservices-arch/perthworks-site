import { describe, expect, it } from "vitest";
import { applyBp, divRound, parseMoney, parsePercent, parseQty } from "@/lib/business/money";
import { lineTotal, nextQuoteNumber, quoteTotals } from "@/lib/business/quotes";
import { findOpportunities, pipelineStats, scoreProspect } from "@/lib/business/crm";
import { assessRisks, emptySimulation, runAll } from "@/lib/business/simulator";
import type { Prospect, Quote } from "@/lib/types";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T12:00:00Z");

describe("argent", () => {
  it("arrondit au centime de façon stable", () => {
    expect(divRound(5, 2)).toBe(3);
    expect(divRound(-5, 2)).toBe(-3);
    expect(applyBp(1999, 2000)).toBe(400); // 19,99 × 20 % = 3,998 → 4,00
    expect(applyBp(1000, 550)).toBe(55);
  });

  it("lit les saisies françaises", () => {
    expect(parseMoney("1 234,56 €")).toBe(123456);
    expect(parseMoney("1.234,5")).toBe(123450);
    expect(parseMoney("12")).toBe(1200);
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("1,234")).toBeNull();
    expect(parsePercent("5,5")).toBe(550);
    expect(parseQty("1,5")).toBe(1500);
  });
});

const line = (label: string, qty: number, unit: number, vat = 2000) => ({ id: label, label, qtyMilli: qty, unitCents: unit, vatBp: vat });

describe("devis", () => {
  it("calcule HT, TVA, TTC, acompte et solde", () => {
    const t = quoteTotals({ lines: [line("Site", 1000, 150000), line("Logo", 2000, 25000)], discountBp: 0, depositBp: 3000 });
    expect(t.subtotal).toBe(200000);
    expect(t.vat).toBe(40000);
    expect(t.total).toBe(240000);
    expect(t.deposit).toBe(72000);
    expect(t.balance).toBe(168000);
  });

  it("répartit la remise entre taux sans perdre un centime", () => {
    const t = quoteTotals({ lines: [line("A", 1000, 3333, 2000), line("B", 1000, 3333, 550), line("C", 1000, 3334, 1000)], discountBp: 1000, depositBp: 0 });
    expect(t.subtotal).toBe(10000);
    expect(t.net).toBe(9000);
    expect(t.vatByRate.reduce((a, r) => a + r.base, 0)).toBe(t.net);
    expect(t.total).toBe(t.net + t.vat);
  });

  it("gère les quantités décimales", () => {
    expect(lineTotal({ qtyMilli: 1500, unitCents: 3333 })).toBe(5000); // 1,5 × 33,33 = 49,995 → 50,00
  });

  it("numérote par entreprise et par année", () => {
    const qs = [{ number: "D-2026-004", companyId: "smoko" }, { number: "D-2026-009", companyId: "pms" }, { number: "D-2025-050", companyId: "smoko" }];
    expect(nextQuoteNumber(qs, "smoko", new Date(NOW))).toBe("D-2026-005");
    expect(nextQuoteNumber(qs, "tailvia", new Date(NOW))).toBe("D-2026-001");
  });
});

const prospect = (o: Partial<Prospect>): Prospect => ({ id: "p", companyId: "smoko", name: "Client", stage: "nouveau", optOut: false, createdAt: NOW - 30 * DAY, updatedAt: NOW, ...o });
const quote = (o: Partial<Quote>): Quote => ({ id: "q", companyId: "smoko", number: "D-2026-001", title: "Site", currency: "EUR", lines: [line("x", 1000, 100000)], discountBp: 0, depositBp: 0, status: "envoye", createdAt: NOW - 10 * DAY, updatedAt: NOW, ...o });

describe("CRM", () => {
  it("note un prospect avec des règles explicables", () => {
    const { score, parts } = scoreProspect(prospect({ need: "Refonte complète du site vitrine", budgetCents: 600000, deadline: "2027-02-01", email: "a@b.fr", stage: "qualifie", lastContactAt: NOW - 2 * DAY }), NOW);
    expect(score).toBe(95);
    expect(parts.length).toBeGreaterThan(3);
    expect(scoreProspect(prospect({ optOut: true, need: "x".repeat(20) }), NOW).score).toBe(0);
  });

  it("repère les opportunités et respecte les refus", () => {
    const ps = [
      prospect({ id: "a", name: "Alpha", stage: "proposition", lastContactAt: NOW - 10 * DAY }),
      prospect({ id: "b", name: "Bêta", stage: "contacte", lastContactAt: NOW - 40 * DAY }),
      prospect({ id: "c", name: "Gamma", stage: "contacte", lastContactAt: NOW - 40 * DAY, optOut: true }),
      prospect({ id: "d", name: "Delta", createdAt: NOW - 5 * DAY }),
      prospect({ id: "e", name: "Epsilon", stage: "qualifie", lastContactAt: NOW - DAY, nextActionAt: "2026-12-15", nextAction: "rappeler" }),
    ];
    const qs = [quote({ id: "q1", prospectId: "a", sentAt: NOW - 9 * DAY }), quote({ id: "q2", prospectId: "c", sentAt: NOW - 30 * DAY })];
    const ops = findOpportunities(ps, qs, NOW);
    const kinds = ops.map((o) => `${o.kind}:${o.prospectId}`);
    expect(kinds).toContain("devis-sans-reponse:a");
    expect(kinds).toContain("prospect-oublie:b");
    expect(kinds).toContain("nouveau-non-traite:d");
    expect(kinds).toContain("action-en-retard:e");
    expect(ops.some((o) => o.prospectId === "c")).toBe(false);
  });

  it("signale un devis qui expire bientôt ou a expiré", () => {
    const ps = [prospect({ id: "a" })];
    expect(findOpportunities(ps, [quote({ prospectId: "a", sentAt: NOW - DAY, validUntil: "2026-12-22" })], NOW)[0].kind).toBe("devis-expire-bientot");
    expect(findOpportunities(ps, [quote({ prospectId: "a", sentAt: NOW - DAY, validUntil: "2026-12-01" })], NOW)[0].kind).toBe("devis-expire");
  });

  it("calcule le tunnel", () => {
    const s = pipelineStats([prospect({})], [quote({ status: "accepte" }), quote({ status: "refuse" }), quote({ status: "envoye" })]);
    expect(s.wonCents).toBe(120000);
    expect(s.pendingCents).toBe(120000);
    expect(s.winRateBp).toBe(5000);
  });
});

describe("simulateur", () => {
  const sim = emptySimulation("smoko", "s1", NOW);
  sim.inputs.price = { value: 10000, verified: true };
  sim.inputs.volume = { value: 50, verified: false };
  sim.inputs.unitCost = { value: 4000, verified: true };
  sim.inputs.fixedCosts = { value: 150000, verified: true };
  sim.inputs.investment = { value: 500000, verified: true };
  sim.inputs.months = { value: 12, verified: true };
  sim.inputs.rampMonths = { value: 0, verified: true };

  it("donne des résultats exacts sans montée progressive", () => {
    const [, real] = runAll(sim);
    expect(real.revenue).toBe(12 * 50 * 10000);
    expect(real.grossMargin).toBe(12 * 50 * 6000);
    expect(real.profit).toBe(12 * 50 * 6000 - 12 * 150000 - 500000);
    expect(real.breakEvenUnits).toBe(25);
    expect(real.paybackMonth).toBe(4); // −5000 + 1500 × 4 = +1000
  });

  it("ordonne les scénarios et reste déterministe", () => {
    const [p, r, o] = runAll(sim);
    expect(p.profit).toBeLessThan(r.profit);
    expect(r.profit).toBeLessThan(o.profit);
    expect(runAll(sim)).toEqual(runAll(sim));
  });

  it("distingue hypothèses et données vérifiées dans les risques", () => {
    const risks = assessRisks(sim);
    expect(risks.points[0]).toMatch(/1 donnée\(s\) sur 7/);
    const bad = { ...sim, inputs: { ...sim.inputs, unitCost: { value: 12000, verified: true } } };
    expect(assessRisks(bad).level).toBe("élevé");
  });
});
