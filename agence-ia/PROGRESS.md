# Avancement

Dernière mise à jour : 20/12/2026.

## Phase 1 — terminée

| Module | État | Vérification |
|---|---|---|
| Reconstruction du code depuis le document fourni (56 fichiers) | fait | types + compilation |
| Audit du code existant | fait | voir ci-dessous |
| Sessions signées, expirantes, révocables | fait | 7 tests + navigateur |
| Blocage après 5 essais ratés | fait | test + navigateur |
| Anti-CSRF, en-têtes de sécurité | fait | curl |
| Arrêt d'urgence et plafonds appliqués par le serveur | fait | tests + navigateur (423 pendant l'arrêt) |
| Contrôle des requêtes d'IA abîmées (plus de plantage 500) | fait | navigateur |
| Contrôle des données avant écriture | fait | tests |
| Sauvegardes automatiques, restauration protégée | fait | tests (sans Redis réel, voir plus bas) |
| Chiffrement AES-256-GCM | fait | tests |
| Journal d'audit + écran Réglages → Sécurité | fait | navigateur |
| Tests automatiques (vitest, 28 tests) | fait | `npm test` |
| Documentation (ce fichier, `SECURITY.md`, `ARCHITECTURE.md`, `MASTERPLAN.md`, `ROADMAP.md`, `CHANGELOG.md`, `.env.example`) | fait | — |

### Ce que l'audit avait trouvé (et qui est corrigé)

1. Jeton de session fixe et sans fin, avec un secret par défaut connu.
2. Pas de vraie limite des essais de mot de passe.
3. Écriture de l'espace sans aucun contrôle de forme.
4. Budgets et arrêt d'urgence appliqués seulement dans le navigateur : le serveur appelait les IA sans limite.
5. Aucun en-tête de sécurité.
6. « Réinitialiser » pouvait effacer l'espace partagé sans sauvegarde côté serveur.
7. Un appareil en retard pouvait écraser une restauration.
8. Une requête d'IA incomplète faisait planter le serveur (trouvé pendant les essais).

### Non vérifié en conditions réelles

- Sauvegardes, journal et compteurs **avec un vrai Upstash Redis** : le code est testé avec le repli en mémoire, mais aucune base Redis n'est branchée dans cet environnement.
- Réponses des vrais fournisseurs d'IA : vérifiées seulement en mode démo (aucune clé d'IA ici).

## À configurer avant la mise en ligne (dans Vercel → Settings → Environment Variables)

| Variable | Obligatoire ? | Comment |
|---|---|---|
| `WORKSPACE_PASSWORD` | oui | une phrase longue |
| `SESSION_SECRET` | oui (≥ 32 caractères) | `openssl rand -base64 48` |
| Upstash Redis (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) | fortement conseillé | Vercel → Storage → Upstash for Redis |
| `ENCRYPTION_KEY` | conseillé | `openssl rand -base64 32`, à garder précieusement |
| `SERVER_DAILY_CAP_USD`, `SERVER_MONTHLY_CAP_USD` | non (25 $ / 300 $ par défaut) | à ajuster |
| Au moins une clé d'IA | oui pour un vrai travail | voir `.env.example` |
| Root Directory du projet Vercel = `agence-ia` | oui | réglage du projet |

## Prochaine étape

Phase 2 (voir `ROADMAP.md`) : missions côté serveur, droits des agents vérifiés par le serveur, automatisations planifiées. Elle demande Upstash Redis.
