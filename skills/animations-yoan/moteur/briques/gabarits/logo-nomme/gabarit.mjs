// Logo nommé (Yoan, 30/12/2026 : « imager le propos » ; quand il nomme un outil, une marque, un produit, on voit son logo) :
// le vrai logo (SVG ou PNG net, fichier officiel passé en paramètre, jamais redessiné) dans une tuile de verre sombre du
// style, avec le nom dit à côté, posé sur son torse (les sous-titres sont en haut). Il arrive depuis un flou avec un petit
// rebond, puis bouge à peine (règle de sa mémoire, 06/12 : « un logo posé bouge très peu »), et repart vers un flou.
import { S, f3, RGB_D } from '../commun.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// o = {
//   image                  chemin du logo officiel (SVG ou PNG), copié dans le calque
//   nom?                   le nom tel qu'il le dit (« Nano Banana 3 ») ; sans nom : le logo seul, centré
//   cx = 540, cy = 1300    centre du bloc (torse)
//   taille = 132           côté de la tuile du logo
//   entree, sortie?, fin   instants (s, dans le calque)
//   dore?                  instant où un filet doré passe autour de la tuile (le mot appuyé), facultatif
// }
export function logoNomme(p, o) {
  const T = o.taille ?? 132, cx = o.cx ?? 540, cy = o.cy ?? 1300, fin = o.fin ?? (o.sortie ?? o.entree + 3) + 0.2;
  const ext = o.image.slice(o.image.lastIndexOf('.'));
  const img = `logo-${p}${ext}`;
  const nom = o.nom ? esc(o.nom) : '';
  const css = `
#${p}b{position:absolute;left:${cx}px;top:${cy}px;transform:translate(-50%,-50%);display:flex;align-items:center;gap:${Math.round(T * 0.2)}px;
  opacity:0;z-index:35;white-space:nowrap;}
#${p}fl{display:flex;align-items:center;gap:${Math.round(T * 0.2)}px;}
#${p}t{position:relative;width:${T}px;height:${T}px;border-radius:${Math.round(T * 0.24)}px;background:${S.verreObjet};border:${S.trait}px solid ${S.filet};
  box-shadow:0 18px 44px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;}
#${p}t img{width:${Math.round(T * 0.62)}px;height:${Math.round(T * 0.62)}px;object-fit:contain;}
#${p}h{position:absolute;inset:-3px;border-radius:${Math.round(T * 0.24) + 3}px;border:3px solid ${S.dore};box-shadow:0 0 22px rgba(${RGB_D},0.6);opacity:0;}
#${p}n{font-family:'Inter';font-weight:700;font-size:${Math.round(T * 0.42)}px;letter-spacing:-0.01em;color:${S.creme};
  text-shadow:0 2px 3px rgba(0,0,0,0.55),0 2px 18px rgba(0,0,0,0.6);}`;
  const html = `  <div id="${p}b"><div id="${p}fl"><div id="${p}t"><img src="${img}"><div id="${p}h"></div></div>${nom ? `<div id="${p}n">${nom}</div>` : ''}</div></div>\n`;
  let js = `tl.fromTo('#${p}b', { opacity: 0, y: 30, scale: 0.82, filter: 'blur(${S.objet.flou}px)' }, { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 0.4, ease: 'back.out(1.6)', immediateRender: true }, ${f3(o.entree)});\n`;
  if (nom) js += `tl.fromTo('#${p}n', { opacity: 0, x: -16 }, { opacity: 1, x: 0, duration: 0.3, ease: 'power2.out', immediateRender: true }, ${f3(o.entree + 0.12)});\n`;
  const t0 = o.entree + 0.4, d = Math.max(0.1, fin - t0);
  js += `tl.fromTo('#${p}fl', { rotation: 0, y: 0 }, { rotation: 1.2, y: -3, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: ${Math.ceil(d / 1.4)}, immediateRender: false }, ${f3(t0)});\n`;
  if (o.dore !== undefined) js += `tl.fromTo('#${p}h', { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out', immediateRender: true }, ${f3(o.dore)});\n`;
  if (o.sortie !== undefined) js += `tl.to('#${p}b', { opacity: 0, filter: 'blur(10px)', duration: 0.14, ease: 'power1.in' }, ${f3(o.sortie)});\n`;
  return { css, html, js, fichiers: [[o.image, img]] };
}
