import { describe, expect, it } from "vitest";
import { isLargeShrink, validatePutBody } from "@/lib/server/validate";
import { createDefaultWorkspace } from "@/lib/defaults";

function meta() {
  const { messages: _m, memories: _me, usage: _u, ...rest } = createDefaultWorkspace();
  return rest;
}

describe("contrôle des données envoyées", () => {
  it("accepte un espace normal", () => {
    expect(validatePutBody({ meta: meta() }).ok).toBe(true);
    expect(validatePutBody({ messages: { general: [] }, memories: [], usage: [] }).ok).toBe(true);
  });

  it("refuse les envois abîmés", () => {
    expect(validatePutBody(null).ok).toBe(false);
    expect(validatePutBody([]).ok).toBe(false);
    expect(validatePutBody({ meta: { ...meta(), employees: {} } }).ok).toBe(false);
    expect(validatePutBody({ meta: { ...meta(), companies: [] } }).ok).toBe(false);
    expect(validatePutBody({ meta: { ...meta(), messages: {} } }).ok).toBe(false);
    expect(validatePutBody({ messages: { "../../etc": [] } }).ok).toBe(false);
    expect(validatePutBody({ messages: { general: [{ id: 1 }] } }).ok).toBe(false);
    expect(validatePutBody({ memories: [{ text: "sans id" }] }).ok).toBe(false);
    expect(validatePutBody({ deletedChannels: ["a b"] }).ok).toBe(false);
    expect(validatePutBody({ meta: { ...meta(), prospects: [{ name: "sans id" }] } }).ok).toBe(false);
    expect(validatePutBody({ meta: { ...meta(), quotes: "pas une liste" } }).ok).toBe(false);
    expect(validatePutBody({ meta: { ...meta(), prospects: [{ id: "p1", companyId: "smoko", name: "ok" }] } }).ok).toBe(true);
  });

  it("repère une forte baisse avant d'écrire", () => {
    const m = meta();
    const many = Array.from({ length: 10 }, (_, i) => ({ id: String(i), text: "x" }));
    expect(isLargeShrink({ meta: m, memories: many }, { memories: many.slice(0, 2) })).toBe(true);
    expect(isLargeShrink({ meta: m, memories: many }, { memories: many.slice(0, 9) })).toBe(false);
    expect(isLargeShrink({ meta: null, memories: null }, { memories: [] })).toBe(false);
    const withQuotes = { ...m, quotes: Array.from({ length: 5 }, (_, i) => ({ id: String(i), companyId: "smoko" })) } as never;
    expect(isLargeShrink({ meta: withQuotes, memories: [] }, { meta: { ...m, quotes: [] } })).toBe(true);
    const fewerEmployees = { ...m, employees: {} };
    expect(isLargeShrink({ meta: m, memories: [] }, { meta: fewerEmployees })).toBe(true);
  });
});
