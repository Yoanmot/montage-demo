"""Lecture du style pour les modules Python de l'exécuteur (camera, detourage, son, rendu).
La SEULE source des valeurs est style/style.json (copie du style @ia.yoan dans le skill animations-yoan du monteur de
Yoan). Pas de variable MONTEUR_STYLE ici : dans le studio elle désigne le style de la bibliothèque de Romain (un nom de
dossier), pas ce fichier. Les chemins de fichiers du style sont relatifs à son dossier."""
import json, os
from pathlib import Path

ICI = Path(__file__).resolve().parent
STYLE_JSON = (ICI.parent / "style" / "style.json").resolve()
STYLE = json.loads(STYLE_JSON.read_text())
import shutil
FF = os.environ.get("FFMPEG") or shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
FFPROBE = os.environ.get("FFPROBE") or shutil.which("ffprobe") or "/opt/homebrew/bin/ffprobe"


def fichier(rel):
    """Chemin réel d'un fichier du style (polices, sons, grain)."""
    return STYLE_JSON.parent / rel


IPS = STYLE["format"]["ips"]
LARGEUR, HAUTEUR = STYLE["format"]["largeur"], STYLE["format"]["hauteur"]


# Style de CETTE vidéo (2026-11-19) : le style ci-dessus est le défaut. Une demande de Yoan pour une vidéo seulement
# (police, couleur, taille ou arrivée des sous-titres, couleurs d'une animation...) s'écrit dans
# <dossier>-montage/style-video.json, clé « style » (mêmes clés que style.json, fusionnées en profondeur ; un chemin de
# police peut être complet). Les scripts qui la lisent l'appliquent ici (STYLE modifié sur place, pour tous les modules
# qui l'ont importé) et posent STYLE_VIDEO pour les pages des calques (calques/style.mjs). Sans fichier : rien ne change.
STYLE_VIDEO = "style-video.json"


def _fusion(cible, ajout):
    for k, v in ajout.items():
        if k.startswith("_"):
            continue
        if isinstance(v, dict) and isinstance(cible.get(k), dict):
            _fusion(cible[k], v)
        else:
            cible[k] = v


def format_youtube(w):
    """Le dossier de montage est-il une vidéo YouTube (format.json écrit par format.py de la brique rendu) ? Lu ici sans
    importer la brique : format.json dit « format » ; la déclinaison 16:9 du style est la clé « youtube » de style.json."""
    f = Path(w) / "format.json"
    if not f.exists():
        return False
    try:
        nom = json.loads(f.read_text(encoding="utf-8-sig")).get("format")
    except Exception as e:
        raise ValueError(f"FORMAT_ILLISIBLE : {f} ({e})")
    if nom not in ("reel", "youtube"):
        raise ValueError(f"FORMAT_INCONNU : {f} (« format » : reel ou youtube)")
    return nom == "youtube"


def style_ecran_partage_youtube(d):
    """Écran partagé d'une vidéo YouTube : sa caméra est une vignette dans un coin (brique ecran-partage, clé
    youtube.ecranPartage). Les sous-titres restent en bas, centrés ; une vignette dans un coin du bas les resserre de son
    côté (ils finissent « ecart » px avant elle, à « bord » px du bord opposé). Rend la couche de style (dict)."""
    E = STYLE["youtube"]["ecranPartage"]
    coin = d.get("camera_coin") or E["coins"][0]
    base = {k: v for k, v in json.loads(json.dumps(E.get("style", {}))).items() if not k.startswith("_")}
    if not coin.startswith("bas"):
        return base
    L = STYLE["youtube"]["format"]["largeur"]
    cam, st = E["camera"], E["sousTitres"]
    bord_vignette = cam["marge"] + cam["largeur"] + st["ecart"]   # du bord de l'image à la fin de la zone libre
    gauche = st["bord"] if coin.endswith("droite") else bord_vignette
    largeur = L - bord_vignette - st["bord"]
    _fusion(base, {"sousTitres": {"gauche": gauche, "largeur": largeur, "ligneMax": largeur - 20,
                                  "accentFort": {"largeurMax": largeur}}})
    return base


def appliquer_style_video(w):
    """Applique la clé « style » de <w>/style-video.json au style. Rend le dict appliqué (ou None).
    Vidéo YouTube (<w>/format.json) : la clé « youtube » de style.json (1920 x 1080, sous-titres en bas...) passe d'abord.
    Écran partagé (<w>/ecran-partage.json, brique ecran-partage) : sa clé « style » (le format : sous-titres sur la
    jointure...) passe d'abord, la demande de Yoan pour cette vidéo par-dessus ; les pages lisent alors la fusion des
    deux, écrite dans <w>/animations-yoan/style-applique.json."""
    p = Path(w) / STYLE_VIDEO
    fmt = Path(w) / "ecran-partage.json"
    couches = []
    yt = format_youtube(w)
    if yt:   # vidéo YouTube (format.json, brique rendu) : la déclinaison 16:9 de son style passe en premier
        couches.append((Path(w) / "format.json", {k: v for k, v in json.loads(json.dumps(STYLE["youtube"])).items()
                                                  if k != "ecranPartage"}))   # (géométrie de la brique ecran-partage)
    for f in (fmt, p):
        if not f.exists():
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        sv = d.get("style") if isinstance(d, dict) else None
        if yt and f == fmt:   # écran partagé en 16:9 : pas la mise en page verticale (jointure), celle de la vignette
            sv = style_ecran_partage_youtube(d) if isinstance(d, dict) else None
        if not sv:
            continue
        inconnues = [k for k in sv if k not in STYLE and not k.startswith("_")]
        if inconnues:
            raise ValueError(f"STYLE_VIDEO_CLE_INCONNUE {', '.join(inconnues)} dans {f} (clés de style.json : {', '.join(k for k in STYLE if not k.startswith('_'))})")
        for k in ("format", "youtube"):
            if k in sv:
                raise ValueError(f"STYLE_VIDEO_CLE_INTERDITE {k} dans {f} : le format de la vidéo ne change pas"
                                 " (vidéo YouTube : format.py de la brique rendu)")
        couches.append((f, sv))
    if not couches:
        os.environ.pop("STYLE_VIDEO", None)
        return None
    total = {}
    for _, sv in couches:
        _fusion(STYLE, sv)
        _fusion(total, json.loads(json.dumps(sv)))
    if len(couches) == 1 and couches[0][0] == p:
        os.environ["STYLE_VIDEO"] = str(p.resolve())
    else:
        a = Path(w) / "animations-yoan"; a.mkdir(exist_ok=True)
        out = a / "style-applique.json"
        out.write_text(json.dumps({"style": total}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        os.environ["STYLE_VIDEO"] = str(out.resolve())
    return total
