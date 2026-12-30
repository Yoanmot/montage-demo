#!/bin/bash
# Fabrique un petit maître synthétique de test d'accroches (lot 0, 19/12/2026), en une vingtaine de secondes :
#   <sortie>/ton-tableur-te-fait-perdre-des-clients/face/
#     rush.mov                    le rush d'origine : un fond de couleur par partie + une mire qui bouge (images toutes
#                                 différentes) + un bip à une hauteur par partie ; 1080 x 1920, 30 i/s, ~41 s
#     versions-brief.json         copie de versions-brief-face.json (ce que le serveur écrit à côté du rush)
#     rush-montage/               le maître, comme le laisse le monteur : info.json, words.json, edl.json, filtre.txt,
#                                 words.cut.json, calques.json + calques/ (deux calques HTML minimes), zooms.json,
#                                 sons.json + sons/ (un bip, une musique)
#   <sortie>/versions-apres-reperer.json   ce que `versions.py reperer` doit écrire dans versions/versions.json
#                                 (sans les empreintes, calculées par versions.py), et la plage source de chaque partie.
# La transcription du rush est words-rush-5.json (même dossier que ce script), l'ordre de tournage du contrat : a1, corps,
# a2 à a5, fin essai, fin normale. Chaque partie est faite de segments entiers de l'edl (le corps en deux, coupé à sa
# pause longue) : les frontières de partie tombent sur des débuts de segment du maître coupé.
# Usage : fabriquer-maitre.sh <dossier de sortie, vide ou absent>
set -euo pipefail
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SORTIE="${1:?usage : fabriquer-maitre.sh <dossier de sortie>}"
command -v ffmpeg >/dev/null || { echo "BLOQUE OUTIL_MANQUANT ffmpeg"; exit 2; }
mkdir -p "$SORTIE"
[ -z "$(ls -A "$SORTIE")" ] || { echo "BLOQUE SORTIE_PAS_VIDE $SORTIE"; exit 2; }
SORTIE="$(cd "$SORTIE" && pwd)"
exec python3 -I - "$ICI" "$SORTIE" <<'PY'
import json, math, os, shutil, subprocess, sys, time
ICI, SORTIE = sys.argv[1], sys.argv[2]
t0 = time.time()
FPS, SR = 30, 48000
SLUG = "ton-tableur-te-fait-perdre-des-clients"
FACE = os.path.join(SORTIE, SLUG, "face")
M = os.path.join(FACE, "rush-montage")
for d in (M, os.path.join(M, "calques", "hook0"), os.path.join(M, "calques", "cta0"), os.path.join(M, "sons")):
    os.makedirs(d, exist_ok=True)
lire = lambda n: json.load(open(os.path.join(ICI, n), encoding="utf-8"))
def ecrire(p, v):
    with open(p, "w", encoding="utf-8") as f:
        json.dump(v, f, ensure_ascii=False, indent=2); f.write("\n")
words = lire("words-rush-5.json")["words"]
brief = lire("versions-brief-face.json")
tournees = lire("versions-tournees-5.json")["parties"]
ORDRE = ["a1", "corps", "a2", "a3", "a4", "a5", "fin-essai", "fin-normale"]
COULEURS = {"a1": "0xC0392B", "corps": "0x2471A3", "a2": "0x229954", "a3": "0xD4AC0D", "a4": "0x8E44AD",
            "a5": "0x17A589", "fin-essai": "0xE5E7E9", "fin-normale": "0xE67E22", None: "0x515A5A"}
BIPS = {"a1": 440, "corps": 330, "a2": 494, "a3": 523, "a4": 587, "a5": 659, "fin-essai": 698, "fin-normale": 784, None: 220}
# Les mots de chaque partie dans la transcription (indices du rush), depuis les secondes de versions-tournees-5.json.
idx = {}
for p in ORDRE:
    t = tournees[p]
    ii = [i for i, w in enumerate(words) if w["start"] >= t["debut"] - 1e-6 and w["end"] <= t["fin"] + 1e-6]
    idx[p] = (ii[0], ii[-1])
# Segments : un par partie, le corps en deux (coupé à sa pause la plus longue).
def morceaux(p):
    i0, i1 = idx[p]
    if p != "corps":
        return [(i0, i1)]
    k = max(range(i0, i1), key=lambda i: words[i + 1]["start"] - words[i]["end"])
    return [(i0, k), (k + 1, i1)]
segs = []
out = 0
for p in ORDRE:
    for a, b in morceaux(p):
        src_in = math.floor((words[a]["start"] - 0.1) * FPS + 1e-6)
        src_out = math.ceil((words[b]["end"] + 0.1) * FPS - 1e-6)
        if segs: assert src_in >= segs[-1]["srcOutF"], (p, src_in)
        n = src_out - src_in
        segs.append({"i": len(segs), "srcInF": src_in, "srcOutF": src_out, "outInF": out, "outOutF": out + n,
                     "srcIn": round(src_in / FPS, 6), "srcOut": round(src_out / FPS, 6), "outIn": round(out / FPS, 6),
                     "outOut": round((out + n) / FPS, 6), "words": [a, b], "contiguous_prev": bool(segs) and segs[-1]["srcOutF"] == src_in,
                     "_partie": p})
        out += n
total = out
# words.cut.json : les mots gardés, recalés sur la vidéo coupée.
cut, mots_partie = [], {}
for s in segs:
    for i in range(s["words"][0], s["words"][1] + 1):
        w = words[i]; dec = s["outIn"] - s["srcIn"]
        j = len(cut)
        cut.append({"text": w["text"], "start": round(w["start"] + dec, 3), "end": round(w["end"] + dec, 3), "logprob": w.get("logprob", 0)})
        a, b = mots_partie.get(s["_partie"], (j, j)); mots_partie[s["_partie"]] = (min(a, j), max(b, j))
images = {}
for s in segs:
    a, b = images.get(s["_partie"], (s["outInF"], s["outOutF"])); images[s["_partie"]] = (min(a, s["outInF"]), max(b, s["outOutF"]))
# Le rush : une région de couleur par partie, frontières au milieu du blanc entre deux parties.
duree_f = math.ceil((words[-1]["end"] + 0.5) * FPS)
bornes = [(p, *idx[p]) for p in ORDRE]
regions = []   # (partie, image début, image fin)
cur = 0
for k, (p, i0, i1) in enumerate(bornes):
    milieu_avant = round((words[i0 - 1]["end"] + words[i0]["start"]) / 2 * FPS) if i0 > 0 else 0
    if k == 0 and milieu_avant > 0:
        regions.append((None, 0, milieu_avant)); cur = milieu_avant
    elif k > 0:
        regions[-1] = (regions[-1][0], regions[-1][1], milieu_avant); cur = milieu_avant
    regions.append((p, cur, None))
    if k == len(bornes) - 1:
        fin = round((words[i1]["end"] + words[i1 + 1]["start"]) / 2 * FPS) if i1 + 1 < len(words) else duree_f
        regions[-1] = (p, cur, fin)
        regions.append((None, fin, duree_f))
for s in segs:   # chaque segment tient dans la région de sa partie
    r = next(r for r in regions if r[0] == s["_partie"] and r[1] <= s["srcInF"] < r[2])
    assert s["srcOutF"] <= r[2], (s, r)
fc, entrees = [], []
for k, (p, a, b) in enumerate(regions):
    d = (b - a) / FPS
    fc.append(f"color=c={COULEURS[p]}:s=1080x1920:r={FPS}:d={d:.6f}[c{k}];testsrc2=s=540x540:r={FPS}:d={d:.6f}[t{k}];"
              f"[c{k}][t{k}]overlay=270:690:shortest=1,format=yuv420p[v{k}];sine=f={BIPS[p]}:sample_rate={SR}:d={d:.6f},volume=0.3[a{k}]")
    entrees.append(f"[v{k}][a{k}]")
fc.append("".join(entrees) + f"concat=n={len(regions)}:v=1:a=1[v][a]")
rush = os.path.join(FACE, "rush.mov")
def ff(args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True, timeout=300)
ff(["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28",
    "-g", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-frames:v", str(duree_f), rush])
ff(["-f", "lavfi", "-i", f"sine=f=1200:sample_rate={SR}:d=0.15", "-c:a", "pcm_s16le", os.path.join(M, "sons", "bip.wav")])
ff(["-f", "lavfi", "-i", f"sine=f=110:sample_rate={SR}:d=60", "-af", "volume=0.2", "-c:a", "pcm_s16le", os.path.join(M, "sons", "musique.wav")])
# info.json, words.json, edl.json, filtre.txt, words.cut.json
ecrire(os.path.join(M, "info.json"), {"video": rush, "fps": FPS, "fps_source": FPS, "largeur": 1080, "hauteur": 1920, "hdr": False,
       "color_transfer": "bt709", "color_primaries": "bt709", "color_space": "bt709", "id": "fixture-ta-0000"})
shutil.copyfile(os.path.join(ICI, "words-rush-5.json"), os.path.join(M, "words.json"))
segs_edl = [{k: v for k, v in s.items() if not k.startswith("_")} for s in segs]
ecrire(os.path.join(M, "edl.json"), {"fps": FPS, "segments": segs_edl, "joints_out_s": [s["outIn"] for s in segs_edl[1:]],
       "stats": {"segments": len(segs), "kept_words": len(cut), "total_words": len(words), "out_frames": total,
                 "out_duration_s": round(total / FPS, 3), "warnings": []}})
n = len(segs)
L = [f"[0:v]fps={FPS}:round=near,split={n}" + "".join(f"[vi{i}]" for i in range(n)) + ";",
     f"[0:a]aresample={SR},asplit={n}" + "".join(f"[ai{i}]" for i in range(n)) + ";"]
for s in segs:
    i, a, b = s["i"], s["srcInF"], s["srcOutF"]
    L.append(f"[vi{i}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[v{i}];")
    L.append(f"[ai{i}]atrim=start_sample={a * SR // FPS}:end_sample={b * SR // FPS},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,"
             f"afade=t=out:st={(b - a) / FPS - 0.012:.6f}:d=0.012[a{i}];")
L.append("".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[v][a]")
open(os.path.join(M, "filtre.txt"), "w", encoding="utf-8").write("\n".join(L))
with open(os.path.join(M, "words.cut.json"), "w", encoding="utf-8") as f:
    json.dump({"language": "fra", "text": " ".join(w["text"] for w in cut), "words": cut}, f, ensure_ascii=False)
# Deux calques HTML minimes : le hook de l'accroche 1, le CTA de la fin normale.
HTML = ('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;}'
        '#root{position:relative;width:1080px;height:1920px;overflow:hidden;}#t{position:absolute;left:90px;right:90px;top:%dpx;'
        'font:700 72px sans-serif;color:#fff;background:#000;padding:24px;text-align:center;}</style></head>'
        '<body><div id="root" data-composition-id="root" data-width="1080" data-height="1920" data-start="0" data-duration="%s">'
        '<div id="t">%s</div></div></body></html>\n')
calques = [
    {"id": "hook0", "source": "animations", "dossier": "calques/hook0", "debut": images["a1"][0], "images": 45, "couche": "devant", "ordre": 60,
     "sons_suggeres": [], "html": HTML % (300, "1.5", "Combien de clients ?")},
    {"id": "cta0", "source": "animations", "dossier": "calques/cta0", "debut": images["fin-normale"][0] + 5, "images": 30, "couche": "devant", "ordre": 60,
     "sons_suggeres": [], "html": HTML % (1300, "1", "Commente TABLEUR")},
]
for c in calques:
    open(os.path.join(M, c["dossier"], "index.html"), "w", encoding="utf-8").write(c.pop("html"))
    ecrire(os.path.join(M, c["dossier"], "calque.json"), {**c, "demande": c["id"], "origine": {"fixture": "test-accroches"},
           "ecrit_le": "2026-12-19", "attendus": [], "a_fournir": [], "params": None})
ecrire(os.path.join(M, "calques.json"), {"calques": calques})
# Zooms (au mot de words.cut.json) : l'ouverture de l'accroche 2, un mot au milieu du corps.
c0, c1 = mots_partie["corps"]
ecrire(os.path.join(M, "zooms.json"), {"zooms": [
    {"type": "rapprochement", "mot": mots_partie["a2"][0], "pourquoi": "ouverture de l'accroche 2 (fixture : un éclair au premier mot d'une partie tomberait sur une coupe)"},
    {"type": "eclair", "mot": (c0 + c1) // 2, "pourquoi": "un mot du corps (fixture)"}], "_source": "fixture test-accroches"})
ecrire(os.path.join(M, "sons.json"), {"sons": [
    {"fichier": os.path.join(M, "sons", "bip.wav"), "image": images["a3"][0] + 3, "niveau": {"rms_db_sous_voix": 10.0},
     "geste": "fichier", "calque": None, "pourquoi": "un son dans l'accroche 3 (fixture)"},
    {"fichier": os.path.join(M, "sons", "bip.wav"), "image": images["fin-normale"][0] + 5, "niveau": {"rms_db_sous_voix": 10.0},
     "geste": "cta", "calque": "cta0", "pourquoi": "CTA de la fin normale (fixture)"}],
    "musique": {"fichier": os.path.join(M, "sons", "musique.wav"), "ambiance": "fixture", "cle": "fixture-ta"},
    "_source": "fixture test-accroches"})
shutil.copyfile(os.path.join(ICI, "versions-brief-face.json"), os.path.join(FACE, "versions-brief.json"))
attendu = {"version": 1, "maitre": "rush-montage", "brief_empreinte": brief["empreinte"], "levier": brief["levier"],
           "parties": {p: {"images": list(images[p]), "mots": list(mots_partie[p])} for p in ORDRE}, "manquantes": [],
           # Hors contrat, pour les tests : la plage d'images du rush d'origine de chaque partie, et la longueur du maître.
           "_source": {p: [min(s["srcInF"] for s in segs if s["_partie"] == p), max(s["srcOutF"] for s in segs if s["_partie"] == p)]
                       for p in ORDRE},
           "_images_total": total}
ecrire(os.path.join(SORTIE, "versions-apres-reperer.json"), attendu)
print(f"OK maitre={M} images={total} segments={n} duree_s={time.time() - t0:.1f}")
PY
