import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decrypt, encrypt, encryptionKey, encryptionStatus, isEncrypted } from "@/lib/server/crypto";
import { packBackup, unpackBackup } from "@/lib/server/backup";
import { createDefaultWorkspace } from "@/lib/defaults";

afterEach(() => vi.unstubAllEnvs());

describe("chiffrement AES-256-GCM", () => {
  const key = randomBytes(32);

  it("retrouve exactement le contenu", () => {
    const enc = encrypt(Buffer.from("secret de l'agence"), key);
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain("secret");
    expect(decrypt(enc, key).toString()).toBe("secret de l'agence");
  });

  it("refuse une mauvaise clé", () => {
    const enc = encrypt(Buffer.from("x"), key);
    expect(() => decrypt(enc, randomBytes(32))).toThrow();
  });

  it("repère un contenu trafiqué", () => {
    const enc = encrypt(Buffer.from("montant: 100"), key);
    const parts = enc.split(":");
    const ct = Buffer.from(parts[3], "base64");
    ct[0] ^= 1;
    parts[3] = ct.toString("base64");
    expect(() => decrypt(parts.join(":"), key)).toThrow();
  });

  it("lit la clé en base64 ou en hexadécimal", () => {
    const k = randomBytes(32);
    vi.stubEnv("ENCRYPTION_KEY", k.toString("base64"));
    expect(encryptionKey()?.equals(k)).toBe(true);
    vi.stubEnv("ENCRYPTION_KEY", k.toString("hex"));
    expect(encryptionKey()?.equals(k)).toBe(true);
    vi.stubEnv("ENCRYPTION_KEY", "trop-courte");
    expect(encryptionStatus()).toBe("invalid");
    vi.stubEnv("ENCRYPTION_KEY", "");
    expect(encryptionStatus()).toBe("missing");
  });
});

describe("sauvegardes", () => {
  const data = createDefaultWorkspace();

  it("compresse et relit sans clé", () => {
    const packed = packBackup(data, null);
    expect(packed.startsWith("gz1:")).toBe(true);
    expect(unpackBackup(packed, null)).toEqual(data);
  });

  it("chiffre et relit avec la clé", () => {
    const key = randomBytes(32);
    const packed = packBackup(data, key);
    expect(isEncrypted(packed)).toBe(true);
    expect(unpackBackup(packed, key)).toEqual(data);
    expect(() => unpackBackup(packed, null)).toThrow(/ENCRYPTION_KEY/);
  });
});
