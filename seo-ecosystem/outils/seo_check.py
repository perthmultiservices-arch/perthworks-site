#!/usr/bin/env python3
"""Contrôle technique SEO d'un site (audit permanent Smoko Media).

Bibliothèque standard Python uniquement. Ne modifie rien : il lit le site
comme le ferait un robot et rend un rapport Markdown.

Usage :
    python3 seo_check.py https://www.exemple.fr            # site en ligne
    python3 seo_check.py https://www.exemple.fr --max 80   # plus de pages
    python3 seo_check.py --fichier page.html               # une page locale

Code de sortie : 0 = aucun point bloquant, 1 = au moins un point bloquant,
2 = site injoignable depuis ce poste (rien n'est conclu).

Ce que le script vérifie (le reste se contrôle à la main, voir
../audit-technique-permanent.md) :
  - HTTP -> HTTPS et variante www / sans www : une seule redirection 301 ;
  - robots.txt présent, ne bloque pas tout, déclare le sitemap ;
  - sitemap lisible ; chaque URL répond 200 sans redirection ;
  - une seule adresse par page : <page>.html et <page>/index.html ne
    doivent pas répondre 200 à côté de l'adresse propre (sinon Google peut
    garder l'ancienne adresse et classer la bonne « en double ») ;
  - par page : title, meta description, un seul H1, canonical vers
    elle-même, pas de noindex, lang, viewport, og:image, JSON-LD ;
  - titres en double entre pages.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit
from xml.etree import ElementTree

UA = "Mozilla/5.0 (compatible; SmokoSEOCheck/1.0)"
TIMEOUT = 20

OK, A_CORRIGER, BLOQUANT, NON_VERIFIE = "OK", "À corriger", "Bloquant", "Non vérifié"


@dataclass
class Point:
    zone: str
    etat: str
    detail: str


@dataclass
class Rapport:
    cible: str
    points: list[Point] = field(default_factory=list)

    def ajoute(self, zone: str, etat: str, detail: str) -> None:
        self.points.append(Point(zone, etat, detail))

    def bloquants(self) -> int:
        return sum(p.etat == BLOQUANT for p in self.points)

    def markdown(self) -> str:
        compte = {e: sum(p.etat == e for p in self.points) for e in (OK, A_CORRIGER, BLOQUANT, NON_VERIFIE)}
        lignes = [
            f"# Contrôle technique — {self.cible}",
            "",
            " · ".join(f"{e} : {n}" for e, n in compte.items()),
            "",
            "| Zone | État | Détail |",
            "|---|---|---|",
        ]
        ordre = {BLOQUANT: 0, A_CORRIGER: 1, NON_VERIFIE: 2, OK: 3}
        for p in sorted(self.points, key=lambda p: ordre[p.etat]):
            lignes.append(f"| {p.zone} | {p.etat} | {p.detail.replace('|', '/')} |")
        return "\n".join(lignes) + "\n"


class _SansRedirection(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # noqa: D401 - on veut voir chaque saut
        return None


_OUVREUR = urllib.request.build_opener(_SansRedirection)


@dataclass
class Reponse:
    statut: int | None
    location: str | None = None
    corps: str = ""
    erreur: str | None = None


def lire(url: str, corps: bool = True) -> Reponse:
    """Une requête GET sans suivre les redirections."""
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with _OUVREUR.open(req, timeout=TIMEOUT) as r:
            data = r.read(3_000_000) if corps else b""
            charset = r.headers.get_content_charset() or "utf-8"
            return Reponse(r.status, r.headers.get("Location"), data.decode(charset, "replace"))
    except urllib.error.HTTPError as e:
        return Reponse(e.code, e.headers.get("Location"))
    except Exception as e:  # réseau, DNS, TLS, proxy
        return Reponse(None, erreur=f"{type(e).__name__}: {e}")


def suivre(url: str, max_sauts: int = 6) -> tuple[list[tuple[str, int | None]], Reponse]:
    """Suit les redirections une par une et renvoie la chaîne complète."""
    chaine: list[tuple[str, int | None]] = []
    rep = Reponse(None)
    for _ in range(max_sauts):
        rep = lire(url)
        chaine.append((url, rep.statut))
        if rep.statut in (301, 302, 303, 307, 308) and rep.location:
            url = urljoin(url, rep.location)
            continue
        break
    return chaine, rep


class _Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lang = None
        self.title = ""
        self._dans_title = False
        self._dans_h1 = 0
        self.h1: list[str] = []
        self.meta: dict[str, str] = {}
        self.canonical: str | None = None
        self.jsonld: list[str] = []
        self._dans_jsonld = False
        self._buffer = ""

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if self._dans_h1 and self.h1:
            self.h1[-1] += " "  # <br>, <span>… : garder les mots séparés
        if tag == "html":
            self.lang = a.get("lang") or None
        elif tag == "title":
            self._dans_title = True
        elif tag == "h1":
            self._dans_h1 += 1
            self.h1.append("")
        elif tag == "meta":
            cle = (a.get("name") or a.get("property") or "").lower()
            if cle:
                self.meta[cle] = a.get("content", "")
        elif tag == "link" and "canonical" in a.get("rel", "").lower().split():
            self.canonical = a.get("href")
        elif tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._dans_jsonld, self._buffer = True, ""

    def handle_endtag(self, tag):
        if tag == "title":
            self._dans_title = False
        elif tag == "h1" and self._dans_h1:
            self._dans_h1 -= 1
        elif tag == "script" and self._dans_jsonld:
            self._dans_jsonld = False
            self.jsonld.append(self._buffer)

    def handle_data(self, data):
        if self._dans_title:
            self.title += data
        if self._dans_h1 and self.h1:
            self.h1[-1] += data
        if self._dans_jsonld:
            self._buffer += data


def types_jsonld(blocs: list[str]) -> tuple[list[str], int]:
    types, erreurs = [], 0
    for b in blocs:
        try:
            data = json.loads(b)
        except ValueError:
            erreurs += 1
            continue
        pile = [data]
        while pile:
            x = pile.pop()
            if isinstance(x, list):
                pile.extend(x)
            elif isinstance(x, dict):
                t = x.get("@type")
                if isinstance(t, str):
                    types.append(t)
                elif isinstance(t, list):
                    types.extend(str(v) for v in t)
                pile.extend(v for v in x.values() if isinstance(v, (dict, list)))
    return sorted(set(types)), erreurs


def normalise(url: str) -> str:
    s = urlsplit(url)
    return urlunsplit((s.scheme, s.netloc.lower(), s.path or "/", s.query, ""))


def controle_page(rap: Rapport, url: str, html: str, attendue: str | None = None) -> str:
    """Contrôles on-page. Renvoie le title (pour repérer les doublons)."""
    p = _Page()
    p.feed(html)
    nom = urlsplit(url).path or url
    titre = " ".join(p.title.split())
    if not titre:
        rap.ajoute(f"Title {nom}", BLOQUANT, "absent")
    elif len(titre) > 65:
        rap.ajoute(f"Title {nom}", A_CORRIGER, f"{len(titre)} caractères (viser 60 max) : {titre}")
    else:
        rap.ajoute(f"Title {nom}", OK, titre)
    desc = " ".join(p.meta.get("description", "").split())
    if not desc:
        rap.ajoute(f"Meta description {nom}", A_CORRIGER, "absente")
    elif len(desc) > 160:
        rap.ajoute(f"Meta description {nom}", A_CORRIGER, f"{len(desc)} caractères (viser 155 max)")
    else:
        rap.ajoute(f"Meta description {nom}", OK, f"{len(desc)} caractères")
    n_h1 = len(p.h1)
    rap.ajoute(f"H1 {nom}", OK if n_h1 == 1 else A_CORRIGER,
               f"{n_h1} H1" + (f" : {' '.join(p.h1[0].split())[:80]}" if n_h1 else ""))
    robots = p.meta.get("robots", "").lower()
    if "noindex" in robots:
        rap.ajoute(f"Indexation {nom}", BLOQUANT, f"meta robots = {robots}")
    if attendue:
        if not p.canonical:
            rap.ajoute(f"Canonical {nom}", A_CORRIGER, "absente")
        elif normalise(urljoin(url, p.canonical)) != normalise(attendue):
            rap.ajoute(f"Canonical {nom}", BLOQUANT, f"pointe vers {p.canonical}")
        else:
            rap.ajoute(f"Canonical {nom}", OK, "vers elle-même")
    rap.ajoute(f"Langue {nom}", OK if p.lang else A_CORRIGER, p.lang or "attribut lang absent sur <html>")
    if "viewport" not in p.meta:
        rap.ajoute(f"Mobile {nom}", BLOQUANT, "balise viewport absente")
    if "og:image" not in p.meta:
        rap.ajoute(f"Partage {nom}", A_CORRIGER, "og:image absente")
    types, erreurs = types_jsonld(p.jsonld)
    if erreurs:
        rap.ajoute(f"Données structurées {nom}", BLOQUANT, f"{erreurs} bloc(s) JSON-LD illisible(s)")
    rap.ajoute(f"Données structurées {nom}", OK if types else A_CORRIGER,
               ", ".join(types) if types else "aucun JSON-LD")
    return titre


def urls_sitemap(url: str, profondeur: int = 0) -> list[str]:
    rep = lire(url)
    if rep.statut != 200 or not rep.corps:
        return []
    try:
        racine = ElementTree.fromstring(rep.corps.encode("utf-8"))
    except ElementTree.ParseError:
        return []
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    if racine.tag.endswith("sitemapindex") and profondeur < 2:
        out: list[str] = []
        for loc in racine.findall("s:sitemap/s:loc", ns):
            out += urls_sitemap((loc.text or "").strip(), profondeur + 1)
        return out
    return [(loc.text or "").strip() for loc in racine.findall("s:url/s:loc", ns)]


def controle_site(base: str, max_pages: int) -> Rapport:
    s = urlsplit(base if "://" in base else "https://" + base)
    hote, schema = s.netloc.lower(), s.scheme
    rap = Rapport(hote)
    accueil = f"{schema}://{hote}/"

    chaine, rep = suivre(accueil)
    if rep.statut is None:
        rap.ajoute("Accès", NON_VERIFIE, f"site injoignable depuis ce poste ({rep.erreur}) : rien n'est conclu")
        return rap
    final = chaine[-1][0]
    if rep.statut != 200:
        rap.ajoute("Accueil", BLOQUANT, f"{accueil} répond {rep.statut}")
    canon_hote = urlsplit(final).netloc.lower()

    # Variantes d'adresse : http, www / sans www -> une seule 301 vers l'adresse finale.
    autre = canon_hote[4:] if canon_hote.startswith("www.") else "www." + canon_hote
    variantes = (f"http://{canon_hote}/", f"http://{autre}/", f"https://{autre}/") if schema == "https" else ()
    if not variantes:
        rap.ajoute("Variantes http / www", NON_VERIFIE, "site testé en http : contrôle réservé aux sites https")
    for variante in variantes:
        ch, r = suivre(variante)
        if r.statut is None and len(ch) == 1:
            rap.ajoute(f"Variante {variante}", NON_VERIFIE, r.erreur or "injoignable")
            continue
        sauts = [c for _, c in ch[:-1]]
        arrivee = normalise(ch[-1][0])
        if arrivee != normalise(final) or r.statut != 200:
            rap.ajoute(f"Variante {variante}", BLOQUANT, f"finit sur {ch[-1][0]} ({r.statut})")
        elif sauts != [301] and sauts != [308]:
            rap.ajoute(f"Variante {variante}", A_CORRIGER, f"sauts {sauts} (viser une seule 301)")
        else:
            rap.ajoute(f"Variante {variante}", OK, "une seule redirection permanente")

    # robots.txt
    racine = f"{urlsplit(final).scheme}://{canon_hote}"
    rob = lire(racine + "/robots.txt")
    plans: list[str] = []
    if rob.statut != 200:
        rap.ajoute("robots.txt", A_CORRIGER, f"répond {rob.statut}")
    else:
        texte = rob.corps
        bloc_etoile = re.search(r"(?ims)^user-agent:\s*\*\s*$(.*?)(?=^user-agent:|\Z)", texte)
        if bloc_etoile and re.search(r"(?im)^disallow:\s*/\s*$", bloc_etoile.group(1)):
            rap.ajoute("robots.txt", BLOQUANT, "Disallow: / pour tous les robots")
        else:
            rap.ajoute("robots.txt", OK, "n'interdit pas le site")
        plans = re.findall(r"(?im)^sitemap:\s*(\S+)", texte)
        rap.ajoute("robots.txt / sitemap", OK if plans else A_CORRIGER,
                   ", ".join(plans) if plans else "aucune ligne Sitemap:")
    urls: list[str] = []
    for plan in plans or [racine + "/sitemap.xml"]:
        urls += urls_sitemap(plan)
    urls = list(dict.fromkeys(urls))
    if not urls:
        rap.ajoute("Sitemap", BLOQUANT, "illisible ou vide")
        urls = [final]
    else:
        rap.ajoute("Sitemap", OK, f"{len(urls)} URL")
    if len(urls) > max_pages:
        rap.ajoute("Périmètre", NON_VERIFIE, f"{len(urls) - max_pages} URL non contrôlées (--max {max_pages})")

    titres: dict[str, list[str]] = {}
    for u in urls[:max_pages]:
        r = lire(u)
        chemin = urlsplit(u).path or "/"
        if r.statut != 200:
            etat = BLOQUANT
            rap.ajoute(f"Statut {chemin}", etat, f"répond {r.statut}" + (f" vers {r.location}" if r.location else ""))
            continue
        titre = controle_page(rap, u, r.corps, attendue=u)
        titres.setdefault(titre, []).append(chemin)
        # Une seule adresse par page.
        if chemin != "/" and not chemin.endswith((".html", ".htm", ".xml", ".pdf")):
            base_chemin = chemin.rstrip("/")
            for doublon in (base_chemin + ".html", base_chemin + "/index.html"):
                d = lire(racine + doublon, corps=False)
                if d.statut == 200:
                    rap.ajoute(f"Doublon {doublon}", BLOQUANT, f"répond 200 à côté de {chemin} (faire une 301)")
        if chemin == "/":
            d = lire(racine + "/index.html", corps=False)
            if d.statut == 200:
                rap.ajoute("Doublon /index.html", BLOQUANT, "répond 200 à côté de / (faire une 301)")
    for t, chemins in titres.items():
        if t and len(chemins) > 1:
            rap.ajoute("Titres en double", A_CORRIGER, f"« {t} » sur {', '.join(chemins)}")

    rap.ajoute("Page 404", *(_controle_404(racine)))
    return rap


def _controle_404(racine: str) -> tuple[str, str]:
    r = lire(racine + "/page-qui-n-existe-pas-smoko-check", corps=False)
    if r.statut == 404:
        return OK, "une adresse inconnue répond 404"
    if r.statut is None:
        return NON_VERIFIE, r.erreur or "injoignable"
    return A_CORRIGER, f"une adresse inconnue répond {r.statut} (soft 404)"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("site", nargs="?", help="adresse du site (https://...)")
    ap.add_argument("--fichier", help="contrôler une page HTML locale (on-page seulement)")
    ap.add_argument("--max", type=int, default=40, help="nombre maximum de pages du sitemap à contrôler")
    a = ap.parse_args(argv)
    if a.fichier:
        rap = Rapport(a.fichier)
        with open(a.fichier, encoding="utf-8", errors="replace") as f:
            controle_page(rap, a.fichier, f.read())
    elif a.site:
        rap = controle_site(a.site, a.max)
    else:
        ap.error("donner une adresse de site ou --fichier")
        return 2
    print(rap.markdown())
    if any(p.zone == "Accès" and p.etat == NON_VERIFIE for p in rap.points):
        return 2
    return 1 if rap.bloquants() else 0


if __name__ == "__main__":
    sys.exit(main())
