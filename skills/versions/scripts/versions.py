#!/usr/bin/env python3
"""versions.py : les versions d'essai d'un reel (test d'accroches), brique `versions` du monteur de Yoan.

Le monteur monte UN maître (`<nom>-montage/`) qui garde toutes les parties à la suite, dans l'ordre du tournage : a1,
corps, a2 à a5, fin essai, fin normale. Ce script repère les parties, compose un dossier de montage complet par version
(v1 à v5 = accroche + corps + fin essai, n1 à n5 = accroche + corps + fin normale) et fait fabriquer chaque version
entière par `rendu.py`, d'un seul encodage depuis la vidéo d'origine. Contrat : rapports/test-accroches-contrat.md,
sections 2.4 et 2.5 (projet studio-yoan).

  reperer <maître> --brief <versions-brief.json> [--images a1=0-73,corps=73-510,...]
        repère chaque partie dans words.cut.json (ou la pose à la main par --images, formats sans voix) et écrit
        `parties` de versions/versions.json
  reperer --mots <words.json> --brief <...> --source <fichier> --sortie <x.versions-tournees.json>
        même repérage sur la transcription d'un rush (secondes de la source), pour le rangement
  verifier <maître>            aucun élément ne chevauche une frontière de partie
  composer <maître> [--versions v1,n3] [--essais <publications/essais/slug.json>]
        verifier, puis compose les dossiers versions/<id>/ et leurs empreintes (toutes les versions possibles + n1),
        puis l'aperçu de chaque version (versions/<id>/apercu/, tiré de l'aperçu du maître)
  apercus <maître> [--versions v1,n3]
        les aperçus des versions qui ne sont pas à jour (rattrapage, lancé par le studio)
  fabriquer <maître> (--a-refaire | --versions v2,n3) [--fond]
        file des rendus, un à la fois ; --fond : détaché (nouveau groupe de processus, PID noté dans versions.json)
  arreter <maître>             arrête la file par son groupe de processus
  etat <maître> --format json  lecture seule : versions.json + `a_jour` par version

Sorties : lignes d'information, puis `OK ...` (code 0) ou `BLOQUE <CODE> ...` (code 2).
Seul écrivain de versions/versions.json et des dossiers versions/v*/, versions/n*/ (sous verrou versions/.verrou).
Python 3 du système (3.9), ffmpeg ; la fabrication lance skills/rendu/scripts/rendu.py.
"""
import fcntl, hashlib, json, math, os, re, shutil, signal, subprocess, sys, time, unicodedata
from datetime import datetime
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
    ZURICH = ZoneInfo("Europe/Zurich")
except Exception:   # pragma: no cover
    ZURICH = None

ICI = Path(__file__).resolve().parent
SK = ICI.parent.parent                      # le dossier des skills (installés côte à côte)
RENDU = SK / "rendu" / "scripts" / "rendu.py"
FPS, SR = 30, 48000
SPF = SR // FPS                             # échantillons par image (1600)
ALGO = "versions/1"                         # change avec la façon de composer : toutes les empreintes changent
ACCROCHES = ["a1", "a2", "a3", "a4", "a5"]
FINS = ["fin-essai", "fin-normale"]
ORDRE = ["a1", "corps", "a2", "a3", "a4", "a5", "fin-essai", "fin-normale"]
SEUIL = 0.8                                 # part des racines d'une partie retrouvées dans l'ordre : partie complète
COMPOSES = ["edl.json", "filtre.txt", "words.cut.json", "info.json", "format.json", "cadre.json", "ecran-partage.json",
            "style-video.json", "zooms.json", "b-roll.json", "calques.json", "sons.json", "angle.json"]
DERIVES = ["zooms.txt", "zooms-donnees.json", "b-roll.txt", "ouverture.json"]   # écrits par les briques zooms et b-roll
ACTIFS = ("programme", "en_test", "releve", "verdict", "normale_programmee")    # statuts d'un test qui verrouille


class Bloque(Exception):
    def __init__(self, code, phrase=""):
        super().__init__(f"{code} {phrase}".strip()); self.code, self.phrase = code, phrase


def dire(m=""):
    print(m, flush=True)


def maintenant():
    return datetime.now(ZURICH).isoformat(timespec="seconds") if ZURICH else datetime.now().astimezone().isoformat(timespec="seconds")


def lire(p, defaut=None):
    p = Path(p)
    if not p.exists():
        return defaut
    return json.loads(p.read_text(encoding="utf-8-sig"))


def ecrire(p, o, indent=2):
    """JSON UTF-8 indenté, écrit à côté puis renommé (atomique)."""
    p = Path(p)
    tmp = p.with_name(f".{p.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(o, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")
    tmp.replace(p)


def ecrire_texte(p, s):
    p = Path(p)
    tmp = p.with_name(f".{p.name}.{os.getpid()}.tmp")
    tmp.write_text(s, encoding="utf-8")
    tmp.replace(p)


def sha(o):
    if not isinstance(o, (bytes, str)):
        o = json.dumps(o, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    if isinstance(o, str):
        o = o.encode("utf-8")
    return "sha256:" + hashlib.sha256(o).hexdigest()


def sha_fichier(p):
    """Empreinte d'un fichier : son contenu (jusqu'à 8 Mo), sinon taille et date ; None s'il manque."""
    p = Path(p)
    if not p.is_file():
        return None
    st = p.stat()
    if st.st_size <= 8_000_000:
        return hashlib.sha256(p.read_bytes()).hexdigest()
    return f"{st.st_size}:{int(st.st_mtime)}"


def sha_dossier(d, sauf=("calque.json",)):
    """Empreinte du contenu d'un dossier de calque, sans sa fiche (calque.json porte des instants du maître et une date,
    qui changent quand une autre partie bouge)."""
    h = hashlib.sha256()
    d = Path(d)
    if not d.is_dir():
        return None
    for f in sorted(p for p in d.rglob("*") if p.is_file()):
        if f.name in sauf:
            continue
        h.update(str(f.relative_to(d)).encode()); h.update(b"\0"); h.update(f.read_bytes()); h.update(b"\0")
    return h.hexdigest()


# ------------------------------------------------------------------------------------------------ normalisation
# Même règle que racines() de studio/rangement/lib/reconnaitre.mjs (test de parité dans tests/) : minuscules, sans
# accents, sans mots vides, nombres en chiffres, tronqués à 6 lettres.
NOMBRES = {"zero": "0", "deux": "2", "trois": "3", "quatre": "4", "cinq": "5", "six": "6", "sept": "7", "huit": "8",
           "neuf": "9", "dix": "10", "onze": "11", "douze": "12", "treize": "13", "quatorze": "14", "quinze": "15",
           "seize": "16", "vingt": "20", "trente": "30", "quarante": "40", "cinquante": "50", "soixante": "60",
           "cent": "100", "mille": "1000"}
VIDES = set("""a au aux avec ce ces cette cet c ca d dans de des du elle elles en est et etre eu il ils
  j je l la le les leur leurs lui m ma mais me mes moi mon n ne nos notre nous on ou par pas plus pour qu que qui s sa
  se ses si son sont sur t ta te tes toi ton tu un une vos votre vous y es suis ai as avez avons ont fait faire
  bon bien alors donc voila tout tous toute toutes comme quand meme aussi tres trop peu euh hein ben bah oui non
  ici la cela ceci leur dont ou car ni soit ete etait c est quoi""".split())


def racines(texte):
    t = unicodedata.normalize("NFD", str(texte or "").lower())
    t = "".join(c for c in t if not 0x300 <= ord(c) <= 0x36F)
    t = re.sub(r"[’']", " ", t)
    t = re.sub(r"[^a-z0-9]+", " ", t)
    out = []
    for m in t.split():
        m = NOMBRES.get(m, m)
        if m in VIDES:
            continue
        if len(m) < 3 and not m.isdigit():
            continue
        out.append(m[:6])
    return out


# ------------------------------------------------------------------------------------------------ repérage
def jetons(words):
    """Racines de la transcription, chacune avec le numéro de son mot."""
    out = []
    for i, w in enumerate(words):
        for r in racines(w.get("text", "")):
            out.append((r, i))
    return out


def occurrences(J, R):
    """Fenêtres de la transcription qui disent la partie R (liste de racines) : [(premier jeton, dernier jeton, score)],
    score = racines de R retrouvées dans l'ordre / len(R). Pour chaque départ, la fin la plus courte qui atteint le
    meilleur score ; une fenêtre au moins aussi bonne qui part plus tard l'emporte (faux départ juste avant)."""
    n = len(R)
    if not n:
        return []
    marge = max(3, n // 2)
    tetes = set(R[:2])
    out = []
    for s in range(len(J)):
        if J[s][0] not in tetes:
            continue
        prev = [0] * (n + 1)
        best, fin = 0, s
        for e in range(s, min(len(J), s + n + marge)):
            cur = [0] * (n + 1)
            x = J[e][0]
            for k in range(1, n + 1):
                cur[k] = prev[k - 1] + 1 if R[k - 1] == x else max(prev[k], cur[k - 1])
            if cur[n] > best:
                best, fin = cur[n], e
            prev = cur
        out.append((s, fin, best / n))
    return out


def meilleure(J, R, apres=-1, avant=None, prefixe=False):
    """La dernière occurrence complète de R entre les jetons `apres` (exclu) et `avant` (exclu) ; prefixe : la première
    occurrence de ses premières racines (début d'une partie, même dite à moitié)."""
    if prefixe:
        P = R[:min(3, len(R))]
        c = [o for o in occurrences(J, P) if o[2] >= 1.0 and o[0] > apres and (avant is None or o[1] < avant)]
        return min(c, key=lambda o: o[0]) if c else None
    c = [o for o in occurrences(J, R) if o[2] >= SEUIL and o[0] > apres and (avant is None or o[1] < avant)]
    if not c:
        return None
    # la dernière complète gagne ; à fin égale, la plus serrée (départ le plus tard), puis le meilleur score
    return max(c, key=lambda o: (o[1], o[2], o[0]))


def textes_du_brief(brief):
    """{partie: texte} des accroches (a1 = la version v1...) et des deux fins, et le début du corps."""
    liste = brief.get("liste") or []
    t = {}
    for v in liste:
        m = re.fullmatch(r"v([1-5])", str(v.get("id", "")))
        if m:
            t[f"a{m.group(1)}"] = v.get("texte") or ""
    t["fin-essai"] = brief.get("fin_essai") or ""
    t["fin-normale"] = brief.get("fin_normale") or ""
    return t, brief.get("corps_debut") or ""


def reperer_mots(words, brief):
    """Repère les parties dans une transcription : {partie: (premier mot, dernier mot, score)} (mots inclus), absentes
    si introuvables. Règles : le corps commence à son début (corps_debut) ; a1 est la dernière prise complète avant lui ;
    les accroches 2 à 5 et les fins sont cherchées après le début du corps (dernière prise complète) ; le corps finit
    au mot d'avant la première prise (même commencée) d'une partie qui suit."""
    J = jetons(words)
    textes, corps_debut = textes_du_brief(brief)
    Rc = racines(corps_debut)
    oc = [o for o in occurrences(J, Rc) if o[2] >= SEUIL]
    if not Rc or not oc:
        return {}
    # le corps : sa dernière prise complète avant la première fin dite (les fins se tournent toujours après lui)
    fins = [o[0] for p in FINS for o in occurrences(J, racines(textes.get(p, ""))) if o[2] >= SEUIL]
    avant_fins = [o for o in oc if not fins or o[1] < min(fins)]
    c0 = max(avant_fins or oc, key=lambda o: (o[1], o[0]))
    trouve = {}
    for p in ACCROCHES[1:] + FINS:
        R = racines(textes.get(p, ""))
        if not R:
            continue
        o = meilleure(J, R, apres=c0[1])
        if o:
            trouve[p] = o
    R1 = racines(textes.get("a1", ""))
    o1 = meilleure(J, R1, avant=c0[0]) if R1 else None
    if o1:
        trouve["a1"] = o1
    # fin du corps : la première prise (même commencée) d'une partie qui le suit
    debuts = []
    for p in ACCROCHES[1:] + FINS:
        R = racines(textes.get(p, ""))
        if not R:
            continue
        o = meilleure(J, R, apres=c0[1], prefixe=True)
        if o:
            debuts.append(o[0])
        if p in trouve:
            debuts.append(trouve[p][0])
    fin_corps = (min(debuts) - 1) if debuts else len(J) - 1
    if fin_corps < c0[0]:
        return {k: v for k, v in trouve.items()}
    trouve["corps"] = (c0[0], fin_corps, c0[2])
    # jetons -> mots (premier mot, dernier mot), étendus aux petits mots qui ouvrent ou ferment la partie (« Le
    # problème », « La semaine ») : ils n'ont pas de racine mais se disent
    out = {}
    for p, (s, e, sc) in trouve.items():
        texte = corps_debut if p == "corps" else textes.get(p, "")
        i0, i1 = etendre(words, J[s][1], J[e][1], texte, fin_libre=(p == "corps"))
        out[p] = (i0, i1, round(sc, 2))
    return out


def mot_simple(t):
    t = unicodedata.normalize("NFD", str(t or "").lower())
    t = "".join(c for c in t if not 0x300 <= ord(c) <= 0x36F).replace("’", "'")
    return re.sub(r"[^a-z0-9']+", "", t)


def etendre(words, i0, i1, texte, fin_libre=False):
    """Recule le premier mot sur les petits mots du début du texte (sans racine) et avance le dernier sur ceux de sa
    fin, tant qu'ils sont ceux du texte, dans l'ordre."""
    tw = [mot_simple(x) for x in str(texte).split() if mot_simple(x)]
    k = next((j for j, x in enumerate(tw) if racines(x)), len(tw))
    tete = tw[:k]
    while tete and i0 > 0 and not racines(words[i0 - 1].get("text", "")) and mot_simple(words[i0 - 1].get("text")) == tete[-1]:
        i0 -= 1; tete = tete[:-1]
    if not fin_libre:
        k2 = next((j for j, x in enumerate(reversed(tw)) if racines(x)), len(tw))
        queue = tw[len(tw) - k2:] if k2 else []
        while queue and i1 + 1 < len(words) and not racines(words[i1 + 1].get("text", "")) and mot_simple(words[i1 + 1].get("text")) == queue[0]:
            i1 += 1; queue = queue[1:]
    return i0, i1


def cmd_reperer_rush(args):
    words = lire(args["--mots"])["words"]
    brief = lire(args["--brief"])
    trouve = reperer_mots(words, brief)
    parties = {}
    for p in ORDRE:
        if p in trouve:
            i0, i1, sc = trouve[p]
            parties[p] = {"trouvee": True, "debut": round(float(words[i0]["start"]), 3), "fin": round(float(words[i1]["end"]), 3),
                          "score": sc}
        else:
            parties[p] = {"trouvee": False}
    sortie = Path(args["--sortie"])
    ecrire(sortie, {"version": 1, "fichier": Path(args["--source"]).name, "le": maintenant(),
                    "brief_empreinte": brief.get("empreinte"), "parties": parties})
    for p in ORDRE:
        x = parties[p]
        dire(f"PARTIE {p} " + (f"debut={x['debut']} fin={x['fin']} score={x['score']}" if x["trouvee"] else "absente"))
    dire(f"OK trouvees={','.join(p for p in ORDRE if parties[p]['trouvee'])}")


# ------------------------------------------------------------------------------------------------ le maître
class Maitre:
    def __init__(self, chemin):
        self.w = Path(chemin).expanduser().resolve()
        if not (self.w / "info.json").exists() or not (self.w / "edl.json").exists():
            raise Bloque("MAITRE_INCONNU", f"{self.w} n'est pas un dossier de montage coupé (info.json, edl.json)")
        self.V = self.w / "versions"
        self.fichier = self.V / "versions.json"
        self.info = lire(self.w / "info.json")
        self.edl = lire(self.w / "edl.json")
        self.segs = self.edl["segments"]
        self.total = int(self.segs[-1]["outOutF"])
        wc = lire(self.w / "words.cut.json", {"words": []})
        self.wc = wc
        self.words = wc.get("words", [])

    # ---- fichiers
    def video(self):
        """La vidéo d'origine (même règle que video_de de rendu.py)."""
        note = Path(str(self.info.get("video", "")))
        voisine = self.w.parent / note.name
        return voisine if note.name and voisine.is_file() else note

    def nom(self):
        return self.video().stem

    def verrou(self):
        self.V.mkdir(exist_ok=True)
        f = open(self.V / ".verrou", "a+")
        fcntl.flock(f, fcntl.LOCK_EX)
        return f

    def etat(self):
        return lire(self.fichier)

    # ---- parties
    def parties(self):
        e = self.etat()
        if not e or not e.get("parties"):
            raise Bloque("PAS_REPERE", "lance d'abord versions.py reperer")
        return e["parties"]

    def mots_de(self, a, b):
        """Numéros des mots de words.cut.json dont le début tombe dans les images [a, b)."""
        return [i for i, w in enumerate(self.words) if a <= w["start"] * FPS + 1e-6 < b]


def frontiere(M, fin_mot, debut_mot):
    """L'image qui sépare deux parties : un début de morceau de l'edl entre la fin du dernier mot de l'une et le début du
    premier de l'autre (le plus proche du milieu), sinon le milieu."""
    t0, t1 = M.words[fin_mot]["end"] * FPS, M.words[debut_mot]["start"] * FPS
    milieu = (t0 + t1) / 2
    c = [s["outInF"] for s in M.segs if t0 - 1e-6 <= s["outInF"] <= t1 + 1e-6]
    if c:
        return min(c, key=lambda f: abs(f - milieu))
    return int(round(milieu))


def parties_depuis_mots(M, trouve):
    """{partie: (premier mot, dernier mot, score)} -> parties de versions.json (images [début, fin) qui pavent tout le
    maître, mots [premier, dernier])."""
    tri = sorted(trouve.items(), key=lambda kv: kv[1][0])
    bornes = [0]
    for (p, (i0, i1, _)), (q, (j0, j1, _)) in zip(tri, tri[1:]):
        if j0 <= i1:
            raise Bloque("PARTIES_MELEES", f"{p} et {q} se chevauchent dans le texte coupé")
        bornes.append(frontiere(M, i1, j0))
    bornes.append(M.total)
    out = {}
    for k, (p, (i0, i1, sc)) in enumerate(tri):
        a, b = bornes[k], bornes[k + 1]
        mots = M.mots_de(a, b)
        out[p] = {"images": [a, b], "mots": [mots[0], mots[-1]] if mots else [i0, i1], "score": sc}
    return out


def parties_depuis_images(M, spec):
    out = {}
    for morceau in spec.split(","):
        p, _, r = morceau.partition("=")
        p = p.strip()
        if p not in ORDRE:
            raise Bloque("PARTIE_INCONNUE", p)
        a, _, b = r.partition("-")
        a, b = int(a), int(b)
        mots = M.mots_de(a, b)
        out[p] = {"images": [a, b], "mots": [mots[0], mots[-1]] if mots else None, "score": 1.0}
    tri = sorted(out.values(), key=lambda x: x["images"][0])
    if tri[0]["images"][0] != 0 or tri[-1]["images"][1] != M.total or any(x["images"][1] != y["images"][0] for x, y in zip(tri, tri[1:])):
        raise Bloque("IMAGES_FAUSSES", f"les parties doivent paver le maître sans trou (0 à {M.total})")
    return out


def cmd_reperer(M, args):
    brief = lire(args["--brief"])
    if not brief:
        raise Bloque("BRIEF_ILLISIBLE", str(args["--brief"]))
    if args.get("--images"):
        parties = parties_depuis_images(M, args["--images"])
    else:
        trouve = reperer_mots(M.words, brief)
        if "corps" not in trouve:
            raise Bloque("CORPS_INTROUVABLE", "le début du corps n'est pas dans le texte coupé")
        parties = parties_depuis_mots(M, trouve)
    acc = [p for p in ACCROCHES if p in parties]
    manquantes = [p for p in ORDRE if p not in parties]
    for p in ORDRE:
        if p in parties:
            a, b = parties[p]["images"]
            dire(f"PARTIE {p} images={a}-{b} score={parties[p]['score']:.2f}")
    attendues = [f"a{v['id'][1:]}" for v in brief.get("liste") or [] if re.fullmatch(r"v[1-5]", str(v.get("id")))]
    if [p for p in FINS if p not in parties]:
        raise Bloque("FIN_MANQUANTE", ",".join(p for p in FINS if p not in parties))
    if len(acc) < 3:
        raise Bloque("MOINS_DE_3", f"accroches trouvées : {','.join(acc) or 'aucune'} sur {len(attendues)}")
    for p in parties:
        parties[p].pop("score", None)
    with M.verrou():
        e = M.etat() or {"version": 1}
        e.update({"version": 1, "maitre": M.w.name, "brief_empreinte": brief.get("empreinte"), "levier": brief.get("levier")})
        e["parties"] = {p: parties[p] for p in ORDRE if p in parties}
        e["manquantes"] = [p for p in manquantes if p in attendues or p in FINS or p == "corps"]
        e.setdefault("versions", {})
        e.setdefault("fabrication", None)
        try:
            emp = empreintes_parties(M, e["parties"])
            for p, h in emp.items():
                e["parties"][p]["empreinte"] = h
        except Bloque:
            pass   # un élément chevauche encore une frontière : les empreintes viendront avec composer
        ecrire(M.fichier, e)
    dire(f"OK parties={len(parties)} manquantes={','.join(e['manquantes']) or 'aucune'}")


# ------------------------------------------------------------------------------------------------ éléments du maître
DEBORD_SON = 15   # images : la traîne d'un son (sa queue audible) peut passer sur la partie suivante (0,5 s au plus)


def duree_son(f):
    """Durée audible d'un son en images (jusqu'au dernier échantillon à moins de 50 dB sous sa crête) ; 0 si illisible."""
    ff = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
    r = subprocess.run([ff, "-v", "error", "-i", str(f), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        return 0
    import array
    x = array.array("h"); x.frombytes(r.stdout[:len(r.stdout) // 2 * 2])
    crete = max((abs(v) for v in x), default=0)
    if not crete:
        return 0
    seuil = crete * 10 ** (-50 / 20)
    fin = max(i for i, v in enumerate(x) if abs(v) > seuil)
    return math.ceil((fin + 1) / 8000 * FPS - 1e-6)


def fichier_son(M, s):
    f = Path(str(s.get("fichier", "")))
    return f if f.is_absolute() else None


def module_broll():
    import importlib.util
    f = SK / "b-roll" / "scripts" / "b-roll.py"
    spec = importlib.util.spec_from_file_location("brique_b_roll_versions", f)
    B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
    return B


def elements(M):
    """Tout ce qui occupe des images du maître : [(fichier, id, début, fin exclue)]."""
    out = []
    cj = lire(M.w / "calques.json", {"calques": []})
    for c in cj.get("calques", []):
        a = int(c["debut"]); out.append(("calques.json", c["id"], a, a + int(c["images"])))
    zd = lire(M.w / "zooms-donnees.json")
    zj = lire(M.w / "zooms.json", {"zooms": []})
    if zd and zd.get("zooms"):
        for k, z in enumerate(zd["zooms"]):
            out.append(("zooms.json", f"zoom{k + 1}", int(z["f0"]), int(z["f1"])))
    else:
        for k, z in enumerate(zj.get("zooms", [])):
            m = M.words[int(z["mot"])] if 0 <= int(z.get("mot", -1)) < len(M.words) else None
            if m:
                f = int(round(m["start"] * FPS)); out.append(("zooms.json", f"zoom{k + 1}", f, f + 1))
    if (M.w / "b-roll.json").exists():
        try:
            B = module_broll()
            for k, p in enumerate(B.poses_de(M.w)):
                out.append(("b-roll.json", f"b-roll{k + 1}", int(p["i0"]), int(p["i0"]) + int(p["N"])))
        except Exception as e:   # b-roll.json pas posable : la brique b-roll le dira
            dire(f"AVERTISSEMENT b-roll.json pas lisible pour la vérification : {getattr(e, 'message', e)}")
    sj = lire(M.w / "sons.json", {"sons": []})
    for k, s in enumerate(sj.get("sons") or []):
        a = int(s["image"]); f = fichier_son(M, s)
        d = duree_son(f) if f else 1
        out.append(("sons.json", f"son{k + 1}", a, a + max(1, d - DEBORD_SON)))   # rattaché à la partie où il part
    sv = lire(M.w / "style-video.json", {}) or {}
    v = sv.get("voix")
    for k, x in enumerate(v if isinstance(v, list) else ([v] if v else [])):
        a = float(x.get("debut", 0)); b = x.get("fin")
        fa = int(round(a * FPS)); fb = M.total if b is None else int(round(float(b) * FPS))
        if fa <= 0 and fb >= M.total:
            continue   # toute la vidéo : vaut pour toutes les versions
        out.append(("style-video.json", f"voix{k + 1}", fa, fb))
    return out


def partie_de(parties, a, b):
    """La partie qui contient [a, b) entière, ou (p, q) les deux parties de part et d'autre de la première frontière
    traversée."""
    tri = sorted(parties.items(), key=lambda kv: kv[1]["images"][0])
    for p, x in tri:
        x0, x1 = x["images"]
        if x0 <= a < x1:
            if b <= x1:
                return p, None
            q = next((q for q, y in tri if y["images"][0] == x1), None)
            return p, q
    return None, None


def filtre_depuis(segs):
    """filtre.txt reconstruit depuis des morceaux, même écriture que couper-silences (plusieurs morceaux)."""
    n = len(segs)
    L = [f"[0:v]fps={FPS}:round=near,split={n}" + "".join(f"[vi{i}]" for i in range(n)) + ";",
         f"[0:a]aresample={SR},asplit={n}" + "".join(f"[ai{i}]" for i in range(n)) + ";"]
    for i, s in enumerate(segs):
        a, b = s["srcInF"], s["srcOutF"]
        L.append(f"[vi{i}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[v{i}];")
        L.append(f"[ai{i}]atrim=start_sample={a * SPF}:end_sample={b * SPF},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,"
                 f"afade=t=out:st={(b - a) / FPS - 0.012:.6f}:d=0.012[a{i}];")
    L.append("".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[v][a]")
    return "\n".join(L)


def filtre_connu(M):
    """Le filtre du maître est-il celui que l'on sait reconstruire (morceaux de couper-silences) ? Une seule prise
    (un morceau, sans split) se reconstruit aussi : la composition le recoupe en morceaux."""
    f = (M.w / "filtre.txt").read_text(encoding="utf-8-sig").strip()
    if f == filtre_depuis(M.segs).strip():
        return True
    return len(M.segs) == 1 and re.match(r"^\[0:v\]fps=30:round=near,trim=start_frame=\d+:end_frame=\d+,setpts=PTS-STARTPTS\[v\];", f) is not None


def verifier(M, dire_ok=True):
    parties = M.parties()
    if (M.w / "ouverture.json").exists():
        raise Bloque("OUVERTURE", "ouverture.json : en versions d'essai, l'ouverture de chaque accroche est un zoom ordinaire "
                                  "(yoan.py zooms le pose ainsi) ; relance yoan.py zooms puis la brique zooms")
    if not filtre_connu(M):
        raise Bloque("FILTRE", "filtre.txt n'est pas celui que couper-silences écrit (retouché à la main ?) : recompile les coupes")
    for fichier, ident, a, b in elements(M):
        p, q = partie_de(parties, a, b)
        if p is None:
            raise Bloque("CHEVAUCHE", f"{fichier} {ident} hors du maître ({a}-{b})")
        if q is not None:
            raise Bloque("CHEVAUCHE", f"{fichier} {ident} {p}/{q}")
    if dire_ok:
        dire("OK")


# ------------------------------------------------------------------------------------------------ composition
def possibles(e):
    P = e["parties"]
    if "corps" not in P:
        return []
    out = []
    for k in range(1, 6):
        if f"a{k}" in P and "fin-essai" in P:
            out.append(f"v{k}")
    for k in range(1, 6):
        if f"a{k}" in P and "fin-normale" in P:
            out.append(f"n{k}")
    return out


def parties_de_version(vid):
    k = vid[1:]
    return [f"a{k}", "corps", "fin-essai" if vid[0] == "v" else "fin-normale"]


def plan_temps(parties, ids):
    """[(partie, début maître, fin maître, début dans la version)]."""
    out, o = [], 0
    for p in ids:
        a, b = parties[p]["images"]
        out.append((p, a, b, o)); o += b - a
    return out, o


def recale(T, f):
    """Image du maître -> image de la version (None si hors des parties de la version)."""
    for p, a, b, o in T:
        if a <= f < b:
            return f - a + o
    return None


def segments_de(M, a, b):
    """Les morceaux de la vidéo d'origine (images à 30 i/s) montrés dans les images [a, b) du maître."""
    segs = []
    for s in M.segs:
        x0, x1 = max(a, s["outInF"]), min(b, s["outOutF"])
        if x1 > x0:
            segs.append([s["srcInF"] + x0 - s["outInF"], s["srcInF"] + x1 - s["outInF"]])
    return segs


# ------------------------------------------------------------------------------------------------ angles d'ouverture
# Brique `angles` (30/12/2026) : quand les ouvertures des versions se ressemblent trop (même rush, caméra au même
# endroit), l'ouverture d'une accroche peut être refaite sous un autre angle (angles/angles.json du maître, seul
# écrivain : angles.py). Un plan refait ne vaut que pour l'ouverture exacte qui l'a produit (signature : vidéo, morceaux
# coupés, recadrage) ; une accroche recoupée le rend caduc, il n'entre plus dans rien. Sans angles.json, rien ne change.
def signature_ouverture(M, p, parties):
    a, b = parties[p]["images"]
    return sha({"video": [M.video().name, M.info.get("id")], "segments": segments_de(M, a, b), "cadre": lire(M.w / "cadre.json")})


def angle_de(M, p, parties):
    """Le plan refait de l'accroche p ({angle, fichier absolu, images}) s'il vaut pour son ouverture actuelle, sinon None."""
    if not p.startswith("a") or p not in parties:
        return None
    e = (lire(M.w / "angles" / "angles.json", {}) or {}).get("parties", {}).get(p)
    if not e or not e.get("fichier"):
        return None
    f = M.w / e["fichier"]
    a, b = parties[p]["images"]
    if e.get("signature") != signature_ouverture(M, p, parties) or not f.is_file() or int(e.get("images", -1)) != b - a:
        return None
    return {"angle": e.get("angle"), "fichier": str(f), "images": b - a}


def angles_perimes(M, parties):
    """Les accroches dont le plan refait ne vaut plus (accroche recoupée depuis)."""
    notes = (lire(M.w / "angles" / "angles.json", {}) or {}).get("parties", {})
    return [p for p in notes if p in parties and angle_de(M, p, parties) is None]


def partie_contenu(M, p, parties, cache):
    """Tout ce qui tombe dans la partie p, en temps relatifs à son début : la matière de son empreinte."""
    a, b = parties[p]["images"]
    segs = segments_de(M, a, b)
    idx = M.mots_de(a, b)
    mots = [[M.words[i]["text"], round(M.words[i]["start"] - a / FPS, 3), round(M.words[i]["end"] - a / FPS, 3)] for i in idx]
    base_mot = idx[0] if idx else 0
    cal = []
    for c in lire(M.w / "calques.json", {"calques": []}).get("calques", []):
        d = int(c["debut"])
        if a <= d < b:
            cle = c["dossier"]
            if cle not in cache:
                cache[cle] = sha_dossier(M.w / c["dossier"])
            plan = c.get("plan") or {}
            dec = {k: sha_fichier(M.w / v) or sha_fichier(M.w / c["dossier"] / v) for k, v in plan.items() if k.startswith("decalage")}
            cal.append({"source": c.get("source"), "couche": c.get("couche"), "ordre": c.get("ordre"), "debut": d - a,
                        "images": c["images"], "plan": {k: v for k, v in plan.items() if not k.startswith("decalage")}, "decalage": dec,
                        "contenu": cache[cle], "masques": [[m.get("debut", 0) - a, m.get("images")] for m in c.get("masques") or []]})
    cal.sort(key=lambda x: json.dumps(x, sort_keys=True))
    zo = []
    for z in lire(M.w / "zooms.json", {"zooms": []}).get("zooms", []):
        if int(z["mot"]) in idx:
            zz = {k: v for k, v in z.items() if k != "pourquoi"}
            zz["mot"] = int(z["mot"]) - base_mot
            if zz.get("fin") is not None:
                zz["fin"] = int(zz["fin"]) - base_mot
            zo.append(zz)
    br = []
    for x in (lire(M.w / "b-roll.json", {}) or {}).get("brolls", []):
        if int(x.get("debut", -1)) in idx:
            xx = {k: v for k, v in x.items() if k != "pourquoi"}
            xx["debut"] = int(x["debut"]) - base_mot
            if xx.get("fin") is not None:
                xx["fin"] = int(xx["fin"]) - base_mot
            xx["_fichier"] = sha_fichier(x.get("fichier", "")) if x.get("fichier") else None
            br.append(xx)
    so = []
    for s in (lire(M.w / "sons.json", {}) or {}).get("sons") or []:
        i = int(s["image"])
        if a <= i < b:
            f = fichier_son(M, s)
            so.append({"fichier": sha_fichier(f) if f else s.get("fichier"), "image": i - a, "niveau": s.get("niveau"), "geste": s.get("geste")})
    vx = []
    sv = lire(M.w / "style-video.json", {}) or {}
    v = sv.get("voix")
    for x in (v if isinstance(v, list) else ([v] if v else [])):
        fa = int(round(float(x.get("debut", 0)) * FPS))
        if a <= fa < b and not (fa <= 0 and x.get("fin") is None):
            vx.append({k: (round(float(x[k]) - a / FPS, 3) if k in ("debut", "fin") and x.get(k) is not None else x[k])
                       for k in x if k != "pourquoi"})
    out = {"segments": segs, "mots": mots, "calques": cal, "zooms": zo, "b-roll": br, "sons": so, "voix": vx}
    ang = angle_de(M, p, parties)
    if ang:   # seulement quand un plan refait vaut : sans lui, l'empreinte reste celle d'avant
        out["angle"] = {"angle": ang["angle"], "fichier": sha_fichier(ang["fichier"])}
    return out


def empreintes_parties(M, parties):
    cache = {}
    return {p: sha(partie_contenu(M, p, parties, cache)) for p in parties}


def ambiance(M):
    sj = lire(M.w / "sons.json", {}) or {}
    m = sj.get("musique")
    if not m:
        return None
    a = m.get("ambiance")
    return {"ambiance": a, "fichier": None if isinstance(a, str) and not str(a).startswith("fixture") else sha_fichier(Path(str(m.get("fichier"))) if Path(str(m.get("fichier"))).is_absolute() else M.w / str(m.get("fichier"))), "gain_db": m.get("gain_db", 0)}


def communs(M):
    """Réglages qui valent pour toutes les versions."""
    sv = lire(M.w / "style-video.json", {}) or {}
    v = sv.get("voix")
    tout = [x for x in (v if isinstance(v, list) else ([v] if v else [])) if float(x.get("debut", 0)) <= 0 and x.get("fin") is None]
    vid = M.video()
    st = vid.stat() if vid.exists() else None
    info = {k: v for k, v in M.info.items() if k not in ("video", "id")}
    return {"algo": ALGO, "style": {k: v for k, v in sv.items() if k not in ("pourquoi", "voix")},
            "voix_toute": [{k: x[k] for k in x if k != "pourquoi"} for x in tout],
            "format": lire(M.w / "format.json"), "cadre": lire(M.w / "cadre.json"), "ecran": lire(M.w / "ecran-partage.json"),
            "video": [str(vid), st.st_size if st else None, int(st.st_mtime) if st else None], "info": info,
            "musique": ambiance(M), "couches": couches_maitre(M)}


def couches_maitre(M):
    """Les couches que le rendu pose : celles de l'aperçu du maître (ce que Yoan a vu), sinon tout ce qui est préparé."""
    a = lire(M.w / "apercu" / "apercu.json")
    if a and a.get("couches"):
        return list(a["couches"])
    c = ["coupes"]
    if (M.w / "zooms.txt").exists() or (M.w / "zooms.json").exists():
        c.append("zooms")
    if (M.w / "b-roll.txt").exists() or (M.w / "b-roll.json").exists():
        c.append("b-roll")
    srcs = {x.get("source") for x in lire(M.w / "calques.json", {"calques": []}).get("calques", [])}
    c += [s for s in ("animations", "sous-titres") if s in srcs]
    if (M.w / "sons.json").exists():
        c.append("sons")
    return c


def empreinte_version(emp_parties, ids, com):
    return sha({"parties": [[p, emp_parties[p]] for p in ids], "communs": com})


def composer_version(M, e, vid, emp_parties, com, nom):
    """Écrit versions/<vid>/ (dossier de montage complet, recalé sur la version). Renvoie (empreinte, images)."""
    parties = e["parties"]
    ids = parties_de_version(vid)
    T, total = plan_temps(parties, ids)
    D = M.V / vid
    D.mkdir(parents=True, exist_ok=True)
    # coupes : morceaux de l'edl dans les parties, recalés et renumérotés
    segs = []
    sw = lire(M.w / "words.json", {"words": []}) or {"words": []}
    for p, a, b, o in T:
        for s in M.segs:
            x0, x1 = max(a, s["outInF"]), min(b, s["outOutF"])
            if x1 <= x0:
                continue
            si, so_ = s["srcInF"] + x0 - s["outInF"], s["srcInF"] + x1 - s["outInF"]
            oi, oo = x0 - a + o, x1 - a + o
            if (x0, x1) == (s["outInF"], s["outOutF"]):
                mots = s.get("words")
            else:
                ii = [i for i, w in enumerate(sw["words"]) if si <= w["start"] * FPS < so_]
                mots = [ii[0], ii[-1]] if ii else []
            segs.append({"i": len(segs), "srcInF": si, "srcOutF": so_, "outInF": oi, "outOutF": oo, "srcIn": round(si / FPS, 6),
                         "srcOut": round(so_ / FPS, 6), "outIn": round(oi / FPS, 6), "outOut": round(oo / FPS, 6), "words": mots,
                         "contiguous_prev": bool(segs) and segs[-1]["srcOutF"] == si})
    # mots : ceux des parties, recalés ; table ancien numéro -> nouveau
    carte, mots = {}, []
    for p, a, b, o in T:
        for i in M.mots_de(a, b):
            w = dict(M.words[i]); d = (o - a) / FPS
            w["start"] = round(w["start"] + d, 3); w["end"] = round(w["end"] + d, 3)
            carte[i] = len(mots); mots.append(w)
    texte = " ".join(w["text"] for w in mots if str(w.get("text", "")).strip())
    st = M.edl.get("stats", {})
    edl = {"fps": FPS, "segments": segs, "joints_out_s": [s["outIn"] for s in segs[1:]],
           "stats": {"segments": len(segs), "kept_words": len(mots), "total_words": st.get("total_words"), "out_frames": total,
                     "out_duration_s": round(total / FPS, 3), "warnings": []},
           "version_de": {"maitre": M.w.name, "version": vid, "parties": [[p, a, b, o] for p, a, b, o in T]}}
    ecrire(D / "edl.json", edl)
    ecrire_texte(D / "filtre.txt", filtre_depuis(segs))
    ecrire(D / "words.cut.json", {**{k: v for k, v in M.wc.items() if k not in ("words", "text")}, "text": texte, "words": mots}, indent=None)
    info = dict(M.info); info["video"] = str(M.video())
    ecrire(D / "info.json", info)
    ang = angle_de(M, ids[0], parties)   # l'ouverture refaite sous un autre angle (brique angles), posée par rendu.py
    if ang:
        ecrire(D / "angle.json", {"partie": ids[0], **ang})
    else:
        (D / "angle.json").unlink(missing_ok=True)
    for f in ("format.json", "cadre.json", "ecran-partage.json"):
        if (M.w / f).exists():
            shutil.copyfile(M.w / f, D / f)
        else:
            (D / f).unlink(missing_ok=True)
    # style-video.json : passages de voix recalés
    sv = lire(M.w / "style-video.json")
    if sv is not None:
        v = sv.get("voix")
        if v:
            nv = []
            for x in (v if isinstance(v, list) else [v]):
                fa = int(round(float(x.get("debut", 0)) * FPS))
                if fa <= 0 and x.get("fin") is None:
                    nv.append(x); continue
                r = recale(T, fa)
                if r is None:
                    continue
                y = dict(x); y["debut"] = round(r / FPS, 3)
                if x.get("fin") is not None:
                    y["fin"] = round((r + int(round(float(x["fin"]) * FPS)) - fa) / FPS, 3)
                nv.append(y)
            sv = dict(sv)
            if nv:
                sv["voix"] = nv
            else:
                sv.pop("voix", None)
        ecrire(D / "style-video.json", sv)
    else:
        (D / "style-video.json").unlink(missing_ok=True)
    # calques : ceux des parties, recalés ; le dossier pointe sur les calques du maître (lien, rien n'est recopié)
    cj = lire(M.w / "calques.json")
    gardes = set()
    if cj is not None:
        cal = []
        for c in cj.get("calques", []):
            r = recale(T, int(c["debut"]))
            if r is None:
                continue
            c = dict(c); c["debut"] = r; gardes.add(c["id"])
            cal.append(c)
        for c in cal:
            if c.get("masques"):
                c["masques"] = [dict(m, debut=recale(T, int(m["debut"]))) for m in c["masques"] if m.get("id") in gardes and recale(T, int(m["debut"])) is not None]
        ecrire(D / "calques.json", {**{k: v for k, v in cj.items() if k != "calques"}, "calques": cal})
    else:
        (D / "calques.json").unlink(missing_ok=True)
    for lien in ("calques", "sons"):
        l = D / lien
        if l.is_symlink() or l.exists():
            if l.is_symlink():
                l.unlink()
            else:
                shutil.rmtree(l)
        if (M.w / lien).exists():
            l.symlink_to(Path("..") / ".." / lien)
    # zooms et b-roll : données recalées, la couche refaite par leur brique (jamais écrite à la main)
    zj = lire(M.w / "zooms.json")
    nz = []
    if zj is not None:
        for z in zj.get("zooms", []):
            if int(z["mot"]) not in carte:
                continue
            z = dict(z); z["mot"] = carte[int(z["mot"])]
            if z.get("fin") is not None:
                if int(z["fin"]) in carte:
                    z["fin"] = carte[int(z["fin"])]
                else:
                    z.pop("fin")
            nz.append(z)
    for f in DERIVES:
        (D / f).unlink(missing_ok=True)
    shutil.rmtree(D / "zooms-apercu", ignore_errors=True)
    if nz:
        ecrire(D / "zooms.json", {**{k: v for k, v in zj.items() if k != "zooms"}, "zooms": nz})
    else:
        (D / "zooms.json").unlink(missing_ok=True)
    bj = lire(M.w / "b-roll.json")
    nb = []
    if bj is not None:
        for x in bj.get("brolls", []):
            if int(x.get("debut", -1)) not in carte:
                continue
            x = dict(x); x["debut"] = carte[int(x["debut"])]
            if x.get("fin") is not None:
                x["fin"] = carte.get(int(x["fin"]), x["debut"])
            nb.append(x)
    if nb:
        ecrire(D / "b-roll.json", {**{k: v for k, v in bj.items() if k != "brolls"}, "brolls": nb})
    else:
        (D / "b-roll.json").unlink(missing_ok=True)
    # sons : recalés ; la musique est reposée sur toute la version (préparée à la fabrication, pour sa durée)
    sj = lire(M.w / "sons.json")
    if sj is not None:
        ns = []
        for s in sj.get("sons") or []:
            r = recale(T, int(s["image"]))
            if r is not None:
                ns.append(dict(s, image=r))
        mu = sj.get("musique")
        nm = None
        if mu:
            src = Path(str(mu.get("fichier", "")))
            src = src if src.is_absolute() else M.w / src
            nm = {"fichier": "musique.wav", "ambiance": mu.get("ambiance"), "source": str(src), "gain_db": mu.get("gain_db", 0)}
        ecrire(D / "sons.json", {**{k: v for k, v in sj.items() if k not in ("sons", "musique")}, "sons": ns, "musique": nm})
    else:
        (D / "sons.json").unlink(missing_ok=True)
    (D / "musique.wav").unlink(missing_ok=True)
    (D / "musique.json").unlink(missing_ok=True)
    env = dict(os.environ)
    if nz:
        brique(["python3", str(SK / "zooms" / "scripts" / "zooms.py"), "preparer", str(D)], "zooms", env)
    if nb:
        brique(["python3", str(SK / "b-roll" / "scripts" / "b-roll.py"), "preparer", str(D)], "b-roll", env)
    return total


def brique(cmd, nom, env):
    r = subprocess.run(cmd, capture_output=True, text=True, env=env, timeout=900)
    if r.returncode != 0:
        derniere = [l for l in (r.stdout + "\n" + r.stderr).splitlines() if l.strip()][-1:] or ["?"]
        raise Bloque("BRIQUE", f"{nom} : {derniere[0]}")


def sceau(D):
    """Empreinte de chaque fichier composé du dossier d'une version (ce que la fabrication lira)."""
    return {f: sha_fichier(D / f) for f in COMPOSES + DERIVES if (D / f).is_file()}


def intact(D, h):
    """Le dossier de la version est-il tel que composé pour cette empreinte (rien de retouché ni de perdu) ?"""
    c = lire(D / ".composee", {}) or {}
    return c.get("empreinte") == h and c.get("fichiers") == sceau(D)


def verrouillees(M, args):
    """Versions programmées (test d'accroches en cours) : publications/essais/<slug>.json du dépôt du head of content
    ($STUDIO_DEPOT, slug = un des dossiers qui contiennent le maître), ou --essais."""
    f = args.get("--essais")
    if not f:
        depot = os.environ.get("STUDIO_DEPOT")
        if not depot:
            return set()
        for p in [M.w, *M.w.parents][:5]:
            c = Path(depot).expanduser() / "publications" / "essais" / f"{p.name}.json"
            if p.name and c.is_file():
                f = c; break
    t = lire(f) if f else None
    if not t or t.get("statut") not in ACTIFS:
        return set()
    out = {v["id"] for v in t.get("versions", []) if v.get("statut") in ("programmé", "publié")}
    n = (t.get("normale") or {})
    if n.get("zernio_post") and n.get("version"):
        out.add(n["version"])
    return out


def chemin_video(M, e, vid):
    """La vidéo d'une version, relative au maître : essais dans leur dossier, normales à côté du rush (nom habituel)."""
    v = (e.get("versions") or {}).get(vid, {})
    if v.get("video"):
        return v["video"]
    nom = M.nom()
    if vid[0] == "v":
        return f"versions/{vid}/{nom}-{vid}.mp4"
    if vid == "n1":
        return f"../{nom}-monte.mp4"
    pris = {x.get("video") for x in (e.get("versions") or {}).values()}
    k = 2
    while f"../{nom}-monte-{k}.mp4" in pris or (M.w.parent / f"{nom}-monte-{k}.mp4").exists():
        k += 1
    return f"../{nom}-monte-{k}.mp4"


def cmd_composer(M, args):
    with M.verrou():
        e = M.etat()
        if not e or not e.get("parties"):
            raise Bloque("PAS_REPERE", "lance d'abord versions.py reperer")
        if vivant(e.get("fabrication")):
            raise Bloque("OCCUPE", "une fabrication tourne : attends sa fin ou arrête-la")
        verifier(M, dire_ok=False)
        tout = possibles(e)
        if args.get("--versions"):
            voulues = [x.strip() for x in args["--versions"].split(",") if x.strip()]
            for x in voulues:
                if x not in tout:
                    raise Bloque("VERSION_IMPOSSIBLE", x)
        else:
            voulues = [x for x in tout if x[0] == "v"] + (["n1"] if "n1" in tout else [x for x in tout if x[0] == "n"][:1])
            voulues += [x for x in (e.get("versions") or {}) if x in tout and x not in voulues]   # nK déjà là : tenue à jour
        emp = empreintes_parties(M, e["parties"])
        com = communs(M)
        bloquees = verrouillees(M, args)
        cibles = {}
        for vid in voulues:
            ids = parties_de_version(vid)
            h = empreinte_version(emp, ids, com)
            ancien = (e.get("versions") or {}).get(vid)
            if vid in bloquees and ancien and ancien.get("empreinte") != h:
                raise Bloque("PROGRAMMEE", f"{vid} (le reel d'essai est programmé : annule-le pour changer cette version)")
            cibles[vid] = h
        for p, h in emp.items():
            e["parties"][p]["empreinte"] = h
        for p in angles_perimes(M, e["parties"]):
            dire(f"AVERTISSEMENT ANGLE {p} PERIME l'ouverture a changé depuis le plan refait : relance angles.py regenerer")
        e.setdefault("versions", {})
        n_change = 0
        for vid in voulues:
            h = cibles[vid]
            ancien = e["versions"].get(vid) or {}
            D = M.V / vid
            change = ancien.get("empreinte") != h or not intact(D, h)
            if change:
                images = composer_version(M, e, vid, emp, com, M.nom())
                ecrire(D / ".composee", {"empreinte": h, "fichiers": sceau(D)})
                n_change += 1
            else:
                images = ancien.get("images")
            fab = ancien.get("fabrication") or {"etat": "a_faire", "empreinte": None, "le": None, "duree_s": None, "erreur": None}
            e["versions"][vid] = {"parties": parties_de_version(vid), "images": images, "empreinte": h,
                                  "composee_le": maintenant() if change or not ancien.get("composee_le") else ancien["composee_le"],
                                  "video": chemin_video(M, e, vid), "fabrication": fab}
            dire(f"COMPOSEE {vid} empreinte={h} changee={'oui' if change else 'non'}")
        e["versions"] = {k: e["versions"][k] for k in ordre_versions(e["versions"])}
        e.setdefault("fabrication", None)
        ecrire(M.fichier, e)
    faire_apercus(M, voulues)   # l'aperçu de chaque version touchée (ou pas encore à jour) ; n'empêche jamais le vert
    dire(f"OK composees={len(voulues)} changees={n_change}")


def ordre_versions(ids):
    return sorted(ids, key=lambda x: (x[0] != "v", int(x[1:])))


# ------------------------------------------------------------------------------------------------ fabrication
def vivant(fab):
    """La file notée tourne-t-elle encore ? (PID vivant et c'est bien versions.py)"""
    if not fab or not fab.get("pid"):
        return False
    pid = int(fab["pid"])
    try:
        os.kill(pid, 0)
    except (ProcessLookupError, PermissionError):
        return False
    r = subprocess.run(["ps", "-o", "command=", "-p", str(pid)], capture_output=True, text=True)
    return "versions.py" in r.stdout


def a_jour(v):
    f = v.get("fabrication") or {}
    return f.get("etat") == "faite" and f.get("empreinte") == v.get("empreinte")


def cmd_etat(M, args):
    e = M.etat()
    if not e:
        print(json.dumps(None)); return
    fab = e.get("fabrication")
    if fab and not vivant(fab):
        fab = None
        for v in (e.get("versions") or {}).values():   # file morte en route : ce qui attendait est de nouveau à faire
            f = v.get("fabrication") or {}
            if f.get("etat") in ("en_file", "en_cours"):
                v["fabrication"] = dict(f, etat="a_faire")
    e["fabrication"] = fab
    for v in (e.get("versions") or {}).values():
        v["a_jour"] = a_jour(v)
    print(json.dumps(e, ensure_ascii=False, indent=2))


def cmd_fabriquer(M, args):
    with M.verrou():
        e = M.etat()
        if not e or not e.get("versions"):
            raise Bloque("PAS_COMPOSE", "lance d'abord versions.py composer")
        if vivant(e.get("fabrication")):
            raise Bloque("OCCUPE", "une file tourne déjà")
        V = e["versions"]
        if args.get("--versions"):
            file = [x.strip() for x in args["--versions"].split(",") if x.strip()]
            for x in file:
                if x not in V:
                    raise Bloque("VERSION_INCONNUE", f"{x} (pas composée)")
            file = ordre_versions(file)
        elif args.get("--a-refaire"):
            file = [x for x in ordre_versions(V) if not a_jour(V[x])]
        else:
            raise Bloque("USAGE", "fabriquer <maître> (--a-refaire | --versions v2,n3) [--fond]")
        dire(f"FILE {','.join(file) or 'vide'}")
        if not file:
            e["fabrication"] = None; ecrire(M.fichier, e)
            dire("OK rien à fabriquer"); return
        for x in file:
            V[x]["fabrication"] = dict(V[x].get("fabrication") or {}, etat="en_file")
        if args.get("--fond"):
            log = open(M.V / "fabrication.log", "a")
            p = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "_travail", str(M.w), "--versions", ",".join(file)],
                                 start_new_session=True, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, close_fds=True,
                                 cwd=str(M.w))
            e["fabrication"] = {"pid": p.pid, "groupe": p.pid, "depuis": maintenant(), "file": file}
            ecrire(M.fichier, e)
            dire(f"OK pid={p.pid}")
            return
        e["fabrication"] = {"pid": os.getpid(), "groupe": os.getpgrp(), "depuis": maintenant(), "file": file}
        ecrire(M.fichier, e)
    travail(M, file)
    e = M.etat()
    ko = [x for x in file if (e["versions"].get(x, {}).get("fabrication") or {}).get("etat") != "faite"]
    dire(f"OK faites={len(file) - len(ko)}" + (f" erreurs={','.join(ko)}" if ko else ""))


ENFANT = {"p": None}


def _arret(sig, _f):
    p = ENFANT["p"]
    if p and p.poll() is None:
        try:
            os.killpg(p.pid, signal.SIGTERM)   # rendu.py mène son propre groupe (il arrête HyperFrames et son navigateur)
        except OSError:
            pass
        try:
            p.wait(timeout=20)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except OSError:
                pass
    raise SystemExit(143)


def maj(M, vid, **champs):
    with M.verrou():
        e = M.etat()
        v = e["versions"].get(vid)
        if v is not None:
            v["fabrication"] = dict(v.get("fabrication") or {}, **champs)
        f = e.get("fabrication")
        if f and champs.get("etat") in ("faite", "erreur") and vid in (f.get("file") or []):
            f["file"] = [x for x in f["file"] if x != vid]
        ecrire(M.fichier, e)
        return e


def travail(M, file):
    """La file : un rendu à la fois, l'état écrit avant et après chaque rendu."""
    signal.signal(signal.SIGTERM, _arret)
    signal.signal(signal.SIGHUP, _arret)
    try:
        for vid in file:
            with M.verrou():
                e = M.etat()
                v = (e.get("versions") or {}).get(vid)
                if v is None:
                    continue
                h = v["empreinte"]
                v["fabrication"] = dict(v.get("fabrication") or {}, etat="en_cours", erreur=None)
                ecrire(M.fichier, e)
            t0 = time.time()
            try:
                sortie = fabriquer_une(M, e, vid)
                maj(M, vid, etat="faite", empreinte=h, le=maintenant(), duree_s=round(time.time() - t0), erreur=None)
                dire(f"FAITE {vid} en {time.time() - t0:.0f} s : {sortie}")
            except Bloque as b:
                maj(M, vid, etat="erreur", empreinte=None, le=maintenant(), duree_s=round(time.time() - t0), erreur=f"{b.code} {b.phrase}".strip())
                dire(f"ERREUR {vid} {b.code} {b.phrase}")
    finally:
        with M.verrou():
            e = M.etat()
            f = e.get("fabrication") or {}
            if f.get("pid") in (os.getpid(), None):
                for v in e.get("versions", {}).values():
                    x = v.get("fabrication") or {}
                    if x.get("etat") in ("en_file", "en_cours"):
                        v["fabrication"] = dict(x, etat="a_faire")
                e["fabrication"] = None
                ecrire(M.fichier, e)


def couches_version(D, com):
    c = list(com.get("couches") or ["coupes"])
    srcs = {x.get("source") for x in (lire(D / "calques.json", {"calques": []}) or {"calques": []}).get("calques", [])}
    out = []
    for x in c:
        if x == "zooms" and not (D / "zooms.txt").exists(): continue
        if x == "b-roll" and not (D / "b-roll.txt").exists(): continue
        if x in ("animations", "sous-titres") and x not in srcs: continue
        if x == "sons" and not (D / "sons.json").exists(): continue
        out.append(x)
    if "coupes" not in out:
        out.insert(0, "coupes")
    return out


def musique_version(M, D, sortie=None):
    """La musique de la version, sur toute sa longueur : préparée pour sa durée et sa voix par le monteur de Yoan
    (animations-yoan, preparer_musique) quand l'ambiance est la sienne ; sinon la piste du maître reprise du début,
    coupée à la durée de la version avec une sortie en fondu. sortie : ailleurs qu'à l'endroit lu par le rendu (l'aperçu
    de la version, qui ne touche jamais aux fichiers de la fabrication). Rend le fichier écrit, ou None sans musique."""
    sj = lire(D / "sons.json")
    mu = (sj or {}).get("musique")
    if not mu:
        return None
    out = Path(sortie) if sortie else D / str(mu.get("fichier") or "musique.wav")
    N = int(lire(D / "edl.json")["segments"][-1]["outOutF"])
    amb = mu.get("ambiance")
    fait = False
    if amb is not None and not (isinstance(amb, str) and amb.startswith("fixture")):
        try:
            sys.path.insert(0, str(SK / "animations-yoan" / "scripts"))
            import yoan as Y
            r = Y.preparer_musique(D, amb, N, sortie=out)
            fait = Path(r["fichier"]) == out and out.exists()
        except SystemExit as x:
            raise Bloque("MUSIQUE", f"préparation de la musique impossible (code {x.code})")
        except Exception as x:
            dire(f"AVERTISSEMENT musique de l'ambiance impossible ({x}) : piste du maître reprise")
    if not fait:
        src = Path(str(mu.get("source") or ""))
        if not src.exists():
            raise Bloque("MUSIQUE", f"piste du maître introuvable : {src}")
        ff = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
        d = N / FPS
        r = subprocess.run([ff, "-nostdin", "-v", "error", "-y", "-i", str(src), "-af",
                            f"atrim=end={d:.6f},apad=whole_dur={d:.6f},afade=t=out:st={max(0.0, d - 1.0):.6f}:d=1",
                            "-ar", str(SR), "-c:a", "pcm_s24le", str(out)], capture_output=True, text=True)
        if r.returncode != 0:
            raise Bloque("MUSIQUE", r.stderr.strip()[-200:])
    return out


def partager_calques(M, D):
    """Les calques déjà rendus par une autre version (même calque, même contenu) servent tels quels : liens physiques
    dans le cache de cette version (rendu.py les retrouve par leur nom <id>-<empreinte du dossier>)."""
    sys.path.insert(0, str(RENDU.parent))
    import rendu as R
    cal = (lire(D / "calques.json", {"calques": []}) or {"calques": []}).get("calques", [])
    dest = D / "rendu-cache" / "calques"
    for c in cal:
        nom = f"{c['id']}-{R.empreinte_dossier((D / c['dossier']).resolve())}"
        if (dest / nom / "frame_000001.png").exists():
            continue
        for autre in M.V.iterdir():
            src = autre / "rendu-cache" / "calques" / nom
            if autre == D or not (src / "frame_000001.png").exists():
                continue
            tmp = dest / (nom + ".lien")
            shutil.rmtree(tmp, ignore_errors=True)
            tmp.mkdir(parents=True)
            for f in src.iterdir():
                os.link(f, tmp / f.name)
            tmp.rename(dest / nom)
            break


def fabriquer_une(M, e, vid):
    D = M.V / vid
    if not intact(D, e["versions"][vid]["empreinte"]):
        raise Bloque("PAS_COMPOSE", f"{vid} n'est plus tel que composé (fichier retouché ou perdu) : relance composer")
    video = (M.w / e["versions"][vid]["video"]).resolve()
    com = communs(M)
    couches = couches_version(D, com)
    musique_version(M, D)
    partager_calques(M, D)
    cmd = [sys.executable, str(RENDU), str(D), ",".join(couches), "--sortie", str(video)]
    journal = D / "rendu-sortie.txt"
    with open(journal, "w") as j:
        p = subprocess.Popen(cmd, stdout=j, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, cwd=str(D))
        ENFANT["p"] = p
        code = p.wait()
        ENFANT["p"] = None
    lignes = [l for l in journal.read_text(errors="replace").splitlines() if l.strip()]
    if code != 0 or not lignes or not lignes[-1].startswith("PRÊT") or not video.exists():
        raise Bloque("RENDU", (lignes[-1] if lignes else f"code {code}")[:400])
    return str(video)


def cmd_arreter(M, args):
    e = M.etat() or {}
    f = e.get("fabrication")
    if not vivant(f):
        dire("OK rien ne tourne"); return
    sys.path.insert(0, str(RENDU.parent))
    import rendu as R
    pid, g = int(f["pid"]), int(f.get("groupe") or f["pid"])
    tous = [pid, *R.descendants(pid)]
    try:
        os.killpg(g, signal.SIGTERM)
    except OSError:
        pass
    for _ in range(100):   # attente par PID (20 s au plus), jamais par nom
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.2)
    for x in tous + R.descendants(pid):
        try:
            os.kill(x, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
    with M.verrou():
        e = M.etat()
        if (e.get("fabrication") or {}).get("pid") == pid:
            for v in e.get("versions", {}).values():
                x = v.get("fabrication") or {}
                if x.get("etat") in ("en_file", "en_cours"):
                    v["fabrication"] = dict(x, etat="a_faire")
            e["fabrication"] = None
            ecrire(M.fichier, e)
    dire("OK")


# ------------------------------------------------------------------------------------------------ aperçu par version
# L'aperçu d'une version (22/12/2026) : Yoan regarde chaque version d'un bout à l'autre, sans rien d'une autre accroche
# (avant, un seul aperçu, celui du maître, sautait d'une partie à l'autre en pleine lecture). Il est tiré de l'aperçu du
# maître (apercu.py, ce que le monteur prépare) :
#   - l'image : la vidéo légère du maître coupée aux parties de la version (rien n'est relu dans l'original) ;
#   - le son : celui de la version, comme son rendu (sa voix coupée et normalisée sur elle seule, ses sons.json) ;
#   - calques, zooms, décalages, flous et B-rolls du maître, recalés sur le temps de la version.
# Les fichiers du maître (calques, masques, B-rolls légers) servent tels quels : les adresses écrites dans
# versions/<id>/apercu/apercu.json sont relatives au maître. Un aperçu de version est à jour pour l'empreinte de sa
# version et l'aperçu du maître (contenu de apercu.json) ; composer refait ceux qui ne le sont plus, `apercus` aussi
# (rattrapage lancé par le studio pour un montage composé avant le 22/12/2026).
APERCU_ALGO = "apercu-version/1"
CRF_APERCU, GOP_APERCU = 23, 10   # ceux de la vidéo légère du maître (apercu.py)


def apercu_du_maitre(M):
    """(apercu.json du maître, son empreinte), ou (None, None) sans aperçu."""
    f = M.w / "apercu" / "apercu.json"
    a = lire(f) if f.is_file() else None
    if not a or not (a.get("camera") or {}).get("fichier"):
        return None, None
    return a, sha_fichier(f)


def apercu_a_jour(M, vid, v, emp_maitre):
    a = lire(M.V / vid / "apercu" / "apercu.json")
    s = (a or {}).get("source") or {}
    return (bool(a) and s.get("algo") == APERCU_ALGO and s.get("empreinte") == (v or {}).get("empreinte")
            and s.get("maitre") == emp_maitre and (M.w / str((a.get("camera") or {}).get("fichier", ""))).is_file())


def recaler_apercu(A0, T):
    """Ce que le lecteur rejoue (zooms, décalages, flous, B-rolls, calques), du temps du maître au temps de la version.
    Un élément tient dans une seule partie (verifier) : il suit le décalage de la partie où il commence."""
    def dec(f):
        r = recale(T, int(f))
        return None if r is None else r - int(f)
    zooms = []
    for z in A0.get("zooms") or []:
        if z.get("type") == "ouverture":   # images 0 à f1 du maître : seulement si la version commence comme lui
            if recale(T, 0) == 0:
                zooms.append(dict(z))
            continue
        d = dec(z["f0"])
        if d is None:
            continue
        y = dict(z, f0=z["f0"] + d, f1=z["f1"] + d, fixe=z["fixe"] + d, t0=round(float(z["t0"]) + d / FPS, 6))
        if z.get("suivi"):
            y["suivi"] = dict(z["suivi"], images=[i + d for i in z["suivi"]["images"]])
        zooms.append(y)
    decalages = []
    for x in A0.get("decalages") or []:
        d = dec(x["debut"])
        if d is not None:
            decalages.append(dict(x, debut=x["debut"] + d))
    flous = []
    for x in A0.get("flous") or []:
        d = dec(x["debut"])
        if d is not None:
            flous.append(dict(x, debut=x["debut"] + d, fin=x["fin"] + d))
    brolls = []
    for x in A0.get("brolls") or []:
        d = dec(x["debut"])
        if d is not None:
            brolls.append(dict(x, debut=x["debut"] + d))
    calques = []
    for x in A0.get("calques") or []:
        d = dec(x["debut"])
        if d is not None:
            calques.append(dict(x, debut=x["debut"] + d))
    return dict(zooms=zooms, decalages=decalages, flous=flous, brolls=brolls, calques=calques)


def filtre_voix_seule(segs):
    """Le son de filtre_depuis(segs), sans l'image : mêmes morceaux, même fondu, mis bout à bout ; [v] est une image vide
    (le rendu de la voix la jette). L'original n'est pas décodé : seule sa piste son est lue."""
    n = len(segs)
    L = [f"[0:a]aresample={SR},asplit={n}" + "".join(f"[ai{i}]" for i in range(n)) + ";"]
    for i, s in enumerate(segs):
        a, b = s["srcInF"], s["srcOutF"]
        L.append(f"[ai{i}]atrim=start_sample={a * SPF}:end_sample={b * SPF},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,"
                 f"afade=t=out:st={(b - a) / FPS - 0.012:.6f}:d=0.012[a{i}];")
    L.append("".join(f"[a{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1[a];")
    L.append(f"nullsrc=s=16x16:r={FPS}:d=0.1[v]")
    return "\n".join(L)


def outils_apercu():
    sys.path.insert(0, str(RENDU.parent))
    import rendu as R
    return R, R.trouve_ffmpeg(), R.trouve_node(), R.bibliotheque()


def ffmpeg_apercu(cmd, quoi, A):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        (A / "erreur.log").write_text(" ".join(map(str, cmd)) + "\n\n" + r.stderr)
        raise Bloque("APERCU", f"{quoi} : {r.stderr.strip()[-300:]}")


def image_version(R, ff, src, morceaux, total, A, angle=None):
    """La vidéo légère du maître coupée aux parties de la version, sans son, réencodée en léger (720 x 1280).
    angle : l'ouverture refaite (angle.json de la version), posée sur ses premières images ; sans lui, rien ne change."""
    cache = A / "cache"
    cache.mkdir(parents=True, exist_ok=True)
    st = src.stat()
    plus = [sha_fichier(angle["fichier"]), angle["images"]] if angle else []
    cle = R.empreinte(src.name, st.st_size, int(st.st_mtime), json.dumps(morceaux), total, CRF_APERCU, GOP_APERCU, *plus, "image-version-1")[:12]
    out = cache / f"image-{cle}.mp4"
    if out.exists():
        return out
    n = len(morceaux)
    L = [("[0:v]split=" + str(n) + "".join(f"[s{i}]" for i in range(n)) + ";") if n > 1 else "[0:v]null[s0];"]
    for i, (a, b) in enumerate(morceaux):
        L.append(f"[s{i}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[m{i}];")
    if angle:
        R.angle_chemin_sur(angle["fichier"])
        lw, lh = taille_video(ff, src)
        L.append("".join(f"[m{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0[mc];")
        L.append(f"movie={angle['fichier']},fps={FPS},trim=end_frame={int(angle['images'])},setpts=N/({FPS}*TB),"
                 f"scale={lw}:{lh}:flags=bicubic,setsar=1[ma];")
        L.append("[mc][ma]overlay=0:0:eof_action=pass,format=yuv420p,"
                 "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vout]")
    else:
        L.append("".join(f"[m{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0,format=yuv420p,"
                 "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vout]")
    gp = cache / "image-graphe.txt"
    gp.write_text("\n".join(L), encoding="utf-8")
    tmp = cache / f"image-{cle}.partiel.mp4"
    ffmpeg_apercu([ff, "-nostdin", "-v", "error", "-y", "-i", str(src), "-/filter_complex", str(gp), "-map", "[vout]",
                   "-frames:v", str(total), "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", str(CRF_APERCU),
                   "-g", str(GOP_APERCU), "-keyint_min", str(GOP_APERCU), "-sc_threshold", "0", "-profile:v", "high",
                   "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
                   "-color_range", "tv", "-an", "-movflags", "+faststart", str(tmp)], "image de la version", A)
    tmp.rename(out)
    gp.unlink(missing_ok=True)
    for vieux in cache.glob("image-*.mp4"):
        if vieux != out:
            vieux.unlink()
    return out


def taille_video(ff, f):
    fp = str(Path(ff).with_name("ffprobe"))
    r = subprocess.run([fp if Path(fp).exists() else "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height", "-of", "csv=p=0", str(f)], capture_output=True, text=True, timeout=60)
    try:
        w, h = (int(x) for x in r.stdout.strip().split(",")[:2])
        return w, h
    except ValueError:
        raise Bloque("APERCU", f"taille illisible : {Path(f).name}")


def apercu_version(M, e, vid, A0, emp_maitre, outils):
    """Écrit versions/<vid>/apercu/ : camera-<clé>.mp4 (image coupée + son de la version) et apercu.json."""
    R, ff, node, biblio = outils
    v = e["versions"][vid]
    D = M.V / vid
    A = D / "apercu"
    cache = A / "cache"
    cache.mkdir(parents=True, exist_ok=True)
    (A / "erreur.log").unlink(missing_ok=True)
    T, total = plan_temps(e["parties"], parties_de_version(vid))
    edl = lire(D / "edl.json")
    if int(edl["segments"][-1]["outOutF"]) != total:
        raise Bloque("PAS_COMPOSE", f"{vid} : {edl['segments'][-1]['outOutF']} images composées pour {total}")
    src = M.w / A0["camera"]["fichier"]
    if not src.is_file():
        raise Bloque("APERCU", f"vidéo légère du maître introuvable : {src.name}")
    morceaux = [[a, b] for _, a, b, _ in T if b > a]
    image = image_version(R, ff, src, morceaux, total, A, lire(D / "angle.json"))
    # le son de la version, comme son rendu (couches de l'aperçu du maître : sans « sons », la voix seule)
    R.regler_definition(D)
    C = R.constantes(node, biblio, D)
    couches = list(A0.get("couches") or ["coupes"])
    sj = lire(D / "sons.json") or {}
    sons, musique = [], None
    if "sons" in couches:
        sons = sj.get("sons") or []
        if sj.get("musique"):
            fm = musique_version(M, D, sortie=cache / "musique.wav")
            musique = {"fichier": str(fm), "gain_db": sj["musique"].get("gain_db", 0)}
    segs = edl["segments"]
    fv = filtre_voix_seule(segs) if filtre_depuis(segs).strip() == (D / "filtre.txt").read_text(encoding="utf-8-sig").strip() else None
    vx = [json.dumps(C["VOIX_EFFET"])] if C.get("VOIX_EFFET") else []
    cle = R.empreinte(image.name, fv or (D / "filtre.txt").read_text(encoding="utf-8-sig"), json.dumps(sons, sort_keys=True, ensure_ascii=False),
                      json.dumps(musique, sort_keys=True), sha_fichier(musique["fichier"]) if musique else "",
                      json.dumps(C["SONS"], sort_keys=True), *vx, "son-version-1")[:12]
    out = A / f"camera-{cle}.mp4"
    mesures = (lire(A / "apercu.json") or {}).get("voix_lufs") if out.exists() else None
    if not out.exists():
        audio, m = R.bande_son(ff, D, lire(D / "info.json"), total, sons, C, biblio, cache, musique, filtre_voix=fv)
        mesures = m.get("voix_lufs_mono")
        tmp = A / f"camera-{cle}.partiel.mp4"
        ffmpeg_apercu([ff, "-nostdin", "-v", "error", "-y", "-i", str(image), "-i", str(audio), "-map", "0:v", "-map", "1:a",
                       "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", str(SR), "-movflags", "+faststart", str(tmp)],
                      "son de la version", A)
        audio.unlink(missing_ok=True)
        tmp.rename(out)
    for vieux in A.glob("camera-*.mp4"):
        if vieux != out:
            vieux.unlink()
    d = {k: A0[k] for k in ("version", "fps", "largeur", "hauteur", "couches", "detoure", "derriere") if k in A0}
    d.update(images=total, camera=dict(A0["camera"], fichier=str(out.relative_to(M.w))), **recaler_apercu(A0, T),
             sons=len(sons), voix_lufs=mesures, fait_le=time.strftime("%Y-%m-%dT%H:%M:%S%z"),
             version_id=vid, maitre=M.w.name,
             parties=[dict(partie=p, debut=o, fin=o + b - a, maitre=a) for p, a, b, o in T if b > a],
             source=dict(algo=APERCU_ALGO, empreinte=v["empreinte"], maitre=emp_maitre))
    ecrire(A / "apercu.json", d, indent=1)
    return out


def faire_apercus(M, ids=None):
    """Les aperçus des versions qui ne sont pas à jour (toutes, ou `ids`). Rend (faits, déjà à jour, erreurs). Un aperçu
    qui ne se fait pas ne bloque rien : il est dit (AVERTISSEMENT APERCU ...), le studio le dit à son tour."""
    A0, h = apercu_du_maitre(M)
    if not A0:
        dire("APERCU aucun : le montage n'a pas encore d'aperçu")
        return 0, 0, []
    faits, deja, erreurs = 0, 0, []
    with M.verrou():
        e = M.etat() or {}
        V = e.get("versions") or {}
        if int(A0.get("images") or 0) != M.total:
            dire(f"AVERTISSEMENT APERCU MAITRE_PERIME l'aperçu du montage ({A0.get('images')} images) n'est pas celui des coupes ({M.total}) : relance apercu.py")
            return 0, 0, ["maitre"]
        outils = None
        for vid in [x for x in (ids or ordre_versions(V)) if x in V]:
            if apercu_a_jour(M, vid, V[vid], h):
                deja += 1
                dire(f"APERCU {vid} deja")
                continue
            t0 = time.time()
            try:
                if not intact(M.V / vid, V[vid].get("empreinte")):
                    raise Bloque("PAS_COMPOSE", f"{vid} n'est plus tel que composé : relance composer")
                outils = outils or outils_apercu()
                apercu_version(M, e, vid, A0, h, outils)
                faits += 1
                dire(f"APERCU {vid} fait en {time.time() - t0:.0f} s")
            except Bloque as b:
                erreurs.append(vid)
                dire(f"AVERTISSEMENT APERCU {vid} {b.code} {b.phrase}".rstrip())
            except SystemExit as x:   # un échec de la brique rendu (message déjà écrit au-dessus)
                erreurs.append(vid)
                dire(f"AVERTISSEMENT APERCU {vid} RENDU code {x.code}")
    return faits, deja, erreurs


def cmd_apercus(M, args):
    ids = [x.strip() for x in args["--versions"].split(",") if x.strip()] if args.get("--versions") else None
    faits, deja, erreurs = faire_apercus(M, ids)
    if erreurs:
        raise Bloque("APERCU", f"faits={faits} erreurs={','.join(erreurs)}")
    dire(f"OK apercus faits={faits} deja={deja}")


# ------------------------------------------------------------------------------------------------ entrée
def options(argv):
    pos, opt = [], {}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--a-refaire", "--fond"):
            opt[a] = True
        elif a.startswith("--"):
            if i + 1 >= len(argv):
                raise Bloque("USAGE", f"{a} sans valeur")
            opt[a] = argv[i + 1]; i += 1
        else:
            pos.append(a)
        i += 1
    return pos, opt


def main():
    if len(sys.argv) < 2:
        dire(__doc__); sys.exit(2)
    cmd = sys.argv[1]
    try:
        pos, opt = options(sys.argv[2:])
        if cmd == "reperer" and "--mots" in opt:
            for k in ("--brief", "--source", "--sortie"):
                if k not in opt:
                    raise Bloque("USAGE", f"reperer --mots demande {k}")
            cmd_reperer_rush(opt); return
        if not pos:
            raise Bloque("USAGE", f"{cmd} <maître>")
        M = Maitre(pos[0])
        if cmd == "reperer":
            if "--brief" not in opt:
                raise Bloque("USAGE", "reperer <maître> --brief <versions-brief.json>")
            cmd_reperer(M, opt)
        elif cmd == "verifier":
            verifier(M)
        elif cmd == "composer":
            cmd_composer(M, opt)
        elif cmd == "apercus":
            cmd_apercus(M, opt)
        elif cmd == "fabriquer":
            cmd_fabriquer(M, opt)
        elif cmd == "_travail":
            travail(M, [x for x in opt["--versions"].split(",") if x])
        elif cmd == "arreter":
            cmd_arreter(M, opt)
        elif cmd == "etat":
            cmd_etat(M, opt)
        else:
            raise Bloque("USAGE", f"commande inconnue : {cmd}")
    except Bloque as b:
        dire(f"BLOQUE {b.code} {b.phrase}".rstrip())
        sys.exit(2)


if __name__ == "__main__":
    main()
