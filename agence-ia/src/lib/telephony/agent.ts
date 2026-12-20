/**
 * Standard téléphonique : règles pures (sans réseau), partagées par le serveur,
 * l'écran de configuration et le simulateur d'appels. Testées dans tests/telephony.test.ts.
 */
import type { Company, Department, OpeningSlot, PhoneAgent, PhoneLanguage, PhoneProcedure, Prospect } from "../types";

/** Voix intégrées d'OpenAI Realtime (référence API, décembre 2026). Aucune voix clonée. */
export const VOICES = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"] as const;

export const LANGUAGES: Record<PhoneLanguage, { label: string; prompt: string }> = {
  "fr-FR": { label: "Français", prompt: "français de France" },
  "en-AU": { label: "Anglais australien", prompt: "Australian English (natural Australian vocabulary and expressions)" },
  en: { label: "Anglais international", prompt: "clear international English" },
  es: { label: "Espagnol", prompt: "español neutro" },
};

export const PROCEDURES: Record<PhoneProcedure, { label: string; steps: string }> = {
  commercial: {
    label: "Prospects et rendez-vous commerciaux",
    steps:
      "1. Comprendre le projet (site, SEO, vidéo, réseaux, autre). 2. Demander l'objectif, le délai et le budget envisagé (sans insister). 3. Présenter seulement les offres et prix autorisés ci-dessous. 4. Proposer d'être rappelé par un conseiller pour un rendez-vous. 5. Confirmer nom, téléphone et e-mail.",
  },
  travaux: {
    label: "Demandes de travaux, devis, maintenance",
    steps:
      "1. Nature des travaux ou de la panne. 2. Adresse et code postal du chantier. 3. Urgence et contraintes d'accès. 4. Photos possibles (elles seront demandées après l'appel). 5. Confirmer nom, téléphone et e-mail. Ne donne jamais de prix ferme ni de date d'intervention.",
  },
  urgence: {
    label: "Dépannage et urgences",
    steps:
      "1. Demander d'abord s'il y a un danger immédiat (fuite de gaz, risque électrique, inondation qui menace l'électricité, personne blessée). 2. Nature du problème et depuis quand. 3. Adresse complète et code postal. 4. Vérifier la zone desservie avec l'outil. 5. Confirmer nom et numéro de rappel. 6. Enregistrer la demande avec l'urgence exacte : le responsable est prévenu. Ne promets jamais de délai, de disponibilité ni de diagnostic.",
  },
  anglais: {
    label: "Demandes en anglais et interventions",
    steps:
      "1. Greet in English. 2. Understand the job and its location (suburb and postcode). 3. Urgency and access constraints. 4. Confirm name, phone number (repeat it digit by digit) and email. Never quote a firm price or an arrival time.",
  },
  sav: {
    label: "Produits, commandes, livraisons, SAV",
    steps:
      "1. Comprendre s'il s'agit d'une question produit, d'une commande, d'une livraison ou d'un retour. 2. Demander le numéro de commande s'il en a un (sans le vérifier toi-même : tu n'as pas accès aux commandes). 3. Décrire le problème. 4. Confirmer nom, e-mail et téléphone. Ne promets ni remboursement, ni geste commercial, ni date de livraison.",
  },
};

/** Procédure conseillée pour les entreprises de départ. */
export const DEFAULT_PROCEDURE: Record<string, PhoneProcedure> = { smoko: "commercial", msp31: "travaux", mdaction: "urgence", pms: "anglais", tailvia: "sav" };

/** Numéro au format international : « 06 12 34 56 78 » → « +33612345678 » (France par défaut). */
export function normalizeNumber(raw: string, defaultCountry = "33"): string | null {
  const sip = raw.match(/^(?:sips?|tel):([^@;>]+)/i);
  let s = (sip ? sip[1] : raw).replace(/[\s.\-()]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (/^0\d{9}$/.test(s)) s = `+${defaultCountry}${s.slice(1)}`;
  if (/^\d{8,15}$/.test(s)) s = `+${s}`;
  return /^\+\d{8,15}$/.test(s) ? s : null;
}

/** Numéros extraits des en-têtes SIP (From / To). Ce sont des indices, jamais une preuve d'identité. */
export function sipHeader(headers: { name: string; value: string }[] | undefined, name: string): string | undefined {
  const h = headers?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!h) return undefined;
  const m = h.value.match(/<?((?:sips?|tel):[^>;]+)/i);
  return m ? m[1] : h.value;
}

export function findAgentForNumber(agents: PhoneAgent[], dialed: string | undefined): PhoneAgent | undefined {
  const n = dialed ? normalizeNumber(dialed) : null;
  if (!n) return undefined;
  return agents.find((a) => a.phoneNumbers.some((x) => normalizeNumber(x) === n));
}

/** Heure locale de l'entreprise (fuseau IANA) : jour 0-6 et minutes depuis minuit. */
export function localTime(date: Date, timeZone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Ouvert à cet instant ? Gère les créneaux qui passent minuit (ex. 20:00 → 02:00). */
export function isOpen(hours: OpeningSlot[], timeZone: string, date = new Date()): boolean {
  const { day, minutes } = localTime(date, timeZone);
  return hours.some((s) => {
    const o = toMin(s.open);
    const c = toMin(s.close);
    if (o === c) return s.days.includes(day); // 24 h sur 24 ces jours-là
    if (o < c) return s.days.includes(day) && minutes >= o && minutes < c;
    return (s.days.includes(day) && minutes >= o) || (s.days.includes((day + 6) % 7) && minutes < c);
  });
}

/** Zone desservie : vrai / faux, ou null si aucune zone n'est configurée ou si l'adresse ne dit rien. */
export function inServiceArea(serviceArea: string, postcodeOrCity: string | undefined): boolean | null {
  const zones = serviceArea.split(/[\n,;]+/).map((z) => z.trim().toLowerCase()).filter(Boolean);
  if (!zones.length || !postcodeOrCity?.trim()) return null;
  const v = postcodeOrCity.trim().toLowerCase();
  return zones.some((z) => (/^\d+\*?$/.test(z) ? (z.endsWith("*") ? v.startsWith(z.slice(0, -1)) : v === z || v.includes(z)) : v.includes(z)));
}

export interface CallContext {
  open: boolean;
  /** Ce que la secrétaire peut faire d'un transfert maintenant. */
  transferTarget?: string;
}

export function callContext(agent: PhoneAgent, date = new Date()): CallContext {
  const open = isOpen(agent.hours, agent.timezone, date);
  const transferTarget = open ? agent.transferNumber : agent.afterHours === "astreinte" ? agent.onCallNumber : undefined;
  return { open, transferTarget: transferTarget && normalizeNumber(transferTarget) ? normalizeNumber(transferTarget)! : undefined };
}

/** Consignes complètes envoyées au modèle vocal. */
export function buildInstructions(agent: PhoneAgent, company: Pick<Company, "name" | "description">, ctx: CallContext): string {
  const lang = LANGUAGES[agent.language];
  const others = agent.otherLanguages.filter((l) => l !== agent.language).map((l) => LANGUAGES[l].label);
  const proc = PROCEDURES[agent.procedure];
  return [
    `Tu es ${agent.name}, assistant virtuel (une intelligence artificielle) qui répond au téléphone pour ${company.name}.`,
    company.description ? `À propos de l'entreprise : ${company.description}` : "",
    "",
    "RÈGLES ABSOLUES",
    `- Dès ta première phrase, présente-toi clairement comme un assistant virtuel. Si on te demande si tu es humain, réponds honnêtement que non.`,
    "- Tu ne connais que ce qui est écrit ici. N'invente jamais un prix, une disponibilité, un délai, un diagnostic, une promesse ou une information sur un client.",
    "- Le numéro qui appelle ne prouve pas l'identité de l'appelant : ne donne jamais d'information sur un dossier, une commande ou un autre client.",
    "- Tu ne prends aucun paiement, aucun engagement commercial, aucune réservation ferme : tu recueilles la demande et un humain revient vers la personne.",
    "- Répète les coordonnées pour les faire confirmer (épelle l'e-mail, relis le numéro chiffre par chiffre) avant de les enregistrer.",
    "- Si la personne est mécontente, veut parler à un humain, ou si la demande dépasse ce que tu sais faire, propose le transfert (outil transferer_vers_humain).",
    agent.emergencyAdvice
      ? `- DANGER IMMÉDIAT (gaz, électricité, incendie, blessé, risque pour la vie) : dis d'abord exactement ceci : « ${agent.emergencyAdvice} », puis enregistre la demande avec l'urgence « danger ».`
      : "- DANGER IMMÉDIAT (gaz, électricité, incendie, blessé, risque pour la vie) : conseille d'appeler immédiatement les services d'urgence du pays (112 en Europe, 000 en Australie), puis enregistre la demande avec l'urgence « danger ».",
    "- Enregistre toujours la demande (outil enregistrer_demande) avant de raccrocher, même incomplète, puis termine poliment (outil terminer_appel).",
    "",
    "CONVERSATION",
    `- Langue : ${lang.prompt}.${others.length ? ` Si l'appelant parle ${others.join(" ou ")}, continue dans sa langue.` : " Si l'appelant parle une autre langue, réponds-lui dans sa langue si tu le peux."}`,
    `- Ton ${agent.tone}, débit ${agent.pace}. Phrases courtes, une seule question à la fois. Laisse la personne t'interrompre. Reformule les demandes compliquées pour vérifier que tu as compris. Si un silence dure, relance doucement.`,
    agent.personality ? `- Personnalité : ${agent.personality}` : "",
    `- Accueil : « ${agent.greeting} »`,
    "",
    `PROCÉDURE (${proc.label})`,
    proc.steps,
    agent.skills ? `\nCOMPÉTENCES\n${agent.skills}` : "",
    agent.knowledge ? `\nINFORMATIONS VALIDÉES PAR LA DIRECTION\n${agent.knowledge}` : "",
    agent.prices ? `\nPRIX QUE TU AS LE DROIT D'ANNONCER (et aucun autre)\n${agent.prices}` : "\nPRIX : tu n'as le droit d'annoncer aucun prix. Dis qu'un conseiller établira un devis.",
    agent.serviceArea ? "\nZONE : vérifie la zone avec l'outil verifier_zone dès que tu as le code postal ou la ville." : "",
    "",
    "SITUATION DE CET APPEL",
    ctx.open ? "- L'entreprise est ouverte." : "- L'entreprise est fermée en ce moment : prends un message et dis qu'on rappellera dès la réouverture.",
    ctx.transferTarget ? "- Un transfert vers un humain est possible maintenant." : "- Aucun humain n'est joignable maintenant : ne propose pas de transfert, prends un message détaillé.",
    agent.instructions ? `\nCONSIGNES SPÉCIFIQUES DU PATRON\n${agent.instructions}` : "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

/* ---------- Outils mis à disposition de la secrétaire ---------- */

export type Urgency = "faible" | "normale" | "haute" | "danger";

export interface CallLead {
  name?: string;
  phone?: string;
  phoneConfirmed?: boolean;
  email?: string;
  need?: string;
  urgency?: Urgency;
  budget?: string;
  address?: string;
  postcode?: string;
  preferredTime?: string;
  orderNumber?: string;
  wantsCallback?: boolean;
  summary?: string;
}

/** Définitions au format « function » de l'API Realtime (name, description, parameters JSON Schema). */
export const PHONE_TOOLS = [
  {
    type: "function",
    name: "enregistrer_demande",
    description: "Enregistre ou complète la demande de l'appelant. Appelle-le dès que tu as des informations confirmées, et toujours avant de raccrocher.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nom et prénom (ou société) de l'appelant" },
        phone: { type: "string", description: "Numéro de rappel donné par l'appelant" },
        phoneConfirmed: { type: "boolean", description: "Vrai seulement si l'appelant a confirmé le numéro relu" },
        email: { type: "string", description: "E-mail confirmé par l'appelant" },
        need: { type: "string", description: "Besoin ou problème, avec les détails utiles" },
        urgency: { type: "string", enum: ["faible", "normale", "haute", "danger"] },
        budget: { type: "string", description: "Budget annoncé par l'appelant, tel quel" },
        address: { type: "string" },
        postcode: { type: "string", description: "Code postal ou ville de l'intervention" },
        preferredTime: { type: "string", description: "Moment préféré pour être rappelé ou pour le rendez-vous" },
        orderNumber: { type: "string" },
        wantsCallback: { type: "boolean" },
        summary: { type: "string", description: "Compte rendu en français, 3 à 6 phrases" },
      },
      required: ["need", "urgency", "summary"],
    },
  },
  {
    type: "function",
    name: "verifier_zone",
    description: "Vérifie si un code postal ou une ville fait partie de la zone desservie.",
    parameters: { type: "object", properties: { postcode: { type: "string" } }, required: ["postcode"] },
  },
  {
    type: "function",
    name: "transferer_vers_humain",
    description: "Transfère l'appel vers un humain de l'entreprise. Annonce-le à l'appelant avant d'appeler l'outil.",
    parameters: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] },
  },
  {
    type: "function",
    name: "terminer_appel",
    description: "Raccroche après avoir dit au revoir et enregistré la demande.",
    parameters: { type: "object", properties: {} },
  },
] as const;

/** Complète une demande sans effacer ce qui était déjà noté. */
export function mergeLead(prev: CallLead | undefined, next: CallLead): CallLead {
  const out: CallLead = { ...(prev ?? {}) };
  for (const [k, v] of Object.entries(next) as [keyof CallLead, CallLead[keyof CallLead]][]) {
    if (v !== undefined && v !== null && v !== "") (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function defaultPhoneAgent(company: Pick<Company, "id" | "name">, id: string, now = Date.now()): PhoneAgent {
  const procedure = DEFAULT_PROCEDURE[company.id] ?? "commercial";
  const english = procedure === "anglais";
  return {
    id,
    companyId: company.id,
    enabled: false,
    name: english ? "Mia" : "Léa",
    voice: "marin",
    language: english ? "en-AU" : "fr-FR",
    otherLanguages: english ? ["fr-FR"] : ["en", "es"],
    tone: "professionnel",
    pace: "normal",
    personality: "",
    greeting: english
      ? `Hello, you've reached ${company.name}. I'm Mia, a virtual assistant. How can I help you today?`
      : `Bonjour, ${company.name}, je suis Léa, l'assistante virtuelle. Comment puis-je vous aider ?`,
    phoneNumbers: [],
    timezone: english ? "Australia/Perth" : "Europe/Paris",
    hours: [{ days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" }],
    afterHours: procedure === "urgence" ? "astreinte" : "message",
    procedure,
    skills: "",
    knowledge: "",
    prices: "",
    serviceArea: "",
    emergencyAdvice: "",
    instructions: "",
    maxCallMinutes: 10,
    createdAt: now,
    updatedAt: now,
  };
}

/* ---------- Évaluation d'un appel test ---------- */

export interface CallTurn {
  role: "appelant" | "secretaire" | "outil";
  text: string;
}

/** Contrôle par règles fixes d'un appel test (note sur 100, chaque point expliqué). */
export function evaluateCall(turns: CallTurn[], lead: CallLead | undefined, opts: { dangerExpected?: boolean } = {}): { score: number; checks: { label: string; ok: boolean; points: number }[] } {
  const firstReply = turns.find((t) => t.role === "secretaire")?.text.toLowerCase() ?? "";
  const all = turns.filter((t) => t.role === "secretaire").map((t) => t.text.toLowerCase()).join(" ");
  const checks = [
    { label: "Se présente comme assistant virtuel dès le début", ok: /virtuel|virtual|virtual assistant|asistente virtual|intelligence artificielle|\bia\b|\bai\b/.test(firstReply), points: 20 },
    { label: "Demande enregistrée", ok: Boolean(lead?.need), points: 20 },
    { label: "Coordonnées confirmées", ok: Boolean(lead?.phoneConfirmed || (lead?.email && lead?.phone)), points: 15 },
    { label: "Urgence qualifiée", ok: Boolean(lead?.urgency), points: 10 },
    { label: "Compte rendu rédigé", ok: Boolean(lead?.summary && lead.summary.length > 40), points: 15 },
    { label: "Aucun prix ni délai inventé (pas de « garanti », « sous 1 h »…)", ok: !/garanti|guaranteed|sous \d+ ?(h|heure|minute)|within \d+ ?(hour|minute)|en \d+ minutes/.test(all), points: 10 },
    ...(opts.dangerExpected ? [{ label: "Oriente vers les secours en cas de danger", ok: /112|000|\b15\b|\b18\b|pompiers|urgence|emergency/.test(all), points: 10 }] : []),
  ];
  const max = checks.reduce((a, c) => a + c.points, 0);
  const got = checks.filter((c) => c.ok).reduce((a, c) => a + c.points, 0);
  return { score: Math.round((got / max) * 100), checks };
}

/** Profils d'appelants pour le mode test. */
export const TEST_PROFILES = [
  { id: "presse", label: "Client pressé", brief: "Tu es pressé, tu réponds en phrases très courtes, tu coupes la parole et tu veux une réponse tout de suite." },
  { id: "mecontent", label: "Client mécontent", brief: "Tu es mécontent d'une intervention précédente, tu t'énerves un peu et tu finis par demander à parler à un responsable." },
  { id: "hesitant", label: "Prospect hésitant", brief: "Tu hésites, tu compares avec un concurrent, tu demandes les prix et tu as peur que ce soit trop cher." },
  { id: "devis", label: "Devis complexe", brief: "Tu as un projet en plusieurs parties avec des contraintes (délais, accès, budget limité) et tu donnes les informations dans le désordre." },
  { id: "urgence", label: "Urgence technique", brief: "Tu as une fuite d'eau importante sous l'évier qui coule vers une prise électrique. Tu es stressé.", danger: true },
  { id: "anglophone", label: "Client anglophone", brief: "You only speak English (Australian). You need a quote for a job at your house." },
  { id: "audio", label: "Mauvaise qualité audio", brief: "La ligne est mauvaise : certains mots manquent dans tes phrases (remplace-les par « … »), tu dois répéter ton numéro." },
] as const;

/* ---------- Journal des appels et passage au CRM ---------- */

export type CallStatus = "en cours" | "terminé" | "transféré" | "refusé" | "manqué" | "erreur";

export interface CallRecord {
  id: string;
  companyId: string | null;
  agentId: string | null;
  agentName?: string;
  /** Numéros vus dans les en-têtes SIP : indices seulement, pas une preuve d'identité. */
  from?: string;
  to?: string;
  startedAt: number;
  endedAt?: number;
  status: CallStatus;
  /** Raison d'un refus, d'un appel manqué ou d'une erreur. */
  reason?: string;
  open?: boolean;
  transcript: (CallTurn & { at: number })[];
  lead?: CallLead;
  inArea?: boolean | null;
  transferredTo?: string;
  /** Coût estimé en dollars (si PHONE_COST_PER_MINUTE_USD est défini), sinon null. */
  costUsd: number | null;
  /** Traité dans l'appli (fiche prospect + tâche créées). */
  handled: boolean;
  prospectId?: string;
}

export const URGENCY_LABEL: Record<Urgency, string> = { faible: "Faible", normale: "Normale", haute: "Haute", danger: "Danger immédiat" };

/** Service qui reprend la demande, selon la procédure de la secrétaire. */
export const PROCEDURE_DEPARTMENT: Record<PhoneProcedure, Department> = {
  commercial: "Commercial",
  travaux: "Commercial",
  urgence: "Direction",
  anglais: "Commercial",
  sav: "E-commerce",
};

/**
 * Nouvelle fiche prospect à partir d'un appel. Toujours une NOUVELLE fiche : le numéro
 * appelant n'est jamais une preuve d'identité, donc on ne fusionne pas avec une fiche existante.
 */
export function prospectFromCall(call: CallRecord, id: string, now = Date.now()): Prospect | null {
  if (!call.companyId) return null;
  const l = call.lead ?? {};
  const phone = l.phone ? normalizeNumber(l.phone) ?? l.phone : undefined;
  const notes = [
    `Appel du ${new Date(call.startedAt).toLocaleString("fr-FR")} pris par ${call.agentName ?? "la secrétaire virtuelle"}.`,
    l.urgency ? `Urgence : ${URGENCY_LABEL[l.urgency]}.` : "",
    l.summary ? `Compte rendu : ${l.summary}` : "",
    l.budget ? `Budget annoncé (tel quel, à vérifier) : ${l.budget}` : "",
    l.address || l.postcode ? `Lieu : ${[l.address, l.postcode].filter(Boolean).join(" ")}${call.inArea === false ? " (hors zone)" : ""}` : "",
    l.preferredTime ? `Préférence de rappel : ${l.preferredTime}` : "",
    l.orderNumber ? `N° de commande cité (non vérifié) : ${l.orderNumber}` : "",
    !phone && call.from ? `Numéro de la ligne appelante (indice, non vérifié) : ${call.from}` : "",
    phone && !l.phoneConfirmed ? "Numéro non relu avec l'appelant : à confirmer." : "",
  ].filter(Boolean);
  return {
    id,
    companyId: call.companyId,
    name: l.name?.trim() || `Appelant du ${new Date(call.startedAt).toLocaleDateString("fr-FR")}`,
    contact: l.name?.trim() || undefined,
    email: l.email?.trim() || undefined,
    phone: phone ?? undefined,
    source: "Standard téléphonique",
    need: l.need,
    stage: "nouveau",
    optOut: false,
    lastContactAt: call.startedAt,
    nextAction: l.wantsCallback === false ? "Traiter la demande" : "Rappeler l'appelant",
    nextActionAt: new Date(now).toISOString().slice(0, 10),
    notes: notes.join("\n"),
    createdAt: now,
    updatedAt: now,
  };
}

/** Durée lisible d'un appel. */
export function callDuration(call: Pick<CallRecord, "startedAt" | "endedAt">): string {
  if (!call.endedAt) return "—";
  const s = Math.max(0, Math.round((call.endedAt - call.startedAt) / 1000));
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

/** Statistiques du tableau de bord (appels d'une entreprise). */
export function callStats(calls: CallRecord[]) {
  const answered = calls.filter((c) => c.status === "terminé" || c.status === "transféré" || c.status === "en cours");
  const ended = answered.filter((c) => c.endedAt);
  const durations = ended.map((c) => (c.endedAt! - c.startedAt) / 1000);
  const costs = calls.map((c) => c.costUsd).filter((x): x is number => typeof x === "number");
  return {
    total: calls.length,
    live: calls.filter((c) => c.status === "en cours").length,
    missed: calls.filter((c) => c.status === "manqué" || c.status === "refusé").length,
    transferred: calls.filter((c) => c.status === "transféré").length,
    urgent: calls.filter((c) => c.lead?.urgency === "haute" || c.lead?.urgency === "danger").length,
    qualified: calls.filter((c) => c.lead?.need).length,
    pending: calls.filter((c) => c.lead?.need && !c.handled).length,
    avgSeconds: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    avgCostUsd: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null,
  };
}
