# Protocole d'intégration d'un nouveau client

Les 10 étapes du plan 2027, regroupées en 4 phases. Chaque étape a un livrable et
une preuve : une étape sans preuve n'est pas faite.

Temps de référence (brut, puis avec la marge de 30 % appliquée à toutes nos
estimations) : **11,75 h brutes → 15,3 h prévues** pour un site vitrine de moins de
15 pages. Au-delà, chiffrer à part.

## Phase 0 — Ouvrir le dossier (avant toute analyse) · 0,75 h

| # | Étape | Livrable | Preuve exigée |
|---|---|---|---|
| 0.1 | Fiche client | Métier, services rentables, services exclus, zones réellement desservies, capacité, saison, pays, langue, coût par demande acceptable | Fiche relue par le client (message écrit) |
| 0.2 | Identité figée (NAP) | Nom exact, adresse (ou « sans accueil client » → adresse masquée), téléphone unique, site, horaires réels, numéro d'entreprise | Copie du document officiel (Kbis / SIRENE / ABN) dans le dossier client privé |
| 0.3 | Registre des accès | Pour chaque outil : propriétaire, notre niveau d'accès, date de vérification. **Jamais de mot de passe dans Notion.** | Accès testé par une lecture réelle (capture) |
| 0.4 | Consentements | Accord écrit pour : agir sur la fiche et le site, citer le client, utiliser ses résultats en étude de cas | Message ou mail archivé |

Le domaine, l'hébergement et la fiche Google appartiennent au client ; Smoko n'a
qu'un accès gestionnaire.

## Phase 1 — État des lieux (étapes 1 à 6 du plan) · 7,5 h

| # | Étape | Livrable | Preuve exigée |
|---|---|---|---|
| 1 | Audit du site | `seo_check.py` + revue humaine : test des 5 secondes (quoi / où / pourquoi nous / comment appeler) sur chaque page de service | Rapport du script daté + captures téléphone et ordinateur |
| 2 | Audit de la fiche Google | Grille 20 points : nom sans ajout, catégorie principale, zones ≤ 20 et ≤ 2 h de route, services, horaires, photos réelles, avis et réponses | Captures de la fiche publique + du gestionnaire |
| 3 | Concurrents | 3 premiers Google + 3 premiers Maps sur 3 requêtes cœur : ce qu'ils ont que nous n'avons pas | Tableau avec lieu de recherche et date |
| 4 | Mots-clés commerciaux | 15 à 30 requêtes : intention, volume (ou « donnée non disponible »), page cible, priorité. Une page = un service = une requête principale | Source du volume nommée (Keyword Planner, Ubersuggest…) |
| 5 | Hébergement et sécurité | Qui contrôle domaine / DNS / hébergement ; HTTPS ; date d'expiration du certificat et du domaine ; sauvegarde ou historique de déploiement ; ancien domaine éventuel | Relevé (whois / DNS / curl) daté |
| 6 | Mesure initiale | Référence selon `regles-de-mesure.md` (paramètres complets) + PageSpeed mobile des pages clés | Ligne « Relevés Google » remplie |

**Conformité avant le SEO** (selon le pays) : mentions légales (France), bandeau de
consentement si des cookies de mesure sont déposés (France / UE), numéro d'entreprise
affiché, assurance si le métier l'exige, aucune note ou nombre d'avis écrit en dur.

## Phase 2 — Brancher la mesure (étape 7) · 2 h

1. Search Console en propriété **domaine**, sitemap envoyé.
2. Bing Webmaster Tools : import depuis Search Console (quelques minutes).
3. GA4 : **un seul flux** par site. Tag Manager seulement s'il est déjà en place ; jamais
   GA4 en direct ET via Tag Manager (double comptage).
4. Événements de contact : clic téléphone, clic WhatsApp, formulaire envoyé.
5. Lien de la fiche Google avec `?utm_source=google&utm_medium=organic&utm_campaign=gbp-website`.
6. **Test réel** : un appel, un message, un formulaire marqués « TEST » ; vérifier qu'ils
   arrivent au bon destinataire et apparaissent dans GA4, puis les exclure du bilan.

Fini quand : les 3 tests sont reçus et visibles, avec capture.

## Phase 3 — Plan et restitution (étapes 8 à 10) · 1,5 h

| # | Étape | Livrable |
|---|---|---|
| 8 | Plan 30 / 60 / 90 jours | Au plus 3 actions P1 à la fois ; chaque action : constat, action, critère de réussite mesurable, date de mesure |
| 9 | Enregistrement Notion | Fiche client + actions dans le journal des interventions + relevé de référence |
| 10 | Rapport initial (PDF) | 1 page : ce qui marche / ce qui bloque / pourquoi / ce qu'on change / priorité 1, dans la langue du client |

## Ce qui ne se fait jamais sans accord écrit

Modifier une information sensible de la fiche Google (nom, adresse, catégorie
principale, zone, téléphone), changer une adresse de page ou un domaine, toucher
`robots.txt`, désindexer, lancer ou augmenter un budget publicitaire, publier un
avis, un témoignage ou un résultat client.
