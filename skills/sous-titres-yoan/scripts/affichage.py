"""affichage.py : le texte des sous-titres de Yoan tel qu'il s'affiche (skill sous-titres-yoan).

Trois règles de Yoan, appliquées sur le texte des groupes, mot pour mot (un mot affiché reste un mot, ou disparaît avec
sa place dans la voix : le calage ne bouge pas) :
- **les nombres dits s'écrivent en chiffres** (« 4 étapes », « 15 € », redemandé le 30/11 et le 05/12) : « quatre » -> 4,
  « vingt-cinq » -> 25, « euros » -> € juste après un nombre. Jamais « un » / « une » (articles), ni « neuf » seul
  (« un truc neuf ») ; « cent » après « pour » reste en lettres (« pour cent »). Réglage `sousTitres.chiffres` du style.
- **le mot à commenter du CTA** est trouvé ici (`mots_cta`, seulement là où il est dit comme mot à commenter) pour
  être posé en doré avec ses crochets, même quand les crochets sont coupés ailleurs (« stylise-le comme d'habitude en
  doré avec les crochets », 30/11). Réglage `sousTitres.motCta` du style.
- **un emoji dit à l'oral s'affiche en emoji** (« emoji fusée » -> 🚀) : le plan le demande (`emojis` d'un élément
  `sous_titres`), `emojis()` remplace le premier mot par l'emoji et retire les suivants (avec leur place dans la voix).
Sans dépendance : testé seul (tests/affichage.test.mjs).
"""
import re

PONCT = "«»\"“”.,;:!?…()[]"
NOMBRES = {
    "un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "sept": 7, "huit": 8, "neuf": 9,
    "dix": 10, "onze": 11, "douze": 12, "treize": 13, "quatorze": 14, "quinze": 15, "seize": 16,
    "vingt": 20, "vingts": 20, "trente": 30, "quarante": 40, "cinquante": 50, "soixante": 60,
    "cent": 100, "cents": 100, "mille": 1000,
}
SEULS_JAMAIS = {"un", "une", "neuf"}          # articles, et « neuf » qui veut souvent dire « nouveau »
EUROS = {"euro", "euros"}
VERBES_CTA = {"commente", "commentes", "commentez"}
OUTILS_CTA = {"le", "la", "les", "l", "moi", "juste", "simplement", "en", "un", "une", "mot", "commentaire", "ici",
              "dessous", "sous", "cette", "vidéo", "video", "et", "je", "te", "t", "j", "envoie", "envoies", "j'envoie"}


def norm(w):
    return w.replace("’", "'").strip(PONCT + " ").lower()


def _decoupe(tok):
    """« (quatre, » -> ("(", "quatre", ",") : la ponctuation autour du mot est gardée telle quelle."""
    m = re.match(r"^([" + re.escape(PONCT) + r"]*)(.*?)([" + re.escape(PONCT) + r"]*)$", tok)
    return m.group(1), m.group(2), m.group(3)


def valeur(mot):
    """Valeur d'un nombre écrit en lettres (« quatre », « vingt-cinq », « quatre-vingt-dix », « vingt-et-un »,
    « deux-cents »), ou None. Un mot seul « un », « une » ou « neuf » ne compte pas."""
    m = mot.lower().replace("’", "'")
    parts = [p for p in m.split("-") if p]
    if not parts or (len(parts) == 1 and parts[0] in SEULS_JAMAIS):
        return None
    if any(p not in NOMBRES and p != "et" for p in parts) or parts[0] == "et" or parts[-1] == "et":
        return None
    total, cur, avant = 0, 0, None
    for p in parts:
        if p == "et":
            avant = p; continue
        v = NOMBRES[p]
        if v == 1000:
            total += max(cur, 1) * 1000; cur = 0
        elif v == 100:
            cur = max(cur, 1) * 100
        elif v == 20 and avant == "quatre":   # quatre-vingt(s)
            cur = cur - 4 + 80
        elif v < 10 and cur % 10:
            return None                    # « deux-trois » : pas un nombre
        else:
            cur += v
        avant = p
    return total + cur


def chiffres(texte):
    """Le texte d'un groupe (« ligne 1|ligne 2 ») avec ses nombres en chiffres, mot pour mot (même nombre de mots)."""
    lignes, prec = [], None   # prec : le mot affiché juste avant (dans tout le groupe), sans sa ponctuation
    for ligne in texte.split("|"):
        out = []
        for tok in ligne.split(" "):
            if not tok:
                out.append(tok); continue
            a, coeur, z = _decoupe(tok)
            n, v = norm(coeur), valeur(coeur) if coeur else None
            if v is not None and not (n in ("cent", "cents") and prec == "pour"):
                coeur = str(v)
            elif n in EUROS and prec and re.fullmatch(r"\d+([.,]\d+)?", prec):
                coeur = "€"
            out.append(a + coeur + z)
            prec = norm(coeur)
        lignes.append(" ".join(out))
    return "|".join(lignes)


def _colle(x):
    return x.replace("-", "").replace(" ", "")


def mots_cta(mots_voix, mot_plan=None):
    """Les positions (dans mots_voix) du mot à commenter, là où il est dit comme tel : ce qui suit « commente »,
    mots-outils sautés (« commente le mot GUIDE » -> GUIDE ; « commente « mon site » » avec MONSITE au plan -> les deux
    mots) ; et le mot du CTA du plan quand il est dit à 3 mots au plus de « commentaire » (« écris CONTEXTE en
    commentaire »). Ailleurs, le même mot dit comme un mot ordinaire (« le fichier de contexte ») reste ordinaire."""
    ns = [norm(w) for w in mots_voix]
    cible = _colle(norm(mot_plan)) if mot_plan else None
    out = set()
    for i, n in enumerate(ns):
        if n in VERBES_CTA:
            brut = [w.replace("’", "'").strip() for w in mots_voix]
            for j in range(i + 1, min(len(ns), i + 6)):
                if not ns[j] or ns[j] in OUTILS_CTA:
                    continue
                q = next((q for q in (1, 2, 3) if cible and _colle("".join(ns[j:j + q])) == cible), None)
                if q is None:   # entre guillemets (« commente « mon site » ») : jusqu'au guillemet fermant, 3 mots au plus
                    ouvert = brut[j - 1] in ("«", '"', "“") or brut[j][:1] in ("«", '"', "“")
                    q = 1
                    if ouvert:
                        for q2 in (1, 2, 3):
                            fin = brut[j + q2 - 1]
                            if fin[-1:] in ("»", '"', "”") or (j + q2 < len(brut) and brut[j + q2] in ("»", '"', "”")):
                                q = q2; break
                out.update(range(j, j + q))
                break
        if cible and n in ("commentaire", "commentaires"):
            for j in range(max(0, i - 4), i):
                for q in (1, 2, 3):
                    if j + q <= i and _colle("".join(ns[j:j + q])) == cible:
                        out.update(range(j, j + q))
    return out


def mot_relie_affiche(texte, marques, mot):
    """Le mot à commenter écrit tel que la ressource reliée l'attend (06/12/2026 : « commente DICTER » est parti à l'image
    alors que la règle attendait DICTEE). marques : un booléen par mot affiché (le mot à commenter, trouvé par mots_cta).
    La suite de mots marqués qui se suivent (« mon site », même coupée sur deux lignes) devient le seul mot `mot`,
    ponctuation autour gardée ; les
    mots en trop partent avec leur place dans la voix. Rend (texte, garder, doré) ; rien de marqué, ou déjà le bon mot
    (à la casse près, réglée par le style) : (texte, tout gardé, None)."""
    toks = []
    for li, l in enumerate(texte.split("|")):
        for x in l.split():
            toks.append([x, li])
    garder = [True] * len(toks)
    idx = [i for i in range(len(toks)) if i < len(marques) and marques[i]]
    if not idx or not mot:
        return texte, garder, None
    suite = [idx[0]]
    for i in idx[1:]:
        if i == suite[-1] + 1: suite.append(i)
        else: break
    a, _, _ = _decoupe(toks[suite[0]][0])
    _, _, z = _decoupe(toks[suite[-1]][0])
    dit = "".join(_decoupe(toks[i][0])[1] for i in suite)
    if len(suite) == 1 and dit.lower() == mot.lower():
        return texte, garder, None
    toks[suite[0]][0] = a + mot + z
    for i in suite[1:]:
        garder[i] = False
    lignes = {}
    for (x, li), g in zip(toks, garder):
        if g: lignes.setdefault(li, []).append(x)
    return "|".join(" ".join(v) for _, v in sorted(lignes.items())), garder, a + mot + z


def emojis(texte, temps, carte):
    """Le texte d'un groupe avec ses emojis (carte : instant du mot dans la voix -> l'emoji, ou None pour un mot retiré).
    temps : l'instant de chaque mot affiché, dans l'ordre. Rend (texte, garder) : garder dit, mot par mot, s'il reste
    affiché (un mot retiré l'est aussi de la liste des mots de la voix du groupe, pour que le calage ne bouge pas)."""
    q, lignes, garder = 0, [], []
    for l in texte.split("|"):
        out = []
        for tok in l.split():
            t = temps[q] if q < len(temps) else None; q += 1
            if t in carte:
                if carte[t] is None:
                    garder.append(False); continue
                a, _, z = _decoupe(tok)
                tok = a + carte[t] + z
            garder.append(True); out.append(tok)
        if out:
            lignes.append(" ".join(out))
    return "|".join(lignes), garder
