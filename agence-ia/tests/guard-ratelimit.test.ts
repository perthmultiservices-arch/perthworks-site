import { beforeEach, describe, expect, it } from "vitest";
import { __resetMemoryKv } from "@/lib/server/kv";
import { blockedReason, getHalt, prudentCost, recordSpend, serverSpend, setHalt } from "@/lib/server/guard";
import { loginFailed, loginLocked, loginSucceeded, LOGIN_MAX_FAILS } from "@/lib/server/ratelimit";
import { costOf } from "@/lib/models";

beforeEach(() => __resetMemoryKv());

describe("garde-fous du serveur", () => {
  it("compte prudemment un modèle sans prix connu", () => {
    const report = { provider: "openai" as const, model: "modele-inconnu", inputTokens: 1_000_000, outputTokens: 1_000_000 };
    expect(prudentCost(report)).toBeGreaterThanOrEqual(48);
    expect(prudentCost({ ...report, model: "demo" })).toBe(0);
  });

  it("utilise le prix connu quand il existe", () => {
    const r = { provider: "anthropic" as const, model: "claude-opus-5-5", inputTokens: 1000, outputTokens: 2000 };
    const known = costOf(r.provider, r.model, r.inputTokens, r.outputTokens);
    if (known !== null) expect(prudentCost(r)).toBe(known);
  });

  it("bloque à l'arrêt d'urgence et au plafond", () => {
    const caps = { daily: 10, monthly: 100 };
    expect(blockedReason({ on: false }, { today: 1, month: 1 }, caps)).toBeNull();
    expect(blockedReason({ on: true }, { today: 0, month: 0 }, caps)).toMatch(/Arrêt d'urgence/);
    expect(blockedReason({ on: false }, { today: 10, month: 10 }, caps)).toMatch(/aujourd'hui/);
    expect(blockedReason({ on: false }, { today: 1, month: 100 }, caps)).toMatch(/mois/);
    expect(blockedReason({ on: false }, { today: 999, month: 999 }, { daily: 0, monthly: 0 })).toBeNull();
  });

  it("additionne les dépenses et garde l'arrêt d'urgence", async () => {
    await recordSpend({ provider: "openai", model: "modele-inconnu", inputTokens: 1000, outputTokens: 0 });
    await recordSpend({ provider: "openai", model: "modele-inconnu", inputTokens: 1000, outputTokens: 0 });
    const s = await serverSpend();
    expect(s.today).toBeGreaterThan(0);
    expect(s.month).toBeCloseTo(s.today);
    await setHalt(true);
    expect((await getHalt()).on).toBe(true);
    await setHalt(false);
    expect((await getHalt()).on).toBe(false);
  });
});

describe("limite des tentatives de connexion", () => {
  it(`bloque après ${LOGIN_MAX_FAILS} échecs et se libère après une réussite`, async () => {
    const ip = "10.0.0.1";
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) {
      expect(await loginLocked(ip)).toBe(false);
      await loginFailed(ip);
    }
    expect(await loginLocked(ip)).toBe(true);
    expect(await loginLocked("10.0.0.2")).toBe(false);
    await loginSucceeded(ip);
    expect(await loginLocked(ip)).toBe(false);
  });
});
