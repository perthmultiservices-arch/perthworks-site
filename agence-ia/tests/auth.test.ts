import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, verifySession, safeEqual, clientIp, sessionSecretStatus, SESSION_DAYS } from "@/lib/server/auth";

const SECRET = "x".repeat(40);

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("WORKSPACE_PASSWORD", "mot-de-passe");
});
afterEach(() => vi.unstubAllEnvs());

describe("sessions signées", () => {
  it("accepte un jeton fraîchement créé", async () => {
    const t = await createSession();
    expect(t).toMatch(/^v2\./);
    expect(await verifySession(t!)).toBe(true);
  });

  it("refuse un jeton expiré", async () => {
    const now = Date.now();
    const t = await createSession(now);
    expect(await verifySession(t!, now + (SESSION_DAYS + 1) * 24 * 3600 * 1000)).toBe(false);
  });

  it("refuse un jeton émis dans le futur", async () => {
    const t = await createSession(Date.now() + 3600 * 1000);
    expect(await verifySession(t!)).toBe(false);
  });

  it("refuse un jeton modifié", async () => {
    const t = (await createSession())!;
    const parts = t.split(".");
    parts[2] = String(Number(parts[2]) + 999999);
    expect(await verifySession(parts.join("."))).toBe(false);
    expect(await verifySession(t.slice(0, -1) + (t.endsWith("0") ? "1" : "0"))).toBe(false);
    expect(await verifySession("n'importe quoi")).toBe(false);
    expect(await verifySession(undefined)).toBe(false);
  });

  it("déconnecte tout le monde si le mot de passe change", async () => {
    const t = (await createSession())!;
    vi.stubEnv("WORKSPACE_PASSWORD", "nouveau");
    expect(await verifySession(t)).toBe(false);
  });

  it("déconnecte tout le monde si le secret change", async () => {
    const t = (await createSession())!;
    vi.stubEnv("SESSION_SECRET", "y".repeat(40));
    expect(await verifySession(t)).toBe(false);
  });

  it("refuse toute connexion en ligne sans secret assez long", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SECRET", "trop-court");
    expect(sessionSecretStatus()).toBe("missing");
    expect(await createSession()).toBeNull();
  });
});

describe("outils", () => {
  it("compare deux textes sans fuite de longueur", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });

  it("lit l'adresse IP du client", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(new Headers())).toBe("local");
  });
});
