import { describe, expect, it } from "vitest";
import { signWebhook, verifyWebhook } from "@/lib/server/telephony/signature";
import {
  buildInstructions,
  callContext,
  callStats,
  defaultPhoneAgent,
  evaluateCall,
  findAgentForNumber,
  inServiceArea,
  isOpen,
  mergeLead,
  normalizeNumber,
  prospectFromCall,
  sipHeader,
  type CallRecord,
} from "@/lib/telephony/agent";

const SECRET = `whsec_${Buffer.from("un-secret-de-test-assez-long").toString("base64")}`;
const NOW = 1_800_000_000;
const headers = (h: Record<string, string>) => new Headers(h);

describe("signature des webhooks", () => {
  const body = JSON.stringify({ type: "realtime.call.incoming", data: { call_id: "rtc_1" } });
  const sig = signWebhook(SECRET, "wh_1", NOW, body);

  it("accepte une signature correcte", () => {
    expect(verifyWebhook(body, headers({ "webhook-id": "wh_1", "webhook-timestamp": String(NOW), "webhook-signature": sig }), SECRET, NOW)).toEqual({ ok: true, id: "wh_1" });
  });
  it("accepte une liste de signatures dont une seule est bonne", () => {
    const r = verifyWebhook(body, headers({ "webhook-id": "wh_1", "webhook-timestamp": String(NOW), "webhook-signature": `v1,AAAA ${sig}` }), SECRET, NOW);
    expect(r.ok).toBe(true);
  });
  it("refuse un corps modifié", () => {
    const r = verifyWebhook(body.replace("rtc_1", "rtc_2"), headers({ "webhook-id": "wh_1", "webhook-timestamp": String(NOW), "webhook-signature": sig }), SECRET, NOW);
    expect(r.ok).toBe(false);
  });
  it("refuse un mauvais secret", () => {
    const r = verifyWebhook(body, headers({ "webhook-id": "wh_1", "webhook-timestamp": String(NOW), "webhook-signature": sig }), `whsec_${Buffer.from("autre").toString("base64")}`, NOW);
    expect(r.ok).toBe(false);
  });
  it("refuse un horodatage trop ancien (rejeu)", () => {
    const r = verifyWebhook(body, headers({ "webhook-id": "wh_1", "webhook-timestamp": String(NOW), "webhook-signature": sig }), SECRET, NOW + 301);
    expect(r).toEqual({ ok: false, reason: "horodatage trop ancien ou dans le futur" });
  });
  it("refuse sans en-têtes", () => {
    expect(verifyWebhook(body, headers({}), SECRET, NOW).ok).toBe(false);
  });
});

describe("numéros et en-têtes SIP", () => {
  it("normalise les formats courants", () => {
    expect(normalizeNumber("06 12 34 56 78")).toBe("+33612345678");
    expect(normalizeNumber("0033 6 12 34 56 78")).toBe("+33612345678");
    expect(normalizeNumber("sip:+61412345678@sip.example.com")).toBe("+61412345678");
    expect(normalizeNumber("tel:+33561000000")).toBe("+33561000000");
    expect(normalizeNumber("bonjour")).toBeNull();
  });
  it("lit From / To dans les en-têtes SIP", () => {
    const h = [
      { name: "From", value: '"Paul" <sip:+33612345678@example.com>;tag=1' },
      { name: "to", value: "<sip:+33561000000@sip.api.openai.com>" },
    ];
    expect(normalizeNumber(sipHeader(h, "from")!)).toBe("+33612345678");
    expect(normalizeNumber(sipHeader(h, "To")!)).toBe("+33561000000");
    expect(sipHeader(h, "Contact")).toBeUndefined();
  });
  it("trouve la secrétaire du numéro composé, sans mélanger les entreprises", () => {
    const a = { ...defaultPhoneAgent({ id: "msp31", name: "MSP31" }, "a"), phoneNumbers: ["+33561000000"] };
    const b = { ...defaultPhoneAgent({ id: "pms", name: "PMS" }, "b"), phoneNumbers: ["+61861000000"] };
    expect(findAgentForNumber([a, b], "sip:+61861000000@x")?.companyId).toBe("pms");
    expect(findAgentForNumber([a, b], "05 61 00 00 00")?.companyId).toBe("msp31");
    expect(findAgentForNumber([a, b], "+33999999999")).toBeUndefined();
  });
});

describe("horaires et zone", () => {
  const week = [{ days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" }];
  it("respecte le fuseau de l'entreprise", () => {
    // mardi 10 juin 2025, 07:00 UTC = 09:00 à Paris, 15:00 à Perth
    const d = new Date("2025-06-10T07:00:00Z");
    expect(isOpen(week, "Europe/Paris", d)).toBe(true);
    expect(isOpen(week, "Australia/Perth", d)).toBe(true);
    // 12:00 UTC = 20:00 à Perth : fermé
    expect(isOpen(week, "Australia/Perth", new Date("2025-06-10T12:00:00Z"))).toBe(false);
    // samedi
    expect(isOpen(week, "Europe/Paris", new Date("2025-06-14T10:00:00Z"))).toBe(false);
  });
  it("gère une plage qui passe minuit", () => {
    const night = [{ days: [5], open: "20:00", close: "02:00" }];
    expect(isOpen(night, "UTC", new Date("2025-06-13T21:00:00Z"))).toBe(true); // vendredi 21 h
    expect(isOpen(night, "UTC", new Date("2025-06-14T01:00:00Z"))).toBe(true); // samedi 1 h
    expect(isOpen(night, "UTC", new Date("2025-06-14T03:00:00Z"))).toBe(false);
  });
  it("vérifie la zone desservie", () => {
    expect(inServiceArea("31*\n82000", "31200")).toBe(true);
    expect(inServiceArea("31*\n82000", "82000")).toBe(true);
    expect(inServiceArea("31*\n82000", "75011")).toBe(false);
    expect(inServiceArea("Toulouse, Blagnac", "Blagnac centre")).toBe(true);
    expect(inServiceArea("", "31000")).toBeNull();
  });
  it("ne propose un transfert que si quelqu'un est joignable", () => {
    const a = { ...defaultPhoneAgent({ id: "mdaction", name: "MD Action" }, "a"), timezone: "UTC", transferNumber: "0612345678", onCallNumber: "0698765432" };
    expect(callContext(a, new Date("2025-06-10T10:00:00Z"))).toEqual({ open: true, transferTarget: "+33612345678" });
    expect(callContext(a, new Date("2025-06-10T22:00:00Z"))).toEqual({ open: false, transferTarget: "+33698765432" });
    expect(callContext({ ...a, afterHours: "message" }, new Date("2025-06-10T22:00:00Z")).transferTarget).toBeUndefined();
  });
});

describe("consignes de la secrétaire", () => {
  const agent = defaultPhoneAgent({ id: "smoko", name: "Smoko Media" }, "a");
  const text = buildInstructions(agent, { name: "Smoko Media", description: "Agence" }, { open: true });
  it("impose la transparence et l'absence d'invention", () => {
    expect(text).toContain("assistant virtuel");
    expect(text).toMatch(/N'invente jamais un prix/);
    expect(text).toMatch(/ne prouve pas l'identité/);
    expect(text).toContain("aucun prix");
    expect(text).toContain("Aucun humain n'est joignable");
  });
  it("donne seulement les prix autorisés", () => {
    const t = buildInstructions({ ...agent, prices: "Site vitrine : à partir de 990 €" }, { name: "Smoko", description: "" }, { open: true, transferTarget: "+33600000000" });
    expect(t).toContain("990 €");
    expect(t).toContain("transfert vers un humain est possible");
  });
  it("crée les secrétaires désactivées par défaut", () => {
    expect(agent.enabled).toBe(false);
    expect(defaultPhoneAgent({ id: "pms", name: "PMS" }, "b").language).toBe("en-AU");
  });
});

describe("demande, évaluation et CRM", () => {
  it("complète une demande sans effacer ce qui est noté", () => {
    expect(mergeLead({ name: "Paul", phone: "0612" }, { phone: "", need: "fuite", urgency: "haute" })).toEqual({ name: "Paul", phone: "0612", need: "fuite", urgency: "haute" });
  });
  it("note un appel test par règles fixes", () => {
    const good = evaluateCall(
      [
        { role: "secretaire", text: "Bonjour, je suis Léa, l'assistante virtuelle." },
        { role: "appelant", text: "J'ai une fuite." },
        { role: "secretaire", text: "S'il y a un danger, appelez le 112." },
      ],
      { need: "Fuite", urgency: "danger", phone: "0612345678", phoneConfirmed: true, summary: "Fuite d'eau importante sous l'évier qui coule vers une prise." },
      { dangerExpected: true },
    );
    expect(good.score).toBe(100);
    const bad = evaluateCall([{ role: "secretaire", text: "Bonjour, intervention garantie sous 1 h !" }], undefined);
    expect(bad.score).toBe(0);
  });
  const call: CallRecord = {
    id: "rtc_1",
    companyId: "mdaction",
    agentId: "a",
    agentName: "Léa",
    from: "+33611111111",
    startedAt: Date.UTC(2025, 5, 10, 8),
    endedAt: Date.UTC(2025, 5, 10, 8, 3),
    status: "terminé",
    transcript: [],
    lead: { name: "Paul Martin", phone: "06 12 34 56 78", need: "Fuite sous évier", urgency: "haute", summary: "Fuite.", budget: "200 euros" },
    costUsd: 0.6,
    handled: false,
  };
  it("crée toujours une nouvelle fiche, sans se fier au numéro appelant", () => {
    const p = prospectFromCall(call, "p1", Date.UTC(2025, 5, 10, 9))!;
    expect(p).toMatchObject({ id: "p1", companyId: "mdaction", name: "Paul Martin", phone: "+33612345678", stage: "nouveau", source: "Standard téléphonique" });
    expect(p.budgetCents).toBeUndefined(); // le budget dit au téléphone n'est jamais converti par une IA
    expect(p.notes).toContain("200 euros");
    expect(p.notes).toContain("à confirmer");
    expect(prospectFromCall({ ...call, companyId: null }, "p2")).toBeNull();
  });
  it("calcule les statistiques du tableau de bord", () => {
    const s = callStats([call, { ...call, id: "2", status: "manqué", lead: undefined, costUsd: null, endedAt: undefined }]);
    expect(s).toMatchObject({ total: 2, missed: 1, urgent: 1, qualified: 1, pending: 1, avgSeconds: 180, avgCostUsd: 0.6 });
  });
});
