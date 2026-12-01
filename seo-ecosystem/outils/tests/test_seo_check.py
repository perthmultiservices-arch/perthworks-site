"""Test du contrôle technique sur un faux site local avec des défauts posés exprès.

Lancer : python3 -m unittest discover -s seo-ecosystem/outils/tests
"""
import http.server
import os
import sys
import threading
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import seo_check  # noqa: E402


def page(titre, h1=("Titre",), desc="Description utile de la page.", canon=None, extra=""):
    h1s = "".join(f"<h1>{h}</h1>" for h in h1)
    meta = f'<meta name="description" content="{desc}">' if desc else ""
    can = f'<link rel="canonical" href="{canon}">' if canon else ""
    return (
        '<!doctype html><html lang="fr"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{titre}</title>{meta}{can}"
        '<meta property="og:image" content="/partage.jpg">'
        '<script type="application/ld+json">{"@context":"https://schema.org","@type":"HousePainter","name":"Test"}</script>'
        f"</head><body>{h1s}{extra}</body></html>"
    )


class FauxSite(http.server.BaseHTTPRequestHandler):
    base = ""

    def log_message(self, *a):
        pass

    def _envoie(self, code, corps="", type_="text/html; charset=utf-8", location=None):
        self.send_response(code)
        if location:
            self.send_header("Location", location)
        self.send_header("Content-Type", type_)
        self.end_headers()
        self.wfile.write(corps.encode())

    def do_GET(self):
        b, p = self.base, self.path
        routes = {
            "/": lambda: self._envoie(200, page("Accueil test", canon=b + "/")),
            "/index.html": lambda: self._envoie(301, location="/"),
            "/peintre": lambda: self._envoie(200, page("Peintre test", canon=b + "/peintre")),
            # Défaut posé : l'ancienne adresse en .html répond encore 200.
            "/peintre.html": lambda: self._envoie(200, page("Peintre test", canon=b + "/peintre")),
            # Défaut posé : deux H1 et pas de meta description.
            "/placo": lambda: self._envoie(200, page("Placo test", h1=("Un", "Deux"), desc="", canon=b + "/placo")),
            "/placo.html": lambda: self._envoie(301, location="/placo"),
            # Défaut posé : canonical vers l'ancien hébergement.
            "/agences": lambda: self._envoie(200, page("Agences test", canon="https://ancien.netlify.app/agences.html")),
            "/robots.txt": lambda: self._envoie(200, f"User-agent: *\nAllow: /\nSitemap: {b}/sitemap.xml\n", "text/plain"),
            "/sitemap.xml": lambda: self._envoie(200, (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                + "".join(f"<url><loc>{b}{u}</loc></url>" for u in ("/", "/peintre", "/placo", "/agences", "/disparue"))
                + "</urlset>"), "application/xml"),
        }
        routes.get(p, lambda: self._envoie(404, "introuvable"))()


class TestControleSite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FauxSite)
        FauxSite.base = f"http://127.0.0.1:{cls.srv.server_port}"
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.rap = seo_check.controle_site(FauxSite.base, max_pages=40)
        cls.etats = {(p.zone, p.etat) for p in cls.rap.points}

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def test_sitemap_lu(self):
        self.assertIn(("Sitemap", seo_check.OK), self.etats)

    def test_doublon_html_detecte(self):
        self.assertIn(("Doublon /peintre.html", seo_check.BLOQUANT), self.etats)

    def test_redirection_html_acceptee(self):
        self.assertNotIn(("Doublon /placo.html", seo_check.BLOQUANT), self.etats)
        self.assertNotIn(("Doublon /index.html", seo_check.BLOQUANT), self.etats)

    def test_canonical_vers_ancien_hebergement(self):
        self.assertIn(("Canonical /agences", seo_check.BLOQUANT), self.etats)

    def test_h1_et_description(self):
        self.assertIn(("H1 /placo", seo_check.A_CORRIGER), self.etats)
        self.assertIn(("Meta description /placo", seo_check.A_CORRIGER), self.etats)
        self.assertIn(("H1 /peintre", seo_check.OK), self.etats)

    def test_page_du_sitemap_en_404(self):
        self.assertIn(("Statut /disparue", seo_check.BLOQUANT), self.etats)

    def test_vraie_404(self):
        self.assertIn(("Page 404", seo_check.OK), self.etats)

    def test_code_de_sortie(self):
        self.assertGreater(self.rap.bloquants(), 0)


class TestInjoignable(unittest.TestCase):
    def test_rien_n_est_conclu(self):
        rap = seo_check.controle_site("http://127.0.0.1:9", max_pages=5)
        self.assertEqual([(p.zone, p.etat) for p in rap.points], [("Accès", seo_check.NON_VERIFIE)])


if __name__ == "__main__":
    unittest.main()
