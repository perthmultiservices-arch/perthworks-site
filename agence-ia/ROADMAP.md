# Feuille de route par phases

> Le classement détaillé des 32 fonctionnalités V4 (priorité, valeur, dépendances, complexité, état) est dans `MASTERPLAN.md`. Les phases ci-dessous restent le découpage général.

Ordre décidé : chaque phase s'appuie sur la précédente. Les correspondances avec les modules A à J de `docs/FEUILLE-DE-ROUTE.md` sont indiquées.

## Phase 1 — Audit, stabilité, sécurité, architecture, sauvegarde ✅

Livrée le 20/12/2026. Détail : `CHANGELOG.md` et `SECURITY.md`. Couvre une partie des modules I et J.

## Phase 2 — Orchestrateur, mémoire, agents, automatisation serveur

- Déplacer l'exécution des missions du navigateur vers le serveur (Vercel Workflows ou file d'attente) : une mission continue même onglet fermé (module B).
- Missions planifiées et déclenchées par un événement (Vercel Schedules).
- Droits des agents définis par le patron et vérifiés par le serveur à chaque action ; journal de chaque action d'agent.
- Mémoire : recherche par le sens (module H) en plus de la recherche par mots.
- **Il faudra** : Upstash Redis (obligatoire), éventuellement Upstash Vector et une clé de plongement.

## Phase 3 — CRM, Gmail, SEO

- **Avancé (V4 lot 1)** : CRM, devis, opportunités à récupérer, simulateur. Reste ce qui demande des accès externes.

- CRM et prospection par entreprise (module C), validation humaine avant tout envoi.
- Connexion Google : Gmail, Agenda, Drive, Search Console, Analytics, Fiche Google (module A), jetons chiffrés avec `ENCRYPTION_KEY`.
- Centre SEO (module E).
- **Il faudra** : un projet Google Cloud avec écran de consentement OAuth (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`).

## Phase 4 — Vidéo, graphisme, sites web

- Studio créatif (module D) : génération d'images et de vidéos avec devis affiché et accord avant toute dépense.
- Création / mise à jour de sites (WordPress, Vercel, Netlify) avec aperçu et validation avant publication.
- **Il faudra** : Vercel Blob pour les fichiers, les clés des services choisis.

## Phase 5 — Finances, portail client

- Finances par entreprise (module F) : montants calculés de façon déterministe, rapprochement, aucune opération de paiement sans validation.
- Portail client : accès limité en lecture à ses propres livrables.
- **Il faudra** : comptes utilisateurs (phase 7 en partie), éventuellement Stripe / QuickBooks / Xero.

## Phase 6 — Voix, connecteurs

- Dictée et réponses vocales ; connecteurs réseaux sociaux (Meta, TikTok, LinkedIn), Notion, Dropbox, Canva, Shopify…
- Chaque connecteur n'est marqué « branché » qu'après un essai réel réussi.

## Phase 7 — SaaS

- Comptes, rôles par entreprise, double authentification (module G), séparation stricte des données par client, abonnements.
