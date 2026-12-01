# Audit technique permanent

Pas de rapport quotidien : avec quelques impressions par jour, un chiffre
quotidien n'est que du bruit. Le quotidien sert à **détecter une panne**, pas à
commenter des courbes.

| Fréquence | Point | Outil | Preuve / seuil d'alerte |
|---|---|---|---|
| **Quotidien (automatique, alerte seulement)** | Site en ligne, accueil et formulaire de contact répondent 200 | Surveillance de disponibilité ou `seo_check.py` | Alerte si une page clé ne répond pas 200 |
| | Pas de `noindex`, `robots.txt` ne bloque pas le site | `seo_check.py` | Tout point « Bloquant » |
| **À chaque mise en ligne** | Toutes les URL du sitemap en 200, une seule adresse par page, redirections des anciennes adresses, canonical | `seo_check.py` + curl sur l'ancienne adresse d'hébergement | 0 bloquant ; liste des redirections testées |
| | Formulaire et boutons d'appel | Test réel marqué « TEST » | Message reçu par le bon destinataire |
| | Copie complète des sources (y compris fichiers de configuration de l'hébergeur) | Dossier daté | Copie présente avant de remplacer le site |
| **Hebdomadaire** (2 mois après un lancement ou une refonte, puis mensuel) | Indexation : pages du sitemap indexées, adresse retenue par Google | Search Console (Pages, Sitemaps, inspection d'URL) | 100 % des pages stratégiques indexées sur leur bonne adresse |
| | Fiche Google modifiée par Google ou un tiers ? Nouveaux avis répondus sous 24 h ? | Gestionnaire de fiches | Capture si modification |
| | Erreurs 404 et redirections | Search Console + `seo_check.py` | Nouvelle 404 sur une page qui recevait des visites |
| **Mensuel** | Performances : clics, impressions, requêtes commerciales | Search Console (paramètres de `regles-de-mesure.md`) | Relevé enregistré avec ses paramètres |
| | Vitesse mobile des pages clés | PageSpeed Insights (mesure terrain si disponible, sinon labo) | LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 |
| | Données structurées valides | Test des résultats enrichis | 0 erreur |
| | Conversions : demandes documentées, devis acceptés | GA4 + relevé client | Origine notée pour chaque demande (ou « inconnue ») |
| | Positions (liste fixe) et Maps | Relevé manuel au même endroit | Tableau daté |
| | Visibilité IA (5 questions fixes) | Moteurs IA | Captures |
| **Trimestriel** | Certificat HTTPS et nom de domaine : dates d'expiration, renouvellement automatique | Hébergeur / registrar | Dates notées dans le registre des accès |
| | Accès : qui a quoi ; retirer les accès inutiles | Registre des accès | Registre daté |
| | Cohérence nom / adresse / téléphone sur les annuaires | Annuaires du pays | Tableau avec captures |
| | Sauvegardes : restauration testée | Historique de déploiement de l'hébergeur | Une restauration testée sur une copie |
| | Multilingue (si plusieurs langues) : une langue par page, `hreflang` réciproques | `seo_check.py` + revue | 0 page mélangée |

## Ce que le script ne voit pas

L'adresse que Google a choisie, l'état d'indexation, les Core Web Vitals terrain,
le rendu réel sur téléphone, la réception d'un formulaire. Ces points se vérifient
dans Search Console, PageSpeed Insights et par un vrai test.

## Responsabilités

- **Claude** : exécute les contrôles, corrige, met en ligne après accord, note
  constat → action → preuve dans le journal des interventions.
- **ChatGPT** : relit les relevés et les conclusions, signale un désaccord avec ses
  données ; un désaccord se règle par une nouvelle mesure, pas par un avis.
- **Damien** : valide toute action irréversible ou visible par le client.
