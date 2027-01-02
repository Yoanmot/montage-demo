"""ouvertures.py : la liste fermée des ouvertures du monteur de Yoan (modèles du Hook Lab, 23/12/2026), côté plan.

Un hook du plan qui porte « modele » s'ouvre sur un modèle de briques/ouvertures/modeles.json, recette entière : ses clés
(titre, voix, étiquette, logos, mot, autocollant, captures, sous-titres) sont résolues ici sur la voix (ancres, mots exacts)
et dessinées par scripts/ouvertures.mjs (appelé par « yoan.py calques »). Le zoom et les sons du modèle sont posés par
yoan.py (zooms, calques) : le plan ne les répète pas.

Versions d'essai (décision de Yoan du 01/01/2027) : chaque accroche s'ouvre sur un modèle, les cinq sont différents (une
famille par vidéo), au plus 2 modèles en commun avec le reel d'essai d'avant (journal des ouvertures, écrit par
« yoan.py calques » dans <Contenu>/_journal-ouvertures.json) et chaque ouverture dit « le défaut ici serait X ».
"""
import datetime, json, re
from pathlib import Path

ICI = Path(__file__).resolve().parent
BRIQUE = ICI.parent / "briques" / "ouvertures"
CATALOGUE = BRIQUE / "modeles.json"
JOURNAL = "_journal-ouvertures.json"
# Marques du moteur (calques/commun.mjs, MARQUES) : un logo se donne par ce nom, ou par un fichier d'image du montage
MARQUES = ("openai", "claude", "gemini", "mistral", "perplexity", "notion", "instagram", "make", "n8n")
IMAGES = (".svg", ".png", ".jpg", ".jpeg", ".webp")
BASE = {"type", "modele", "defaut", "jusqua", "sortie", "lignes", "dore", "_note"}
CLES = {"visuel", "titre", "voix", "etiquette", "logos", "gris", "mot", "autocollant", "captures", "sous_titres"}
NATIF = {"ouverture", "secondaire", "cadre"}   # clés du titre natif du hook : elles ne se mélangent pas à un modèle
PAUSE_LIGNE = 0.35    # s : un blanc plus long dans une ligne = deux souffles (Hook Lab, tour 7 : un souffle = une ligne)
ST_MOTS, ST_CAR, ST_PAUSE = 3, 18, 0.25   # petits sous-titres automatiques : 3 mots, 18 caractères, coupés à un blanc

_CAT = None


def titre_fixe():
    """Réglage hook.titreFixe du style (Yoan, 2027-01-02) : le titre entier dès l'image 1, fixe, même système sur chaque
    reel. Lu au moment de l'appel (style-video.json d'une vidéo peut le couper)."""
    from style import STYLE
    return bool((STYLE.get("hook", {}).get("titreFixe") or {}).get("actif"))


_ECRAN = re.compile(r"^\s+-\s*[AÀ] l['’]\s?[ée]cran\s*:\s*(.*?)\s*$", re.I)
_ACCROCHE = re.compile(r"^\s*(\d+)\.\s")
_RETENUE = re.compile(r"^\s*-\s*Accroche retenue\s*:\s*(\d+)")


def _ecran(v):
    """« petite ligne | mot fort » (ou un seul niveau) -> {contexte, fort}, ou None (format de brief.py du head of content)."""
    v = " ".join((v or "").split()).strip("«»\"").strip()
    if not v: return None
    c, f = [x.strip() for x in v.split("|", 1)] if "|" in v else ("", v)
    return {"contexte": c or None, "fort": f or None} if f else None


def titre_ecran(prep, partie=None):
    """Le titre à l'écran écrit par le head of content (02/01/2027), ou None. Reel d'essai : « titre_ecran » de la version
    de cette accroche dans versions-brief.json (à côté du rush ; a2 = v2). Reel normal : la ligne « - À l'écran : » sous
    l'accroche retenue (« - Accroche retenue : n ») du script.md du contenu (deux dossiers au-dessus du montage)."""
    p = Path(prep).resolve()
    if partie and partie.startswith("a"):
        f = p.parent / "versions-brief.json"
        try: b = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}
        except Exception: b = {}
        L = b.get("liste") if isinstance(b.get("liste"), list) else (b.get("versions") or {}).get("liste") or []
        v = next((x for x in L if str(x.get("id")) == "v" + partie[1:]), None)
        e = (v or {}).get("titre_ecran")
        if isinstance(e, dict) and e.get("fort"): return {"contexte": e.get("contexte"), "fort": e["fort"]}
        return None
    for f in (p.parent.parent / "script.md", p.parent / "script.md"):
        if not f.is_file(): continue
        lignes = f.read_text(encoding="utf-8").split("\n")
        n = next((int(m.group(1)) for l in lignes for m in [_RETENUE.match(l)] if m), None)
        if n is None: return None
        cur = None
        for l in lignes:
            m = _ACCROCHE.match(l)
            if m and not l.startswith(" "): cur = int(m.group(1)); continue
            e = _ECRAN.match(l)
            if e and cur == n: return _ecran(e.group(1))
        return None
    return None


def modeles_titre_fixe():
    return [m for m, v in catalogue()["modeles"].items() if v.get("titre_fixe") is True]


def catalogue():
    global _CAT
    if _CAT is None:
        _CAT = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    return _CAT


def _norm(w):
    return w.replace("’", "'").strip("«»\"“”.,;:!?…()[] ").lower()


def _minus(s):
    return s.replace("’", "'").strip().lower()


def resoudre(e, A, r, vt, prep):
    """Complète r (hook résolu, de/a posés) avec r["ouvre"] : le modèle et ses clés résolues, instants en secondes de la
    vidéo coupée. Lève vt.Faute à la première faute."""
    F = vt.Faute
    C = catalogue(); M = C["modeles"]; mid = e.get("modele")
    if mid not in M:
        hl = C["hors_liste"].get(mid)
        raise F(f"OUVERTURE_HORS_LISTE : « {mid} » " + (f"est hors de la liste fermée ({hl})" if hl else "n'est pas un modèle de la liste fermée")
                + f" ; modèles : {', '.join(M)} (« yoan.py ouvertures <dossier> » les décrit)")
    spec = M[mid]
    if titre_fixe() and spec.get("titre_fixe") is not True:
        raise F(f"OUVERTURE_TITRE_CACHE : « {mid} » ({spec['nom']}) cache le titre à l'image 1 ({spec.get('titre_fixe')}) ; chez Yoan le "
                f"titre entier se lit dès la première image, fixe : {', '.join(modeles_titre_fixe())} (t0 par défaut, le titre seul)")
    d = e.get("defaut")
    if not isinstance(d, str) or not _minus(d).startswith(C["regles"]["defaut_commence_par"]) or len(d.strip()) < 30:
        raise F("OUVERTURE_DEFAUT : « defaut » = une phrase « le défaut ici serait X » (ton réflexe pour cette accroche, que ce "
                "modèle écarte, et ce qu'il fait à la place)")
    nat = sorted(set(e) & NATIF)
    if nat: raise F(f"hook {mid} : {', '.join(nat)} appartiennent au titre natif du hook, pas à un modèle de la liste fermée")
    inconnues = sorted(set(e) - BASE - CLES)
    if inconnues: raise F(f"hook {mid} : clés inconnues {inconnues}")
    hors = sorted((set(e) & CLES) - set(spec["requis"]) - set(spec["permis"]) - ({"visuel"} if titre_fixe() else set()))
    if hors: raise F(f"hook {mid} ({spec['nom']}) : {', '.join(hors)} n'appartiennent pas à ce modèle (il prend {', '.join(spec['requis'] + spec['permis'])})")
    un_niveau = depuis_brief = False
    if titre_fixe() and "titre" in spec["requis"]:   # le titre à l'écran du brief passe avant celui du plan
        te = titre_ecran(prep, r.get("partie"))
        if te:
            T = ([{"p": te["contexte"]}] if te["contexte"] else []) + [{"g": te["fort"].upper()}]
            if e.get("titre") and e["titre"] != T:
                A.avert.append(f"hook {mid} : titre du plan remplacé par le titre à l'écran du brief ({te['contexte'] or ''} | {te['fort']})")
            e = dict(e, titre=T); un_niveau = not te["contexte"]; depuis_brief = True
    manque = [k for k in spec["requis"] if k not in e]
    if manque: raise F(f"hook {mid} ({spec['nom']}) : il manque {', '.join(manque)}")
    de, a = r["de"], r["a"]
    AV = vt.AV_TEXTE
    voix = [m for m in A.mots if de - 1e-3 <= m["start"] < a - 1e-3]
    if not voix: raise F(f"hook {mid} : aucun mot dit entre {de:.2f} et {a:.2f} s")

    def dedans(t, quoi):
        if not de - 1e-3 <= t < a - 1e-3: raise F(f"hook {mid} : {quoi} à {t:.2f} s, hors de l'ouverture ({de:.2f} à {a:.2f} s)")
        return round(t, 4)

    def mot_a(anc, quoi):
        w = A.mot(anc)
        if w is None: raise F(f"hook {mid} : {quoi} : « {anc} » n'est pas une ancre de mot")
        return w

    def logo(x, quoi):
        if not isinstance(x, str) or not x.strip(): raise F(f"hook {mid} : {quoi} : logo = une marque ({', '.join(MARQUES)}) ou une image du montage")
        if x in MARQUES: return {"marque": x}
        p = Path(x) if Path(x).is_absolute() else Path(prep) / x
        if p.suffix.lower() not in IMAGES or not p.is_file():
            raise F(f"hook {mid} : {quoi} : « {x} » n'est ni une marque ({', '.join(MARQUES)}) ni une image trouvée ({p})")
        return {"image": str(p.resolve())}

    def lignes_voix(L, k0, quoi):
        """Lignes de texte qui suivent la voix mot pour mot, à partir du mot k0 de la voix de l'ouverture ; rend (lignes, k)."""
        out, k = [], k0
        for x in L:
            if not isinstance(x, dict) or len([c for c in ("p", "g") if c in x]) != 1 or set(x) - {"p", "g", "a"}:
                raise F(f"hook {mid} : {quoi} : chaque ligne = {{\"p\": \"petite ligne\"}} ou {{\"g\": \"GÉANT\"}} (et « a » facultatif)")
            g = "g" in x; txt = x["g" if g else "p"]
            if not isinstance(txt, str) or not txt.strip(): raise F(f"hook {mid} : {quoi} : ligne vide")
            if g and txt != txt.upper(): raise F(f"hook {mid} : {quoi} : « {txt} » est une ligne géante (Anton) : en MAJUSCULES")
            if x.get("a"):
                w0 = mot_a(x["a"], quoi); k = next((j for j, m in enumerate(voix) if m["i"] == w0["i"]), None)
                if k is None: raise F(f"hook {mid} : {quoi} : « {x['a']} » n'est pas dit pendant l'ouverture")
            ms = []
            for tok in txt.split():
                if k >= len(voix): raise F(f"hook {mid} : {quoi} : « {txt} » : plus de mots que la voix n'en dit pendant l'ouverture")
                v = voix[k]
                if _norm(tok) != v["n"]:
                    raise F(f"hook {mid} : {quoi} : « {tok} » affiché, sa voix dit « {v['text']} » à {v['start']:.2f} s (ses mots exacts, dans l'ordre)")
                ms.append(v); k += 1
            for p0, p1 in zip(ms, ms[1:]):
                if p1["start"] - p0["end"] > PAUSE_LIGNE:
                    A.avert.append(f"hook {mid} : {quoi} « {txt} » : un blanc de {p1['start'] - p0['end']:.2f} s entre « {p0['text']} » et "
                                   f"« {p1['text']} » : deux souffles, coupe la ligne là (un souffle = une ligne)")
            out.append({"g": g, "texte": txt.strip(), "t": round(max(de, ms[0]["start"] - AV), 4)})
        return out, k

    def deux_polices(L, quoi):
        if not any(l["g"] for l in L) or not any(not l["g"] for l in L):
            raise F(f"hook {mid} : {quoi} : deux polices, toujours (une petite ligne « p » et une ligne géante « g », comme toutes ses références)")

    o = {"modele": mid, "nom": spec["nom"], "famille": spec["famille"], "defaut": d.strip(), "zoom": spec["zoom"]}
    if "titre" in e:
        T = e["titre"]
        if not isinstance(T, list) or not (1 if un_niveau else 2) <= len(T) <= 3: raise F(f"hook {mid} : titre = deux ou trois lignes")
        L = []
        for x in T:
            if not isinstance(x, dict) or len([c for c in ("p", "g") if c in x]) != 1 or set(x) - {"p", "g", "a"}:
                raise F(f"hook {mid} : titre : chaque ligne = {{\"p\": \"petite ligne\"}} ou {{\"g\": \"GÉANT\"}}")
            g = "g" in x; txt = x["g" if g else "p"]
            if not isinstance(txt, str) or not txt.strip(): raise F(f"hook {mid} : titre : ligne vide")
            if g and txt != txt.upper(): raise F(f"hook {mid} : titre : « {txt} » est une ligne géante (Anton) : en MAJUSCULES")
            t = None
            if "a" in x:
                if not (mid == "h13-15c" and g): raise F(f"hook {mid} : titre : le titre écrit est en place dès l'image 1, sans animation (pas de « a »)")
                t = dedans(A.t(x["a"]), "la ligne géante")
            L.append({"g": g, "texte": txt.strip(), "t": t})
        if not un_niveau: deux_polices(L, "titre")
        if titre_fixe():   # le titre dit le bénéfice, la voix pose la tension (Yoan, 2027-01-02) : jamais la phrase parlée
            mt = [_norm(w) for l in L for w in l["texte"].split() if _norm(w)]
            vx = [m["n"] for m in voix]
            if len(mt) >= 3 and any(vx[i:i + len(mt)] == mt for i in range(len(vx) - len(mt) + 1)):
                raise F(f"TITRE_REDIT_LA_VOIX : hook {mid} : « {' '.join(l['texte'] for l in L)} » est la phrase qu'il dit ; le titre "
                        "dit le bénéfice pendant que la voix pose la tension (petite ligne | MOT FORT, 6 mots au plus)")
            if not depuis_brief:
                forts = [w for l in L if l["g"] for w in l["texte"].split()]
                if len(mt) > 6 or not 1 <= len(forts) <= 3:
                    raise F(f"TITRE_FORMAT : hook {mid} : 6 mots au plus en tout et un mot fort de 1 à 3 mots "
                            f"(ici {len(mt)} mots, mot fort de {len(forts)})")
                chiffres = set(re.findall(r"\d+", " ".join(l["texte"] for l in L))) - set(re.findall(r"\d+", " ".join(m["text"] for m in voix)))
                if chiffres: A.avert.append(f"hook {mid} : chiffre {', '.join(sorted(chiffres))} dans le titre, pas dit dans l'accroche : jamais de chiffre inventé")
        if mid == "h13-15c" and not any(l["g"] and l["t"] is not None for l in L):
            raise F(f"hook {mid} : titre : la ligne géante arrive en balayage sur le mot où il la dit : donne-lui « a »")
        o["titre"] = L
    if "voix" in e:
        V = e["voix"]
        if mid == "h10-01":   # des groupes de lignes, chacun remplacé net par le suivant au creux de sa voix
            if not isinstance(V, list) or not 1 <= len(V) <= 3 or not all(isinstance(g, list) and 1 <= len(g) <= 3 for g in V):
                raise F(f"hook {mid} : voix = un à trois groupes, chacun d'une à trois lignes ([[{{\"p\": ...}}, {{\"g\": ...}}], ...])")
            k, G = 0, []
            for gi, g in enumerate(V):
                lg, k = lignes_voix(g, k, f"voix, groupe {gi + 1}"); G.append(lg)
            deux_polices([l for g in G for l in g], "voix")
            o["voix"] = G
        else:
            if not isinstance(V, list) or not 2 <= len(V) <= 3: raise F(f"hook {mid} : voix = deux ou trois lignes (sa phrase exacte, coupée où sa voix coupe)")
            L, _ = lignes_voix(V, 0, "voix")
            deux_polices(L, "voix")
            o["voix"] = L
    if "visuel" in e:   # titre fixe (Yoan, 2027-01-02) : le visuel de l'accroche, carte au milieu, là dès l'image 1
        x = e["visuel"]
        if not isinstance(x, dict) or not x.get("image"): raise F(f"hook {mid} : visuel = {{\"image\": \"animations/images/x.png\"}}")
        im = logo(x["image"], "visuel")
        if "image" not in im: raise F(f"hook {mid} : visuel : « {x['image']} » : une image du montage (capture, illustration), pas une marque")
        o["visuel"] = {"image": im["image"]}
    if "etiquette" in e:
        E = e["etiquette"]
        if not isinstance(E, list) or not 1 <= len(E) <= 3 or not all(isinstance(l, str) and l.strip() for l in E):
            raise F(f"hook {mid} : etiquette = une à trois lignes de texte")
        for l in E:
            if len(l) > 34: raise F(f"hook {mid} : etiquette : ligne « {l} » trop longue ({len(l)} car., 34 au plus) : coupe-la")
            if l == l.upper() and any(c.isalpha() for c in l): raise F(f"hook {mid} : etiquette : écrite comme une phrase, jamais en MAJUSCULES")
        o["etiquette"] = [l.strip() for l in E]
    if "logos" in e:
        Lg = e["logos"]
        if not isinstance(Lg, list) or not 1 <= len(Lg) <= 3: raise F(f"hook {mid} : logos = un à trois logos [{{\"logo\": ..., \"a\": ancre}}]")
        if not all(isinstance(x, dict) and x.get("a") for x in Lg): raise F(f"hook {mid} : logos : chaque logo tombe sur le mot qui le nomme (« a »)")
        o["logos"] = [dict(logo(x.get("logo"), "logos"), t=dedans(A.t(x["a"]), "un logo")) for x in Lg]
        if any(b["t"] <= a0["t"] for a0, b in zip(o["logos"], o["logos"][1:])): raise F(f"hook {mid} : logos : dans l'ordre où il les nomme")
        if "gris" in e: o["gris"] = dedans(A.t(e["gris"]), "le passage au gris")
    if "autocollant" in e:
        Ac = e["autocollant"]
        if not isinstance(Ac, list) or not 1 <= len(Ac) <= 3: raise F(f"hook {mid} : autocollant = un à trois [{{\"logo\": ..., \"nom\": ..., \"a\": ancre}}]")
        L = []
        for x in Ac:
            if not isinstance(x, dict) or not isinstance(x.get("nom"), str) or not x["nom"].strip() or len(x["nom"]) > 14:
                raise F(f"hook {mid} : autocollant : chaque entrée a un « nom » court (14 caractères au plus)")
            if not x.get("a"): raise F(f"hook {mid} : autocollant : il se colle sur le mot qui le nomme (« a »)")
            L.append(dict(logo(x.get("logo"), "autocollant"), nom=x["nom"].strip(), t=dedans(A.t(x["a"]), "l'autocollant")))
        if any(b["t"] <= a0["t"] for a0, b in zip(L, L[1:])): raise F(f"hook {mid} : autocollant : dans l'ordre où il les nomme")
        o["autocollant"] = L
    if "mot" in e:
        x = e["mot"]
        if not isinstance(x, dict) or not isinstance(x.get("texte"), str) or not x.get("a"): raise F(f"hook {mid} : mot = {{\"texte\": \"GRATUIT\", \"a\": ancre}}")
        txt = x["texte"].strip()
        if txt != txt.upper() or len(txt) > 16: raise F(f"hook {mid} : mot : « {txt} » en MAJUSCULES, 16 caractères au plus (un ou deux mots)")
        w0 = mot_a(x["a"], "mot")
        k = next((j for j, m in enumerate(voix) if m["i"] == w0["i"]), None)
        if k is None: raise F(f"hook {mid} : mot : « {x['a']} » n'est pas dit pendant l'ouverture")
        toks = txt.split()
        if [m["n"] for m in voix[k:k + len(toks)]] != [_norm(t) for t in toks]:
            raise F(f"hook {mid} : mot : « {txt} » n'est pas ce que dit sa voix à « {x['a']} » (« {' '.join(m['text'] for m in voix[k:k + len(toks)])} »)")
        t0 = w0["start"]
        if t0 - de < 0.2: raise F(f"hook {mid} : mot : le zoom éclair partirait {t0 - de:.2f} s après le début de l'ouverture (0,2 s au moins)")
        if a - t0 < 0.4: raise F(f"hook {mid} : mot : le zoom éclair ne tiendrait que {a - t0:.2f} s avant la fin de l'ouverture (0,4 s au moins)")
        o["mot"] = {"texte": txt, "t": round(max(de, t0 - AV), 4), "mot_r": w0["r"], "k": k}
    if "captures" in e:
        Cp = e["captures"]
        if not isinstance(Cp, list) or len(Cp) != 2: raise F(f"hook {mid} : captures = deux captures [{{\"image\": ..., \"a\": ancre, \"pastille\": ...}}]")
        L = []
        for x in Cp:
            if not isinstance(x, dict) or not x.get("image") or not x.get("a"): raise F(f"hook {mid} : captures : chaque capture a « image » et « a »")
            im = logo(x["image"], "captures")
            if "image" not in im: raise F(f"hook {mid} : captures : « {x['image']} » : une image du montage (capture d'écran), pas une marque")
            pa = x.get("pastille")
            if pa is not None and (not isinstance(pa, str) or len(pa) > 18): raise F(f"hook {mid} : captures : pastille = un texte court (18 caractères au plus)")
            lg = x.get("logo")
            if lg is not None and lg not in MARQUES: raise F(f"hook {mid} : captures : logo de la pastille = une marque ({', '.join(MARQUES)})")
            L.append({"image": im["image"], "t": dedans(A.t(x["a"]), "une capture"), "pastille": pa, "logo": lg})
        if L[1]["t"] <= L[0]["t"]: raise F(f"hook {mid} : captures : dans l'ordre où il les annonce")
        o["captures"] = L
    if "sous_titres" in spec["permis"]:
        S = e.get("sous_titres", "auto")
        fin_st = o["mot"]["t"] if "mot" in o else None
        if S == "auto" or isinstance(S, dict):
            dore = mot_a(S["dore"], "sous_titres").get("i") if isinstance(S, dict) and S.get("dore") else None
            if isinstance(S, dict) and set(S) - {"dore"}: raise F(f"hook {mid} : sous_titres = \"auto\", {{\"dore\": ancre}} ou une liste [{{\"a\": ancre, \"texte\": ...}}]")
            gs, cur = [], []
            for j, m in enumerate(voix):
                if fin_st is not None and m["start"] - AV >= fin_st - 1e-3: break
                if cur and (len(cur) >= ST_MOTS or len(" ".join(c["text"] for c in cur + [m])) > ST_CAR
                            or re.search(r"[.,;:!?…]$", cur[-1]["text"]) or m["start"] - cur[-1]["end"] > ST_PAUSE):
                    gs.append(cur); cur = []
                cur.append(m)
            if cur: gs.append(cur)
            o["sous_titres"] = [{"texte": " ".join(c["text"] for c in g).rstrip(".,;:"), "t": round(max(de, g[0]["start"] - AV), 4),
                                 "dore": any(c["i"] == dore for c in g)} for g in gs]
        elif isinstance(S, list) and S:
            L, k = [], 0
            for x in S:
                if not isinstance(x, dict) or not x.get("a") or not isinstance(x.get("texte"), str):
                    raise F(f"hook {mid} : sous_titres : chaque groupe = {{\"a\": ancre, \"texte\": \"ses mots\"}} (texte vide = rien à l'écran)")
                t = dedans(A.t(x["a"]), "un sous-titre")
                if x["texte"].strip():
                    w0 = mot_a(x["a"], "sous_titres"); k = next((j for j, m in enumerate(voix) if m["i"] == w0["i"]), None)
                    toks = x["texte"].split()
                    if k is None or [m["n"] for m in voix[k:k + len(toks)]] != [_norm(tk) for tk in toks]:
                        raise F(f"hook {mid} : sous_titres : « {x['texte']} » n'est pas ce que dit sa voix à « {x['a']} »")
                L.append({"texte": x["texte"].strip(), "t": t, "dore": bool(x.get("dore"))})
            if fin_st is not None: L = [x for x in L if x["t"] < fin_st - 1e-3]
            o["sous_titres"] = L
        else:
            raise F(f"hook {mid} : sous_titres = \"auto\" (défaut), {{\"dore\": ancre}} ou une liste de groupes")
        if fin_st is not None: o["sous_titres_fin"] = fin_st
    r["ouvre"] = o
    r.setdefault("lignes", e.get("lignes") or [])
    return r


# ------------------------------------------------------------------------------------------------ journal
def racine_contenu(prep):
    """Le dossier « Contenu » du studio au-dessus du dossier de montage (celui qui tient _journal-rangement.json), ou None."""
    p = Path(prep).resolve()
    for q in [p, *p.parents]:
        if q.name == "Contenu" or (q / "_journal-rangement.json").is_file():
            return q
    return None


def reel_de(prep):
    """(racine Contenu, nom du reel) du dossier de montage, ou (None, None)."""
    rc = racine_contenu(prep)
    if rc is None: return None, None
    rel = Path(prep).resolve().relative_to(rc)
    return rc, (rel.parts[0] if rel.parts else None)


def journal(rc):
    """Les reels d'essai déjà ouverts sur des modèles : {reel: {le, modeles: {partie: modele}}} (départ du catalogue, puis
    le fichier du journal, qui fait foi pour un même reel)."""
    out = {x["reel"]: {"le": x["le"], "modeles": x["modeles"], "titre": x.get("titre")} for x in catalogue().get("deja_servis", [])}
    if rc is not None:
        f = Path(rc) / JOURNAL
        if f.is_file():
            try: out.update((json.loads(f.read_text(encoding="utf-8")).get("reels") or {}))
            except Exception: pass
    return out


def precedent(rc, reel):
    """Le reel d'essai ouvert juste avant (le plus récent du journal, hors celui-ci) : (nom, entrée) ou (None, None)."""
    J = {k: v for k, v in journal(rc).items() if k != reel and v.get("modeles")}
    if not J: return None, None
    k = max(J, key=lambda x: J[x].get("le") or "")
    return k, J[k]


def noter(prep, modeles):
    """Écrit (ou met à jour) l'entrée de ce reel dans le journal : sa date de première ouverture reste, ses modèles suivent
    le plan. Rend le chemin du journal, ou None hors d'un studio (pas de dossier Contenu)."""
    rc, reel = reel_de(prep)
    if rc is None or not reel or not modeles: return None
    f = rc / JOURNAL
    try: d = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}
    except Exception: d = {}
    R = d.setdefault("reels", {})
    maintenant = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    e = R.get(reel) or {"le": maintenant}
    e.update(montage=Path(prep).name, maj=maintenant, modeles=dict(sorted(modeles.items())))
    R[reel] = e
    d["_quoi"] = ("Journal des ouvertures du monteur de Yoan (modèles du Hook Lab) : les modèles de chaque reel d'essai, écrit par "
                  "« yoan.py calques » ; lu par la validation du plan (au plus 2 modèles en commun avec le reel d'avant).")
    tmp = f.with_suffix(".tmp"); tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"); tmp.replace(f)
    return f


def regles_versions(res, prep, versions, fautes, avert):
    """Versions d'essai : chaque accroche s'ouvre sur un modèle, tous différents, une famille par vidéo, au plus N en commun
    avec le reel d'essai d'avant."""
    C = catalogue(); RG = C["regles"]
    hooks = {r["partie"]: r for r in res["elements"] if r["type"] == "hook" and r.get("partie", "").startswith("a")}
    choix = {}
    for p in sorted(x for x in versions if x.startswith("a")):
        h = hooks.get(p)
        if not h: continue
        if not h.get("ouvre"):
            fautes.append(f"OUVERTURE_REQUISE : l'accroche {p[1:]} s'ouvre sur un modèle de la liste fermée (« modele » du hook : "
                          f"{', '.join(C['modeles'])} ; « yoan.py ouvertures <dossier> » les décrit)")
            continue
        choix[p] = h["ouvre"]["modele"]
    fixe = titre_fixe()
    repet = set((RG.get("titre_fixe") or {}).get("repetable", [])) if fixe else set()
    vus = {}
    for p, m in choix.items(): vus.setdefault(m, []).append(p)
    for m, ps in vus.items():
        if len(ps) > 1 and m not in repet:
            fautes.append(f"OUVERTURE_EN_DOUBLE : le modèle {m} ouvre les accroches {', '.join(p[1:] for p in ps)} : cinq versions, cinq modèles différents")
    if RG.get("une_famille_par_video"):
        fam = {}
        for p, m in choix.items(): fam.setdefault(C["modeles"][m]["famille"], []).append((p, m))
        for f, ps in fam.items():
            if len({m for _, m in ps}) > 1:
                (avert if fixe else fautes).append(f"OUVERTURE_MEME_FAMILLE : {' et '.join(f'{m} (accroche {p[1:]})' for p, m in ps)} sont deux variantes de la même "
                              f"ouverture ({f}) : elles se ressembleraient ; garde-en une")
    if fixe:   # chaque version doit avoir l'air d'une autre vidéo (Instagram : « ressemble trop à un autre », Yoan 2027-01-02)
        def parties_de(t0, t1):
            return {p for p, (a0, b0) in versions.items() if p.startswith("a") and t0 < b0 - 1e-6 and t1 > a0 + 1e-6}
        titres, forts, caps = {}, {}, {}
        for p in sorted(choix):
            T = hooks[p]["ouvre"].get("titre") or []
            tx = " ".join(_norm(w) for l in T for w in l["texte"].split())
            fo = " ".join(_norm(w) for l in T if l["g"] for w in l["texte"].split())
            if tx: titres.setdefault(tx, []).append(p)
            if fo: forts.setdefault(fo, []).append(p)
            for c in hooks[p]["ouvre"].get("captures") or []: caps.setdefault(c["image"], set()).add(p)
            v = hooks[p]["ouvre"].get("visuel")
            if v: caps.setdefault(v["image"], set()).add(p)
            else: fautes.append(f"VISUEL_REQUIS : l'accroche {p[1:]} n'a pas de visuel dès la première image : « visuel » du hook "
                                "(une capture de l'outil, de la page ou de la ressource gratuite citée, sinon une illustration ; "
                                "brique capture-ecran), différent par version")
        for r in res["elements"]:
            if r["type"] == "demi_ecran" and (r.get("contenu") or {}).get("gabarit") == "capture-haut":
                im = str((r["contenu"].get("params") or {}).get("image"))
                for p in parties_de(r["de"], r["a"]): caps.setdefault(im, set()).add(p)
        for quoi, D in (("le même titre", titres), ("le même mot fort", forts)):
            for k, ps in D.items():
                if len(ps) > 1: fautes.append(f"VERSIONS_SEMBLABLES : les accroches {', '.join(p[1:] for p in ps)} ont {quoi} à l'écran (« {k} ») : "
                                              "un titre différent par version, texte et mot fort")
        for im, ps in caps.items():
            if len(ps) > 1: fautes.append(f"VERSIONS_SEMBLABLES : les accroches {', '.join(sorted(p[1:] for p in ps))} montrent la même capture "
                                          f"({Path(im).name}) : une autre capture, un autre recadrage, ou pas de capture sur l'une d'elles")
    rc, reel = reel_de(prep)
    if rc is None:
        avert.append("journal des ouvertures : dossier Contenu introuvable au-dessus du montage, le reel d'avant n'est pas comparé")
        return choix
    nom, ent = precedent(rc, reel)
    if nom and choix:
        communs = sorted(set(choix.values()) & set(ent["modeles"].values()))
        mx = RG["communs_max_avec_le_reel_precedent"]
        if len(communs) > mx:
            frais = [m for m in (modeles_titre_fixe() if fixe else C["modeles"]) if m not in ent["modeles"].values()]
            (avert if fixe else fautes).append(f"OUVERTURE_DEJA_SERVIE : {', '.join(communs)} ont déjà ouvert le reel d'essai d'avant (« {nom} ») : {mx} en commun "
                          f"au plus ; les modèles qu'il n'a pas eus : {', '.join(frais)}")
    return choix
