# Agence IA — l'espace de travail de tes salariés IA

Un espace de travail en ligne, façon messagerie d'équipe. On y trouve 18 salariés IA mis en scène comme les vrais employés d'une agence marketing. Chacun a son métier, son caractère, ses objectifs, ses indicateurs et son « cerveau » : Claude, ChatGPT, Grok, Gemini, Perplexity, DeepSeek ou Ollama.

L'équipe travaille dans un espace commun, entreprise par entreprise, avec :

- les canaux et les messages privés ;
- des réunions et des missions ;
- un dossier partagé, une mémoire et des tâches.

## Ce que fait l'appli

| Module | Ce qui marche aujourd'hui |
|---|---|
| **Équipe** | 15 métiers (18 personnages) : direction générale, chef de projet, secrétariat, commercial, SEO, fiche Google, web, design, vidéo, réseaux, e-commerce, finance, data, automatisations, qualité. Chaque fiche est modifiable : photo, cerveau, modèle, fiche de poste, objectifs, KPI, outils, niveau d'autonomie, entreprises, plafond de dépense. |
| **Multi-entreprises** | Smoko Media, MSP 31 Multiservices, Perth Multi Services, MD Action, Tailvia et un espace **Groupe** partagé. Chaque entreprise a ses propres canaux, documents, mémoire et tâches. Rien ne passe d'une entreprise à l'autre, sauf ce que tu ranges dans « Groupe ». |
| **Canaux** | Tu écris et la bonne personne répond (aiguillage automatique). `@prénom` appelle quelqu'un, `@equipe` appelle tout le monde. Un salarié peut passer la main à un collègue. |
| **Réunions** | Un tour de table avec 1 à 3 tours de parole. La réunion se termine par un compte-rendu dont le plan d'action arrive tout seul dans **Tâches**. |
| **Missions** | Le chef de mission découpe le travail et chacun livre sa partie. Un contrôle qualité est fait par un autre cerveau si possible. Tu reçois ensuite une livraison consolidée. |
| **Contre-expertise** | Le bouton 🔍 sur un message le fait vérifier par un collègue qui utilise un autre modèle d'IA. |
| **Routeur** | Si le cerveau d'un salarié n'est pas branché, le meilleur cerveau disponible du même niveau répond à sa place. C'est indiqué sous le message. |
| **Recherche web** | Elle est disponible pour les salariés cochés (Claude, ChatGPT, Grok, Gemini ; Perplexity cherche toujours). Les sources sont citées. |
| **Mémoire extensible** | Pour chaque message, l'appli choisit les souvenirs utiles (recherche BM25). La mémoire peut donc grandir sans limite. L'équipe retient seule les décisions et les préférences, et tu peux épingler un message avec 📌. Chaque souvenir a une catégorie, une source et des dates, et on peut le corriger, le partager au groupe, l'effacer ou l'exporter. Les longs fils sont résumés automatiquement. |
| **Coûts IA** | Chaque appel est enregistré avec ses jetons réels et son coût. Des plafonds s'appliquent par jour, par mois, par entreprise, par mission et par salarié, avec une alerte et une suspension automatique. |
| **Arrêt d'urgence** | Un bouton rouge coupe immédiatement toutes les IA en cours. |
| **Tableau de bord** | Il ne montre que des données réelles : dépenses, missions, tâches, équipe, mémoire. |
| **Connecteurs** | Ils affichent leur état réel. Une connexion n'est jamais montrée comme active si elle ne l'est pas. |
| **Sécurité** | Les clés sont uniquement côté serveur et l'accès est protégé par un mot de passe (bloqué en ligne tant qu'il n'est pas défini). Les règles anti-injection sont dans chaque consigne. Les liens et images venant des IA ne sont jamais chargés automatiquement. |

Ce qui reste à construire, avec ce qu'il faut exactement pour chaque module, est décrit dans [`docs/FEUILLE-DE-ROUTE.md`](docs/FEUILLE-DE-ROUTE.md).

## Mettre en ligne sur Vercel (15 minutes)

1. **Importer le projet** : sur [vercel.com/new](https://vercel.com/new), choisis le dépôt GitHub.
2. **Dossier racine** : à l'écran de configuration, clique sur *Root Directory* → *Edit* et choisis **`agence-ia`**. C'est indispensable, car le reste du dépôt est un autre site. Le framework *Next.js* est détecté tout seul.
3. **Variables d'environnement** : déplie *Environment Variables* et ajoute au minimum :
   - `WORKSPACE_PASSWORD` : ton mot de passe d'accès ;
   - `SESSION_SECRET` : une longue phrase au hasard ;
   - au moins une clé d'IA, par exemple `ANTHROPIC_API_KEY`.

   La liste complète, commentée, est dans [`.env.example`](.env.example).
4. Clique sur **Deploy**.
5. **Synchroniser tes appareils (recommandé)** : dans le projet Vercel, ouvre *Storage* → *Create Database* → **Upstash for Redis** (offre gratuite) → *Connect*. Les variables `KV_REST_API_URL` et `KV_REST_API_TOKEN` sont ajoutées automatiquement. Ensuite, *Deployments* → *Redeploy*. Sans cette étape, l'espace est enregistré seulement dans le navigateur utilisé.

### Les crédits d'IA

- L'hébergement Vercel (offre Hobby) est gratuit.
- Ce qui coûte, ce sont les réponses des IA, payées à chaque fournisseur avec sa propre clé API : Anthropic, OpenAI, xAI, Google, Perplexity, DeepSeek.
- Un abonnement Claude.ai ou ChatGPT Plus ne donne pas de crédits API. Les crédits s'achètent sur la console de chaque fournisseur.
- Gemini a une offre gratuite limitée.
- Les budgets de l'appli (**Réglages → Budgets IA**) protègent contre les mauvaises surprises. Règle aussi un plafond chez chaque fournisseur : c'est la protection la plus sûre.

## Essayer sur ton ordinateur

```bash
cd agence-ia
npm install
cp .env.example .env.local   # puis remplis au moins une clé, ou mets DEMO_MODE=1
npm run dev                  # http://localhost:3000
```

Avec `DEMO_MODE=1`, tout fonctionne avec des réponses simulées et gratuites. C'est pratique pour découvrir l'appli.

## Premiers pas

1. **Dossier commun** : remplis la *fiche entreprise* de chaque société (activité, offre, prix, clients, priorités). C'est ce que l'équipe lit avant de répondre.
2. Remplis aussi le document **Règles de chiffrage (devis)** dans *Groupe* : marge de sécurité sur les temps, objectif de main-d'œuvre par jour, taxes, présentation type Xero.
3. Écris dans **#général** de l'entreprise concernée.
4. Pour un gros travail, utilise **+ Mission** dans le menu de gauche.

## Technique

- **Framework** : Next.js 16 (App Router), React 19, Tailwind CSS 4, TypeScript 6.
- **IA** : Vercel AI SDK 7, avec les fournisseurs `@ai-sdk/anthropic`, `openai`, `xai`, `google`, `perplexity`, `deepseek` et `openai-compatible` (pour Ollama).
- **État** : Zustand, avec une sauvegarde locale différée et une synchronisation facultative avec Upstash Redis.
- **Avatars** : DiceBear « Notionists » (licence CC0).
- **Vérifier le code** : `npm run lint` (contrôle TypeScript). `npm run build` lance la compilation de production.

La documentation technique détaillée (architecture, sécurité, données, migrations) se trouve dans [`docs/FEUILLE-DE-ROUTE.md`](docs/FEUILLE-DE-ROUTE.md).

> ⚠️ **Dépôt public** : ce code ne contient aucune donnée privée. Ne mets jamais de clé, de mot de passe ni d'information client dans les fichiers du dépôt : elles vont dans Vercel (variables) ou dans l'appli (Dossier commun, Mémoire). Si tu préfères, l'appli peut aussi vivre dans un dépôt privé.
