#!/usr/bin/env python3
"""Faux versions.py (test d'accroches, lot C du 19/12/2026) : la brique des versions du lot B, jouée sur les fixtures
communes, pour les tests du studio et le bac à sable (STUDIO_VERSIONS_PY=<ce fichier>). Aucune vidéo n'est calculée.

  reperer --mots M --brief B --source S --sortie O   copie FAUX_VERSIONS_TOURNEES (fixture versions-tournees-*.json) dans O
  composer <maître> [--versions ...]                 OK composees=N (ou BLOQUE FAUX_VERSIONS_BLOQUE)
  apercus <maître>                                   OK apercus faits=0 deja=0 (rien d'écrit ; BLOQUE avec FAUX_VERSIONS_BLOQUE=apercus:X)
  fabriquer <maître> --a-refaire [--fond]            file en fond : chaque version passe en_cours puis faite (FAUX_VERSIONS_DUREE s
                                                     par version, vidéo copiée de FAUX_VERSIONS_VIDEO si posée) ; PID noté
                                                     dans versions.json (fabrication.pid)

Chaque appel est noté dans FAUX_VERSIONS_JOURNAL (une ligne JSON : les arguments).
"""
import json
import os
import shutil
import subprocess
import sys
import time

ARGS = sys.argv[1:]


def noter():
    j = os.environ.get("FAUX_VERSIONS_JOURNAL")
    if j:
        with open(j, "a", encoding="utf-8") as f:
            f.write(json.dumps({"args": ARGS}, ensure_ascii=False) + "\n")


def lire(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def ecrire(p, d):
    t = p + ".tmp%d" % os.getpid()
    with open(t, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(t, p)


def opt(nom):
    return ARGS[ARGS.index(nom) + 1] if nom in ARGS else None


def a_jour(v):
    fab = v.get("fabrication") or {}
    return fab.get("etat") == "faite" and fab.get("empreinte") == v.get("empreinte")


def file_de(vj):
    ids = [k for k in vj["versions"] if not a_jour(vj["versions"][k])]
    return sorted([k for k in ids if k.startswith("v")]) + sorted([k for k in ids if k.startswith("n")])


def travailler(maitre):
    f = os.path.join(maitre, "versions", "versions.json")
    duree = float(os.environ.get("FAUX_VERSIONS_DUREE", "1"))
    video = os.environ.get("FAUX_VERSIONS_VIDEO")
    for k in list((lire(f).get("fabrication") or {}).get("file") or []):
        vj = lire(f)
        vj["versions"][k]["fabrication"]["etat"] = "en_cours"
        ecrire(f, vj)
        time.sleep(duree)
        vj = lire(f)
        v = vj["versions"][k]
        if video and v.get("video"):
            dest = os.path.normpath(os.path.join(maitre, v["video"]))
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            shutil.copyfile(video, dest)
        v["fabrication"] = {"etat": "faite", "empreinte": v["empreinte"], "le": time.strftime("%Y-%m-%dT%H:%M:%S+01:00"),
                            "duree_s": duree, "erreur": None}
        vj["fabrication"]["file"] = [x for x in vj["fabrication"]["file"] if x != k]
        ecrire(f, vj)
    vj = lire(f)
    vj["fabrication"] = None
    ecrire(f, vj)


def main():
    noter()
    if not ARGS:
        print("BLOQUE USAGE")
        return 2
    cmd = ARGS[0]
    bloque = os.environ.get("FAUX_VERSIONS_BLOQUE")
    if cmd == "reperer":
        src = os.environ.get("FAUX_VERSIONS_TOURNEES")
        sortie, mots = opt("--sortie"), opt("--mots")
        if not src or not sortie or not mots or not os.path.exists(mots):
            print("BLOQUE USAGE")
            return 2
        d = lire(src)
        d["fichier"] = os.path.basename(opt("--source") or "")
        ecrire(sortie, d)
        n = sum(1 for p in d["parties"].values() if p.get("trouvee"))
        print("OK trouvees=%d" % n)
        return 0
    maitre = ARGS[1] if len(ARGS) > 1 else ""
    f = os.path.join(maitre, "versions", "versions.json")
    if not os.path.exists(f):
        print("BLOQUE MAITRE pas de versions.json")
        return 2
    if cmd == "composer":
        if bloque and bloque.startswith("composer:"):
            print("BLOQUE %s versions de test" % bloque.split(":", 1)[1])
            return 2
        print("OK composees=%d changees=0" % len(lire(f)["versions"]))
        return 0
    if cmd == "apercus":
        if bloque and bloque.startswith("apercus:"):
            print("AVERTISSEMENT APERCU v1 %s versions de test" % bloque.split(":", 1)[1])
            print("BLOQUE APERCU faits=0 erreurs=v1")
            return 2
        print("OK apercus faits=0 deja=0")
        return 0
    if cmd == "fabriquer":
        if bloque and bloque.startswith("fabriquer:"):
            print("BLOQUE %s versions de test" % bloque.split(":", 1)[1])
            return 2
        vj = lire(f)
        file = file_de(vj)
        for k in file:
            vj["versions"][k]["fabrication"] = {"etat": "en_file", "empreinte": None, "le": None, "duree_s": None, "erreur": None}
        p = subprocess.Popen([sys.executable, os.path.abspath(__file__), "_travail", maitre], start_new_session=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        vj["fabrication"] = {"pid": p.pid, "groupe": p.pid, "depuis": time.strftime("%Y-%m-%dT%H:%M:%S+01:00"), "file": file}
        ecrire(f, vj)
        print("FILE " + ",".join(file))
        print("OK")
        return 0
    if cmd == "_travail":
        time.sleep(0.3)
        travailler(maitre)
        return 0
    print("BLOQUE USAGE")
    return 2


if __name__ == "__main__":
    sys.exit(main())
