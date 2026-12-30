#!/usr/bin/env python3
"""sous-titres.py : les sous-titres de Yoan (skill sous-titres-yoan du monteur de Yoan).

  python3 sous-titres.py preparer <dossier>-montage

Lit le plan (`plan-montage.json`, éléments `sous_titres`, explicites ou « auto »), le résout avec le validateur du pipeline
de Yoan (skill animations-yoan) et écrit un calque HyperFrames par passage sous-titré (`calques/st00`, `st01`...) avec la
fonction sousTitres() du pipeline de Yoan, au style de animations-yoan/moteur/style/style.json (défaut depuis le
2026-11-30 : Inter 800 70 px en minuscules, en haut, la ligne entière qui arrive d'un coup, 4 mots au plus, groupe qui
disparaît net ; sur demande, mot ou expression dorée, crochets, accent fort). Jamais pendant le titre du hook, un plein
écran à mots ou le CTA (le groupe s'arrête net avant). Sans crochets sur un plan filmé en plus (b-roll).

Les entrées vont dans calques.json avec la source « sous-titres », ordre 100 (au-dessus de tout, contrat du monteur de
Romain), `masques` vide (aucun calque de ce monteur ne porte sa propre ligne de sous-titre). À relancer après tout
changement des animations ou du plan. Zone sûre d'Instagram (style.json « zoneSure », celle de Romain) : un groupe demandé
plus haut ou plus bas est ramené dedans (AVERTISSEMENT), puis chaque calque écrit est contrôlé image par image
(FAUTE ZONE, code 3).
Sortie : PRÊT ... ; codes : 2 fichier manquant, 3 plan refusé, 5 échec de l'écriture.
"""
import json, shutil, subprocess, sys
from datetime import date
from pathlib import Path

ICI = Path(__file__).resolve().parent
AY = ICI.parent.parent / "animations-yoan" / "scripts"
sys.path.insert(0, str(AY))
import plan as P  # noqa: E402
from plan import VT, STYLE, IPS  # noqa: E402
sys.path.insert(0, str(ICI))
import affichage as AF  # noqa: E402

PILOTE = P.EXE / "pilote" / "calques.mjs"
STS = STYLE["sousTitres"]


def dire(m=""):
    print(m, flush=True)


def echec(code, m):
    dire(m); sys.exit(code)


def img(t):
    return int(round(t * IPS))


def grille(t):
    return img(t) / IPS


def brolls(w):
    """Plages (s) des plans filmés en plus posés par la brique b-roll : pas de crochets dessus (ils doubleraient le plan)."""
    f = w / "b-roll.json"
    if not f.exists(): return []
    out = []
    try:
        for b in json.loads(f.read_text(encoding="utf-8")).get("b_roll", json.loads(f.read_text(encoding="utf-8")).get("brolls", [])):
            d0, d1 = b.get("debut_image"), b.get("fin_image")
            if isinstance(d0, int) and isinstance(d1, int): out.append((d0 / IPS, d1 / IPS))
    except Exception:
        pass
    return out


def emojis_du_plan(w):
    """Les emojis demandés par le plan (clé `emojis` d'un élément `sous_titres` : [{"a": ancre, "emoji": "🚀", "mots": 2}],
    lue dans plan-montage.json tel qu'écrit) : instant du mot dans la voix -> l'emoji (premier mot), None (mots suivants,
    retirés : « emoji fusée » -> 🚀)."""
    try:
        _, tl = P.lire_plan(w)
    except P.PlanFaux:
        return {}
    demandes = [x for e in tl.get("elements", []) if e.get("type") == "sous_titres" for x in (e.get("emojis") or [])]
    if not demandes: return {}
    A = VT.Ancres(json.loads((w / "words.cut.json").read_text(encoding="utf-8"))["words"], json.loads((w / "edl.json").read_text(encoding="utf-8")))
    carte = {}
    for x in demandes:
        m = A.mot(x.get("a", "")) if isinstance(x, dict) else None
        if m is None or not x.get("emoji"):
            echec(3, f"PLAN_REFUSÉ sous_titres, emojis : {x!r} (il faut {{\"a\": le mot dit, \"emoji\": \"🚀\", \"mots\": n?}})")
        n = max(1, int(x.get("mots", 1)))
        suite = A.mots[m["i"]:m["i"] + n]
        carte[round(suite[0]["start"], 3)] = x["emoji"]
        for v in suite[1:]: carte[round(v["start"], 3)] = None
    return carte


def mot_cta(texte, marques):
    """Le doré du mot à commenter dans le texte d'un groupe (marques : un booléen par mot affiché) : le mot, ou
    l'expression (« mon site ») si ses mots se suivent sur la même ligne ; sinon son premier mot. None s'il n'y est pas."""
    q, lignes = 0, []
    for li, l in enumerate(texte.split("|")):
        for x in l.split():
            lignes.append((x, li, marques[q] if q < len(marques) else False)); q += 1
    idx = [i for i, (_, _, m) in enumerate(lignes) if m]
    if not idx: return None
    suite = [idx[0]]
    for i in idx[1:]:
        if i == suite[-1] + 1 and lignes[i][1] == lignes[suite[0]][1]: suite.append(i)
        else: break
    return " ".join(lignes[i][0] for i in suite)


def partie_de(parties, t):
    """(début, fin) en s de la partie des versions d'essai qui contient l'instant t."""
    for a, b in parties.values():
        if a - 1e-6 <= t < b - 1e-6:
            return a, b
    return 0.0, float("inf")


def couper_aux_parties(runs, parties):
    """Versions d'essai (19/12/2026) : chaque passage de sous-titres est coupé aux frontières des parties (accroches,
    corps, fins), et un groupe dont les mots tombent dans deux parties devient deux groupes. Chaque version est faite de
    parties entières : un sous-titre ne déborde jamais sur la partie d'à côté."""
    out = []
    for e in runs:
        k, morceaux = 0, []          # morceaux : [(partie, groupes, mots)]
        for g in e["groupes"]:
            lignes = [l.split() for l in g["texte"].split("|")]
            mots_g = [x for l in lignes for x in l]
            mg = e["mots"][k:k + len(mots_g)]; k += len(mots_g)
            cles = [partie_de(parties, m["t"]) for m in mg]
            j = 0
            while j < len(mg):
                fin = j
                while fin + 1 < len(mg) and cles[fin + 1] == cles[j]:
                    fin += 1
                if j == 0 and fin == len(mg) - 1:
                    ng = g
                else:   # le groupe coupé : ses mots de cette partie, sur une ligne
                    texte = " ".join(mots_g[j:fin + 1])
                    dore = g.get("dore")
                    if dore and not all(x in mots_g[j:fin + 1] for x in str(dore).split()):
                        dore = None
                    ng = dict(g, texte=texte, dore=dore)
                if morceaux and morceaux[-1][0] == cles[j]:
                    morceaux[-1][1].append(ng); morceaux[-1][2].extend(mg[j:fin + 1])
                else:
                    morceaux.append((cles[j], [ng], list(mg[j:fin + 1])))
                j = fin + 1
        for _, gs, ms in morceaux:
            out.append(dict(e, groupes=gs, mots=ms))
    return sorted(out, key=lambda e: e["mots"][0]["t"])


def preparer(w):
    try:
        sv = P.style_video(w)          # réglages de CETTE vidéo (style-video.json), sinon le style de Yoan tel quel
        P.glyphes_sous_titres(w)         # police autre que Satoshi (Inter par défaut, ou celle de la vidéo) : ses mesures
        res, fautes, avert, tl = P.resoudre(w)
    except P.PlanFaux as e:
        echec(2, str(e))
    for a in avert: dire(f"AVERTISSEMENT {a}")
    if fautes:
        for f in fautes: dire(f"FAUTE {f}")
        echec(3, f"PLAN_REFUSÉ {len(fautes)} faute(s) : corrige plan-montage.json (skill plan-montage-yoan).")
    D = res["duree"]
    MC = STS.get("motCta") or {}
    crochets_style = bool((STS.get("crochets") or {}).get("afficher", False))
    mots_cta = set()
    relie = P.mot_relie(w)     # le mot de la ressource reliée : affiché tel quel, même si Yoan en dit un autre
    if MC.get("dore", True):
        cta = next((x for x in tl.get("elements", []) if x.get("type") == "cta"), None)
        voix = json.loads((w / "words.cut.json").read_text(encoding="utf-8")).get("words", [])
        textes = [m.get("text", "") for m in voix]
        pos = set()
        for cible in {(cta or {}).get("mot"), (cta or {}).get("mot_dit")} or {None}:
            pos |= AF.mots_cta(textes, cible)
        mots_cta = {round(voix[i]["start"], 3) for i in pos}
    carte_emojis = emojis_du_plan(w)
    excl = VT.exclusions_sous_titres(res)
    br = brolls(w)
    runs = sorted((r for r in res["elements"] if r["type"] == "sous_titres"), key=lambda e: e["mots"][0]["t"])
    parties = P.versions_parties(w)
    if parties:   # versions d'essai : aucun groupe ni passage ne traverse une frontière de partie
        runs = couper_aux_parties(runs, parties)
    L, fiches = [], []
    for i, e in enumerate(runs):
        m0, m1 = e["mots"][0], e["mots"][-1]
        w0 = grille(max(0.0, m0["t"] - 0.1))
        w1 = min([m1["fin"] + STS["finApresMot"], D] + [d0 for d0, _, _ in excl if d0 > m1["t"]]
                 + [r["mots"][0]["t"] - STS["debutAvantMot"] for r in runs[i + 1:i + 2]])
        if parties:   # le passage reste dans sa partie (bornes sur la grille des images)
            a, b = partie_de(parties, m0["t"])
            w0, w1 = max(w0, a), min(w1, b)
        r = lambda t: round(t - w0, 3)
        specs, k, cta_ici, gardes = [], 0, False, []
        for g in e["groupes"]:
            nm = sum(len(l.split()) for l in g["texte"].split("|"))
            mg = e["mots"][k:k + nm]; k += nm
            sur_broll = any(b0 - 0.05 <= mg[0]["t"] <= b1 for b0, b1 in br)
            texte, dore = g["texte"], g["dore"]
            if STS.get("chiffres", True):    # nombres dits en chiffres, mot pour mot (affichage.py)
                texte, dore = AF.chiffres(texte), (AF.chiffres(dore) if dore else dore)
            if carte_emojis and not dore and not g.get("accent"):   # emoji dit à l'oral : l'emoji, pas le mot
                texte2, garde = AF.emojis(texte, [round(m["t"], 3) for m in mg], carte_emojis)
                if any(garde): texte, mg = texte2, [m for m, x in zip(mg, garde) if x]
            gardes += mg
            cr = g["crochets"] and crochets_style and not sur_broll
            if mots_cta and not dore and not g.get("accent"):   # le mot à commenter : doré, avec ses crochets
                marques = [round(m["t"], 3) in mots_cta for m in mg]
                if relie and any(marques):   # écrit comme la ressource reliée l'attend (« DICTEE », pas « dicter »)
                    texte2, garde, dore_relie = AF.mot_relie_affiche(texte, marques, relie)
                    if dore_relie:
                        gardes = gardes[:len(gardes) - len(mg)]
                        mg = [m for m, x in zip(mg, garde) if x]; marques = [x for x, y in zip(marques, garde) if y]
                        texte = texte2; gardes += mg
                dore = mot_cta(texte, marques)
                if dore:
                    cr = MC.get("crochets", True) and not sur_broll; cta_ici = cta_ici or cr
            specs.append([texte, dore, {"crochets": cr, **{c: g[c] for c in ("accent", "top", "titre", "emoji") if g.get(c) is not None}}])
        mots = [dict(w=m["w"], t=r(m["t"]), fin=r(m["fin"])) for m in gardes]
        coup = sorted(r(d0) for d0, _, _ in excl if w0 < d0 < w1 + 1)   # triées : la page prend la première après chaque groupe
        ident = f"st{i:02d}"
        debut, images = img(w0), max(1, img(w1) - img(w0))
        part = dict(k="sousTitres", mots=mots, specs=specs, coupures=coup)
        if cta_ici: part["crochets"] = True   # crochets permis sur ce passage (seuls les groupes qui les gardent en ont)
        L.append(dict(dossier=str(w / "calques" / ident), duree=round(images / IPS, 4), polices=[STS["police"]], grain=False,
                      parts=[part]))
        fiches.append(dict(id=ident, source="sous-titres", dossier=f"calques/{ident}", debut=debut, images=images, couche="devant",
                           ordre=100, masques=[], groupes=len(specs), dores=[s[1] for s in specs if s[1]],
                           accents_forts=[s[0] for s in specs if len(s) > 2 and s[2].get("accent")]))
    # anciens calques de sous-titres : retirés (le plan fait foi)
    cj = w / "calques.json"
    ex = json.loads(cj.read_text(encoding="utf-8")) if cj.exists() else {"calques": []}
    for c in ex.get("calques", []):
        if c.get("source") == "sous-titres":
            shutil.rmtree(w / c["dossier"], ignore_errors=True)
    lf = w / "animations-yoan" / "sous-titres-pilote.json"; lf.parent.mkdir(exist_ok=True)
    lf.write_text(json.dumps(L, ensure_ascii=False))
    if L:
        rr = subprocess.run(["node", str(PILOTE), str(lf)], capture_output=True, text=True)
        if rr.returncode != 0: echec(5, f"SOUS-TITRES_RATÉS : {rr.stderr[-2500:]}")
        for a in P.avis_pilote(rr.stdout): dire(f"AVERTISSEMENT zone sûre, {a}")
    for f in fiches:
        (w / f["dossier"] / "calque.json").write_text(json.dumps(dict(f, ecrit_le=date.today().isoformat()), ensure_ascii=False, indent=1) + "\n")
    autres = [c for c in ex.get("calques", []) if c.get("source") != "sous-titres"]
    miens = [{k: f[k] for k in ("id", "source", "dossier", "debut", "images", "couche", "ordre", "masques")} for f in fiches]
    cj.write_text(json.dumps({**ex, "calques": autres + miens}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    ng = sum(f["groupes"] for f in fiches); nd = sum(len(f["dores"]) for f in fiches); na = sum(len(f["accents_forts"]) for f in fiches)
    for f in fiches:
        dire(f"   {f['id']} images {f['debut']}-{f['debut'] + f['images'] - 1} : {f['groupes']} groupes"
             + (f", dorés {', '.join(f['dores'])}" if f["dores"] else "") + (f", accent fort {', '.join(f['accents_forts'])}" if f["accents_forts"] else ""))
    if sv: dire(f"   style de cette vidéo : {', '.join(sorted(sv.get('sousTitres', {}).keys()) or sorted(sv.keys()))}")
    # zone sûre d'Instagram (celle de Romain) : chaque groupe, image par image, dans le navigateur du rendu
    if fiches:
        try:
            z = P.zone(w, [f["id"] for f in fiches])
        except P.PlanFaux as e:
            echec(5, str(e))
        for ph in z.get("phrases", []): dire(f"FAUTE ZONE {ph}")
        if z.get("fautes"):
            echec(3, f"PLAN_REFUSÉ {len(z['fautes'])} texte(s) des sous-titres hors de la zone sûre d'Instagram (FAUTE ZONE ci-dessus)")
    dire(f"PRÊT sous-titres : {len(fiches)} passage(s), {ng} groupes, {nd} doré(s), {na} accent(s) fort(s)")


def main():
    if len(sys.argv) < 3 or sys.argv[1] != "preparer":
        echec(2, __doc__)
    w = P.dossier_de(sys.argv[2])
    if not (w / "words.cut.json").exists(): echec(2, f"DOSSIER_INCONNU : {w} (couper-silences d'abord)")
    preparer(w)


if __name__ == "__main__":
    main()
