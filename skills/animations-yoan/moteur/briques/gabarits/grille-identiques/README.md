# grille-identiques (2026-12-30, plein cadre sur la caméra)

Repris tel quel du montage libre du 30/12 (« Avant d'écrire quoi que ce soit »,
`execution/studio-yoan/montage-libre/avant-d-ecrire/work/overlay.html`, plein écran F1), que Yoan a gardé : « grille de
posts identiques qui arrivent, grisée, avec le texte comme tout le monde ». Pour une phrase sur les contenus tous pareils,
génériques, qui sonnent comme tout le monde.

- Son propre fond plein cadre (le dégradé sombre du test, #2b170b, #1C0F08, #140a05, et un grain fin à 7 %), pas le fond
  granuleux des pleins écrans du style.
- Quinze posts identiques (3 x 5, cartes de 304 x 300 px) avec le même texte (« Voici 3 conseils pour trouver plus de
  clients. ») qui arrivent du centre vers les bords (0,07 s de retard par unité de distance au centre, montée expo de
  0,5 s, de 90 % à 100 %).
- Sur la phrase : un voile sombre grise la grille (0,35 s), puis la phrase dite s'écrit mot par mot sur sa voix (chaque mot
  0,04 s avant d'être dit, sans animation, le texte se recentre) : l'amorce en petit et grisée (SF Pro 560, 54 px), la
  chute en grand (SF Pro 720, 98 px).
- Entrée et sortie franches (une coupe), comme l'original.

`grilleIdentiques(p, { entree, sortie?, haut: [[mot, t]...], bas: [[mot, t]...], voile?, post?, y: 800, tailleBas?, tailleHaut?, fin })`

La chute garde 98 px (l'original) tant qu'elle tient dans la zone sûre (880 px) ; plus longue (« comme tout le monde. »), elle
est réduite juste assez (93 px).

Dans le plan : `motion`, support `camera` (le gabarit couvre tout le cadre lui-même, coupes franches comme l'original),
avec `"efface_sous_titres": true` (la phrase est déjà à l'écran). Elle couvre tout le cadre : une coupe qu'elle recouvre ou
sur laquelle elle finit compte comme cachée (`PLEIN_CADRE` du validateur), sans faisceau :
```json
{"type": "motion", "gabarit": "grille-identiques", "support": "camera", "de": "sauf-0.04", "a": "@coupe9",
 "efface_sous_titres": true,
 "params": {"entree": {"@": "sauf-0.04"},
            "haut": [["Il", {"@": "il#3"}], ["sonne", {"@": "sonne"}], ["quand", {"@": "quand"}], ["même", {"@": "même#2"}]],
            "bas": [["comme", {"@": "comme#2"}], ["tout", {"@": "tout#4"}], ["le", {"@": "w145"}], ["monde.", {"@": "monde#2"}]]}}
```
Les mots sont ceux qu'il dit, dans l'ordre (majuscule au premier mot de l'amorce). Sons : un souffle doux à l'entrée de la
grille, rien sur les mots. Police : SF Pro, celle du système du Mac (`/System/Library/Fonts/SFNS.ttf`, copiée dans le
calque au rendu, jamais dans le dépôt).
