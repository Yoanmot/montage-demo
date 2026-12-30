---
name: angles
description: >-
  Brique du monteur de Yoan pour les versions d'essai : mesure si les débuts des versions d'un reel d'essai se
  ressemblent trop (même rush, caméra au même endroit) et, si oui, garde une version telle quelle et refait le début
  des autres sous un autre angle de caméra (un angle différent pour chacune), voix d'origine gardée. Utiliser au montage
  d'un reel d'essai, après le repérage des versions et avant leur composition.
---

# Des débuts de versions qui ne se ressemblent pas

Instagram limite un reel d'essai qui ressemble trop à un autre. Quand Yoan tourne toutes ses accroches sans bouger son
trépied, les premières secondes de ses versions montrent le même cadre. Cette brique le mesure et y remédie seule : Yoan
n'a rien à décider.

Si tu parles à Yoan : français, tutoiement, jamais le nom du service, du modèle, d'une commande ou d'un fichier ;
« la version avec l'accroche 3 », pas « v3 ». La ligne `RESUME` est écrite pour lui : tu peux la lui dire telle quelle.

## Quand
Au montage d'un reel d'essai (versions d'essai), **après `versions.py reperer` au vert et avant `versions.py composer`**,
à chaque tour qui touche une accroche (préparation, retouche d'une accroche). Une accroche dont le plan est déjà refait
pour sa coupe actuelle ne se refait pas (rien n'est payé deux fois) ; une accroche recoupée depuis se refait.

```
STUDIO_CLIENT=yoan /usr/bin/python3 "$SK/angles/scripts/angles.py" regenerer "<nom>-montage"
STUDIO_CLIENT=yoan /usr/bin/python3 "$SK/versions/scripts/versions.py" composer "<nom>-montage"
```
Une génération prend une à trois minutes : lance `regenerer` avec un délai de 10 minutes. S'il est coupé avant la fin,
relance-le : une génération déjà demandée est reprise, jamais redemandée.

## Ce qu'il fait
1. **Mesure** les débuts des accroches sur la vidéo d'origine (six images chacune) : le fond derrière Yoan (la personne
   détourée est mise de côté) d'un début à l'autre. Trop semblables = fonds corrélés à 0,97 ou plus ET écart moyen de 8
   niveaux de gris ou moins (vrais cas : même trépied 0,993 à 0,999 et 0,7 à 4,8 ; caméra déplacée 0,65 au plus et 15 au
   moins). Lignes `OUVERTURE`, `PAIRE`, `TROP_SEMBLABLES <groupe> gardee=a1 a_refaire=a2,a4`.
2. **Ignore**, raison dite : le **selfie** (le brief dit « selfie », ou visage grand et caméra qui bouge : Yoan bouge
   lui-même d'une accroche à l'autre), un début **sans visage** (pas une face caméra), un format **pas vertical** ou en
   **écran partagé**.
3. **Garde** tel quel le début de la version avec l'accroche 1 (sinon la première du groupe ; `--garder a3` pour en
   garder une autre) et **refait** celui des autres, chacune sous un angle différent (trois quarts gauche, trois quarts
   droite, plus serré, plus large, un peu d'en haut). Le plan refait a exactement la durée de l'accroche ; la voix reste
   celle de la vidéo d'origine. Un plan refait qui montre encore le même cadre est jeté (plan d'origine gardé).
4. **Refuse sans bloquer** : réglage éteint (`OK eteint`, chez Romain), clé absente, crédit trop bas, plafond de dépense
   du reel atteint, service injoignable. Le montage continue avec les plans d'origine, la ligne `RESUME` le dit.

`composer` pose ensuite chaque plan refait dans les versions qui ouvrent sur cette accroche (essai et normale), et le
rendu le prend à la place des premières images : sous-titres, titre, calques et zooms restent calés (même nombre
d'images), le détourage d'un titre derrière Yoan se refait sur le nouveau plan. L'aperçu de chaque version le montre.
`AVERTISSEMENT ANGLE a2 PERIME` à `composer` : l'accroche a été recoupée depuis, relance `regenerer`.

## Sorties
`RESUME <phrase pour Yoan>` puis `OK refaites=2 deja=0 echecs=0 cout=1.28` (avec `refus=<raison>` si un refus a arrêté
les suivantes). Code 2 (`BLOQUE ...`) seulement pour un maître pas repéré ou un usage faux.

## Où va quoi
- `<nom>-montage/angles/mesure.json` : la dernière mesure (reprise tant que les coupes des accroches ne changent pas).
- `<nom>-montage/angles/angles.json` : plans refaits (angle, fichier, images, coût, signature de l'ouverture), dépense du
  reel, génération en cours, journal. Seul écrivain : `angles.py`.
- `<nom>-montage/angles/a2-<empreinte>.mp4` : le plan refait (30 i/s, 1080 x 1920, voix d'origine).
- `versions/v2/angle.json` : posé par `composer`, lu par le rendu.

## Réglage et clés
`angles_accroches` du fichier client (`studio/clients/<id>.json`) : `modele` (défaut `meta/muse-video-2`, seul modèle
qui change vraiment l'angle au 30/12/2026), `plafond_usd` (par reel, défaut 3), `prix_usd_par_s` (estimation avant
envoi, 0,16 : 0,64 $ pour 4 s, le minimum du modèle), `actif: false` pour l'éteindre. Absent = éteint.
Clé : `<racine>/openrouter.env` (`installation/cles.sh openrouter`). Le plan part au modèle par un lien d'une heure du
stockage en ligne du client (`<racine>/r2.env`), effacé après la génération.
