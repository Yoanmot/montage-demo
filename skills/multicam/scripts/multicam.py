#!/usr/bin/env python3
"""multicam.py : la brique multicam du monteur de Yoan (skill multicam).

Un tournage filmé par plusieurs appareils en même temps : chaque enregistrement d'écran du Mac donne deux fichiers de
même durée et même horodatage (l'écran dans ecran/, la webcam dans face/, avec le bon son, celui du Mac), et une caméra
(meilleure image, mauvais son) a pu tourner en même temps. La vidéo du montage (une webcam, ou l'assemblage de
plusieurs, « <slug>-coupe-assemble.mov ») garde toujours le son du Mac. Cette brique retrouve d'où vient chaque morceau
gardé, cale les caméras par le son, puis fabrique sur demande des plans (des vidéos, à l'image près sur les coupes)
qu'elle écrit en entrées de b-roll.json : l'aperçu et le rendu les lisent comme des plans filmés en plus.

  multicam.py analyser <dossier>-montage
      trouve d'où vient chaque morceau gardé (par le son), les jumeaux écran / webcam (durée et horodatage, son
      contrôlé), cale chaque caméra sur sa webcam (corrélation du son sur plusieurs passages, décalage vérifié) ;
      écrit multicam.json et texte-multicam.md (le texte numéroté, avec ce qui couvre chaque morceau).
  multicam.py plans <dossier>-montage
      lit multicam-plans.json (les plans demandés, par mots), fabrique chaque plan dans multicam/ (en cache par
      empreinte) et réécrit les entrées multicam de b-roll.json (les autres entrées restent) ; puis vérifie.
  multicam.py verifier <dossier>-montage [--max S]
      liste ce qu'on voit à chaque instant (plans de b-roll.json, sinon la vidéo du montage) et les trous : la vidéo
      du montage seule plus de S secondes (8 par défaut) ; et les plans tenus plus de S secondes sans changer d'angle.
  multicam.py image <dossier>-montage <instant en s de la vidéo coupée> <sortie.png>
      une image du plan posé à cet instant (sinon de la vidéo du montage), pour regarder.

multicam-plans.json : { "plans": [ { "type": "camera" | "webcam" | "ecran" | "ecran-accelere", "de": <mot>, "a": <mot>,
  ... } ] } ; « de », « a » : numéros de words.cut.json (comme b-roll.json). Options : « ecran » : « visage »
  (« auto » : la caméra si elle couvre le moment, sinon la webcam ; « camera », « webcam », « aucun »), « mise_en_page »
  (16:9 : « coin » (l'écran plein cadre, son visage en rond dans le coin le plus calme), « cote » (l'écran réduit, son
  visage à côté, « cote_visage » : « droite » ou « gauche »), « auto » = coin si un coin est vide, sinon côté ; 9:16 : toujours la mise en page de l'écran partagé,
  visage en haut, écran en bas). « ecran-accelere » : « depart », « jusqua » (s de l'enregistrement d'écran ; par défaut
  ce qu'il a fait pendant le passage, coupes comprises), « vitesse » (sinon calculée), « ecran » (nom du fichier).
  « webcam » : « serre » (1.15 par défaut : autre cadrage, plus serré sur son visage).

Codes : 0 ok · 2 fichier ou dossier manquant · 3 demande impossible (le message dit pourquoi) · 5 échec d'ffmpeg ou
délai dépassé · 7 outil manquant.
Temps : toutes les durées en secondes ; « pts » = instant dans un fichier depuis son début (rushs du Mac et caméras :
image et son commencent à 0, vérifié à l'analyse).
"""
import hashlib, importlib.util, json, math, os, re, shutil, subprocess, sys, tempfile, time
from datetime import datetime
from pathlib import Path

ICI = Path(__file__).resolve().parent
SK = ICI.parents[1]
FPS = 30
VERSION = 1
FICHIER = "multicam.json"
DEMANDE = "multicam-plans.json"
DOSSIER_PLANS = "multicam"
VIDEOS = {".mov", ".mp4", ".m4v"}
SR = 8000                 # son d'analyse fin
SR_CHERCHE = 1000         # son de recherche (morceau dans un rush)
NCC_SOURCE = 0.90         # un morceau de la vidéo du montage est une copie de son rush : corrélation ~1
DUREE_JUMEAUX = 0.25      # s : écart de durée toléré entre un écran et sa webcam
HORO_JUMEAUX = 20.0       # s : écart d'horodatage toléré (nom AAAAMMJJ-HHMMSS) entre un écran et sa webcam
PASSAGE = 10.0            # s : passage de contrôle du calage d'une caméra
ACCORD = 0.040            # s : écart toléré entre un passage et le calage retenu
RAPPORT_PASSAGE = 2.0     # un passage compte si son pic est au moins 2 fois au-dessus des autres
TROU_MAX = 8.0            # s : la vidéo du montage seule, ou un même plan, au plus ~8 s
TOLERANCE_LONG = 0.6      # s : un plan de 8,5 s reste « ~8 s »
COIN_VIDE = 0.004         # part de contours au plus dans un coin pour y poser son visage (sinon : à côté de l'écran)
YAW_FACE = 0.40           # rad : au-delà, son visage est de côté sur la caméra
VITESSE_MAX_ACCEL = 12.0
DELAI_MIN = 120           # s : délai d'un appel ffmpeg = DELAI_MIN + DELAI_PAR_S x durée produite
DELAI_PAR_S = 12


class Refus(Exception):
    def __init__(self, code, message, sortie=3):
        super().__init__(message)
        self.code, self.message, self.sortie = code, message, sortie


def dire(m=""):
    print(m, flush=True)


# ------------------------------------------------------------------------------------------------ outils
def ffmpeg():
    for c in [os.environ.get("FFMPEG"), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", shutil.which("ffmpeg")]:
        if c and Path(c).exists():
            return c
    raise Refus("OUTIL_MANQUANT", "OUTIL_MANQUANT ffmpeg : installe ffmpeg (brew install ffmpeg).", 7)


def ffprobe():
    f = Path(ffmpeg()).with_name("ffprobe")
    return str(f) if f.exists() else (shutil.which("ffprobe") or "ffprobe")


def lance(cmd, delai, quoi, binaire=False):
    """Un appel d'outil sous limite de temps : jamais de blocage, une erreur claire à la place."""
    try:
        r = subprocess.run(cmd, capture_output=True, text=not binaire, timeout=delai, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        raise Refus("DELAI_DEPASSE", f"DÉLAI_DÉPASSÉ : {quoi} n'a pas fini en {delai:.0f} s (arrêté).", 5)
    if r.returncode != 0:
        err = r.stderr.decode(errors="replace") if binaire else r.stderr
        raise Refus("FFMPEG_RATE", f"FFMPEG_RATÉ : {quoi} : {err.strip()[-500:]}", 5)
    return r


def charger(nom, chemin):
    spec = importlib.util.spec_from_file_location(nom, chemin)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


_MODS = {}


def brique(nom):
    """Les briques voisines dont on reprend le code (jamais copié) : b-roll (calage), ecran-partage (visage, corrélation),
    rendu (format, étalonnage, conversion HDR)."""
    if nom not in _MODS:
        chemins = {"broll": SK / "b-roll" / "scripts" / "b-roll.py",
                   "ep": SK / "ecran-partage" / "scripts" / "ecran_partage.py",
                   "format": SK / "rendu" / "scripts" / "format.py"}
        if nom == "rendu":
            sys.path.insert(0, str(SK / "rendu" / "scripts"))
            import rendu as R  # noqa
            _MODS[nom] = R
        else:
            _MODS[nom] = charger(f"mc_{nom}", chemins[nom])
    return _MODS[nom]


def sonde(f):
    r = lance([ffprobe(), "-v", "error", "-show_entries",
               "stream=codec_type,width,height,r_frame_rate,start_time:stream_side_data=rotation:format=duration,start_time",
               "-of", "json", str(f)], 60, f"lecture de {Path(f).name}")
    d = json.loads(r.stdout or "{}")
    v = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in d.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not v:
        raise Refus("FICHIER_ILLISIBLE", f"FICHIER_ILLISIBLE : {f} n'a pas d'image.", 2)
    rot = 0
    for sd in v.get("side_data_list") or []:
        if "rotation" in sd:
            rot = int(float(sd["rotation"]))
    L, H = int(v["width"]), int(v["height"])
    if abs(rot) % 180 == 90:
        L, H = H, L
    f_ = lambda x: float(x) if x not in (None, "N/A") else 0.0
    n, dd = (v.get("r_frame_rate") or "30/1").split("/")
    return dict(largeur=L, hauteur=H, ips=float(n) / max(1.0, float(dd)), duree=f_(d.get("format", {}).get("duration")),
                video0=f_(v.get("start_time")), son0=f_(a.get("start_time")) if a else None, son=a is not None)


def lit_son(f, sr, debut=None, duree=None):
    import numpy as np
    cmd = [ffmpeg(), "-nostdin", "-v", "error"]
    if debut is not None:
        cmd += ["-ss", f"{max(0.0, debut):.4f}"]
    if duree is not None:
        cmd += ["-t", f"{duree:.4f}"]
    cmd += ["-i", str(f), "-vn", "-map", "0:a:0", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]
    r = lance(cmd, 600, f"lecture du son de {Path(f).name}", binaire=True)
    return np.frombuffer(r.stdout, np.float32).copy()


def horodatage(nom):
    """AAAAMMJJ-HHMMSS au début du nom (noms de la Galerie) : secondes, sinon None."""
    m = re.match(r"^(\d{8})-(\d{6})", Path(nom).name)
    if not m:
        return None
    try:
        return datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S").timestamp()
    except ValueError:
        return None


def empreinte(*x):
    h = hashlib.sha1()
    for m in x:
        h.update(json.dumps(m, sort_keys=True, ensure_ascii=False).encode() if not isinstance(m, bytes) else m)
        h.update(b"\0")
    return h.hexdigest()[:12]


def id_fichier(f):
    s = Path(f).stat()
    return [str(f), s.st_size, int(s.st_mtime)]


# ------------------------------------------------------------------------------------------------ le dossier
class Montage:
    def __init__(self, w):
        w = Path(w).expanduser().resolve()
        if not (w / "info.json").exists() or not (w / "edl.json").exists():
            raise Refus("DOSSIER_INCONNU", f"DOSSIER_INCONNU : {w} n'est pas un dossier de montage coupé (couper-silences d'abord).", 2)
        self.w = w
        self.info = json.loads((w / "info.json").read_text(encoding="utf-8-sig"))
        v = Path(self.info["video"]); voisine = w.parent / v.name
        self.video = voisine if voisine.is_file() else v
        if not self.video.is_file():
            raise Refus("VIDEO_INTROUVABLE", f"VIDÉO_INTROUVABLE : {self.info.get('video')}", 2)
        self.segs = [s for s in json.loads((w / "edl.json").read_text(encoding="utf-8-sig"))["segments"]]
        p = w / "words.cut.json"
        self.mots = json.loads(p.read_text(encoding="utf-8-sig"))["words"] if p.exists() else []
        self.total = int(self.segs[-1]["outOutF"]) if self.segs else 0
        try:
            _, self.L, self.H = brique("format").lire(w)
        except Exception as e:
            raise Refus("FORMAT_ILLISIBLE", str(e), 3)
        # le contenu : <contenu>/face/<nom>-montage
        self.contenu = w.parent.parent if w.parent.name == "face" else w.parent

    def rushs(self):
        """Les vidéos du contenu (face/, ecran/, b-roll/), sans la vidéo du montage ni ce qui a été fabriqué."""
        out = []
        for sous in ("face", "ecran", "b-roll"):
            d = self.contenu / sous
            if not d.is_dir():
                continue
            for f in sorted(d.iterdir()):
                if f.is_file() and f.suffix.lower() in VIDEOS and "-coupe" not in f.name and "-monte" not in f.name \
                        and f.resolve() != self.video.resolve() and not f.name.startswith("."):
                    out.append(f)
        return out

    def lire(self):
        p = self.w / FICHIER
        if not p.exists():
            raise Refus("ANALYSE_ABSENTE", "ANALYSE_ABSENTE : lance d'abord « multicam.py analyser ».", 2)
        return json.loads(p.read_text(encoding="utf-8"))


# ------------------------------------------------------------------------------------------------ analyse : sources
def _ncc(a, b):
    import numpy as np
    na, nb = float(np.linalg.norm(a)), float(np.linalg.norm(b))
    return float(np.dot(a, b) / (na * nb)) if na > 1e-9 and nb > 1e-9 else 0.0


class Sons:
    """Les sons des rushs, lus une fois (8 kHz et 1 kHz), avec la transformée de Fourier de recherche."""
    def __init__(self, fichiers):
        self.f = fichiers
        self.fin, self.cherche, self.fft = {}, {}, {}

    def s8(self, f):
        if f not in self.fin:
            self.fin[f] = lit_son(f, SR)
        return self.fin[f]

    def s1(self, f):
        if f not in self.cherche:
            self.cherche[f] = lit_son(f, SR_CHERCHE)
        return self.cherche[f]


def chercher_morceau(sons, morceau1, morceau8, avec_son):
    """Le rush et l'instant (s) où se trouve ce morceau du son de la vidéo du montage (copie exacte) : recherche à 1 kHz
    sur tous les rushs, affinée à 8 kHz. Rend (fichier, debut_s, ncc) ou None."""
    import numpy as np
    m = morceau1 - morceau1.mean()
    if np.linalg.norm(m) < 1e-6:
        return None
    meilleurs = []
    for f in avec_son:
        x = sons.s1(f)
        if len(x) < len(m):
            continue
        n = 1 << int(math.ceil(math.log2(len(x) + len(m))))
        cle = (f, n)
        if cle not in sons.fft:
            sons.fft[cle] = np.fft.rfft(x.astype(np.float64), n)
        c = np.fft.irfft(sons.fft[cle] * np.conj(np.fft.rfft(m.astype(np.float64), n)), n)[:len(x) - len(m) + 1]
        cs = np.concatenate([[0.0], np.cumsum(x.astype(np.float64) ** 2)])
        en = np.sqrt(np.maximum(cs[len(m):] - cs[:-len(m)], 1e-12))
        v = c / (en * np.linalg.norm(m))
        i = int(np.argmax(v))
        meilleurs.append((float(v[i]), f, i))
    meilleurs.sort(reverse=True)
    for v1, f, i in meilleurs[:3]:
        # affinage à 8 kHz autour de i / 1000 s
        x8 = sons.s8(f)
        t0 = i / SR_CHERCHE
        best = (-1.0, 0)
        for d in range(-24, 25):
            j = int(round(t0 * SR)) + d
            if j < 0 or j + len(morceau8) > len(x8):
                continue
            v = _ncc(morceau8, x8[j:j + len(morceau8)])
            if v > best[0]:
                best = (v, j)
        if best[0] >= NCC_SOURCE:
            return f, best[1] / SR, best[0]
    return None


def analyser_sources(M, sons, fichiers_son):
    """D'où vient chaque instant de la vidéo du montage : extraits contigus (fichier du rush, décalage), trouvés par le
    son (copie exacte du son du rush). On avance par blocs d'une demi-seconde ; quand un bloc ne suit plus l'extrait en
    cours, on cherche le suivant juste après, puis on place la jointure à l'échantillon près (là où chaque extrait colle
    le mieux), ramenée à l'image. Une vidéo de montage qui est elle-même un rush : un seul extrait."""
    import numpy as np
    duree = sonde(M.video)["duree"]
    if "-coupe" not in M.video.name:
        return [dict(debut=0.0, fin=round(duree, 4), fichier=str(M.video), decalage=0.0, ncc=1.0)]
    a8 = lit_son(M.video, SR)
    a1 = lit_son(M.video, SR_CHERCHE)
    B = 0.5
    # on ne cherche que là où la vidéo coupée prend quelque chose (morceaux gardés), avec une marge
    utiles = [(max(0.0, float(s["srcIn"]) - 1.0), float(s["srcOut"]) + 1.0) for s in M.segs]

    def colle(ext, t0, t1):
        i, j = int(round(t0 * SR)), int(round(t1 * SR))
        m = a8[i:j]
        if len(m) == 0 or float(np.linalg.norm(m)) < 1e-3 * math.sqrt(len(m)):
            return True   # silence : rien ne dit qu'on a changé d'extrait
        x = sons.s8(ext["fichier"]); k = i + int(round(ext["decalage"] * SR))
        return 0 <= k and k + len(m) <= len(x) and _ncc(m, x[k:k + len(m)]) >= NCC_SOURCE

    def cherche(t0, t1):
        i1, j1 = int(t0 * SR_CHERCHE), int(t1 * SR_CHERCHE)
        i8, j8 = int(round(t0 * SR)), int(round(t1 * SR))
        r = chercher_morceau(sons, a1[i1:j1], a8[i8:j8], fichiers_son)
        if r is None:
            return None
        f, debut, ncc = r
        return dict(debut=t0, fin=t1, fichier=str(f), decalage=round(debut - i8 / SR, 6), ncc=round(ncc, 3))

    def jointure(old, new, t0, t1):
        """L'instant (s, à l'image) entre t0 et t1 où old cède la place à new."""
        i, j = int(round(t0 * SR)), int(round(t1 * SR))
        m = a8[i:j].astype(np.float64)
        def err(e):
            x = sons.s8(e["fichier"]); k = i + int(round(e["decalage"] * SR))
            seg = np.zeros(len(m)); a_, b_ = max(0, k), min(len(x), k + len(m))
            if b_ > a_:
                seg[a_ - k:b_ - k] = x[a_:b_]
            return np.abs(m - seg)
        eo, en = err(old), err(new)
        cout = np.concatenate([[0.0], np.cumsum(eo)]) + (en.sum() - np.concatenate([[0.0], np.cumsum(en)]))
        s = int(np.argmin(cout))
        return round(round((t0 + s / SR) * FPS) / FPS, 6)

    extraits, cur = [], None
    t = 0.0
    fin = len(a8) / SR
    while t < fin - 1e-6:
        if not any(u0 <= t + B and t <= u1 for u0, u1 in utiles):
            t += B
            cur = None if cur is None else cur
            continue
        t1 = min(fin, t + B)
        if cur is not None and colle(cur, t, t1):
            cur["fin"] = round(t1, 6); t = t1; continue
        # un nouvel extrait : cherché sur la seconde qui suit ce bloc (la jointure est dans le bloc)
        if cur is None:
            nouveau = cherche(t, min(fin, t + 1.0)) or cherche(t, min(fin, t + 2.0))
            if nouveau is None:
                raise Refus("SOURCE_INTROUVABLE", f"SOURCE_INTROUVABLE : l'instant {t:.1f} s de {M.video.name} n'est dans aucun rush du "
                                                  "contenu : les rushs ont été déplacés ou renommés ?", 3)
            nouveau["debut"] = round(t, 6); nouveau["fin"] = round(min(fin, t + 1.0), 6)
            extraits.append(nouveau); cur = nouveau; t = nouveau["fin"]; continue
        s0 = t1 if t1 + 0.6 <= fin else t
        nouveau = cherche(s0, min(fin, s0 + 1.0)) or cherche(s0, min(fin, s0 + 2.0))
        if nouveau is None:
            raise Refus("SOURCE_INTROUVABLE", f"SOURCE_INTROUVABLE : l'instant {t:.1f} s de {M.video.name} n'est dans aucun rush du "
                                              "contenu : les rushs ont été déplacés ou renommés ?", 3)
        j = jointure(cur, nouveau, t, t1)
        cur["fin"] = j
        nouveau["debut"] = j; nouveau["fin"] = round(min(fin, s0 + 1.0), 6)
        extraits.append(nouveau); cur = nouveau; t = nouveau["fin"]
    # deux extraits voisins du même rush au même décalage : un seul
    out = []
    for e in extraits:
        if out and out[-1]["fichier"] == e["fichier"] and abs(out[-1]["decalage"] - e["decalage"]) < 1.5 / SR \
                and abs(out[-1]["fin"] - e["debut"]) < 1e-3:
            out[-1]["fin"] = e["fin"]
        else:
            out.append(e)
    return out


# ------------------------------------------------------------------------------------------------ analyse : jumeaux
def jumeaux(webcams, ecrans, sondes, sons):
    """Chaque webcam et son enregistrement d'écran : même durée (à 0,25 s) et même horodatage (à 20 s) ; le son contrôle
    (les deux pistes viennent du micro du Mac) et donne l'écart s'il y en a un."""
    import numpy as np
    out = {}
    pris = set()
    for wf in webcams:
        sw, hw = sondes[wf], horodatage(wf)
        cands = []
        for e in ecrans:
            if e in pris:
                continue
            se = sondes[e]
            if abs(se["duree"] - sw["duree"]) > DUREE_JUMEAUX:
                continue
            he = horodatage(e)
            dh = abs(he - hw) if (he is not None and hw is not None) else 0.0
            if dh > HORO_JUMEAUX:
                continue
            cands.append((dh, abs(se["duree"] - sw["duree"]), e))
        if not cands:
            continue
        cands.sort()
        e = cands[0][2]
        pris.add(e)
        j = dict(ecran=str(e), decalage=0.0, controle="horodatage")
        if sondes[e]["son"] and sw["son"]:
            try:
                a, b = sons.s8(wf), sons.s8(e)
                lags = []
                for c in np.linspace(0.15, 0.85, 3) * min(len(a), len(b)) / SR:
                    i, n = int(c * SR), int(5 * SR)
                    m = a[i:i + n]
                    if len(m) < n or np.linalg.norm(m) < 1e-4:
                        continue
                    best = (-1, 0)
                    for d in range(-int(0.5 * SR), int(0.5 * SR) + 1, 8):
                        k = i + d
                        if 0 <= k and k + n <= len(b):
                            v = _ncc(m, b[k:k + n])
                            if v > best[0]:
                                best = (v, d)
                    if best[0] > 0.5:
                        lags.append(best[1] / SR)
                if lags and max(lags) - min(lags) <= 1.0 / FPS:
                    j["decalage"] = round(float(np.median(lags)), 4)
                    j["controle"] = f"son ({len(lags)} passages)"
            except Refus:
                pass
        out[str(wf)] = j
    return out


# ------------------------------------------------------------------------------------------------ analyse : caméras
def enveloppe(x, sr=SR, pas=0.01):
    import numpy as np
    h = int(sr * pas); n = len(x) // h
    e = np.log1p(np.abs(x[:n * h]).reshape(n, h).mean(1) * 100)
    return e - e.mean()


def caler_camera(cam, webcam, sons):
    """Le calage d'une caméra sur une webcam : webcam_pts = a + (1 + b) x camera_pts, mesuré sur des passages
    indépendants (GCC-PHAT de la brique ecran-partage) autour d'un premier calage grossier (enveloppes du son). Rend un
    dict, ou None si ces deux fichiers n'ont pas filmé le même moment."""
    import numpy as np
    EP = brique("ep")
    a, b = sons.s8(cam), sons.s8(webcam)
    ea, eb = enveloppe(a), enveloppe(b)
    if len(ea) < 300 or len(eb) < 300:
        return None
    n = 1 << int(math.ceil(math.log2(len(ea) + len(eb))))
    c = np.fft.irfft(np.fft.rfft(eb, n) * np.conj(np.fft.rfft(ea, n)), n)
    lags = np.concatenate([np.arange(0, len(eb)), np.arange(-len(ea) + 1, 0)])
    vals = np.concatenate([c[:len(eb)], c[n - len(ea) + 1:]])
    # au moins 3 s en commun (normaliser par le recouvrement ferait gagner les bords, où presque rien ne se recouvre)
    rec = np.minimum(len(eb), lags + len(ea)) - np.maximum(0, lags)
    vals = np.where(rec > 300, vals, 0)
    i = int(np.argmax(vals))
    L0 = lags[i] * 0.01   # s : webcam_pts du début de la caméra
    masque = np.abs(lags - lags[i]) > 200
    second = float(vals[masque].max()) if masque.any() else 0.0
    if vals[i] <= 0 or (second > 0 and vals[i] / second < 1.2):   # les passages tranchent ensuite
        return None
    t0, t1 = max(0.0, -L0), min(len(a) / SR, len(b) / SR - L0)   # temps de la caméra en commun
    if t1 - t0 < 6:
        return None
    k = max(3, min(8, int((t1 - t0) // 12)))
    mes = []
    for j in range(k):
        c0 = t0 + (t1 - t0) * (j + 0.5) / k - PASSAGE / 2
        c0 = max(t0, min(c0, t1 - PASSAGE)); c1 = min(t1, c0 + PASSAGE)
        sa = a[int(c0 * SR):int(c1 * SR)].astype(np.float64)
        ib = int((c0 + L0 - 0.4) * SR); jb = int((c1 + L0 + 0.4) * SR)
        ib0 = max(0, ib)
        sb = b[ib0:max(ib0, jb)].astype(np.float64)
        if len(sa) < SR or len(sb) < len(sa) or np.sqrt((sa ** 2).mean()) < 1e-4:
            continue
        lg, vl = EP.correlation(sa, sb, len(sb))
        absolu = (lg + ib0 - int(c0 * SR)) / SR
        garde = np.abs(absolu - L0) <= 0.4
        if not garde.any():
            continue
        l_k, _, r_k = EP.pic(absolu[garde] * SR, vl[garde], int(0.05 * SR))
        if r_k < RAPPORT_PASSAGE:   # pic pas net : ce passage ne dit rien
            continue
        mes.append((float((c0 + c1) / 2), float(l_k / SR), float(min(r_k, 99.0))))
    if len(mes) < 2:
        return None
    t = np.array([m[0] for m in mes]); l = np.array([m[1] for m in mes])
    # ajustement robuste : médiane des pentes, puis passages d'accord
    if len(mes) >= 3 and t.max() - t.min() >= 120:   # une dérive d'horloge ne se mesure que sur de longs écarts
        pentes = [(l[q] - l[p]) / (t[q] - t[p]) for p in range(len(t)) for q in range(p + 1, len(t)) if t[q] - t[p] > 1]
        bb = float(np.median(pentes)) if pentes else 0.0
    else:
        bb = 0.0
    if abs(bb) > 0.002:   # plus de 2 ms par seconde : ce n'est pas une dérive d'horloge
        bb = 0.0
    aa = float(np.median(l - bb * t))
    ecarts = np.abs(l - (aa + bb * t))
    accord = ecarts <= ACCORD
    if accord.sum() < max(2, math.ceil(0.6 * len(mes))):
        return None
    aa = float(np.mean((l - bb * t)[accord]))
    return dict(camera=str(cam), webcam=str(webcam), a=round(aa, 5), b=round(bb, 8),
                debut=round(max(0.0, aa), 3), fin=round(aa + (1 + bb) * len(a) / SR, 3),
                passages=[dict(t=round(m[0], 1), decalage=round(m[1], 4), rapport=round(m[2], 2)) for m in mes],
                d_accord=int(accord.sum()), precision_ms=round(max(1000.0 / SR, float(ecarts[accord].max()) * 1000), 1))


def analyser(w):
    import numpy as np
    M = Montage(w)
    t_ = time.time()
    fichiers = M.rushs()
    sondes = {f: sonde(f) for f in fichiers}
    for f, s in sondes.items():
        if abs(s["video0"]) > 0.05 or (s["son0"] or 0) > 0.05:
            dire(f"AVERTISSEMENT {f.name} : image à {s['video0']:.3f} s et son à {s['son0']} s du début du fichier (calage moins sûr)")
    avec_son = [f for f in fichiers if sondes[f]["son"]]
    sons = Sons(fichiers)
    dire(f"  {len(fichiers)} fichiers dans le contenu ; je cherche d'où vient chaque morceau gardé")
    extraits = analyser_sources(M, sons, [f for f in avec_son if f.parent.name != "ecran"])
    sources = sorted({e["fichier"] for e in extraits})
    ecrans = [f for f in fichiers if f.parent.name == "ecran"]
    # webcams : les vidéos du Mac (même définition que la vidéo du montage, hors ecran/) ; les autres sont des caméras
    webcams = [f for f in fichiers if f.parent.name != "ecran" and (sondes[f]["largeur"], sondes[f]["hauteur"])
               == (int(M.info.get("largeur", 0)), int(M.info.get("hauteur", 0))) and horodatage(f) is not None]
    jum = jumeaux(webcams, ecrans, sondes, sons)
    webcams = [f for f in webcams if str(f) in jum] + [f for f in webcams if str(f) not in jum and str(f) in sources]
    cameras = [f for f in fichiers if f.parent.name != "ecran" and f not in webcams and sondes[f]["son"]]
    dire(f"  {len(jum)} jumeaux écran / webcam ; {len(cameras)} vidéo(s) d'une autre caméra à caler")
    calages = []
    for c in cameras:
        trouve = []
        for wf in webcams:
            if not sondes[wf]["son"]:
                continue
            r = caler_camera(c, wf, sons)
            if r:
                trouve.append(r)
        # une caméra ne filme qu'un moment : la meilleure webcam (passages d'accord, puis netteté des pics)
        trouve.sort(key=lambda r: (r["d_accord"], sum(p["rapport"] for p in r["passages"]) / len(r["passages"])), reverse=True)
        trouve = trouve[:1]
        for r in trouve:
            calages.append(r)
            dire(f"  caméra {c.name} : sur {Path(r['webcam']).name} de {r['debut']:.2f} à {r['fin']:.2f} s, sûr à "
                 f"{r['precision_ms']:g} ms près ({r['d_accord']}/{len(r['passages'])} passages d'accord)")
        if not trouve:
            dire(f"  caméra {c.name} : sur aucune webcam (filmée à un autre moment)")
    d = dict(version=VERSION, video=str(M.video), extraits=extraits, jumeaux=jum, cameras=calages,
             fichiers={str(f): dict(largeur=s["largeur"], hauteur=s["hauteur"], duree=round(s["duree"], 3), ips=s["ips"],
                                   taille=f.stat().st_size) for f, s in sondes.items()},
             fait_le=datetime.now().astimezone().isoformat(timespec="seconds"))
    tmp = M.w / (FICHIER + ".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.rename(M.w / FICHIER)
    ecrire_texte(M, d)
    cov = couverture(M, d)
    n_cam = sum(1 for c in cov if c["camera"]); n_ecr = sum(1 for c in cov if c["ecran"])
    dire(f"PRÊT multicam : {len(extraits)} extraits, {len(jum)} écrans, {len(calages)} calages de caméra ; "
         f"caméra sur {n_cam * 100 // max(1, len(cov))} % de la vidéo coupée, écran sur {n_ecr * 100 // max(1, len(cov))} % "
         f"(en {time.time() - t_:.0f} s) ; {M.w / FICHIER}, {M.w / 'texte-multicam.md'}")
    return d


# ------------------------------------------------------------------------------------------------ correspondances
def extrait_de(d, t):
    """L'extrait de la vidéo du montage qui contient l'instant t (début compris, fin exclue ; à une jointure, celui qui
    commence), sinon le plus proche à une milliseconde près."""
    for e in d["extraits"]:
        if e["debut"] - 1e-6 <= t < e["fin"] - 1e-6:
            return e
    for e in d["extraits"]:
        if e["debut"] - 1e-3 <= t <= e["fin"] + 1e-3:
            return e
    return None


def source_de(d, t):
    """(fichier du rush, pts) de l'instant t (s) de la vidéo du montage."""
    e = extrait_de(d, t)
    return (e["fichier"], t + e["decalage"]) if e else (None, None)


def camera_de(d, rush, t, marge=0.0):
    """(fichier de la caméra, pts) qui filme cet instant t (pts du rush), sinon (None, None)."""
    for c in d["cameras"]:
        if c["webcam"] == rush:
            tc = (t - c["a"]) / (1 + c["b"])
            if marge <= tc <= d["fichiers"][c["camera"]]["duree"] - 1.0 / FPS - marge:
                return c["camera"], tc
    return None, None


def ecran_de(d, rush, t):
    j = d["jumeaux"].get(rush)
    if not j:
        return None, None
    te = t + j["decalage"]
    if te > d["fichiers"][j["ecran"]]["duree"] - 1.0 / FPS:
        return None, None
    return j["ecran"], te


def segment_de(M, f):
    for s in M.segs:
        if int(s["outInF"]) <= f < int(s["outOutF"]):
            return s
    return None


def couverture(M, d):
    """Par morceau gardé : ce qui le filme (caméra sur tout le morceau, écran)."""
    out = []
    for s in M.segs:
        if not s.get("words"):
            continue
        a, b = float(s["srcIn"]), float(s["srcOut"]) - 1.0 / FPS
        ra, ta = source_de(d, a); rb, tb = source_de(d, b)
        cam = bool(ra and camera_de(d, ra, ta)[0] and rb == ra and camera_de(d, rb, tb)[0])
        ecr = bool(ra and ecran_de(d, ra, ta)[0])
        out.append(dict(s=s, rush=ra, t=ta, camera=cam, ecran=ecr))
    return out


def ecrire_texte(M, d):
    lignes = ["# Texte de la vidéo coupée, morceau par morceau, avec ce qui le filme", "",
              "Chaque ligne : début (s de la vidéo coupée), [caméra] si une autre caméra filme tout le morceau, [écran] si",
              "son écran a été enregistré, la vidéo d'origine, puis les mots avec leur numéro (ceux de b-roll.json).", ""]
    k = 0
    for c in couverture(M, d):
        s = c["s"]
        n = int(s["words"][1]) - int(s["words"][0]) + 1
        mots = " ".join(f"[{i}]{M.mots[i]['text']}" for i in range(k, min(k + n, len(M.mots))) if str(M.mots[i]["text"]).strip())
        k += n
        tags = ("[caméra] " if c["camera"] else "") + ("[écran] " if c["ecran"] else "")
        lignes.append(f"{s['outIn']:7.2f} s {tags}({Path(c['rush'] or '?').name} {c['t'] or 0:.1f} s) {mots}")
    (M.w / "texte-multicam.md").write_text("\n".join(lignes) + "\n", encoding="utf-8")


# ------------------------------------------------------------------------------------------------ calage sur les coupes
def passage(M, de, a):
    """Les images (i0, N) de la vidéo coupée couvertes par une entrée de b-roll.json « debut » de, « fin » a : le calage
    de la brique b-roll (à la coupe si le mot ouvre ou ferme un morceau gardé), repris tel quel."""
    B = brique("broll")
    W = M.mots
    if not (0 <= de <= a < len(W)):
        raise Refus("MOTS_FAUX", f"MOTS_FAUX : mots {de} à {a} (0 à {len(W) - 1}).", 3)
    ouvre, ferme = B.bords_des_morceaux(M.segs, W)
    i0 = ouvre[de] if de in ouvre else max(0, round(W[de]["start"] * FPS) - 1)
    suivant = next((W[i] for i in range(a + 1, len(W)) if str(W[i]["text"]).strip()), None)
    if a in ferme:
        i1 = ferme[a]
    elif suivant is not None and suivant["start"] - W[a]["end"] <= B.PAUSE_MAX:
        i1 = round(suivant["start"] * FPS)
    else:
        i1 = math.ceil(W[a]["end"] * FPS - 1e-6)
    i1 = min(i1, M.total)
    return i0, i1 - i0


def morceaux(M, d, i0, N):
    """Les images i0..i0+N-1 de la vidéo coupée, en suites continues dans un même rush : (rush, pts de la 1re image, n)."""
    out = []
    f = i0
    while f < i0 + N:
        s = segment_de(M, f)
        if s is None:
            raise Refus("COUPES_FAUSSES", f"COUPES_FAUSSES : image {f} hors des morceaux gardés.", 3)
        n = min(i0 + N, int(s["outOutF"])) - f
        t = (int(s["srcInF"]) + f - int(s["outInF"])) / FPS
        rush, tr = source_de(d, t)
        if rush is None:
            raise Refus("SOURCE_INCONNUE", f"SOURCE_INCONNUE : l'instant {t:.2f} s de la vidéo du montage n'a pas de rush connu "
                                           "(relance « analyser »).", 3)
        # un extrait peut finir au milieu d'un morceau gardé : on coupe la suite là
        e = extrait_de(d, t)
        reste = int(math.floor((e["fin"] - t) * FPS + 1e-6))
        if 0 < reste < n:
            n = reste
        out.append(dict(rush=rush, t=round(tr, 5), n=n, f=f))
        f += n
    return out


# ------------------------------------------------------------------------------------------------ visage et cadres
_VISAGES = {}


def visage(fichier, t, largeur_src):
    """(haut des cheveux, menton, centre x) en px du fichier, à l'instant t, par Apple Vision (brique ecran-partage)."""
    cle = (fichier, round(t, 1))
    if cle not in _VISAGES:
        EP = brique("ep")
        img = EP._extrait(fichier, t, 960)
        v = None
        if img is not None:
            try:
                v = EP._visage(img)
            except Exception:
                v = None
        k = largeur_src / 960.0
        _VISAGES[cle] = tuple(x * k for x in v) if v else None
    return _VISAGES[cle]


def visage_median(fichier, instants, L, H):
    vus = [v for v in (visage(fichier, t, L) for t in instants) if v]
    if not vus:
        return None
    med = lambda i: sorted(v[i] for v in vus)[len(vus) // 2]
    return med(0), med(1), med(2)


def de_face(instants):
    """Son visage est-il de face sur ces images (fichier, instant) ? Apple Vision (angle du visage, révision 3) : la
    moitié au moins des images avec un visage assez grand et tourné de moins de YAW_FACE."""
    import Vision
    EP = brique("ep")
    oui = n = 0
    for f, t in instants:
        img = EP._extrait(f, t, 960)
        if img is None:
            continue
        n += 1
        try:
            req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
            req.setRevision_(3)
            Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(EP._cgimage(img), {}).performRequests_error_([req], None)
            r = max(req.results() or [], key=lambda r: r.boundingBox().size.height, default=None)
            if r is not None and r.boundingBox().size.height >= 0.08 and r.yaw() is not None and abs(float(r.yaw())) <= YAW_FACE:
                oui += 1
        except Exception:
            pass
    return n > 0 and oui * 2 >= n


def cadre_visage(v, L, H, rapport, hauteur_tete):
    """Un cadre (x, y, l, h) de rapport l/h donné, centré sur son visage, où la tête (cheveux-menton) prend
    `hauteur_tete` de la hauteur du cadre ; borné à l'image, en px pairs."""
    if v is None:
        h = H; l = min(L, h * rapport); h = l / rapport
        return (int((L - l) / 2) // 2 * 2, 0, int(l) // 2 * 2, int(h) // 2 * 2)
    ch, me, cx = v
    tete = max(20.0, me - ch)
    h = min(H, tete / hauteur_tete, L / rapport)
    l = h * rapport
    cy = (ch + me) / 2 + 0.12 * tete
    x = max(0.0, min(cx - l / 2, L - l)); y = max(0.0, min(cy - h / 2, H - h))
    p = lambda z: int(round(z / 2)) * 2
    l2, h2 = p(l), p(h)
    return (max(0, min(p(x), L - l2)), max(0, min(p(y), H - h2)), l2, h2)


def masque_rond(dossier, D, bord):
    """Le masque d'un rond de D px (bords lissés) et son anneau clair, en PNG (une seule image, jamais en boucle)."""
    from PIL import Image, ImageDraw
    m, a = dossier / f"rond-{D}.png", dossier / f"anneau-{D}-{bord}.png"
    if not m.exists() or not a.exists():
        k = 4
        im = Image.new("L", (D * k, D * k), 0); ImageDraw.Draw(im).ellipse([0, 0, D * k - 1, D * k - 1], fill=255)
        im.resize((D, D), Image.LANCZOS).save(m)
        an = Image.new("RGBA", (D * k, D * k), (0, 0, 0, 0))
        ImageDraw.Draw(an).ellipse([0, 0, D * k - 1, D * k - 1], outline=(242, 238, 230, 255), width=bord * k)
        an.resize((D, D), Image.LANCZOS).save(a)
    return m, a


def coins_calmes(ecran, instants, L, H, zone):
    """Le coin de l'écran (tel qu'il sera cadré) le plus calme : peu de contours et rien qui bouge, sur plusieurs images.
    Rend (coin, part occupée) ; « bas-droite » d'abord à égalité."""
    import numpy as np
    EP = brique("ep")
    imgs = []
    for t in instants:
        im = EP._extrait(ecran, t, 480)
        if im is not None:
            imgs.append(im.astype(np.float32).mean(2))
    if not imgs:
        return "bas-droite", 1.0
    occ = {}
    for nom, (fx, fy) in {"bas-droite": (1, 1), "bas-gauche": (0, 1), "haut-droite": (1, 0), "haut-gauche": (0, 0)}.items():
        parts = []
        for g in imgs:
            hh, ll = g.shape
            # zone en px de l'image réduite : le cadre de l'écran tel qu'il sera posé
            x0, y0, zl, zh = [v * ll / L if i % 2 == 0 else v * hh / H for i, v in enumerate(zone)]
            cw, chh = zl * 0.22, zh * 0.36
            xa = int(x0 + (zl - cw if fx else 0)); ya = int(y0 + (zh - chh if fy else 0))
            r = g[ya:ya + int(chh), xa:xa + int(cw)]
            if r.size == 0:
                continue
            gx = np.abs(np.diff(r, axis=1)); gy = np.abs(np.diff(r, axis=0))
            parts.append(float((gx > 18).mean() + (gy > 18).mean()) / 2)
        occ[nom] = max(parts) if parts else 1.0
    nom = min(occ, key=lambda k: (round(occ[k], 3), k != "bas-droite"))
    return nom, occ[nom]


def etalonnage(M):
    """L'étalonnage du style (celui que le rendu pose sur la vidéo du montage), pour que ses plans de caméra et de webcam
    aient la même image ; « » si on ne peut pas le lire (avertissement)."""
    if hasattr(M, "_et"):
        return M._et
    try:
        R = brique("rendu")
        R.regler_definition(M.w)
        C = R.constantes(R.trouve_node(), R.bibliotheque(), M.w)
        e = C.get("ETALONNAGE_CAMERA") or C.get("ETALONNAGE") or ""
        M._et = "" if e == "null" else e
    except SystemExit:
        M._et = ""
    except Exception:
        M._et = ""
    if not M._et:
        dire("AVERTISSEMENT étalonnage du style introuvable : les plans de caméra gardent leurs couleurs d'origine")
    return M._et


def sans_vignette(e):
    return ",".join(x for x in e.split(",") if x and not x.startswith("vignette")) if e else ""


# ------------------------------------------------------------------------------------------------ fabriquer un plan
def chaine_entree(f, t, n, k=1.0):
    """Entrée ffmpeg d'un morceau : n images à 30 i/s depuis l'instant t du fichier (vitesse k)."""
    return ["-ss", f"{max(0.0, t):.4f}", "-t", f"{n / FPS * k + 0.6:.4f}", "-i", str(f)]


def fabriquer(M, d, p, i0, N, dossier):
    """Fabrique le plan p (déjà vérifié) sur les images i0..i0+N-1 : un fichier vidéo de N images exactement, à 30 i/s,
    à la définition du montage. Rend (chemin, description)."""
    L, H = M.L, M.H
    vertical = H > L
    typ = p["type"]
    mc = morceaux(M, d, i0, N)
    R = brique("rendu")
    cache = M.w / "rendu-cache"; cache.mkdir(exist_ok=True)
    et = etalonnage(M)
    ff = ffmpeg()
    entrees, graphe, desc = [], [], {}
    k_in = 0

    def entree(f, t, n, k=1.0):
        nonlocal k_in
        entrees.extend(chaine_entree(f, t, n, k))
        sdr = R.vers_sdr(ff, f, cache)
        lab = f"[{k_in}:v]" + (f"{sdr}," if sdr else "")
        k_in += 1
        return lab

    def fin_morceau(src, n, j, k=1.0):
        vit = f"setpts=(PTS-STARTPTS)/{k:.6f}," if abs(k - 1) > 1e-6 else "setpts=PTS-STARTPTS,"
        return f"{src}{vit}fps={FPS}:round=near,"

    def cle_n(lab, n, j):
        return f"tpad=stop_mode=clone:stop=4,trim=end_frame={n},setpts=N/{FPS}/TB,setsar=1,format=yuv420p[m{j}]"

    if typ == "camera":
        cams = []
        for m in mc:
            cf, tc = camera_de(d, m["rush"], m["t"])
            cf2, _ = camera_de(d, m["rush"], m["t"] + (m["n"] - 1) / FPS)
            if not cf or cf2 != cf:
                raise Refus("CAMERA_ABSENTE", f"CAMERA_ABSENTE : la caméra ne filme pas tout le passage ({(m['f']) / FPS:.1f} s de la vidéo "
                                              "coupée) : prends un passage plus court ou un autre plan.", 3)
            cams.append((cf, tc))
        cf0 = cams[0][0]; sc = d["fichiers"][cf0]
        v = visage_median(cf0, [tc for _, tc in cams[:3]], sc["largeur"], sc["hauteur"])
        if vertical:
            x, y, l, h = cadre_visage(v, sc["largeur"], sc["hauteur"], L / H, 0.30)
        else:
            x, y, l, h = 0, 0, sc["largeur"], sc["hauteur"]
        for j, (m, (cf, tc)) in enumerate(zip(mc, cams)):
            lab = entree(cf, tc, m["n"])
            graphe.append(fin_morceau(lab, m["n"], j) + f"crop={l}:{h}:{x}:{y},scale={L}:{H}:force_original_aspect_ratio=increase:flags=lanczos,"
                          f"crop={L}:{H}," + (f"{et}," if et else "") + cle_n(lab, m["n"], j))
        desc = dict(source=sorted({Path(c).name for c, _ in cams}))
    elif typ == "webcam":
        z = float(p.get("serre", 1.15))
        sw = d["fichiers"].get(mc[0]["rush"]) or {"largeur": M.info["largeur"], "hauteur": M.info["hauteur"]}
        v = visage_median(mc[0]["rush"], [m["t"] + m["n"] / FPS / 2 for m in mc[:3]], sw["largeur"], sw["hauteur"])
        if vertical:
            x, y, l, h = cadre_visage(v, sw["largeur"], sw["hauteur"], L / H, 0.34)
        else:
            lw, hw = sw["largeur"] / z, sw["hauteur"] / z
            if v:
                ch, me, cx = v; cy = (ch + me) / 2
            else:
                cx, cy = sw["largeur"] / 2, sw["hauteur"] * 0.45
            x = max(0, min(cx - lw / 2, sw["largeur"] - lw)); y = max(0, min(cy - hw * 0.45, sw["hauteur"] - hw))
            x, y, l, h = int(x) // 2 * 2, int(y) // 2 * 2, int(lw) // 2 * 2, int(hw) // 2 * 2
        for j, m in enumerate(mc):
            lab = entree(m["rush"], m["t"], m["n"])
            graphe.append(fin_morceau(lab, m["n"], j) + f"crop={l}:{h}:{x}:{y},scale={L}:{H}:flags=lanczos," + (f"{et}," if et else "")
                          + cle_n(lab, m["n"], j))
        desc = dict(source=sorted({Path(m["rush"]).name for m in mc}), serre=z)
    elif typ in ("ecran", "ecran-accelere"):
        ecrans = []
        for m in mc:
            ef, te = ecran_de(d, m["rush"], m["t"])
            if not ef:
                raise Refus("ECRAN_ABSENT", f"ECRAN_ABSENT : pas d'enregistrement d'écran pour le passage à {m['f'] / FPS:.1f} s de la "
                                            "vidéo coupée.", 3)
            ecrans.append((ef, te))
        ef0 = ecrans[0][0]; se = d["fichiers"][ef0]
        mise = p.get("mise_en_page", "auto")
        # cadre de l'écran : plein cadre (léger recadrage, la barre des menus d'abord) si la perte est faible, sinon ajusté
        if typ == "ecran-accelere":
            if p.get("depart") is not None:
                ef0 = str(M.contenu / "ecran" / p["ecran"]) if p.get("ecran") else ef0
                depart = float(p["depart"]); jusqua = float(p.get("jusqua", depart + N / FPS * float(p.get("vitesse", 3))))
            else:
                # ce qu'il a fait pendant le passage, coupes comprises : du début du 1er morceau à la fin du dernier
                depart = ecrans[0][1]
                jusqua = ecrans[-1][1] + mc[-1]["n"] / FPS
                s_der = segment_de(M, i0 + N - 1)
                suite = [x for x in M.segs if int(x["outInF"]) == int(s_der["outOutF"])]
                if suite:   # jusqu'au morceau gardé suivant, s'il vient du même enregistrement
                    r2, t2 = source_de(d, float(suite[0]["srcIn"]))
                    e2, te2 = ecran_de(d, r2, t2) if r2 else (None, None)
                    if e2 == ef0 and te2 > jusqua:
                        jusqua = te2
            k = float(p.get("vitesse") or (jusqua - depart) / (N / FPS))
            if not 0.5 <= k <= VITESSE_MAX_ACCEL:
                raise Refus("VITESSE_HORS", f"VITESSE_HORS : il faudrait passer l'écran à la vitesse {k:.1f} (de 0,5 à {VITESSE_MAX_ACCEL:g}) : "
                                            "donne « depart » et « jusqua » (s de l'enregistrement d'écran).", 3)
            if not Path(ef0).is_file():
                raise Refus("ECRAN_INTROUVABLE", f"ECRAN_INTROUVABLE : {ef0}", 2)
            se = d["fichiers"].get(ef0) or {"largeur": sonde(ef0)["largeur"], "hauteur": sonde(ef0)["hauteur"]}
            lab = entree(ef0, depart, N, k)
            graphe.append(fin_morceau(lab, N, 0, k) + chaine_ecran(se, L, H, vertical, plein=True) + "," + cle_n(lab, N, 0))
            mc = [dict(n=N)]
            desc = dict(source=[Path(ef0).name], depart=round(depart, 2), jusqua=round(jusqua, 2), vitesse=round(k, 2))
        else:
            # le visage : la caméra si elle filme le morceau et qu'on y voit son visage de face (sinon une caméra de côté
            # ou de dos donne un rond sombre sans sa bouche), sinon la webcam, au même instant
            choix = p.get("visage", "auto")
            couvre = []
            for m in mc:
                cf, tc = camera_de(d, m["rush"], m["t"])
                cf2, _ = camera_de(d, m["rush"], m["t"] + (m["n"] - 1) / FPS)
                couvre.append((cf, tc) if cf and cf2 == cf else (None, None))
            cam_ok = choix == "camera" or (choix == "auto" and any(c for c, _ in couvre)
                                            and de_face([(c, tc + mm["n"] / FPS / 2) for (c, tc), mm in zip(couvre, mc) if c][:3]))
            faces = []
            for m, (cf, tc) in zip(mc, couvre):
                if choix == "aucun":
                    faces.append((None, None))
                elif cam_ok and cf:
                    faces.append((cf, tc))
                elif choix == "camera":
                    raise Refus("CAMERA_ABSENTE", f"CAMERA_ABSENTE : la caméra ne filme pas le passage à {m['f'] / FPS:.1f} s : "
                                                  "« visage » : « auto » prend la webcam là.", 3)
                else:
                    faces.append((m["rush"], m["t"]))
            mise_reelle, coin = mise, None
            if vertical:
                mise_reelle = "partage"
            else:
                zc = zone_ecran(se, L, H)
                if mise in ("auto", "coin"):
                    inst = [te + mm["n"] / FPS / 2 for (_, te), mm in zip(ecrans[:4], mc[:4])]
                    coin, occ = coins_calmes(ef0, inst, L, H, zc)
                    if mise == "auto":
                        mise_reelle = "coin" if occ <= COIN_VIDE else "cote"
                    else:
                        mise_reelle = "coin"
                    if p.get("coin"):
                        coin = p["coin"]
            D = 340 if mise_reelle == "coin" else 400
            if mise_reelle == "partage":
                D = None
            rond, anneau = masque_rond(dossier, D, 6) if D else (None, None)
            # cadres du visage, par source (médiane sur ses morceaux)
            cadres = {}
            for src in {f for f, _ in faces if f}:
                sf = d["fichiers"].get(src) or {"largeur": M.info["largeur"], "hauteur": M.info["hauteur"]}
                ts = [tf for f, tf in faces if f == src][:3]
                v = visage_median(src, ts, sf["largeur"], sf["hauteur"])
                rap = (L / (H / 2)) if mise_reelle == "partage" else 1.0
                cadres[src] = cadre_visage(v, sf["largeur"], sf["hauteur"], rap, 0.46 if mise_reelle == "partage" else 0.42)
            et_v = sans_vignette(et)
            fond = couleur_fond(ef0)
            cote_v = "gauche" if p.get("cote_visage") == "gauche" else "droite"
            for j, (m, (ef, te), (fsrc, tf)) in enumerate(zip(mc, ecrans, faces)):
                le = entree(ef, te, m["n"])
                graphe.append(fin_morceau(le, m["n"], j) + (chaine_ecran(se, L, H, True, plein=False, fond=fond) if mise_reelle == "partage"
                              else chaine_ecran(se, L, H, False, plein=(mise_reelle == "coin"), fond=fond, cote=(mise_reelle == "cote"), D=D,
                                                cote_visage=cote_v))
                              + f"[e{j}]")
                if fsrc:
                    lv = entree(fsrc, tf, m["n"])
                    x, y, l, h = cadres[fsrc]
                    if mise_reelle == "partage":
                        graphe.append(fin_morceau(lv, m["n"], j) + f"crop={l}:{h}:{x}:{y},scale={L}:{H // 2}:flags=lanczos," + (f"{et}," if et else "")
                                      + f"format=yuv420p[v{j}]")
                        graphe.append(f"[v{j}][e{j}]vstack=inputs=2,tpad=stop_mode=clone:stop=4,trim=end_frame={m['n']},setpts=N/{FPS}/TB,setsar=1,format=yuv420p[m{j}]")
                    else:
                        ir = entree(rond, 0, 1)   # une image, lue une fois (pas de boucle infinie)
                        ia = entree(anneau, 0, 1)
                        if mise_reelle == "coin":
                            mg = 40
                            px = L - D - mg if "droite" in coin else mg
                            py = H - D - mg if "bas" in coin else mg
                        else:
                            lc = largeur_cote(se, L, H, D)
                            colonne = (L - lc - 3 * 40 - D) // 2   # le rond au milieu de la colonne libre
                            px = 40 + colonne if cote_v == "gauche" else lc + 2 * 40 + colonne
                            py = (H - D) // 2
                        graphe.append(fin_morceau(lv, m["n"], j) + f"crop={l}:{h}:{x}:{y},scale={D}:{D}:flags=lanczos," + (f"{et_v}," if et_v else "")
                                      + f"format=rgba[vf{j}]")
                        graphe.append(f"{ir.rstrip(',')}format=gray[mk{j}]")
                        graphe.append(f"[vf{j}][mk{j}]alphamerge[va{j}]")
                        graphe.append(f"[va{j}]{ia.rstrip(',')}overlay=0:0[vb{j}]")
                        graphe.append(f"[e{j}][vb{j}]overlay={px}:{py}:eof_action=repeat,tpad=stop_mode=clone:stop=4,trim=end_frame={m['n']},"
                                      f"setpts=N/{FPS}/TB,setsar=1,format=yuv420p[m{j}]")
                else:
                    graphe.append(f"[e{j}]tpad=stop_mode=clone:stop=4,trim=end_frame={m['n']},setpts=N/{FPS}/TB,setsar=1,format=yuv420p[m{j}]")
            desc = dict(source=sorted({Path(e).name for e, _ in ecrans}), visage=sorted({Path(f).name for f, _ in faces if f}),
                        mise_en_page=mise_reelle, **({"coin": coin} if mise_reelle == "coin" else {}),
                        **({"cote_visage": cote_v} if mise_reelle == "cote" else {}))
    else:
        raise Refus("TYPE_INCONNU", f"TYPE_INCONNU : « {typ} » (camera, webcam, ecran, ecran-accelere).", 3)
    n_m = len(mc)
    graphe.append("".join(f"[m{j}]" for j in range(n_m)) + (f"concat=n={n_m}:v=1:a=0[out]" if n_m > 1 else "null[out]"))
    g = ";\n".join(graphe)
    cle = empreinte(VERSION, typ, L, H, g, [id_fichier(entrees[i + 5]) if Path(entrees[i + 5]).exists() else entrees[i + 5]
                                            for i in range(0, len(entrees), 6)], entrees)
    out = dossier / f"{typ}-{cle}.mp4"
    if out.exists() and compter_images(out) == N:
        return out, desc, True
    tmp = dossier / f"{typ}-{cle}.partiel.mp4"
    gp = dossier / f"{typ}-{cle}.graphe.txt"
    gp.write_text(g + "\n", encoding="utf-8")
    delai = DELAI_MIN + DELAI_PAR_S * N / FPS
    lance([ff, "-nostdin", "-v", "error", "-y", *entrees, "-filter_complex_script", str(gp), "-map", "[out]", "-an",
           "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", str(FPS), "-g", str(FPS),
           "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", str(tmp)],
          delai, f"le plan {typ} à {i0 / FPS:.1f} s")
    n = compter_images(tmp)
    if n != N:
        tmp.unlink(missing_ok=True)
        raise Refus("PLAN_FAUX", f"PLAN_FAUX : le plan {typ} à {i0 / FPS:.1f} s a {n} images au lieu de {N}.", 5)
    tmp.rename(out)
    gp.unlink(missing_ok=True)
    return out, desc, False


def compter_images(f):
    r = lance([ffprobe(), "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets",
               "-of", "csv=p=0", str(f)], 120, f"compte des images de {Path(f).name}")
    try:
        return int(r.stdout.strip().split(",")[0])
    except ValueError:
        return -1


_FONDS = {}


def couleur_fond(ecran):
    """La couleur de fond d'un écran ajusté : un gris très sombre neutre (le cadre de l'écran se détache)."""
    return "0x111214"


def zone_ecran(se, L, H):
    """Le cadre de l'écran plein cadre en 16:9 : (x, y, l, h) en px de la sortie, de toute l'image de l'écran posée."""
    return (0, 0, L, H)


def largeur_cote(se, L, H, D):
    """Largeur de l'écran réduit (mise en page « côté ») : il laisse une colonne pour son visage."""
    mg = 40
    l = L - D - 3 * mg
    h = l * se["hauteur"] / se["largeur"]
    if h > H - 2 * mg:
        h = H - 2 * mg; l = h * se["largeur"] / se["hauteur"]
    return int(l) // 2 * 2


def chaine_ecran(se, L, H, vertical, plein=True, fond="0x111214", cote=False, D=0, cote_visage="droite"):
    """L'écran mis en page (sans le visage). 16:9 plein : rempli si la perte est faible (on rogne d'abord la barre des
    menus du Mac, en haut), sinon ajusté sur le fond. 16:9 côté : réduit à gauche, une colonne libre à droite pour le
    visage. 9:16 : moitié basse (écran partagé) ou l'image entière (écran accéléré), ajusté sur le fond."""
    El, Eh = se["largeur"], se["hauteur"]
    if vertical:
        hh = H // 2 if not plein else H
        return (f"scale={L}:{hh}:force_original_aspect_ratio=decrease:flags=lanczos,pad={L}:{hh}:(ow-iw)/2:(oh-ih)/2:color={fond},"
                "setsar=1,format=yuv420p")
    if cote:
        lc = largeur_cote(se, L, H, D)
        hc = int(lc * Eh / El) // 2 * 2
        x = 40 if cote_visage == "droite" else L - lc - 40
        return (f"scale={lc}:{hc}:flags=lanczos,pad={L}:{H}:{x}:(oh-ih)/2:color={fond},setsar=1,format=yuv420p")
    hc = L * Eh / El
    perte = 1 - H / hc if hc > H else 1 - (H * El / Eh) / L if H * El / Eh < L else 0
    if hc >= H and perte <= 0.16:
        hc2 = int(round(hc / 2)) * 2
        menus = int(round(hc2 * 0.0377))   # la barre des menus du Mac : ~3,8 % de la hauteur de l'écran
        y = min(menus, hc2 - H)
        return f"scale={L}:{hc2}:flags=lanczos,crop={L}:{H}:0:{y},setsar=1,format=yuv420p"
    return (f"scale={L}:{H}:force_original_aspect_ratio=decrease:flags=lanczos,pad={L}:{H}:(ow-iw)/2:(oh-ih)/2:color={fond},"
            "setsar=1,format=yuv420p")


# ------------------------------------------------------------------------------------------------ plans
def plans(w):
    M = Montage(w)
    d = M.lire()
    for f, s in d["fichiers"].items():
        if not Path(f).is_file() or Path(f).stat().st_size != s["taille"]:
            raise Refus("RUSHS_CHANGES", f"RUSHS_CHANGÉS : {Path(f).name} a changé ou disparu depuis l'analyse : relance « analyser ».", 3)
    p = M.w / DEMANDE
    if not p.exists():
        raise Refus("DEMANDE_ABSENTE", f"DEMANDE_ABSENTE : écris {p} (les plans voulus, par mots).", 2)
    try:
        dem = json.loads(p.read_text(encoding="utf-8-sig"))
    except Exception as e:
        raise Refus("DEMANDE_ILLISIBLE", f"DEMANDE_ILLISIBLE : {p} ({e})", 3)
    liste = dem.get("plans") or []
    if not liste:
        raise Refus("DEMANDE_ILLISIBLE", "DEMANDE_ILLISIBLE : aucun plan dans multicam-plans.json.", 3)
    dossier = M.w / DOSSIER_PLANS; dossier.mkdir(exist_ok=True)
    poses = []
    for n, pl in enumerate(liste, 1):
        try:
            de, a = int(pl["de"]), int(pl["a"])
        except Exception:
            raise Refus("DEMANDE_ILLISIBLE", f"DEMANDE_ILLISIBLE : plan n°{n} sans « de » et « a » (numéros des mots).", 3)
        i0, N = passage(M, de, a)
        if N < FPS // 2:
            raise Refus("PLAN_COURT", f"PLAN_COURT : plan n°{n} (mots {de} à {a}) : moins d'une demi-seconde à l'écran.", 3)
        poses.append((i0, N, n, pl))
    poses.sort(key=lambda x: x[0])
    for x, y in zip(poses, poses[1:]):
        if y[0] < x[0] + x[1]:
            raise Refus("PLANS_CHEVAUCHENT", f"PLANS_CHEVAUCHENT : le plan n°{x[2]} (jusqu'à {(x[0] + x[1]) / FPS:.2f} s) déborde sur le "
                                             f"n°{y[2]} (dès {y[0] / FPS:.2f} s) : fais finir le premier un mot plus tôt.", 3)
    entrees, faits, neufs = [], [], 0
    t_ = time.time()
    for i0, N, n, pl in poses:
        f, desc, deja = fabriquer(M, d, pl, i0, N, dossier)
        neufs += 0 if deja else 1
        e = {"fichier": str(f), "debut": int(pl["de"]), "fin": int(pl["a"]), "multicam": dict(type=pl["type"], **desc)}
        entrees.append(e)
        faits.append((i0, N, pl["type"], desc, f))
        dire(f"  n°{n} {i0 / FPS:7.2f} à {(i0 + N) / FPS:7.2f} s : {pl['type']} ({', '.join(desc.get('source', []))}"
             + (f" ; visage {', '.join(desc['visage'])}" if desc.get("visage") else "")
             + (f" ; {desc['mise_en_page']}" if desc.get("mise_en_page") else "")
             + (f" ; vitesse {desc['vitesse']}" if desc.get("vitesse") else "") + (")" if not deja else ", déjà fait)"))
    # b-roll.json : les entrées multicam remplacées, les autres gardées
    bp = M.w / "b-roll.json"
    autres = []
    if bp.exists():
        try:
            autres = [b for b in json.loads(bp.read_text(encoding="utf-8-sig")).get("brolls") or [] if b and not b.get("multicam")]
        except Exception:
            autres = []
    ancien = bp.read_text(encoding="utf-8") if bp.exists() else None
    tout = sorted(autres + entrees, key=lambda b: int(b["debut"]))
    bp.write_text(json.dumps({"brolls": tout}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    # contrôle : le calage de la brique b-roll tombe exactement sur nos images
    B = brique("broll")
    try:
        pz = B.poses_de(M.w)
    except B.BrollFaux as e:
        if ancien is None:
            bp.unlink(missing_ok=True)
        else:
            bp.write_text(ancien, encoding="utf-8")
        raise Refus("B_ROLL_REFUSE", f"B-ROLL_REFUSÉ : {e.message} (b-roll.json remis comme avant)", 3)
    par_fichier = {str(x["f"]): x for x in pz}
    for i0, N, typ, desc, f in faits:
        x = par_fichier.get(str(f))
        if not x or x["i0"] != i0 or x["N"] != N or abs(x["k"] - 1) > 1e-9 or x["depart"] != 0:
            raise Refus("CALAGE_DIFFERENT", f"CALAGE_DIFFÉRENT : le plan {Path(f).name} est posé aux images {x and x['i0']} (+{x and x['N']}) "
                                            f"au lieu de {i0} (+{N}).", 5)
    # le cache : on retire les plans qui ne servent plus
    gardes = {str(f) for *_, f in faits}
    for vieux in dossier.glob("*.mp4"):
        if str(vieux) not in gardes:
            vieux.unlink(missing_ok=True)
    dire(f"PRÊT plans={len(faits)} ({neufs} fabriqués en {time.time() - t_:.0f} s) ; b-roll.json : {len(tout)} entrées "
         f"({len(autres)} autres plans gardés) ; lance maintenant b-roll.py preparer")
    verifier(M.w)


# ------------------------------------------------------------------------------------------------ vérifier
def verifier(w, maxi=TROU_MAX):
    M = Montage(w)
    B = brique("broll")
    try:
        pz = B.poses_de(M.w) if (M.w / "b-roll.json").exists() else []
    except B.BrollFaux as e:
        raise Refus("B_ROLL_ILLISIBLE", e.message, 3)
    plans_ = {}
    try:
        for b in json.loads((M.w / "b-roll.json").read_text(encoding="utf-8-sig")).get("brolls") or []:
            plans_[str(b["fichier"])] = b.get("multicam") or {"type": "plan filmé"}
    except Exception:
        pass
    vus, f = [], 0
    for x in sorted(pz, key=lambda x: x["i0"]):
        if x["i0"] > f:
            vus.append((f, x["i0"], "vidéo du montage", M.video.name))
        mc = plans_.get(str(x["f"]), {})
        vus.append((x["i0"], x["i0"] + x["N"], mc.get("type", "plan filmé"),
                    ", ".join(mc.get("source", [x["f"].name])) + (f" + visage {', '.join(mc['visage'])}" if mc.get("visage") else "")))
        f = x["i0"] + x["N"]
    if f < M.total:
        vus.append((f, M.total, "vidéo du montage", M.video.name))
    trous, longs = [], []
    dire(f"Ce qu'on voit, de 0 à {M.total / FPS:.1f} s :")
    for a, b, typ, src in vus:
        du = (b - a) / FPS
        dire(f"  {a / FPS:7.2f} à {b / FPS:7.2f} s ({du:5.1f} s) {typ} : {src}")
        if typ == "vidéo du montage" and du > maxi:
            trous.append((a, b))
        elif du > maxi + TOLERANCE_LONG:
            longs.append((a, b, typ))
    for a, b in trous:
        dire(f"TROU {a / FPS:.2f} à {b / FPS:.2f} s : la vidéo du montage seule pendant {(b - a) / FPS:.1f} s")
    for a, b, typ in longs:
        dire(f"LONG {a / FPS:.2f} à {b / FPS:.2f} s : le même plan ({typ}) pendant {(b - a) / FPS:.1f} s")
    dire(f"PRÊT vérification : {len(vus)} plans, {len(trous)} trou(s), {len(longs)} plan(s) de plus de {maxi:g} s")
    return vus, trous, longs


# ------------------------------------------------------------------------------------------------ image
def image(w, t, sortie):
    M = Montage(w)
    f = int(round(t * FPS))
    B = brique("broll")
    pz = B.poses_de(M.w) if (M.w / "b-roll.json").exists() else []
    for x in pz:
        if x["i0"] <= f < x["i0"] + x["N"]:
            src, tt = x["f"], x["depart"] + (f - x["i0"]) / FPS * x["k"]
            break
    else:
        s = segment_de(M, f)
        src, tt = M.video, (int(s["srcInF"]) + f - int(s["outInF"])) / FPS
    lance([ffmpeg(), "-nostdin", "-v", "error", "-y", "-ss", f"{tt:.4f}", "-i", str(src), "-frames:v", "1", str(sortie)], 60, "l'image")
    dire(f"PRÊT {sortie} ({Path(src).name} à {tt:.2f} s)")


def main():
    a = sys.argv[1:]
    try:
        if len(a) == 2 and a[0] == "analyser":
            analyser(a[1])
        elif len(a) == 2 and a[0] == "plans":
            plans(a[1])
        elif len(a) >= 2 and a[0] == "verifier":
            mx = float(a[a.index("--max") + 1]) if "--max" in a else TROU_MAX
            verifier(a[1], mx)
        elif len(a) == 4 and a[0] == "image":
            image(a[1], float(a[2]), a[3])
        else:
            dire(__doc__); sys.exit(2)
    except Refus as e:
        dire(e.message); sys.exit(e.sortie)
    except ImportError as e:
        dire(f"OUTIL_MANQUANT : {e} (numpy, pillow, pyobjc Vision et Quartz)"); sys.exit(7)


if __name__ == "__main__":
    main()
