#!/usr/bin/env python3
"""ecran_partage.py : la brique « écran partagé » du monteur de Yoan (skill ecran-partage).

Le format : sa caméra en haut (l'iPhone, son micro), son écran en bas (un enregistrement de la fenêtre du navigateur,
fait en même temps sur le Mac). Les deux fichiers sont filmés séparément ; cette brique les cale l'un sur l'autre par le
son, choisit le cadre de chaque moitié et écrit `<nom>-montage/ecran-partage.json`. Elle ne fabrique aucune vidéo :
l'image composée est faite par la brique rendu (aperçu, planche, rendu final) dans son propre passage, depuis les deux
originaux, AVANT les coupes de couper-silences. Une coupe s'applique donc aux deux moitiés en même temps.

  ecran_partage.py preparer <dossier>-montage <enregistrement d'écran> [--decalage S] [--camera haut|bas]
      synchro par le son (corrélation des deux pistes ; refus si elle n'est pas sûre), cadre de la caméra sur son
      visage (Apple Vision), cadre de l'écran (rempli ou ajusté sans déformation), écrit ecran-partage.json.
      --decalage S : décalage donné à la main (secondes de l'écran pour la première image de la caméra), sans mesure.
      --camera bas : sa caméra en bas et son écran en haut (défaut : caméra en haut).
  ecran_partage.py disposition <dossier>-montage haut|bas|haut-gauche|haut-droite|bas-gauche|bas-droite|auto
      change la place de la caméra d'un écran partagé déjà préparé (sans refaire la synchro) : aperçu, planche et rendu
      final la suivent ; refais ensuite les animations et les sous-titres (la tête a changé de place).
      haut, bas : vidéo verticale (caméra en haut ou en bas) ; un coin : vidéo YouTube (sa caméra dans ce coin) ;
      auto : le coin où son écran est le plus vide.
  ecran_partage.py synchro <video camera> <enregistrement d'écran>
      la mesure seule (rien n'est écrit) : décalage, précision, accord des passages.
  ecran_partage.py image <dossier>-montage <instant source en s> <sortie.png>
      une image composée (1080 x 1920, ou 1920 x 1080 en YouTube) à cet instant de la vidéo de la caméra.

Vidéo YouTube (format.json du dossier, écrit par format.py de la brique rendu) : la même synchro et les mêmes cadres, mais
une autre composition en 1920 x 1080 : son écran prend tout le cadre (recadré s'il ne perd presque rien, sinon ajusté
entier sur un fond de la couleur de ses bords ; jamais déformé), sa caméra recadrée sur son visage se pose en vignette
à coins arrondis (bordure discrète, ombre douce) dans un coin, choisi là où son écran est le plus vide (camera_coin).
Géométrie : clé youtube.ecranPartage du style de Yoan (skill animations-yoan, style.json).

Sorties : PRÊT ... ; codes : 2 fichier manquant ou illisible, 3 synchro impossible ou pas sûre (le message dit
pourquoi et quoi faire), 5 échec d'un outil, 7 outil manquant.

Conventions de temps (toutes en secondes) : `debut_ecran_s` = l'instant de l'enregistrement d'écran (depuis sa
première image) qui correspond à la première image de la caméra. Négatif : l'écran a commencé après la caméra (son
début est complété par sa première image figée).
"""
import json, math, os, re, shutil, subprocess, sys, tempfile
from datetime import datetime
from pathlib import Path

FPS = 30
W, H = 1080, 1920
HAUT = 960                      # hauteur de chaque moitié ; la jointure est à y 960
FICHIER = "ecran-partage.json"
SR = 8000                       # fréquence d'analyse du son pour la synchro
DECALAGE_MAX = 120.0            # s : on cherche le décalage dans ±2 minutes (les deux enregistrements partent ensemble)
RAPPORT_MIN = 3.0               # pic de corrélation au moins 3 fois plus haut que le meilleur autre pic
ACCORD_MAX = 0.040              # s : écart toléré entre le décalage global et celui de chaque passage
PASSAGE = 12.0                  # s : longueur d'un passage de contrôle
RECOUVREMENT_MIN = 6.0          # s de son commun au minimum
REMPLIR_PERTE = 0.12            # un écran dont le cadre perdrait au plus 12 % de largeur ou de hauteur est rempli
TETE_CIBLE = 470.0              # px : hauteur cheveux-menton visée dans la moitié haute (1080 x 960)
CHEVEUX_CIBLE = 350.0           # px : haut des cheveux dans la moitié haute : le CTA (consigne, mot, ligne du bas : ~300 px)
                                #      tient au-dessus de sa tête, et la tête passe devant la 2e ligne du titre du hook
ZOOM_MAX = 1.6                  # au plus 1,6 fois plus serré que la largeur de la caméra (au-delà, l'image s'abîme)
AGRANDI_MAX = 1.25              # caméra en largeur (webcam du Mac, 1920 x 1080) : au plus 1,25 px de sortie par px filmé
TETE_PLACE_MIN = 300.0          # px au-dessus des cheveux dans la moitié haute pour le CTA ; en dessous : avertissement
ZONE_CLAIR = 222                # écran : un pixel du tableau blanc de la mindmap (canal le plus sombre au moins à ce niveau,
ZONE_GRIS = 16                  #   et canaux à moins de 16 l'un de l'autre : fond blanc cassé et quadrillage clair)
ZONE_MIN = 0.12                 # la zone de la mindmap couvre au moins 12 % de l'écran et le tableau en remplit 60 %
# Le style du format pour les animations de Yoan (fusionné sous son style-video.json, qui passe devant) : ce qui se pose
# d'habitude sur son visage ou sa poitrine va sur la jointure, entre son menton et le haut de l'écran.
STYLE_FORMAT = {
    "sousTitres": {"top": 882,                   # bloc de 2 lignes de 70 px (interligne 1,12) centré sur y 960
                   "accentFort": {"top": 856}},  # 2 lignes de 104 px centrées sur la jointure
    "hook": {"secondaire": {"centreY": 960,      # le hook secondaire (d'habitude sur sa poitrine, y 1390) : néon
                            "instagram": {"centreY": 960}}},   # et texte natif d'Instagram
}
# Caméra en bas, écran en haut (2026-12-06, « Ce coach allait embaucher quelqu'un », « Tes meilleures idées de
# contenu ») : les sous-titres se posent en haut de sa caméra, au-dessus de sa tête, sans cacher son écran (y 995, rendu
# validé par Yoan) ; le hook secondaire reste sur la jointure.
STYLE_FORMAT_BAS = {
    "sousTitres": {"top": 995, "accentFort": {"top": 990}},
    "hook": {"secondaire": {"centreY": 960, "instagram": {"centreY": 960}}},
}
DISPOSITIONS = ("haut", "bas")


def style_format(position):
    return json.loads(json.dumps(STYLE_FORMAT_BAS if position == "bas" else STYLE_FORMAT))


def position_camera(d):
    """« haut » (défaut, et tout fichier écrit avant le 2026-12-06) ou « bas »."""
    p = d.get("camera_position", "haut")
    if p not in DISPOSITIONS:
        raise Refus("ECRAN_PARTAGE_ILLISIBLE", f"ECRAN_PARTAGE_ILLISIBLE : camera_position « {p} » (haut ou bas)", 3)
    return p


def dire(m=""):
    print(m, flush=True)


class Refus(Exception):
    def __init__(self, code, message, sortie=3):
        super().__init__(message)
        self.code, self.message, self.sortie = code, message, sortie


def echec(code, m):
    dire(m); sys.exit(code)


# ------------------------------------------------------------------------------------------------ outils
def ffmpeg():
    for c in [os.environ.get("FFMPEG"), shutil.which("ffmpeg"), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]:
        if c and Path(c).exists():
            return c
    raise Refus("OUTIL_MANQUANT", "OUTIL_MANQUANT ffmpeg : installe ffmpeg (brew install ffmpeg).", 7)


def ffprobe():
    f = Path(ffmpeg()).with_name("ffprobe")
    return str(f) if f.exists() else (shutil.which("ffprobe") or "ffprobe")


def sonde(fichier):
    """Flux d'un fichier : largeur et hauteur affichées (rotation comprise), débuts de la vidéo et du son, durée."""
    r = subprocess.run([ffprobe(), "-v", "error", "-show_entries",
                        "stream=index,codec_type,width,height,start_time,duration:stream_side_data=rotation:format=duration,start_time",
                        "-of", "json", str(fichier)], capture_output=True, text=True)
    if r.returncode != 0:
        raise Refus("FICHIER_ILLISIBLE", f"FICHIER_ILLISIBLE : {fichier} n'est pas une vidéo lisible.", 2)
    d = json.loads(r.stdout or "{}")
    v = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in d.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not v:
        raise Refus("FICHIER_ILLISIBLE", f"FICHIER_ILLISIBLE : {fichier} n'a pas d'image.", 2)
    rot = 0
    for sd in v.get("side_data_list") or []:
        if "rotation" in sd:
            rot = int(float(sd["rotation"]))
    w_, h_ = int(v["width"]), int(v["height"])
    if abs(rot) % 180 == 90:
        w_, h_ = h_, w_
    f = lambda x, d=0.0: float(x) if x not in (None, "N/A") else d
    fmt = d.get("format", {})
    return dict(largeur=w_, hauteur=h_, video0=f(v.get("start_time")), son0=f(a.get("start_time")) if a else None,
                debut=f(fmt.get("start_time")), duree=f(fmt.get("duration")), son=a is not None)


# ------------------------------------------------------------------------------------------------ synchro par le son
def lit_son(fichier):
    """Le son en mono, 8 kHz, flottant, depuis son premier échantillon (instant `son0` du fichier)."""
    import numpy as np
    r = subprocess.run([ffmpeg(), "-nostdin", "-v", "error", "-i", str(fichier), "-vn", "-map", "0:a:0", "-ac", "1",
                        "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    if r.returncode != 0:
        raise Refus("SON_ILLISIBLE", f"SON_ILLISIBLE : je n'arrive pas à lire le son de {Path(fichier).name}.", 2)
    x = np.frombuffer(r.stdout, np.float32).astype(np.float64)
    if len(x) < SR:
        raise Refus("SON_TROP_COURT", f"SYNCHRO_IMPOSSIBLE : le son de {Path(fichier).name} dure moins d'une seconde.")
    return x - x.mean()


def _blanchi(x):
    """Passe-haut doux (le grave des deux micros diffère le plus) ; le reste est fait par la pondération PHAT."""
    import numpy as np
    y = np.empty_like(x); y[0] = x[0]; y[1:] = x[1:] - 0.97 * x[:-1]
    return y


def correlation(a, b, max_lag):
    """GCC-PHAT : rend (lags en échantillons, corrélation) pour b(t + lag) ~ a(t), lag dans ±max_lag."""
    import numpy as np
    n = 1 << int(math.ceil(math.log2(len(a) + len(b))))
    A = np.fft.rfft(_blanchi(a), n); B = np.fft.rfft(_blanchi(b), n)
    X = B * np.conj(A)
    X /= np.abs(X) + 1e-12
    c = np.fft.irfft(X, n)
    m = min(int(max_lag), n // 2 - 1)
    lags = np.concatenate([np.arange(-m, 0), np.arange(0, m + 1)])
    vals = np.concatenate([c[-m:], c[:m + 1]])
    return lags, vals


def pic(lags, vals, exclure):
    """Le plus haut pic (affiné par une parabole), et le rapport au meilleur autre pic hors de ±exclure échantillons."""
    import numpy as np
    i = int(np.argmax(vals))
    p1 = float(vals[i])
    masque = np.abs(lags - lags[i]) > exclure
    p2 = float(vals[masque].max()) if masque.any() else 0.0
    d = 0.0
    if 0 < i < len(vals) - 1:
        y0, y1, y2 = vals[i - 1], vals[i], vals[i + 1]
        den = y0 - 2 * y1 + y2
        if den < 0:
            d = 0.5 * (y0 - y2) / den
    return float(lags[i]) + d, p1, (p1 / p2 if p2 > 1e-12 else float("inf"))


def mesurer(camera, ecran):
    """Décalage du son de l'écran par rapport à celui de la caméra : L (s) tel que écran(t + L) = caméra(t), temps
    comptés depuis le premier échantillon de chaque piste. Contrôlé sur des passages indépendants. Refus si pas sûr."""
    import numpy as np
    sc, se = sonde(camera), sonde(ecran)
    if not sc["son"]:
        raise Refus("SANS_SON", "SYNCHRO_IMPOSSIBLE : la vidéo de ta caméra n'a pas de son. Je cale les deux vidéos sur le son : "
                                "filme avec le micro de l'iPhone allumé.")
    if not se["son"]:
        raise Refus("SANS_SON", "SYNCHRO_IMPOSSIBLE : l'enregistrement d'écran n'a pas de son. Dans l'enregistreur d'écran, "
                                "garde le micro du Mac dans les sources audio, puis refilme.")
    a, b = lit_son(camera), lit_son(ecran)
    if float(np.sqrt((a ** 2).mean())) < 1e-4 or float(np.sqrt((b ** 2).mean())) < 1e-4:
        raise Refus("SON_MUET", "SYNCHRO_IMPOSSIBLE : une des deux pistes est muette (micro coupé ?) : rien pour les caler.")
    lags, vals = correlation(a, b, DECALAGE_MAX * SR)
    L, p1, rapport = pic(lags, vals, int(0.1 * SR))
    Ls = L / SR
    # Ce que les deux pistes ont en commun (temps de la caméra)
    t0, t1 = max(0.0, -Ls), min(len(a) / SR, len(b) / SR - Ls)
    if t1 - t0 < RECOUVREMENT_MIN:
        raise Refus("PAS_ASSEZ", f"SYNCHRO_IMPOSSIBLE : les deux enregistrements n'ont que {max(0.0, t1 - t0):.1f} s en commun "
                                 f"(il en faut {RECOUVREMENT_MIN:g}) : ce n'est sans doute pas le même tournage.")
    # Passages de contrôle : jusqu'à 5, répartis sur le son commun, chacun mesuré seul autour du décalage global
    n = max(1, min(5, int((t1 - t0) // PASSAGE)))
    passages = []
    for k in range(n):
        c0 = t0 + (t1 - t0) * (k + 0.5) / n - PASSAGE / 2
        c0 = max(t0, min(c0, t1 - PASSAGE)) if t1 - t0 > PASSAGE else t0
        c1 = min(t1, c0 + PASSAGE)
        ia, ja = int(c0 * SR), int(c1 * SR)
        marge = int(0.5 * SR)
        ib, jb = int((c0 + Ls) * SR) - marge, int((c1 + Ls) * SR) + marge
        ib0 = max(0, ib)
        seg_a, seg_b = a[ia:ja], b[ib0:max(ib0, jb)]
        if len(seg_a) < SR or len(seg_b) < SR or np.sqrt((seg_a ** 2).mean()) < 1e-4:
            continue
        lg, vl = correlation(seg_a, seg_b, len(seg_b))
        # lg : décalage dans le morceau ; décalage absolu = lg + ib0 - ia
        absolu = lg + ib0 - ia
        garde = np.abs(absolu - L) <= 0.5 * SR
        if not garde.any():
            continue
        l_k, _, r_k = pic(absolu[garde], vl[garde], int(0.05 * SR))
        passages.append(dict(debut_s=round(c0, 2), fin_s=round(c1, 2), decalage_s=round(l_k / SR, 4), rapport=round(min(r_k, 99.0), 2)))
    surs = [p for p in passages if abs(p["decalage_s"] - Ls) <= ACCORD_MAX]
    ecart = max((abs(p["decalage_s"] - Ls) for p in passages), default=0.0)
    derive = (max(p["decalage_s"] for p in surs) - min(p["decalage_s"] for p in surs)) if surs else 0.0
    mesure = dict(decalage_s=round(Ls, 4), rapport_pic=round(min(rapport, 99.0), 2), passages=passages,
                  passages_d_accord=len(surs), ecart_max_ms=round(ecart * 1000, 1), derive_ms=round(derive * 1000, 1),
                  commun_s=round(t1 - t0, 1), camera=sc, ecran=se)
    besoin = 1 if n == 1 else max(2, math.ceil(0.6 * len(passages)))
    if rapport < RAPPORT_MIN or len(surs) < besoin:
        raison = (f"le meilleur calage n'est que {rapport:.1f} fois au-dessus des autres (il faut {RAPPORT_MIN:g})" if rapport < RAPPORT_MIN
                  else f"seulement {len(surs)} passage(s) sur {len(passages)} donnent le même calage à {ACCORD_MAX * 1000:.0f} ms près")
        raise Refus("SYNCHRO_INCERTAINE", "SYNCHRO_INCERTAINE : je n'arrive pas à caler l'enregistrement d'écran sur ta vidéo par le son "
                                         f"({raison}). Vérifie que c'est le bon enregistrement d'écran, avec le micro du Mac allumé ; "
                                         "au prochain tournage, un clap des mains au début aide.", 3)
    mesure["precision_ms"] = round(max(1000.0 / SR, ecart * 1000, derive * 1000), 1)
    return mesure


# ------------------------------------------------------------------------------------------------ même horodatage
# L'enregistreur avec une piste par source (29/11/2026 : webcam du Mac et écran dans OBS) nomme ses fichiers
# « 2026-11-23 14-30-05 cam.mov » et « 2026-11-23 14-30-05 screen.mov » : partis du même instant, ils sont calés d'office
# (décalage 0). La synchro par le son reste le contrôle : elle doit trouver 0 ; si elle ne peut pas mesurer (pistes muettes),
# l'horodatage suffit.
HORO = re.compile(r"^(\d{4}-\d{2}-\d{2}[ _T]\d{2}-\d{2}-\d{2}(?:\.\d+)?)[ _-](cam|camera|webcam|screen|ecran|display)(?:-\d+)?\.(mp4|mov)$", re.I)


def horodatage_commun(camera, ecran):
    """L'horodatage commun d'une caméra « ... cam » et d'un écran « ... screen » du même enregistrement, sinon None."""
    a, b = HORO.match(Path(camera).name), HORO.match(Path(ecran).name)
    if not a or not b:
        return None
    ha, hb = re.sub(r"[_T]", " ", a.group(1)), re.sub(r"[_T]", " ", b.group(1))
    cam = a.group(2).lower() in ("cam", "camera", "webcam")
    scr = b.group(2).lower() in ("screen", "ecran", "display")
    return ha if ha == hb and cam and scr else None


# ------------------------------------------------------------------------------------------------ cadres
def _extrait(fichier, t, largeur, sdr=""):
    """Une image (RGB numpy) du fichier à l'instant t (s depuis le début du fichier), mise à `largeur` de large."""
    import numpy as np
    from PIL import Image
    with tempfile.TemporaryDirectory(prefix="ecran-partage-") as d:
        png = Path(d) / "i.png"
        vf = (sdr + "," if sdr else "") + f"scale={largeur}:-2:flags=bicubic"
        r = subprocess.run([ffmpeg(), "-nostdin", "-v", "error", "-y", "-ss", f"{max(0.0, t):.4f}", "-i", str(fichier),
                            "-frames:v", "1", "-vf", vf, str(png)], capture_output=True)
        if r.returncode != 0 or not png.exists():
            return None
        return np.asarray(Image.open(png).convert("RGB"))


def _cgimage(rgb):
    import Quartz
    import numpy as np
    rgb = np.ascontiguousarray(rgb); h, w = rgb.shape[:2]; data = rgb.tobytes()
    prov = Quartz.CGDataProviderCreateWithData(None, data, len(data), None)
    return Quartz.CGImageCreate(w, h, 8, 24, w * 3, Quartz.CGColorSpaceCreateDeviceRGB(), Quartz.kCGImageAlphaNone, prov, None,
                                False, Quartz.kCGRenderingIntentDefault)


def _visage(rgb):
    """(haut des cheveux, bas du visage, centre x) en px de l'image, par Apple Vision ; None si personne."""
    import numpy as np
    import Quartz, Vision
    from PIL import Image
    cg = _cgimage(rgb); h, w = rgb.shape[:2]
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(cg, {}).performRequests_error_([req], None)
    if not req.results():
        return None
    b = max(req.results(), key=lambda r: r.boundingBox().size.width).boundingBox()
    cx = (b.origin.x + b.size.width / 2) * w
    bas = (1 - b.origin.y) * h
    haut_visage = (1 - b.origin.y - b.size.height) * h
    # le haut des cheveux : masque de personne Apple Vision dans une bande autour du visage
    seg = Vision.VNGeneratePersonSegmentationRequest.alloc().initWithCompletionHandler_(None)
    seg.setQualityLevel_(0)
    seg.setOutputPixelFormat_(Quartz.kCVPixelFormatType_OneComponent8)
    hd = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(cg, {})
    ok, _ = hd.performRequests_error_([seg], None)
    cheveux = max(0.0, haut_visage - 0.45 * b.size.height * h)
    if ok and seg.results():
        pb = seg.results()[0].pixelBuffer()
        mw = Quartz.CVPixelBufferGetWidth(pb); mh = Quartz.CVPixelBufferGetHeight(pb)
        Quartz.CVPixelBufferLockBaseAddress(pb, 1)
        bpr = Quartz.CVPixelBufferGetBytesPerRow(pb)
        arr = np.frombuffer(Quartz.CVPixelBufferGetBaseAddress(pb).as_buffer(bpr * mh), dtype=np.uint8).reshape(mh, bpr)[:, :mw].copy()
        Quartz.CVPixelBufferUnlockBaseAddress(pb, 1)
        m = np.asarray(Image.fromarray(arr).resize((w, h), Image.BILINEAR)) > 127
        x0, x1 = int(max(0, cx - b.size.width * w * 0.4)), int(min(w, cx + b.size.width * w * 0.4))
        rows = np.where(m[:, x0:x1].any(1))[0]
        rows = rows[rows < haut_visage] if len(rows) else rows
        if len(rows):
            cheveux = float(rows[0])
    return cheveux, bas, cx


def conversion_sdr(camera, w):
    """La conversion HDR -> SDR du rendu pour une caméra d'iPhone en HDR (table dans rendu-cache), « » sinon."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "rendu" / "scripts"))
    import rendu as R
    cache = Path(w) / "rendu-cache"; cache.mkdir(parents=True, exist_ok=True)
    return R.vers_sdr(ffmpeg(), camera, cache)


def instants_garde(w, duree):
    """Instants (s, vidéo de la caméra) où regarder le visage : au milieu des passages gardés par les coupes s'il y en
    a, sinon répartis sur la vidéo."""
    e = Path(w) / "edl.json"
    try:
        segs = json.loads(e.read_text())["segments"]
        ts = [(s["srcInF"] + s["srcOutF"]) / 2 / FPS for s in segs if s["srcOutF"] - s["srcInF"] >= FPS // 2]
        if ts:
            pas = max(1, len(ts) // 7)
            return ts[::pas][:9]
    except Exception:
        pass
    return [duree * (k + 0.5) / 7 for k in range(7)]


def cadre_camera(camera, w, sc):
    """Le cadre de la caméra pour la moitié haute (rapport 9:8) : centré sur son visage, cheveux vers y 350 de la moitié,
    tête et épaules à la taille de son cadre habituel ; fixe pendant toute la vidéo. En px de la caméra (rotation comprise)."""
    W0, H0 = sc["largeur"], sc["hauteur"]
    sdr = conversion_sdr(camera, w)
    ech = 1080.0 / W0
    Hs = H0 * ech
    mesures = []
    for t in instants_garde(w, sc["duree"]):
        img = _extrait(camera, t, 1080, sdr)
        if img is None:
            continue
        try:
            v = _visage(img)
        except Exception:
            v = None
        if v:
            mesures.append(v)
    note = None
    # Caméra en largeur (webcam du Mac) : le cadre 9:8 ne peut pas être plus haut que l'image (zoom au moins HAUT / Hs),
    # et la limite d'agrandissement se compte en px filmés (1920 px de large valent plus que 1080).
    z_min = max(1.0, HAUT / Hs)
    z_max = ZOOM_MAX if H0 >= W0 else max(ZOOM_MAX, AGRANDI_MAX / ech)
    if mesures:
        med = lambda i: sorted(m[i] for m in mesures)[len(mesures) // 2]
        cheveux, menton, cx = med(0), med(1), med(2)
        tete = max(60.0, menton - cheveux)
        z = max(z_min, min(z_max, TETE_CIBLE / tete))
        # le visage entier dans le cadre : pas plus serré que ce que permet la place sous ses cheveux
        if (menton - cheveux) * z > HAUT - CHEVEUX_CIBLE * 0.5:
            z = max(z_min, (HAUT - CHEVEUX_CIBLE * 0.5) / tete)
    else:
        cheveux, menton, cx, z = Hs * 0.2, Hs * 0.45, 540.0, z_min
        note = "visage introuvable sur la caméra : cadre centré en haut de l'image"
    cw, ch = 1080.0 / z, HAUT / z
    if ch > Hs:   # garde-fou : jamais plus haut que l'image
        ch = Hs; cw = ch * 1080.0 / HAUT
    x0 = max(0.0, min(cx - cw / 2, 1080.0 - cw))
    y0 = max(0.0, min(cheveux - CHEVEUX_CIBLE / z, Hs - ch))
    pair = lambda v: int(round(v / ech / 2)) * 2
    # exactement 9:8 en px pairs (18 k x 16 k) : la mise à 1080 x 960 ne déforme rien
    k = max(1, int(min(cw / ech / 18, ch / ech / 16, W0 / 18, H0 / 16)))
    c = dict(x=pair(x0), y=pair(y0), largeur=18 * k, hauteur=16 * k)
    c["x"] = max(0, min(c["x"] + (pair(cw) - c["largeur"]) // 4 * 2, W0 - c["largeur"]))
    c["y"] = max(0, min(c["y"], H0 - c["hauteur"]))
    vu = dict(cheveux_y=round((cheveux - y0) * z), menton_y=round((menton - y0) * z), zoom=round(z, 3), mesures=len(mesures))
    if mesures and vu["cheveux_y"] < TETE_PLACE_MIN:
        note = (f"ta tête est près du haut de l'image de ta caméra (cheveux à y {vu['cheveux_y']} de la moitié haute) : peu de place "
                "pour la consigne du CTA au-dessus d'elle ; au prochain tournage, laisse plus d'espace au-dessus de ta tête")
    if mesures and vu["menton_y"] > HAUT:
        note = f"le bas de ton visage sort du cadre (menton à y {vu['menton_y']}) : regarde la planche"
    return c, vu, note


def _composantes(m):
    """Étiquettes des zones connexes (4 voisins) d'un masque booléen : (tableau d'étiquettes, nombre)."""
    import numpy as np
    try:
        from scipy import ndimage
        return ndimage.label(m)
    except Exception:
        pass
    h, w = m.shape
    lab = np.zeros((h, w), np.int32); n = 0
    for y0 in range(h):
        for x0 in range(w):
            if not m[y0, x0] or lab[y0, x0]:
                continue
            n += 1; pile = [(y0, x0)]; lab[y0, x0] = n
            while pile:
                y, x = pile.pop()
                for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= yy < h and 0 <= xx < w and m[yy, xx] and not lab[yy, xx]:
                        lab[yy, xx] = n; pile.append((yy, xx))
    return lab, n


def zone_mindmap(ecran, se, n_images=5):
    """La zone du tableau de la mindmap dans un enregistrement de tout l'écran (ou d'une fenêtre avec sa barre d'outils) :
    la plus grande étendue de fond blanc cassé (cartes et quadrillage compris), stable sur plusieurs images. Rend
    (x, y, largeur, hauteur) en px de l'enregistrement, ou None quand le tableau remplit déjà presque toute l'image ou
    qu'on ne le trouve pas (on garde alors l'image entière)."""
    import numpy as np
    larg = 384
    masques = []
    for k in range(n_images):
        img = _extrait(ecran, se["duree"] * (k + 0.5) / n_images, larg)
        if img is None:
            continue
        x = img.astype(int)
        masques.append((x.min(2) >= ZONE_CLAIR) & (x.max(2) - x.min(2) <= ZONE_GRIS))
    if not masques:
        return None
    h = min(m.shape[0] for m in masques)
    m = np.mean([mm[:h] for mm in masques], axis=0) >= 0.5
    # referme les trous laissés par le texte et les traits (1 px à cette échelle)
    from PIL import Image, ImageFilter
    im = Image.fromarray((m * 255).astype(np.uint8))
    m = np.asarray(im.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))) > 127
    lab, n = _composantes(m)
    if not n:
        return None
    tailles = np.bincount(lab.ravel())[1:]
    i = int(np.argmax(tailles)) + 1
    ys, xs = np.where(lab == i)
    y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
    # rogne les bords où le tableau ne remplit pas la moitié de la ligne ou de la colonne (texte blanc d'une fenêtre
    # voisine qui touche le tableau)
    c = lab == i
    for _ in range(3):
        while x1 - x0 > 2 and c[y0:y1, x0].mean() < 0.5: x0 += 1
        while x1 - x0 > 2 and c[y0:y1, x1 - 1].mean() < 0.5: x1 -= 1
        while y1 - y0 > 2 and c[y0, x0:x1].mean() < 0.5: y0 += 1
        while y1 - y0 > 2 and c[y1 - 1, x0:x1].mean() < 0.5: y1 -= 1
    aire = (y1 - y0) * (x1 - x0)
    tailles[i - 1] = int(c[y0:y1, x0:x1].sum())
    if aire < ZONE_MIN * m.size or tailles[i - 1] < 0.6 * aire:
        return None
    if aire > 0.95 * m.size:
        return None
    ech = se["largeur"] / larg
    pair = lambda v: int(round(v * ech / 2)) * 2
    marge = 1   # une cellule à l'intérieur : jamais le bord de la fenêtre
    zx, zy = pair(x0 + marge), pair(y0 + marge)
    zl = min(pair(x1 - x0 - 2 * marge), se["largeur"] - zx)
    zh = min(pair(y1 - y0 - 2 * marge), se["hauteur"] - zy)
    return dict(x=zx, y=zy, largeur=zl, hauteur=zh)


def cadre_ecran(ecran, se):
    """Par défaut, la zone de la mindmap seule (un enregistrement de tout l'écran est recadré sur elle) ; puis remplir la
    moitié basse (léger recadrage au centre) si elle a presque son rapport, sinon l'ajuster entière sur un fond de la
    couleur de ses bords. Jamais déformé."""
    import numpy as np
    try:
        zone = zone_mindmap(ecran, se)
    except Exception:
        zone = None
    zl, zh = (zone["largeur"], zone["hauteur"]) if zone else (se["largeur"], se["hauteur"])
    r_e, r_t = zl / zh, W / HAUT
    perte = 1 - min(r_e, r_t) / max(r_e, r_t)
    mode = "remplir" if perte <= REMPLIR_PERTE else "ajuster"
    fond = "#000000"
    img = _extrait(ecran, se["duree"] / 2, se["largeur"] if zone else min(1080, se["largeur"]))
    if img is not None:
        if zone:
            img = img[zone["y"]:zone["y"] + zh, zone["x"]:zone["x"] + zl]
        bord = np.concatenate([img[0], img[-1], img[:, 0], img[:, -1]]).astype(int)
        r, g, b = (int(np.median(bord[:, k])) for k in range(3))
        fond = f"#{r:02x}{g:02x}{b:02x}"
    return dict(mode=mode, fond=fond, largeur=se["largeur"], hauteur=se["hauteur"], perte=round(perte, 3), zone=zone)


# ------------------------------------------------------------------------------------------------ le fichier du dossier
def actif(w):
    return (Path(w) / FICHIER).exists()


def lire(w):
    p = Path(w) / FICHIER
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        raise Refus("ECRAN_PARTAGE_ILLISIBLE", f"ECRAN_PARTAGE_ILLISIBLE : {p} ({e}) : relance « ecran_partage.py preparer ».", 3)
    for k in ("ecran", "debut_ecran_s", "camera", "cadre_ecran"):
        if k not in d:
            raise Refus("ECRAN_PARTAGE_ILLISIBLE", f"ECRAN_PARTAGE_ILLISIBLE : {p} sans « {k} » : relance « ecran_partage.py preparer ».", 3)
    d["ecran"] = str(fichier_ecran(w, d))
    return d


def fichier_ecran(w, d):
    """L'enregistrement d'écran : le chemin noté, sinon le même nom dans le dossier ecran/ du contenu (dossier déplacé)."""
    note = Path(str(d["ecran"]))
    if note.is_file():
        return note
    voisin = Path(w).resolve().parent.parent / "ecran" / note.name
    if voisin.is_file():
        return voisin
    raise Refus("ECRAN_INTROUVABLE", f"ECRAN_INTROUVABLE : {note} (l'enregistrement d'écran a été déplacé ?)", 2)


def _chemin_graphe(p):
    s = str(p)
    if any(c in s for c in "'\\\n"):
        raise Refus("CHEMIN_ILLISIBLE", f"CHEMIN_ILLISIBLE : le nom de l'enregistrement d'écran contient une apostrophe ou un "
                                        f"caractère que le rendu ne sait pas lire : renomme-le ({Path(s).name}).", 2)
    return s


def _couleur(h):
    return "0x" + h.lstrip("#")


# ------------------------------------------------------------------------------------------------ vidéo YouTube (16:9)
L169, H169 = 1920, 1080
STYLE_JSON = Path(__file__).resolve().parents[2] / "animations-yoan" / "moteur" / "style" / "style.json"
COINS = ("haut-gauche", "haut-droite", "bas-gauche", "bas-droite")


def format_youtube(w):
    """Le dossier est-il une vidéo YouTube (format.json écrit par format.py de la brique rendu) ?"""
    f = Path(w) / "format.json"
    if not f.exists():
        return False
    try:
        return json.loads(f.read_text(encoding="utf-8-sig")).get("format") == "youtube"
    except Exception:
        return False


def reglages_youtube():
    """La géométrie de l'écran partagé en 16:9 : clé youtube.ecranPartage du style de Yoan (la seule source)."""
    try:
        r = json.loads(STYLE_JSON.read_text(encoding="utf-8"))["youtube"]["ecranPartage"]
        r["camera"]["largeur"], r["coins"]
    except Exception as e:
        raise Refus("STYLE_MANQUANT", f"STYLE_MANQUANT : youtube.ecranPartage absent de {STYLE_JSON} ({e})", 2)
    return r


def coin_camera(d, reg=None):
    """Le coin de sa caméra en YouTube : celui noté (camera_coin), sinon le premier de la liste du style."""
    reg = reg or reglages_youtube()
    c = d.get("camera_coin") or reg["coins"][0]
    if c not in COINS:
        raise Refus("ECRAN_PARTAGE_ILLISIBLE", f"ECRAN_PARTAGE_ILLISIBLE : camera_coin « {c} » ({', '.join(COINS)})", 3)
    return c


def vignette(d, reg=None):
    """(x, y, largeur, hauteur) de la vignette de sa caméra dans l'image 1920 x 1080."""
    reg = reg or reglages_youtube()
    cam, coin = reg["camera"], coin_camera(d, reg)
    lv, hv, m = int(cam["largeur"]), int(cam["hauteur"]), int(cam["marge"])
    x = m if coin.endswith("gauche") else L169 - m - lv
    y = m if coin.startswith("haut") else H169 - m - hv
    return x, y, lv, hv


def chaine_camera_vignette(d, sdr="", etalonnage=None, reg=None):
    """Sa caméra pour la vignette : le cadre de son visage (« camera », 9:8, le même qu'en vertical), ramené au rapport de
    la vignette autour de son centre (jamais déformé), à la taille de la vignette."""
    reg = reg or reglages_youtube()
    c = d["camera"]
    _, _, lv, hv = vignette(d, reg)
    cw, ch = c["largeur"], c["hauteur"]
    if cw * hv > ch * lv:   # cadre plus large que la vignette : on garde toute la hauteur
        nw = int(round(ch * lv / hv / 2)) * 2; nh = ch
    else:
        nw = cw; nh = int(round(cw * hv / lv / 2)) * 2
    x = c["x"] + (cw - nw) // 2 // 2 * 2; y = c["y"] + (ch - nh) // 2 // 2 * 2
    p = ([sdr] if sdr else []) + [f"crop={nw}:{nh}:{x}:{y}", f"scale={lv}:{hv}:flags=lanczos", "setsar=1"]
    if etalonnage and etalonnage != "null":
        p.append(etalonnage)
    p.append("format=yuva420p")
    return ",".join(p)


def mode_ecran_169(d):
    """« remplir » (léger recadrage au centre) si l'écran (ou la zone de sa mindmap) a presque le rapport 16:9, sinon
    « ajuster » (entier, sur un fond de la couleur de ses bords)."""
    e = d["cadre_ecran"]; z = e.get("zone")
    zl, zh = (z["largeur"], z["hauteur"]) if z else (e["largeur"], e["hauteur"])
    r_e, r_t = zl / zh, L169 / H169
    perte = 1 - min(r_e, r_t) / max(r_e, r_t)
    return ("remplir" if perte <= REMPLIR_PERTE else "ajuster"), round(perte, 3)


def chaine_cadre_ecran_169(d):
    e = d["cadre_ecran"]
    z = e.get("zone")
    mode, _ = mode_ecran_169(d)
    zone = f"crop={z['largeur']}:{z['hauteur']}:{z['x']}:{z['y']}," if z else ""
    sc = zone + f"scale={L169}:{H169}:force_original_aspect_ratio={'increase' if mode == 'remplir' else 'decrease'}:flags=lanczos:out_color_matrix=bt709:out_range=tv"
    fin = f"crop={L169}:{H169}" if mode == "remplir" else f"pad={L169}:{H169}:(ow-iw)/2:(oh-ih)/2:color={_couleur(e['fond'])}"
    return f"{sc},{fin},setsar=1,format=yuv420p"


def fichiers_vignette(w, reg=None):
    """Le masque (gris : coins arrondis ou rond) et le cadre (bordure discrète et ombre douce, RGBA) de la vignette,
    dessinés une fois dans rendu-cache (lissés : dessinés 4 fois plus grands puis réduits). Rend (masque, cadre, marge du
    cadre autour de la vignette)."""
    from PIL import Image, ImageDraw, ImageFilter
    import hashlib
    reg = reg or reglages_youtube()
    cam = reg["camera"]
    lv, hv = int(cam["largeur"]), int(cam["hauteur"])
    rond = cam.get("forme") == "rond"
    rayon = min(lv, hv) / 2 if rond else float(cam["rayon"])
    om = cam["ombre"]; marge = int(om["flou"] * 3 + abs(om["decalage"]) + cam["bordure"] + 2)
    cle = hashlib.sha1(json.dumps(cam, sort_keys=True).encode()).hexdigest()[:10]
    dossier = Path(w) / "rendu-cache"; dossier.mkdir(parents=True, exist_ok=True)
    fm, fc = dossier / f"ecran-partage-masque-{cle}.png", dossier / f"ecran-partage-cadre-{cle}.png"
    if fm.exists() and fc.exists():
        return fm, fc, marge
    k = 4
    forme = lambda dr, x0, y0, x1, y1, **o: (dr.ellipse((x0, y0, x1, y1), **o) if rond else
                                            dr.rounded_rectangle((x0, y0, x1, y1), radius=rayon * k, **o))
    m = Image.new("L", (lv * k, hv * k), 0)
    if rond:
        cote = min(lv, hv) * k; ox, oy = (lv * k - cote) // 2, (hv * k - cote) // 2
        ImageDraw.Draw(m).ellipse((ox, oy, ox + cote - 1, oy + cote - 1), fill=255)
    else:
        forme(ImageDraw.Draw(m), 0, 0, lv * k - 1, hv * k - 1, fill=255)
    m = m.resize((lv, hv), Image.LANCZOS)
    m.save(fm)
    # ombre : la forme floutée et décalée vers le bas, gardée seulement hors de la vignette ; puis la bordure par-dessus
    tw, th = lv + 2 * marge, hv + 2 * marge
    ombre = Image.new("L", (tw, th), 0)
    om_forme = Image.new("L", (tw, th), 0); om_forme.paste(m, (marge, marge + int(om["decalage"])))
    ombre = om_forme.filter(ImageFilter.GaussianBlur(om["flou"]))
    dedans = Image.new("L", (tw, th), 0); dedans.paste(m, (marge, marge))
    import numpy as np
    a = (np.asarray(ombre, np.float32) * float(om["opacite"]) * (1 - np.asarray(dedans, np.float32) / 255)).clip(0, 255)
    cadre = np.zeros((th, tw, 4), np.float32); cadre[..., 3] = a
    # bordure : anneau de « bordure » px sur le bord de la forme (dessiné en grand puis réduit)
    b = Image.new("L", (tw * k, th * k), 0); db = ImageDraw.Draw(b)
    e = cam["bordure"] * k
    if rond:
        cote = min(lv, hv) * k; ox, oy = marge * k + (lv * k - cote) // 2, marge * k + (hv * k - cote) // 2
        db.ellipse((ox, oy, ox + cote - 1, oy + cote - 1), outline=255, width=int(e))
    else:
        db.rounded_rectangle((marge * k, marge * k, (marge + lv) * k - 1, (marge + hv) * k - 1), radius=rayon * k, outline=255, width=int(e))
    b = np.asarray(b.resize((tw, th), Image.LANCZOS), np.float32) / 255 * (cam["couleurBordure"][3] / 255)
    rgb = np.array(cam["couleurBordure"][:3], np.float32)
    a0 = cadre[..., 3] / 255
    a1 = b + a0 * (1 - b)
    for i in range(3):
        cadre[..., i] = np.where(a1 > 0, (rgb[i] * b) / np.maximum(a1, 1e-6), 0)
    cadre[..., 3] = a1 * 255
    Image.fromarray(cadre.clip(0, 255).astype(np.uint8), "RGBA").save(fc)
    return fm, fc, marge


def choisir_coin(w, force=False):
    """Le coin de sa caméra en YouTube, choisi là où son écran est le plus vide (le moins de détails sous la vignette, sur
    5 images de l'enregistrement mis en 16:9) ; à détail presque égal (style : coins.egalite), l'ordre du style. Noté
    dans ecran-partage.json (camera_coin) ; un coin déjà noté est gardé, sauf force."""
    import numpy as np
    w = Path(w)
    d = lire(w)
    if d.get("camera_coin") and not force:
        return d["camera_coin"]
    reg = reglages_youtube()
    se = sonde(d["ecran"])
    ech = 384 / L169
    vf = chaine_cadre_ecran_169(d) + ",scale=384:216:flags=area,format=gray"
    couts = {c: [] for c in reg["coins"]}
    for k in range(5):
        t = se["duree"] * (k + 0.5) / 5
        r = subprocess.run([ffmpeg(), "-nostdin", "-v", "error", "-ss", f"{t:.3f}", "-i", d["ecran"], "-frames:v", "1", "-vf", vf,
                            "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True)
        if r.returncode != 0 or len(r.stdout) != 384 * 216:
            continue
        g = np.frombuffer(r.stdout, np.uint8).reshape(216, 384).astype(np.float32)
        gx = np.abs(np.diff(g, axis=1))[:-1, :]; gy = np.abs(np.diff(g, axis=0))[:, :-1]
        detail = gx + gy
        for c in reg["coins"]:
            x, y, lv, hv = vignette(dict(d, camera_coin=c), reg)
            x0, y0 = int(x * ech), int(y * ech); x1, y1 = int((x + lv) * ech), int((y + hv) * ech)
            couts[c].append(float(detail[y0:y1, x0:x1].mean()) + 0.25 * float(g[y0:y1, x0:x1].std()))
    mes = {c: round(sum(v) / len(v), 3) for c, v in couts.items() if v}
    if mes:
        mini = min(mes.values())
        coin = next(c for c in reg["coins"] if c in mes and mes[c] <= mini * (1 + reg["egalite"]) + 0.05)
    else:
        coin = reg["coins"][0]
    d = json.loads((w / FICHIER).read_text(encoding="utf-8"))
    d["camera_coin"] = coin; d["camera_coin_detail"] = mes
    _ecrire(w, d)
    dire(f"   caméra en vignette (vidéo YouTube) : coin {coin} (détail sous la vignette : "
         + ", ".join(f"{c} {v:g}" for c, v in mes.items()) + ")")
    return coin


def _ecrire(w, d):
    tmp = Path(w) / (FICHIER + ".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.rename(Path(w) / FICHIER)


def chaine_camera(d, sdr="", etalonnage=None):
    c = d["camera"]
    p = ([sdr] if sdr else []) + [f"crop={c['largeur']}:{c['hauteur']}:{c['x']}:{c['y']}",
                                  f"scale={W}:{HAUT}:flags=lanczos", "setsar=1"]
    if etalonnage and etalonnage != "null":
        p.append(etalonnage)
    p.append("format=yuv420p")
    return ",".join(p)


def chaine_cadre_ecran(d):
    e = d["cadre_ecran"]
    z = e.get("zone")
    zone = f"crop={z['largeur']}:{z['hauteur']}:{z['x']}:{z['y']}," if z else ""
    sc = zone + f"scale={W}:{HAUT}:force_original_aspect_ratio={'increase' if e['mode'] == 'remplir' else 'decrease'}:flags=lanczos:out_color_matrix=bt709:out_range=tv"
    fin = f"crop={W}:{HAUT}" if e["mode"] == "remplir" else f"pad={W}:{HAUT}:(ow-iw)/2:(oh-ih)/2:color={_couleur(e['fond'])}"
    return f"{sc},{fin},setsar=1,format=yuv420p"


def decalage_graphe(d):
    """K (s) : de combien avancer l'enregistrement d'écran (ses images comptées depuis sa première) pour qu'il tombe sur
    les instants de la caméra tels que ffmpeg les donne à [0:v] (depuis le début du fichier de la caméra)."""
    c0 = d.get("camera_video0_s", 0.0) - d.get("camera_debut_s", 0.0)
    return d["debut_ecran_s"] - c0


def substituer(filtre, w, sdr="", etalonnage=None):
    """filtre.txt (couper-silences) où [0:v] devient l'image composée : la caméra recadrée en haut (conversion HDR et
    étalonnage sur elle seule), l'écran calé par le son en bas, à 30 i/s sur la même grille. Les coupes qui suivent
    s'appliquent donc aux deux moitiés. Le son reste celui de la caméra ([0:a])."""
    d = lire(w)
    K = decalage_graphe(d)
    src = f"movie=filename='{_chemin_graphe(d['ecran'])}',setpts=PTS-STARTPTS"
    # garde l'image d'écran la plus proche de chaque instant de la caméra : celles jusqu'à une demi-image avant 0 restent
    cale = (f"{src},setpts=PTS-{K:.6f}/TB,select='gte(t,-{0.5 / FPS:.6f})'" if K >= 0
            else f"{src},tpad=start_duration={-K:.6f}:start_mode=clone")
    if format_youtube(w):   # 16:9 : son écran plein cadre, sa caméra en vignette dans un coin
        reg = reglages_youtube()
        x, y, lv, hv = vignette(d, reg)
        fm, fc, m = fichiers_vignette(w, reg)
        tete = (f"[0:v]{chaine_camera_vignette(d, sdr, etalonnage, reg)},fps={FPS}:round=near[epc0];\n"
                f"movie=filename='{_chemin_graphe(fm)}',format=gray[epm];\n"
                f"[epc0][epm]alphamerge[epc];\n"
                f"{cale},fps={FPS}:round=near,{chaine_cadre_ecran_169(d)},tpad=stop=-1:stop_mode=clone[epe];\n"
                f"[epe][epc]overlay=x={x}:y={y}:shortest=1:format=auto[epo];\n"
                f"movie=filename='{_chemin_graphe(fc)}'[epb];\n"
                f"[epo][epb]overlay=x={x - m}:y={y - m}:format=auto,format=yuv420p,setsar=1[ep];\n")
        return tete + filtre.replace("[0:v]", "[ep]", 1)
    pile = "[epe][epc]" if position_camera(d) == "bas" else "[epc][epe]"   # caméra en bas : l'écran passe au-dessus
    tete = (f"[0:v]{chaine_camera(d, sdr, etalonnage)},fps={FPS}:round=near[epc];\n"
            f"{cale},fps={FPS}:round=near,{chaine_cadre_ecran(d)},tpad=stop=-1:stop_mode=clone[epe];\n"
            f"{pile}vstack=inputs=2:shortest=1,setsar=1[ep];\n")
    return tete + filtre.replace("[0:v]", "[ep]", 1)


def image(w, t, sortie, etalonnage=None):
    """Une image composée à l'instant t (s depuis le début du fichier de la caméra) : ce que montrera la vidéo, sans
    les coupes. Sert à mesurer la tête (titre derrière elle, CTA au-dessus) et à regarder un cadre."""
    d = lire(w)
    info = json.loads((Path(w) / "info.json").read_text())
    cam = Path(info["video"]); voisine = Path(w).parent / cam.name
    cam = voisine if voisine.is_file() else cam
    te = t + decalage_graphe(d)
    sdr = conversion_sdr(cam, w)
    if format_youtube(w):   # 16:9 : écran plein cadre, caméra en vignette (même composition que substituer)
        reg = reglages_youtube()
        x, y, lv, hv = vignette(d, reg)
        fm, fc, m = fichiers_vignette(w, reg)
        g = (f"[0:v]{chaine_camera_vignette(d, sdr, etalonnage, reg)}[c0];movie=filename='{_chemin_graphe(fm)}',format=gray[cm];"
             f"[c0][cm]alphamerge[c];[1:v]{chaine_cadre_ecran_169(d)}[e];[e][c]overlay=x={x}:y={y}:format=auto[o0];"
             f"movie=filename='{_chemin_graphe(fc)}'[cb];[o0][cb]overlay=x={x - m}:y={y - m}:format=auto[o]")
    else:
        pile = "[e][c]" if position_camera(d) == "bas" else "[c][e]"
        g = (f"[0:v]{chaine_camera(d, sdr, etalonnage)}[c];[1:v]{chaine_cadre_ecran(d)}[e];{pile}vstack=inputs=2[o]")
    r = subprocess.run([ffmpeg(), "-nostdin", "-v", "error", "-y", "-ss", f"{max(0.0, t):.4f}", "-i", str(cam),
                        "-ss", f"{max(0.0, te):.4f}", "-i", d["ecran"], "-filter_complex", g, "-map", "[o]", "-frames:v", "1",
                        str(sortie)], capture_output=True, text=True)
    if r.returncode != 0 or not Path(sortie).exists():
        raise Refus("IMAGE_RATEE", f"IMAGE_RATÉE : {r.stderr.strip()[-300:]}", 5)
    return Path(sortie)


# ------------------------------------------------------------------------------------------------ commandes
def preparer(w, ecran, decalage=None, position="haut"):
    w = Path(w).expanduser().resolve()
    if position not in DISPOSITIONS:
        raise Refus("DISPOSITION_INCONNUE", f"DISPOSITION_INCONNUE : --camera {position} (haut ou bas)", 2)
    if not (w / "info.json").exists():
        raise Refus("DOSSIER_INCONNU", f"DOSSIER_INCONNU : {w} n'est pas un dossier de montage (couper-silences d'abord : "
                                       "transcrire la vidéo de la caméra).", 2)
    ecran = Path(ecran).expanduser().resolve()
    if not ecran.is_file():
        raise Refus("ECRAN_INTROUVABLE", f"ECRAN_INTROUVABLE : {ecran}", 2)
    _chemin_graphe(ecran)
    info = json.loads((w / "info.json").read_text())
    cam = Path(info["video"]); voisine = w.parent / cam.name
    cam = voisine if voisine.is_file() else cam
    if not cam.is_file():
        raise Refus("VIDEO_INTROUVABLE", f"VIDÉO_INTROUVABLE : {info.get('video')}", 2)
    sc, se = sonde(cam), sonde(ecran)
    horo = horodatage_commun(cam, ecran)
    avert = []
    if decalage is None:
        try:
            m = mesurer(cam, ecran)
        except Refus as e:
            if not horo:
                raise
            # même enregistrement (même horodatage) : calés d'office, la mesure n'était qu'un contrôle
            m = None
            debut = sc["video0"] - se["video0"]
            synchro = {"methode": "horodatage", "horodatage": horo, "decalage_s": 0.0, "controle_son": e.message}
        if m is not None:
            L = m["decalage_s"]
            # instant de l'écran (depuis sa première image) pour la première image de la caméra
            debut = L + (se["son0"] or 0.0) - (sc["son0"] or 0.0) + sc["video0"] - se["video0"]
            synchro = {k: m[k] for k in ("decalage_s", "precision_ms", "rapport_pic", "passages", "passages_d_accord", "ecart_max_ms",
                                         "derive_ms", "commun_s")}
            synchro["methode"] = "son"
            if horo:
                synchro["horodatage"] = horo
                if abs(L) > 1.0 / FPS:
                    avert.append(f"ta caméra et ton écran ont le même horodatage, mais le son les cale à {L:+.3f} s : je garde le son")
    else:
        debut = float(decalage)
        synchro = {"methode": "à la main", "decalage_s": debut}
    camera, vu, note = cadre_camera(cam, w, sc)
    cadre = cadre_ecran(ecran, se)
    fin_ecran = se["duree"] - debut   # temps de la caméra où l'écran s'arrête
    d = dict(version=1, ecran=str(ecran), debut_ecran_s=round(debut, 4), camera_video0_s=sc["video0"], camera_debut_s=sc["debut"],
             son="camera", camera=camera, cadre_camera=vu, cadre_ecran=cadre, jointure_y=HAUT, camera_position=position,
             synchro=synchro, style=style_format(position),
             _style="réglages du format pour les animations de Yoan (sous-titres sur la jointure) ; style-video.json passe devant",
             fait_le=datetime.now().astimezone().isoformat(timespec="seconds"))
    if note:
        avert.append(note)
    if -debut > 1.0:
        avert.append(f"l'écran a commencé {-debut:.1f} s après la caméra : sa première image reste figée au début")
    if fin_ecran < sc["duree"] - 1.0:
        avert.append(f"l'écran s'arrête à {fin_ecran:.1f} s de la caméra (elle dure {sc['duree']:.1f} s) : sa dernière image reste figée après")
    d["avertissements"] = avert
    tmp = w / (FICHIER + ".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.rename(w / FICHIER)
    if format_youtube(w):   # vidéo YouTube : le coin de sa caméra (sinon, choisi par format.py au passage en YouTube)
        d["camera_coin"] = choisir_coin(w, force=True)
    for a in avert:
        dire(f"AVERTISSEMENT {a}")
    s = d["synchro"]
    prec = (f", sûr à {s['precision_ms']:g} ms près ({s['passages_d_accord']}/{len(s['passages'])} passages d'accord)" if s["methode"] == "son"
            else f" (même horodatage {s['horodatage']} ; le son n'a pas pu le contrôler)" if s["methode"] == "horodatage" else " (donné à la main)")
    dire(f"   caméra : cadre {camera['largeur']}x{camera['hauteur']} en ({camera['x']}, {camera['y']}), zoom {vu['zoom']}, "
         f"cheveux à y {vu['cheveux_y']}, menton à y {vu['menton_y']} de la moitié haute")
    z = cadre.get("zone")
    dire(f"   écran : {cadre['largeur']}x{cadre['hauteur']}" + (f", zone de la mindmap {z['largeur']}x{z['hauteur']} en ({z['x']}, {z['y']})" if z else "")
         + f", {cadre['mode']}" + (f" sur fond {cadre['fond']}" if cadre["mode"] == "ajuster" else ""))
    dire(f"PRÊT écran partagé (caméra en {position}) : l'écran commence {debut:+.3f} s par rapport à la caméra{prec} ; {w / FICHIER}")
    return d


def disposition(w, position):
    """Caméra en haut ou en bas sur un écran partagé déjà préparé : la composition et le style du format suivent ; la
    synchro et les cadres restent."""
    w = Path(w).expanduser().resolve()
    if position not in DISPOSITIONS + COINS + ("auto",):
        raise Refus("DISPOSITION_INCONNUE", f"DISPOSITION_INCONNUE : {position} (haut ou bas ; en YouTube un coin : "
                                            f"{', '.join(COINS)}, ou auto)", 2)
    p = w / FICHIER
    if not p.exists():
        raise Refus("ECRAN_PARTAGE_ABSENT", f"ECRAN_PARTAGE_ABSENT : {w} n'est pas au format écran partagé (preparer d'abord).", 2)
    d = json.loads(p.read_text(encoding="utf-8"))
    if position in COINS or position == "auto":   # vidéo YouTube : le coin de sa caméra
        if position == "auto":
            coin = choisir_coin(w, force=True)
        else:
            d["camera_coin"] = coin = position; d.pop("camera_coin_detail", None)
            _ecrire(w, d)
        dire(f"PRÊT écran partagé : caméra dans le coin {coin} (vidéo YouTube) ; refais les animations, les sous-titres et l'aperçu")
        return json.loads(p.read_text(encoding="utf-8"))
    d["camera_position"] = position
    d["style"] = style_format(position)
    tmp = w / (FICHIER + ".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.rename(p)
    dire(f"PRÊT écran partagé : caméra en {position}, écran en {'haut' if position == 'bas' else 'bas'} ; refais les animations, "
         "les sous-titres et l'aperçu")
    return d


def main():
    a = sys.argv[1:]
    try:
        if len(a) >= 3 and a[0] == "preparer":
            dec, pos = None, "haut"
            if "--decalage" in a:
                i = a.index("--decalage"); dec = float(a[i + 1]); a = a[:i] + a[i + 2:]
            if "--camera" in a:
                i = a.index("--camera"); pos = a[i + 1] if i + 1 < len(a) else ""; a = a[:i] + a[i + 2:]
            preparer(a[1], a[2], dec, pos)
        elif len(a) == 3 and a[0] == "disposition":
            disposition(a[1], a[2])
        elif len(a) == 3 and a[0] == "synchro":
            m = mesurer(Path(a[1]), Path(a[2]))
            m.pop("camera"); m.pop("ecran")
            dire(json.dumps(m, ensure_ascii=False))
            dire(f"PRÊT synchro : décalage {m['decalage_s']:+.4f} s, sûr à {m['precision_ms']:g} ms près")
        elif len(a) == 4 and a[0] == "image":
            p = image(Path(a[1]).expanduser().resolve(), float(a[2]), a[3])
            dire(f"PRÊT {p}")
        else:
            echec(2, __doc__)
    except Refus as e:
        echec(e.sortie, e.message)
    except ImportError as e:
        echec(7, f"OUTIL_MANQUANT : {e} (pip3 install --user numpy pillow pyobjc-framework-Vision pyobjc-framework-Quartz)")


if __name__ == "__main__":
    main()
