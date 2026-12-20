import type { SimInputKey, Simulation } from "../types";
import { divRound } from "./money";

export type ScenarioId = "pessimiste" | "realiste" | "optimiste";

export const SCENARIO_LABEL: Record<ScenarioId, string> = { pessimiste: "Pessimiste", realiste: "Réaliste", optimiste: "Optimiste" };

export const INPUT_META: Record<SimInputKey, { label: string; unit: "money" | "units" | "months"; hint: string }> = {
  price: { label: "Prix de vente unitaire HT", unit: "money", hint: "par unité vendue" },
  volume: { label: "Ventes par mois (régime normal)", unit: "units", hint: "unités ou clients par mois" },
  unitCost: { label: "Coût variable unitaire", unit: "money", hint: "matière, sous-traitance, commission, frais de paiement…" },
  fixedCosts: { label: "Coûts fixes par mois", unit: "money", hint: "loyer, abonnements, salaires, publicité fixe…" },
  investment: { label: "Investissement de départ", unit: "money", hint: "dépensé une seule fois au début" },
  months: { label: "Durée étudiée", unit: "months", hint: "en mois" },
  rampMonths: { label: "Délai de démarrage", unit: "months", hint: "mois pour atteindre le volume normal (montée progressive)" },
};

export interface ScenarioResult {
  id: ScenarioId;
  price: number;
  volume: number;
  unitCost: number;
  fixedCosts: number;
  rampMonths: number;
  /** Totaux sur la durée, en centimes. */
  revenue: number;
  variableCosts: number;
  grossMargin: number;
  /** Marge brute en points de base du CA (null si CA nul). */
  grossMarginBp: number | null;
  fixedTotal: number;
  /** Résultat sur la durée, investissement déduit. */
  profit: number;
  /** Marge unitaire (prix − coût variable). */
  unitMargin: number;
  /** Ventes mensuelles nécessaires pour couvrir les coûts fixes (null si la marge unitaire ≤ 0). */
  breakEvenUnits: number | null;
  /** Premier mois où la trésorerie cumulée redevient positive (null si jamais sur la durée). */
  paybackMonth: number | null;
  /** Trésorerie cumulée la plus basse (besoin de financement), en centimes. */
  lowestCash: number;
  monthlyCash: number[];
}

/**
 * Les trois scénarios appliquent le même écart (spreadPct) : pessimiste = volume et prix en baisse,
 * coûts en hausse et démarrage plus lent ; optimiste = l'inverse (le prix et les coûts bougent
 * moitié moins que le volume). Calcul mois par mois, en centimes, sans aléa : mêmes entrées = mêmes résultats.
 */
export function runScenario(sim: Pick<Simulation, "inputs" | "spreadPct">, id: ScenarioId): ScenarioResult {
  const k = id === "pessimiste" ? -1 : id === "optimiste" ? 1 : 0;
  const s = Math.max(0, Math.min(90, sim.spreadPct));
  const pct = (v: number, p: number) => divRound(v * (100 + p), 100);
  const i = sim.inputs;
  const price = pct(i.price.value, (k * s) / 2);
  const volume = pct(i.volume.value, k * s);
  const unitCost = pct(i.unitCost.value, (-k * s) / 2);
  const fixedCosts = pct(i.fixedCosts.value, (-k * s) / 2);
  const months = Math.max(1, Math.min(120, Math.round(i.months.value)));
  const baseRamp = Math.max(0, Math.round(i.rampMonths.value));
  const rampMonths = k < 0 ? Math.ceil(baseRamp * 1.5) : k > 0 ? Math.floor(baseRamp * 0.75) : baseRamp;

  let cash = -i.investment.value;
  let lowestCash = cash;
  let paybackMonth: number | null = null;
  let revenue = 0;
  let variableCosts = 0;
  const monthlyCash: number[] = [];
  for (let m = 1; m <= months; m++) {
    const units = rampMonths > 0 && m <= rampMonths ? divRound(volume * m, rampMonths + 1) : volume;
    const rev = units * price;
    const vc = units * unitCost;
    revenue += rev;
    variableCosts += vc;
    cash += rev - vc - fixedCosts;
    monthlyCash.push(cash);
    lowestCash = Math.min(lowestCash, cash);
    if (paybackMonth === null && cash >= 0) paybackMonth = m;
  }
  const grossMargin = revenue - variableCosts;
  const fixedTotal = fixedCosts * months;
  const unitMargin = price - unitCost;
  return {
    id,
    price,
    volume,
    unitCost,
    fixedCosts,
    rampMonths,
    revenue,
    variableCosts,
    grossMargin,
    grossMarginBp: revenue ? divRound(grossMargin * 10_000, revenue) : null,
    fixedTotal,
    profit: grossMargin - fixedTotal - i.investment.value,
    unitMargin,
    breakEvenUnits: unitMargin > 0 ? Math.ceil(fixedCosts / unitMargin) : null,
    paybackMonth,
    lowestCash,
    monthlyCash,
  };
}

export function runAll(sim: Pick<Simulation, "inputs" | "spreadPct">): ScenarioResult[] {
  return (["pessimiste", "realiste", "optimiste"] as const).map((id) => runScenario(sim, id));
}

export type RiskLevel = "faible" | "moyen" | "élevé";

/** Risques lisibles, déduits des chiffres (aucune IA). */
export function assessRisks(sim: Simulation, results = runAll(sim)): { level: RiskLevel; points: string[] } {
  const [pess, real] = results;
  const points: string[] = [];
  const hypotheses = (Object.keys(sim.inputs) as SimInputKey[]).filter((k) => !sim.inputs[k].verified);
  if (hypotheses.length) points.push(`${hypotheses.length} donnée(s) sur 7 sont des hypothèses : ${hypotheses.map((k) => INPUT_META[k].label.toLowerCase()).join(", ")}.`);
  if (real.unitMargin <= 0) points.push("Chaque vente fait perdre de l'argent : le prix ne couvre pas le coût variable.");
  if (real.breakEvenUnits !== null && real.volume > 0 && real.breakEvenUnits > real.volume) points.push(`Il faut ${real.breakEvenUnits} ventes par mois pour couvrir les coûts fixes, au-dessus du volume prévu (${real.volume}).`);
  if (pess.profit < 0) points.push("Le scénario pessimiste perd de l'argent sur la durée étudiée.");
  if (real.paybackMonth === null) points.push("L'investissement n'est pas remboursé sur la durée étudiée (scénario réaliste).");
  if (pess.lowestCash < 0) points.push(`Prévoir une trésorerie d'au moins ${Math.abs(pess.lowestCash / 100).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} (creux du scénario pessimiste).`);
  const severe = real.profit < 0 || real.unitMargin <= 0;
  const level: RiskLevel = severe ? "élevé" : pess.profit < 0 || hypotheses.length >= 4 ? "moyen" : "faible";
  return { level, points };
}

export function emptySimulation(companyId: string, id: string, now = Date.now()): Simulation {
  const v = (value: number) => ({ value, verified: false });
  return {
    id,
    companyId,
    title: "Nouvelle simulation",
    currency: "EUR",
    inputs: { price: v(0), volume: v(0), unitCost: v(0), fixedCosts: v(0), investment: v(0), months: v(12), rampMonths: v(2) },
    spreadPct: 30,
    createdAt: now,
    updatedAt: now,
  };
}
