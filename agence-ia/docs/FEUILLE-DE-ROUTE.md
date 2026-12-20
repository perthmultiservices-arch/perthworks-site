# Agence IA — documentation technique et feuille de route

Ce document répond au cahier des charges « Système de travail autonome multi-agents ». Il décrit :

- ce qui est **livré et testé** ;
- comment c'est construit ;
- ce qui **reste à faire**, avec pour chaque module ce qu'il faut exactement (clés, paiements, autorisations externes).

Règle suivie partout : rien n'est simulé. Une fonction qui n'existe pas encore est annoncée comme telle dans l'appli (page *Connecteurs*) et ici.

---

## 1. Point de départ (audit)

- Le dépôt contenait le site statique de Perth Multi Services (`index.html` à la racine). **Il n'a pas été modifié.** L'appli vit dans le dossier séparé `agence-ia/`.
- Les agents existants étaient des compétences Claude (skills) : Léo, Clara, Max, agent web & SEO, créateur de boutiques, algorithmes, sourcing, devis, vidéo, etc. Leurs personnalités et méthodes ont été reprises dans les fiches de poste des salariés.
  - Les données privées de ces compétences (téléphones, mails, identifiants Notion, prix) **n'ont pas été copiées** dans le code, car le dépôt est public. Elles se saisissent dans l'appli (Dossier commun).
  - Les compétences personnelles (paris sportifs, musculation) ont été laissées de côté.
- Il n'y avait aucune appli ni base de données existante : aucune donnée à migrer ou à supprimer.

## 2. Architecture

```
Navigateur (Next.js / React)                     Serveur (fonctions Vercel)
┌──────────────────────────────┐                ┌──────────────────────────────────┐
│ Store Zustand                │  /api/chat ──▶ │ Routeur de cerveaux + consigne   │──▶ Anthropic, OpenAI, xAI,
│  - entreprises, salariés     │  (flux texte)  │ système + recherche web          │    Google, Perplexity,
│  - canaux, messages          │                │                                  │    DeepSeek, Ollama
│  - dossier, mémoire, tâches  │  /api/dispatch │ Aiguillage (modèle rapide)       │
│  - consommation (coûts)      │  /api/memory   │ Extraction de souvenirs          │
│ Orchestrateur                │  /api/summarize│ Résumé glissant des longs fils   │
│  - qui répond, relais        │  /api/status   │ État réel des clés/connecteurs   │
│  - réunions, missions        │  /api/workspace│ Synchronisation ─────────────────│──▶ Upstash Redis (facultatif)
│  - budgets, arrêt d'urgence  │  /api/login    │ Session par mot de passe         │
│ Sauvegarde locale (différée) │                │ proxy.ts : tout est protégé      │
└──────────────────────────────┘                └──────────────────────────────────┘
```

### Fichiers principaux

| Fichier | Rôle |
|---|---|
| `src/lib/types.ts` | Modèle de données complet |
| `src/lib/employees.ts` | Les 18 salariés de départ (fiches de poste, objectifs, KPI, outils, autonomie) |
| `src/lib/defaults.ts` | Entreprises, canaux et documents de départ, version des données |
| `src/lib/models.ts` | Les 7 cerveaux, leurs modèles et leurs prix indicatifs |
| `src/lib/server/providers.ts` | Clés, modèles, remplaçants, recherche web, état des connecteurs |
| `src/lib/server/prompts.ts` | Consigne système : personnage, autonomie, entreprise, mémoire, règles d'honnêteté et anti-injection |
| `src/lib/orchestrator.ts` | Réponses en flux, aiguillage, relais, réunions, missions, contre-expertise, mémoire auto, résumés, budgets, arrêt d'urgence |
| `src/lib/memory.ts` | Rappel des souvenirs utiles (BM25), anti-doublons |
| `src/lib/budget.ts` | Calcul des dépenses et contrôle des plafonds |
| `src/lib/sync.ts` | Synchronisation avec le serveur |
| `src/lib/connectors.ts` | Catalogue honnête des connecteurs |
| `src/store/workspace.ts` | État de l'espace et mise à niveau des sauvegardes (`migrate`) |
| `src/components/*` | Interface |

### Choix du cerveau (routeur)

1. Chaque salarié a un fournisseur et, s'il le faut, un modèle précis (fiche → Cerveau).
2. Si la clé de ce fournisseur manque, `pickSubstitute` prend le premier fournisseur disponible dans l'ordre Claude → ChatGPT → Gemini → Grok → DeepSeek → Perplexity → Ollama, **au même niveau** :
   - éco → modèle rapide ;
   - premium → modèle le plus puissant ;
   - sinon → modèle par défaut.

   Le message indique « (remplaçant) ».
3. Les petites tâches internes passent par le modèle rapide le moins cher disponible : aiguillage, extraction de mémoire, résumés.
4. La **vérification croisée** est faite par un salarié d'un autre cerveau que l'auteur : contrôle qualité des missions, bouton 🔍.

### Mémoire (3 niveaux)

1. **Dossier commun** : documents lus avant chaque réponse, jusqu'à 16 000 caractères. Les documents de l'entreprise passent en premier, puis ceux du groupe.
2. **Mémoire longue** : souvenirs illimités, chacun avec catégorie, portée (équipe ou note personnelle d'un salarié), entreprise, source, auteur et dates.
   - À chaque message, seuls les 10 plus pertinents (BM25, bonus de fraîcheur) et les souvenirs épinglés sont envoyés.
   - L'extraction est automatique après chaque échange, avec rejet des doublons (Jaccard ≥ 0,75).
3. **Résumé de fil** : au-delà de 60 messages non résumés, les plus anciens sont fusionnés dans un résumé et les 25 derniers restent intacts.

### Séparation des entreprises

- Chaque canal, document, souvenir, tâche et consommation porte un `companyId`.
- Un salarié qui répond pour l'entreprise X ne reçoit que les éléments de X et ceux du **Groupe** (`visibleTo`). Sa consigne lui interdit de mélanger les entreprises.
- Le partage est contrôlé : un souvenir passe au groupe seulement si tu cliques sur « Partager au groupe ».

### Données et migrations

- Les données sont stockées sous forme de documents JSON :
  - dans le navigateur (`localStorage`, clé `agence-ia-workspace`) ;
  - et, si Upstash est branché, dans Redis : `agence:meta`, `agence:memories`, `agence:usage`, et `agence:msgs:<canal>` (500 derniers messages par fil).
- **Migrations** : `WORKSPACE_VERSION` (actuellement 2) et la fonction `migrate()` mettent à niveau toute sauvegarde ancienne, **sans perte** :
  - tout élément sans entreprise est rangé dans « Groupe » ;
  - les champs manquants sont complétés ;
  - les nouveaux salariés sont ajoutés ;
  - les canaux et fiches manquants sont recréés.

  Chaque évolution future du modèle de données doit augmenter la version et ajouter son étape dans `migrate()`.
- Sauvegarde manuelle : *Réglages → Exporter tout l'espace* (JSON) et *Importer*.

### Sécurité en place

- Les clés API sont **uniquement côté serveur**, dans les variables Vercel, chiffrées au repos par Vercel. Le navigateur ne les reçoit jamais.
- Tout l'espace est protégé par `proxy.ts` (détails dans `SECURITY.md`) :
  - mot de passe obligatoire en production (accès bloqué tant qu'il n'est pas défini) ;
  - **session signée** (HMAC-SHA256 avec `SESSION_SECRET` d'au moins 32 caractères), expiration vérifiée par le serveur (30 jours), révoquée si le mot de passe ou le secret change ;
  - **blocage** après 5 essais ratés en 15 minutes par adresse ;
  - **anti-CSRF** : toute requête qui modifie quelque chose doit venir de l'appli elle-même ;
  - en-têtes de sécurité (CSP, interdiction d'encadrer la page, HSTS…).
- **Serveur maître des garde-fous** : arrêt d'urgence et plafonds de dépense (jour / mois) appliqués par le serveur à chaque appel d'IA, même si l'appli est contournée.
- **Données protégées** : contrôle de forme avant toute écriture, sauvegarde automatique (toutes les 6 h et avant chaque grosse baisse), restauration protégée contre les appareils en retard, sauvegardes chiffrées si `ENCRYPTION_KEY` est défini.
- **Journal d'audit** des actions sensibles, visible dans Réglages → Sécurité.
- **Anti-injection** :
  - chaque consigne précise que tout contenu venant d'internet, d'un document ou d'un message transféré est une **donnée**, jamais une instruction ;
  - les salariés n'ont **aucun outil qui agit** (seulement la recherche web en lecture), donc un contenu piégé ne peut ni envoyer, ni payer, ni supprimer quoi que ce soit ;
  - les autorisations (autonomie, outils) sont fixées par toi dans l'appli et ne sont jamais modifiables par un message.
- **Honnêteté** : la consigne interdit d'inventer une action, une recherche ou un document. Les connecteurs non programmés sont affichés comme tels.
- **Validation humaine** : paiements, suppressions importantes, engagements commerciaux et envois en masse sont toujours soumis à ta validation (rappel dans chaque consigne). Aujourd'hui, aucun agent ne peut de toute façon exécuter ces actions.
- **Budgets** :
  - contrôle avant chaque appel : jour, mois, entreprise, mission/réunion, salarié ;
  - alerte au seuil choisi ;
  - suspension automatique ;
  - arrêt d'urgence global et arrêt par fil.
- Les images envoyées par les IA ne sont pas chargées automatiquement (pas de pistage) et les liens s'ouvrent dans un nouvel onglet avec `noopener`.

### Limites connues (à lire)

- **Les missions et réunions tournent dans l'onglet du navigateur.** Si tu fermes la page, la séance est marquée « arrêtée » et un bouton *Recommencer* apparaît. Les missions en arrière-plan sont le module B ci-dessous.
- **Un seul mot de passe**, pas de comptes séparés ni de rôles : voir le module G.
- **Synchronisation** : si deux appareils modifient le même élément au même moment, le dernier enregistré l'emporte (sauf après une restauration : les appareils en retard sont alors obligés de recharger).
- **Sans Redis**, le journal d'audit, les compteurs de dépense, l'arrêt d'urgence et le blocage des connexions vivent dans la mémoire d'un seul serveur.
- **Coûts** : ils sont calculés avec les jetons réels et des prix indicatifs (llm-stats.com, déc. 2026). Les modèles sans prix public (`grok-latest`, `gemini-pro-latest`, Perplexity Sonar…) ne sont pas comptés ; le tableau de bord le signale. Le montant facturé par chaque fournisseur fait foi.
- **Ollama** doit être joignable depuis Internet (`OLLAMA_BASE_URL`), car Vercel ne voit pas ton ordinateur.
- **Recherche web** : elle n'existe pas pour DeepSeek et Ollama. Perplexity cherche toujours.

---

## 3. Ce qui est livré

| Exigence du cahier des charges | État |
|---|---|
| 1. Audit, architecture, rien supprimé, tests | ✅ Livré, testé dans un vrai navigateur (Playwright, mode démo + clé refusée + sans clé) |
| 2. Plusieurs modèles + routeur + vérification croisée | ✅ 7 fournisseurs, remplaçant automatique, modèle rapide pour les tâches simples, contre-expertise par un autre cerveau |
| 3. 15 rôles + orchestrateur | ✅ 18 salariés couvrant les 15 rôles, avec instructions, compétences, outils, objectifs, KPI et mémoire ; missions découpées, déléguées, vérifiées, livrées |
| 4. Multi-entreprises, séparation stricte | ✅ 5 entreprises + Groupe, ajout et modification possibles |
| 5. Mémoire persistante consultable | ✅ Catégories, sources, dates, correction, suppression, export |
| 11. Niveaux d'autonomie, validation, arrêt d'urgence | ✅ 4 niveaux, règles de validation, arrêt global et par fil (les actions externes viendront avec les connecteurs) |
| 12. Tableau de bord | ✅ Données réelles uniquement |
| 13. Contrôle des coûts | ✅ Plafonds à 5 niveaux, alertes, suspension, modèles économiques |
| 14. Sécurité | ✅ En place pour le périmètre actuel (voir plus haut) ; comptes multiples et journal d'audit détaillé = modules G et J |
| 9. Connecteurs | 🟡 Page d'état réel livrée ; seule la recherche web est active, le reste est à programmer (module A) |
| 6, 7, 8, 10 | ⏳ Modules C, D, E, B ci-dessous |

---

## 4. Feuille de route — modules restants

Les durées sont des estimations de développement, **marge de sécurité de 30 % incluse**.

### A. Connecteurs Google (Gmail, Agenda, Drive, Search Console, Analytics, Fiche Google) — ~5 j

- **Travail** :
  - écran « Se connecter avec Google » (OAuth) ;
  - jetons chiffrés côté serveur (voir module I) ;
  - outils en lecture pour les agents ;
  - actions d'écriture (brouillon de mail, rendez-vous, réponse à un avis) placées dans une **boîte de validation** : rien ne part sans ton clic.
- **Il te faut** :
  1. un projet sur console.cloud.google.com, avec les API Gmail, Calendar, Drive, Search Console, Analytics Data et Business Profile activées ;
  2. un écran de consentement OAuth « Externe » en mode *Test*, ton adresse Google ajoutée comme testeur (pas de validation Google nécessaire pour ton usage perso, jusqu'à 100 testeurs) ;
  3. un identifiant OAuth « Application Web » avec l'adresse de retour `https://<ton-domaine>/api/oauth/google/callback`, puis `GOOGLE_OAUTH_CLIENT_ID` et `GOOGLE_OAUTH_CLIENT_SECRET` dans Vercel ;
  4. pour la Fiche Google : une **demande d'accès à l'API Business Profile** (formulaire Google, validation manuelle de plusieurs jours).

### B. Moteur de missions en arrière-plan (planifiées, sur événement) — ~6 j

- **Travail** :
  - déplacer l'orchestrateur côté serveur ;
  - file d'attente avec reprises automatiques, journal de chaque étape, annulation depuis l'appli ;
  - missions planifiées (ex. « chaque lundi, point commercial ») et déclenchées par un événement (nouveau mail, nouvel avis).
- **Il te faut** :
  - Upstash Redis (déjà prévu) ;
  - **Upstash QStash** (file d'attente, offre gratuite limitée en nombre de messages par jour) ;
  - **Vercel Pro (20 $/mois)** si tu veux des tâches planifiées plus d'une fois par jour : l'offre Hobby limite les tâches planifiées (cron) à une exécution quotidienne.

### C. CRM et prospection — ~6 j

- **Travail** :
  - contacts, sociétés et opportunités par entreprise ;
  - pipeline en colonnes ;
  - relances datées ;
  - import CSV ;
  - fiche client lue par les agents ;
  - séquences de prospection rédigées par Lucas et Clara, envoyées seulement après validation et via Gmail (module A).
- **Il te faut** : rien pour la base. L'envoi passe par le module A. L'enrichissement automatique des prospects nécessite un fournisseur de données payant (au choix). Il faut aussi respecter le RGPD : base légale, désinscription.

### D. Studio créatif (images, vidéos) — ~5 j

- **Travail** :
  - génération d'images (OpenAI Images, Gemini Image, Grok Imagine) et de vidéos (Google Veo ou autre) depuis la fiche de Zoé, Max ou Sam ;
  - galerie par entreprise ;
  - coût suivi comme le reste.
- **Il te faut** :
  - les clés déjà prévues : OpenAI, Google, xAI ;
  - **Vercel Blob** pour stocker les fichiers (*Storage → Blob*, variable `BLOB_READ_WRITE_TOKEN` ajoutée automatiquement ; offre gratuite limitée) ;
  - savoir que la vidéo IA coûte nettement plus cher que le texte : un plafond dédié sera ajouté.

### E. Centre SEO et marketing — ~5 j

- **Travail** : audit technique d'une page (lecture de la page, balises, vitesse), suivi Search Console et Analytics, suivi des avis et des publications de la fiche Google, plan de contenu, rapports mensuels par entreprise.
- **Il te faut** : le module A (Google). Pour le suivi de positions sur des mots-clés, un fournisseur payant de données SERP, au choix.

### F. Finances et investissements par entreprise — ~5 j

- **Travail** : recettes, dépenses, investissements et trésorerie par entreprise ; import CSV des relevés ; tableaux de marge ; Marc (analyste financier) lit ces chiffres.
- **Il te faut** :
  - rien pour la saisie et l'import CSV ;
  - pour Stripe, une clé **restreinte en lecture seule** (`STRIPE_SECRET_KEY`) ;
  - pour Xero, une application sur developer.xero.com (OAuth).

### G. Comptes utilisateurs et permissions — ~4 j

- **Travail** : plusieurs comptes (toi, un associé, un assistant), rôles par entreprise (lecture, écriture, validation), double authentification.
- **Il te faut** : un service d'authentification, par exemple Clerk (offre gratuite) ou Auth.js avec connexion Google (module A).

### H. Mémoire sémantique (plongements vectoriels) — ~3 j

- **Travail** : en plus de la recherche par mots, recherche par le sens (« notre client du chantier de toiture » retrouve « M. Dupont, réfection toit »).
- **Il te faut** :
  - **Upstash Vector** (offre gratuite) ;
  - une clé pour un modèle de plongement (OpenAI ou Google, déjà prévues).

### I. Chiffrement des secrets saisis dans l'appli et sauvegardes automatiques — ~2 j (en partie fait)

- **Fait (phase 1)** : chiffrement AES-256-GCM (`src/lib/server/crypto.ts`), sauvegardes automatiques compressées/chiffrées dans Redis avec restauration (Réglages → Sauvegarde).
- **Reste** : chiffrer les jetons OAuth quand les connecteurs existeront ; copie des sauvegardes hors de Redis (Vercel Blob).

- **Travail** :
  - chiffrement AES-GCM des jetons OAuth et des clés saisies via l'appli ;
  - sauvegarde automatique quotidienne de tout l'espace vers Vercel Blob, avec restauration.
- **Il te faut** :
  - une variable `ENCRYPTION_KEY` (32 octets aléatoires, générés une fois) ;
  - Vercel Blob (voir D).

### J. Journal d'audit — ~2 j (en partie fait)

- **Fait (phase 1)** : connexions, blocages, arrêt d'urgence, plafonds, sauvegardes, restaurations, envois refusés (`src/lib/server/audit.ts`, Réglages → Sécurité).
- **Reste** : export, actions des agents et validations quand elles existeront.

- **Travail** : journal non modifiable de chaque action sensible (connexion, changement d'autorisation, validation, envoi, suppression), consultable et exportable.
- **Il te faut** : Upstash Redis (déjà prévu).

### Ordre conseillé

1. A + I (Google et sécurité des jetons)
2. C (CRM)
3. B (missions en arrière-plan)
4. E
5. D
6. F
7. G + J
8. H
