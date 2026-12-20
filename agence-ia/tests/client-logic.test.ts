import { describe, expect, it } from "vitest";
import { checkBudget } from "@/lib/budget";
import { isDuplicate } from "@/lib/memory";
import { migrate } from "@/store/workspace";
import { createDefaultWorkspace } from "@/lib/defaults";
import type { Budgets, Memory, UsageRecord } from "@/lib/types";

const budgets = { daily: 5, monthly: 50, perCompanyMonthly: 0, perMeeting: 0, alertAt: 80 } as Budgets;
const rec = (cost: number): UsageRecord =>
  ({ id: String(Math.random()), at: Date.now(), companyId: "groupe", provider: "openai", model: "x", inputTokens: 0, outputTokens: 0, cost, purpose: "chat" }) as UsageRecord;

describe("budget", () => {
  it("laisse passer sous le plafond, prévient vers 80 %, suspend au plafond", () => {
    expect(checkBudget(budgets, [rec(1)], { companyId: "groupe" })).toEqual({ ok: true, warnings: [] });
    const warn = checkBudget(budgets, [rec(4.2)], { companyId: "groupe" });
    expect(warn.ok && warn.warnings.length).toBeGreaterThan(0);
    expect(checkBudget(budgets, [rec(5)], { companyId: "groupe" }).ok).toBe(false);
  });

  it("respecte le budget propre d'un salarié", () => {
    const usage = [{ ...rec(2), employeeId: "e1" }];
    const v = checkBudget(budgets, usage, { companyId: "groupe", employee: { id: "e1", firstName: "Léa", dailyBudget: 2 } });
    expect(v.ok).toBe(false);
  });
});

describe("mémoire", () => {
  it("refuse un souvenir en double", () => {
    const mems = [{ id: "1", text: "Le client préfère les visuels bleus et sobres" }] as Memory[];
    expect(isDuplicate("Le client préfère les visuels bleus et sobres.", mems)).toBe(true);
    expect(isDuplicate("Budget publicitaire fixé à 2000 euros", mems)).toBe(false);
  });
});

describe("migration sans perte", () => {
  it("garde toutes les données existantes", () => {
    const data = createDefaultWorkspace();
    const firstChannel = Object.keys(data.channels)[0];
    data.messages[firstChannel] = [{ id: "m1", channelId: firstChannel, content: "bonjour", createdAt: 1 } as never];
    data.memories = [{ id: "s1", text: "souvenir" } as never];
    const out = migrate(JSON.parse(JSON.stringify(data)));
    expect(out.messages[firstChannel]).toHaveLength(1);
    expect(out.memories.map((m) => m.id)).toContain("s1");
    expect(Object.keys(out.employees).length).toBeGreaterThanOrEqual(Object.keys(data.employees).length);
    expect(out.companies.length).toBe(data.companies.length);
  });

  it("repart des données de départ si rien n'est lisible", () => {
    expect(migrate(undefined).companies.length).toBeGreaterThan(0);
  });
});

describe("migration vers la version 3 puis 4", () => {
  it("ajoute prospects, devis et simulations vides à une sauvegarde v2", () => {
    const v2 = JSON.parse(JSON.stringify(createDefaultWorkspace()));
    v2.version = 2;
    delete v2.prospects;
    delete v2.quotes;
    delete v2.simulations;
    const out = migrate(v2);
    expect(out.version).toBe(4);
    expect(out.phoneAgents).toEqual([]);
    expect(out.prospects).toEqual([]);
    expect(out.quotes).toEqual([]);
    expect(out.simulations).toEqual([]);
  });

  it("ne fait pas revenir un salarié supprimé par le patron", () => {
    const v2 = JSON.parse(JSON.stringify(createDefaultWorkspace()));
    v2.version = 2;
    delete v2.employees.clara;
    v2.employeeOrder = v2.employeeOrder.filter((id: string) => id !== "clara");
    expect(migrate(v2).employees.clara).toBeUndefined();
  });

  it("garde les pièces commerciales existantes", () => {
    const data = createDefaultWorkspace();
    data.prospects = [{ id: "p1", companyId: "smoko", name: "Client", stage: "qualifie", optOut: true, createdAt: 1, updatedAt: 1 }];
    data.quotes = [{ id: "q1", companyId: "smoko", number: "D-2026-001", title: "Site", currency: "EUR", lines: [], discountBp: 0, depositBp: 0, status: "envoye", createdAt: 1, updatedAt: 1 }];
    const out = migrate(JSON.parse(JSON.stringify(data)));
    expect(out.prospects[0].optOut).toBe(true);
    expect(out.quotes[0].number).toBe("D-2026-001");
  });
});
