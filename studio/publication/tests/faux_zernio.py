#!/usr/bin/env python3
"""Faux zernio.py pour les tests du studio : posé dans <dépôt de test>/outils/zernio.py.

Il charge le VRAI outils/zernio.py du head of content (FAUX_ZERNIO_REEL) pour que les sorties de
`verifier` et de `publier` en simulation soient exactement celles du vrai script, mais :
  - il note chaque appel (arguments, ZERNIO_ECRITURE_ROMAIN) dans FAUX_ZERNIO_LOG ;
  - il refuse --envoyer d'office (code 99), avant même de charger le vrai script ;
  - il coupe tout accès réseau (appel, envoi de fichier, urlopen) : code 98, sauf les lectures que le test
    donne lui-même (TikTok : FAUX_ZERNIO_TIKTOK ; sons d'Instagram : FAUX_ZERNIO_SONS) ;
  - il refuse --pousser sur publier (aucun git pendant les tests) : code 97 ; sur verifier, il
    l'enlève (la copie de test n'a rien à aligner) après l'avoir noté.
Le vrai script porte le test d'accroches (mot TEST_ACCROCHES, 19/12/2026) : `essais` en simulation, `essais-releve` et
`essais-verdict` (lectures données par FAUX_ZERNIO_ANALYTICS, --pousser enlevé), `essais-annuler` sans --envoyer.
Le vrai script pose aussi le mot sur les versions d'essai (mot MOT_ESSAIS, 26/12/2026 : `essais --ressource`, `mot-posts`).
"""
import importlib.util
import json
import os
import sys

with open(os.environ["FAUX_ZERNIO_LOG"], "a", encoding="utf-8") as f:
    f.write(json.dumps({"argv": sys.argv[1:], "ecriture": os.environ.get("ZERNIO_ECRITURE_ROMAIN"),
                        "hoc_depot": os.environ.get("HOC_DEPOT")}, ensure_ascii=False) + "\n")

if "--envoyer" in sys.argv:
    print("FAUX_ZERNIO_ENVOYER_INTERDIT")
    sys.exit(99)
if "--pousser" in sys.argv:
    # Test d'accroches : le job relit et pose le verdict avec --pousser ; ici, aucun git, le fichier reste local.
    if sys.argv[1:2] in (["essais-releve"], ["essais-verdict"]):
        sys.argv.remove("--pousser")
    elif sys.argv[1:2] != ["verifier"]:
        print("FAUX_ZERNIO_POUSSER_INTERDIT")
        sys.exit(97)
    # verifier --pousser aligne la copie des scripts sur le dépôt en ligne : pas de git ici, la copie
    # de test est déjà la bonne. (24/12/2026 : retiré une seule fois ; les essais l'avaient déjà enlevé.)
    if "--pousser" in sys.argv:
        sys.argv.remove("--pousser")

spec = importlib.util.spec_from_file_location("zernio_reel", os.environ["FAUX_ZERNIO_REEL"])
z = importlib.util.module_from_spec(spec)
spec.loader.exec_module(z)


def interdit(*a, **k):
    print("FAUX_ZERNIO_RESEAU_INTERDIT")
    sys.exit(98)


z.appel = interdit

# Lot 13 : FAUX_ZERNIO_TIKTOK (fichier JSON {"accounts": [...], "creator": {...}}) donne les deux LECTURES
# TikTok (compte du profil, infos créateur) ; toute autre requête reste interdite.
if os.environ.get("FAUX_ZERNIO_TIKTOK"):
    with open(os.environ["FAUX_ZERNIO_TIKTOK"], encoding="utf-8") as f:
        _tt = json.load(f)

    def lecture_tiktok(methode, chemin, params=None, corps=None, entetes=None):
        if methode == "GET" and chemin == "/v1/accounts":
            return {"accounts": _tt.get("accounts") or []}
        if methode == "GET" and chemin.endswith("/tiktok/creator-info"):
            return _tt.get("creator") or {}
        interdit()

    z.appel = lecture_tiktok

# Sons d'Instagram (10/12/2026) : FAUX_ZERNIO_SONS (fichier JSON {"audio": [InstagramAudioAsset...], "facebook": false})
# donne les deux LECTURES de sons (liste ou recherche, un son) ; "facebook": true imite un compte connecté sans
# Facebook (400 instagram_audio_requires_facebook_login). Toute autre requête reste refusée comme avant.
if os.environ.get("FAUX_ZERNIO_SONS"):
    with open(os.environ["FAUX_ZERNIO_SONS"], encoding="utf-8") as f:
        _sons = json.load(f)
    _avant = z.appel

    def lecture_sons(methode, chemin, params=None, corps=None, entetes=None):
        if methode == "GET" and "/instagram/audio" in chemin:
            if _sons.get("facebook"):
                raise z.ErreurApi(400, {"error": "Instagram audio requires Facebook Login", "code": z.SON_FACEBOOK}, chemin)
            if chemin.endswith("/instagram/audio"):
                q = ((params or {}).get("q") or "").lower()
                return {"audio": [x for x in _sons.get("audio") or [] if not q or q in (x.get("title") or "").lower()]}
            i = chemin.rsplit("/", 1)[-1]
            for x in _sons.get("audio") or []:
                if x.get("audioId") == i:
                    return {"audio": x}
            raise z.ErreurApi(400, {"error": "Audio %s was not found" % i, "code": "invalid_field_value"}, chemin)
        return _avant(methode, chemin, params, corps, entetes)

    z.appel = lecture_sons

# YouTube (11/12/2026) : FAUX_ZERNIO_YOUTUBE (fichier JSON {"accounts": [...]}) donne la LECTURE des chaînes YouTube du
# profil (GET /v1/accounts?platform=youtube) ; toute autre requête reste refusée comme avant.
if os.environ.get("FAUX_ZERNIO_YOUTUBE"):
    with open(os.environ["FAUX_ZERNIO_YOUTUBE"], encoding="utf-8") as f:
        _yt = json.load(f)
    _avant_yt = z.appel

    def lecture_youtube(methode, chemin, params=None, corps=None, entetes=None):
        if methode == "GET" and chemin == "/v1/accounts" and (params or {}).get("platform") == "youtube":
            return {"accounts": _yt.get("accounts") or []}
        return _avant_yt(methode, chemin, params, corps, entetes)

    z.appel = lecture_youtube
# Test d'accroches (19/12/2026) : FAUX_ZERNIO_ANALYTICS (fichier JSON { postId : réponse de GET /v1/analytics?postId= },
# fixtures analytics-essais*.json) donne les LECTURES des essais : leurs chiffres, et leur post (GET /v1/posts/{id}) rendu
# publié à la date de la réponse. Un id absent : le post reste programmé, sans chiffres. Rien d'autre n'est permis.
if os.environ.get("FAUX_ZERNIO_ANALYTICS"):
    with open(os.environ["FAUX_ZERNIO_ANALYTICS"], encoding="utf-8") as f:
        _an = json.load(f)
    _avant_an = z.appel

    def lecture_essais(methode, chemin, params=None, corps=None, entetes=None):
        if methode == "GET" and chemin == "/v1/analytics" and (params or {}).get("postId"):
            x = _an.get(params["postId"])
            if not x:
                raise z.ErreurApi(404, {"error": "absent"}, chemin)
            return x
        if methode == "GET" and chemin.startswith("/v1/posts/"):
            pid = chemin.rsplit("/", 1)[-1]
            x = _an.get(pid)
            if not x:
                return {"post": {"_id": pid, "status": "scheduled", "platforms": [{"platform": "instagram", "status": "pending"}]}}
            return {"post": {"_id": pid, "status": "published", "publishedAt": x.get("publishedAt"),
                             "platforms": [{"platform": "instagram", "status": "published", "publishedAt": x.get("publishedAt"),
                                            "platformPostUrl": x.get("platformPostUrl"), "platformPostId": "1790" + pid[-6:]}]}}
        return _avant_an(methode, chemin, params, corps, entetes)

    z.appel = lecture_essais
z.envoyer_fichier = interdit
z.urllib.request.urlopen = interdit
z.git = interdit
z.main()
