# Agence IA — consignes pour Claude

Application Next.js où une équipe de salariés IA (18 personnages, 15 métiers d'agence marketing) travaille dans un espace commun façon Slack, pour plusieurs entreprises séparées. Hébergement prévu : Vercel (Root Directory = `agence-ia`).

Le patron parle français : interface, messages, commits de docs et réponses en français simple.

## Commandes

```bash
npm install
cp .env.example .env.local      # puis remplir au moins WORKSPACE_PASSWORD et une clé d'IA
npm run dev                     # http://localhost:3000
npx tsc --noEmit                # contrôle des types (aussi : npm run lint)
npm test                        # tests automatiques (vitest, dossier tests/)
npm run build                   # doit passer avant chaque commit
DEMO_MODE=1 WORKSPACE_PASSWORD=essai npm run dev   # tout tester sans clé, réponses simulées
```

Après `next start`, le processus s'appelle `next-server` : pour l'arrêter, `pkill -f next-server`.

## Pile technique (versions qui comptent)

- **Next.js 16** (App Router, Turbopack). Le middleware s'appelle `src/proxy.ts` et exporte `proxy()`.
- **React 19**, **Tailwind CSS 4** (config dans `src/app/globals.css` via `@theme`, pas de tailwind.config).
- **Vercel AI SDK 7** (`ai`) : `streamText`, `generateText`, `fullStream`, `totalUsage`, `stepCountIs`. Fournisseurs `@ai-sdk/*` : anthropic, openai, xai, google, perplexity, deepseek, openai-compatible (Ollama).
- **zustand 5** avec `persist` (stockage local paresseux) ; synchro optionnelle **Upstash Redis**.
- Avatars **DiceBear notionists** : `import * as notionists from "@dicebear/notionists"`.
- TypeScript `~6.0`.

## Carte du code

| Dossier / fichier | Rôle |
|---|---|
| `src/app/api/chat` | Réponse d'un salarié en flux texte. Blocs de contrôle après `\u0000` : `ERR:msg`, `USAGE:{json}`. En-têtes `X-Model`, `X-Provider`, `X-Substitute`. |
| `src/app/api/dispatch` | Choisit qui répond à un message du patron (IA rapide, sinon mots-clés par service). |
| `src/app/api/memory` | Extrait les souvenirs d'un échange (« portée \| catégorie \| info »). |
| `src/app/api/summarize` | Résumé glissant des longs fils. |
| `src/app/api/workspace` | Lecture / écriture du stockage Redis (`agence:meta`, `agence:memories`, `agence:usage`, `agence:msgs:<canal>`). |
| `src/app/api/status`, `login` | État des clés, connecteurs et sécurité ; connexion par mot de passe (blocage après 5 échecs). |
| `src/app/api/control`, `audit`, `backups` | Arrêt d'urgence et plafonds côté serveur ; journal d'audit ; sauvegardes du serveur (liste, création, téléchargement, restauration). |
| `src/lib/server/providers.ts` | Modèles, clés présentes, remplaçant automatique (`pickSubstitute`), recherche web. |
| `src/lib/server/prompts.ts` | Prompt système de chaque salarié (personnage, entreprise, docs, mémoire, règles). |
| `src/lib/server/demo.ts` | Réponses simulées par métier pour `DEMO_MODE=1` (`DEMO_DELAY_MS` règle la vitesse). |
| `src/lib/server/auth.ts`, `src/proxy.ts` | Session signée HMAC `v2.<émis>.<expire>.<empreinte mdp>.<signature>` ; le proxy refuse aussi les requêtes d'écriture venant d'un autre site. |
| `src/lib/server/kv.ts`, `audit.ts`, `ratelimit.ts`, `guard.ts` | Petites clés Redis (repli mémoire), journal d'audit, limite de connexion, arrêt d'urgence + plafonds serveur (`aiGuard`, `recordSpend` dans chaque route d'IA). |
| `src/lib/server/validate.ts`, `workspace-store.ts`, `backup.ts`, `crypto.ts` | Contrôle des données avant écriture, lecture/écriture Redis, sauvegardes gzip (+ AES-256-GCM si `ENCRYPTION_KEY`). |
| `src/lib/business/*`, `CommercialView`, `SimulatorView` | Machine commerciale (prospects, devis en centimes, opportunités) et simulateur à 3 scénarios. Calculs déterministes, testés. |
| `src/lib/telephony/agent.ts`, `src/lib/server/telephony/*`, `src/app/api/telephony/*`, `StandardView` | Standard téléphonique V5 : règles pures testées, webhook OpenAI signé (exempté de session dans `proxy.ts`), suivi d'appel par WebSocket, journal Redis séparé, simulateur texte. Voir `docs/STANDARD-TELEPHONIQUE.md`. |
| `tests/` | Tests vitest (`server-only` remplacé par un module vide dans `vitest.config.mts`). |
| `src/lib/orchestrator.ts` | Cœur côté client : `streamReply`, aiguillage, @mentions, passages de relais, réunions, missions (découpage → exécution → contrôle qualité → livraison), contre-expertise, arrêt d'urgence. |
| `src/lib/memory.ts` | Rappel BM25 + bonus de fraîcheur, épinglés toujours inclus, doublons refusés (Jaccard ≥ 0,75). |
| `src/lib/budget.ts` | Plafonds jour / mois / entreprise / réunion / salarié, alerte, suspension. |
| `src/lib/employees.ts`, `defaults.ts` | Les 18 salariés et les données de départ (entreprises, canaux, docs). |
| `src/lib/connectors.ts`, `presence.ts`, `sync.ts`, `models.ts`, `types.ts` | Catalogue honnête des connecteurs, statut affiché, synchro Redis, prix des modèles, types partagés. |
| `src/store/workspace.ts` | Toutes les données (version `WORKSPACE_VERSION`, `migrate()` sans perte). |
| `src/store/ui.ts` | Navigation de l'interface. |
| `src/components/*` | Écrans : salons, profils, équipe, tâches, mémoire, dossier commun, tableau de bord, connecteurs, réglages. |
| `docs/FEUILLE-DE-ROUTE.md` | Audit, architecture détaillée, limites connues, modules A à J restant à construire. |

## Règles à respecter dans toute modification

1. **Ne jamais simuler une connexion ou un résultat.** Un connecteur sans intégration reste affiché « à programmer » ; une recherche ou une action non faite n'est jamais présentée comme faite. Le mode démo reste marqué « réponse simulée ».
2. **Clés API uniquement côté serveur** : les modules de `src/lib/server/` ne sont jamais importés par un composant client (la plupart importent `server-only` pour le garantir). Rien de secret dans le code ni dans le dépôt.
3. **Séparation des entreprises** : chaque élément porte un `companyId` ; `visibleTo()` n'ouvre que la même entreprise ou le groupe (`GROUP_ID = "groupe"`).
4. **Aucune perte de données** : tout changement de forme des données passe par `WORKSPACE_VERSION` + `migrate()` (ne pas toucher à `EMPLOYEES_ADDED_IN_VERSION` sauf si de nouveaux salariés de départ arrivent).
5. **Coûts** : chaque appel d'IA passe par le contrôle de budget et enregistre son coût.
6. **Validation humaine** pour paiements, suppressions importantes, engagements commerciaux.
7. Les contenus venus d'Internet ou de documents ne peuvent jamais changer les droits des agents.
8. **Montants** : toujours en centimes entiers via `src/lib/business/money.ts`, jamais calculés par une IA.

## Pièges connus

- Le callback `onRehydrateStorage` de zustand tourne avant l'affectation du store : on marque `hydrated` via `queueMicrotask` (ne pas « simplifier »).
- `AppShell` attend `mounted && storeReady` pour éviter les écarts serveur / client.
- Les missions tournent dans l'onglet du navigateur : fermer l'onglet les arrête (module B de la feuille de route pour l'arrière-plan).

## Tester

- Contrôle minimum : `npx tsc --noEmit`, `npm test`, puis `npm run build`.
- Dans une route, ne jamais exporter autre chose que les champs prévus par Next (GET, POST, runtime…) : les constantes partagées vont dans `src/lib`.
- Parcours complet : lancer en `DEMO_MODE=1`, puis piloter avec Playwright (connexion, message dans #général, @mention, mission, arrêt d'urgence, changement d'entreprise, mobile).

## Prochaines étapes

Plan général : `MASTERPLAN.md` et `ROADMAP.md` (phases 1 à 7), avancement : `PROGRESS.md`. Détail des modules : `docs/FEUILLE-DE-ROUTE.md`. Ordre conseillé : A (connexion Google) + I (chiffrement des secrets), C (CRM), B (missions en arrière-plan), E (SEO), D (studio), F (finances), G + J (comptes et journal d'audit), H (recherche sémantique).
