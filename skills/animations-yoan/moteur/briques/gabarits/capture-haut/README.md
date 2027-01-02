# capture-haut (2027-01-02, contenu d'un demi-écran)

La capture en haut, son visage en bas, jamais une capture en plein écran qui le fait disparaître (audit @growwithmath,
décision de Yoan du 2027-01-02). Se pose dans un `demi_ecran` : le fond descend sur la moitié haute et pousse le visage
vers le bas ; la capture, entière (jamais recadrée) et aussi grande que la boîte le permet, bord blanc 6 px, coins 22 px,
ombre, sans étalonnage pour rester lisible sur un téléphone. Elle descend avec le fond.

`captureHaut(p, { image, x: 90, y: 500, w: 900, h: 500, entree?, bord: 6, rayon: 22 })`

Dans le plan : `{"type": "demi_ecran", "de": ancre, "a": ancre, "contenu": {"gabarit": "capture-haut", "params":
{"image": "animations/images/capture.png"}}, "sortie": "remonte"}`. L'image est relative au dossier du plan ; une
capture qui ne se lit pas en 2 s sur un téléphone (un paragraphe entier) se recadre avant sur la ligne ou le chiffre qui
compte.
