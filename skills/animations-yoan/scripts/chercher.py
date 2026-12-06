#!/usr/bin/env python3
"""chercher.py : trouver soi-même un visuel ou un son avant de le demander à Yoan (monteur de Yoan, 2026-12-06).

Le 06/12, le rapport « autonomie des agents » a compté 11 fichiers que Yoan est allé chercher lui-même pour ses
montages (logo Claude horizontal, mascotte Clawd, icône de dossier déjà sur son Mac, sons Skype, prout, Whoosh Blow,
Open Sans...). Cet outil fait les recherches dans l'ordre de la consigne du monteur, du plus proche au plus loin :

  python3 chercher.py local "<mots>" [--contenu <slug>] [--sans-spotlight]
      Ses fichiers à lui, puis la banque, puis son Mac. Dans l'ordre : le dossier du contenu, les fichiers qu'il a
      joints (tous contenus), ses montages passés (images, captures, sons), la banque de son style (logos et visuels
      récurrents `visuels.json`, sons, mockups, polices), les icônes de macOS (dossier, fichier, corbeille...), les
      applis du Mac, les polices installées, puis Spotlight dans sa maison. Sa Galerie se cherche avec galerie.mjs
      (`lister`, `sons --cherche`), pas ici.
  python3 chercher.py icone <quoi> <sortie.png> [--taille 1024]
      Sort une icône du Mac en PNG : un mot de la banque (« dossier », « fichier », « corbeille »), un nom d'icône
      système (GenericFolderIcon), un fichier .icns, une appli (« Claude », « /Applications/Claude.app ») ou tout
      fichier ou dossier (son icône du Finder).
  python3 chercher.py logo-web "<marque>" [--prendre N <sortie>]
      Les logos officiels publiés : Simple Icons (CC0, symbole d'une couleur) et Wikimedia Commons (logos complets,
      licence affichée). `--prendre N` télécharge le N-ième et écrit sa source à côté (<sortie>.source.json).
  python3 chercher.py son-web "<mots>" [--prendre N <sortie.wav>]
      Un son court connu (mème, bruitage : « skype », « prout ») sur la banque de sons Myinstants. `--prendre N` le
      télécharge et le met au format des sons du style (WAV 48 kHz stéréo), source à côté.
  python3 chercher.py police-web "<nom>" [--prendre <dossier>]
      Une police libre de Google Fonts (« Open Sans ») : liste ses fichiers, ou les télécharge avec leur licence.
  python3 chercher.py youtube <lien> <sortie.wav> [--de <s>] [--a <s>]
      Le son d'une vidéo YouTube que Yoan donne (un short qui contient le son voulu), coupé de --de à --a secondes.
      Essaie plusieurs clients de YouTube (le client web est souvent refusé : « The page needs to be reloaded »).

Lignes de sortie : TROUVE ... | LOGO ... | SON ... | PRÊT ... | RIEN ... | ERREUR <code> ... ; codes : 0 ok, 1 rien
trouvé, 2 argument faux, 5 refus du site ou téléchargement raté, 6 réseau, 7 outil manquant (ffmpeg, yt-dlp, sips).
Rien n'est écrit hors de la sortie demandée (et de sa fiche .source.json). Python 3.9 sans dépendance.
"""
import argparse
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ICI = Path(__file__).resolve().parent
SKILL = ICI.parent
BANQUE_LOGOS = SKILL / "moteur" / "briques" / "logos"
BANQUE = [BANQUE_LOGOS, SKILL / "moteur" / "style" / "sons", SKILL / "moteur" / "style" / "mockups",
          SKILL / "moteur" / "style" / "polices"]
SYSTEME = Path(os.environ.get("CHERCHER_ICONES_SYSTEME", "/System/Library/CoreServices/CoreTypes.bundle/Contents/Resources"))
APPLIS = [Path("/Applications"), Path("/System/Applications"), Path("/System/Applications/Utilities"),
          Path("/Applications/Utilities"), Path.home() / "Applications"]
POLICES = [Path.home() / "Library" / "Fonts", Path("/Library/Fonts"), Path("/System/Library/Fonts"),
           Path("/System/Library/Fonts/Supplemental")]
MEDIAS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".heic", ".icns", ".pdf", ".mp3", ".wav", ".m4a", ".aif",
          ".aiff", ".caf", ".ogg", ".mp4", ".mov", ".ttf", ".otf", ".ttc", ".woff", ".woff2"}
AGENT = "studio-monteur/1.0 (montage video personnel)"
# Les mots trop vagues pour suffire seuls (« un logo » ne trouve rien, « logo claude » trouve Claude)
VAGUES = {"logo", "logos", "icone", "icon", "image", "images", "son", "sons", "bruit", "bruitage", "effet", "sonore",
          "sound", "photo", "png", "svg", "mp3", "wav", "le", "la", "les", "de", "du", "des", "un", "une", "d", "l",
          "et", "en", "a", "au", "the", "of"}


def dire(m):
    print(m, flush=True)


def sortir(code, m):
    dire(m)
    sys.exit(code)


def norm(s):
    s = unicodedata.normalize("NFD", str(s)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def mots_de(requete):
    ms = norm(requete).split()
    return [m for m in ms if m] or []


def score(mots, texte):
    """(nombre de mots trouvés, un mot précis trouvé ?) : un mot est trouvé s'il est dans le texte normalisé, collé ou
    non (« wispr flow » trouve « wisprflow »)."""
    t = norm(texte); colle = t.replace(" ", "")
    pris = [m for m in mots if m in t.split() or (len(m) >= 4 and m in colle)]
    return len(pris), any(m not in VAGUES for m in pris)


def garde(mots, texte):
    """(gardé ?, nombre de mots précis trouvés, tous les mots précis trouvés ?) : gardé dès qu'un mot précis y est ;
    « tous » sert à ne montrer que les résultats complets quand il y en a."""
    utiles = [m for m in mots if m not in VAGUES] or mots
    n, precis = score(utiles, texte)
    return precis or (n > 0 and utiles == mots), n, n == len(utiles)


# ------------------------------------------------------------------------------------------------ recherche locale
def fichiers(d, profondeur=3):
    d = Path(d)
    if not d.is_dir():
        return
    base = len(d.parts)
    for racine, dossiers, noms in os.walk(d):
        if len(Path(racine).parts) - base >= profondeur:
            dossiers[:] = []
        dossiers[:] = [x for x in dossiers if not x.startswith(".") and x not in ("node_modules", "rendu-cache", "cache",
                                                                                   "vignettes", "planche", "apercu")]
        for n in noms:
            p = Path(racine) / n
            if p.suffix.lower() in MEDIAS and not n.startswith("."):
                yield p


def visuels():
    try:
        return json.loads((BANQUE_LOGOS / "visuels.json").read_text(encoding="utf-8")).get("visuels", [])
    except Exception:
        return []


def icone_systeme(nom):
    p = SYSTEME / f"{nom}.icns"
    return p if p.exists() else None


def chercher_local(requete, contenu=None, spotlight=True):
    mots = mots_de(requete)
    if not mots:
        sortir(2, "ERREUR ARGUMENT : dis ce que tu cherches (« logo claude horizontal », « son skype »).")
    media = Path(os.environ["STUDIO_MEDIA"]) if os.environ.get("STUDIO_MEDIA") else None
    depot = Path(os.environ["STUDIO_DEPOT"]) if os.environ.get("STUDIO_DEPOT") else None
    if not contenu and media:
        try:
            rel = Path.cwd().resolve().relative_to(media.resolve())
            contenu = rel.parts[0] if rel.parts else None
        except ValueError:
            contenu = None
    trouve, vus = [], set()

    def ajoute(source, chemin, texte, extra=""):
        k = str(chemin)
        if k in vus:
            return
        ok, n, tous = garde(mots, texte)
        if ok:
            vus.add(k); trouve.append((source, n, k, extra, tous))

    # 1. le dossier du contenu (médias et dossier du head of content)
    if contenu:
        for base in [media / contenu if media else None, depot / "contenus" / contenu if depot else None]:
            if base:
                for p in fichiers(base, 2):
                    ajoute("contenu", p, p.name)
    # 2. ses fichiers joints, tous contenus
    if depot and (depot / "contenus").is_dir():
        for d in sorted((depot / "contenus").glob("*/fichiers-joints")):
            for p in fichiers(d, 1):
                ajoute("joint", p, f"{p.name} {d.parent.name}", f"contenu {d.parent.name}")
    # 3. ses montages passés : images, captures et sons qu'il a validés
    if media and media.is_dir():
        for w in sorted(media.glob("*/face/*-montage")):
            for sous in ("animations/images", "captures", "sons"):
                for p in fichiers(w / sous, 1):
                    ajoute("montage", p, p.name, f"contenu {w.parent.parent.name}")
    # 4. la banque de son style : visuels récurrents d'abord (mots), puis les fichiers
    for v in visuels():
        texte = " ".join([v.get("nom", ""), " ".join(v.get("mots", [])), v.get("fichier", ""), v.get("mac", "")])
        if v.get("fichier"):
            ajoute("banque", BANQUE_LOGOS / v["fichier"], texte, v.get("note", ""))
        elif v.get("mac") and icone_systeme(v["mac"]):
            ajoute("mac-icone", icone_systeme(v["mac"]), texte,
                   f"{v.get('nom', '')} : chercher.py icone {v['mac']} <sortie.png>")
    for b in BANQUE:
        for p in fichiers(b, 2):
            if p.parent.name != "sources":
                ajoute("banque", p, p.stem.replace("-", " "))
    # 5. son Mac : icônes du système, applis, polices, Spotlight
    if SYSTEME.is_dir():
        for p in sorted(SYSTEME.glob("*.icns")):
            nom = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", p.stem)
            ajoute("mac-icone", p, nom, f"chercher.py icone {p.stem} <sortie.png>")
    for a in APPLIS:
        if a.is_dir():
            for p in sorted(a.glob("*.app")):
                ajoute("mac-appli", p, p.stem, f"son icône : chercher.py icone \"{p.stem}\" <sortie.png> ; une capture : brique capture-ecran")
    for d in POLICES:
        for p in fichiers(d, 1):
            if p.suffix.lower() in (".ttf", ".otf", ".ttc"):
                ajoute("mac-police", p, re.sub(r"(?<=[a-z])(?=[A-Z])", " ", p.stem))
    if spotlight and shutil.which("mdfind"):
        utiles = [m for m in mots if m not in VAGUES][:3]
        for m in utiles:
            try:
                r = subprocess.run(["mdfind", "-onlyin", str(Path.home()), "-name", m], capture_output=True, text=True, timeout=20)
            except Exception:
                continue
            for l in r.stdout.splitlines()[:200]:
                p = Path(l)
                if p.suffix.lower() in MEDIAS and "/Library/" not in l and "/." not in l and "/skills/" not in l:
                    ajoute("mac-spotlight", p, p.name)
    ordre = ["contenu", "joint", "montage", "banque", "mac-icone", "mac-appli", "mac-police", "mac-spotlight"]
    complets = [x for x in trouve if x[4]]
    mot_cle = "TROUVE" if complets else "PROCHE"     # PROCHE : aucun résultat n'a tous tes mots, regarde avant de prendre
    trouve = complets or trouve
    trouve.sort(key=lambda x: (ordre.index(x[0]), -x[1]))
    if not trouve:
        sortir(1, f"RIEN local pour « {requete} » : essaie le web (logo-web, son-web, capture-ecran page), puis seulement "
                  f"une question à Yoan en disant ce que tu as essayé.")
    for source, n, chemin, extra, _ in trouve[:40]:
        dire(f"{mot_cle} {source} {chemin}" + (f" ({extra})" if extra else ""))
    if len(trouve) > 40:
        dire(f"... {len(trouve) - 40} autres : précise tes mots.")


# ------------------------------------------------------------------------------------------------ icônes du Mac
JXA = r"""
ObjC.import('AppKit');
function run(argv) {
  const src = argv[0], out = argv[1], t = parseInt(argv[2], 10);
  const img = $.NSWorkspace.sharedWorkspace.iconForFile(src);
  img.setSize($.NSMakeSize(t, t));
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, t, t, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
  $.NSGraphicsContext.saveGraphicsState;
  $.NSGraphicsContext.setCurrentContext($.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep));
  img.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, t, t), $.NSZeroRect, $.NSCompositingOperationCopy, 1.0);
  $.NSGraphicsContext.restoreGraphicsState;
  const data = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  if (!data.writeToFileAtomically(out, true)) throw new Error('ECRITURE');
  return 'ok';
}
"""


def trouver_appli(nom):
    p = Path(nom).expanduser()
    if p.suffix == ".app" and p.is_dir():
        return p
    cible = norm(nom).replace(" ", "")
    exact, proche = None, None
    for a in APPLIS:
        if not a.is_dir():
            continue
        for x in a.glob("*.app"):
            n = norm(x.stem).replace(" ", "")
            if n == cible and exact is None:
                exact = x
            elif cible and cible in n and proche is None:
                proche = x
    return exact or proche


def resoudre_icone(quoi):
    """Ce qu'il faut dessiner : (chemin, manière, source lisible). manière : « icns » (sips) ou « finder » (NSWorkspace)."""
    p = Path(quoi).expanduser()
    if p.suffix.lower() == ".icns" and p.exists():
        return p, "icns", str(p)
    s = icone_systeme(quoi)
    if s:
        return s, "icns", str(s)
    mots = mots_de(quoi)
    if mots:
        meilleurs = []
        for rang, v in enumerate(visuels()):     # à égalité, le premier de visuels.json (le plus courant)
            if v.get("mac") and icone_systeme(v["mac"]):
                ok, n, _ = garde(mots, " ".join([v.get("nom", ""), " ".join(v.get("mots", [])), v["mac"]]))
                if ok:
                    meilleurs.append((-n, rang, v["mac"]))
        if meilleurs:
            s = icone_systeme(sorted(meilleurs)[0][2])
            return s, "icns", str(s)
    a = trouver_appli(quoi)
    if a:
        return a, "finder", str(a)
    if p.exists():
        return p, "finder", str(p)
    return None, None, None


def outil(nom, *chemins):
    for c in (*chemins, shutil.which(nom)):
        if c and Path(c).exists():
            return str(c)
    sortir(7, f"ERREUR OUTIL_MANQUANT {nom}")


def taille_png(p):
    with open(p, "rb") as f:
        h = f.read(24)
    return int.from_bytes(h[16:20], "big"), int.from_bytes(h[20:24], "big")


def cmd_icone(quoi, sortie, taille):
    src, maniere, lisible = resoudre_icone(quoi)
    if not src:
        sortir(1, f"RIEN icone pour « {quoi} » : ni icône du système (chercher.py local \"{quoi}\"), ni appli de ce Mac, "
                  f"ni fichier. Une appli absente : prends son site (capture-ecran page) ou son logo (logo-web).")
    sortie = Path(sortie).expanduser().resolve()
    sortie.parent.mkdir(parents=True, exist_ok=True)
    if maniere == "icns":
        r = subprocess.run([outil("sips", "/usr/bin/sips"), "-s", "format", "png", "-Z", str(taille), str(src), "--out", str(sortie)],
                           capture_output=True, text=True)
    else:
        r = subprocess.run(["/usr/bin/osascript", "-l", "JavaScript", "-", str(src), str(sortie), str(taille)],
                           input=JXA, capture_output=True, text=True)
    if r.returncode != 0 or not sortie.exists():
        sortir(5, f"ERREUR ICONE {lisible} : {(r.stderr or r.stdout).strip()[:300]}")
    w, h = taille_png(sortie)
    dire(f"PRÊT icone={sortie} source={lisible} {w}x{h}")


# ------------------------------------------------------------------------------------------------ web
def lire_url(url, binaire=False, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": AGENT if "wikimedia" in url or "wikipedia" in url
                                               else "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}")
    except Exception as e:
        raise ConnectionError(str(e))
    return data if binaire else data.decode("utf-8", "replace")


def analyser_commons(doc):
    """La réponse JSON de l'API de Commons (generator=search, prop=imageinfo) -> [{titre, url, licence, mime}], dans
    l'ordre de pertinence, images seulement."""
    pages = (doc.get("query") or {}).get("pages") or {}
    out = []
    for p in sorted(pages.values(), key=lambda p: p.get("index", 0)):
        ii = (p.get("imageinfo") or [{}])[0]
        mime = ii.get("mime", "")
        if not mime.startswith("image/"):
            continue
        lic = ((ii.get("extmetadata") or {}).get("LicenseShortName") or {}).get("value", "?")
        out.append(dict(titre=p.get("title", "").replace("File:", ""), url=ii.get("url", "").split("?")[0], licence=lic, mime=mime))
    return out


def slug_simple_icons(marque):
    return re.sub(r"[^a-z0-9]", "", norm(marque).replace(" ", ""))


def resultats_logo(marque):
    res = []
    slug = slug_simple_icons(marque)
    if slug:
        url = f"https://cdn.jsdelivr.net/npm/simple-icons@16/icons/{slug}.svg"
        try:
            if "<svg" in lire_url(url):
                res.append(dict(source="simpleicons", titre=f"{slug} (symbole d'une couleur)", url=url, licence="CC0 (Simple Icons)"))
        except RuntimeError:
            pass
    q = urllib.parse.urlencode({"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6,
                                "gsrsearch": f"{marque} logo", "gsrlimit": 10, "prop": "imageinfo",
                                "iiprop": "url|extmetadata|mime", "iiextmetadatafilter": "LicenseShortName"})
    doc = json.loads(lire_url(f"https://commons.wikimedia.org/w/api.php?{q}"))
    mots = [m for m in mots_de(marque) if m not in VAGUES]
    for x in analyser_commons(doc):
        if garde(mots, x["titre"])[2]:
            res.append(dict(source="commons", **{k: x[k] for k in ("titre", "url", "licence")}))
    return res


def telecharger(url, sortie):
    data = lire_url(url, binaire=True)
    if not data:
        sortir(5, f"ERREUR TELECHARGEMENT {url} : fichier vide")
    sortie = Path(sortie).expanduser().resolve()
    sortie.parent.mkdir(parents=True, exist_ok=True)
    sortie.write_bytes(data)
    return sortie


def fiche_source(sortie, **k):
    Path(str(sortie) + ".source.json").write_text(json.dumps(k, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def cmd_logo_web(marque, prendre):
    try:
        res = resultats_logo(marque)
    except ConnectionError as e:
        sortir(6, f"ERREUR RESEAU : {e}")
    except RuntimeError as e:
        sortir(5, f"ERREUR SITE : {e}")
    if not res:
        sortir(1, f"RIEN logo-web pour « {marque} » : cherche son kit presse ou son site officiel (page « brand », "
                  f"« press », « media kit ») et prends le logo de la page avec curl, ou capture-ecran page.")
    if prendre:
        n, sortie = prendre
        if not 1 <= n <= len(res):
            sortir(2, f"ERREUR ARGUMENT : --prendre entre 1 et {len(res)}")
        x = res[n - 1]
        try:
            p = telecharger(x["url"], sortie)
        except (ConnectionError, RuntimeError) as e:
            sortir(6, f"ERREUR TELECHARGEMENT {x['url']} : {e}")
        fiche_source(p, quoi=f"logo {marque}", url=x["url"], titre=x["titre"], licence=x["licence"], source=x["source"])
        dire(f"PRÊT logo={p} source={x['url']} licence={x['licence']}")
        return
    for i, x in enumerate(res, 1):
        dire(f"LOGO {i} {x['source']} « {x['titre']} » {x['url']} licence={x['licence']}")


MYINSTANTS = "https://www.myinstants.com"


def analyser_myinstants(html):
    """La page de recherche de Myinstants -> [{nom, mp3, page}] dans l'ordre de la page."""
    out, vus = [], set()
    for m in re.finditer(r"play\('(/media/sounds/[^']+\.mp3)'\s*,\s*'[^']*'\s*,\s*'([^']+)'\)\"\s*title=\"[^\"]*?(?:de|of|von|del|di)\s+([^\"]+)\"", html):
        mp3, slug, nom = m.group(1), m.group(2), m.group(3)
        if mp3 in vus:
            continue
        vus.add(mp3)
        nom = nom.replace("&#x27;", "'").replace("&#39;", "'").replace("&amp;", "&").replace("&quot;", '"').strip()
        out.append(dict(nom=nom, mp3=MYINSTANTS + mp3, page=f"{MYINSTANTS}/fr/instant/{slug}/"))
    return out


def ffmpeg():
    return outil("ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg")


def duree(p):
    ffprobe = str(Path(ffmpeg()).with_name("ffprobe"))
    try:
        r = subprocess.run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                           capture_output=True, text=True)
        return float(r.stdout.strip())
    except Exception:
        return 0.0


def en_wav(src, sortie, de=None, a=None):
    """Au format des sons du style : WAV 48 kHz stéréo 16 bits (comme ses sons validés du 06/12)."""
    cmd = [ffmpeg(), "-nostdin", "-v", "error", "-y"]
    if de is not None:
        cmd += ["-ss", f"{de:.3f}"]
    cmd += ["-i", str(src)]
    if a is not None:
        cmd += ["-t", f"{max(0.05, a - (de or 0.0)):.3f}"]
    cmd += ["-vn", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(sortie)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sortir(5, f"ERREUR CONVERSION : {r.stderr.strip()[:300]}")


def cmd_son_web(requete, prendre):
    url = f"{MYINSTANTS}/fr/search/?{urllib.parse.urlencode({'name': requete})}"
    try:
        tous = analyser_myinstants(lire_url(url))
    except ConnectionError as e:
        sortir(6, f"ERREUR RESEAU : {e}")
    except RuntimeError as e:
        sortir(5, f"ERREUR SITE : {e}")
    mots = mots_de(requete)
    res = sorted([x for x in tous if garde(mots, x["nom"])[0]], key=lambda x: (not garde(mots, x["nom"])[2], -garde(mots, x["nom"])[1]))
    if not res:
        sortir(1, f"RIEN son-web pour « {requete} » : essaie d'autres mots (en anglais aussi), un short YouTube qui le "
                  f"contient (chercher.py youtube), ou génère-le (effet-sonore.py).")
    if prendre:
        n, sortie = prendre
        if not 1 <= n <= len(res):
            sortir(2, f"ERREUR ARGUMENT : --prendre entre 1 et {len(res)}")
        x = res[n - 1]
        sortie = Path(sortie).expanduser().resolve()
        sortie.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as t:
            try:
                brut = telecharger(x["mp3"], Path(t) / "brut.mp3")
            except (ConnectionError, RuntimeError) as e:
                sortir(6, f"ERREUR TELECHARGEMENT {x['mp3']} : {e}")
            en_wav(brut, sortie)
        fiche_source(sortie, quoi=f"son {requete}", nom=x["nom"], url=x["mp3"], page=x["page"],
                     usage="son court connu (mème, bruitage) pris tel quel ; usage personnel dans ses reels")
        dire(f"PRÊT son={sortie} source={x['page']} durée={duree(sortie):.2f}s")
        return
    for i, x in enumerate(res[:15], 1):
        dire(f"SON {i} « {x['nom']} » {x['page']}")


def analyser_google_fonts(liste):
    """La liste d'un dossier de github.com/google/fonts (API contents) -> [(nom, lien)] des polices (.ttf, .otf) et de
    leur licence (OFL.txt, LICENSE.txt)."""
    return [(x["name"], x["download_url"]) for x in liste
            if x.get("type") == "file" and (x["name"].lower().endswith((".ttf", ".otf")) or x["name"] in ("OFL.txt", "LICENSE.txt"))]


def cmd_police_web(nom, dossier):
    slug = re.sub(r"[^a-z0-9]", "", norm(nom))
    if not slug:
        sortir(2, "ERREUR ARGUMENT : le nom de la police (« Open Sans »)")
    liste = None
    for lic in ("ofl", "apache", "ufl"):
        try:
            liste = json.loads(lire_url(f"https://api.github.com/repos/google/fonts/contents/{lic}/{slug}"))
            break
        except RuntimeError:
            continue
        except ConnectionError as e:
            sortir(6, f"ERREUR RESEAU : {e}")
    fichiers_ = analyser_google_fonts(liste or [])
    if not fichiers_:
        sortir(1, f"RIEN police-web pour « {nom} » : pas dans Google Fonts. Une police payante ou introuvable : demande "
                  f"le fichier à Yoan, en disant ce que tu as essayé, et propose la plus proche de son style.")
    if not dossier:
        for n, u in fichiers_:
            dire(f"POLICE {n} {u}")
        return
    d = Path(dossier).expanduser().resolve()
    for n, u in fichiers_:
        try:
            telecharger(u, d / n)
        except (ConnectionError, RuntimeError) as e:
            sortir(6, f"ERREUR TELECHARGEMENT {u} : {e}")
    fiche_source(d / slug, quoi=f"police {nom}", source=f"github.com/google/fonts ({slug})",
                 fichiers=[n for n, _ in fichiers_], licence="voir OFL.txt / LICENSE.txt à côté")
    dire(f"PRÊT police={d} fichiers={', '.join(n for n, _ in fichiers_)}")


CLIENTS_YT = [None, "android", "ios", "tv", "mweb", "web_safari"]


def cmd_youtube(lien, sortie, de, a):
    if not re.match(r"^https?://(www\.|m\.)?(youtube\.com|youtu\.be)/", lien):
        sortir(2, "ERREUR ARGUMENT : un lien YouTube (youtube.com ou youtu.be)")
    ytdlp = os.environ.get("YTDLP") or outil("yt-dlp", "/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp")
    sortie = Path(sortie).expanduser().resolve()
    sortie.parent.mkdir(parents=True, exist_ok=True)
    erreurs = []
    with tempfile.TemporaryDirectory() as t:
        for c in CLIENTS_YT:
            cmd = [ytdlp, "-q", "--no-playlist", "-f", "bestaudio/best", "-o", str(Path(t) / "yt.%(ext)s")]
            if c:
                cmd += ["--extractor-args", f"youtube:player_client={c}"]
            r = subprocess.run(cmd + [lien], capture_output=True, text=True)
            pris = sorted(Path(t).glob("yt.*"))
            if r.returncode == 0 and pris:
                en_wav(pris[0], sortie, de, a)
                fiche_source(sortie, quoi="son d'une vidéo YouTube donnée par Yoan", url=lien, de=de, a=a,
                             client=c or "web")
                dire(f"PRÊT son={sortie} source={lien} durée={duree(sortie):.2f}s client={c or 'web'}")
                return
            erreurs.append(f"{c or 'web'} : {(r.stderr or '').strip().splitlines()[-1:] or ['?']}")
    sortir(5, "ERREUR YOUTUBE : aucun client n'a donné le son (" + " ; ".join(str(e) for e in erreurs)[:600] + ")")


def main():
    ap = argparse.ArgumentParser(description="Trouver soi-même un visuel ou un son avant de le demander à Yoan.")
    sp = ap.add_subparsers(dest="cmd")
    l = sp.add_parser("local"); l.add_argument("mots"); l.add_argument("--contenu"); l.add_argument("--sans-spotlight", action="store_true")
    i = sp.add_parser("icone"); i.add_argument("quoi"); i.add_argument("sortie"); i.add_argument("--taille", type=int, default=1024)
    g = sp.add_parser("logo-web"); g.add_argument("marque"); g.add_argument("--prendre", nargs=2, metavar=("N", "SORTIE"))
    s = sp.add_parser("son-web"); s.add_argument("mots"); s.add_argument("--prendre", nargs=2, metavar=("N", "SORTIE"))
    f = sp.add_parser("police-web"); f.add_argument("nom"); f.add_argument("--prendre", metavar="DOSSIER")
    y = sp.add_parser("youtube"); y.add_argument("lien"); y.add_argument("sortie"); y.add_argument("--de", type=float); y.add_argument("--a", type=float)
    x = ap.parse_args()
    prendre = lambda v: (int(v[0]), v[1]) if v else None
    try:
        if x.cmd == "local":
            chercher_local(x.mots, x.contenu, not x.sans_spotlight)
        elif x.cmd == "icone":
            if not 16 <= x.taille <= 2048: sortir(2, "ERREUR ARGUMENT : --taille entre 16 et 2048")
            cmd_icone(x.quoi, x.sortie, x.taille)
        elif x.cmd == "logo-web":
            cmd_logo_web(x.marque, prendre(x.prendre))
        elif x.cmd == "son-web":
            cmd_son_web(x.mots, prendre(x.prendre))
        elif x.cmd == "police-web":
            cmd_police_web(x.nom, x.prendre)
        elif x.cmd == "youtube":
            if x.de is not None and x.a is not None and x.a <= x.de: sortir(2, "ERREUR ARGUMENT : --a après --de")
            cmd_youtube(x.lien, x.sortie, x.de, x.a)
        else:
            ap.print_help(); sys.exit(2)
    except ValueError as e:
        sortir(2, f"ERREUR ARGUMENT : {e}")


if __name__ == "__main__":
    main()
