# Architecture — Agence IA

## Vue d'ensemble

```
Navigateur (React 19, zustand)                Serveur Next.js 16 (Vercel, Node.js)
┌──────────────────────────────┐             ┌──────────────────────────────────────────┐
│ Écrans (src/components)      │             │ proxy.ts : mot de passe, session signée, │
│ Store (src/store/workspace)  │  fetch      │            anti-CSRF                     │
│ Orchestrateur (missions,     │ ──────────► │ /api/chat  dispatch  memory  summarize   │
│  réunions, relais, budgets)  │             │   └─ aiGuard → IA (AI SDK 7) → recordSpend│
│ sync.ts (synchro + état)     │ ◄────────── │ /api/workspace  backups  control  audit  │
└──────────────────────────────┘             │ /api/status  login                       │
         │ localStorage                      └───────────────┬──────────────────────────┘
         ▼                                                   ▼
   copie locale de l'espace                     Upstash Redis (optionnel mais conseillé)
                                                 + fournisseurs d'IA (clés serveur)
```

## Rôles des couches

- **Interface** (`src/components`, `src/app`) : ne contient aucun secret ; tout passe par les routes `/api`.
- **Orchestrateur client** (`src/lib/orchestrator.ts`) : choisit qui parle, enchaîne les étapes de mission, vérifie le budget de l'appli avant chaque appel, applique l'arrêt d'urgence localement **et** le transmet au serveur.
- **Proxy** (`src/proxy.ts`) : point d'entrée unique ; refuse tout ce qui n'est pas authentifié ou vient d'un autre site.
- **Routes d'IA** : contrôle de forme → `aiGuard()` (arrêt d'urgence, plafonds) → appel du modèle (ou démo) → `recordSpend()`.
- **Routes de données** : `workspace` (lecture / écriture validée, sauvegarde automatique), `backups` (liste, création, téléchargement, restauration), `control` (arrêt d'urgence, plafonds), `audit` (journal), `status` (état réel des clés, connecteurs et protections).
- **Bibliothèque serveur** (`src/lib/server`, toujours `server-only` sauf `auth.ts` utilisé par le proxy) :
  - `kv.ts` : petites opérations Redis avec repli en mémoire ;
  - `auth.ts`, `ratelimit.ts` : sessions et limite de connexion ;
  - `guard.ts` : arrêt d'urgence, dépense, plafonds ;
  - `audit.ts` : journal ;
  - `validate.ts` (fonctions pures), `workspace-store.ts`, `backup.ts`, `crypto.ts` : données, sauvegardes, chiffrement ;
  - `providers.ts`, `prompts.ts`, `demo.ts` : modèles, consignes, mode démo.

## Modules métier (V4)

- `src/lib/business/money.ts` : montants en centimes entiers, taux en points de base, lecture des saisies françaises.
- `src/lib/business/quotes.ts` : totaux de devis (TVA par taux, remise répartie, acompte, solde), numérotation, export.
- `src/lib/business/crm.ts` : étapes, note des prospects, opportunités à récupérer, chiffres du tunnel.
- `src/lib/business/simulator.ts` : 3 scénarios mois par mois, risques.
- `src/lib/business/delegate.ts` : confie un travail à un salarié en message privé (passe par les budgets).
- Écrans : `src/components/CommercialView.tsx`, `SimulatorView.tsx`, champs de saisie `business/inputs.tsx`.
- Données dans `agence:meta` : `prospects`, `quotes`, `simulations` (chacun porte un `companyId`).

## Stockage Redis

| Clé | Contenu |
|---|---|
| `agence:meta` | réglages, entreprises, salariés, canaux, docs, tâches |
| `agence:msgs:<canal>` | messages (500 derniers par canal) |
| `agence:memories`, `agence:usage` | mémoire, consommation (5 000 dernières lignes) |
| `agence:backups`, `agence:backup:<id>`, `agence:backup:lastAuto` | index et contenu des sauvegardes |
| `agence:restoredAt` | date de la dernière restauration (protection des appareils en retard) |
| `agence:halted` | arrêt d'urgence |
| `agence:spend:day:<AAAA-MM-JJ>`, `agence:spend:month:<AAAA-MM>` | dépense comptée par le serveur |
| `agence:login:fail:<ip>` | essais ratés (15 min) |
| `agence:audit` | journal (2 000 dernières entrées) |

## Règles d'architecture

1. Clés API côté serveur uniquement.
2. Séparation des entreprises par `companyId` / `visibleTo()`.
3. Tout changement de forme des données : `WORKSPACE_VERSION` + `migrate()`.
4. Toute route qui appelle une IA : `aiGuard` avant, `recordSpend` après.
5. Les montants sont calculés de façon déterministe à partir des jetons et d'une table de prix (`src/lib/models.ts`), jamais par une IA.
6. Un connecteur non programmé reste affiché « à programmer ».

## Tests

`npm test` (vitest) : sessions, chiffrement, sauvegardes, limite de connexion, garde-fous, contrôle des données, budgets, mémoire, migration. Parcours complet vérifié avec Playwright en `DEMO_MODE=1`.
