---
name: multicam
description: >-
  Brique du monteur de Yoan (@ia.yoan). Un tournage filmé par plusieurs appareils en même temps : ses enregistrements
  d'écran du Mac (l'écran dans ecran/ et sa webcam dans face/, mêmes durée et horodatage, le bon son), et parfois une
  caméra en plus (meilleure image, mauvais son). Retrouve d'où vient chaque morceau gardé de la vidéo du montage, cale
  chaque caméra par le son, puis fabrique les plans demandés (caméra, webcam recadrée, écran avec son visage, écran
  accéléré), calés à l'image sur les coupes, et les pose en entrées de b-roll.json que l'aperçu et le rendu lisent déjà.
  16:9 et 9:16. Utiliser dès qu'un contenu a des enregistrements d'écran ou une deuxième caméra, après les coupes.
---

# Le multicam

Si tu parles à Yoan : français, tutoiement, jamais de commande, de fichier ni de jargon (« ta caméra », « ton écran »,
« je cale tes caméras », « je choisis le bon plan à chaque instant »).

## Ce qu'elle sait
- **D'où vient chaque instant** de la vidéo du montage (une webcam, ou l'assemblage de plusieurs : `<slug>-coupe-assemble.mov`),
  par le son (copie exacte du son du rush), jointures à l'image près.
- **Les jumeaux** : chaque webcam et son enregistrement d'écran (durée à 0,25 s, horodatage du nom à 20 s, son contrôlé :
  une image d'écart est mesurée et gardée).
- **Les caméras** : chaque autre vidéo du contenu (dans `face/` ou `b-roll/`, définition différente de la webcam) est
  calée sur la webcam qu'elle a filmée en même temps : premier calage sur l'enveloppe du son, puis 3 à 8 passages
  mesurés seuls (GCC-PHAT de la brique ecran-partage) qui doivent donner le même décalage à 40 ms près, dérive
  d'horloge comprise sur les longs fichiers. Une caméra filmée à un autre moment : « sur aucune webcam ».
- **Le son de la vidéo reste toujours celui de la vidéo du montage** (le micro du Mac) : les plans sont muets.

## Les commandes
`MC` = `<dossier de ce skill>/scripts/multicam.py`, lancé avec `STUDIO_CLIENT=yoan /usr/bin/python3 "$MC" ...`, timeout
600000 ms (une vidéo de 10 min : environ 1 min 30 pour l'analyse, de 5 à 15 min pour fabriquer tous les plans la
première fois ; ensuite, seuls les plans changés sont refaits).

1. `analyser "<nom>-montage"` : après les coupes (et après chaque nouvelle compilation des coupes). Écrit
   `multicam.json` et `texte-multicam.md` : le texte de la vidéo coupée, morceau par morceau, avec son début, `[caméra]`
   si une caméra filme tout le morceau, `[écran]` si son écran a été enregistré, puis les mots avec leurs numéros (ceux
   de `b-roll.json`). Lis-le en entier avant de choisir les plans.
2. Écris `<nom>-montage/multicam-plans.json` :
   ```json
   { "plans": [
     { "type": "camera", "de": 0, "a": 24 },
     { "type": "webcam", "de": 25, "a": 49 },
     { "type": "ecran", "de": 50, "a": 73, "mise_en_page": "auto", "cote_visage": "gauche" },
     { "type": "ecran", "de": 74, "a": 87, "mise_en_page": "cote" },
     { "type": "ecran-accelere", "de": 286, "a": 322 },
     { "type": "ecran-accelere", "de": 371, "a": 411, "ecran": "20261206-163548-obpp.mov", "depart": 150, "jusqua": 240 }
   ] }
   ```
   - `de`, `a` : numéros du premier et du dernier mot (comme `b-roll.json`). Pose les bornes sur des débuts et fins de
     morceaux (une ligne de `texte-multicam.md`) : le plan part et finit alors exactement sur une coupe.
   - `camera` : la caméra plein cadre (en 9:16, recadrée sur son visage). Refusé si elle ne filme pas tout le passage.
   - `webcam` : sa webcam recadrée plus serrée sur son visage (`serre`, 1,15 par défaut) : un autre cadrage que la vidéo
     du montage.
   - `ecran` : son écran avec son visage. `visage` : `auto` (la caméra si elle filme le moment ET qu'on y voit son
     visage de face, sinon la webcam), `camera`, `webcam`, `aucun`. En 16:9, `mise_en_page` : `coin` (l'écran plein
     cadre, son visage en rond dans le coin le plus calme, `coin` pour l'imposer : `bas-droite`...), `cote` (l'écran un
     peu réduit, son visage en rond dans la colonne libre, `cote_visage` `droite` ou `gauche`), `auto` (coin seulement
     si un coin est vide, sinon côté : jamais son visage sur une zone utile). En 9:16 : la mise en page de l'écran
     partagé (son visage en haut, son écran en bas).
   - `ecran-accelere` : son écran seul, accéléré. Par défaut, ce qu'il a fait pendant le passage, coupes comprises
     (jusqu'au morceau gardé suivant du même enregistrement) ; sinon `ecran` (nom du fichier), `depart` et `jusqua`
     (secondes de l'enregistrement d'écran). Vitesse de 0,5 à 12.
3. `plans "<nom>-montage"` : fabrique chaque plan dans `<nom>-montage/multicam/` (en cache : un plan déjà fait n'est
   pas refait), réécrit les entrées `multicam` de `b-roll.json` (tes autres plans filmés y restent), contrôle que la
   brique b-roll les pose exactement sur les mêmes images, puis lance la vérification. Ensuite, comme d'habitude :
   `b-roll.py preparer`, puis l'aperçu.
4. `verifier "<nom>-montage" [--max 8]` : ce qu'on voit à chaque instant (type, source, durée), puis `TROU` (la vidéo
   du montage seule plus de 8 s) et `LONG` (un même plan plus de 8,6 s). Corrige le plan jusqu'à zéro trou ; un `LONG`
   se coupe en deux plans d'angle ou de mise en page différents.
5. `image "<nom>-montage" <s> <sortie.png>` : l'image du plan posé à cet instant (sinon de la vidéo du montage).

## Choisir les plans (le monteur décide, la brique fabrique)
- La caméra dès qu'elle filme le moment (meilleure image), sauf quand il montre ou fait quelque chose à l'écran.
- Son écran avec son visage dès qu'il parle de ce qu'il fait à l'écran ou le montre ; l'écran n'apparaît jamais sans son
  visage, sauf accéléré.
- L'écran accéléré quand il travaille (il tape, il attend un résultat, il fait défiler).
- La webcam recadrée en dernier recours ; la vidéo du montage (webcam large) reste visible sur ses zooms (un zoom se
  pose sur elle : un plan par-dessus le cacherait).
- Jamais plus de ~8 s sur le même plan : alterne les angles, ou la mise en page de l'écran (`coin` / `cote`, visage à
  gauche puis à droite).

## Les refus et quoi faire
| Message | Ce que ça veut dire |
|---|---|
| `SOURCE_INTROUVABLE` | un morceau de la vidéo du montage ne vient d'aucun rush du contenu (rushs déplacés ?) |
| `CAMERA_ABSENTE` | la caméra ne filme pas tout le passage : un passage plus court, ou `ecran` / `webcam` |
| `ECRAN_ABSENT` | pas d'enregistrement d'écran pour ce moment |
| `VITESSE_HORS` | l'écran accéléré irait trop vite ou trop lentement : donne `depart` et `jusqua` |
| `PLANS_CHEVAUCHENT` | deux plans se recouvrent : fais finir le premier un mot plus tôt |
| `RUSHS_CHANGES` | un rush a changé depuis l'analyse : relance `analyser` |
| `DÉLAI_DÉPASSÉ`, `FFMPEG_RATÉ`, `PLAN_FAUX` | une fabrication a échoué (le message dit laquelle) : rien n'est posé à moitié |

Chaque appel à ffmpeg a une limite de temps (2 min plus 12 s par seconde de plan) : jamais de commande figée, une
erreur claire à la place. Aucune entrée en boucle infinie (les ronds du visage sont des images lues une fois).

## Ce qu'elle ne fait pas
- Elle ne touche ni aux coupes, ni à la vidéo du montage, ni au son.
- Elle n'invente aucun plan : tout vient des rushs du contenu.
- Les zooms, sous-titres, animations et sons restent ceux du plan de montage (les plans passent sous les animations et
  les sous-titres, au-dessus de la vidéo du montage, comme tout plan filmé en plus).

## Dépendances
Python 3 du Mac avec numpy, Pillow, pyobjc (Vision, Quartz) ; ffmpeg et ffprobe ; les briques voisines `b-roll`
(calage), `ecran-partage` (visage, corrélation du son), `rendu` (format, étalonnage du style, conversion HDR).
