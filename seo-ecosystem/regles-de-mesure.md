# Règles de mesure

But : qu'un chiffre de décembre puisse être comparé à un chiffre de février sans
débat, et qu'aucun résultat ne soit présenté comme une réussite par erreur.

## 1. Chaque relevé porte ses paramètres

Un relevé Search Console sans ces 6 informations n'est pas une référence :

| Paramètre | Exemple |
|---|---|
| Propriété | `sc-domain:` (domaine) ou préfixe d'URL exact |
| Type de recherche | Web (pas Images, pas Actualités) |
| Période | date de début et de fin, fuseau du compte |
| État des données | définitives, ou « récentes / non définitives » (les 2-3 derniers jours bougent encore) |
| Filtres | pays, appareil, page, requête — ou « aucun » |
| Source et auteur | Search Console direct, export OpenSEO, Windsor… · qui a relevé, quand |

Deux relevés aux paramètres différents ne se comparent pas : on refait le relevé.

## 2. Périodes comparables

- Comparer des périodes **de même durée et qui commencent le même jour de la semaine**
  (la recherche locale varie fortement entre semaine et week-end).
- Période standard : **28 jours**. Pour un site qui démarre, prendre les 28 premiers
  jours complets avec des données comme référence.
- Si les durées diffèrent (référence de 7, 9 ou 10 jours), comparer des **moyennes par jour**,
  jamais des totaux, et l'écrire.
- Exclure de toute conclusion : les jours de mise à jour majeure de Google
  (Search Status Dashboard) et la semaine qui suit ; les jours sans données définitives.

## 3. Petits volumes

Sous **100 impressions** sur la période, pas de pourcentage d'évolution ni de CTR
présenté comme un résultat : on donne les chiffres bruts et on dit « volume trop faible
pour conclure ». Une position sur une requête vue 2 fois ne prouve rien.

## 4. Ordre des indicateurs (le business d'abord)

1. **Résultat commercial** : demandes reçues dont l'origine est documentée (appel ≥ 60 s,
   formulaire, WhatsApp/messagerie), puis devis acceptés et chantiers réalisés.
   Origine non prouvée = « origine inconnue ».
2. **Actions sur la fiche Google** : appels, itinéraires, clics vers le site, messages.
3. **Search Console** : clics et impressions sur les requêtes commerciales (service + lieu),
   pages stratégiques indexées.
4. **Positions** : liste fixe de requêtes, relevées depuis le même lieu, le même jour du mois
   (Google et Maps séparément).
5. **Technique** : pages indexées / pages du sitemap, Core Web Vitals mobiles.

La **position moyenne globale** n'est pas un indicateur : elle mélange des requêtes
sans rapport et baisse mécaniquement quand le site apparaît sur de nouvelles requêtes.

## 5. Positions et Maps

- Liste fixe de 3 à 10 requêtes par entreprise, décidée au départ, modifiée seulement
  par une décision notée.
- Relevé Maps : même point de recherche (adresse ou code postal noté), navigation
  privée, même jour du mois ; noter les 3 premiers concurrents.
- Requêtes « autour de moi / près de moi » : la position dépend de l'endroit d'où l'on
  cherche ; jamais présentée comme une position générale.

## 6. Visibilité dans les IA

5 questions fixes par entreprise, posées chaque mois depuis la ville du client
(AI Overviews / AI Mode, ChatGPT, Gemini) : cité oui / non, avec capture.
Jamais de promesse de citation.

## 7. Étiquettes

Chaque affirmation donnée à un client porte une étiquette :
`[MESURÉ]` relevé avec paramètres · `[GOOGLE]` documentation officielle ·
`[OFFICIEL]` loi ou administration · `[EXPERTS]` étude ou avis de spécialistes ·
`[SMOKO]` notre déduction · `[NON VÉRIFIÉ]` à confirmer.

## 8. Objectifs

Un objectif à 90 jours s'écrit avec : indicateur, valeur de départ (avec ses paramètres),
valeur visée, date de mesure, et « objectif, pas une garantie ».
Pour les entreprises à très faible volume, l'objectif principal est commercial
(demandes documentées) ou technique (pages indexées), pas un multiplicateur d'impressions.
