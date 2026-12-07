---
name: ecran-partage
description: >-
  Brique du monteur de Yoan (@ia.yoan). Le format écran partagé : sa caméra en haut, son écran en bas (une mindmap
  qu'il parcourt en parlant), filmés séparément en même temps (d'habitude la webcam du Mac et l'écran dans le même
  enregistreur, une piste par source ; parfois l'iPhone avec son micro). Cale les deux (même horodatage, sinon par le
  son), choisit le cadre de chaque moitié et écrit ecran-partage.json ; la
  brique rendu compose ensuite l'image dans l'aperçu, la planche et le rendu final, depuis les deux originaux, avant
  les coupes. Utiliser quand un contenu a un enregistrement d'écran (dossier ecran/) ou que le studio dit « écran
  partagé », juste après les coupes et avant le plan.
---

# L'écran partagé

Si tu parles à Yoan : français, tutoiement, jamais de commande, de fichier ni de jargon (« ton écran », « ta caméra »,
« je cale les deux vidéos »).

## La commande
```
STUDIO_CLIENT=yoan /usr/bin/python3 "<dossier de ce skill>/scripts/ecran_partage.py" preparer "<nom>-montage" "<enregistrement d'écran>"
```
Après `couper-silences` (transcription et coupes faites sur la vidéo de la caméra : c'est elle la vidéo du montage, son
son est celui de la vidéo), avant le plan. Une dizaine de secondes. Elle écrit `<nom>-montage/ecran-partage.json` et
ne fabrique rien. Dès que ce fichier existe, toutes les briques travaillent sur l'image composée :
- **rendu** (aperçu, planche, rendu final) compose en 1080 x 1920 (en 1920 x 1080 pour une vidéo YouTube : voir plus
  bas) : la caméra recadrée sur son visage dans la moitié
  haute (cadre fixe 9:8, cheveux vers y 350 ; une webcam en largeur est prise sur toute sa hauteur, jamais agrandie
  plus de 1,25 fois), l'écran dans la moitié basse : par défaut recadré sur la zone de sa mindmap (le tableau blanc,
  trouvé sur plusieurs images ; un enregistrement de tout l'écran ou d'une fenêtre avec sa barre d'outils), puis rempli
  s'il a presque le rapport de la moitié, sinon ajusté entier sur un fond de la couleur de ses bords ; jamais déformé.
  Pas de tableau blanc trouvé : l'écran entier, comme avant. L'étalonnage du
  style ne touche que la caméra. Le son est celui de la caméra. Les coupes sont posées après la composition : chaque
  coupe coupe les deux moitiés au même instant ;
- **animations-yoan** mesure sa tête sur l'image composée (titre du hook derrière elle, CTA au-dessus), place les
  sous-titres et l'accent fort sur la jointure (y 882) et le hook secondaire au milieu (y 960) ; ces réglages du format
  passent sous ceux de `style-video.json`, qui gardent le dernier mot ;
- **le plan** (`yoan.py valider`) n'exige plus de cacher les coupes, refuse les zooms (ils recadreraient aussi l'écran)
  et les demi-écrans (la moitié basse est déjà son écran) ; `yoan.py zooms` répond `ÉCRAN_PARTAGÉ` (pas de zoom, pas
  de dézoom d'ouverture : le hook garde son cadre fixe).

## La synchro
**Même enregistreur** (« 2026-11-23 14-30-05 cam.mov » et « 2026-11-23 14-30-05 screen.mov », même horodatage) : partis
du même instant, calés d'office. Le son contrôle quand les deux pistes ont du son (il doit trouver 0 ; un écart de plus
d'une image est averti, et le son l'emporte) ; pistes muettes : l'horodatage suffit (`même horodatage ... ; le son n'a
pas pu le contrôler`). Mais une caméra sans son ne se monte pas (ni coupes ni sous-titres) : dis-lui que sa caméra n'a
pas de son et qu'il faut ajouter son micro à l'enregistrement de sa caméra dans son enregistreur.

**Sinon** (iPhone et un enregistrement d'écran) : les deux pistes son (micro de l'iPhone, micro du Mac) sont comparées sur toute leur longueur (corrélation pondérée,
décalage cherché dans ±2 min), puis sur 2 à 5 passages de 12 s pris séparément : le calage n'est accepté que si le pic
est au moins 3 fois au-dessus des autres et que les passages donnent le même décalage à 40 ms près. Un clap des mains
au début aide, il n'est pas obligatoire. Sortie : `PRÊT écran partagé : l'écran commence +2.583 s par rapport à la
caméra, sûr à ... ms près (n/n passages d'accord)`.

## Les refus (code 3) et quoi dire
| Message | Ce que tu lui dis |
|---|---|
| `SYNCHRO_IMPOSSIBLE` (une vidéo sans son, piste muette, pas assez de temps en commun) | la phrase du message, sans le code |
| `SYNCHRO_INCERTAINE` | « Je n'arrive pas à caler ton écran sur ta vidéo par le son : c'est bien l'enregistrement de ce tournage, avec le micro du Mac allumé ? » |
Jamais de montage sur un calage refusé. Si Yoan donne lui-même le décalage (« l'écran a démarré 3 secondes avant »),
`--decalage 3` le pose sans mesure (secondes de l'écran pour la première image de la caméra).

Avertissements (le montage continue) : visage introuvable (cadre centré : regarde la planche), écran plus court que
la caméra (sa dernière image reste figée : dis-le-lui si un passage gardé tombe après), écran commencé après la caméra.

## Regarder
`ecran_partage.py image "<nom>-montage" <instant en s de la vidéo de la caméra> <sortie.png>` : une image composée,
sans coupes ni animations. La planche du rendu montre la vidéo composée avec tout le reste.

## Caméra en bas, écran en haut
Quand il le demande (« la cam en bas et le screen en haut », ou le montage simple : `yoan.py simple` le pose seul) :
`preparer ... --camera bas` (au premier calage), ou sur un écran partagé déjà calé :
```
STUDIO_CLIENT=yoan /usr/bin/python3 "<dossier de ce skill>/scripts/ecran_partage.py" disposition "<nom>-montage" bas
```
(`haut` pour revenir ; la synchro et les cadres ne bougent pas). `ecran-partage.json` note `camera_position`. L'aperçu,
la planche, le rendu final et la mesure de la tête composent l'écran en haut et la caméra en bas : plus aucun lanceur à
écrire. Les sous-titres se posent en haut de sa caméra, au-dessus de sa tête (y 995, rendu validé de « Ce coach allait
embaucher quelqu'un »), le hook secondaire sur la jointure. Après un changement : animations, sous-titres, aperçu.

## Vidéo YouTube (format.json : 1920 x 1080)
Rien n'est refusé : la même synchro et les mêmes cadres, une autre composition, que le rendu, l'aperçu, la planche et la
mesure de la tête suivent seuls. Son écran prend tout le cadre (la zone de sa mindmap si elle est trouvée ; recadré au
centre s'il perd au plus 12 %, sinon ajusté entier sur un fond de la couleur de ses bords ; jamais déformé). Sa caméra,
recadrée sur son visage (le même cadre qu'en vertical, ramené au rapport de la vignette), se pose en vignette 9:8 à coins
arrondis (432 x 384, à 40 px des bords), bordure crème discrète et ombre douce. Le coin est choisi là où son écran est
le plus vide (5 images de l'enregistrement), les coins du haut d'abord à détail presque égal ; il est noté dans
`ecran-partage.json` (`camera_coin`), au `preparer` si `format.json` existe déjà, sinon par `format.py youtube`.
L'étalonnage ne touche que la vignette ; les coupes coupent l'écran et la vignette au même instant. Sous-titres en bas
comme le reste du YouTube (ombre plus large, lisible sur un écran clair) ; une vignette dans un coin du bas les resserre
de son côté. Géométrie : clé `youtube.ecranPartage` du style de Yoan (`animations-yoan/moteur/style/style.json`).
Changer de coin (« mets ma tête en bas à gauche ») :
```
STUDIO_CLIENT=yoan /usr/bin/python3 "<dossier de ce skill>/scripts/ecran_partage.py" disposition "<nom>-montage" bas-gauche
```
(`haut-gauche`, `haut-droite`, `bas-gauche`, `bas-droite`, ou `auto` pour rechoisir le coin le plus vide), puis
animations, sous-titres et aperçu.

## Retouches
« Recadre-moi plus haut / plus serré » : le cadre de la caméra est dans `ecran-partage.json` (`camera` : x, y,
largeur, hauteur en px de la vidéo de la caméra, rapport 9:8). Change-le à la main, puis refais les animations (la
tête a bougé), les sous-titres et l'aperçu. Un autre enregistrement d'écran : relance `preparer` avec lui.
