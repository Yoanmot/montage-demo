// Capture en haut, visage en bas (décision de Yoan du 2027-01-02, audit @growwithmath : « le visage reste à l'écran, le
// graphique vient au-dessus ») : contenu d'un demi_ecran. Le fond descend sur la moitié haute et pousse son visage vers le
// bas (geste demi-écran) ; la capture est posée dans la moitié haute, entière (jamais recadrée), aussi grande que la place
// le permet, bord blanc et ombre, sans étalonnage (elle doit se lire sur un téléphone). Elle descend avec le fond.
// o = { image (copiée dans le calque), x = 90, y = 500, w = 900, h = 500 (la boîte : contenu du demi-écran, y 500 à 1000),
//       entree? (s, dans le calque : sinon là dès la descente du fond), bord = 6, rayon = 22 }
import { f3 } from '../commun.mjs';

export function captureHaut(p, o) {
  const x = o.x ?? 90, y = o.y ?? 500, w = o.w ?? 900, h = o.h ?? 500, bord = o.bord ?? 6, rayon = o.rayon ?? 22;
  const img = `cap-${p}${o.image.slice(o.image.lastIndexOf('.'))}`;
  const css = `
#${p}bx{position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;z-index:20;}
#${p}im{max-width:${w - 2 * bord}px;max-height:${h - 2 * bord}px;display:block;border:${bord}px solid #FFFFFF;border-radius:${rayon}px;
  box-shadow:0 18px 44px rgba(0,0,0,0.5);background:#FFFFFF;}`;
  const html = `  <div id="${p}bx"><img id="${p}im" src="${img}"></div>\n`;
  let js = '';
  if (o.entree != null) js += `tl.fromTo('#${p}bx', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.18, ease: 'power2.out', immediateRender: true }, ${f3(o.entree)});\n`;
  return { css, html, js, fichiers: [[o.image, img]], box: { x, y, w, h } };
}
