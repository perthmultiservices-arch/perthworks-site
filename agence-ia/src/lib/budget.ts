import { costOf, formatUsd } from "./models";
import { GROUP_ID, type Budgets, type Employee, type UsageRecord, type UsageReport } from "./types";

const DAY = 86_400_000;

export function startOfDay(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
export function startOfMonth(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  return d.getTime();
}

export function sumCost(records: UsageRecord[]) {
  return records.reduce((s, r) => s + (r.cost ?? 0), 0);
}

export interface Spend {
  today: number;
  month: number;
  companyMonth: number;
  employeeToday: number;
  /** consommations dont le prix est inconnu (non comptées) */
  unknown: number;
}

export function spend(usage: UsageRecord[], companyId: string, employeeId?: string, now = Date.now()): Spend {
  const d0 = startOfDay(now);
  const m0 = startOfMonth(now);
  let today = 0;
  let month = 0;
  let companyMonth = 0;
  let employeeToday = 0;
  let unknown = 0;
  for (const r of usage) {
    if (r.at < m0) continue;
    if (r.cost === null) unknown++;
    const c = r.cost ?? 0;
    month += c;
    if (r.companyId === companyId) companyMonth += c;
    if (r.at >= d0) {
      today += c;
      if (employeeId && r.employeeId === employeeId) employeeToday += c;
    }
  }
  return { today, month, companyMonth, employeeToday, unknown };
}

export type BudgetVerdict = { ok: true; warnings: string[] } | { ok: false; reason: string };

/** Vérifie les plafonds avant un appel d'IA. Un plafond à 0 = pas de limite. */
export function checkBudget(
  budgets: Budgets,
  usage: UsageRecord[],
  opts: { companyId: string; employee?: Pick<Employee, "id" | "firstName" | "dailyBudget">; meetingSpent?: number },
): BudgetVerdict {
  const s = spend(usage, opts.companyId, opts.employee?.id);
  const warnings: string[] = [];
  const alert = (budgets.alertAt || 80) / 100;

  const checks: { label: string; used: number; cap: number }[] = [
    { label: "budget du jour", used: s.today, cap: budgets.daily },
    { label: "budget du mois", used: s.month, cap: budgets.monthly },
  ];
  if (opts.companyId !== GROUP_ID) checks.push({ label: "budget mensuel de l'entreprise", used: s.companyMonth, cap: budgets.perCompanyMonthly });
  if (opts.employee?.dailyBudget) checks.push({ label: `budget du jour de ${opts.employee.firstName}`, used: s.employeeToday, cap: opts.employee.dailyBudget });
  if (opts.meetingSpent !== undefined) checks.push({ label: "plafond de cette mission/réunion", used: opts.meetingSpent, cap: budgets.perMeeting });

  for (const c of checks) {
    if (!c.cap || c.cap <= 0) continue;
    if (c.used >= c.cap) return { ok: false, reason: `Suspendu : ${c.label} atteint (${formatUsd(c.used)} sur ${formatUsd(c.cap)}). Augmente-le dans Réglages pour continuer.` };
    if (c.used >= c.cap * alert) warnings.push(`${c.label} à ${Math.round((c.used / c.cap) * 100)} %`);
  }
  return { ok: true, warnings };
}

export function usageRecord(
  report: UsageReport,
  ctx: { companyId: string; employeeId?: string; purpose: UsageRecord["purpose"] },
  id: string,
): UsageRecord {
  return {
    id,
    at: Date.now(),
    companyId: ctx.companyId,
    employeeId: ctx.employeeId,
    provider: report.provider,
    model: report.model,
    inputTokens: report.inputTokens,
    outputTokens: report.outputTokens,
    cost: report.model === "demo" ? 0 : costOf(report.provider, report.model, report.inputTokens, report.outputTokens),
    purpose: ctx.purpose,
  };
}

/** Série des 30 derniers jours pour le tableau de bord. */
export function dailySeries(usage: UsageRecord[], days = 30, now = Date.now()) {
  const d0 = startOfDay(now) - (days - 1) * DAY;
  const out = Array.from({ length: days }, (_, i) => ({ day: d0 + i * DAY, cost: 0 }));
  for (const r of usage) {
    if (r.at < d0) continue;
    const i = Math.floor((r.at - d0) / DAY);
    if (out[i]) out[i].cost += r.cost ?? 0;
  }
  return out;
}
