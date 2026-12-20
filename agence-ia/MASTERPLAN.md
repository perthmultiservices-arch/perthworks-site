# Plan directeur — Agence IA « Évolution ultime V3 »

## But

Une agence complète tenue par des salariés IA, pour plusieurs entreprises séparées, qui travaille vraiment (pas de faux résultats), coûte ce qui est prévu, et reste sous le contrôle du patron.

## Principes non négociables

1. **Rien de simulé en production.** Le mode démo est toujours marqué « réponse simulée ».
2. **Aucune intégration présentée comme fonctionnelle sans vérification réelle.**
3. **Aucune donnée existante supprimée** ; toute évolution passe par une migration sans perte et une sauvegarde.
4. **Aucune clé divulguée** ; secrets côté serveur uniquement.
5. **Aucune dépense ni publication externe sans autorisation** du patron.
6. **Aucun agent ne peut augmenter ses propres droits ni dépasser son budget** ; le serveur applique les limites.
7. **Montants financiers calculés de façon déterministe**, jamais par une IA.
8. Si une intégration est bloquée, on avance sur les modules indépendants et on note précisément ce qui manque.

## Les 7 phases

| Phase | Contenu | État |
|---|---|---|
| 1 | Audit, stabilité, sécurité, architecture, sauvegardes | **terminée** (voir `PROGRESS.md`) |
| 2 | Orchestrateur serveur, mémoire, agents, automatisations en arrière-plan | à faire |
| 3 | CRM, Gmail, SEO | à faire (demande les accès Google) |
| 4 | Vidéo, graphisme, sites web | à faire |
| 5 | Finances, portail client | à faire |
| 6 | Voix, connecteurs | à faire |
| 7 | Mode SaaS (comptes, rôles, abonnements) | à faire |

Détail de chaque phase : `ROADMAP.md`. Détail technique des modules : `docs/FEUILLE-DE-ROUTE.md`.

## Méthode après chaque module

1. Vérifier le fonctionnement (navigateur, mode démo).
2. Lancer les tests (`npm test`).
3. Contrôler les types (`npx tsc --noEmit`).
4. Vérifier la compilation de production (`npm run build`).
5. Corriger, puis documenter (`PROGRESS.md`, `CHANGELOG.md`).

## Mise en ligne

Pas avant la décision du patron (« on améliore la version avant de la mettre en ligne »). Avant d'y aller : voir la liste « À configurer » dans `PROGRESS.md`.
