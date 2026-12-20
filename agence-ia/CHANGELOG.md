# Journal des modifications

## [V4 — lot 1] — 20/12/2026

### Ajouté
- Écran **Commercial** : fiches prospects (étape, budget, échéance, prochaine action, « ne plus contacter »), note sur 100 calculée par des règles fixes et expliquée, devis multi-lignes et multi-taux de TVA avec remise, acompte et solde, numérotation D-AAAA-NNN par entreprise, export texte, statut et tunnel (en attente, gagné, taux de signature).
- Onglet **À récupérer** : devis sans réponse, proches de l'expiration ou expirés, prospects oubliés, demandes non traitées, actions en retard ; préparation d'une relance par le service commercial en message privé (brouillon, rien n'est envoyé au client).
- Écran **Simulateur stratégique** : 7 données marquées vérifiées ou hypothèses avec leur source, 3 scénarios, chiffre d'affaires, marges, seuil de rentabilité, mois de retour sur investissement, creux de trésorerie, niveau de risque, courbe de trésorerie, critique demandée à l'analyste financier.
- Bibliothèque `src/lib/business/` (argent en centimes, devis, CRM, simulateur) et 16 nouveaux tests.

### Modifié
- Données en version 3 (prospects, devis, simulations), migration sans perte.
- Une mise à jour ne fait plus revenir un salarié de départ que le patron avait supprimé.
- Supprimer une entreprise garde ses prospects, devis et simulations (rattachés au Groupe).
- Le serveur contrôle la forme des nouvelles données et sauvegarde avant une forte baisse de devis ou de prospects.

## [Phase 1] — 20/12/2026

### Ajouté
- Sessions signées HMAC-SHA256 avec expiration contrôlée par le serveur et révocation (changement de mot de passe ou de `SESSION_SECRET`).
- Blocage de la connexion après 5 essais ratés en 15 minutes ; message indiquant les essais restants.
- Protection anti-CSRF dans `proxy.ts` et en-têtes de sécurité (CSP, HSTS, X-Frame-Options…).
- Arrêt d'urgence et plafonds de dépense appliqués par le serveur (`/api/control`, `aiGuard`, `recordSpend`), partagés entre appareils.
- Contrôle de forme des données avant toute écriture sur le serveur.
- Sauvegardes du serveur : automatiques (6 h), avant toute grosse baisse, manuelles ; téléchargement ; restauration avec sauvegarde de sécurité préalable.
- Chiffrement AES-256-GCM des sauvegardes (`ENCRYPTION_KEY`).
- Journal d'audit (`/api/audit`) et carte **Réglages → Sécurité** ; sous-partie **Sauvegardes sur le serveur**.
- Tests automatiques vitest (`npm test`, 28 tests).
- Documents : `MASTERPLAN.md`, `ARCHITECTURE.md`, `PROGRESS.md`, `SECURITY.md`, `ROADMAP.md`, ce fichier.

### Modifié
- `/api/status` renvoie l'état de l'arrêt d'urgence et des protections.
- La synchro rafraîchit l'état du serveur toutes les 30 s et recharge l'espace après une restauration (409).
- Les boutons Arrêt d'urgence / Reprendre attendent la confirmation du serveur et affichent un message en cas d'échec.
- `/api/chat` refuse proprement les requêtes incomplètes ou trop longues (400 / 413) et limite l'historique.

### Inchangé
- Forme des données (`WORKSPACE_VERSION`), aucune donnée supprimée.

## [Base] — 20/12/2026
- Reconstruction du code d'origine à partir du document fourni.
