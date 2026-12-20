# Sécurité — Agence IA

État au 20/12/2026 (fin de la phase 1). Ce document dit ce qui est **réellement en place et vérifié**, et ce qui reste à faire.

## 1. Accès à l'espace

| Protection | Où | Vérifié par |
|---|---|---|
| Mot de passe obligatoire en ligne (`WORKSPACE_PASSWORD`) ; sans lui, tout est bloqué | `src/proxy.ts` | navigateur (Playwright) |
| Session signée HMAC-SHA256 : `v2.<émis>.<expire>.<empreinte mdp>.<signature>` | `src/lib/server/auth.ts` | `tests/auth.test.ts` |
| Expiration contrôlée par le serveur (30 jours), jeton daté dans le futur refusé | idem | tests |
| Changer `WORKSPACE_PASSWORD` ou `SESSION_SECRET` déconnecte **tous** les appareils | idem | tests |
| `SESSION_SECRET` d'au moins 32 caractères obligatoire en ligne (sinon connexion refusée) | idem | tests |
| Cookie `httpOnly`, `secure` en ligne, `SameSite=Lax` | `src/app/api/login` | — |
| Blocage après 5 essais ratés en 15 min par adresse IP (réponse 429 + `Retry-After`) | `src/lib/server/ratelimit.ts` | tests + navigateur |
| Anti-CSRF : toute requête d'écriture vers `/api` doit venir du même site (`Origin` / `Sec-Fetch-Site`), sinon 403 | `src/proxy.ts` | curl |
| Déconnexion (`DELETE /api/login`) journalisée | `src/app/api/login` | — |

## 2. En-têtes de sécurité (`next.config.ts`)

`Content-Security-Policy` (scripts et connexions limités au site lui-même, `object-src 'none'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (micro autorisé pour le site seulement), `Cross-Origin-Opener-Policy`, `Strict-Transport-Security` en ligne. Vérifié par curl sur le serveur de production local.

## 3. Garde-fous des IA côté serveur

L'appli (navigateur) avait déjà ses budgets. Ils pouvaient être contournés en appelant directement le serveur. Désormais **le serveur est maître** :

- **Arrêt d'urgence partagé** (`POST /api/control`) : enregistré sur le serveur ; toute route d'IA répond `423` tant qu'il est actif, sur tous les appareils. La reprise n'est acceptée que si le serveur la confirme.
- **Plafonds de dépense** jour / mois (UTC), par défaut 25 $ et 300 $, réglables avec `SERVER_DAILY_CAP_USD` / `SERVER_MONTHLY_CAP_USD`. Au-delà : réponse `402`, événement au journal.
- **Coût prudent** : un modèle sans prix connu est compté au prix le plus élevé de son fournisseur (mieux vaut bloquer trop tôt que dépenser sans le savoir). Calcul déterministe à partir des jetons réels renvoyés par le fournisseur.
- Chaque route d'IA (`chat`, `dispatch`, `memory`, `summarize`) appelle `aiGuard()` avant l'appel et `recordSpend()` après.
- **Requêtes abîmées** refusées proprement (400 / 413) au lieu de faire planter le serveur.

## 4. Données

- **Contrôle de forme** avant toute écriture (`src/lib/server/validate.ts`) : un envoi incomplet ou trafiqué ne peut pas écraser l'espace (422 + journal).
- **Sauvegardes automatiques** sur le serveur : toutes les 6 h et **juste avant** tout envoi qui ferait disparaître une part importante de l'espace (≥ 3 éléments et ≥ 20 %). 40 sauvegardes gardées.
- **Restauration** : une sauvegarde de sécurité est prise d'abord ; les appareils restés sur l'ancienne version sont obligés de recharger (réponse 409) au lieu d'écraser la restauration.
- **Chiffrement** AES-256-GCM des sauvegardes si `ENCRYPTION_KEY` est défini ; sinon elles sont seulement compressées et la page Réglages l'affiche (« non chiffré »).
- Aucune donnée existante n'est supprimée par ces changements ; `WORKSPACE_VERSION` et `migrate()` restent inchangés.

## 5. Journal d'audit

Événements : connexion réussie / ratée / bloquée, déconnexion, arrêt d'urgence on/off, plafond atteint, sauvegarde (manuelle, automatique, avant gros changement), restauration, envoi refusé, requête bloquée. Chaque entrée : date, type, détail court, adresse IP, navigateur. 2 000 entrées gardées. Visible dans **Réglages → Sécurité**. Le journal ne contient jamais de mot de passe ni de clé.

## 6. Clés et secrets

- Clés d'IA et secrets uniquement dans les variables d'environnement du serveur ; les modules de `src/lib/server/` importent `server-only` et ne peuvent pas être envoyés au navigateur.
- Rien de secret dans le dépôt (`.env.example` ne contient que des noms de variables).

## 7. Limites connues

- **Sans Upstash Redis**, journal, compteurs de dépense, arrêt d'urgence et blocage des connexions vivent dans la mémoire d'un seul serveur : sur Vercel, plusieurs serveurs = plusieurs compteurs, et tout repart à zéro au redémarrage. **À configurer avant la mise en ligne.**
- Si le flux d'une réponse est coupé avant la fin, le coût de cet appel n'est pas enregistré par le serveur.
- Un seul mot de passe partagé : pas encore de comptes ni de rôles (phase 7 / module G), pas de double authentification.
- La CSP autorise encore `'unsafe-inline'` pour les scripts (nécessaire au rendu Next.js sans nonce).
- Les sauvegardes restent dans Redis : une copie hors de Redis (Vercel Blob) est prévue.

## 8. Signaler un problème

Écrire au patron de l'agence. Ne jamais publier de clé ni de capture contenant une clé.
