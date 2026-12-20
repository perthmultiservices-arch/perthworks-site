# Plan directeur — Agence IA (cahiers des charges V3 + V4)

Dernière mise à jour : 20/12/2026. Le cahier des charges global est la réunion de « Évolution ultime V3 » (phases 1 à 7) et de « Extension avancée V4 » (32 fonctionnalités).

## But

Une entreprise numérique qui travaille en permanence, coordonne des dizaines d'agents IA, produit des prestations professionnelles, développe les entreprises du patron et se pilote depuis n'importe quel pays. Elle ne présente jamais un faux résultat, coûte ce qui est prévu et reste sous le contrôle du patron.

## Principes non négociables

1. **Rien de simulé en production.** Le mode démo est toujours marqué « réponse simulée ».
2. **Aucune intégration présentée comme fonctionnelle sans vérification réelle**, aucun bouton inactif.
3. **Aucune donnée existante supprimée** : migration sans perte (`WORKSPACE_VERSION` + `migrate()`) et sauvegarde du serveur avant les grosses baisses.
4. **Aucune clé divulguée** ; secrets côté serveur uniquement.
5. **Aucune dépense, publication, communication externe ni action irréversible sans autorisation** du patron.
6. **Aucun agent ne peut augmenter ses propres droits ni dépasser son budget** ; le serveur applique les limites.
7. **Montants financiers calculés de façon déterministe** (centimes entiers, règles fixes), jamais par une IA.
8. Une intégration bloquée est documentée, et le travail continue sur les modules indépendants.

## Classement des 32 fonctionnalités (V4)

Légende. **Priorité** : P1 (maintenant), P2 (ensuite), P3 (plus tard), P4 (après la mise en ligne SaaS). **Valeur** : 💰💰💰 rapporte directement de l'argent ou en économise beaucoup, 💰 utile surtout au confort. **Complexité** : S (jours), M (1 à 2 semaines), L (plusieurs semaines), XL (projet entier). **État** : ✅ fait et vérifié · 🟡 en partie · ⬜ à faire · ⛔ bloqué par un service externe.

| # | Fonctionnalité | Priorité | Valeur | Dépend de | Complexité | État |
|---|---|---|---|---|---|---|
| 13 | Machine commerciale (CRM, scoring, devis, relances) | P1 | 💰💰💰 | — | L | 🟡 base livrée : prospects, note explicable, devis au centime, export, suivi. Reste : enrichissement, mini-audits, objections, rentabilité par client |
| 14 | Récupération des opportunités | P1 | 💰💰💰 | 13 | S | ✅ devis sans réponse / expirant / expirés, prospects oubliés, demandes non traitées, actions en retard ; refus respectés ; relance préparée par le commercial (brouillon seulement) |
| 6 | Simulateur stratégique (3 scénarios) | P1 | 💰💰 | — | M | ✅ coûts, marges, seuil, retour sur investissement, creux de trésorerie, risques, données vérifiées / hypothèses, critique par l'analyste |
| 20 | Finances et administration | P1 | 💰💰💰 | 13 | L | 🟡 devis, acomptes, soldes, multidevise. Reste : factures, avancement, dépenses, trésorerie, relevés, OCR |
| 11 | Automatisations permanentes (serveur 24 h/24) | P1 | 💰💰💰 | Redis, Vercel Workflows/Queues | L | ⬜ (prérequis : Upstash Redis) |
| 26 | Optimisation des coûts | P1 | 💰💰 | 11 | M | 🟡 budgets jour/mois/entreprise/salarié/mission, plafonds serveur, coût par salarié et par entreprise. Reste : cache, coût par mission/client, compression de contexte |
| 31 | Sécurité et fiabilité | P1 | 💰💰 | — | L | 🟡 phase 1 (sessions, CSRF, plafonds serveur, sauvegardes, chiffrement, journal). Reste : comptes, droits fins, 2FA, surveillance des erreurs |
| 2 | Directeur général autonome (briefing quotidien) | P2 | 💰💰 | 11 | M | 🟡 directeur et réunions existent. Reste : briefing quotidien automatique, suivi des blocages |
| 25 | Contrôle qualité indépendant | P2 | 💰💰 | — | M | 🟡 contrôle qualité des missions par un autre cerveau. Reste : note sur 100 argumentée, tentatives limitées, contrôle des calculs et liens |
| 1 | Auto-pilote entrepreneurial (objectifs → missions) | P2 | 💰💰💰 | 11, 2 | L | ⬜ |
| 18 | SEO et marketing | P2 | 💰💰💰 | 28 (Google) | L | ⛔ Search Console, Analytics, fiche Google : accès Google OAuth à créer |
| 15 | Analyse des conversations | P2 | 💰💰 | 13, 28 (Gmail) | M | ⛔ accès Gmail à autoriser |
| 27 | Mémoire intelligente (vectorielle) | P2 | 💰 | Upstash Vector | M | 🟡 mémoire par mots (BM25), épinglage, doublons. Reste : recherche par le sens, import/export de procédures |
| 7 | Prompt manager | P2 | 💰 | — | M | ⬜ |
| 4 | Apprentissage continu (versions, retour arrière) | P2 | 💰💰 | 7, 25 | M | ⬜ |
| 3 | Intelligence collective (confrontation des modèles) | P2 | 💰 | — | M | 🟡 contre-expertise et remplaçant automatique. Reste : choix automatique par compétence, coût et performance mesurée |
| 8 | Business builder (idée → projet 90 jours) | P2 | 💰💰 | 6, 13 | M | ⬜ |
| 32 | Multi-entreprises | P2 | 💰 | — | S | ✅ 5 entreprises + Groupe, ajout illimité, séparation des données ; vue consolidée Groupe dans Commercial et Simulateur |
| 29 | Interface premium | P2 | 💰 | — | M | 🟡 tableau de bord, mobile. Reste : recherche globale, raccourcis, centre de validation, notifications |
| 23 | Application mobile (PWA) | P3 | 💰 | — | M | ⬜ |
| 21 | Portail client | P3 | 💰💰 | 31 (comptes) | L | ⬜ |
| 28 | Connecteurs universels (API, OAuth, MCP) | P3 | 💰💰 | clés de chaque service | XL | ⛔ catalogue honnête seulement ; chaque connecteur attend ses accès |
| 16 | Studio créatif multimédia | P3 | 💰💰 | Vercel Blob, services d'images/vidéo | XL | ⛔ clés de génération et stockage à choisir |
| 17 | Usine de création web | P3 | 💰💰💰 | GitHub, Vercel/Netlify | XL | ⛔ jetons de déploiement à fournir |
| 19 | E-commerce et sourcing | P3 | 💰💰 | Shopify, fournisseurs | L | ⛔ accès boutique à fournir |
| 22 | Jumeau numérique | P3 | 💰 | 1, 11, 20 | M | ⬜ |
| 5 | Laboratoire de recherche (veille sourcée) | P3 | 💰💰 | 11, recherche web | M | 🟡 recherche web en lecture pour certains cerveaux. Reste : veille planifiée |
| 9 | Software factory | P3 | 💰💰 | bac à sable isolé (Vercel Sandbox) | XL | ⬜ |
| 10 | Agent builder visuel | P3 | 💰 | 31 (droits) | M | 🟡 fiche salarié complète (personnalité, cerveau, budget, autonomie, outils déclarés). Reste : équipes dynamiques, outils réels |
| 12 | Navigateur intelligent | P4 | 💰 | bac à sable navigateur | XL | ⬜ |
| 24 | Assistant vocal | P4 | 💰 | 23 | M | ⬜ |
| 30 | Commercialisation SaaS | P4 | 💰💰💰 | 31, 21, abonnements | XL | ⬜ |

## Ordre de travail retenu

1. **Fait** : phase 1 (sécurité, sauvegardes), puis 13 + 14 + 6 + début de 20 : ce qui rapporte tout de suite, sans aucune clé externe.
2. **Suivant sans clé externe** : factures et paiements reçus (20), note sur 100 du contrôle qualité (25), prompt manager (7), coûts par mission et par client (26).
3. **Dès qu'Upstash Redis est branché** : automatisations serveur 24 h/24 (11), briefing quotidien (2), auto-pilote (1).
4. **Dès que les accès Google sont créés** : SEO (18), Gmail et analyse des conversations (15).
5. **V5 — Standard téléphonique** : première version faite (réception, conversation vocale, qualification, compte rendu, fiche CRM, transfert humain). À valider sur un vrai appel ; appels sortants, rendez-vous Google Calendar, SMS / WhatsApp, traduction et centre unifié restent à faire (voir `docs/STANDARD-TELEPHONIQUE.md`).

## Méthode après chaque module

Vérifier dans le navigateur (mode démo), `npm test`, `npx tsc --noEmit`, `npm run build`, corriger, puis mettre à jour `PROGRESS.md` et `CHANGELOG.md`. Chaque nouvelle session commence par relire `PROGRESS.md`.

## Mise en ligne

Pas avant la décision du patron. Liste de ce qu'il faut configurer : `PROGRESS.md`.
