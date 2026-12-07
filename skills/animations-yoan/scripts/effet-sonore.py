#!/usr/bin/env python3
"""effet-sonore.py : génère un son propre au reel avec ElevenLabs (monteur de Yoan, 2026-12-06).

  python3 effet-sonore.py "<description en anglais>" "<dossier>-montage" <nom> [--duree 1.5] [--influence 0.5]

Pour quand Yoan veut un son que sa bibliothèque n'a pas (« un clac sec de carte posée », « une notification iOS ») ou
trouve ceux du style trop feutrés sur une animation. Écrit <dossier>-montage/sons/<nom>.wav (48 kHz stéréo, son brut
d'ElevenLabs, rien coupé ni filtré) et sa fiche <nom>.json (description, durée ; jamais la clé). Le son se pose ensuite
dans le plan comme un son propre au reel : {"type": "son", "fichier": "sons/<nom>.wav", "sousVoix": 20, "a": "<ancre>"}
(skill plan-montage-yoan, section 8 des règles), puis « yoan.py sons ».

Clé : variable d'environnement ELEVENLABS_API_KEY, sinon la ligne ELEVENLABS_API_KEY=... de $MONTEUR_CONFIG/.env (posé
par le studio : <racine>/monteur/.env, rempli par installation/cles.sh elevenlabs), sinon <STUDIO_RACINE>/monteur/.env.
Jamais affichée, jamais écrite ailleurs.
Cache : la même description (texte, durée, influence) ne rappelle jamais l'API (« CACHE »), d'une vidéo à l'autre :
$MONTEUR_SONS_CACHE, sinon $MONTEUR_CONFIG/sons-generes (le même que generer.py de Romain).
Lignes de sortie : PRÊT son=<chemin> ... | CACHE ... | ERREUR <code> ... ; codes : 0 ok, 2 dossier ou argument faux,
3 clé manquante, 5 refus d'ElevenLabs, 6 réseau, 7 ffmpeg manquant.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.elevenlabs.io/v1/sound-generation"
# Tests seulement : un faux serveur local (ELEVENLABS_API_TEST, http://127.0.0.1 ou localhost), jamais une autre adresse.
_TEST = os.environ.get("ELEVENLABS_API_TEST", "")
if re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?(/|$)", _TEST):
    API = _TEST.rstrip("/") + "/v1/sound-generation"
DUREE_MIN, DUREE_MAX = 0.5, 22.0   # bornes de l'API sound-generation


def sortir(code, message):
    print(message, flush=True)
    sys.exit(code)


def config():
    d = os.environ.get("MONTEUR_CONFIG") or (Path(os.environ["STUDIO_RACINE"]) / "monteur" if os.environ.get("STUDIO_RACINE") else None)
    return Path(d).expanduser() if d else Path.home() / ".config" / "monteur-romain"


def cle_api():
    cle = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    env = config() / ".env"
    if not cle and env.exists():
        for l in env.read_text(encoding="utf-8").splitlines():
            k, _, v = l.strip().partition("=")
            if k.strip() == "ELEVENLABS_API_KEY":
                cle = v.strip().strip('"').strip("'")
    if not cle:
        sortir(3, "ERREUR CLE_MANQUANTE : pas de clé ElevenLabs dans le studio : préviens Yoan (elle se pose par "
                  "l'installation, clé des sons).")
    return cle


def cache_de(prompt, duree, influence):
    d = Path(os.environ.get("MONTEUR_SONS_CACHE") or (config() / "sons-generes")).expanduser()
    h = hashlib.sha1(json.dumps([prompt.strip(), None if duree is None else round(duree, 3), round(influence, 3)]).encode()).hexdigest()[:16]
    return d / f"{h}.mp3"


def generer(prompt, duree, influence):
    """Les octets mp3 du son, du cache ou de l'API. Rend (octets, appel fait)."""
    cache = cache_de(prompt, duree, influence)
    if cache.exists():
        return cache.read_bytes(), False
    corps = {"text": prompt, "prompt_influence": influence}
    if duree is not None:
        corps["duration_seconds"] = duree
    req = urllib.request.Request(API, data=json.dumps(corps).encode(), method="POST",
                                 headers={"xi-api-key": cle_api(), "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            donnees = r.read()
    except urllib.error.HTTPError as e:
        sortir(5, f"ERREUR API_ELEVENLABS {e.code} : {e.read()[:300].decode(errors='replace')}")
    except urllib.error.URLError as e:
        sortir(6, f"ERREUR RESEAU : {e.reason}")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(donnees)
    cache.with_suffix(".json").write_text(json.dumps(dict(prompt=prompt, duree=duree, influence=influence), ensure_ascii=False, indent=1))
    return donnees, True


def ffmpeg():
    for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", shutil.which("ffmpeg")):
        if p and Path(p).exists():
            return p
    sortir(7, "ERREUR OUTIL_MANQUANT ffmpeg (brew install ffmpeg).")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("description", help="ce qu'on entend, en anglais (« a single dry card slap on a wooden table »)")
    ap.add_argument("dossier", help="<dossier>-montage")
    ap.add_argument("nom", help="nom du son (lettres, chiffres, tirets) : sons/<nom>.wav")
    ap.add_argument("--duree", type=float, default=None, help=f"secondes, de {DUREE_MIN:g} à {DUREE_MAX:g} (sinon : ElevenLabs choisit)")
    ap.add_argument("--influence", type=float, default=0.5, help="0 à 1 : à quel point le son suit la description (0,5)")
    o = ap.parse_args()
    w = Path(o.dossier).expanduser().resolve()
    if not (w.name.endswith("-montage") and (w / "info.json").exists()):
        sortir(2, f"ERREUR DOSSIER_INTROUVABLE : {w} n'est pas un dossier de montage (<nom>-montage avec info.json).")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,40}", o.nom):
        sortir(2, f"ERREUR NOM : « {o.nom} » : lettres minuscules, chiffres et tirets (ex. clac-carte).")
    if o.duree is not None and not DUREE_MIN <= o.duree <= DUREE_MAX:
        sortir(2, f"ERREUR DUREE : {o.duree:g} s, de {DUREE_MIN:g} à {DUREE_MAX:g}.")
    if not 0 <= o.influence <= 1:
        sortir(2, "ERREUR INFLUENCE : de 0 à 1.")
    if not o.description.strip():
        sortir(2, "ERREUR DESCRIPTION : vide.")
    donnees, appel = generer(o.description.strip(), o.duree, o.influence)
    sons = w / "sons"; sons.mkdir(exist_ok=True)
    brut = sons / f"{o.nom}.brut.mp3"; brut.write_bytes(donnees)
    sortie = sons / f"{o.nom}.wav"
    r = subprocess.run([ffmpeg(), "-nostdin", "-v", "error", "-y", "-i", str(brut), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", str(sortie)],
                       capture_output=True, text=True)
    if r.returncode != 0 or not sortie.exists():
        sortir(5, f"ERREUR SON_ILLISIBLE : ElevenLabs a rendu un son illisible ({r.stderr.strip()[-200:]}).")
    d = subprocess.run([ffmpeg().replace("ffmpeg", "ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(sortie)],
                       capture_output=True, text=True).stdout.strip()
    (sons / f"{o.nom}.json").write_text(json.dumps(dict(source="ElevenLabs (sound-generation)", description=o.description.strip(),
                                                        duree_demandee=o.duree, influence=o.influence), ensure_ascii=False, indent=1))
    if not appel:
        print("CACHE même description déjà générée : aucun appel à ElevenLabs")
    duree = f"{float(d):.2f}".replace(".", ",") if d else "?"
    print(f"PRÊT son={sortie} ({duree} s)")
    print(f'Dans le plan : {{"type": "son", "fichier": "sons/{o.nom}.wav", "sousVoix": 20, "a": "<ancre>"}}')


if __name__ == "__main__":
    main()
