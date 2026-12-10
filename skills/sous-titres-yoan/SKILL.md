---
name: sous-titres-yoan
description: >-
  Brique du monteur de Yoan (@ia.yoan). Pose ses sous-titres : Inter extra bold en minuscules en haut de l'image (sur
  la jointure en écran partagé), la ligne entière qui arrive d'un coup sur sa voix, 4 mots au plus, groupe qui part
  net, nombres en chiffres, mot à commenter doré avec ses crochets, emoji dit à l'oral en emoji ; sur demande
  seulement, autre mot ou expression dorée, crochets, accent fort, capitales. Jamais pendant le titre du
  hook, un plein écran à mots ou le CTA. Utiliser après les animations du monteur de Yoan, et à chaque changement du
  plan ou des animations.
---

# Les sous-titres de Yoan

Si tu parles à Yoan : français, tutoiement, jamais de commande ni de fichier.

## La commande
```
STUDIO_CLIENT=yoan python3 "<dossier de ce skill>/scripts/sous-titres.py" preparer "<nom>-montage"
```
Quelques secondes. Lit le plan (`plan-montage.json`, éléments `sous_titres`) et écrit un calque par passage sous-titré
(`calques/st00`, `st01`... : entre deux moments sans sous-titres) dans `calques.json`, source « sous-titres », ordre 100
(au-dessus de tout). Sortie : `PRÊT sous-titres : N passage(s), G groupes, D doré(s), F accent(s) fort(s)`.
Zone sûre d'Instagram (celle de Romain, y 237 à 1479) : un groupe demandé plus bas (`sous_titres_hauteur`) ou plus haut
est ramené dedans (`AVERTISSEMENT zone sûre`), puis chaque calque est contrôlé image par image (`FAUTE ZONE`, code 3).

## Le style par défaut (`animations-yoan/moteur/style/style.json`, clé `sousTitres`, depuis le 2026-11-30)
Ses mots : « une police classique, Inter extra bold, en minuscule, c'est très bien » (redemandé sur ses trois vidéos
d'avant ; c'est maintenant le défaut, plus besoin de `style-video.json` pour ça).
- Inter 800, 70 px, en minuscules (`casse`), blanc cassé, ombre nette et portée ; en haut, bloc de 880 px centré
  (`top` 330 depuis le 2026-12-06 : à 242, « presque à toucher les trucs d'Instagram », il les a fait descendre sur 5
  vidéos et a gardé 330 trois fois) ; en écran partagé, sur la jointure (réglage du format, `ecran-partage.json`).
  Jamais sur le visage.
- Une ligne par groupe, 4 mots au plus (`motsMax`), coupée où la voix respire ; deux lignes seulement si la ligne ne
  tient pas dans 860 px (`ligneMax`, `deuxLignes` à null).
- La ligne entière arrive d'un coup sur son premier mot, sans flou, en 0,06 s (`entree.mode` « groupe ») ; le groupe
  disparaît net avant le suivant. Jamais deux phrases sur la même ligne : le groupe se ferme sur un point, un point
  d'interrogation ou d'exclamation.
- **Les nombres dits en chiffres** (`chiffres`, vrai) : « quatre étapes » -> « 4 étapes », « vingt-cinq » -> « 25 »,
  « quinze euros » -> « 15 € », mot pour mot (`scripts/affichage.py`). Jamais « un » / « une » (articles), ni « neuf »
  seul (« un truc neuf »), ni « cent » de « pour cent ». Un nombre que la transcription a déjà en chiffres reste tel quel.
- **Le mot à commenter en doré avec ses crochets** (`motCta`, « stylise-le comme d'habitude en doré avec les
  crochets », 30/11) : le mot qui suit « commente » (« commente le mot GUIDE », « commente « mon site » » : les deux
  mots), ou le `mot` du CTA du plan dit à 3 mots au plus de « commentaire ». Ailleurs, le même mot dit comme un mot
  ordinaire reste ordinaire. Ses crochets s'affichent même quand ceux du style sont coupés ; pas de crochets sur un plan
  filmé en plus. Pendant le CTA à l'écran, il n'y a pas de sous-titres : ça ne joue que quand le mot est dit hors du CTA.
  **Écrit comme la ressource reliée l'attend** (06/12) : quand le contenu a une ressource reliée avec un `mot`
  (`$STUDIO_DEPOT/contenus/<slug>/ressource-liee.json`), ce mot remplace celui qu'il dit (« dicter » devient « DICTEE »,
  « mon site » devient « MONSITE »), seul, sans rien à écrire dans le plan ; le CTA du plan prend le même mot à la
  validation (avertissement `MOT_RELIE`, à dire à Yoan en une phrase, jamais à lui demander).
- **Un emoji dit à l'oral s'affiche en emoji**, jamais en mot (« emoji fusée » = 🚀) : le plan le demande par `emojis`
  (format du plan) ; le premier mot devient l'emoji, les suivants disparaissent avec leur place dans la voix.
- Pas d'autre mot doré, pas d'autres crochets, pas d'accent fort : le plan n'en pose pas, sauf demande de Yoan.
- Le mot en police de titre avec un emoji (« à notre SAUCE », « c'est fini ❌ ») n'est pas fait ici : c'est une
  animation sur mesure posée par le plan à la place du groupe (skill du plan, règles section 3).

Ce qui reste possible quand il le demande :
- Mot doré : un par groupe au plus, en doré avec son halo, même taille (plan : `dores`). Expression dorée : tous ses
  mots, sur une ligne.
- Crochets autour du doré, qui se resserrent à son entrée : `"crochets": {"afficher": true}` sous `sousTitres` dans
  `style-video.json` (calés sur l'encre du mot, `mode` « encre » ; « capitales » avec l'ancien style).
- Accent fort : l'expression seule en grand (104 px, doré, en capitales), quatre « + » crème avec le dernier mot.
- L'ancien style (Satoshi Black en capitales, mot par mot depuis un flou) :
  `{"style": {"sousTitres": {"police": "satoshi", "casse": "capitales", "motsMax": 6, "ligneMax": 700, "deuxLignes": 14,
  "ombre": "0 2px 12px rgba(0,0,0,0.28)", "entree": {"mode": "mot", "flou": 14, "duree": 0.22}, "crochets":
  {"afficher": true, "mode": "capitales"}}}}`.
- Pas de sous-titres pendant le titre du hook, un plein écran à mots ou le CTA ; ils restent pendant les demi-écrans,
  les gabarits sur la caméra et les gabarits en plein écran (en haut). Pas de crochets sur un plan filmé en plus.

## Vidéo YouTube (`format.json` dans le dossier)
Même police et même arrivée, mais en bas et centrés : Inter 56 px dans un bloc de 1400 px, posé à 96 px du bord bas
(`sousTitres.bas` : le bloc se pose par le bas, une ligne ou deux), clé `youtube` de `style.json`. Une demande pour la
vidéo passe par-dessus comme d'habitude.

## Le style de cette vidéo (`style-video.json`)
Ce style est le défaut. Une demande pour **cette vidéo** s'écrit dans `<nom>-montage/style-video.json`, clé `style`
(mêmes noms que `animations-yoan/moteur/style/style.json`, seules les valeurs qui changent), puis `preparer` et l'aperçu.
Sans ce fichier, rien ne change. Exemple (« les mots un par un, et mets ce mot en doré avec les crochets ») :
```json
{ "pourquoi": "30/11, ses mots : « fais arriver les mots un par un, et le mot important en doré avec les crochets »",
  "style": { "sousTitres": { "entree": { "mode": "mot" }, "crochets": { "afficher": true } } } }
```
Ce qui se règle sous `sousTitres` :
- **Arrivée des mots** `entree` : `flou` (px, 0 ; 14 dans l'ancien style), `duree` (s, 0,06 ; 0 = d'un coup), `avance`
  (s avant la voix, 0,04), `courbe` (`power2.out`), `montee` (px de montée, 0), `echelle` (taille de départ, 1 ; 0,9 =
  grossit en entrant), `mode` (`groupe`, le défaut : tout le groupe arrive d'un coup sur son premier mot ; `mot` :
  chaque mot sur sa voix).
  L'accent fort garde son entrée.
- **Police** : `police` = une clé de `polices` ; une autre police s'ajoute dans la même clé `style` :
  `"polices": {"videoPolice": {"fichier": "<chemin complet .ttf ou .otf>", "famille": "<nom>", "poids": 400}}`.
  Ses mesures (largeur des lignes, crochets sur l'encre) sont faites seules. Polices déjà là : `interSousTitres` (le
  défaut, Inter 800), `satoshi`, `anton`, `inter`, `jetbrains`, `plex`. Une police qu'il nomme et qui n'est pas sur son Mac : si elle est libre, tu la télécharges toi-même
  (`$SK/animations-yoan/scripts/chercher.py police-web "<nom>" --prendre <dossier>-montage/polices`), sans la lui
  demander ; jamais une police téléchargée qu'il n'a pas demandée.
- **Couleurs** : `couleur` (le texte, `#F2EEE6`), `couleurDore` (le mot doré, ses crochets et son halo, `#F2B544`).
- **Casse** `casse` : `minuscules` (le défaut), `capitales`, `texte` (comme la transcription, avec ses majuscules).
- **Taille et place** : `taille` (px, 70), `top` (px du haut du bloc, 330), `largeur` (880), `interligne` (1,12).
- **Découpe** : `motsMax` (mots par groupe, 4), `ligneMax` (px d'une ligne, 860 ; le bloc fait 880), `deuxLignes`
  (null : une ligne tant qu'elle tient ; un nombre : deux lignes au-delà de ce nombre de caractères).
- **Crochets** `crochets.afficher` (faux ; vrai quand il les demande).
- **Chiffres** `chiffres` (vrai ; faux pour garder les nombres en lettres). **Mot à commenter** `motCta.dore` (vrai)
  et `motCta.crochets` (vrai).
Garde-fous qui ne bougent pas : sous-titres jamais sur son visage (regarde les moments touchés), rien hors cadre.

## Les groupes
Par défaut le plan les demande en `auto` (format dans `$SK/plan-montage-yoan/references/format.md`) : découpés où la voix
respire, une ligne chacun (deux si elle ne tient pas), avec les dorés et les accents forts du plan s'il y en a. Pour une
coupure précise, le plan peut écrire les groupes à la main (`groupes`), dans n'importe quelle casse : la page les écrit
dans la casse du style (plus besoin de retoucher `text-transform` dans le calque). Les textes viennent de la transcription : une faute d'orthographe se corrige
dans `words.cut.json` (le mot, pas le propos), puis on relance.

## Retouches
« Corrige ce mot » : le texte de la transcription, puis `preparer`. « Ce mot doré plutôt que celui-là », « pas d'accent
fort ici » : le plan (`dores`, `forts`), puis `preparer`. Une animation qui change : relance `preparer` (sinon le rendu
garde des sous-titres sous un plein écran).
