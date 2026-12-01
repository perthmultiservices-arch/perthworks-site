# Écosystème SEO 2027 — procédures Smoko Media

Procédures communes pour piloter le référencement de chaque entreprise suivie,
de la même façon, qu'il y en ait 5 ou 50.

> **Ce dépôt est public.** Rien de propre à un client ici : pas de nom de client,
> pas de statistiques, pas d'identifiant (Search Console, GA4, fiche Google),
> pas d'accès, pas de prix. Les données clients vivent dans le QG Notion (privé).
> Ici seulement les méthodes et l'outil de contrôle.

| Fichier | À quoi il sert |
|---|---|
| [`protocole-nouveau-client.md`](protocole-nouveau-client.md) | Les 4 phases d'intégration d'un client, avec ce qui prouve que chaque étape est faite |
| [`audit-technique-permanent.md`](audit-technique-permanent.md) | Quoi contrôler, à quelle fréquence, avec quel outil et quelle preuve |
| [`regles-de-mesure.md`](regles-de-mesure.md) | Comment établir une référence et comparer deux périodes sans se tromper |
| [`agent-web-seo-ajout-2027.md`](agent-web-seo-ajout-2027.md) | Texte à ajouter au skill `agent-web-seo` |
| [`outils/seo_check.py`](outils/seo_check.py) | Contrôle technique automatique d'un site (lecture seule) |

## Lancer le contrôle technique

```bash
python3 seo-ecosystem/outils/seo_check.py https://www.exemple.fr          # site en ligne
python3 seo-ecosystem/outils/seo_check.py https://www.exemple.fr --max 80 # sitemap plus long
python3 seo-ecosystem/outils/seo_check.py --fichier page.html             # une page avant mise en ligne
python3 -m unittest discover -s seo-ecosystem/outils/tests                # tests de l'outil
```

Code de sortie : `0` rien de bloquant · `1` au moins un point bloquant · `2` site
injoignable depuis ce poste (dans ce cas rien n'est conclu, on ne déclare pas le site « OK »).

Le script n'a besoin que de Python 3.10+ (aucune installation). Il ne remplace pas
Search Console : il voit le site comme un robot à l'instant T, pas ce que Google a
retenu. Les deux se complètent (voir `audit-technique-permanent.md`).

## Règle d'or

Une vérification non faite s'écrit « non vérifié », jamais « OK ».
Un chiffre sans source, date et paramètres ne sort pas.
