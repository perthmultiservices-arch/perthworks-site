# Avancement

Dernière mise à jour : 20/12/2026. **Point de reprise : voir « Prochaine étape » en bas.** Le classement des 32 fonctionnalités V4 est dans `MASTERPLAN.md`.

## V5 — Standard téléphonique, première version — code prêt, pas encore testé en réel

| Module | État | Vérification |
|---|---|---|
| Données v4 : secrétaires virtuelles (désactivées par défaut), migration sans perte | fait | test de migration |
| Webhook OpenAI signé (réception d'appel), refus propres, limites d'appels, coupure du standard | fait | tests + curl |
| Conversation vocale OpenAI Realtime (SIP) avec outils : demande, zone, transfert, fin | fait | **jamais testé sur un vrai appel** |
| Écran **Standard** : tableau de bord, créateur de secrétaires, appel test (7 profils, note /100), configuration | fait | navigateur (mode démo) |
| Fiche prospect + tâche de rappel depuis un appel | fait | tests |

Détails, configuration et limites : `docs/STANDARD-TELEPHONIQUE.md`.

## Extension V4 — lot 1 (revenus, sans clé externe) — terminé

| Module | État | Vérification |
|---|---|---|
| Données v3 : prospects, devis, simulations (migration sans perte ; un salarié supprimé ne revient plus) | fait | 4 tests de migration |
| Calculs d'argent en centimes entiers, TVA multi-taux, remise répartie sans perte de centime, acompte, solde | fait | tests + navigateur (2 701,50 HT → 3 241,80 TTC, acompte 972,54) |
| Écran **Commercial** : prospects (note sur 100 expliquée), devis (numérotation par entreprise, export, « marquer envoyé »), tunnel | fait | navigateur |
| **À récupérer** : opportunités détectées, refus et désinscriptions exclus, relance préparée en brouillon par le commercial | fait | tests + navigateur |
| Écran **Simulateur** : 3 scénarios, vérifié / hypothèse, seuil, retour sur investissement, creux de trésorerie, risques, courbe, critique par l'analyste | fait | tests + navigateur |
| Contrôle serveur des nouvelles données + sauvegarde avant une grosse baisse de devis ou prospects | fait | tests |
| Vue consolidée « Groupe » (toutes les entreprises) dans Commercial et Simulateur | fait | navigateur |

Ce qui n'est **pas** fait dans ce lot : aucun envoi au client (choix volontaire : le patron envoie lui-même), pas d'enrichissement automatique des prospects (demande un service externe), pas encore de factures.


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

0. Standard : configurer Redis, webhook OpenAI et un trunk SIP (achat de numéro par le patron), puis valider le premier appel réel (événements à confirmer listés dans `docs/STANDARD-TELEPHONIQUE.md`).

1. Sans clé externe : factures (depuis un devis accepté : acompte, avancement, solde) et paiements reçus ; note sur 100 du contrôle qualité ; prompt manager ; coûts par mission et par client.
2. Avec Upstash Redis : moteur de missions serveur 24 h/24, briefing quotidien du directeur, auto-pilote.
3. Avec les accès Google : SEO, Gmail.
