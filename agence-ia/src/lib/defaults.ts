import { DEFAULT_EMPLOYEES } from "./employees";
import { GROUP_ID, type Channel, type Company, type Doc, type Settings, type WorkspaceData } from "./types";

export const WORKSPACE_VERSION = 4;
/**
 * Version où les salariés de départ actuels ont été ajoutés. Une sauvegarde plus ancienne
 * reçoit ceux qui lui manquent ; une plus récente non (sinon un salarié supprimé reviendrait).
 * v3 : machine commerciale (prospects, devis) et simulateur stratégique.
 * v4 : secrétaires virtuelles (standard téléphonique).
 */
export const EMPLOYEES_ADDED_IN_VERSION = 2;

export const DEFAULT_SETTINGS: Settings = {
  agencyName: "Mon groupe",
  bossName: "Patron",
  replyLength: "court",
  autoHandoff: true,
  handoffDepth: 2,
  autoMemory: true,
  budgets: { daily: 5, monthly: 60, perCompanyMonthly: 0, perMeeting: 1, alertAt: 80 },
  onboarded: false,
};

/** Espaces de départ. « Groupe » est l'espace partagé, lisible depuis toutes les entreprises. */
export const DEFAULT_COMPANIES: Omit<Company, "createdAt">[] = [
  { id: GROUP_ID, name: "Groupe (partagé)", short: "GR", color: "#475569", description: "Espace commun à toutes les entreprises : ce qui est rangé ici est visible partout." },
  { id: "smoko", name: "Smoko Media", short: "SM", color: "#F97316", description: "" },
  { id: "msp31", name: "MSP 31 Multiservices", short: "M31", color: "#2563EB", description: "" },
  { id: "pms", name: "Perth Multi Services", short: "PMS", color: "#C9A84C", description: "" },
  { id: "mdaction", name: "MD Action", short: "MD", color: "#7C3AED", description: "" },
  { id: "tailvia", name: "Tailvia", short: "TV", color: "#10B981", description: "" },
];

export function generalChannelId(companyId: string) {
  return `general-${companyId}`;
}

export function makeGeneralChannel(companyId: string, now = Date.now()): Channel {
  return {
    id: generalChannelId(companyId),
    companyId,
    name: "général",
    kind: "channel",
    topic:
      companyId === GROUP_ID
        ? "Le canal de tout le groupe : sujets qui concernent plusieurs entreprises."
        : "L'espace commun de cette entreprise : toute l'équipe lit et répond ici.",
    createdAt: now,
    lastActivity: now,
  };
}

export function companyDocTemplate(company: Pick<Company, "id" | "name">, now = Date.now()): Doc {
  return {
    id: `doc-fiche-${company.id}`,
    companyId: company.id,
    title: `Fiche entreprise — ${company.name}`,
    shared: true,
    updatedAt: now,
    content: `## Activité
(Ce que fait ${company.name}, pour qui, où, et ce qui la rend différente.)

## Offre et prix
- …

## Clients types
- …

## Canaux (site, réseaux, Google)
- Site : …
- Instagram / TikTok : …
- Fiche Google : …

## Priorités du moment
1. …`,
  };
}

const GROUP_DOCS: Omit<Doc, "updatedAt">[] = [
  {
    id: "doc-groupe",
    companyId: GROUP_ID,
    title: "Le patron et le groupe",
    shared: true,
    content: `## Comment je travaille
- Langue : …
- Je préfère des réponses : courtes / détaillées
- Ce qui m'agace : …

## Les entreprises du groupe
- Smoko Media : …
- MSP 31 Multiservices : …
- Perth Multi Services : …
- MD Action : …
- Tailvia : …`,
  },
  {
    id: "doc-chiffrage",
    companyId: GROUP_ID,
    title: "Règles de chiffrage (devis)",
    shared: true,
    content: `## Règles pour les devis et estimations
- Marge de sécurité ajoutée aux temps estimés : … %
- Objectif de main-d'œuvre par journée planifiée (hors matériaux) : …
- Taxes à appliquer : …
- Présentation : style Xero (lignes claires, sous-totaux, taxes, total).`,
  },
];

export function createDefaultWorkspace(): WorkspaceData {
  const now = Date.now();
  const companies: Company[] = DEFAULT_COMPANIES.map((c) => ({ ...c, createdAt: now }));
  const employees = Object.fromEntries(DEFAULT_EMPLOYEES.map((e) => [e.id, structuredClone(e)]));
  const channels: Record<string, Channel> = {};
  const messages: WorkspaceData["messages"] = {};
  for (const c of companies) {
    const ch = makeGeneralChannel(c.id, now);
    channels[ch.id] = ch;
    messages[ch.id] = [];
  }
  messages[generalChannelId(GROUP_ID)] = [
    {
      id: "welcome",
      author: "leo",
      content:
        "Bienvenue dans l'espace commun ! 👋 Choisis une entreprise en haut à gauche : chacune a ses canaux, ses documents, sa mémoire et ses tâches, bien séparés. Ici, dans **Groupe**, on parle de ce qui concerne tout le monde.\n\nPose une question ou donne un brief : je fais passer à la bonne personne. Tu peux aussi appeler quelqu'un avec **@prénom** (ex. @max) ou toute l'équipe avec **@equipe**. Pour un gros travail, lance une **mission** : je découpe, je répartis, Élise vérifie, je te livre.",
      createdAt: now,
      status: "done",
    },
  ];
  const docs: Doc[] = [
    ...GROUP_DOCS.map((d) => ({ ...d, updatedAt: now })),
    ...companies.filter((c) => c.id !== GROUP_ID).map((c) => companyDocTemplate(c, now)),
  ];
  return {
    version: WORKSPACE_VERSION,
    updatedAt: now,
    settings: structuredClone(DEFAULT_SETTINGS),
    companies,
    employees,
    employeeOrder: DEFAULT_EMPLOYEES.map((e) => e.id),
    channels,
    messages,
    docs,
    tasks: [],
    memories: [],
    usage: [],
    prospects: [],
    quotes: [],
    simulations: [],
    phoneAgents: [],
  };
}
