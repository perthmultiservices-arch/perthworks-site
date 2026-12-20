export type ProviderId =
  | "anthropic"
  | "openai"
  | "xai"
  | "google"
  | "perplexity"
  | "deepseek"
  | "ollama";

export type Department =
  | "Direction"
  | "Administration & Finance"
  | "Commercial"
  | "Création"
  | "Vidéo & Réseaux"
  | "Web & SEO"
  | "E-commerce"
  | "Data & Automatisation";

/** Niveaux d'autonomie d'un agent. */
export type Autonomy = "assistant" | "copilote" | "autonome" | "supervision";

/** "groupe" = espace partagé visible par toutes les entreprises. */
export const GROUP_ID = "groupe";

export interface Company {
  id: string;
  name: string;
  short: string;
  color: string;
  description: string;
  createdAt: number;
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  department: Department;
  provider: ProviderId;
  /** Modèle précis. Vide = modèle par défaut du cerveau. */
  model?: string;
  /** Graine de l'avatar illustré. */
  avatarSeed: string;
  /** Réglages précis de l'avatar illustré (coiffure, barbe, lunettes). */
  avatarStyle?: { hair?: string; beard?: string; glasses?: string };
  /** Photo perso (data URL) qui remplace l'avatar illustré. */
  avatarImage?: string;
  color: string;
  /** Présentation courte, visible sur la page Équipe. */
  bio: string;
  /** Fiche de poste détaillée : expertise, méthode, ton. Envoyée au modèle. */
  persona: string;
  traits: string[];
  quote: string;
  since: number;
  /** D'où vient ce salarié : un de tes agents, ou une recrue externe. */
  origin: string;
  /** Petits statuts « vie de bureau ». */
  statuses: string[];
  /** Objectifs du poste */
  objectives: string[];
  /** Indicateurs de performance suivis */
  kpis: string[];
  /** Outils autorisés (connecteurs futurs inclus) */
  tools: string[];
  autonomy: Autonomy;
  /** Peut faire des recherches sur internet pendant sa réponse. */
  webSearch?: boolean;
  /** Entreprises où il intervient (vide = toutes) */
  companyIds?: string[];
  /** Plafond de dépense quotidien propre (USD, 0 = aucun) */
  dailyBudget?: number;
  active: boolean;
}

export type MessageStatus = "streaming" | "done" | "error";

export interface Message {
  id: string;
  /** "boss", "system" ou l'id d'un salarié */
  author: string;
  content: string;
  createdAt: number;
  status?: MessageStatus;
  error?: string;
  model?: string;
  cost?: number | null;
  kind?: "meeting-open" | "meeting-turn" | "meeting-summary" | "handoff" | "review";
}

export type ChannelKind = "channel" | "dm" | "meeting";

export interface MeetingInfo {
  /** réunion = tour de table ; mission = découpage, exécution, contrôle qualité, livraison */
  mode: "reunion" | "mission";
  agenda: string;
  facilitator: string;
  participants: string[];
  rounds: number;
  status: "running" | "done" | "stopped";
}

export interface Channel {
  id: string;
  companyId: string;
  name: string;
  kind: ChannelKind;
  topic?: string;
  /** dm : [idSalarié] — réunion : participants */
  members?: string[];
  meeting?: MeetingInfo;
  /** Résumé glissant des messages anciens (mémoire des longs fils). */
  summary?: { text: string; upTo: number; updatedAt: number };
  createdAt: number;
  lastActivity: number;
}

export interface Doc {
  id: string;
  companyId: string;
  title: string;
  content: string;
  /** Lu par toute l'équipe avant chaque réponse */
  shared: boolean;
  updatedAt: number;
}

export type MemoryCategory =
  | "décision"
  | "préférence"
  | "entreprise"
  | "client"
  | "projet"
  | "document"
  | "erreur"
  | "stratégie gagnante"
  | "autre";

export const MEMORY_CATEGORIES: MemoryCategory[] = [
  "décision",
  "préférence",
  "entreprise",
  "client",
  "projet",
  "document",
  "erreur",
  "stratégie gagnante",
  "autre",
];

/** Un souvenir de la mémoire longue durée. */
export interface Memory {
  id: string;
  companyId: string;
  text: string;
  category: MemoryCategory;
  /** "team" = toute l'équipe, sinon l'id du salarié qui le garde pour lui */
  scope: string;
  source: "auto" | "pin" | "manual";
  /** Qui l'a dit / d'où ça vient */
  author?: string;
  channelId?: string;
  /** Toujours rappelé, quelle que soit la question */
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TaskStatus = "todo" | "doing" | "done";

export interface Task {
  id: string;
  companyId: string;
  title: string;
  assignee?: string;
  status: TaskStatus;
  createdAt: number;
  sourceChannel?: string;
  due?: string;
}

export type UsagePurpose = "chat" | "meeting" | "dispatch" | "memory" | "summary";

/** Une consommation d'IA, enregistrée après chaque appel. */
export interface UsageRecord {
  id: string;
  at: number;
  companyId: string;
  employeeId?: string;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** USD, null si le prix du modèle est inconnu */
  cost: number | null;
  purpose: UsagePurpose;
}

export interface Budgets {
  /** USD, 0 = pas de limite */
  daily: number;
  monthly: number;
  perCompanyMonthly: number;
  perMeeting: number;
  /** pourcentage d'alerte (ex. 80) */
  alertAt: number;
}

export interface Settings {
  agencyName: string;
  bossName: string;
  replyLength: "court" | "normal" | "détaillé";
  autoHandoff: boolean;
  handoffDepth: number;
  /** L'équipe retient d'elle-même les infos importantes */
  autoMemory: boolean;
  budgets: Budgets;
  onboarded: boolean;
}

/* ---------- Machine commerciale (CRM, devis) ---------- */

export type ProspectStage = "nouveau" | "contacte" | "qualifie" | "proposition" | "gagne" | "perdu";

export interface Prospect {
  id: string;
  companyId: string;
  name: string;
  contact?: string;
  email?: string;
  phone?: string;
  sector?: string;
  source?: string;
  /** Besoin exprimé par le prospect. */
  need?: string;
  /** Budget annoncé, en centimes. */
  budgetCents?: number;
  /** Échéance du projet du prospect (AAAA-MM-JJ). */
  deadline?: string;
  stage: ProspectStage;
  /** Refus ou désinscription : plus aucune relance proposée. */
  optOut: boolean;
  lastContactAt?: number;
  /** Prochaine action prévue (AAAA-MM-JJ). */
  nextActionAt?: string;
  nextAction?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export type QuoteStatus = "brouillon" | "envoye" | "accepte" | "refuse" | "expire";

export interface QuoteLine {
  id: string;
  label: string;
  /** Quantité en millièmes (1 = 1000) pour rester exact avec les décimales. */
  qtyMilli: number;
  unitCents: number;
  /** Taux de TVA en points de base (20 % = 2000). */
  vatBp: number;
}

export interface Quote {
  id: string;
  companyId: string;
  prospectId?: string;
  number: string;
  title: string;
  currency: string;
  lines: QuoteLine[];
  /** Remise globale en points de base sur le total HT (10 % = 1000). */
  discountBp: number;
  /** Acompte demandé en points de base du TTC (30 % = 3000). */
  depositBp: number;
  status: QuoteStatus;
  createdAt: number;
  updatedAt: number;
  sentAt?: number;
  /** Date de fin de validité (AAAA-MM-JJ). */
  validUntil?: string;
  notes?: string;
}

/* ---------- Simulateur stratégique ---------- */

export type SimInputKey = "price" | "volume" | "unitCost" | "fixedCosts" | "investment" | "months" | "rampMonths";

export interface SimInput {
  /** Valeur réaliste. Montants en centimes, volume en unités par mois, durées en mois. */
  value: number;
  /** Vrai si la valeur vient d'une donnée vérifiée (facture, devis fournisseur, historique). */
  verified: boolean;
  source?: string;
}

export interface Simulation {
  id: string;
  companyId: string;
  title: string;
  currency: string;
  inputs: Record<SimInputKey, SimInput>;
  /** Écart des scénarios en % (ex. 30 : pessimiste −30 % de volume, optimiste +30 %). */
  spreadPct: number;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

/* ---------- Standard téléphonique ---------- */

export type PhoneLanguage = "fr-FR" | "en-AU" | "en" | "es";
export type PhoneProcedure = "commercial" | "travaux" | "urgence" | "anglais" | "sav";

export interface OpeningSlot {
  /** Jours concernés : 0 = dimanche … 6 = samedi. */
  days: number[];
  /** Heure locale « HH:MM ». */
  open: string;
  close: string;
}

/** Secrétaire virtuelle d'une entreprise (agent téléphonique). */
export interface PhoneAgent {
  id: string;
  companyId: string;
  /** Désactivée par défaut : aucun appel n'est décroché tant que le patron ne l'active pas. */
  enabled: boolean;
  name: string;
  /** Voix de synthèse fournie par OpenAI (jamais l'imitation d'une vraie personne). */
  voice: string;
  language: PhoneLanguage;
  /** Langues supplémentaires acceptées si l'appelant les parle. */
  otherLanguages: PhoneLanguage[];
  tone: "professionnel" | "chaleureux";
  pace: "posé" | "normal" | "rapide";
  personality: string;
  greeting: string;
  /** Numéros (format international +33…) qui arrivent sur cette secrétaire. */
  phoneNumbers: string[];
  timezone: string;
  hours: OpeningSlot[];
  /** Hors horaires : prendre un message, transférer à l'astreinte, ou ne pas décrocher. */
  afterHours: "message" | "astreinte" | "refuser";
  procedure: PhoneProcedure;
  skills: string;
  knowledge: string;
  /** Seuls prix que la secrétaire a le droit d'annoncer. Vide = aucun prix annoncé. */
  prices: string;
  transferNumber?: string;
  onCallNumber?: string;
  /** Codes postaux ou villes desservis (un par ligne). Vide = pas de vérification. */
  serviceArea: string;
  /** Consigne validée par le patron pour un danger immédiat (ex. « appelez le 112 »). */
  emergencyAdvice: string;
  instructions: string;
  maxCallMinutes: number;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceData {
  version: number;
  updatedAt: number;
  settings: Settings;
  companies: Company[];
  employees: Record<string, Employee>;
  employeeOrder: string[];
  channels: Record<string, Channel>;
  messages: Record<string, Message[]>;
  docs: Doc[];
  tasks: Task[];
  memories: Memory[];
  usage: UsageRecord[];
  prospects: Prospect[];
  quotes: Quote[];
  simulations: Simulation[];
  phoneAgents: PhoneAgent[];
}

/* ---------- Échanges avec le serveur ---------- */

export interface ChatHistoryItem {
  author: string;
  authorName: string;
  content: string;
}

export interface RosterItem {
  id: string;
  name: string;
  role: string;
  department?: string;
}

export interface ChatRequest {
  employee: Pick<
    Employee,
    | "id"
    | "firstName"
    | "lastName"
    | "role"
    | "department"
    | "provider"
    | "model"
    | "persona"
    | "traits"
    | "quote"
    | "since"
    | "webSearch"
    | "objectives"
    | "kpis"
    | "autonomy"
  >;
  roster: RosterItem[];
  settings: Pick<Settings, "agencyName" | "bossName" | "replyLength">;
  company: { name: string; description: string; isGroup: boolean };
  docs: { title: string; content: string }[];
  channel: { kind: ChannelKind; name: string; topic?: string; meeting?: MeetingInfo };
  history: ChatHistoryItem[];
  /** Souvenirs pertinents choisis pour cette réponse */
  memories?: { text: string; category: string; scope: string; date: number }[];
  /** Résumé des messages plus anciens du fil */
  summary?: string;
  instruction?: string;
}

/** Consommation renvoyée par le serveur à la fin d'un appel. */
export interface UsageReport {
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface StatusResponse {
  providers: Record<ProviderId, boolean>;
  defaults: Record<ProviderId, string>;
  connectors: Record<string, boolean>;
  storage: boolean;
  auth: boolean;
  demo: boolean;
  /** Arrêt d'urgence enclenché sur le serveur (partagé entre tous les appareils) */
  halted?: boolean;
  /** Appels reçus qui attendent d'être traités dans l'appli. */
  /** Appels qualifiés pas encore traités, par entreprise (badge du standard). */
  phonePending?: Record<string, number>;
  security?: {
    /** ok = SESSION_SECRET solide ; dev = secret de développement (sur ton ordinateur seulement) */
    sessionSecret: "ok" | "dev" | "missing";
    encryption: "ok" | "missing" | "invalid";
    /** compteurs et journaux partagés par Redis (sinon gardés en mémoire du serveur) */
    sharedKv: boolean;
  };
}
