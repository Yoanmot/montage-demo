# logo-nomme (2026-12-30, sur la caméra, torse)

Yoan, 30/12 : « imager le propos » ; quand il nomme un outil, une marque, un produit, on voit son logo. Le vrai logo
(fichier officiel SVG ou PNG net, passé en paramètre, jamais redessiné) dans une tuile de verre sombre du style, avec le
nom tel qu'il le dit à côté (Inter 700 crème), posé sur son torse. Arrivée depuis un flou avec un petit rebond, puis il
bouge à peine (sa mémoire, 06/12 : « un logo posé bouge très peu »), sortie vers un flou. Option `dore` : un filet doré
s'allume autour de la tuile sur le mot appuyé.

`logoNomme(p, { image, nom?, cx: 540, cy: 1300, taille: 132, entree, sortie?, dore?, fin })`

- `image` : relative au plan (dossier de montage), ex. `animations/images/nano-banana.svg`, avec sa fiche de source
  (`.source.json` : d'où vient le fichier officiel). Le logo se trouve par `chercher.py logo-web`, sinon sur le site
  officiel de la marque (page brand, press, ou l'icône officielle du produit sur son site).
- Dans le plan : `motion`, support `camera`, `de` = le premier mot du nom - 0,1 s, `a` = la coupe ou la phrase qui suit
  (1,2 s au moins à l'écran).
- Son : un pop doux à l'entrée.
