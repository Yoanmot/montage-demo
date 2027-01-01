#!/usr/bin/env python3
"""yoan.py : le moteur du monteur de Yoan, dans la structure du monteur de Romain (skill animations-yoan).

Le plan (`<dossier>-montage/plan-montage.json`, skill plan-montage-yoan) est la timeline du pipeline de Yoan. Ce script
la traduit en couches du moteur de Romain, que les briques partagées posent ensuite (zooms, aperçu, rendu) :

  yoan.py regarder <dossier> t1 t2 ...   planche des images de la vidéo coupée à ces instants (s) : un geste, la place libre
  yoan.py texte   <dossier>   texte-plan.md : la vidéo coupée, une ligne par phrase, ancres prêtes (mot#n, [w12],
                              ‖@coupeN‖), comme le transcript coupé du planificateur de Yoan
  yoan.py valider <dossier>   résout et contrôle le plan (règles du pipeline de Yoan + ce que le moteur sait faire)
  yoan.py ouvertures <dossier> la liste fermée des ouvertures (modèles du Hook Lab) : quand chacun colle, sa recette, ses
                              clés dans le plan, et ceux qui ont ouvert le reel d'essai d'avant (journal des ouvertures)
  yoan.py zooms   <dossier>   zooms.json pour la brique zooms (dézoom d'ouverture du hook, éclairs, rapprochements)
  yoan.py calques <dossier>   calques/<id>/ et calques.json (source « animations ») : hook, ouverture et hook secondaire,
                              faisceaux, pleins écrans, demi-écrans, gabarits de motion, mot derrière la tête, CTA, sur
                              mesure ; mesures de la tête par Apple Vision quand le geste en dépend
  yoan.py zone    <dossier>   zone sûre d'Instagram : chaque texte de chaque calque (animations, sous-titres, sur mesure),
                              image par image ; un texte dehors est une FAUTE ZONE (code 3). Lancé aussi par « calques »
                              et par les sous-titres sur ce qu'ils écrivent
  yoan.py sons    <dossier>   sons.json : flash de chaque faisceau, CTA et ses lignes, effets du motion du plan, sons
                              propres au reel ; musique de l'ambiance du plan (piste préparée une fois, sous la voix)
  yoan.py cadre   <dossier> centrer [échelle] | <échelle> <x> <y> | retirer
                              recadre toute la vidéo (léger zoom, recentré) : cadre.json, vu par zooms, aperçu, planche, rendu
  yoan.py simple  <dossier> [--ecran <enregistrement>]
                              montage simple (« juste les cuts, captions classiques ») : sous-titres classiques dans
                              style-video.json, plan à coupes franches sans geste, écran partagé caméra en bas si un
                              enregistrement d'écran est là

Toutes les valeurs de style viennent de moteur/style/style.json (copie du style @ia.yoan) ; tous les dessins viennent
des gestes et gabarits de moteur/ (copie du pipeline de Yoan). Le zoom, le détourage, l'aperçu et le rendu sont ceux du
monteur de Romain (briques zooms et rendu), sans changement.

Codes de sortie : 0 ok (dernière ligne PRÊT ...), 2 fichier manquant, 3 plan refusé (les fautes sont listées), 5 échec
d'un outil (Node, ffmpeg, Vision).
"""
import hashlib, json, math, shutil, subprocess, sys, tempfile
from pathlib import Path

ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI))
import plan as P  # noqa: E402
from plan import VT, STYLE, IPS  # noqa: E402

SK = P.SKILL.parent                                 # le dossier des skills (installés côte à côte)
STYLE_SONS = SK / "animations" / "bibliotheque" / "styles" / "yoan" / "sons"   # sons du style avec leur fiche d'attaque
PILOTE = P.EXE / "pilote" / "calques.mjs"
POLICES = ["satoshi", "inter", "jetbrains"]
FPS = IPS
W, H = STYLE["format"]["largeur"], STYLE["format"]["hauteur"]
SON = STYLE["son"]


def dire(m=""):
    print(m, flush=True)


def echec(code, m):
    dire(m); sys.exit(code)


def img(t):
    return int(round(t * FPS))


def grille(t):
    return img(t) / FPS


def lit(p, defaut=None):
    p = Path(p)
    if not p.exists():
        if defaut is not None: return defaut
        echec(2, f"FICHIER_INTROUVABLE : {p}")
    return json.loads(p.read_text(encoding="utf-8-sig"))


def ecrit(p, o):
    Path(p).write_text(json.dumps(o, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def resolu(w, commande=False):
    try:
        res, fautes, avert, tl = P.resoudre(w, commande)
    except P.PlanFaux as e:
        echec(2, str(e))
    for a in avert: dire(f"AVERTISSEMENT {a}")
    if fautes:
        for f in fautes: dire(f"FAUTE {f}")
        echec(3, f"PLAN_REFUSÉ {len(fautes)} faute(s) : corrige plan-montage.json, puis relance « valider ».")
    d = w / "animations-yoan"; d.mkdir(exist_ok=True)
    ecrit(d / "plan-developpe.json", {k: v for k, v in tl.items() if not k.startswith("_")})
    ecrit(d / "plan-resolu.json", res)
    return res, tl


# ------------------------------------------------------------------------------------------------ texte
OUTILS = set("""le la les l un une des de du d au aux a à et ou en y ce c ça cet cette ces se s sa son ses ma mon mes
ta ton tes je j tu t il elle on nous vous ils elles me m te lui leur qui que qu quoi dont où ne n pas plus pour par sur
dans avec sans est es suis ai as va vont fait être avoir comme mais donc si""".split())


def cmd_texte(w):
    """Le transcript coupé du planificateur de Yoan (transcript_compact.py coupe), sur la vidéo coupée par couper-silences,
    avec en plus le numéro words.cut.json du premier mot de chaque ligne ([w12]) pour les ancres numérotées."""
    doc = lit(w / "words.cut.json"); edl = lit(w / "edl.json")
    A = VT.Ancres(doc["words"], edl)
    total = {}
    for m in A.mots: total[m["n"]] = total.get(m["n"], 0) + 1
    vu, L, ligne, debut, j, prev = {}, [], [], None, 0, None
    dur = A.duree
    sec = lambda t: f"{t:.1f}".replace(".", ",")
    L += [f"# Texte de la vidéo coupée ({w.name})",
          f"{sec(dur)} s, {len(A.mots)} mots, {len(A.joints)} coupes de prise. Temps de la vidéo coupée, en secondes.",
          "Lecture : `mot#n` = n-ième occurrence (ancre prête) ; un mot sans #n est unique, ou c'est un mot-outil (ancre-le par "
          "son numéro : `[w12]` en tête de ligne = numéro du premier mot, les suivants se comptent) ; `‖@coupeN‖` = coupe de "
          "prise N (elle doit être cachée).", ""]

    def flush(fin):
        if ligne: L.append(f"{sec(debut)}-{sec(fin)} [w{premier}] : {' '.join(ligne)}")

    premier = 0
    for m in A.mots:
        n = m["n"]; vu[n] = vu.get(n, 0) + 1
        coupe_ici = j < len(A.joints) and m["start"] >= A.joints[j] - 1e-6
        pause = prev is not None and m["start"] - prev["end"] > 0.6
        if coupe_ici or pause or (prev is not None and prev["text"].rstrip().endswith((".", "?", "!"))):
            flush(prev["end"] if prev else 0); ligne, debut = [], None
        if coupe_ici:
            while j < len(A.joints) and m["start"] >= A.joints[j] - 1e-6:
                j += 1; ligne.append(f"‖@coupe{j}‖")
        if debut is None: debut, premier = m["start"], m["r"]
        t = m["text"]
        if total[n] > 1 and n.strip("'") not in OUTILS:
            import re
            x = re.match(r"^(.*?)([.,;:!?…»]*)$", t); t = f"{x[1]}#{vu[n]}{x[2]}"
        ligne.append(t); prev = m
    flush(prev["end"] if prev else 0)
    (w / "texte-plan.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    dire(f"PRÊT {w / 'texte-plan.md'} ({len(A.mots)} mots, {len(A.joints)} coupes, {dur:.1f} s)")


def cmd_valider(w):
    res, tl = resolu(w, commande=True)
    d = res.get("densite_mesuree", {})
    E = res["elements"]
    compte = {}
    for r in E: compte[r["type"]] = compte.get(r["type"], 0) + 1
    dire(f"PRÊT plan valide : {len(E)} éléments ({', '.join(f'{k} {v}' for k, v in sorted(compte.items()))}), "
         f"{res['duree']:.1f} s, densité {d.get('par_10_s')} gestes / 10 s ({res['densite']})")
    manque = [r for r in E if r["type"] == "sur_mesure" and not (Path(r["calque"]) / "index.html").exists()]
    for r in manque: dire(f"A_ECRIRE sur mesure {r['calque']} (de {r['de']:.2f} à {r['a']:.2f} s) : à écrire avant « calques »")


# ------------------------------------------------------------------------------------------------ zooms
def mot_de(A, ancre):
    m = A.mot(ancre)
    if m is None: raise P.PlanFaux(f"ZOOM : « {ancre} » n'est pas une ancre de mot")
    return m


def cmd_zooms(w):
    if P.ecran_partage(w):   # le hook garde son cadre fixe, et aucun zoom ne recadre l'écran du bas
        echec(3, "ÉCRAN_PARTAGÉ : pas de zoom dans ce format (ni dézoom d'ouverture du hook) ; passe aux animations.")
    res, tl = resolu(w)
    edl = lit(w / "edl.json"); A = VT.Ancres(lit(w / "words.cut.json")["words"], edl)
    zooms, notes = [], []
    hook = next((r for r in res["elements"] if r["type"] == "hook"), None)
    if VT.VERSIONS:   # versions d'essai : chaque accroche ouvre sur son propre zoom ordinaire (première image différente)
        for h in (r for r in res["elements"] if r["type"] == "hook"):
            if h.get("ouvre"):   # ouverture de la liste fermée : le zoom de son modèle (plan fixe, ou zoom éclair sur le mot fort)
                o = h["ouvre"]
                if o["zoom"] == "eclair":
                    zooms.append({"type": "eclair", "mot": o["mot"]["mot_r"], "echelle": 1.2,
                                  "pourquoi": f"accroche {h['partie'][1:]} : zoom éclair sur « {o['mot']['texte']} » (modèle {o['modele']})"})
                continue
            m = next((x for x in A.mots if x["start"] >= h["de"] - 1e-3), None)
            if m: zooms.append({"type": "rapprochement", "mot": m["r"], "pourquoi": f"ouverture de l'accroche {h['partie'][1:]} (versions d'essai)"})
        hook = None
    if hook and hook.get("ouvre"):   # ouverture de la liste fermée hors versions : le zoom de son modèle, pas de dézoom
        o = hook["ouvre"]
        if o["zoom"] == "eclair":
            zooms.append({"type": "eclair", "mot": o["mot"]["mot_r"], "echelle": 1.2, "pourquoi": f"zoom éclair sur « {o['mot']['texte']} » (modèle {o['modele']})"})
        hook = None
    if hook:   # le cadre serré du hook devient le dézoom d'ouverture du moteur (120 % vers 100 % jusqu'à la sortie du hook)
        m = next((x for x in A.mots if x["start"] >= hook["a"] - 1e-3), A.mots[-1])
        zooms.append({"type": "ouverture", "mot": m["r"], "pourquoi": "cadre serré du hook, revient à 100 % à sa sortie"})
    for e in tl["elements"]:
        if e.get("type") != "zoom": continue
        m = mot_de(A, e["a"])
        typ = "eclair" if e["geste"] == "eclair" else "rapprochement"
        z = {"type": typ, "mot": m["r"], "pourquoi": f"zoom {e['geste']} du plan sur « {m['text']} »"}
        if VT.YOUTUBE:   # YouTube : zooms plus doux (clé « youtube » de style.json, camera.eclair / camera.adouci)
            z["echelle"] = STYLE["camera"]["eclair" if typ == "eclair" else "adouci"]["echelle"]
        s = e.get("sortie") or ({"a": e["fin"]} if e.get("fin") else None)
        if s and s.get("a"):
            t = A.t(s["a"], avance=0)
            if not any(abs(t - j) <= VT.TOL for j in A.joints):
                fin = max((x for x in A.mots if x["end"] <= t + 1e-3), key=lambda x: x["end"], default=m)
                if fin["r"] >= m["r"]: z["fin"] = fin["r"]
            apres = [j for j in A.joints if j > m["start"] + 1e-3]
            if apres and apres[0] - m["start"] <= 4.0 and abs(apres[0] - t) > 0.2:
                notes.append(f"zoom sur « {m['text']} » : il tiendra jusqu'à la coupe de {apres[0]:.2f} s, pas jusqu'à {t:.2f} s (le moteur ferme un zoom sur la coupe qui suit)")
        zooms.append(z)
    ecrit(w / "zooms.json", {"zooms": zooms, "_source": "plan-montage.json (monteur de Yoan), écrit par animations-yoan/scripts/yoan.py zooms"})
    for n in notes: dire(f"AVERTISSEMENT {n}")
    dire(f"PRÊT zooms.json : {len(zooms)} zoom(s) ({', '.join(z['type'] for z in zooms) or 'aucun'}) ; lance maintenant la brique zooms (preparer)")


# ------------------------------------------------------------------------------------------------ mesures de la tête
def echelle_zoom(w, n):
    """(échelle, ancre_x, ancre_y en px 1080 x 1920) de la caméra à l'image n de la vidéo coupée, d'après
    zooms-donnees.json (brique zooms) ; (1, 540, 960) sans zoom."""
    d = lit(w / "zooms-donnees.json", {})
    for z in d.get("zooms", []):
        ax, ay = z["ancre"][0] * W, z["ancre"][1] * H
        if z["type"] == "ouverture":
            if n < z["f1"]: return z["echelle"] - (z["echelle"] - 1) * n / z["f1"], ax, ay
        elif z["f0"] <= n < z["f1"]:
            if n >= z["fixe"]: return z["echelle"], ax, ay
            p = (n - z["f0"]) / max(1, z["fixe"] - z["f0"])
            c = 1 - (1 - p) ** 2 if z["courbe"] == "power2.out" else (2 * p * p if p < 0.5 else 1 - (-2 * p + 2) ** 2 / 2)
            return 1 + (z["echelle"] - 1) * c, ax, ay
    return 1.0, W / 2, H / 2


def module_ecran_partage():
    d = SK / "ecran-partage" / "scripts"
    if not (d / "ecran_partage.py").exists():
        echec(2, "BRIQUE_MANQUANTE ecran-partage : ce dossier est au format écran partagé mais la brique n'est pas installée.")
    if str(d) not in sys.path: sys.path.insert(0, str(d))
    import ecran_partage as EP
    return EP


class Tete:
    """Haut des cheveux et centre du visage sur des images de la vidéo coupée (Apple Vision sur l'original, puis la
    transformation du zoom de la brique zooms), en px de l'image finale 1080 x 1920."""

    def __init__(self, w):
        self.w = w
        info = lit(w / "info.json")
        voisine = w.parent / Path(str(info["video"])).name
        self.video = voisine if voisine.is_file() else Path(info["video"])
        self.segs = lit(w / "edl.json")["segments"]
        self.ff = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
        self.tmp = Path(tempfile.mkdtemp(prefix="tete-"))
        self.cache = {}
        self.cadre = cadre_chaine(w)

    def _image(self, n):
        import numpy as np
        from PIL import Image
        seg = next((s for s in self.segs if s["outInF"] <= n < s["outOutF"]), self.segs[-1])
        t = (seg["srcInF"] + min(n, seg["outOutF"] - 1) - seg["outInF"]) / FPS
        png = self.tmp / f"i{n}.png"
        if P.ecran_partage(self.w):   # écran partagé : l'image composée (caméra en haut, écran en bas), celle du rendu
            EP = module_ecran_partage()
            try:
                EP.image(self.w, t, png)
            except EP.Refus as e:
                echec(5, f"MESURE_IMPOSSIBLE : image {n} : {e.message}")
            return np.asarray(Image.open(png).convert("RGB"))
        r = subprocess.run([self.ff, "-nostdin", "-v", "error", "-y", "-ss", f"{t:.4f}", "-i", str(self.video), "-frames:v", "1",
                            "-vf", f"{self.cadre + ',' if self.cadre else ''}scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}", str(png)], capture_output=True)
        if r.returncode != 0 or not png.exists(): echec(5, f"MESURE_IMPOSSIBLE : image {n} illisible ({r.stderr.decode(errors='replace')[-200:]})")
        return np.asarray(Image.open(png).convert("RGB"))

    def mesure(self, n):
        """{cheveux, x} à l'image n (après zoom), ou None si personne n'est trouvé."""
        if n in self.cache: return self.cache[n]
        import numpy as np
        rgb = self._image(n)
        m = masque_vision(rgb)
        v = visage(rgb)
        fx = v[0] if v else None
        cx = int(fx) if fx is not None else W // 2
        bande = (m[:, max(0, cx - 220):min(W, cx + 220)] > 0.5).any(1)
        rows = np.where(bande)[0]
        if not len(rows): self.cache[n] = None; return None
        y, x = float(rows[0]), float(cx)
        s, ax, ay = echelle_zoom(self.w, n)
        out = dict(cheveux=ay + (y - ay) * s, x=ax + (x - ax) * s, echelle=s, demi=(v[1] / 2 * s) if v else None)
        self.cache[n] = out
        return out

    def fin(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


def cadre_chaine(w):
    """Le recadrage de toute la vidéo (cadre.json), tel que la brique rendu le pose sur l'original (chaîne ffmpeg), ou ""."""
    if not (Path(w) / "cadre.json").exists(): return ""
    d = str(SK / "rendu" / "scripts")
    if d not in sys.path: sys.path.insert(0, d)
    import rendu as R
    return R.cadre_camera(w)


# Recadrer toute la vidéo (2026-12-06 : il est décalé dans son cadre ; « léger zoom, recentré, tête et épaules un peu plus
# haut ») : cadre.json, lu par la brique rendu avant les coupes (aperçu, planche, rendu, masques) et par les zooms.
CADRE_ECHELLE = 1.08          # léger zoom par défaut
CADRE_MAX = 1.15              # au-delà, le recadrage se verrait (image moins nette, il serait trop gros)
CADRE_CHEVEUX = 330           # px (image 1080 x 1920) : haut des cheveux visé une fois recadré (tête et épaules plus haut)


def cmd_cadre(w, args):
    """yoan.py cadre <dossier> centrer [echelle]   mesure sa tête (5 images) et pose le cadre qui le remet au centre, cheveux
    à y 330 ; yoan.py cadre <dossier> <echelle> <x> <y>   pose le cadre donné ; yoan.py cadre <dossier> retirer."""
    f = w / "cadre.json"
    if P.ecran_partage(w): echec(3, "ÉCRAN_PARTAGÉ : le cadre de sa caméra se règle dans ecran-partage.json (« camera »), pas ici.")
    if args[:1] == ["retirer"]:
        f.unlink(missing_ok=True); return dire("PRÊT cadre retiré : la vidéo reprend son cadre d'origine ; relance zooms, calques, sous-titres et l'aperçu")
    if args[:1] == ["centrer"]:
        f.unlink(missing_ok=True)
        T = Tete(w); N = img(lit(w / "edl.json")["segments"][-1]["outOut"])
        ms = [m for m in (T.mesure(int(N * k / 6)) for k in range(1, 6)) if m]; T.fin()
        if not ms: echec(5, "MESURE_IMPOSSIBLE : personne trouvé sur les images de la vidéo")
        xc = sorted(m["x"] for m in ms)[len(ms) // 2]; hc = sorted(m["cheveux"] for m in ms)[len(ms) // 2]
        # une fois zoomé autour du centre, la tête passe en W/2 + (xc - W/2) * s ; on la ramène au milieu
        # échelle : celle donnée, sinon le léger zoom qu'il faut pour le recentrer (1,08 au moins, 1,15 au plus)
        dx = abs(xc - W / 2) / W
        s = float(args[1]) if len(args) > 1 else min(CADRE_MAX, max(CADRE_ECHELLE, 1 / max(0.01, 1 - 2.2 * dx)))
        x = -(xc - W / 2) * s / W; y = (CADRE_CHEVEUX - (H / 2 + (hc - H / 2) * s)) / H
        marge = (1 - 1 / s) / 2
        x = max(-marge, min(marge, x)); y = max(-marge, min(marge, y))
    else:
        try: s, x, y = (float(v) for v in args[:3])
        except Exception: echec(2, cmd_cadre.__doc__)
    if not 1 <= s <= 1.5 or abs(x) > 0.3 or abs(y) > 0.3: echec(2, "CADRE : échelle de 1 à 1,5 ; x et y de -0,3 à 0,3")
    ecrit(f, {"echelle": round(s, 4), "x": round(x, 4), "y": round(y, 4),
              "_note": "recadrage de toute la vidéo (yoan.py cadre) : x, y = déplacement de l'image en part de la largeur et de la hauteur"})
    dire(f"PRÊT cadre : zoom {s:.2f}, image déplacée de {x * W:+.0f} px en largeur et {y * H:+.0f} px en hauteur ; relance zooms "
         "(et la brique zooms), calques, sous-titres et l'aperçu")


def _cgimage(rgb):
    import Quartz
    import numpy as np
    rgb = np.ascontiguousarray(rgb); h, w = rgb.shape[:2]; data = rgb.tobytes()
    prov = Quartz.CGDataProviderCreateWithData(None, data, len(data), None)
    return Quartz.CGImageCreate(w, h, 8, 24, w * 3, Quartz.CGColorSpaceCreateDeviceRGB(), Quartz.kCGImageAlphaNone, prov, None, False,
                                Quartz.kCGRenderingIntentDefault)


def masque_vision(rgb):
    """Masque de personne Apple Vision (qualité « accurate »), float 0..1 à la taille de l'image (detourage/vision.py de Yoan)."""
    import Quartz, Vision
    import numpy as np
    from PIL import Image
    req = Vision.VNGeneratePersonSegmentationRequest.alloc().initWithCompletionHandler_(None)
    req.setQualityLevel_(0)
    req.setOutputPixelFormat_(Quartz.kCVPixelFormatType_OneComponent8)
    h = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(_cgimage(rgb), {})
    ok, err = h.performRequests_error_([req], None)
    if not ok or not req.results(): echec(5, f"VISION_REFUSE : {err}")
    pb = req.results()[0].pixelBuffer()
    w = Quartz.CVPixelBufferGetWidth(pb); ht = Quartz.CVPixelBufferGetHeight(pb)
    Quartz.CVPixelBufferLockBaseAddress(pb, 1)
    bpr = Quartz.CVPixelBufferGetBytesPerRow(pb)
    arr = np.frombuffer(Quartz.CVPixelBufferGetBaseAddress(pb).as_buffer(bpr * ht), dtype=np.uint8).reshape(ht, bpr)[:, :w].copy()
    Quartz.CVPixelBufferUnlockBaseAddress(pb, 1)
    return np.asarray(Image.fromarray(arr).resize((rgb.shape[1], rgb.shape[0]), Image.BILINEAR)).astype(np.float32) / 255.


def visage(rgb):
    """(centre x, largeur) du plus grand visage en px de l'image (Apple Vision), ou None."""
    import Vision
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(_cgimage(rgb), {}).performRequests_error_([req], None)
    if not req.results(): return None
    b = max(req.results(), key=lambda r: r.boundingBox().size.width).boundingBox()
    return (b.origin.x + b.size.width / 2) * rgb.shape[1], b.size.width * rgb.shape[1]


def visage_x(rgb):
    v = visage(rgb)
    return v[0] if v else None


# ------------------------------------------------------------------------------------------------ demi-écran
DE = STYLE["demiEcran"]
COURBES = {
    "none": lambda p: p, "power1.in": lambda p: p * p, "power2.out": lambda p: 1 - (1 - p) ** 2,
    "power2.inOut": lambda p: 2 * p * p if p < 0.5 else 1 - (-2 * p + 2) ** 2 / 2,
    "sine.inOut": lambda p: 0.5 - 0.5 * math.cos(math.pi * p),
}


def courbe(nom, p):
    p = min(1.0, max(0.0, p))
    tab = DE["courbes"].get(nom)
    if tab:
        T = tab["table"]; x = p * (len(T) - 1); i = min(len(T) - 2, int(x)); return T[i] + (T[i + 1] - T[i]) * (x - i)
    return COURBES[nom](p)


def demi_decalage(d, t):
    """Décalage vertical du visage (px) pendant un demi-écran : la loi de camera.py du pipeline de Yoan (le fond descend
    en courbe « banque » et pousse le visage dès qu'il l'atteint ; la bascule pousse le panneau vers le plein écran)."""
    cote = DE.get("axe") == "x"   # 16:9 (clé youtube.demiEcran) : le fond arrive par le côté, sur DE["largeur"] px
    Hh, ty = (DE["largeur"] if cote else DE["hauteur"]), d.get("ty", DE["decalage"])
    nom = d.get("courbe", DE["courbe"]); tab = DE["courbes"].get(nom); dur = tab["duree"] if tab else 0.7
    sortie = d.get("sortie", "coupe" if d.get("bascule") else "remonte")
    if t < d["t0"]: return 0.0
    if sortie == "coupe" and t >= d["t1"]: return 0.0
    if t < d["t1"]: V = -Hh + Hh * courbe(nom, (t - d["t0"]) / dur)
    else: V = -Hh * min(1.0, (t - d["t1"]) / DE["sortie"])
    dec = min(ty, max(0.0, V + ty))
    b = d.get("bascule")
    if b and b["type"] == "pousse" and t >= b["t"]:
        dec += ((W if cote else H) - Hh + 240) * courbe(DE["bascule"]["courbe"], (t - b["t"]) / DE["bascule"]["duree"])
    return dec


# ------------------------------------------------------------------------------------------------ calques
def rel_params(p, t0):
    if isinstance(p, dict):
        if set(p) == {"@t"}: return round(p["@t"] - t0, 3)
        return {k: rel_params(v, t0) for k, v in p.items()}
    if isinstance(p, list): return [rel_params(v, t0) for v in p]
    return p


def son_style(nom, image, pourquoi, calque):
    """Un son du style de Yoan (famille « motion premium », flash, CTA), au niveau du style, en image de la vidéo coupée."""
    if nom == "flash":
        f, niv = "flash.wav", {"lu_sous_voix": 9}
    elif nom == "cta":
        f, niv = "cta-apparition.wav", {"rms_db_sous_voix": SON["cta"]["rmsSousVoix"]}
    elif nom == "cta_lignes":
        f, niv = "cta-apparition.wav", {"rms_db_sous_voix": SON["cta"]["rmsSousVoix"] - SON["cta"]["lignes"]["gain"]}
    elif nom == "tic":
        f, niv = "cta-apparition.wav", {"rms_db_sous_voix": SON["tic"]["rmsSousVoix"]}
    else:
        e = SON["effets"][nom]; f, niv = Path(e["fichier"]).name, {"rms_db_sous_voix": e["rmsSousVoix"]}
    return {"fichier": str(STYLE_SONS / f), "image": int(image), "niveau": niv, "geste": nom, "calque": calque, "pourquoi": pourquoi}


class Calques:
    def __init__(self, w, res, tl):
        self.w, self.res, self.tl = w, res, tl
        self.D = res["duree"]; self.N = img(self.D)
        self.L = []          # pour pilote/calques.mjs
        self.fiches = []     # entrées de calques.json (contrat du monteur de Romain) + extras
        self.tete = None
        self.E = res["elements"]

    def de_type(self, *t):
        return [e for e in self.E if e["type"] in t]

    def mesure(self, n):
        if self.tete is None: self.tete = Tete(self.w)
        return self.tete.mesure(n)

    def calque(self, ident, t0, t1, parts, couche, ordre, polices=("satoshi",), grain=False, **extra):
        t0 = grille(max(0.0, t0)); t1 = min(self.D, t1)
        debut, images = img(t0), max(1, img(t1) - img(t0))
        self.L.append(dict(dossier=str(self.w / "calques" / ident), duree=round(images / FPS, 4), polices=list(polices), grain=grain, parts=parts))
        f = dict(id=ident, source="animations", dossier=f"calques/{ident}", debut=debut, images=images, couche=couche, ordre=ordre,
                 sons_suggeres=[], demande=ident, origine={"pipeline_yoan": extra.pop("geste", ident)}, ecrit_le=None)
        f.update(extra)
        self.fiches.append(f)
        return f, t0

    def construire(self):
        E, D = self.E, self.D
        F = VT.faisceaux(self.res)
        # faisceaux : un calque court par faisceau, devant tout sauf les sous-titres (le flash est son son)
        for i, T in enumerate(F):
            f, t0 = self.calque(f"fx{i:02d}", T - 8 / FPS, min(D, T + 5 / FPS), [dict(k="faisceaux", T=[round(8 / FPS, 4)])],
                                "devant", 90, geste="faisceau")
            f["sons_suggeres"].append(son_style("flash", img(T), f"faisceau à {T:.2f} s", f["id"]))
        # pleins écrans à mots
        PE = STYLE["pleinEcran"]
        for i, e in enumerate(self.de_type("plein_ecran")):
            w0 = grille(e["de"] - PE["fondAvant"] - 0.05); w1 = min(D, e["a"] + 0.15); r = lambda t: round(t - w0, 3)
            lignes = [[[x, r(t), k] for x, t, k in l] for l in e["lignes"]]
            self.calque(f"pe{i}", w0, w1, [dict(k="pleinMots", lignes=lignes, T1=r(e["de"]), T2=r(e["a"]), variante=e["variante"])],
                        "devant", 40, grain=True, geste="plein écran à mots")
        # demi-écrans (le visage est poussé vers le bas par le même décalage que le pipeline de Yoan)
        for i, e in enumerate(self.de_type("demi_ecran")):
            w0 = grille(max(0.0, e["de"] - 0.05)); w1 = min(D, e["a"] + (DE["sortie"] if e["sortie"] == "remonte" else 0) + 0.1)
            r = lambda t: round(t - w0, 3)
            ct = dict(gabarit=e["contenu"]["gabarit"], params=rel_params(e["contenu"]["params"], w0))
            if ct["gabarit"] == "champ-chat": ct["params"].setdefault("fin", round(w1 - w0, 3))
            b = dict(type=e["bascule"]["type"], t=r(e["bascule"]["t"])) if e.get("bascule") else None
            p = dict(k="demi", t0=r(e["de"]), t1=r(e["a"]), contenu=ct, sortie=e["sortie"], bascule=b)
            cote = None
            if DE.get("axe") == "x":   # 16:9 : le panneau du côté opposé à sa tête (mesurée à l'entrée), lui poussé de l'autre
                m = self.mesure(img(e["de"]))
                cote = "droite" if m and m["x"] < W / 2 else "gauche"
                p["cote"] = cote
                # poussé juste assez pour que son visage arrive au milieu de la moitié libre (au plus DE["decalage"])
                xc = m["x"] if m else W / 2
                cible = (W + DE["largeur"]) / 2 if cote == "gauche" else (W - DE["largeur"]) / 2
                ty = round(max(0.0, min(DE["decalage"], (cible - xc) if cote == "gauche" else (xc - cible))), 1)
            f, _ = self.calque(f"de{i}", w0, w1, [p], "devant", 20, POLICES, True, geste=f"demi-écran ({ct['gabarit']})")
            dd = dict(t0=r(e["de"]), t1=r(e["a"]), sortie=e["sortie"], bascule=b)
            if cote: dd["ty"] = ty
            dec = [round(demi_decalage(dd, k / FPS), 3) for k in range(f["images"])]
            ecrit_dec = f"calques/{f['id']}/decalage.json"
            if cote:   # panneau à gauche : il pousse le plan vers la droite (+), à droite vers la gauche (-)
                dec = [(v if cote == "gauche" else -v) + 0.0 for v in dec]
                f["plan"] = {"decalage_x": ecrit_dec}
            else:
                f["plan"] = {"decalage_y": ecrit_dec}
            f["_decalage"] = dec
        # gabarits de motion (sur la caméra, ou plein écran sur le fond granuleux entre deux faisceaux)
        for i, e in enumerate(self.de_type("motion")):
            plein = e["support"] == "plein"
            w0 = grille(max(0.0, e["de"] - (0.25 if plein else 0.05))); w1 = min(D, e["a"] + (0.15 if plein else 0))
            p = dict(k="gabarit", gab=dict(gabarit=e["gabarit"], params=rel_params(e["params"], w0)))
            if plein: p["plein"] = dict(T1=round(e["de"] - w0, 3), T2=round(e["a"] - w0, 3))
            self.calque(f"mo{i}", w0, w1, [p], "devant", 40 if plein else 22, POLICES, True, geste=f"motion {e['gabarit']}")
        # hook : ouverture et titre derrière la tête (couche derrière, trouée par la personne), hook secondaire devant
        # Versions d'essai : un hook par accroche, posé au début de sa partie (« de ») ; ses instants sont relatifs à
        # son calque. Hors versions, un seul hook, à l'image 0 (rien ne change : de = 0).
        hooks = self.de_type("hook")
        ouvs = []
        for kh, e in enumerate(hooks):
            de = e.get("de", 0.0)
            suf = "" if kh == 0 else f"-{kh + 1}"
            if e.get("ouvre"):   # ouverture sur un modèle de la liste fermée (Hook Lab) : dessinée par ouvertures.mjs
                ouvs.append(self.ouverture(e, kh))
                continue
            Ry = STYLE["hook"]["titre"]["rythme"]; t = e["titre_t"] - de; lignes = []
            for li, l in enumerate(e["lignes"]):
                if li: t += Ry["pasLigne"] - Ry["pas"]
                lg = []
                for x in l.split(): lg.append([x, round(t, 3), x == e["dore"]]); t += Ry["pas"]
                lignes.append(lg)
            parts = [dict(k="hookTitre", lignes=lignes)]
            if e.get("ouverture"):
                gs = e["ouverture"]; og = []
                dec = STYLE["sousTitres"]["debutAvantMot"] - STYLE["entrees"]["texte"]["avance"]
                for gi, g in enumerate(gs):
                    debut = g["lignes"][0][0][1] - dec - de
                    fin = (gs[gi + 1]["lignes"][0][0][1] - dec if gi + 1 < len(gs) else e["titre_t"]) - de
                    lg_rel = [[[x[0], round(x[1] - de, 4), *x[2:]] for x in l] for l in g["lignes"]] if de else g["lignes"]
                    og.append(dict(lignes=lg_rel, debut=round(max(0.0, debut), 3), fin=round(fin, 3)))
                parts.insert(0, dict(k="hookOuverture", groupes=og))
            m0 = self.mesure(img(de))
            cible = STYLE["hook"]["camera"]["cheveuxY"]
            bmin, bmax = STYLE["hook"]["camera"].get("bornes", (-150.0, 260.0))   # 16:9 : bornes du style (titre dans le cadre)
            dy = 0.0 if not m0 else max(bmin, min(bmax, m0["cheveux"] - cible))
            self.calque(f"hook-titre{suf}", de, e["a"], parts, "derriere", 10, ["anton"], geste="hook (ouverture et titre derrière la tête)",
                        suit_ouverture=True, _suivi=dict(dy=round(dy, 1)))
            if e.get("secondaire"):
                SC = STYLE["hook"]["secondaire"]; v = SC["variante"]
                dore = next(x for l in lignes for x in l if x[2])
                t_sec = round(lignes[-1][-1][1] + SC["apresTitre"], 3) if v == "apres" else 0.0 if v == "presente" else SC["entree"]["t"]
                natif = SC.get("forme", "neon") == "instagram"   # texte natif d'Instagram (défaut depuis le 2026-12-06)
                self.calque(f"hook-secondaire{suf}", de, e["a"], [dict(k="hookSecondaire", lignes=e["secondaire"], t=t_sec, fin=None, variante=v,
                                                                  tAllume=dore[1])], "devant", 31, ["inter"] if natif else ["satoshi"],
                            geste="hook secondaire (texte natif d'Instagram)" if natif else "hook secondaire (néon)")
        if ouvs: self.dessiner_ouvertures(ouvs)
        # mot derrière la tête (mesures de la tête à son entrée)
        for i, e in enumerate(self.de_type("mot_derriere")):
            w0 = grille(max(0.0, e["de"] - 0.1)); k0 = img(e["de"])
            ms = [m for m in (self.mesure(k) for k in range(k0, min(self.N, k0 + 5), 2)) if m]
            if not ms: echec(5, f"MESURE_IMPOSSIBLE : mot derrière la tête à {e['de']:.2f} s, personne trouvé sur l'image")
            hc = sorted(m["cheveux"] for m in ms)[len(ms) // 2]; xc = sorted(m["x"] for m in ms)[len(ms) // 2]
            part = dict(k="motDerriere", mot=e["mot"], t=round(e["de"] - w0, 3), hautCheveux=int(hc), xCentre=round(xc, 1))
            MD = STYLE["motDerriere"]
            if MD.get("margeHaut") is not None:   # 16:9 : la largeur de son visage (le mot déborde de sa tête s'il manque de place)
                ds = sorted(m["demi"] for m in ms if m.get("demi"))
                if ds: part["demiLargeur"] = round(ds[len(ds) // 2], 1)
                if hc + MD["profondeur"] - (MD["capitale"] + MD["hautCapitale"]) * MD["taille"] < MD["margeHaut"]:
                    dire(f"AVERTISSEMENT mot derrière la tête « {e['mot']} » à {e['de']:.2f} s : peu de place au-dessus de sa tête "
                         f"(cheveux à y {hc:.0f}) : le mot est posé en haut du cadre, assez large pour déborder de sa tête ; regarde l'aperçu")
            self.calque(f"md{i}", w0, e["a"], [part], "derriere", 12, ["anton"], geste="mot derrière la tête")
        # CTA (au-dessus de la tête sur la caméra, ou sur le fond granuleux)
        for i, e in enumerate(self.de_type("cta")):
            fond = e["support"] == "fond"; q = e["quand"]
            w0 = grille(q["faisceau"] - 0.3) if fond else grille(max(0.0, e["de"] - 0.1)); r = lambda t: round(t - w0, 3)
            o = dict(k="cta", support=e["support"], mot=e["mot"], consigne=e["consigne"], bas=e["bas"], tConsigne=r(q["consigne"]),
                     tMot=r(q["mot"]), tBas=r(q["bas"]), fin=round(e["a"] - w0, 3))
            if fond: o["T"] = r(q["faisceau"])
            else:
                ms = [m for m in (self.mesure(k) for k in range(img(w0), min(self.N, img(e["a"])), 6)) if m]
                if not ms: echec(5, "MESURE_IMPOSSIBLE : CTA sur la caméra, personne trouvé")
                hcs = sorted(int(m["cheveux"]) for m in ms)
                o["hautCheveux"] = hcs[len(hcs) // 2]; o["hautCheveuxMin"] = hcs[0]
                if STYLE["cta"]["camera"].get("cote"):   # 16:9 : le bloc se centre sur sa tête, ou se pose à côté d'elle
                    o["xCentre"] = round(sorted(m["x"] for m in ms)[len(ms) // 2], 1)
                    ds = sorted(m["demi"] for m in ms if m.get("demi"))
                    if ds: o["demiLargeur"] = round(ds[len(ds) // 2] * 1.25, 1)   # le visage, plus ses cheveux et ses oreilles
            f, _ = self.calque(f"cta{i}", w0, e["a"], [o], "devant", 60, grain=fond, geste=f"CTA ({e['support']})")
            lignes_t = q["mot"] + STYLE["cta"]["lignes"]["decalage"]
            f["sons_suggeres"] += [son_style("cta", img(q["mot"]), f"CTA : le mot {e['mot']}", f["id"]),
                                   son_style("cta_lignes", img(lignes_t), "CTA : ses lignes", f["id"])]
        # sur mesure : calque déjà écrit (index.html) dans le dossier donné par le plan
        for i, e in enumerate(self.de_type("sur_mesure")):
            src = Path(e["calque"])
            if not (src / "index.html").exists(): echec(2, f"SUR_MESURE_A_ECRIRE : {src}/index.html (écris l'animation d'abord, voir le skill)")
            ident = src.name if src.parent.resolve() == (self.w / "calques").resolve() else f"sm{i}-{src.name}"
            f, _ = self.calque(ident, e["de"], e["a"], None, "derriere" if e["perforer"] else "devant", 45, geste="sur mesure")
            f["_sur_mesure"] = str(src)
        # plan filmé dans un téléphone (vidéo de sa Galerie accélérée dans le mockup d'iPhone), sur la caméra floutée ou plein écran
        for i, e in enumerate(self.de_type("telephone")):
            plein = e["support"] == "plein"
            w0 = grille(max(0.0, e["de"] - (0.25 if plein else 0.0))); w1 = min(D, e["a"] + (0.15 if plein else 0.0))
            clip = preparer_clip(self.w, e, w1 - w0 if not plein else e["a"] - e["de"])
            p = dict(k="telephone", clip=str(clip), support=e["support"])
            if plein: p.update(T1=round(e["de"] - w0, 3), T2=round(e["a"] - w0, 3))
            f, _ = self.calque(f"tel{i}", w0, w1, [p], "devant", 40 if plein else 45, grain=plein,
                               geste=f"plan filmé dans un téléphone ({'plein écran' if plein else 'sur la caméra'})")
            if e.get("flou"): f["plan"] = {"flou": dict(STYLE["telephone"]["flou"])}
        # sons demandés par le plan (événements visuels des animations, son propre au reel)
        for e in self.de_type("son"):
            cq = next((f for f in self.fiches if f["debut"] - 1 <= img(e["de"]) <= f["debut"] + f["images"] and f["id"][:2] != "fx"), None)
            cible = cq or next((f for f in self.fiches if f["debut"] - 1 <= img(e["de"]) <= f["debut"] + f["images"]), None)
            if e["son"] == "fichier":
                s = {"fichier": e["fichier"], "image": img(e["de"]), "niveau": {"rms_db_sous_voix": e["sousVoix"]}, "geste": "fichier",
                     "calque": cible["id"] if cible else None, "pourquoi": "son propre au reel"}
            else:
                s = son_style(e["son"], img(e["de"]), f"{e['son']} du plan à {e['de']:.2f} s", cible["id"] if cible else None)
            if not cible and e["son"] == "fichier": continue   # son à lui hors d'une animation : posé par « sons » (plan résolu)
            if not cible: echec(3, f"PLAN_REFUSÉ son « {e['son']} » à {e['de']:.2f} s : hors de toute animation")
            cible["sons_suggeres"].append(s)

    def tete_ouverture(self, e):
        """Sa tête à la 2e image de l'ouverture, telle qu'on la verra : sur le plan refait sous un autre angle quand cette
        accroche en a un (angles/angles.json de la brique angles), sinon sur la vidéo coupée. Repli au milieu du cadre."""
        n = img(e["de"]) + 1
        A = lit(self.w / "angles" / "angles.json", {}).get("parties", {}).get(e.get("partie") or "", {})
        m = None
        f = (self.w / A["fichier"]) if A.get("fichier") else None
        if f is not None and f.is_file():
            import numpy as np
            from PIL import Image
            png = Path(tempfile.mkdtemp(prefix="tete-angle-")) / "i.png"
            ff = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
            r = subprocess.run([ff, "-nostdin", "-v", "error", "-y", "-i", str(f), "-vf", f"select=eq(n\\,1),scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}",
                                "-frames:v", "1", str(png)], capture_output=True)
            if r.returncode == 0 and png.exists():
                rgb = np.asarray(Image.open(png).convert("RGB"))
                mk = masque_vision(rgb); v = visage(rgb)
                cx = int(v[0]) if v else W // 2
                rows = np.where((mk[:, max(0, cx - 220):min(W, cx + 220)] > 0.5).any(1))[0]
                if len(rows): m = dict(cheveux=float(rows[0]), x=float(cx), demi=(v[1] / 2) if v else None)
            shutil.rmtree(png.parent, ignore_errors=True)
        else:
            m = self.mesure(n)
        if not m:
            dire(f"AVERTISSEMENT ouverture {e['ouvre']['modele']} à {e['de']:.2f} s : personne trouvé sur l'image, textes posés au milieu du cadre ; regarde l'aperçu")
            return dict(cheveux=560.0, x=W / 2, demi=170.0)
        return dict(cheveux=round(m["cheveux"], 1), x=round(m["x"], 1), demi=round(m.get("demi") or 170.0, 1))

    def ouverture(self, e, kh):
        """La fiche des calques d'une ouverture de la liste fermée (instants relatifs à son début) et ses sons."""
        o = e["ouvre"]; de = e["de"]
        nom = f"ouv-{e['partie']}" if e.get("partie") else ("ouv" if kh == 0 else f"ouv-{kh + 1}")
        rel = lambda t: None if t is None else round(t - de, 4)
        tete = self.tete_ouverture(e)
        # cadre serré (angle refait en plan serré, tête haute) : moins de 150 px entre la zone sûre et ses cheveux, le titre
        # passe derrière lui (troué par sa tête, comme le titre derrière la tête de son style) au lieu de couvrir ses cheveux
        titre_derriere = "titre" in o and o["modele"] != "h10-12" and tete["cheveux"] - 22 - 252 < 150   # (h10-12 : le titre reste sur le noir)
        if titre_derriere:
            dire(f"AVERTISSEMENT ouverture {o['modele']} à {de:.2f} s : peu de place au-dessus de sa tête (cheveux à y {tete['cheveux']:.0f}), "
                 "le titre passe derrière lui ; regarde l'aperçu")
        s = dict(modele=o["modele"], duree=round(max(1, img(e["a"]) - img(de)) / FPS, 4), tete=tete, titre_derriere=titre_derriere,
                 ids=dict(devant=nom, derriere=f"{nom}-derriere" if o["modele"] in ("h10-01", "h10-14") or titre_derriere else None))
        if "titre" in o: s["titre"] = [dict(l, t=rel(l["t"])) for l in o["titre"]]
        if "voix" in o:
            s["voix"] = ([[dict(l, t=rel(l["t"])) for l in g] for g in o["voix"]] if o["modele"] == "h10-01"
                         else [dict(l, t=rel(l["t"])) for l in o["voix"]])
        for k in ("etiquette",):
            if k in o: s[k] = o[k]
        for k in ("logos", "autocollant", "captures", "sous_titres"):
            if k in o: s[k] = [dict(x, t=rel(x["t"])) for x in o[k]]
        if "gris" in o: s["gris"] = rel(o["gris"])
        if "mot" in o: s["mot"] = dict(texte=o["mot"]["texte"], t=rel(o["mot"]["t"]))
        if "sous_titres_fin" in o: s["sous_titres_fin"] = rel(o["sous_titres_fin"])
        f, _ = self.calque(nom, de, e["a"], None, "devant", 46, geste=f"ouverture {o['modele']} ({o['nom']})")
        f["_sur_mesure"] = str(self.w / "calques" / nom)
        if s["ids"]["derriere"]:
            g, _ = self.calque(s["ids"]["derriere"], de, e["a"], None, "derriere", 11, geste=f"ouverture {o['modele']}, derrière lui")
            g["_sur_mesure"] = str(self.w / "calques" / s["ids"]["derriere"])
        # les sons du modèle (recette du Hook Lab), au niveau du style
        quoi = f"ouverture {o['modele']}"
        if o["modele"] == "h2-02":
            for x in o["logos"]: f["sons_suggeres"].append(son_style("iphone-message", img(x["t"]), f"{quoi} : un logo tombe", nom))
        elif o["modele"] in ("h10-03", "h10-12"):
            f["sons_suggeres"].append(son_style("whoosh-blow", img(o["mot"]["t"] - 0.03), f"{quoi} : le mot fort avec le zoom éclair", nom))
        elif o["modele"] in ("h10-04", "h13-15c"):
            f["sons_suggeres"].append({"fichier": str(P.EXE.parent / "briques" / "ouvertures" / "pop-doux.wav"), "image": img(o["autocollant"][0]["t"]),
                                       "niveau": {"rms_db_sous_voix": 6}, "geste": "fichier", "calque": nom,
                                       "pourquoi": f"{quoi} : petit pop très doux à l'arrêt de l'autocollant"})
        elif o["modele"] == "h10-14":
            for x in o["captures"]: f["sons_suggeres"].append(son_style("whoosh-blow", img(x["t"] - 0.03), f"{quoi} : une capture arrive", nom))
        return s

    def dessiner_ouvertures(self, ouvs):
        d = self.w / "animations-yoan"; d.mkdir(exist_ok=True)
        sp = d / "ouvertures-spec.json"
        ecrit(sp, {"dossier": str(self.w), "ouvertures": ouvs})
        r = subprocess.run(["node", str(ICI / "ouvertures.mjs"), str(sp)], capture_output=True, text=True)
        if r.returncode != 0: echec(5, f"OUVERTURES_RATÉES : {(r.stderr or r.stdout)[-2500:]}")
        for l in r.stdout.splitlines():
            if l.startswith("AVIS "): dire(f"AVERTISSEMENT zone sûre, {l[5:]}")

    def ecrire_pages(self, ids=None):
        """Écrit les pages des calques (pilote) et leurs fichiers (calque.json, décalage, suivi du dézoom, sur mesure) ;
        ids : seulement ces calques (réécrits après un bornage dans la zone sûre)."""
        d = self.w / "calques"; d.mkdir(exist_ok=True)
        L = [c for c in self.L if c["parts"] is not None and (ids is None or Path(c["dossier"]).name in ids)]
        lf = self.w / "animations-yoan" / ("calques-pilote.json" if ids is None else "calques-pilote-zone.json"); lf.parent.mkdir(exist_ok=True)
        ecrit(lf, L)
        if L:
            r = subprocess.run(["node", str(PILOTE), str(lf)], capture_output=True, text=True)
            if r.returncode != 0: echec(5, f"CALQUES_RATÉS : {r.stderr[-2500:]}")
            for a in P.avis_pilote(r.stdout): dire(f"AVERTISSEMENT zone sûre, {a}")
        for f in self.fiches:
            if ids is not None and f["id"] not in ids: continue
            dc = self.w / f["dossier"]
            if f.get("_sur_mesure"):
                src = Path(f["_sur_mesure"])
                if src.resolve() != dc.resolve():
                    shutil.rmtree(dc, ignore_errors=True); shutil.copytree(src, dc)
            if "_decalage" in f:
                (dc / "decalage.json").write_text(json.dumps(f["_decalage"]))
            if f.get("_suivi") is not None: suivre_ouverture(self.w, dc, f["_suivi"]["dy"])
            f["ecrit_le"] = __import__("datetime").date.today().isoformat()
            fiche = dict({k: v for k, v in f.items() if not k.startswith("_")}, attendus=[], a_fournir=[], params=None)
            (dc / "calque.json").write_text(json.dumps(fiche, ensure_ascii=False, indent=1) + "\n")

    def borner(self):
        """Zone sûre d'Instagram (style.json « zoneSure », celle de Romain) : le titre du hook (et son ouverture) et le mot
        derrière la tête dépendent de sa tête et de leurs lettres ; leur encre est mesurée dans le navigateur (zone.mjs) puis
        ramenée dedans : corps réduit s'ils sont trop larges, titre déplacé (haut ou bas), mot recentré ou réduit par le
        haut (sa base reste derrière les cheveux). Chaque changement est dit (AVERTISSEMENT). 16:9 : rien."""
        Z = STYLE.get("zoneSure")
        cibles = [f["id"] for f in self.fiches if est_titre_hook(f["id"]) or (f["id"].startswith("md") and f["id"][2:].isdigit())]
        if not Z or not cibles: return
        lmax, hmax = Z["x1"] - Z["x0"] - 2, Z["y1"] - Z["y0"] - 2
        bilan = {}   # ident -> {quoi, taille: (avant, après), dy, dx}
        for _ in range(4):
            try: r = P.zone(self.w, cibles)
            except P.PlanFaux as e: echec(5, str(e))
            refaire = []
            for ident in cibles:
                b = (r.get("boites") or {}).get(ident)
                if not b: continue
                x0, y0, x1, y1 = b
                c = next(c for c in self.L if Path(c["dossier"]).name == ident)
                f = next(f for f in self.fiches if f["id"] == ident)
                hook = est_titre_hook(ident)
                pts = [p for p in c["parts"] if p["k"] in (("hookTitre", "hookOuverture") if hook else ("motDerriere",))]
                t = pts[0].get("taille") or (STYLE["hook"]["titre"]["taille"] if hook else STYLE["motDerriere"]["taille"])
                B = bilan.setdefault(ident, dict(quoi="le titre du hook" if hook else f"le mot derrière la tête « {pts[0]['mot']} »",
                                                 t0=t, t=t, dy=0, dx=0, pourquoi=set()))
                if x1 - x0 > lmax or y1 - y0 > hmax:
                    B["t"] = math.floor(t * min(lmax / (x1 - x0), hmax / (y1 - y0)) * 100) / 100
                    for p in pts: p["taille"] = B["t"]
                    B["pourquoi"].add("trop large"); refaire.append(ident); continue
                if hook:
                    dy = math.ceil(Z["y0"] - y0) if y0 < Z["y0"] else -math.ceil(y1 - Z["y1"]) if y1 > Z["y1"] else 0
                    if dy:
                        f["_suivi"]["dy"] = round(f["_suivi"]["dy"] + dy, 1); B["dy"] += dy; refaire.append(ident)
                    continue
                p = pts[0]
                dx = math.ceil(Z["x0"] - x0) if x0 < Z["x0"] else -math.ceil(x1 - Z["x1"]) if x1 > Z["x1"] else 0
                if dx:
                    p["xCentre"] = round(p["xCentre"] + dx, 1); B["dx"] += dx; refaire.append(ident)
                if y0 < Z["y0"]:   # trop haut : plus petit, la base reste derrière ses cheveux
                    B["t"] = p["taille"] = math.floor(t * (y1 - Z["y0"] - 1) / (y1 - y0) * 100) / 100
                    B["pourquoi"].add("sa tête est haute")
                    if ident not in refaire: refaire.append(ident)
            if not refaire: break
            self.ecrire_pages(refaire)
        for B in bilan.values():
            ce = []
            if B["t"] != B["t0"]: ce.append(f"corps réduit à {B['t']:g} px au lieu de {B['t0']:g} ({', '.join(sorted(B['pourquoi']))})")
            if B["dy"]: ce.append(f"{'descendu' if B['dy'] > 0 else 'remonté'} de {abs(B['dy'])} px")
            if B["dx"]: ce.append(f"décalé de {B['dx']:+d} px")
            if ce: dire(f"AVERTISSEMENT zone sûre : {B['quoi']} {', '.join(ce)}, pour rester dans la zone sûre d'Instagram ; regarde l'aperçu")

    def ecrire(self):
        self.ecrire_pages()
        self.borner()
        d = self.w / "calques"
        # calques.json : nos entrées (source « animations ») remplacent les anciennes, celles des autres briques restent
        cj = self.w / "calques.json"
        ex = lit(cj, {"calques": []})
        autres = [c for c in ex.get("calques", []) if c.get("source") != "animations"]
        miens = []
        for f in self.fiches:
            e = {k: f[k] for k in ("id", "source", "dossier", "debut", "images", "couche", "ordre")}
            if f.get("plan"): e["plan"] = f["plan"]
            e["sons_suggeres"] = f["sons_suggeres"]
            miens.append(e)
        ids = {f["id"] for f in self.fiches}
        for vieux in d.iterdir():   # calques d'un plan précédent : retirés (le plan fait foi)
            if vieux.is_dir() and vieux.name not in ids and (vieux / "calque.json").exists():
                try: src_v = json.loads((vieux / "calque.json").read_text()).get("source")
                except Exception: src_v = None
                if src_v == "animations": shutil.rmtree(vieux)
        ecrit(cj, {**ex, "calques": autres + miens})
        if self.tete: self.tete.fin()
        return miens


def est_titre_hook(ident):
    """« hook-titre », et en versions d'essai « hook-titre-2 »... (un par accroche)."""
    return ident == "hook-titre" or (ident.startswith("hook-titre-") and ident[11:].isdigit())


def preparer_clip(w, e, duree):
    """La vidéo du téléphone, prête à jouer : de « debut » (s) dans le plan de sa Galerie, accélérée « vitesse » fois, coupée
    à la durée du passage, sans son, 30 i/s, à la taille de l'écran du mockup (une fois, gardée par empreinte dans
    animations-yoan/telephone/)."""
    T = STYLE["telephone"]; pos = T["plein" if e["support"] == "plein" else "camera"]
    k = pos["hauteur"] / T["mockupTaille"][1]
    hauteur = int(round(T["ecran"][3] * k * 1.5 / 2) * 2)     # 1,5 fois l'écran affiché : net après la mise à l'échelle
    src = Path(e["video"])
    cle = hashlib.sha1(json.dumps([str(src), src.stat().st_size, int(src.stat().st_mtime), e["debut"], e["vitesse"], round(duree, 3), hauteur]).encode()).hexdigest()[:12]
    d = w / "animations-yoan" / "telephone"; d.mkdir(parents=True, exist_ok=True)
    out = d / f"clip-{cle}.mp4"
    if out.exists(): return out
    ff = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
    v = e["vitesse"]
    r = subprocess.run([ff, "-nostdin", "-v", "error", "-y", "-ss", f"{e['debut']:.3f}", "-t", f"{duree * v + 0.2:.3f}", "-i", str(src), "-an",
                        "-vf", f"setpts=(PTS-STARTPTS)/{v},fps={FPS},scale=-2:{hauteur}:flags=lanczos,format=yuv420p",
                        "-t", f"{duree + 0.1:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-movflags", "+faststart", str(out)],
                       capture_output=True, text=True)
    if r.returncode != 0 or not out.exists(): echec(5, f"TÉLÉPHONE_RATÉ : {src.name} illisible ({r.stderr.strip()[-300:]})")
    return out


def suivre_ouverture(w, dc, dy):
    """Le titre derrière la tête suit le dézoom d'ouverture (ouverture.json de la brique zooms) image par image, autour
    du même point fixe, et se pose d'abord sur la tête mesurée à la première image (haut des cheveux au tiers de la
    2e ligne, comme le cadre du hook de Yoan)."""
    o = lit(w / "ouverture.json", {})
    html = (dc / "index.html").read_text()
    debut = '<div id="root"'
    i = html.index(debut); j = html.index(">", i) + 1; k = html.index("</div>\n<svg", j)
    ax, ay = (o.get("ancre_1080x1920") or [W / 2, H / 2])
    if o.get("ancre_1080x1920") and (W, H) != (1080, 1920):   # zooms.py la note en px d'un cadre 1080 x 1920
        ax, ay = ax * W / 1080, ay * H / 1920
    html = (html[:j] + f'\n<div id="suit" style="position:absolute;left:0;top:0;width:{W}px;height:{H}px;transform-origin:{ax}px {ay}px;">'
            f'<div style="position:absolute;left:0;top:0;width:{W}px;height:{H}px;transform:translateY({dy}px);">' + html[j:k] + "</div></div>\n" + html[k:])
    js = ""
    if o.get("images"):
        n1, s0 = int(o["images"]), float(o["echelle_depart"])
        for n in range(0, n1 + 1):
            s = (s0 - (s0 - 1) * min(n, n1) / n1) / s0
            js += f"tl.set('#suit', {{ scale: {s:.5f} }}, {max(0.0, n / FPS - 0.0005):.4f});\n"
    if js:
        html = html.replace("tl.set({}, {}, ", js + "tl.set({}, {}, ", 1)
    (dc / "index.html").write_text(html)


def cmd_calques(w):
    res, tl = resolu(w)
    if any(r["type"] == "hook" for r in res["elements"]) and not (w / "ouverture.json").exists() and not P.ecran_partage(w) and not VT.VERSIONS:
        dire("AVERTISSEMENT ouverture.json absent : lance d'abord « yoan.py zooms » puis la brique zooms, le titre du hook suit le dézoom")
    C = Calques(w, res, tl)
    C.construire()
    miens = C.ecrire()
    fautes = controle_zone(w, [c["id"] for c in miens])
    for c in miens:
        dire(f"   {c['id']:<16} {c['couche']:<8} ordre {c['ordre']:>3}  images {c['debut']}-{c['debut'] + c['images'] - 1}"
             f"{' (visage poussé)' if (c.get('plan') or {}).get('decalage_y') else ''}{' (caméra floutée)' if (c.get('plan') or {}).get('flou') else ''}{', %d son(s)' % len(c['sons_suggeres']) if c['sons_suggeres'] else ''}")
    if fautes:
        echec(3, f"PLAN_REFUSÉ {fautes} texte(s) hors de la zone sûre d'Instagram (FAUTE ZONE ci-dessus) : corrige leur place ou leur taille "
                 "dans le plan (ou l'animation sur mesure), puis relance")
    if VT.VERSIONS:   # journal des ouvertures : les modèles de ce reel d'essai, pour ne pas les resservir au suivant
        import ouvertures as OUV
        mods = {r["partie"]: r["ouvre"]["modele"] for r in res["elements"] if r["type"] == "hook" and r.get("ouvre") and r.get("partie")}
        j = OUV.noter(w, mods)
        if j: dire(f"   journal des ouvertures : {', '.join(f'{p} {m}' for p, m in sorted(mods.items()))}")
    dire(f"PRÊT calques.json : {len(miens)} calque(s) d'animation ; lance maintenant les sous-titres (sous-titres-yoan)")


def controle_zone(w, ids=None):
    """Contrôle de la zone sûre d'Instagram sur ces calques (zone.mjs) : dit chaque texte dehors (FAUTE ZONE) ; rend leur
    nombre. 16:9 : rien n'est contrôlé."""
    try:
        r = P.zone(w, ids)
    except P.PlanFaux as e:
        echec(5, str(e))
    for ph in r.get("phrases", []): dire(f"FAUTE ZONE {ph}")
    return len(r.get("fautes", []))


def cmd_zone(w):
    """Tous les calques du dossier (animations, sous-titres, sur mesure) contre la zone sûre d'Instagram, image par image."""
    n = controle_zone(w)
    if n: echec(3, f"ZONE_REFUSÉE {n} texte(s) hors de la zone sûre d'Instagram (FAUTE ZONE ci-dessus)")
    dire("PRÊT zone sûre : tous les textes sont dans la zone sûre d'Instagram" if STYLE.get("zoneSure")
         else "PRÊT zone sûre : vidéo 16:9, non contrôlée (le format a sa propre règle)")


# ------------------------------------------------------------------------------------------------ sons et musique
def cmd_sons(w):
    res, tl = resolu(w)
    cj = lit(w / "calques.json")
    sons = []
    for c in cj.get("calques", []):
        for s in c.get("sons_suggeres") or []:
            sons.append({k: s[k] for k in ("fichier", "image", "niveau", "geste", "calque", "pourquoi") if k in s})
    # Un son à lui (sa Galerie, un média du reel) posé hors d'une animation n'est sur aucun calque : il vient du plan.
    for e in res["elements"]:
        if e["type"] == "son" and e["son"] == "fichier":
            i = img(e["de"])
            if not any(x["fichier"] == e["fichier"] and x["image"] == i for x in sons):
                sons.append({"fichier": e["fichier"], "image": i, "niveau": {"rms_db_sous_voix": e["sousVoix"]}, "geste": "fichier",
                             "calque": None, "pourquoi": "son propre au reel"})
    N = lit(w / "edl.json")["stats"]["out_frames"]
    hors = [s for s in sons if not 0 <= s["image"] < N]
    for s in hors: dire(f"AVERTISSEMENT son hors de la vidéo, retiré : {s['pourquoi']}")
    sons = sorted((s for s in sons if 0 <= s["image"] < N), key=lambda s: s["image"])
    for s in sons:
        if not Path(s["fichier"]).exists(): echec(2, f"SON_INTROUVABLE : {s['fichier']}")
    musique = None
    amb = res.get("ambiance")
    if amb:
        musique = preparer_musique(w, amb, N)
    nom_amb = f"la tienne ({Path(amb['fichier']).stem})" if isinstance(amb, dict) else amb
    ecrit(w / "sons.json", {"sons": sons, "musique": musique,
                            "_source": "monteur de Yoan : sons du plan et des gestes (animations-yoan/scripts/yoan.py sons)"})
    dire(f"PRÊT sons.json : {len(sons)} son(s){f', musique {nom_amb}' if musique else ', sans musique'}")


def preparer_musique(w, ambiance, N, sortie=None):
    """Piste musique de la vidéo coupée, préparée une fois (son/son.py du pipeline de Yoan : tempo ramené, boucle reprise
    à la 2e mesure, entrée et sortie en fondu, voix - 15 dB K hors parole, ducking de 2 dB pendant la parole), réglée sur
    la voix exacte du rendu (voix_coupee de la brique rendu). Le rendu et l'aperçu l'ajoutent telle quelle."""
    sys.path.insert(0, str(SK / "rendu" / "scripts"))
    import rendu as R
    import numpy as np
    sys.path.insert(0, str(P.EXE / "son"))
    Mu = SON["musique"]
    # sortie (versions d'essai) : la piste d'une version, dans son dossier (ses « sons » sont ceux du maître, partagés)
    if isinstance(ambiance, dict):   # sa musique à lui (sa Galerie) : le fichier donné par le plan, tempo inconnu
        src = Path(ambiance["fichier"])
        sortie = Path(sortie) if sortie else w / "sons" / "musique-galerie.wav"
    else:
        src = P.MOTEUR / "style" / Mu["ambiances"][ambiance]["fichier"]
        sortie = Path(sortie) if sortie else w / "sons" / f"musique-{ambiance}.wav"
    cle = hashlib.sha1(json.dumps([ambiance, N, Mu, (w / "filtre.txt").read_text(encoding="utf-8-sig"), src.stat().st_size]).encode()).hexdigest()[:12]
    meta = sortie.with_suffix(".json")
    if sortie.exists() and meta.exists() and lit(meta).get("cle") == cle:
        return {"fichier": str(sortie), "ambiance": ambiance, "cle": cle}
    ff = R.trouve_ffmpeg(); node = R.trouve_node(); biblio = R.bibliotheque(); C = R.constantes(node, biblio)
    info = lit(w / "info.json")
    cache = w / "rendu-cache"; cache.mkdir(exist_ok=True)
    v = R.voix_coupee(ff, w, info, N, C, cache)
    if isinstance(v, (str, Path)):
        x = subprocess.run([ff, "-v", "error", "-i", str(v), "-af", "pan=mono|c0=c0", "-ar", "48000", "-f", "f64le", "-"], capture_output=True, check=True)
        v = np.frombuffer(x.stdout, np.float64).copy()
    import son as S   # son.py du pipeline de Yoan (copie dans moteur/executeur/son) : musique() et boucle()
    m, mes = S.musique(len(v), v, ambiance)
    sortie.parent.mkdir(exist_ok=True)
    S.ecrire(m, sortie)
    ecrit(meta, {"cle": cle, "mesures": mes, "source": str(src.name)})
    return {"fichier": str(sortie), "ambiance": ambiance, "cle": cle}


def cmd_regarder(w, temps):
    """Une planche des images de la vidéo coupée aux instants donnés (s, temps de texte-plan.md), pour voir un geste de
    la main, un objet, la place libre autour de lui (regarder.py du planificateur de Yoan). Écrit animations-yoan/regard.png."""
    from PIL import Image, ImageDraw
    if not temps: echec(2, "REGARDER : donne 1 à 8 instants en secondes")
    T = Tete(w); ims = []
    tw, th = (270, 480) if H >= W else (480, 270)   # 16:9 en YouTube
    for t in temps[:8]:
        im = Image.fromarray(T._image(img(float(t)))).resize((tw, th)); ImageDraw.Draw(im).text((8, 8), f"{float(t):.1f} s", fill=(255, 220, 0)); ims.append(im)
    T.fin()
    pl = Image.new("RGB", (tw * min(4, len(ims)), th * ((len(ims) + 3) // 4)))
    for k, im in enumerate(ims): pl.paste(im, (tw * (k % 4), th * (k // 4)))
    d = w / "animations-yoan"; d.mkdir(exist_ok=True); pl.save(d / "regard.png")
    dire(f"PRÊT {d / 'regard.png'} ({len(ims)} images) : regarde-la avec Read")


# Montage simple (2026-12-06, retours de Yoan sur 5 vidéos : « simple », « juste les cuts », « captions classiques ») :
# les sous-titres de « Ce coach allait embaucher quelqu'un » (minuscules, Inter 800, 4 mots, la ligne entière d'un coup,
# crochets à l'encre), ni zoom ni animation, coupes franches, et l'écran partagé caméra en bas s'il a filmé son écran.
SIMPLE_SOUS_TITRES = {
    "police": "interSousTitres", "casse": "minuscules", "taille": 70, "interligne": 1.12, "interlettrage": 0, "motsMax": 4, "deuxLignes": None,
    "entree": {"flou": 0, "duree": 0.06, "montee": 0, "avance": 0.04, "courbe": "power2.out", "echelle": 1, "mode": "groupe"},
    "doreHalo": True,
    "crochets": {"mode": "encre"},
    "ombre": "0 2px 3px rgba(0,0,0,0.55), 0 2px 14px rgba(0,0,0,0.6)",
}
GARDES_SIMPLE = ("sous_titres", "sous_titres_hauteur")
VIDEOS = (".mov", ".mp4", ".m4v")


def cmd_simple(w, ecran=None):
    """Pose le montage simple d'un coup (réglage unique) ; rien n'est fabriqué. Réglages posés :
    - style-video.json : les sous-titres classiques (clé style.sousTitres, le reste gardé) ;
    - plan-montage.json : « montage »: « simple » (repère), « coupes »: « franches » (yoan.py valider laisse les coupes se voir), sous-titres automatiques,
      aucun geste (un plan existant est gardé à côté : plan-montage.avant-simple.json ; ses sous-titres restent) ;
    - écran partagé caméra en bas : ecran-partage.json déjà là (disposition bas), ou l'enregistrement donné (--ecran) ou
      le seul du dossier ecran/ du contenu (preparer --camera bas).
    Les coupes elles-mêmes (« garder tout sauf le début et la fin ») se règlent dans couper-silences."""
    sv_f = w / "style-video.json"
    sv = lit(sv_f, {}) if sv_f.exists() else {}
    st = sv.setdefault("style", {}).setdefault("sousTitres", {})
    for k, v in SIMPLE_SOUS_TITRES.items():
        st[k] = json.loads(json.dumps(v))
    sv.setdefault("pourquoi", "montage simple demandé par Yoan : juste les coupes, sous-titres classiques")
    ecrit(sv_f, sv)
    pf = w / P.PLAN
    base = {"contrat": "timeline/1", "montage": "simple", "densite": "sobre", "ambiance": None, "coupes": "franches", "elements": []}
    retires = []
    if pf.exists():
        tl = lit(pf)
        garde = [e for e in tl.get("elements", []) if e.get("type") in GARDES_SIMPLE]
        retires = [e.get("type", "?") for e in tl.get("elements", []) if e.get("type") not in GARDES_SIMPLE]
        if retires: shutil.copyfile(pf, w / "plan-montage.avant-simple.json")
        base["elements"] = garde
        base["ambiance"] = tl.get("ambiance") if isinstance(tl.get("ambiance"), dict) else None   # sa musique à lui reste
    if not any(e.get("type") == "sous_titres" for e in base["elements"]):
        base["elements"].append({"type": "sous_titres", "auto": True})
    ecrit(pf, base)
    # écran partagé caméra en bas
    dispo = "caméra seule (pas d'enregistrement d'écran)"
    if (w / "ecran-partage.json").exists() or ecran is None:
        if not (w / "ecran-partage.json").exists():
            dossier_ecran = w.resolve().parent.parent / "ecran"
            vus = sorted(x for x in dossier_ecran.glob("*") if x.suffix.lower() in VIDEOS) if dossier_ecran.is_dir() else []
            if len(vus) == 1: ecran = vus[0]
            elif len(vus) > 1: dire(f"AVERTISSEMENT {len(vus)} enregistrements d'écran dans {dossier_ecran} : relance avec --ecran <celui de ce tournage>")
    if (w / "ecran-partage.json").exists() or ecran is not None:
        EP = module_ecran_partage()
        try:
            if (w / "ecran-partage.json").exists() and ecran is None: EP.disposition(w, "bas")
            else: EP.preparer(w, ecran, None, "bas")
        except EP.Refus as e:
            echec(e.sortie, e.message)
        dispo = "écran partagé, écran en haut et caméra en bas"
    if retires: dire(f"   plan précédent gardé dans plan-montage.avant-simple.json ; retirés : {', '.join(retires)}")
    dire("   coupes : dans couper-silences, garde tout sauf le début et la fin s'il le demande (une prise)")
    dire(f"PRÊT montage simple : sous-titres classiques, coupes franches, aucun zoom ni animation, {dispo} ; "
         "lance « valider », puis « calques », les sous-titres et l'aperçu (pas de zooms)")


def cmd_ouvertures(w):
    """La liste fermée des ouvertures (modèles du Hook Lab) : pour chacun, quand il colle à une accroche, sa recette, ce
    qu'il prend dans le plan, et s'il a ouvert le reel d'essai d'avant (journal des ouvertures)."""
    import ouvertures as OUV
    C = OUV.catalogue(); rc, reel = OUV.reel_de(w)
    nom, prec = OUV.precedent(rc, reel)
    J = OUV.journal(rc)
    servis = {}
    for k, v in J.items():
        if k == reel: continue
        for m in v.get("modeles", {}).values(): servis.setdefault(m, []).append((v.get("le") or "", k))
    dire(f"# Ouvertures de la liste fermée ({len(C['modeles'])} modèles du Hook Lab)")
    dire(f"Règles : en versions d'essai, chaque accroche s'ouvre sur un modèle ; cinq modèles différents, une famille par vidéo ; "
         f"au plus {C['regles']['communs_max_avec_le_reel_precedent']} en commun avec le reel d'essai d'avant ; « defaut » : « le défaut ici serait X ».")
    if nom: dire(f"Reel d'essai d'avant : « {nom} » ({', '.join(f'{p} {m}' for p, m in sorted(prec['modeles'].items()))})")
    for mid, m in C["modeles"].items():
        der = sorted(servis.get(mid, []))
        etat = "au reel d'avant" if prec and mid in prec["modeles"].values() else (f"dernier emploi {der[-1][0][:10]} ({der[-1][1]})" if der else "jamais servi")
        dire(f"\n## {mid} : {m['nom']}  [famille {m['famille']} ; {etat}]")
        dire(f"Quand : {m['quand']}")
        dire(f"Recette : {m['recette']}")
        dire(f"Plan : {', '.join(m['requis'])}" + (f" (et {', '.join(m['permis'])})" if m["permis"] else "") + f" ; zoom {m['zoom']} ; sons : {m['sons']}")
        if m.get("ecart"): dire(f"Écart avec le Hook Lab : {m['ecart']}")
    dire("\n## Hors liste (le moteur ne sait pas encore les faire proprement)")
    for mid, why in C["hors_liste"].items(): dire(f"{mid} : {why}")
    dire(f"\nPRÊT {len(C['modeles'])} modèles ; format des clés : skill plan-montage-yoan, references/format.md (« hook sur un modèle »)")


def regler_style(w):
    """Style de CETTE vidéo appliqué (style-video.json ; en YouTube, format.json et la clé « youtube » du style d'abord),
    puis la définition de l'image qui en découle (W, H : 1080 x 1920, ou 1920 x 1080 en YouTube)."""
    global W, H
    P.style_video(w)   # sans fichier, rien ne change
    W, H = STYLE["format"]["largeur"], STYLE["format"]["hauteur"]


def main():
    if len(sys.argv) >= 3 and sys.argv[1] == "regarder":
        w = P.dossier_de(sys.argv[2])
        try:
            regler_style(w)
        except P.PlanFaux as e:
            echec(3, str(e))
        return cmd_regarder(w, sys.argv[3:])
    if len(sys.argv) >= 4 and sys.argv[1] == "cadre":
        w = P.dossier_de(sys.argv[2])
        if not (w / "words.cut.json").exists(): echec(2, f"DOSSIER_INCONNU : {w} (couper-silences d'abord)")
        regler_style(w)
        return cmd_cadre(w, sys.argv[3:])
    if len(sys.argv) >= 3 and sys.argv[1] == "simple":
        w = P.dossier_de(sys.argv[2])
        if not (w / "words.cut.json").exists(): echec(2, f"DOSSIER_INCONNU : {w} (couper-silences d'abord)")
        a = sys.argv[3:]; ecran = None
        if "--ecran" in a:
            i = a.index("--ecran"); ecran = Path(a[i + 1]).expanduser() if i + 1 < len(a) else None
            if ecran is None or not ecran.is_file(): echec(2, f"ECRAN_INTROUVABLE : {ecran}")
        return cmd_simple(w, ecran)
    if len(sys.argv) >= 3 and sys.argv[1] == "ouvertures":
        return cmd_ouvertures(P.dossier_de(sys.argv[2]))
    if len(sys.argv) < 3 or sys.argv[1] not in ("texte", "valider", "zooms", "calques", "sons", "zone"):
        echec(2, __doc__)
    w = P.dossier_de(sys.argv[2])
    if not (w / "words.cut.json").exists(): echec(2, f"DOSSIER_INCONNU : {w} (couper-silences d'abord)")
    try:
        regler_style(w)   # réglages de CETTE vidéo ; 1920 x 1080 en YouTube (format.json)
        {"texte": cmd_texte, "valider": cmd_valider, "zooms": cmd_zooms, "calques": cmd_calques, "sons": cmd_sons, "zone": cmd_zone}[sys.argv[1]](w)
    except P.PlanFaux as e:
        echec(3, str(e))
    except VT.Faute as e:
        echec(3, f"PLAN_REFUSÉ {e}")


if __name__ == "__main__":
    main()
