import "server-only";
import type { ChatRequest } from "@/lib/types";

/**
 * Réponses simulées du mode démo (DEMO_MODE=1).
 * Chaque salarié répond selon son métier, pour juger l'organisation de l'équipe
 * sans dépenser de crédits. Rien ici n'est présenté comme un vrai résultat :
 * chaque réponse porte la mention « réponse simulée » et ne contient aucun chiffre inventé.
 */

interface Skill {
  /** Avis en 3 points sur un sujet (salon, message privé, tour de table) */
  advice: (t: string) => string[];
  /** Sous-tâche que le chef de mission lui confie */
  task: string;
  /** Action de suivi après livraison */
  follow: string;
  /** Livrable de mission */
  deliver: (t: string, task: string) => string;
}

const SKILLS: Record<string, Skill> = {
  leo: {
    advice: (t) => [
      `On découpe « ${t} » en 3 livrables avec un responsable chacun.`,
      "Je fixe une échéance courte : première version en 48 h, puis on ajuste.",
      "Point d'étape à mi-parcours, et je te remonte seulement ce qui demande ta décision.",
    ],
    task: "piloter le planning et les échéances",
    follow: "faire le point d'étape avec toute l'équipe",
    deliver: (t) =>
      `**Planning — ${t}**\n\n| Étape | Qui | Échéance |\n|---|---|---|\n| Brief validé | Patron | J+0 |\n| Premières versions | Équipe | J+2 |\n| Contrôle qualité | Élise | J+3 |\n| Mise en ligne | Équipe | J+4 |`,
  },
  clara: {
    advice: () => [
      "J'en fais une offre claire : 3 formules (essentiel, confort, premium) avec un prix d'appel.",
      "Je prépare le devis type selon tes règles de chiffrage, prêt à envoyer.",
      "Relance J+2 puis J+7 pour chaque demande : pas de relance, pas de vente.",
    ],
    task: "préparer l'offre commerciale et le devis type",
    follow: "envoyer l'offre aux 10 premiers contacts",
    deliver: (t) =>
      `**Offre commerciale — ${t}**\n\n| Formule | Contenu | Prix |\n|---|---|---|\n| Essentiel | Intervention de base + compte-rendu | à chiffrer |\n| Confort | Essentiel + photos avant/après | à chiffrer |\n| Premium | Confort + suivi à 6 mois | à chiffrer |\n\nLes prix seront calculés avec le document « Règles de chiffrage » (marge et taux journalier). **Hypothèse** : tarifs à valider par le patron avant tout envoi.`,
  },
  max: {
    advice: () => [
      "Un Reel de 20 s : accroche dans la première seconde, 3 plans, sous-titres incrustés.",
      "Je tourne en 4K 60 i/s et je livre 3 formats : 9:16, 1:1 et 16:9.",
      "On publie en fin de journée et on regarde la rétention à 3 s avant de décliner.",
    ],
    task: "écrire et storyboarder le Reel de lancement",
    follow: "tourner et monter le Reel",
    deliver: (t) =>
      `**Storyboard Reel 20 s — ${t}**\n\n1. **0-1 s** : plan d'ouverture spectaculaire (drone ou gros plan). Texte : « Vous n'avez jamais vu ça d'aussi près. »\n2. **1-8 s** : 3 plans serrés, rythme rapide, son naturel.\n3. **8-16 s** : le résultat avant/après en écran partagé.\n4. **16-20 s** : appel à l'action : « Devis gratuit en message privé ».\n\nMusique libre de droits, sous-titres en blanc gras.`,
  },
  nina: {
    advice: () => [
      "Le hook doit tenir sans le son : 70 % des vues se font en muet.",
      "Je vise la rétention complète plutôt que les likes : c'est ce que l'algorithme récompense.",
      "On teste 2 accroches différentes sur le même montage et on garde la gagnante.",
    ],
    task: "optimiser accroche, légende et heure de publication",
    follow: "publier le Reel et suivre la rétention à 3 s",
    deliver: (t) =>
      `**Plan de diffusion — ${t}**\n\n- **Accroche A** : « Ce que personne ne vous montre (et qui coûte cher) »\n- **Accroche B** : « 30 secondes pour tout comprendre »\n- **Légende** : question en première ligne pour lancer les commentaires.\n- **Publication** : test sur 2 créneaux, on compare la rétention à 3 s.\n\n**Hypothèse** : créneaux à confirmer avec les statistiques réelles du compte.`,
  },
  hugo: {
    advice: (t) => [
      `Je crée une page dédiée à « ${t} » avec une requête principale par page.`,
      "Titre, méta-description et balises Hn optimisés, plus une FAQ pour les IA de recherche.",
      "Je relie la page au profil Google Business et je suis le positionnement chaque semaine.",
    ],
    task: "préparer la structure SEO de la page",
    follow: "suivre l'indexation de la page dans Search Console",
    deliver: (t) =>
      `**Fiche SEO — ${t}**\n\n- **Title** : [Service] à [Ville] | Devis gratuit\n- **Méta-description** : Intervention rapide, photos avant/après, devis en 24 h.\n- **H1** : [Service] à [Ville]\n- **H2** : Pourquoi c'est important · Notre méthode · Tarifs · FAQ\n- **FAQ** : 4 questions réelles de clients à récupérer auprès de Clara.\n\n**À vérifier** : volumes de recherche à mesurer avec Search Console, je n'invente aucun chiffre.`,
  },
  jade: {
    advice: () => [
      "Avant tout, je calcule la marge réelle : coût d'achat, livraison, frais de paiement.",
      "Je compare 3 fournisseurs et je demande des échantillons.",
      "Petit stock de test, puis on réassort seulement ce qui se vend.",
    ],
    task: "calculer les coûts et la marge",
    follow: "comparer 3 fournisseurs",
    deliver: () =>
      `**Calcul de marge (modèle)**\n\n| Poste | Montant |\n|---|---|\n| Coût matériel | à saisir |\n| Déplacement | à saisir |\n| Main-d'œuvre | selon règles de chiffrage |\n| **Marge** | calculée automatiquement |\n\nModèle prêt : il suffit de remplir les coûts réels.`,
  },
  zoe: {
    advice: () => [
      "Une charte simple : 2 couleurs, 1 police, des photos réelles plutôt que des images génériques.",
      "Je prépare les visuels pour chaque format (post, story, bannière).",
      "Miniatures lisibles en petit : un visage ou un objet, 3 mots maximum.",
    ],
    task: "créer les visuels et la miniature",
    follow: "décliner les visuels en story et bannière",
    deliver: (t) =>
      `**Pack visuels — ${t}**\n\n- Miniature : photo avant/après, texte « AVANT / APRÈS » en jaune.\n- Post carré : photo du chantier + logo en bas à droite.\n- Story : fond sombre, bouton « Devis gratuit ».\n\nFichiers à exporter depuis Canva une fois le connecteur branché.`,
  },
  lucas: {
    advice: () => [
      "Je liste 30 prospects ciblés dans notre zone, ceux qui ont vraiment ce besoin.",
      "Message court et personnalisé, avec une offre d'essai.",
      "On mesure le taux de réponse et on double ce qui marche.",
    ],
    task: "préparer la prospection B2B",
    follow: "lancer la séquence de prospection",
    deliver: (t) =>
      `**Séquence de prospection — ${t}**\n\n1. **J0** : message personnalisé + photo d'un chantier réel.\n2. **J+3** : relance courte avec un avant/après.\n3. **J+7** : dernière relance, proposition d'un appel de 10 min.\n\nListe de prospects à construire : aucun contact n'est inventé.`,
  },
  sam: {
    advice: () => [
      "Une promesse claire en une phrase, compréhensible en 3 secondes.",
      "On parle du problème du client avant de parler de nous.",
      "Un seul appel à l'action par support.",
    ],
    task: "rédiger la page de vente",
    follow: "rédiger 2 variantes du titre pour un test A/B",
    deliver: (t) =>
      `**Page de vente — ${t}**\n\n# Enfin un pro qui vous montre tout\n**Photos et vidéo à l'appui, réponse rapide, devis gratuit.**\n\n- ✔ Intervention rapide\n- ✔ Rapport photo clair\n- ✔ Devis gratuit sous 24 h\n\n**[Demander mon devis gratuit]**`,
  },
  rico: {
    advice: () => [
      "Je repère les formats qui tournent cette semaine et je les adapte à notre ton.",
      "Je réponds à chaque commentaire dans l'heure : ça relance la portée.",
      "Une touche d'humour local, sans jamais se moquer du client.",
    ],
    task: "préparer les publications et l'animation de la communauté",
    follow: "répondre aux commentaires dans l'heure",
    deliver: (t) =>
      `**Calendrier de publication — ${t}**\n\n| Jour | Format | Sujet |\n|---|---|---|\n| Lundi | Reel | Lancement |\n| Mercredi | Carrousel | Avant / après |\n| Vendredi | Story | Questions-réponses |\n\nRéponses types aux commentaires prêtes.`,
  },
  ines: {
    advice: () => [
      "Je définis 3 indicateurs avant de lancer : vues, demandes de devis, taux de signature.",
      "Tableau de suivi hebdomadaire, alimenté automatiquement dès que les connecteurs seront branchés.",
      "Sans chiffre, c'est une opinion : on décide sur les données.",
    ],
    task: "définir les indicateurs de réussite",
    follow: "envoyer le premier bilan chiffré",
    deliver: () =>
      `**Indicateurs de suivi**\n\n| Indicateur | Source | Objectif |\n|---|---|---|\n| Vues des Reels | Instagram / TikTok | à fixer |\n| Demandes de devis | Formulaire + messages | à fixer |\n| Taux de signature | Devis | à fixer |\n\nObjectifs à fixer avec le patron : je n'invente pas de valeurs.`,
  },
  alexandre: {
    advice: (t) => [
      `« ${t} » est cohérent avec nos priorités si la marge suit.`,
      "On lance petit, sur une seule entreprise, avant de généraliser.",
      "Décision dans 2 semaines, sur les chiffres réels.",
    ],
    task: "valider la stratégie et les priorités",
    follow: "arbitrer la suite au bilan",
    deliver: (t) =>
      `**Arbitrage — ${t}**\n\n- ✅ Lancement validé en test.\n- 🎯 Priorité : demandes de devis, pas la visibilité.\n- ⏱ Bilan dans 2 semaines.`,
  },
  sophie: {
    advice: () => [
      "Je crée le dossier et je classe tous les documents au même endroit.",
      "Je prépare les modèles d'e-mail et de relance.",
      "Je tiens l'agenda des interventions.",
    ],
    task: "préparer les documents administratifs",
    follow: "classer les devis signés",
    deliver: (t) =>
      `**Dossier administratif — ${t}**\n\n- Modèle de devis\n- Modèle de facture\n- E-mail de confirmation de rendez-vous\n- Checklist assurance et conformité\n\nTout est rangé dans le dossier commun.`,
  },
  camille: {
    advice: () => [
      "J'ajoute le service sur la fiche Google Business avec photos réelles.",
      "Je publie un post Google chaque semaine.",
      "Je demande un avis à chaque client satisfait, avec un lien direct.",
    ],
    task: "mettre à jour la fiche Google Business",
    follow: "publier le post Google de lancement",
    deliver: (t) =>
      `**Fiche Google Business — ${t}**\n\n- Nouveau service ajouté avec description.\n- 5 photos réelles à téléverser.\n- Post de lancement rédigé.\n- Message type de demande d'avis prêt.`,
  },
  theo: {
    advice: () => [
      "Page rapide : images compressées, chargement en moins de 2 s visé.",
      "Formulaire de devis court : 4 champs maximum.",
      "Suivi des conversions en place avant la mise en ligne.",
    ],
    task: "intégrer la page sur le site",
    follow: "mettre la page en ligne après validation",
    deliver: (t) =>
      `**Intégration — ${t}**\n\n- Page créée et reliée au menu.\n- Formulaire de devis : nom, téléphone, adresse, photo.\n- Balises SEO de Hugo intégrées.\n\nMise en ligne en attente de ta validation.`,
  },
  marc: {
    advice: () => [
      "Je calcule le seuil de rentabilité avant de fixer les prix.",
      "Je suis la marge par intervention, pas seulement le chiffre d'affaires.",
      "Le chiffre d'affaires flatte, la marge nourrit.",
    ],
    task: "vérifier la rentabilité",
    follow: "contrôler la marge des 5 premières interventions",
    deliver: () =>
      `**Contrôle de rentabilité**\n\n- Coûts fixes à amortir : à saisir.\n- Marge cible : selon tes règles de chiffrage.\n- Seuil de rentabilité : calculé dès que les coûts réels sont saisis.`,
  },
  yanis: {
    advice: () => [
      "Chaque demande de devis arrive automatiquement dans le tableau des tâches.",
      "Relances automatiques à J+2 et J+7.",
      "Ce qu'on fait trois fois, on l'automatise.",
    ],
    task: "automatiser le suivi des demandes",
    follow: "activer les relances automatiques",
    deliver: (t) =>
      `**Automatisation — ${t}**\n\n1. Formulaire du site → nouvelle tâche pour Clara.\n2. Pas de réponse à J+2 → relance automatique.\n3. Devis signé → facture préparée par Sophie.\n\nÀ activer quand les connecteurs seront branchés.`,
  },
  elise: {
    advice: () => [
      "Je relis chaque livrable avant envoi : chiffres, promesses, mentions légales.",
      "Aucun chiffre sans source.",
      "Je signale les risques avant qu'ils deviennent des problèmes.",
    ],
    task: "contrôler la qualité de l'ensemble",
    follow: "relire les messages avant envoi",
    deliver: () => "**Contrôle qualité** : voir mon rapport ci-dessous.",
  },
};

const FALLBACK: Skill = {
  advice: () => [
    "Je clarifie l'objectif et le résultat attendu.",
    "Je prépare une première version rapide dans mon domaine.",
    "On mesure et on ajuste.",
  ],
  task: "contribuer à la mission",
  follow: "finaliser sa partie",
  deliver: (t, task) => `**Ma contribution — ${t}**\n\n${task}\n\nPremière version prête, à relire.`,
};

const skill = (id: string) => SKILLS[id] ?? FALLBACK;
const TAG = "\n\n*Mode démo : réponse simulée.*";

function shortTopic(s: string): string {
  const clean = s.replace(/\s+/g, " ").replace(/^@\S+\s*/, "").split(/\s:\s|[.?!]\s/)[0].trim().replace(/[.!?:]+$/, "");
  if (clean.length <= 55) return clean || "le sujet du jour";
  return `${clean.slice(0, 55).replace(/\s+\S*$/, "")}…`;
}

export function demoReply(req: ChatRequest): string {
  const e = req.employee;
  const sk = skill(e.id);
  const boss = req.settings.bossName || "Patron";
  const lastBoss = [...req.history].reverse().find((h) => h.author === "boss")?.content ?? "";
  const meeting = req.channel.meeting;
  const topic = shortTopic(meeting?.agenda || lastBoss);
  const instruction = req.instruction ?? "";
  const nameOf = (id: string) => req.roster.find((r) => r.id === id)?.name.split(" ")[0] ?? id;
  const team = (meeting?.participants ?? req.roster.map((r) => r.id)).filter((id) => id !== e.id && id !== "elise");

  // Chef de mission : découpage
  if (/SOUS-TÂCHES/.test(instruction)) {
    const lines = team.slice(0, 6).map((id) => `- [ ] @${id} : ${skill(id).task}`);
    return `Mission reçue : « ${topic} ». Je confie chaque partie au meilleur spécialiste, puis Élise contrôle l'ensemble avant livraison.\n\n**SOUS-TÂCHES**\n${lines.join("\n")}${TAG}`;
  }

  // Livrable d'une sous-tâche
  const sub = instruction.match(/Ta sous-tâche dans cette mission : « ([^»]+) »/);
  if (sub) return `${sk.deliver(topic, sub[1])}${TAG}`;

  // Contrôle qualité ou contre-expertise
  if (/Contrôle qualité|Contre-expertise/.test(instruction)) {
    const authors = [...new Set(req.history.filter((h) => h.author !== "boss" && h.author !== e.id).map((h) => h.author))].slice(-6);
    const checks = authors.map((id, i) =>
      i % 3 === 2
        ? `- ⚠️ **${nameOf(id)}** : un point dépend d'une donnée non vérifiée. À marquer « à valider » avant envoi.`
        : `- ✅ **${nameOf(id)}** : cohérent, aucune promesse impossible.`,
    );
    return `**Contrôle qualité**\n\n${checks.join("\n") || "- ✅ Rien à signaler."}\n\n**Verdict** : livrable validé sous réserve des corrections ⚠️.${TAG}`;
  }

  // Clôture de réunion ou livraison de mission
  if (/PLAN D'ACTION/.test(instruction)) {
    const lines = team.slice(0, 4).map((id, i) => `- [ ] @${id} : ${skill(id).follow} (${["demain", "cette semaine", "sous 48 h", "vendredi"][i]})`);
    const title = meeting?.mode === "mission" ? "Livraison de la mission" : "Compte-rendu";
    return `**${title} — ${topic}**\n\nLes livrables sont prêts et relus par Élise. Les corrections ⚠️ sont intégrées.\n\n**À valider par toi, ${boss}** : les prix de l'offre et la date de mise en ligne.\n\n**PLAN D'ACTION**\n${lines.join("\n")}${TAG}`;
  }

  // Ouverture de réunion
  if (/Ouvre la réunion/.test(instruction)) {
    return `Bonjour à tous. Sujet : « ${topic} ». Objectif : repartir avec un plan concret. Chacun donne son avis d'expert en une minute.${TAG}`;
  }

  // Réponse classique : avis du métier
  const pts = sk.advice(topic).map((p, i) => `${i + 1}. ${p}`).join("\n");
  const intro = instruction.includes("vient de te passer la main") ? "Je prends le relais." : `Ok ${boss}, ici ${e.firstName}.`;
  return `${intro} Voilà ce que je propose de mon côté :\n\n${pts}\n\n_« ${e.quote} »_${TAG}`;
}
