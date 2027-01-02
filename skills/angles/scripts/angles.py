#!/usr/bin/env python3
"""angles.py : des ouvertures de versions d'essai qui ne se ressemblent plus (brique `angles` du monteur de Yoan).

Instagram limite un reel d'essai qui ressemble trop à un autre. Quand Yoan tourne toutes ses accroches sans bouger le
trépied, les premières secondes de ses versions montrent le même cadre. Ce script le mesure sur la vidéo d'origine et,
si c'est trop semblable, garde une version telle quelle et refait l'ouverture des autres sous un autre angle de caméra
(un angle différent pour chacune), par un modèle vidéo (OpenRouter, tâche « edit »). La voix reste celle de la vidéo
d'origine (le rendu ne prend que l'image du plan refait), la durée est celle de l'accroche à l'image près.

  mesurer   <maître> [--format json]   compare les ouvertures (lecture seule de la vidéo, écrit angles/mesure.json)
  regenerer <maître> [--garder a1]     mesure (ou reprend la mesure), puis refait les ouvertures trop semblables
                                       (angles/angles.json + angles/<accroche>-<empreinte>.mp4) ; `versions.py composer`
                                       les pose ensuite dans les versions (angle.json, lu par rendu.py)
  etat      <maître> [--format json]   lecture seule : plans refaits, dépense, mesure

Sorties : lignes d'information, `RESUME <phrase pour Yoan>` (regenerer), puis `OK ...` (code 0) ou `BLOQUE <CODE> ...`
(code 2, seulement pour un maître illisible ou un usage faux). Une génération qui échoue, une clé absente, un crédit
trop bas ou le plafond atteint ne bloquent jamais le montage : l'ouverture d'origine reste, la ligne RESUME le dit.

Réglage du client (studio/clients/<id>.json, « angles_accroches ») : absent ou {"actif": false} = éteint, rien ne se
mesure ni ne se paie (Romain). Clé : <racine>/openrouter.env (OPENROUTER_API_KEY, posée par installation/cles.sh
openrouter) ; envoi du plan au modèle par un lien signé d'une heure du stockage en ligne du client (<racine>/r2.env).
Sous `node --test` (NODE_TEST_CONTEXT) ou ANGLES_SANS_RESEAU=1 : aucun accès réseau hors 127.0.0.1 (faux service).
Python 3 du système (3.9) avec numpy, scipy, pillow, pyobjc Vision ; ffmpeg.
"""
import json, math, os, re, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.parse, urllib.request
import datetime as dt, hashlib, hmac
from pathlib import Path

ICI = Path(__file__).resolve().parent
SK = ICI.parent.parent
DEPOT = SK.parent
sys.path.insert(0, str(SK / "versions" / "scripts"))
sys.path.insert(0, str(SK / "rendu" / "scripts"))
import versions as V   # noqa: E402

FPS = 30
Bloque, lire, ecrire, dire, sha, sha_fichier = V.Bloque, V.lire, V.ecrire, V.dire, V.sha, V.sha_fichier

# ------------------------------------------------------------------------------------------------ seuils
# Calés le 30/12/2026 sur les vraies ouvertures du studio de Yoan (mesure sur 6 images par ouverture, 270 x 480, fond
# = tout sauf la personne détourée par Apple Vision, élargie de 7 px) :
#   même trépied, même endroit : « mets-l-ia » (a1, a2, a4) et « je-classe-les-ia » (a1 à a5), 13 paires :
#     corrélation des fonds 0,993 à 0,999, écart moyen 0,7 à 4,8 niveaux de gris (sur 255) ;
#   caméra déplacée ou autre plan : « deux-coachs » (10 paires) et « ton-prenom » (3 paires) :
#     corrélation 0,65 au plus, écart moyen 15 niveaux au moins.
# Trop semblables = corrélation >= 0,97 ET écart <= 8 : entre les deux groupes, avec de la marge des deux côtés.
SEUIL_CORRELATION = 0.97
SEUIL_ECART = 8.0
FOND_COMMUN_MIN = 0.15      # part de l'image vue en fond dans les deux ouvertures, sinon rien de comparable
# Selfie (téléphone à bout de bras) : le visage est grand et la caméra bouge. Mesuré sur « l-ia-te-donne » (selfie,
# 5 ouvertures) : visage 0,26 à 0,28 de la hauteur, mouvement du fond 2,2 à 4,1 niveaux (médiane entre deux images
# voisines) ; plans sur pied : visage 0,04 à 0,20, mouvement 0,4 à 1,2. Yoan bouge lui-même entre ses accroches en
# selfie : jamais rien à refaire. Le brief qui dit « selfie » suffit aussi (plan_selfie).
SELFIE_VISAGE = 0.22
SELFIE_MOUVEMENT = 1.6
IMAGES_PAR_OUVERTURE = 6
L_MESURE, H_MESURE = 270, 480

# Les angles proposés au modèle, dans l'ordre : chaque accroche refaite en reçoit un différent (nom dit à Yoan, consigne
# donnée au modèle).
# Les trois premières consignes ont chacune vraiment changé l'angle au premier essai (29/12/2026, « mets-l-ia ») ; une
# consigne vague (« trois quarts gauche, caméra déplacée de 35 degrés ») a rendu le même cadre le 30/12/2026 : chaque
# consigne dit où va la caméra ET le nouveau cadrage.
ANGLES = [
    ("de trois quarts, côté gauche", "three-quarter angle from his left side (camera moved about 40 degrees to the left of "
                                     "the original), slightly closer, framing from mid-thigh up"),
    ("en plan serré", "tight close-up straight in front of him at eye level, framing from mid-chest up, camera much closer "
                      "than the original"),
    ("de trois quarts, côté droit", "three-quarter angle from his right side (camera moved about 40 degrees to the right of "
                                    "the original), framing from the waist up, a different part of the room visible behind him"),
    ("en plan large", "wide shot from much further back and about 20 degrees to his left, framing his whole body with much "
                      "more of the room around him"),
    ("un peu d'en haut", "camera placed much higher and to his right, looking down at him at about 30 degrees, framing from "
                         "the waist up"),
]
CONSIGNE = ("Re-film this exact same shot from a different camera position: {angle}. Same man, same room, same clothes, "
            "same lighting, same moment. Keep every gesture, head movement and lip movement perfectly identical and in "
            "sync with the original speech, frame for frame. Real smartphone footage on a tripod, natural, no camera "
            "movement, no added text, no effects.")


def consigne(angle, R_=None):
    """La consigne envoyée au modèle. « direction » du réglage du client (Yoan, 2027-01-02 : la lumière et le contraste
    de @growwithmath) s'ajoute à la fin et remplace « same lighting » ; sans elle, la consigne prouvée telle quelle."""
    c = CONSIGNE.format(angle=angle)
    d = " ".join(((R_ or {}).get("direction") or "").split())
    return c.replace("same clothes, same lighting, same moment", "same clothes, same moment") + " " + d if d else c


DEFAUTS = {"modele": "meta/muse-video-2", "plafond_usd": 3.0, "prix_usd_par_s": 0.16, "duree_min_s": 4, "duree_max_s": 30,
           "fps_envoi": 24, "attente_max_s": 900}
SERVICE = "https://openrouter.ai/api/v1"


def maintenant():
    return V.maintenant()


def euros(x):   # montants en dollars, écrits à la française
    return f"{x:.2f}".replace(".", ",") + " $"


# ------------------------------------------------------------------------------------------------ client et clés
def racine():
    """La racine du studio du client : STUDIO_RACINE, sinon celle de l'installation qui contient ce script
    (<racine>/montage-demo/skills/angles/scripts, avec <racine>/client.json). None hors installation."""
    r = os.environ.get("STUDIO_RACINE")
    if r:
        return Path(r)
    r = ICI.parents[3]
    return r if (r / "client.json").is_file() else None


def client():
    """(id, réglages) : STUDIO_CLIENT_FICHIER, sinon studio/clients/<STUDIO_CLIENT ou id de <racine>/client.json>.json."""
    f = os.environ.get("STUDIO_CLIENT_FICHIER")
    ident = os.environ.get("STUDIO_CLIENT") or ""
    if not ident and racine():
        ident = (lire(racine() / "client.json", {}) or {}).get("id") or ""
    if not f and re.fullmatch(r"[a-z0-9-]+", ident or ""):
        f = DEPOT / "studio" / "clients" / f"{ident}.json"
    c = lire(f, {}) if f and Path(f).is_file() else {}
    return c.get("id") or ident, c


def reglage():
    """Le réglage « angles_accroches » du client complété des valeurs par défaut, ou None (éteint)."""
    _, c = client()
    r = c.get("angles_accroches")
    if not isinstance(r, dict) or r.get("actif") is False:
        return None
    return {**DEFAUTS, **{k: v for k, v in r.items() if k != "actif"}}


def lire_env(f):
    out = {}
    if f and Path(f).is_file():
        for l in Path(f).read_text(encoding="utf-8").splitlines():
            if "=" in l and not l.lstrip().startswith("#"):
                k, v = l.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def cle_openrouter():
    r = racine()
    return lire_env(r / "openrouter.env").get("OPENROUTER_API_KEY") if r else None


# ------------------------------------------------------------------------------------------------ réseau
class Refus(Exception):
    """Une génération impossible : l'ouverture d'origine reste. code : CLE_ABSENTE, CREDIT, PLAFOND, SERVICE, ..."""
    def __init__(self, code, phrase=""):
        super().__init__(f"{code} {phrase}".strip()); self.code, self.phrase = code, phrase


def garde_reseau(url):
    """Sous les tests (node --test) ou ANGLES_SANS_RESEAU : seulement le faux service local (leçon du 19/12/2026)."""
    if os.environ.get("NODE_TEST_CONTEXT") or os.environ.get("ANGLES_SANS_RESEAU"):
        h = urllib.parse.urlparse(url).hostname
        if h not in ("127.0.0.1", "localhost"):
            raise Refus("RESEAU_COUPE", f"accès réseau coupé pendant les tests ({h})")


def http(url, methode="GET", corps=None, entetes=None, delai=60, brut=False):
    garde_reseau(url)
    donnees = corps if isinstance(corps, (bytes, type(None))) else json.dumps(corps).encode()
    h = dict(entetes or {})
    if corps is not None and not isinstance(corps, bytes):
        h.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=donnees, method=methode, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=delai) as r:
            b = r.read()
            return b if brut else (json.loads(b) if b.strip() else {})
    except urllib.error.HTTPError as e:
        texte = e.read().decode(errors="replace")[:600]
        raise Refus("CREDIT" if e.code == 402 else "SERVICE", f"http {e.code} {texte}")
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise Refus("SERVICE", f"injoignable : {e}")


def service():
    return os.environ.get("ANGLES_SERVICE", SERVICE).rstrip("/")


def credit_restant(cle):
    """Crédit restant en dollars, ou None si le service ne le dit pas."""
    try:
        d = http(f"{service()}/credits", entetes={"Authorization": f"Bearer {cle}"}, delai=30).get("data") or {}
        return float(d["total_credits"]) - float(d["total_usage"])
    except Refus as r:
        if r.code == "RESEAU_COUPE":
            raise
        return None
    except (KeyError, TypeError, ValueError):
        return None


# Stockage en ligne du client (R2, API S3) : le modèle exige une adresse https publique pour le plan envoyé.
def _signe(env, methode, cle_objet, expire):
    point = env.get("R2_ENDPOINT") or f"https://{env['R2_COMPTE']}.r2.cloudflarestorage.com"
    u = urllib.parse.urlparse(point)
    hote = u.netloc
    chemin = "/" + env["R2_BUCKET"] + "/" + urllib.parse.quote(cle_objet)
    t = dt.datetime.now(dt.timezone.utc)
    amz, jour = t.strftime("%Y%m%dT%H%M%SZ"), t.strftime("%Y%m%d")
    portee = f"{jour}/auto/s3/aws4_request"
    q = {"X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": f"{env['R2_ACCESS_KEY_ID']}/{portee}",
         "X-Amz-Date": amz, "X-Amz-Expires": str(expire), "X-Amz-SignedHeaders": "host"}
    qs = "&".join(f"{urllib.parse.quote(k, safe='')}={urllib.parse.quote(v, safe='')}" for k, v in sorted(q.items()))
    creq = f"{methode}\n{chemin}\n{qs}\nhost:{hote}\n\nhost\nUNSIGNED-PAYLOAD"
    sts = f"AWS4-HMAC-SHA256\n{amz}\n{portee}\n{hashlib.sha256(creq.encode()).hexdigest()}"
    k = ("AWS4" + env["R2_SECRET_ACCESS_KEY"]).encode()
    for m in (jour, "auto", "s3", "aws4_request"):
        k = hmac.new(k, m.encode(), hashlib.sha256).digest()
    sig = hmac.new(k, sts.encode(), hashlib.sha256).hexdigest()
    return f"{u.scheme}://{hote}{chemin}?{qs}&X-Amz-Signature={sig}"


def stockage():
    r = racine()
    env = lire_env(r / "r2.env") if r else {}
    if not all(env.get(k) for k in ("R2_COMPTE", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")):
        raise Refus("STOCKAGE_ABSENT", "pas de stockage en ligne pour envoyer le plan au modèle (r2.env)")
    return env


def deposer(env, fichier, cle_objet):
    http(_signe(env, "PUT", cle_objet, 600), "PUT", Path(fichier).read_bytes(), {"Content-Type": "video/mp4"}, delai=180, brut=True)
    return _signe(env, "GET", cle_objet, 3600)


def retirer(env, cle_objet):
    try:
        http(_signe(env, "DELETE", cle_objet, 600), "DELETE", delai=60, brut=True)
    except Refus:
        pass


# ------------------------------------------------------------------------------------------------ outils vidéo
def ffmpeg():
    for f in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"):
        if Path(f).exists():
            return f
    return shutil.which("ffmpeg") or "ffmpeg"


def lance(cmd, quoi, delai=600):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=delai)
    except subprocess.TimeoutExpired:
        raise Refus("VIDEO", f"{quoi} : plus de {delai} s")
    if r.returncode != 0:
        raise Refus("VIDEO", f"{quoi} : {r.stderr.strip()[-300:]}")
    return r.stdout


def image_a(video, t, w=L_MESURE, h=H_MESURE):
    import numpy as np
    r = subprocess.run([ffmpeg(), "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", str(video), "-frames:v", "1", "-vf",
                        f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, timeout=120)
    a = np.frombuffer(r.stdout, np.uint8)
    return a.reshape(h, w, 3) if a.size == w * h * 3 else None


def vision(img, dossier):
    """(masque de la personne, hauteur du plus grand visage en part de l'image) par Apple Vision."""
    import numpy as np
    from PIL import Image
    import Quartz, Vision
    from Foundation import NSURL
    p = Path(dossier) / "image.png"
    Image.fromarray(img).save(p)
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(str(p)), None)
    cg = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)
    seg = Vision.VNGeneratePersonSegmentationRequest.alloc().initWithCompletionHandler_(None)
    seg.setQualityLevel_(1)
    seg.setOutputPixelFormat_(Quartz.kCVPixelFormatType_OneComponent8)
    fr = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    h = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(cg, {})
    h.performRequests_error_([seg, fr], None)
    m = np.zeros(img.shape[:2], bool)
    if seg.results():
        pb = seg.results()[0].pixelBuffer()
        Quartz.CVPixelBufferLockBaseAddress(pb, 1)
        W, H = Quartz.CVPixelBufferGetWidth(pb), Quartz.CVPixelBufferGetHeight(pb)
        bpr = Quartz.CVPixelBufferGetBytesPerRow(pb)
        a = np.frombuffer(Quartz.CVPixelBufferGetBaseAddress(pb).as_buffer(bpr * H), np.uint8).reshape(H, bpr)[:, :W].copy()
        Quartz.CVPixelBufferUnlockBaseAddress(pb, 1)
        m = np.asarray(Image.fromarray(a).resize((img.shape[1], img.shape[0]), Image.BILINEAR)) > 127
    visages = [float(o.boundingBox().size.height) for o in (fr.results() or [])]
    p.unlink(missing_ok=True)
    return m, max(visages) if visages else 0.0


def caracteristiques(video, temps, dossier):
    """Ce qu'on retient d'une ouverture : fond médian, fond visible (hors personne), visage, mouvement de la caméra."""
    import numpy as np
    from scipy import ndimage
    imgs = [x for x in (image_a(video, t) for t in temps) if x is not None]
    if len(imgs) < 3:
        raise Refus("VIDEO", f"ouverture illisible ({len(imgs)} images lues)")
    gris, pers, visage = [], np.zeros((H_MESURE, L_MESURE), bool), 0.0
    for im in imgs:
        m, v = vision(im, dossier)
        pers |= ndimage.binary_dilation(m, iterations=7)
        visage = max(visage, v)
        g = im.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
        gris.append(ndimage.gaussian_filter(g, 1.0))
    fond = ~pers
    mouv = [float(np.mean(np.abs(gris[i + 1] - gris[i])[fond])) if fond.any() else 0.0 for i in range(len(gris) - 1)]
    return {"mediane": np.median(np.stack(gris), 0).astype(np.float32), "fond": fond, "visage": round(visage, 3),
            "personne": round(float(pers.mean()), 3), "mouvement": round(float(np.median(mouv)), 2)}


def comparer(A, B):
    """Ressemblance des fonds de deux ouvertures (hors personne) : corrélation et écart moyen (niveaux de gris)."""
    import numpy as np
    c = A["fond"] & B["fond"]
    commun = float(c.mean())
    if commun < FOND_COMMUN_MIN:
        return {"commun": round(commun, 2), "correlation": None, "ecart": None, "semblables": False}
    a, b = A["mediane"][c], B["mediane"][c]
    corr = float(np.corrcoef(a, b)[0, 1]) if a.std() > 1e-6 and b.std() > 1e-6 else 1.0
    ecart = float(np.mean(np.abs(a - b)))
    return {"commun": round(commun, 2), "correlation": round(corr, 4), "ecart": round(ecart, 2),
            "semblables": corr >= SEUIL_CORRELATION and ecart <= SEUIL_ECART}


def est_selfie(car):
    return car["visage"] >= SELFIE_VISAGE and car["mouvement"] >= SELFIE_MOUVEMENT


# ------------------------------------------------------------------------------------------------ ouvertures
def accroches(M):
    parties = M.parties()
    return parties, [p for p in V.ACCROCHES if p in parties]


def temps_ouverture(M, parties, p, n=IMAGES_PAR_OUVERTURE):
    """Instants (s, vidéo d'origine) de n images réparties dans l'ouverture de l'accroche p."""
    a, b = parties[p]["images"]
    segs = V.segments_de(M, a, b)
    out, o0 = [], 0
    bornes = []
    for s0, s1 in segs:
        bornes.append((o0, o0 + s1 - s0, s0)); o0 += s1 - s0
    for k in range(n):
        o = (k + 0.5) * (b - a) / n
        for x0, x1, s0 in bornes:
            if x0 <= o < x1:
                out.append((s0 + o - x0) / FPS); break
    return out


def plan_selfie(M):
    """Les accroches dont le brief dit déjà « selfie » (versions-brief.json à côté du rush : debut.cadrage)."""
    b = lire(M.w.parent / "versions-brief.json", {}) or {}
    out = set()
    for x in b.get("liste") or []:
        d = x.get("debut") or {}
        if re.search(r"selfie|bout de bras", json.dumps(d, ensure_ascii=False), re.I) and x.get("accroche"):
            out.add(f"a{int(x['accroche'])}")
    return out


def dossier_angles(M):
    d = M.w / "angles"
    d.mkdir(exist_ok=True)
    return d


def signatures(M, parties, ids):
    return {p: V.signature_ouverture(M, p, parties) for p in ids}


def mesurer(M, garder=None, refaire_mesure=False):
    """Mesure (ou reprend celle déjà faite pour ces mêmes ouvertures) ; écrit angles/mesure.json. Renvoie la mesure."""
    parties, ids = accroches(M)
    if len(ids) < 2:
        raise Bloque("PAS_ASSEZ", "moins de deux accroches repérées : rien à comparer")
    D = dossier_angles(M)
    sig = signatures(M, parties, ids)
    ancienne = lire(D / "mesure.json")
    if ancienne and not refaire_mesure and ancienne.get("signatures") == sig and ancienne.get("seuils") == seuils():
        return ancienne
    W0, H0 = int(M.info.get("largeur", 0)), int(M.info.get("hauteur", 0))
    video = M.video()
    ouv, cars = {}, {}
    selfies_plan = plan_selfie(M)
    with tempfile.TemporaryDirectory(prefix="angles-") as tmp:
        for p in ids:
            if (M.w / "ecran-partage.json").exists():
                ouv[p] = {"statut": "ignoree", "raison": "ecran_partage"}; continue
            if not H0 or abs(W0 / H0 - 9 / 16) > 0.02:
                ouv[p] = {"statut": "ignoree", "raison": "pas_vertical"}; continue
            car = caracteristiques(video, temps_ouverture(M, parties, p), tmp)
            info = {k: car[k] for k in ("visage", "personne", "mouvement")}
            if p in selfies_plan:
                ouv[p] = {**info, "statut": "selfie", "raison": "le brief dit selfie"}
            elif car["visage"] <= 0:
                ouv[p] = {**info, "statut": "ignoree", "raison": "sans_visage"}
            elif est_selfie(car):
                ouv[p] = {**info, "statut": "selfie", "raison": "visage grand et caméra qui bouge"}
            else:
                ouv[p] = {**info, "statut": "mesuree"}
                cars[p] = car
    paires = []
    parent = {p: p for p in cars}

    def racine_de(x):
        while parent[x] != x:
            x = parent[x]
        return x
    l = list(cars)
    for i in range(len(l)):
        for j in range(i + 1, len(l)):
            c = comparer(cars[l[i]], cars[l[j]])
            paires.append({"a": l[i], "b": l[j], **c})
            if c["semblables"]:
                parent[racine_de(l[j])] = racine_de(l[i])
    groupes = {}
    for p in l:
        groupes.setdefault(racine_de(p), []).append(p)
    trop = [sorted(g, key=V.ACCROCHES.index) for g in groupes.values() if len(g) > 1]
    decisions = []
    for g in trop:
        gardee = garder if garder in g else g[0]
        decisions.append({"groupe": g, "gardee": gardee, "a_refaire": [p for p in g if p != gardee]})
    m = {"version": 1, "le": maintenant(), "signatures": sig, "seuils": seuils(), "ouvertures": ouv, "paires": paires,
         "mesurees": list(cars), "trop_semblables": decisions}
    ecrire(D / "mesure.json", m)
    return m


def seuils():
    return {"correlation": SEUIL_CORRELATION, "ecart": SEUIL_ECART, "selfie": [SELFIE_VISAGE, SELFIE_MOUVEMENT]}


def dire_mesure(m):
    for p, o in m["ouvertures"].items():
        if o["statut"] == "mesuree":
            dire(f"OUVERTURE {p} visage={o['visage']} mouvement={o['mouvement']}")
        else:
            dire(f"OUVERTURE {p} {o['statut'].upper()} {o.get('raison', '')}".rstrip())
    for x in m["paires"]:
        dire(f"PAIRE {x['a']} {x['b']} correlation={x['correlation']} ecart={x['ecart']} "
             f"semblables={'oui' if x['semblables'] else 'non'}")
    for d in m["trop_semblables"]:
        dire(f"TROP_SEMBLABLES {','.join(d['groupe'])} gardee={d['gardee']} a_refaire={','.join(d['a_refaire'])}")


# ------------------------------------------------------------------------------------------------ génération
def plan_envoye(M, parties, p, duree_s, sortie, fps_envoi):
    """Le plan envoyé au modèle : l'ouverture telle qu'on la voit (HDR converti, recadrage du montage, coupes), suivie si
    besoin de la suite du même rush jusqu'à la durée demandée (le modèle veut au moins 4 s), avec sa voix, en fps_envoi
    i/s et 720 x 1280. Renvoie le nombre d'images de l'ouverture (à 30 i/s)."""
    import rendu as R
    a, b = parties[p]["images"]
    n = b - a
    segs = [list(s) for s in V.segments_de(M, a, b)]
    voulu = int(round(duree_s * FPS))
    if voulu > n:
        segs.append([segs[-1][1], segs[-1][1] + voulu - n])   # la suite naturelle de la dernière prise
    ff = ffmpeg()
    video = M.video()
    cache = M.w / "rendu-cache"
    cache.mkdir(exist_ok=True)
    tete = ",".join(x for x in (R.vers_sdr(ff, video, cache), R.cadre_camera(M.w)) if x)
    k = len(segs)
    L = [f"[0:v]{tete + ',' if tete else ''}fps={FPS}:round=near,split={k}" + "".join(f"[vi{i}]" for i in range(k)) + ";",
         f"[0:a]aresample=48000,asplit={k}" + "".join(f"[ai{i}]" for i in range(k)) + ";"]
    for i, (s0, s1) in enumerate(segs):
        L.append(f"[vi{i}]trim=start_frame={s0}:end_frame={s1},setpts=PTS-STARTPTS[v{i}];")
        L.append(f"[ai{i}]atrim=start_sample={s0 * 1600}:end_sample={s1 * 1600},asetpts=PTS-STARTPTS[a{i}];")
    L.append("".join(f"[v{i}][a{i}]" for i in range(k)) + f"concat=n={k}:v=1:a=1[vc][ac];")
    L.append(f"[vc]fps={fps_envoi},scale=720:1280:flags=lanczos,setsar=1,format=yuv420p[vout]")
    gp = Path(sortie).with_suffix(".graphe.txt")
    gp.write_text("\n".join(L), encoding="utf-8")
    lance([ff, "-nostdin", "-v", "error", "-y", "-i", str(video), "-/filter_complex", str(gp), "-map", "[vout]", "-map", "[ac]",
           "-t", f"{duree_s:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "160k",
           "-movflags", "+faststart", str(sortie)], "plan envoyé", 900)
    gp.unlink(missing_ok=True)
    return n


def plan_refait(brut, envoye, n, sortie):
    """Le plan rendu par le modèle remis au format du montage : 30 i/s, exactement n images (prolongé par sa dernière
    image s'il est trop court), 1080 x 1920, avec la voix d'origine (le son du modèle est jeté)."""
    ff = ffmpeg()
    g = (f"[0:v]fps={FPS},tpad=stop=-1:stop_mode=clone,trim=end_frame={n},setpts=PTS-STARTPTS,"
         f"scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p[v];"
         f"[1:a]atrim=end={n / FPS:.6f},asetpts=PTS-STARTPTS[a]")
    tmp = Path(sortie).with_name(Path(sortie).stem + ".partiel.mp4")
    lance([ff, "-nostdin", "-v", "error", "-y", "-i", str(brut), "-i", str(envoye), "-filter_complex", g, "-map", "[v]",
           "-map", "[a]", "-frames:v", str(n), "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-r", str(FPS),
           "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(tmp)], "plan refait", 600)
    fp = str(Path(ff).with_name("ffprobe")) if Path(ff).with_name("ffprobe").exists() else "ffprobe"
    compte = lance([fp, "-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=nb_read_frames",
                    "-of", "csv=p=0", str(tmp)], "contrôle du plan refait", 120).strip()
    if compte != str(n):
        tmp.unlink(missing_ok=True)
        raise Refus("VIDEO", f"plan refait de {compte} images pour {n}")
    tmp.replace(sortie)


def generer(M, R_, parties, p, angle, cle, env, journal):
    """Une génération : envoi, tâche, attente (reprise si une tâche de cette ouverture est déjà en cours), plan refait.
    Renvoie (fichier relatif au maître, coût en dollars)."""
    D = dossier_angles(M)
    notes = lire(D / "angles.json", {}) or {}
    sig = V.signature_ouverture(M, p, parties)
    a, b = parties[p]["images"]
    n = b - a
    duree = max(int(R_["duree_min_s"]), math.ceil(n / FPS - 1e-6))
    if duree > int(R_["duree_max_s"]):
        raise Refus("TROP_LONGUE", f"ouverture de {n / FPS:.1f} s (le modèle prend {R_['duree_max_s']} s au plus)")
    H = {"Authorization": f"Bearer {cle}"}
    envoye = D / f"{p}-envoye.mp4"
    plan_envoye(M, parties, p, duree, envoye, int(R_["fps_envoi"]))
    en_cours = (notes.get("en_cours") or {}).get(p)
    objet = None
    if en_cours and en_cours.get("signature") == sig and en_cours.get("angle") == angle[0] and en_cours.get("modele") == R_["modele"]:
        tache = en_cours
        journal(p, "reprise", tache.get("id"))
    else:
        objet = f"tmp-angles/{M.w.name}-{p}-{int(time.time())}.mp4"
        lien = deposer(env, envoye, objet)
        corps = {"model": R_["modele"], "prompt": consigne(angle[1], R_),
                 "input_references": [{"type": "video_url", "video_url": {"url": lien}}], "task": "edit", "duration": duree}
        try:
            r = http(f"{service()}/videos", "POST", corps, H, delai=120)
        except Refus:
            retirer(env, objet)
            raise
        if not r.get("id") or not r.get("polling_url"):
            retirer(env, objet)
            raise Refus("SERVICE", f"réponse sans tâche : {json.dumps(r)[:300]}")
        tache = {"id": r["id"], "polling_url": r["polling_url"], "signature": sig, "angle": angle[0], "modele": R_["modele"],
                 "duree_s": duree, "objet": objet, "depuis": maintenant()}
        notes = lire(D / "angles.json", {}) or {}
        notes.setdefault("en_cours", {})[p] = tache
        ecrire(D / "angles.json", notes)
        journal(p, "envoyee", f"{r['id']} {duree} s")
    t0 = time.time()
    attente = float(os.environ.get("ANGLES_ATTENTE_S", "15"))
    try:
        while True:
            s = http(tache["polling_url"], entetes=H, delai=60)
            st = s.get("status")
            if st == "completed":
                break
            if st in ("failed", "cancelled", "expired"):
                raise Refus("ECHEC_MODELE", f"{st} {json.dumps(s.get('error') or '')[:300]}")
            if time.time() - t0 > float(R_["attente_max_s"]):
                raise Refus("ATTENTE", f"pas fini en {R_['attente_max_s']} s (tâche {tache['id']}, reprise au prochain appel)")
            time.sleep(attente)
    except Refus as e:
        if e.code != "ATTENTE":
            oublier_tache(M, p)
            retirer(env, tache.get("objet") or objet or "")
        raise
    urls = s.get("unsigned_urls") or []
    if not urls:
        oublier_tache(M, p)
        raise Refus("SERVICE", "tâche finie sans vidéo")
    brut = D / f"{p}-brut.mp4"
    brut.write_bytes(http(urls[0], entetes=H, delai=300, brut=True))
    cout = float(((s.get("usage") or {}).get("cost")) or (duree * float(R_["prix_usd_par_s"])))
    retirer(env, tache.get("objet") or objet or "")
    oublier_tache(M, p, depense=cout)
    final = D / f"{p}-nouveau.mp4"
    plan_refait(brut, envoye, n, final)
    nom = f"{p}-{sha_fichier(final)[:12]}.mp4"
    final.replace(D / nom)
    brut.unlink(missing_ok=True)
    return f"angles/{nom}", cout, sig, n, envoye


def oublier_tache(M, p, depense=0.0):
    D = dossier_angles(M)
    notes = lire(D / "angles.json", {}) or {}
    (notes.get("en_cours") or {}).pop(p, None)
    notes["depense_usd"] = round(float(notes.get("depense_usd") or 0) + depense, 4)
    ecrire(D / "angles.json", notes)


def toujours_semblable(M, fichier, n, envoye):
    """Le plan refait montre-t-il encore le même cadre que le plan envoyé ? (un modèle qui rend le même plan ne sert à
    rien.) Comparé au plan envoyé, recadré comme lui ; le cadre envoyé est celui de toutes les ouvertures trop
    semblables, donc aussi celui de l'ouverture gardée."""
    temps = [(k + 0.5) * n / IMAGES_PAR_OUVERTURE / FPS for k in range(IMAGES_PAR_OUVERTURE)]
    with tempfile.TemporaryDirectory(prefix="angles-") as tmp:
        c = comparer(caracteristiques(M.w / fichier, temps, tmp), caracteristiques(envoye, temps, tmp))
    return c["semblables"], c


def cmd_regenerer(M, opt):
    R_ = reglage()
    if not R_:
        dire("OK eteint (réglage du client absent : rien n'est mesuré ni refait)")
        return
    garder = opt.get("--garder")
    m = mesurer(M, garder)
    dire_mesure(m)
    parties, _ = accroches(M)
    D = dossier_angles(M)
    notes = lire(D / "angles.json", {}) or {}
    notes.setdefault("version", 1); notes.setdefault("parties", {}); notes.setdefault("depense_usd", 0.0)
    ecrire(D / "angles.json", notes)
    selfies = [p for p, o in m["ouvertures"].items() if o["statut"] == "selfie"]
    a_refaire = [(d["gardee"], p) for d in m["trop_semblables"] for p in d["a_refaire"]]
    gardees = sorted({g for g, _ in a_refaire}, key=V.ACCROCHES.index)

    def journal(p, ev, detail=""):
        x = lire(D / "angles.json", {}) or {}
        x.setdefault("journal", []).append({"le": maintenant(), "partie": p, "evenement": ev, "detail": detail})
        x["journal"] = x["journal"][-60:]
        ecrire(D / "angles.json", x)
        dire(f"{ev.upper()} {p} {detail}".rstrip())

    faits, deja, refus, echecs = [], [], None, []
    bloquees = V.verrouillees(M, opt)
    cle = env = None
    for gardee, p in a_refaire:
        if V.angle_de(M, p, parties):
            deja.append((p, V.angle_de(M, p, parties)["angle"])); dire(f"DEJA {p}"); continue
        if any(v[1:] == p[1:] for v in bloquees):
            echecs.append((p, "programmee")); dire(f"PROGRAMMEE {p} (version déjà programmée : rien ne change)"); continue
        # Deux essais au plus par accroche et par passage : un modèle qui rend le même cadre a droit à un autre angle.
        for essai in range(2):
            if refus:
                break
            notes = lire(D / "angles.json", {}) or {}
            en_cours = (notes.get("en_cours") or {}).get(p)
            pris = {x.get("angle") for q, x in (notes.get("parties") or {}).items() if q != p}
            rates = set((notes.get("rates") or {}).get(p) or [])
            libres = [x for x in ANGLES if x[0] not in pris | rates] or [x for x in ANGLES if x[0] not in rates] or ANGLES
            angle = next((x for x in ANGLES if en_cours and x[0] == en_cours.get("angle")), None) or libres[0]
            a, b = parties[p]["images"]
            duree = max(int(R_["duree_min_s"]), math.ceil((b - a) / FPS - 1e-6))
            estime = duree * float(R_["prix_usd_par_s"])
            depense = float(notes.get("depense_usd") or 0)
            try:
                if not en_cours and depense + estime > float(R_["plafond_usd"]) + 1e-9:
                    raise Refus("PLAFOND", f"dépensé {euros(depense)}, il faudrait {euros(estime)} de plus (plafond {euros(float(R_['plafond_usd']))})")
                if cle is None:
                    cle = cle_openrouter()
                    if not cle:
                        raise Refus("CLE_ABSENTE", "pas de clé OpenRouter dans le studio (openrouter.env)")
                    env = stockage()
                if not en_cours:
                    reste = credit_restant(cle)
                    if reste is not None and reste < estime:
                        raise Refus("CREDIT", f"crédit restant {euros(reste)} pour {euros(estime)}")
                fichier, cout, sig, n, envoye = generer(M, R_, parties, p, angle, cle, env, journal)
                try:
                    semblable, c = toujours_semblable(M, fichier, n, envoye)
                finally:
                    envoye.unlink(missing_ok=True)
                if semblable:
                    (M.w / fichier).unlink(missing_ok=True)
                    notes = lire(D / "angles.json", {}) or {}
                    notes.setdefault("rates", {}).setdefault(p, []).append(angle[0])
                    ecrire(D / "angles.json", notes)
                    journal(p, "meme_plan", f"{angle[0]} : corrélation {c['correlation']}, le modèle a rendu le même cadre")
                    faits.append((p, angle[0], cout, False))
                    if essai == 1:
                        echecs.append((p, "meme_plan"))
                    continue
                notes = lire(D / "angles.json", {}) or {}
                ancien = (notes.get("parties") or {}).get(p)
                if ancien and ancien.get("fichier") and ancien["fichier"] != fichier:
                    (M.w / ancien["fichier"]).unlink(missing_ok=True)
                notes.setdefault("parties", {})[p] = {"angle": angle[0], "fichier": fichier, "images": n, "signature": sig,
                                                       "modele": R_["modele"], "cout_usd": round(cout, 4), "le": maintenant(),
                                                       "gardee": gardee, "ressemblance": c}
                ecrire(D / "angles.json", notes)
                journal(p, "refaite", f"{angle[0]} {euros(cout)}")
                faits.append((p, angle[0], cout, True))
                break
            except Refus as e:
                if e.code in ("CLE_ABSENTE", "STOCKAGE_ABSENT", "CREDIT", "PLAFOND", "RESEAU_COUPE"):
                    refus = e
                    if essai == 1:
                        echecs.append((p, "meme_plan"))
                    journal(p, "refus", f"{e.code} {e.phrase}")
                else:
                    echecs.append((p, e.code))
                    journal(p, "echec", f"{e.code} {e.phrase}")
                break
    total = sum(x[2] for x in faits)
    dire("RESUME " + resume(m, selfies, gardees, faits, deja, refus, echecs, total))
    dire(f"OK refaites={sum(1 for x in faits if x[3])} deja={len(deja)} echecs={len(echecs)}"
         + (f" refus={refus.code}" if refus else "") + f" cout={total:.2f}")


def nom_accroche(p):
    return f"l'accroche {p[1:]}"


def liste_fr(xs):
    xs = list(xs)
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " et " + xs[-1]


def resume(m, selfies, gardees, faits, deja, refus, echecs, total):
    """La phrase que le monteur dit à Yoan (français simple, sans nom d'outil ni chemin)."""
    if not m["trop_semblables"]:
        if selfies and len(selfies) == len(m["ouvertures"]):
            return "Tes accroches sont tournées en selfie : tu bouges déjà d'une prise à l'autre, rien à refaire sur leurs débuts."
        return "Les débuts de tes versions sont déjà assez différents les uns des autres : rien à refaire."
    phr = ["Les débuts de tes versions se ressemblaient trop (caméra au même endroit pour toutes tes accroches), ce qui "
           "peut faire limiter tes reels d'essai par Instagram."]
    ok = [x for x in faits if x[3]]
    if ok or deja:
        tout = [(p, a) for p, a, _, _ in ok] + deja
        tout.sort(key=lambda x: V.ACCROCHES.index(x[0]))
        phr.append(f"J'ai gardé tel quel le début de la version avec {liste_fr([nom_accroche(g) for g in gardees])} et refait "
                   f"sous un autre angle celui de " + liste_fr([f"{nom_accroche(p)} ({a})" for p, a in tout])
                   + ". C'est toujours ta voix, au mot près.")
    for p, code in echecs:
        if code == "meme_plan":
            phr.append(f"Pour {nom_accroche(p)}, le plan refait ressemblait encore trop au premier : je garde ton plan d'origine.")
        elif code == "programmee":
            phr.append(f"La version avec {nom_accroche(p)} est déjà programmée : je n'y touche pas.")
        else:
            phr.append(f"Pour {nom_accroche(p)}, le plan refait n'a pas pu se faire : je garde ton plan d'origine.")
    if refus:
        reste = [p for d in m["trop_semblables"] for p in d["a_refaire"]
                 if p not in {x[0] for x in faits} | {x[0] for x in deja} | {x[0] for x in echecs}]
        quoi = f" pour {liste_fr([nom_accroche(p) for p in reste])}" if reste and (ok or deja) else ""
        raison = {"CLE_ABSENTE": "la clé du service qui refait les plans n'est pas posée dans ton studio",
                  "STOCKAGE_ABSENT": "ton studio n'a pas de stockage en ligne pour envoyer le plan",
                  "CREDIT": "ton crédit sur le service qui refait les plans est trop bas",
                  "PLAFOND": "le plafond de dépense pour ce reel est atteint",
                  "RESEAU_COUPE": "le service n'est pas joignable"}.get(refus.code, "le service n'a pas répondu")
        phr.append(f"Je n'ai pas pu refaire les débuts{quoi} : {raison}. Le montage continue avec tes plans d'origine.")
    if total > 0:
        phr.append(f"Coût : {euros(total)}.")
    return " ".join(phr)


# ------------------------------------------------------------------------------------------------ commandes
def cmd_mesurer(M, opt):
    m = mesurer(M, opt.get("--garder"), refaire_mesure=True)
    if opt.get("--format") == "json":
        print(json.dumps(m, ensure_ascii=False, indent=1)); return
    dire_mesure(m)
    n = sum(len(d["a_refaire"]) for d in m["trop_semblables"])
    dire(f"OK mesure trop_semblables={n}" + (f" a_refaire={','.join(p for d in m['trop_semblables'] for p in d['a_refaire'])}" if n else ""))


def cmd_etat(M, opt):
    parties, ids = accroches(M)
    notes = lire(M.w / "angles" / "angles.json", {}) or {}
    e = {"actif": bool(reglage()), "depense_usd": notes.get("depense_usd", 0), "mesure": lire(M.w / "angles" / "mesure.json"),
         "parties": {p: {**x, "vaut": V.angle_de(M, p, parties) is not None} for p, x in (notes.get("parties") or {}).items()},
         "en_cours": notes.get("en_cours") or {}}
    if opt.get("--format") == "json":
        print(json.dumps(e, ensure_ascii=False, indent=1)); return
    for p, x in e["parties"].items():
        dire(f"ANGLE {p} {x.get('angle')} vaut={'oui' if x['vaut'] else 'non'} cout={x.get('cout_usd')}")
    dire(f"OK depense={float(e['depense_usd']):.2f}")


def main():
    if len(sys.argv) < 3:
        dire(__doc__); sys.exit(2)
    cmd = sys.argv[1]
    try:
        pos, opt = V.options(sys.argv[2:])
        if not pos:
            raise Bloque("USAGE", f"{cmd} <maître>")
        M = V.Maitre(pos[0])
        if cmd == "mesurer":
            cmd_mesurer(M, opt)
        elif cmd == "regenerer":
            cmd_regenerer(M, opt)
        elif cmd == "etat":
            cmd_etat(M, opt)
        else:
            raise Bloque("USAGE", f"commande inconnue : {cmd}")
    except Bloque as b:
        dire(f"BLOQUE {b.code} {b.phrase}".rstrip())
        sys.exit(2)
    except Refus as r:   # mesure impossible (vidéo illisible) : le montage continue sans rien refaire
        dire(f"RESUME Je n'ai pas pu comparer les débuts de tes versions : le montage continue avec tes plans d'origine.")
        dire(f"OK rien refaite={0} erreur={r.code} {r.phrase}".rstrip())


if __name__ == "__main__":
    main()
