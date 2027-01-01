"""plan.py : lecture et résolution du plan de montage de Yoan (skill animations-yoan, monteur de Yoan).

Le plan (`<dossier>-montage/plan-montage.json`) est la timeline du pipeline de Yoan (`moteur/executeur/CONTRAT-TIMELINE.md`,
contrat `timeline/1`), écrite sur la vidéo coupée par couper-silences (words.cut.json, edl.json du même dossier). Ce
module :
  - complète les sous-titres en mode automatique (`"auto": true` : groupes découpés ici, mots dorés et accents forts
    donnés par le plan) ;
  - résout tout avec le validateur du pipeline de Yoan (`moteur/executeur/valider_timeline.py`, copie réglée pour lire
    le dossier de montage et les ancres numérotées « w12 ») ;
  - ajoute les contraintes du moteur de Romain (zooms et caméra), que le validateur d'origine ne connaît pas.
Aucune décision créative ici : un plan impossible est refusé avec la raison.
"""
import json, re, sys
from pathlib import Path

ICI = Path(__file__).resolve().parent
SKILL = ICI.parent
MOTEUR = SKILL / "moteur"
EXE = MOTEUR / "executeur"
sys.path.insert(0, str(EXE))
import valider_timeline as VT  # noqa: E402
from style import STYLE, IPS  # noqa: E402

PLAN = "plan-montage.json"
ST = STYLE["sousTitres"]
PONCT_FIN = (".", "?", "!", "…")
# Découpe des sous-titres : les valeurs de style.json (sousTitres.ligneMax, motsMax, deuxLignes), sinon celles-ci.
LIGNE_MAX = ST.get("ligneMax", 700)      # px : une ligne de sous-titre ; 880 est la limite du bloc
MOTS_MAX = ST.get("motsMax", 6)          # mots par groupe (Inter en minuscules depuis le 2026-11-30 : 4)
DUREE_MAX = 2.2          # s : un groupe ne reste pas plus longtemps à l'écran en se construisant
PAUSE_COUPE = 0.45       # s : une respiration ferme le groupe
PAUSE_DOUCE = 0.25       # s : respiration qui ferme un groupe déjà fourni (3 mots et plus)
DEUX_LIGNES = ST.get("deuxLignes", 14)   # caractères : au-delà, deux lignes équilibrées ; None : seulement si la ligne ne tient pas


class PlanFaux(Exception):
    pass


def dossier_de(chemin):
    p = Path(chemin).expanduser().resolve()
    return p.parent if p.is_file() else p


def mot_relie(w):
    """Le mot à commenter de la ressource reliée au contenu (06/12/2026), ou None. Il est lu dans le dépôt du head of
    content, `$STUDIO_DEPOT/contenus/<slug>/ressource-liee.json`, champ `mot` : c'est le mot que Zernio attend sous le
    post, donc le seul à afficher (le 01/12, « commente DICTER » est parti à l'image alors que la règle attendait DICTEE).
    Le slug est le nom d'un des dossiers qui contiennent le montage (`<médias>/<slug>/face/<nom>-montage`). Sans dépôt,
    sans fichier ou sans `mot` : None (alors le mot que Yoan dit)."""
    import os
    depot = os.environ.get("STUDIO_DEPOT")
    if not depot:
        return None
    contenus = Path(depot).expanduser() / "contenus"
    w = Path(w).resolve()
    for p in [w, *w.parents][:5]:
        f = contenus / p.name / "ressource-liee.json"
        if p.name and f.is_file():
            try:
                mot = json.loads(f.read_text(encoding="utf-8")).get("mot")
            except Exception:
                return None
            return mot.strip() if isinstance(mot, str) and mot.strip() else None
    return None


def appliquer_mot_relie(w, tl):
    """Pose le mot de la ressource reliée sur chaque CTA du plan (le mot écrit dans le plan est gardé dans `mot_dit`, pour
    retrouver le mot à l'oral dans les sous-titres). Rend les avertissements : un par CTA changé, à dire à Yoan en une
    phrase, jamais à lui demander."""
    mot = mot_relie(w)
    if not mot:
        return []
    av = []
    for e in tl.get("elements", []):
        if e.get("type") != "cta":
            continue
        avant = e.get("mot_dit", e.get("mot"))
        if avant != mot:
            e["mot_dit"] = avant
            if str(avant or "").strip().upper() != mot.upper():
                av.append(f"MOT_RELIE : le CTA disait « {avant} », la ressource reliée à ce contenu attend « {mot} » : c'est "
                          f"« {mot} » qui s'affiche (CTA et sous-titres). Dis-le à Yoan en une phrase dans ton message, sans "
                          f"lui poser la question.")
        e["mot"] = mot
    return av


def lire_plan(w):
    f = w / PLAN
    if not f.exists():
        raise PlanFaux(f"PLAN_INTROUVABLE : écris d'abord {f} (skill plan-montage-yoan).")
    try:
        tl = json.loads(f.read_text(encoding="utf-8"))
    except Exception as e:
        raise PlanFaux(f"PLAN_ILLISIBLE : {e}")
    return f, tl


def largeur(texte, taille=None):
    taille = taille or ST["taille"]
    return VT.largeur_sous_titres(texte.replace(" ", ""), taille) + 2 * ST["espace"] * taille * len(texte.split())


def _casse(t):
    """Le texte comme il s'affiche (sousTitres.casse du style : « minuscules », « capitales » ou « texte ») : les largeurs
    se mesurent sur lui, et la page l'écrit tel quel (text-transform de la même casse dans commun.mjs)."""
    c = ST.get("casse", "capitales")
    return t.upper() if c == "capitales" else t.lower() if c == "minuscules" else t


AF = ST["accentFort"]
LARGEUR_FORT = AF["largeurMax"] - 2 * AF["plus"]["marge"]["x"]   # 840 px à 104 px (les « + » de chaque côté)


# ------------------------------------------------------------------------------------------------ zone sûre d'Instagram
ZONE_MJS = EXE / "zone.mjs"


def zone(w, ids=None):
    """Contrôle la zone sûre d'Instagram (style.json « zoneSure », celle de Romain) sur les calques de <w> (ids, ou tous) :
    moteur/executeur/zone.mjs joue chaque calque image par image dans le Chrome du rendu et mesure l'encre de chaque mot.
    Rend { controle, calques, fautes, phrases, boites } ; lève PlanFaux si le contrôle ne peut pas tourner."""
    import subprocess
    r = subprocess.run(["node", str(ZONE_MJS), str(w), *(ids or [])], capture_output=True, text=True)
    ligne = next((l for l in r.stdout.splitlines() if l.startswith("ZONE_JSON ")), None)
    if r.returncode not in (0, 3) or not ligne:
        raise PlanFaux(f"ZONE_NON_CONTROLEE : {(r.stdout + r.stderr).strip()[-600:]}")
    return json.loads(ligne[len("ZONE_JSON "):])


def avis_pilote(sortie):
    """Les avis du pilote des calques (texte ramené dans la zone sûre : taille réduite ou déplacé), à dire tels quels."""
    return [l[5:] for l in sortie.splitlines() if l.startswith("AVIS ")]


# ------------------------------------------------------------------------------------------------ style de la vidéo
def style_video(w):
    """Le style de CETTE vidéo (<w>/style-video.json, clé « style ») appliqué au style de Yoan (moteur/executeur/style.py),
    pour ce processus et les pages qu'il écrit (STYLE_VIDEO). Les réglages de découpe des sous-titres suivent :
    sousTitres.ligneMax (px d'une ligne, 700), sousTitres.motsMax (mots par groupe, 6), sousTitres.deuxLignes
    (caractères au-delà desquels le groupe passe sur deux lignes, 14). Rend le dict appliqué, ou None (rien ne change)."""
    global LIGNE_MAX, MOTS_MAX, DEUX_LIGNES, LARGEUR_FORT
    import style as _style
    try:
        sv = _style.appliquer_style_video(w)
    except ValueError as e:
        raise PlanFaux(str(e))
    if not sv:
        return None
    LIGNE_MAX = ST.get("ligneMax", LIGNE_MAX)
    MOTS_MAX = ST.get("motsMax", MOTS_MAX)
    DEUX_LIGNES = ST.get("deuxLignes", DEUX_LIGNES)
    LARGEUR_FORT = AF["largeurMax"] - 2 * AF["plus"]["marge"]["x"]
    return sv


GLYPHES_PY = """
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
f = TTFont(sys.argv[1]); os2, upm = f["OS/2"], f["head"].unitsPerEm
gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆabcdefghijklmnopqrstuvwxyzàâäçéèêëîïôöùûüÿœæ0123456789'’.,;:!?%€$&-+«»()/@#*"
out = dict(upm=upm, ascent=os2.sTypoAscender, descent=-os2.sTypoDescender, cap=getattr(os2, "sCapHeight", 0) or int(upm * 0.7), chars={})
for ch in chars:
    g = cmap.get(ord(ch))
    if not g: continue
    p = BoundsPen(gs); gs[g].draw(p); b = p.bounds or (0, 0, 0, 0)
    out["chars"][ch] = dict(adv=hmtx[g][0], x0=b[0], y0=b[1], x1=b[2], y1=b[3])
open(sys.argv[2], "w").write(json.dumps(out, ensure_ascii=False))
"""


def glyphes_sous_titres(w):
    """Police des sous-titres autre que Satoshi (style de la vidéo) : sa table de glyphes (largeurs, encre des crochets),
    faite une fois dans <w>/animations-yoan/, posée pour le découpage (VT) et les pages (ENCRE_GLYPHES). Rend son chemin,
    ou None (Satoshi : la table du moteur)."""
    import hashlib, os, subprocess
    import style as _style
    pol = STYLE["polices"].get(ST["police"])
    if not pol:
        raise PlanFaux(f"STYLE_VIDEO_POLICE_INCONNUE sousTitres.police = {ST['police']} (pas dans polices)")
    f = Path(pol["fichier"]) if Path(pol["fichier"]).is_absolute() else _style.fichier(pol["fichier"])
    if f.name.startswith("Satoshi-Black"):
        VT.GLYPHES_SOUS_TITRES = None; os.environ.pop("ENCRE_GLYPHES", None)
        return None
    if not f.exists():
        raise PlanFaux(f"STYLE_VIDEO_POLICE_INTROUVABLE {f}")
    if f.suffix.lower() not in (".ttf", ".otf"):
        raise PlanFaux(f"STYLE_VIDEO_POLICE_FORMAT {f.name} : une police .ttf ou .otf")
    cle = hashlib.sha1(f"{f}{f.stat().st_size}{int(f.stat().st_mtime)}".encode()).hexdigest()[:10]
    out = w / "animations-yoan" / f"glyphes-{cle}.json"; out.parent.mkdir(exist_ok=True)
    if not out.exists():
        r = subprocess.run(["/usr/bin/python3", "-c", GLYPHES_PY, str(f), str(out)], capture_output=True, text=True)
        if r.returncode != 0:
            raise PlanFaux(f"STYLE_VIDEO_POLICE_ILLISIBLE {f.name} : {r.stderr.strip()[-300:]}")
    VT.GLYPHES_SOUS_TITRES = json.loads(out.read_text(encoding="utf-8"))
    os.environ["ENCRE_GLYPHES"] = str(out)
    return out


def _equilibre(mots, bloque, fort=False):
    """Coupe une liste de mots affichés en deux lignes équilibrées (une expression dorée ne se coupe jamais)."""
    best, bk = None, None
    taille, lim = (AF["taille"], LARGEUR_FORT) if fort else (ST["taille"], 860)
    if fort and largeur(" ".join(mots), taille) <= lim: return [" ".join(mots)]
    for k in range(1, len(mots)):
        if k in bloque: continue
        a, b = " ".join(mots[:k]), " ".join(mots[k:])
        la, lb = largeur(a, taille), largeur(b, taille)
        if max(la, lb) > lim: continue
        cout = max(la, lb) + 0.15 * abs(la - lb)
        if best is None or cout < best: best, bk = cout, k
    if bk is None: return [" ".join(mots)]
    return [" ".join(mots[:bk]), " ".join(mots[bk:])]


def _tient(mots):
    """Le groupe tient sur une ligne, ou sur deux lignes de LIGNE_MAX px au plus. Avec deuxLignes à null (une ligne entière
    qui arrive d'un coup, le défaut depuis le 2026-11-30) : sur une ligne seulement ; le groupe se ferme avant."""
    if largeur(" ".join(mots)) <= LIGNE_MAX: return True
    if DEUX_LIGNES is None: return False
    return any(largeur(" ".join(mots[:k])) <= LIGNE_MAX and largeur(" ".join(mots[k:])) <= LIGNE_MAX for k in range(1, len(mots)))


def groupes_auto(voix, joints, dores, forts, titres=()):
    """Découpe une suite de mots de la voix (dicts de l'Ancres du validateur) en groupes de sous-titres au style de Yoan :
    1 ou 2 lignes, coupés où la voix respire (ponctuation, blanc, coupe de montage), lignes équilibrées, un mot ou une
    expression dorée par groupe au plus (donnés par le plan), l'expression d'un accent fort seule dans son groupe."""
    # unités insécables : un mot, ou une expression dorée / un accent fort (indices dans voix)
    ex = {}
    titres = list(titres)
    for (k0, n, sorte, *_) in dores + forts + titres:
        for k in range(k0, k0 + n): ex[k] = (k0, n, sorte)
    G, cur = [], []

    def ferme():
        nonlocal cur
        if cur: G.append(cur); cur = []

    k = 0
    while k < len(voix):
        if k in ex and ex[k][0] == k:
            k0, n, sorte = ex[k]; unite = list(range(k0, k0 + n))
        else:
            unite = [k]; sorte = None
        if sorte == "fort":
            ferme(); G.append(unite); k += len(unite); continue
        titre_ici = sorte == "titre"
        if cur:
            prev = voix[cur[-1]]; nxt = voix[unite[0]]
            pause = nxt["start"] - prev["end"]
            mots_g = [_casse(voix[j]["text"]) for j in cur + unite]
            coupe_entre = any(prev["end"] - 1e-3 <= j <= nxt["start"] + 1e-3 for j in joints)
            trop = (len(cur) + len(unite) > MOTS_MAX or voix[unite[-1]]["end"] - voix[cur[0]]["start"] > DUREE_MAX
                    or not _tient(mots_g))
            fin_phrase = prev["text"].rstrip().endswith(PONCT_FIN)
            virgule = prev["text"].rstrip().endswith((",", ";", ":"))
            deux_dores = sorte in ("dore", "titre") and any(ex.get(j, (None, 0, None))[2] in ("dore", "titre") for j in cur)
            if titre_ici:   # le titre garde les mots d'avant de sa phrase au-dessus de lui (5 au plus, sur une ligne)
                petit = len(cur) > MOTS_MAX + 1 or largeur(" ".join(_casse(voix[j]["text"]) for j in cur)) > LIGNE_MAX
                if deux_dores or fin_phrase or coupe_entre or pause >= PAUSE_COUPE or petit: ferme()
            elif (trop or deux_dores or fin_phrase or coupe_entre or pause >= PAUSE_COUPE or (virgule and len(cur) >= 2)
                    or (pause >= PAUSE_DOUCE and len(cur) >= 3)):
                ferme()
        cur += unite; k += len(unite)
        if titre_ici: ferme()   # le mot en police de titre termine son groupe : les mots d'avant au-dessus, en petit
    ferme()
    out = []
    for g in G:
        mots = [_casse(voix[j]["text"]) for j in g]
        dore = None; opt = {}; bloque = set()
        for (k0, n, sorte, *plus) in dores + forts + titres:
            if k0 in g:
                i0 = g.index(k0); dore = " ".join(mots[i0:i0 + n])
                if sorte == "fort": opt["accent"] = "fort"
                else: bloque = set(range(i0 + 1, i0 + n))
                if sorte == "titre":
                    opt["titre"] = True
                    if plus and plus[0]: opt["emoji"] = plus[0]
        if opt.get("accent") == "fort":   # l'accent fort reste en capitales (Satoshi en grand), quelle que soit la casse
            mots = [m.upper() for m in mots]; dore = dore.upper()
        texte = " ".join(mots)
        deux = len(mots) >= 2 and (largeur(texte) > LIGNE_MAX if DEUX_LIGNES is None else len(texte) > DEUX_LIGNES)
        if opt.get("titre"): deux = False   # le petit texte au-dessus et le titre : la page les pose sur deux lignes
        if opt.get("accent") == "fort" or deux:
            lignes = _equilibre(mots, bloque, fort=opt.get("accent") == "fort")
        else:
            lignes = [texte]
        spec = ["|".join(lignes)]
        if dore: spec.append(dore)
        if opt: spec.append(opt)
        out.append(spec)
    return out


def _ancre_unite(A, x, sorte):
    """« mot#n » / « w12 » (un mot), ou {"a": ancre, "mots": n} (une expression de n mots) -> (indice dans A.mots, n)."""
    if isinstance(x, str): a, n = x, 1
    elif isinstance(x, dict) and "a" in x: a, n = x["a"], int(x.get("mots", 1))
    else: raise VT.Faute(f"sous_titres : {sorte} illisible ({x!r}) : « mot#n », « w12 » ou {{\"a\": ancre, \"mots\": n}}")
    m = A.mot(a)
    if m is None: raise VT.Faute(f"sous_titres : {sorte} « {a} » n'est pas un mot")
    return m["i"], n


def developper_sous_titres(tl, A, res0):
    """Remplace chaque élément sous_titres « auto » par des éléments sous_titres explicites (un par passage entre deux
    moments sans sous-titres : titre du hook, plein écran à mots, CTA)."""
    excl = VT.exclusions_sous_titres(res0) if res0 else []
    elements = []
    for e in tl.get("elements", []):
        if e.get("type") != "sous_titres" or not e.get("auto"):
            elements.append(e); continue
        i0 = A.mot(e["depuis"])["i"] if e.get("depuis") else 0
        i1 = A.mot(e["jusqua"])["i"] if e.get("jusqua") else len(A.mots) - 1
        dores = [(*_ancre_unite(A, x, "doré"), "dore") for x in e.get("dores", [])]
        forts = [(*_ancre_unite(A, x, "accent fort"), "fort") for x in e.get("forts", [])]
        titres = [(*_ancre_unite(A, x, "titre"), "titre", x.get("emoji") if isinstance(x, dict) else None) for x in e.get("titres", [])]
        hors = lambda m: any(d0 - VT.TOL < m["start"] - VT.AV_TEXTE < d1 for d0, d1, _ in excl)
        passage = []

        def pose():
            if not passage: return
            loc = {g["i"]: j for j, g in enumerate(passage)}
            dl = [(loc[k], n, s) for k, n, s in dores if k in loc]
            fl = [(loc[k], n, s) for k, n, s in forts if k in loc]
            tl_ = [(loc[k], n, s, em) for k, n, s, em in titres if k in loc]
            for k, n, s, *_ in dl + fl + tl_:
                if any(k + q not in range(len(passage)) for q in range(n)):
                    raise VT.Faute(f"sous_titres auto : l'expression qui commence à « {passage[k]['text']} » est coupée par un moment sans sous-titres")
            specs = groupes_auto(passage, A.joints, dl, fl, tl_)
            elements.append({"type": "sous_titres", "depuis": f"w{passage[0]['r']}", "groupes": specs, "_auto": True})
            passage.clear()

        for m in A.mots[i0:i1 + 1]:
            if hors(m): pose()
            else: passage.append(m)
        pose()
        parcimonie_dores(A, dores, [x for x in elements if x.get("_auto")])
    return dict(tl, elements=elements)


def _est_dore(spec):
    """Un groupe de sous-titres avec un mot ou une expression dorée (ni accent fort, ni mot en police de titre)."""
    opt = spec[2] if len(spec) > 2 and isinstance(spec[2], dict) else {}
    return len(spec) > 1 and isinstance(spec[1], str) and not opt.get("accent") and not opt.get("titre")


def parcimonie_dores(A, dores, passages):
    """Les mots dorés du plan restent rares (sousTitres.parcimonie du style ; Yoan, 30/12/2026 : « trop de jaune » dans le
    montage libre) : un par phrase au plus, un groupe doré sur N groupes au plus, une expression de M mots au plus, jamais
    deux groupes dorés de suite. Le mot à commenter, posé par la brique des sous-titres, n'entre pas dans le compte.
    Sans réglage « parcimonie » dans le style : rien n'est contrôlé (l'ancien comportement)."""
    import math
    R = ST.get("parcimonie")
    if not R or not dores: return
    mm = R.get("motsMax")
    for k, n, _ in dores:
        if mm and n > mm:
            raise VT.Faute(f"DORES_EXPRESSION_LONGUE : l'expression dorée qui commence à « {A.mots[k]['text']} » fait {n} mots "
                           f"(au plus {mm}) : garde seulement les mots forts")
    pp = R.get("parPhrase")
    if pp:
        phrase, ph = 0, {}
        for i, m in enumerate(A.mots):
            ph[i] = phrase
            if m["text"].rstrip().endswith(PONCT_FIN): phrase += 1
        compte = {}
        for k, n, _ in dores:
            compte.setdefault(ph[k], []).append(A.mots[k]["text"])
        for _, mots in sorted(compte.items()):
            if len(mots) > pp:
                raise VT.Faute(f"DORES_MEME_PHRASE : {len(mots)} mots dorés dans la même phrase ({', '.join(mots)}) : "
                               f"au plus {pp} par phrase, garde le plus fort")
    specs = [g for p in passages for g in p["groupes"]]
    gpd = R.get("groupesParDore")
    if gpd and specs:
        n_dores = sum(1 for g in specs if _est_dore(g))
        maxi = max(1, math.ceil(len(specs) / gpd))
        if n_dores > maxi:
            raise VT.Faute(f"DORES_TROP : {n_dores} groupes dorés sur {len(specs)} groupes de sous-titres (au plus {maxi}, un sur "
                           f"{gpd}) : garde seulement les vrais mots forts")
    if R.get("suiteInterdite"):
        for p in passages:
            gs = p["groupes"]
            for a, b in zip(gs, gs[1:]):
                if _est_dore(a) and _est_dore(b):
                    raise VT.Faute(f"DORES_DE_SUITE : deux groupes dorés de suite (« {a[1]} » puis « {b[1]} ») : "
                                   "espace-les ou garde le plus fort")


def versions_parties(w):
    """Versions d'essai (test d'accroches) : les parties du maître en secondes de la vidéo coupée, {partie: (début, fin)},
    lues dans versions/versions.json (brique versions, reperer) ; None sans ce fichier (montage habituel)."""
    f = Path(w) / "versions" / "versions.json"
    if not f.is_file():
        return None
    try:
        P = json.loads(f.read_text(encoding="utf-8")).get("parties") or {}
        return {p: (x["images"][0] / IPS, x["images"][1] / IPS) for p, x in P.items()} or None
    except Exception as e:
        raise PlanFaux(f"VERSIONS_ILLISIBLE : {f} ({e})")


def resoudre(w, commande=False):
    """Rend (plan résolu, fautes, avertissements, plan développé). Le plan développé est celui qui a été validé (sous-titres
    automatiques écrits en groupes) : il est gardé à côté (`animations-yoan/plan-developpe.json`) pour relecture."""
    f, tl = lire_plan(w)
    av_mot = appliquer_mot_relie(w, tl)   # le mot à commenter vient de la ressource reliée, jamais d'une question
    tl["_fichier"] = str(f)
    tl["_rush"] = ""
    tl["_prep"] = str(w)
    VT.COMMANDE = commande
    VT.ECRAN_PARTAGE = ecran_partage(w)
    VT.YOUTUBE = youtube(w)
    VT.VERSIONS = versions_parties(w)
    for x in ("edl.json", "words.cut.json"):
        if not (w / x).exists(): raise PlanFaux(f"COUPES_INTROUVABLES : {x} manque (couper-silences d'abord).")
    edl = json.loads((w / "edl.json").read_text()); wc = json.loads((w / "words.cut.json").read_text())
    A = VT.Ancres(wc["words"], edl)
    try:
        if any(e.get("type") == "sous_titres" and e.get("auto") for e in tl.get("elements", [])):
            sans = dict(tl, elements=[e for e in tl.get("elements", []) if e.get("type") != "sous_titres"])
            res0, f0, a0 = VT.resoudre(sans)
            if f0: return None, f0, av_mot + a0, tl
            tl = developper_sous_titres(tl, A, res0)
    except VT.Faute as x:
        return None, [str(x)], av_mot, tl
    res, fautes, avert = VT.resoudre(tl)
    avert = av_mot + avert
    if res is not None and not fautes:
        fautes += contraintes_moteur(res)
        if VT.VERSIONS:   # versions d'essai : cinq ouvertures de la liste fermée, différentes, pas celles du reel d'avant
            import ouvertures as OUV
            OUV.regles_versions(res, w, VT.VERSIONS, fautes, avert)
        if VT.ECRAN_PARTAGE:
            f2, a2 = contraintes_ecran_partage(res)
            fautes += f2; avert += a2
    return res, fautes, avert, tl


# ------------------------------------------------------------------------------------------------ vidéo YouTube
def youtube(w):
    """Vidéo YouTube horizontale (format.json, écrit par format.py de la brique rendu) : 1920 x 1080, style décliné
    (clé « youtube » de style.json, appliquée par style_video). Tous les gestes du vertical y sont permis, mis au cadre
    16:9 (2026-12-07) ; seules les coupes peuvent y rester visibles (coupes franches : VT.YOUTUBE dans le validateur)."""
    import style as _style
    try:
        return _style.format_youtube(w)
    except ValueError as e:
        raise PlanFaux(str(e))


# ------------------------------------------------------------------------------------------------ écran partagé
CAMERA_EN_BAS = False   # écran partagé avec la caméra en bas (ecran-partage.json, camera_position « bas »)


def ecran_partage(w):
    """Format écran partagé : sa caméra en haut et son écran en bas, ou l'inverse (brique ecran-partage, ecran-partage.json,
    camera_position)."""
    global CAMERA_EN_BAS
    f = Path(w) / "ecran-partage.json"
    if not f.exists(): return False
    try: CAMERA_EN_BAS = json.loads(f.read_text(encoding="utf-8")).get("camera_position") == "bas"
    except Exception: CAMERA_EN_BAS = False
    return True


def contraintes_ecran_partage(res):
    """Ce que le format écran partagé ne permet pas : un zoom recadrerait aussi l'écran du bas, un demi-écran pousserait
    toute l'image composée. Un geste sur la caméra se pose dans la moitié haute (le bas est son écran)."""
    fautes, avert = [], []
    for r in res["elements"]:
        if r["type"] == "zoom":
            fautes.append(f"{r['_nom']} : pas de zoom en écran partagé (il recadrerait aussi son écran) ; enlève-le")
        elif r["type"] == "demi_ecran":
            fautes.append(f"{r['_nom']} : pas de demi-écran en écran partagé (la moitié basse est déjà son écran) ; enlève-le")
        elif VT.YOUTUBE and (r["type"] in ("hook", "mot_derriere") or (r["type"] == "cta" and r.get("support") == "camera")):
            avert.append(f"{r['_nom']} : en écran partagé YouTube, sa tête est dans la petite vignette du coin : ce geste se "
                         "pose sur son écran, autour de la vignette (un CTA sur le fond ou un plein écran à mots se lit mieux)")
        elif r["type"] == "motion" and r.get("support") == "camera":
            moitie = "basse (y au-dessus de 1020)" if CAMERA_EN_BAS else "haute (y sous 900)"
            avert.append(f"{r['_nom']} : en écran partagé, un geste sur la caméra se pose dans la moitié {moitie}, "
                         "jamais sur son écran")
    return fautes, avert


# ------------------------------------------------------------------------------------------------ moteur de Romain
ZOOM_APRES_COUPE = 0.2                              # zooms.py : ECART_COUPE_ECLAIR
ZOOM_TENU = {"eclair": 0.4, "rapprochement": 1.1}   # zooms.py : TENU_MIN
def contraintes_moteur(res):
    """Ce que le pipeline de Yoan sait faire et que le moteur de Romain (zooms, rendu) ne sait pas : refusé avec la
    raison, pour que le plan reste exécutable et que l'aperçu montre ce qui sera fabriqué."""
    out = []
    J = res["joints"]; D = res["duree"]
    hook = next((r for r in res["elements"] if r["type"] == "hook"), None)
    zs = []
    for r in res["elements"]:
        if r["type"] != "zoom": continue
        t0 = r["a"] + VT.AV_ZOOM   # la brique zooms part du début transcrit du mot
        typ = "eclair" if r["geste"] == "eclair" else "rapprochement"
        avant = max([0.0] + [j for j in J if j <= t0 + 1e-6]); apres = min([j for j in J if j > t0 + 1e-6] + [D])
        if hook and t0 < hook["a"] - VT.TOL:
            out.append(f"{r['_nom']} : zoom pendant le hook (le cadre du hook est fixe jusqu'à sa sortie)")
        if typ == "eclair" and t0 - avant < ZOOM_APRES_COUPE:
            out.append(f"{r['_nom']} : zoom éclair {t0 - avant:.2f} s après une coupe : il se lirait comme un punch-in sur la coupe "
                       f"(au moins {ZOOM_APRES_COUPE} s) ; prends un mot plus loin")
        if apres - t0 < ZOOM_TENU[typ]:
            out.append(f"{r['_nom']} : une coupe arrive {apres - t0:.2f} s après le départ du zoom (il faut {ZOOM_TENU[typ]} s : le zoom "
                       f"tient jusqu'à la coupe suivante) ; prends un mot plus tôt")
        zs.append((t0, min(apres, t0 + 4.0) if apres - t0 <= 4.0 else apres, r["_nom"]))
    zs.sort()
    for (a0, a1, na), (b0, b1, nb) in zip(zs, zs[1:]):
        if b0 < a1 - 1e-3: out.append(f"{na} et {nb} : deux zooms dans le même plan (le premier tient jusqu'à la coupe qui suit)")
    if hook and not hook.get("ouvre"):   # (une ouverture de la liste fermée n'a pas de dézoom d'ouverture)
        if hook["a"] < 1.0: out.append("hook : il sort avant 1 s (le dézoom d'ouverture du moteur dure au moins 1 s)")
    PE = STYLE["pleinEcran"]
    for r in res["elements"]:
        if r["type"] != "plein_ecran": continue
        for l in r["lignes"]:
            t = " ".join(x[0] for x in l)
            lg = VT.largeur_satoshi(t.replace(" ", ""), PE["taille"], PE["interlettrage"]) + 0.25 * PE["taille"] * (len(l) - 1)
            if lg > PE["largeur"]:
                out.append(f"{r['_nom']} : ligne « {t} » trop large pour le plein écran ({lg:.0f} px pour {PE['largeur']}) : "
                           f"coupe-la (11 caractères par ligne environ, comme « LE PROBLÈME »)")
    for r in res["elements"]:
        n = r["_nom"]
        if r["type"] == "suivi":
            out.append(f"{n} : le suivi de tête n'existe pas dans ce moteur (cadre fixe) : retire-le")
        if r["type"] == "broll":
            out.append(f"{n} : le B-roll « dossier » de démonstration n'existe pas ici ; ses plans filmés passent par la brique b-roll")
        if r["type"] == "zoom":
            s = r.get("sortie")
            if r["geste"] == "eclair" and s and s["geste"] != "coupe":
                out.append(f"{n} : sortie « {s['geste']} » : dans ce moteur, un zoom tient jusqu'à la coupe qui le ferme ; "
                           f"écris sortie coupe (sur une coupe de prise @coupeN, ou dans un blanc)")
            if r["geste"] in ("adouci", "lent") and s and s["geste"] in ("dezoom_eclair", "dezoom_lent"):
                out.append(f"{n} : sortie « {s['geste']} » impossible ici : le rapprochement tient jusqu'à la coupe suivante")
    return out
