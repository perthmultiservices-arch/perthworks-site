# Journal des modifications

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
