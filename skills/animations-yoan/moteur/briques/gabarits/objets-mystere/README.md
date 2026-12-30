# objets-mystere (2026-12-30, sur la caméra, torse)

Yoan, 30/12 : quand il annonce N choses sans les dire encore (« y a deux choses à lui donner », « trois erreurs »), un
teaser visuel de N objets mystère pour créer la curiosité. N coffres fermés (2 à 5), dessinés aux couleurs du style (bois
sombre du fond #1C0F08, ferrures et serrure dorées #F2B544), numérotés en JetBrains Mono crème, arrivent l'un après
l'autre sur son torse (depuis un flou, petit rebond) et flottent à peine. Sur le mot qui donne l'enjeu (« la deuxième
change vraiment tout »), le coffre visé tremble (trois secousses qui s'amortissent), une lumière dorée filtre sous son
couvercle, son halo grandit et il grossit un peu ; les autres s'effacent à moitié. Le couvercle ne s'ouvre jamais : on
garde la révélation pour la suite. Dessin original, aucun visuel d'un jeu ou d'une marque.

`objetsMystere(p, { n: 2, entrees: [t...] | entree + pas: 0.18, accent?: { i, t }, etiquettes?, cx: 540, cy: 1290, taille?, sortie?, fin })`

- Placement : rangée centrée sur le torse (cy 1290, sous le menton du cadre de repos), 260 px par objet pour 2, ramené pour
  tenir dans 860 px ; les sous-titres restent en haut.
- Dans le plan : `motion`, support `camera`, `de` = l'arrivée du premier, `a` = la coupe qui suit. `accent.i` part de 0
  (le 2e objet = 1).
- Sons : un pop doux par objet qui arrive, un shimmer (ou un bloop doux) sur l'accent.
