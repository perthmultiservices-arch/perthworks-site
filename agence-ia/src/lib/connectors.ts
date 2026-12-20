/**
 * Catalogue des connecteurs. Règle d'or : on n'affiche jamais une connexion qui n'existe pas.
 * - « actif » : réellement utilisé par les agents aujourd'hui ;
 * - « clés détectées » : les variables sont présentes sur le serveur, mais l'intégration
 *   n'est pas encore programmée (les agents ne s'en servent pas encore) ;
 * - « non configuré ».
 */

export interface ConnectorInfo {
  id: string;
  /** Nom affiché, et nom utilisé dans la liste d'outils d'un salarié */
  name: string;
  category: "IA & recherche" | "Google" | "Productivité" | "Réseaux sociaux" | "Web & code" | "E-commerce & paiement";
  /** clé renvoyée par /api/status (connectors) */
  statusKey?: string;
  env: string[];
  /** Ce que l'intégration permettra */
  uses: string;
  /** Ce qu'il faut faire pour l'activer */
  needs: string;
  /** Déjà programmé et utilisé par les agents */
  implemented: boolean;
}

export const CONNECTORS: ConnectorInfo[] = [
  {
    id: "web",
    name: "Recherche web",
    category: "IA & recherche",
    env: [],
    uses: "Les salariés cochés « recherche web » cherchent sur internet pendant leur réponse et citent leurs sources.",
    needs: "Rien de plus : fonctionne avec Claude, ChatGPT, Grok et Gemini (outil de recherche intégré au modèle). Perplexity cherche toujours. DeepSeek et Ollama n'ont pas de recherche.",
    implemented: true,
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "Google",
    statusKey: "google",
    env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
    uses: "Lire les mails clients, préparer des brouillons de réponse et de relance (envoi seulement après ta validation).",
    needs: "Créer un projet Google Cloud, activer l'API Gmail, créer un identifiant OAuth « application Web » avec l'adresse de retour de l'appli, renseigner les 2 variables, puis programmer l'écran de connexion Google (feuille de route, étape Connecteurs).",
    implemented: false,
  },
  {
    id: "calendar",
    name: "Google Calendar",
    category: "Google",
    statusKey: "google",
    env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
    uses: "Voir l'agenda, proposer des créneaux, créer des rendez-vous (après validation).",
    needs: "Même application Google que Gmail, avec l'API Calendar activée.",
    implemented: false,
  },
  {
    id: "drive",
    name: "Google Drive",
    category: "Google",
    statusKey: "google",
    env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
    uses: "Lire les documents de l'entreprise et y enregistrer les livrables.",
    needs: "Même application Google, avec l'API Drive activée.",
    implemented: false,
  },
  {
    id: "gsc",
    name: "Google Search Console",
    category: "Google",
    statusKey: "google",
    env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
    uses: "Positions, clics et pages en baisse pour le centre SEO.",
    needs: "Même application Google, API Search Console activée, et accès propriétaire aux sites.",
    implemented: false,
  },
  {
    id: "ga",
    name: "Google Analytics",
    category: "Google",
    statusKey: "google",
    env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
    uses: "Trafic, conversions et sources pour le tableau de bord.",
    needs: "Même application Google, API Google Analytics Data activée.",
    implemented: false,
  },
  {
    id: "gbp",
    name: "Google Business Profile",
    category: "Google",
    statusKey: "google",
    env: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
    uses: "Avis, réponses aux avis, publications et statistiques des fiches Google.",
    needs: "Même application Google + demande d'accès à l'API Business Profile auprès de Google (validation manuelle de Google, plusieurs jours).",
    implemented: false,
  },
  {
    id: "notion",
    name: "Notion",
    category: "Productivité",
    statusKey: "notion",
    env: ["NOTION_TOKEN"],
    uses: "Lire et mettre à jour les pages et bases Notion (CRM, projets, procédures).",
    needs: "Créer une intégration interne sur notion.so/my-integrations, partager les pages voulues avec elle, renseigner NOTION_TOKEN, puis programmer les outils Notion.",
    implemented: false,
  },
  {
    id: "dropbox",
    name: "Dropbox",
    category: "Productivité",
    statusKey: "dropbox",
    env: ["DROPBOX_TOKEN"],
    uses: "Retrouver photos, vidéos et documents.",
    needs: "Créer une application Dropbox (accès restreint à un dossier), renseigner DROPBOX_TOKEN, puis programmer les outils.",
    implemented: false,
  },
  {
    id: "canva",
    name: "Canva",
    category: "Productivité",
    statusKey: "canva",
    env: ["CANVA_CLIENT_ID", "CANVA_CLIENT_SECRET"],
    uses: "Créer des visuels à partir des modèles de la marque.",
    needs: "Créer une intégration sur canva.dev (Connect API, OAuth), renseigner les 2 variables, puis programmer la connexion.",
    implemented: false,
  },
  {
    id: "metricool",
    name: "Metricool",
    category: "Réseaux sociaux",
    statusKey: "metricool",
    env: ["METRICOOL_TOKEN"],
    uses: "Statistiques des réseaux et programmation des publications.",
    needs: "L'API Metricool demande un abonnement Advanced ou supérieur ; récupérer le jeton dans Metricool, renseigner METRICOOL_TOKEN, puis programmer les outils.",
    implemented: false,
  },
  {
    id: "meta",
    name: "Instagram / Facebook",
    category: "Réseaux sociaux",
    statusKey: "meta",
    env: ["META_APP_ID", "META_APP_SECRET"],
    uses: "Statistiques des comptes, commentaires, publication (après validation).",
    needs: "Créer une application sur developers.facebook.com, comptes Instagram professionnels liés à une page, passer la validation de l'application par Meta, renseigner les 2 variables.",
    implemented: false,
  },
  {
    id: "tiktok",
    name: "TikTok",
    category: "Réseaux sociaux",
    statusKey: "tiktok",
    env: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
    uses: "Statistiques et publication de vidéos.",
    needs: "Créer une application sur developers.tiktok.com et obtenir l'accès aux API (validation TikTok), renseigner les 2 variables.",
    implemented: false,
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    category: "Réseaux sociaux",
    statusKey: "linkedin",
    env: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
    uses: "Publication sur la page entreprise.",
    needs: "Créer une application LinkedIn, demander le produit « Community Management API », renseigner les 2 variables.",
    implemented: false,
  },
  {
    id: "wordpress",
    name: "WordPress",
    category: "Web & code",
    statusKey: "wordpress",
    env: ["WORDPRESS_URL", "WORDPRESS_APP_PASSWORD"],
    uses: "Publier des articles et mettre à jour des pages (en brouillon d'abord).",
    needs: "Dans WordPress : Utilisateurs → Profil → Mots de passe d'application. Renseigner l'adresse du site et le mot de passe (format utilisateur:motdepasse).",
    implemented: false,
  },
  {
    id: "github",
    name: "GitHub",
    category: "Web & code",
    statusKey: "github",
    env: ["GITHUB_TOKEN"],
    uses: "Lire le code des sites, proposer des modifications.",
    needs: "Créer un jeton « fine-grained » limité aux dépôts voulus, renseigner GITHUB_TOKEN.",
    implemented: false,
  },
  {
    id: "netlify",
    name: "Netlify",
    category: "Web & code",
    statusKey: "netlify",
    env: ["NETLIFY_TOKEN"],
    uses: "État des déploiements des sites.",
    needs: "Créer un jeton personnel Netlify, renseigner NETLIFY_TOKEN.",
    implemented: false,
  },
  {
    id: "vercel",
    name: "Vercel",
    category: "Web & code",
    statusKey: "vercel",
    env: ["VERCEL_TOKEN"],
    uses: "État des déploiements des sites.",
    needs: "Créer un jeton Vercel (Account Settings → Tokens), renseigner VERCEL_TOKEN.",
    implemented: false,
  },
  {
    id: "shopify",
    name: "Shopify",
    category: "E-commerce & paiement",
    statusKey: "shopify",
    env: ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_ADMIN_TOKEN"],
    uses: "Produits, commandes, stocks, fiches produits.",
    needs: "Dans Shopify : Paramètres → Applications → Développer des applications, créer une app avec les droits voulus, renseigner le domaine et le jeton Admin API.",
    implemented: false,
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "E-commerce & paiement",
    statusKey: "stripe",
    env: ["STRIPE_SECRET_KEY"],
    uses: "Suivi des paiements et des factures (lecture seule recommandée).",
    needs: "Créer une clé restreinte en lecture seule dans Stripe (Développeurs → Clés API), renseigner STRIPE_SECRET_KEY.",
    implemented: false,
  },
];

export type ConnectorState = "active" | "keys" | "off";

export function connectorState(c: ConnectorInfo, status: Record<string, boolean> | undefined): ConnectorState {
  if (c.implemented) return "active";
  if (c.statusKey && status?.[c.statusKey]) return "keys";
  return "off";
}

export function findConnector(toolName: string): ConnectorInfo | undefined {
  const n = toolName.trim().toLowerCase();
  return CONNECTORS.find((c) => c.name.toLowerCase() === n || c.id === n);
}

export const CONNECTOR_STATE_LABEL: Record<ConnectorState, { label: string; color: string }> = {
  active: { label: "actif", color: "#16a34a" },
  keys: { label: "clés détectées — intégration à programmer", color: "#d97706" },
  off: { label: "non configuré", color: "#64748b" },
};
