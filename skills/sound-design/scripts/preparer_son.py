#!/usr/bin/env python3
"""preparer_son.py : met un son de Romain (sa Galerie : MP3, WAV, M4A) au format des sons du monteur, tel quel (ni filtre ni
coupe) : WAV 48 kHz mono 24 bits et sa fiche .json (attaque), pour un geste sur_mesure.

  python3 preparer_son.py <entrée> <sortie.wav>
Lignes : PRET <fichier> <durée s> attaque=<ms>, ou ERREUR (code 1)."""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import audio as A  # noqa: E402

if len(sys.argv) != 3 or not Path(sys.argv[1]).is_file():
    print("ERREUR usage : preparer_son.py <entrée> <sortie.wav>")
    sys.exit(1)
entree, sortie = sys.argv[1], Path(sys.argv[2])
sortie.parent.mkdir(parents=True, exist_ok=True)
r = subprocess.run([A.ffmpeg(), "-v", "error", "-y", "-i", entree, "-vn", "-ac", "1", "-ar", str(A.SR), "-c:a", "pcm_s24le", str(sortie)])
brut = subprocess.run([A.ffmpeg(), "-v", "error", "-i", str(sortie), "-f", "f32le", "-"], stdout=subprocess.PIPE).stdout if r.returncode == 0 else b""
x = np.frombuffer(brut, np.float32).astype(float)
if not len(x) or np.max(np.abs(x)) < 1e-4:
    print("ERREUR son illisible ou vide")
    sys.exit(1)
deb = int(A.attaque(x))
sortie.with_suffix(".json").write_text(json.dumps({"fichier": sortie.name, "duree_ms": round(len(x) / A.SR * 1000, 1),
                                                    "debut_ms": round(deb / A.SR * 1000, 2), "debut_echantillon": deb, "origine": Path(entree).name}, ensure_ascii=False, indent=1))
print("PRET %s %.2f s attaque=%.0f ms" % (sortie, len(x) / A.SR, deb / A.SR * 1000))
