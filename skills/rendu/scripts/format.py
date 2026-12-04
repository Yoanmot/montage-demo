#!/usr/bin/env python3
"""format.py : le format de la vidéo montée (brique `rendu`), à un seul endroit.

Un dossier de montage est un reel (1080 x 1920, le défaut : rien à faire, aucun fichier) ou une vidéo YouTube
(1920 x 1080). Le format se décide ici, une fois, et s'écrit dans <dossier>-montage/format.json ; toutes les briques
le relisent de ce fichier (rendu, aperçu, planche ; chez Yoan, animations-yoan et sous-titres-yoan, qui en tirent la
déclinaison horizontale de son style) au lieu d'un 1080 x 1920 écrit en dur. Sans format.json : 1080 x 1920, comme
avant (le monteur de Romain ne l'écrit jamais).

  format.py youtube <dossier>-montage    écrit format.json (1920 x 1080)
  format.py reel <dossier>-montage       retire format.json (retour au 1080 x 1920)
  format.py lire <dossier>-montage       affiche le format du dossier

format.json : { "format": "youtube", "largeur": 1920, "hauteur": 1080 }.
Codes : 0 ok, 2 dossier introuvable, 3 format inconnu ou impossible (écran partagé : toujours vertical).
"""
import json, sys
from pathlib import Path

FICHIER = "format.json"
FORMATS = {"reel": (1080, 1920), "youtube": (1920, 1080)}
DEFAUT = "reel"


class FormatFaux(Exception):
    pass


def lire(w):
    """(nom, largeur, hauteur) du dossier de montage w. Sans format.json : le reel 1080 x 1920."""
    p = Path(w) / FICHIER
    if not p.exists():
        return (DEFAUT, *FORMATS[DEFAUT])
    try:
        d = json.loads(p.read_text(encoding="utf-8-sig"))
    except Exception as e:
        raise FormatFaux(f"FORMAT_ILLISIBLE : {p} ({e})")
    nom = d.get("format") if isinstance(d, dict) else None
    if nom not in FORMATS:
        raise FormatFaux(f"FORMAT_INCONNU : {p} (« format » : {', '.join(FORMATS)})")
    return (nom, *FORMATS[nom])


def definition(w):
    """(largeur, hauteur) de la vidéo montée et des calques du dossier w."""
    return lire(w)[1:]


def youtube(w):
    return lire(w)[0] == "youtube"


def ecrire(w, nom):
    w = Path(w)
    if nom not in FORMATS:
        raise FormatFaux(f"FORMAT_INCONNU : {nom} ({', '.join(FORMATS)})")
    if nom != DEFAUT and (w / "ecran-partage.json").exists():
        raise FormatFaux("FORMAT_IMPOSSIBLE : l'écran partagé (caméra en haut, écran en bas) reste vertical.")
    p = w / FICHIER
    if nom == DEFAUT:
        p.unlink(missing_ok=True)
    else:
        L, H = FORMATS[nom]
        p.write_text(json.dumps({"format": nom, "largeur": L, "hauteur": H}, ensure_ascii=False) + "\n", encoding="utf-8")
    return lire(w)


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("youtube", "reel", "lire"):
        print(__doc__, flush=True); sys.exit(2)
    w = Path(sys.argv[2]).expanduser().resolve()
    if not w.is_dir():
        print(f"DOSSIER_INTROUVABLE : {w}", flush=True); sys.exit(2)
    try:
        nom, L, H = lire(w) if sys.argv[1] == "lire" else ecrire(w, sys.argv[1])
    except FormatFaux as e:
        print(str(e), flush=True); sys.exit(3)
    print(f"PRÊT format={nom} {L}x{H}", flush=True)


if __name__ == "__main__":
    main()
