---
name: versions
description: >-
  Brique du monteur de Yoan pour le test d'accroches (versions d'essai). Repère dans le montage les accroches, le corps
  et les deux fins, compose un dossier de montage complet par version (accroche + corps + fin) et fait fabriquer chaque
  version entière, d'un seul encodage depuis la vidéo d'origine. Utiliser quand le premier message du montage cite des
  versions d'essai (versions-brief.json avec des versions).
---

# Les versions d'essai

Si tu parles à Yoan : français, tutoiement, jamais de commande, de fichier ni de nom de version technique (« la version
avec l'accroche 3 », pas « v3 »).

## Le principe
Tu montes **un seul montage** (le maître, `<nom>-montage/`) comme d'habitude, mais il garde **toutes les parties à la
suite, dans l'ordre du tournage** : accroche 1, corps, accroches 2 à 5, fin essai, fin normale. Rien n'est coupé comme
une reprise : une accroche redite est une partie, pas une erreur. Le script découpe ce maître en versions :
- `v1` à `v5` : l'accroche n + le corps + la fin essai (« abonne-toi ») ;
- `n1` à `n5` : l'accroche n + le corps + la fin normale (le reel normal ; `n1` par défaut, la gagnante après le test).

Chaque version est un dossier de montage complet (`versions/<id>/`), rendu entier par `rendu.py` depuis la vidéo
d'origine : ce qui est fabriqué est exactement ce qui partira. Le corps n'est monté qu'une fois ; une correction dans une
accroche ne refait que ses versions, une correction dans le corps les refait toutes (empreinte par partie).

## Les commandes (`$SK/versions/scripts/versions.py`, Python 3 du système)
```
python3 versions.py reperer  "<nom>-montage" --brief "<dossier face>/versions-brief.json"
python3 versions.py verifier "<nom>-montage"
python3 versions.py composer "<nom>-montage"
python3 versions.py etat     "<nom>-montage" --format json
python3 versions.py apercus  "<nom>-montage"      # rattrapage des aperçus par version (le studio le lance lui-même)
```
- `reperer` : après les coupes, cherche chaque partie dans le texte coupé (`words.cut.json`) et écrit ses images.
  `PARTIE a1 images=0-96 score=0.91` par partie, puis `OK parties=8 manquantes=a4,a5`. Bloque : `BLOQUE MOINS_DE_3`
  (moins de trois accroches dans le texte coupé), `BLOQUE FIN_MANQUANTE` (une des deux fins), `BLOQUE CORPS_INTROUVABLE`.
  Un blocage après tes coupes veut presque toujours dire qu'une accroche ou une fin a été coupée comme une reprise :
  rends-la (cuts.json), recompile, relance `reperer` jusqu'au vert.
  `--images a1=0-73,corps=73-510,...` pose les parties à la main (format sans voix : le texte ne dit rien).
- `verifier` : aucun élément ne traverse une frontière de partie (calque, zoom, plan filmé, son qui part dans une partie
  et sonne plus de 0,5 s dans la suivante, passage d'effet de voix). `BLOQUE CHEVAUCHE <fichier> <élément> a1/corps` :
  pose cet élément dans une seule partie. `BLOQUE OUVERTURE` : en versions, pas de dézoom d'ouverture (chaque accroche
  ouvre sur un zoom ordinaire, `yoan.py zooms` le pose ainsi). `BLOQUE FILTRE` : filtre.txt retouché à la main.
- `composer` : `verifier`, puis écrit les dossiers des versions possibles (+ `n1`) et leurs empreintes, puis l'aperçu de
  chaque version (`versions/<id>/apercu/`, tiré de l'aperçu du maître : à lancer après `apercu.py`).
  `COMPOSEE v2 empreinte=... changee=oui` par version, `APERCU v2 fait` (ou `deja`), puis `OK composees=6 changees=1`.
  `AVERTISSEMENT APERCU v2 ...` : cet aperçu n'a pas pu se faire (le vert reste : la fabrication n'en dépend pas).
  Une version déjà programmée par le test ne change plus (`BLOQUE PROGRAMMEE v2`) : pour la changer, Yoan annule le test
  dans son studio.

Tu ne lances **jamais** `fabriquer` toi-même : c'est le bouton « Fabrique les essais » du studio qui le fait (une file
en fond, un rendu à la fois, essais d'abord). Pour mémoire :
```
python3 versions.py fabriquer "<nom>-montage" (--a-refaire | --versions v2,n3) [--fond]
python3 versions.py arreter   "<nom>-montage"
```

## Où va quoi
- `versions/versions.json` : parties, versions, empreintes, état de fabrication (seul écrivain : ce script).
- `versions/<id>/apercu/` : l'aperçu de la version (apercu.json, adresses relatives au maître ; camera-<clé>.mp4 = la
  vidéo légère du maître coupée aux parties de la version, avec le son de la version). Rien de la fabrication n'y touche.
- `versions/v1/` ... : dossiers composés (coupes, mots, calques recalés, `calques` et `sons` = liens vers ceux du maître,
  zooms et plans filmés refaits par leurs briques, musique reposée sur toute la version à la fabrication).
- Vidéos : essais dans `versions/vK/<nom>-vK.mp4` ; versions normales à côté du rush sous le nom habituel
  (`<nom>-monte.mp4` pour `n1`, `-monte-2.mp4`... ensuite).

## Les règles du maître en versions (le plan, `plan-montage-yoan`)
- Un hook par accroche : son `jusqua` tombe dans l'accroche, il part au début de sa partie (le validateur le pose).
- Chaque accroche s'ouvre sur un modèle de la liste fermée (monteur de Yoan, 01/01/2027) : son zoom est celui du modèle
  (plan fixe, ou zoom éclair sur le mot fort), posé par `yoan.py zooms` ; pas d'autre zoom dans une accroche. (Un hook
  sans modèle, d'un ancien montage : un rapprochement au premier mot de son accroche, comme avant.)
- Pas de faisceau sur une frontière de partie (il serait coupé en deux) : la coupe accroche / corps est cachée par la
  sortie du hook, la coupe corps / fin par un zoom ou le CTA.
- Un CTA au plus par fin ; les sous-titres sont coupés aux frontières par la brique sous-titres.
