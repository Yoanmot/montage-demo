// Objets mystère (Yoan, 30/12/2026 : « imager le propos ») : quand il annonce N choses sans les dire encore (« y a deux
// choses à lui donner »), N coffres fermés arrivent sur son torse, l'un après l'autre, numérotés ; ils flottent à peine.
// Sur le mot qui donne l'enjeu (« la deuxième change vraiment tout »), le coffre visé tremble, une lumière dorée filtre
// sous son couvercle et son halo grandit, pendant que les autres s'effacent un peu : on donne envie de voir la suite sans
// rien révéler (le couvercle ne s'ouvre jamais). Dessin original aux couleurs du style (bois sombre du fond, ferrures et
// serrure dorées), aucun visuel sous droits.
import { S, f3, RGB_D } from '../commun.mjs';

// o = {
//   n = 2                  nombre d'objets (2 à 5)
//   entrees: [t, ...]      instant d'arrivée de chacun (s, dans le calque) ; sinon entree + i x pas
//   entree, pas = 0.18     (si pas d'entrees)
//   accent?: { i, t }      l'objet mis en avant (index à partir de 0) et l'instant (le mot appuyé)
//   etiquettes?            textes sous les objets (défaut « 1 », « 2 »... ; [] pour aucun)
//   cx = 540, cy = 1290    centre de la rangée (torse : sous le menton, sous-titres en haut)
//   taille?                largeur d'un objet (défaut : 260 px pour 2, ramené pour tenir dans 860 px)
//   sortie?, fin
// }
export function objetsMystere(p, o) {
  const n = Math.max(2, Math.min(5, o.n ?? (o.entrees?.length ?? 2)));
  const gap = 56, T = Math.round(o.taille ?? Math.min(260, (860 - gap * (n - 1)) / n)), H = Math.round(T * 0.85);
  const cx = o.cx ?? 540, cy = o.cy ?? 1290, total = n * T + (n - 1) * gap, x0 = cx - total / 2;
  const entrees = o.entrees ?? Array.from({ length: n }, (_, i) => o.entree + i * (o.pas ?? 0.18));
  const etiq = o.etiquettes ?? Array.from({ length: n }, (_, i) => String(i + 1));
  const fin = o.fin ?? (o.sortie ?? entrees[n - 1] + 3) + 0.2;
  const D = S.dore, F = S.fondFS;
  const css = `
.${p}o{position:absolute;width:${T}px;height:${H}px;opacity:0;z-index:35;transform-origin:50% 100%;}
.${p}fl{position:absolute;inset:0;}
.${p}ha{position:absolute;left:${-T * 0.45}px;top:${-H * 0.55}px;width:${T * 1.9}px;height:${H * 2.1}px;border-radius:50%;opacity:0.35;
  background:radial-gradient(circle,rgba(${RGB_D},0.42) 0%,rgba(${RGB_D},0.14) 40%,rgba(${RGB_D},0) 70%);}
.${p}om{position:absolute;left:${T * 0.08}px;top:${H * 0.93}px;width:${T * 0.84}px;height:${H * 0.12}px;border-radius:50%;
  background:radial-gradient(ellipse,rgba(0,0,0,0.55),rgba(0,0,0,0) 70%);}
.${p}sv{position:absolute;left:0;top:0;width:${T}px;height:${H}px;overflow:visible;filter:drop-shadow(0 14px 26px rgba(0,0,0,0.45));}
.${p}ra{opacity:0;}
.${p}et{position:absolute;left:0;width:${T}px;top:${H + 18}px;text-align:center;font-family:'JetBrains Mono';font-weight:500;font-size:${Math.round(T * 0.12)}px;
  letter-spacing:0.14em;color:${S.creme};text-shadow:0 2px 12px rgba(0,0,0,0.6);}`;
  // un coffre : couvercle bombé, caisse, deux ferrures, serrure avec trou ; la fente du couvercle peut s'allumer
  const coffre = (i) => `<svg class="${p}sv" viewBox="0 0 200 170" preserveAspectRatio="xMidYMid meet">
<defs><linearGradient id="${p}b${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1f0f"/><stop offset="1" stop-color="${F}"/></linearGradient>
<linearGradient id="${p}c${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3219"/><stop offset="1" stop-color="#2b170b"/></linearGradient>
<linearGradient id="${p}d${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD98A"/><stop offset="0.5" stop-color="${D}"/><stop offset="1" stop-color="#B9802A"/></linearGradient>
<radialGradient id="${p}r${i}" cx="0.5" cy="1" r="0.9"><stop offset="0" stop-color="${D}" stop-opacity="0.9"/><stop offset="1" stop-color="${D}" stop-opacity="0"/></radialGradient></defs>
<g class="${p}ra" id="${p}ra${i}"><path d="M30 74 L-10 -30 L210 -30 L170 74 Z" fill="url(#${p}r${i})"/></g>
<rect x="12" y="74" width="176" height="86" rx="12" fill="url(#${p}b${i})" stroke="url(#${p}d${i})" stroke-width="4"/>
<path d="M12 78 L12 54 Q12 16 100 16 Q188 16 188 54 L188 78 Z" fill="url(#${p}c${i})" stroke="url(#${p}d${i})" stroke-width="4" stroke-linejoin="round"/>
<path d="M30 40 Q100 22 170 40" fill="none" stroke="rgba(255,236,200,0.18)" stroke-width="5" stroke-linecap="round"/>
<rect x="40" y="20" width="12" height="140" rx="3" fill="url(#${p}d${i})" opacity="0.92"/><rect x="148" y="20" width="12" height="140" rx="3" fill="url(#${p}d${i})" opacity="0.92"/>
<line id="${p}fe${i}" x1="14" y1="76" x2="186" y2="76" stroke="#FFE3A3" stroke-width="3" opacity="0"/>
<rect x="80" y="60" width="40" height="48" rx="8" fill="url(#${p}d${i})" stroke="#8A5A1C" stroke-width="2"/>
<circle cx="100" cy="80" r="7" fill="${F}"/><path d="M96 82 L104 82 L102 96 L98 96 Z" fill="${F}"/>
</svg>`;
  let html = '';
  for (let i = 0; i < n; i++) {
    const x = Math.round(x0 + i * (T + gap));
    html += `  <div class="${p}o" id="${p}o${i}" style="left:${x}px;top:${Math.round(cy - H / 2)}px"><div class="${p}ha" id="${p}ha${i}"></div><div class="${p}om"></div>`
      + `<div class="${p}fl" id="${p}fl${i}">${coffre(i)}</div>${etiq[i] ? `<div class="${p}et">${etiq[i]}</div>` : ''}</div>\n`;
  }
  let js = '';
  for (let i = 0; i < n; i++) {
    // arrivée : depuis un flou, petit rebond (un objet qui se pose), puis un flottement lent et décalé
    js += `tl.fromTo('#${p}o${i}', { opacity: 0, y: 40, scale: 0.7, filter: 'blur(${S.objet.flou}px)' }, { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 0.42, ease: 'back.out(1.7)', immediateRender: true }, ${f3(entrees[i])});\n`;
    const t0 = entrees[i] + 0.42, d = Math.max(0.1, fin - t0);
    js += `tl.fromTo('#${p}fl${i}', { y: 0 }, { y: -7, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: ${Math.ceil(d / 0.9)}, immediateRender: false }, ${f3(t0 + i * 0.3)});\n`;
  }
  const A = o.accent;
  if (A && A.i >= 0 && A.i < n) {
    const t = A.t, k = A.i;
    for (let i = 0; i < n; i++) if (i !== k) js += `tl.to('#${p}o${i}', { opacity: 0.5, filter: 'blur(1.5px)', duration: 0.3, ease: 'power2.out' }, ${f3(t)});\n`;
    js += `tl.to('#${p}ha${k}', { opacity: 1, scale: 1.25, duration: 0.35, ease: 'power2.out' }, ${f3(t)});\n`;
    js += `tl.to('#${p}fe${k}', { opacity: 1, duration: 0.2, ease: 'power2.out' }, ${f3(t + 0.08)});\n`;
    js += `tl.to('#${p}ra${k}', { opacity: 0.85, duration: 0.35, ease: 'power2.out' }, ${f3(t + 0.1)});\n`;
    // tremblement : le coffre veut s'ouvrir (trois secousses qui s'amortissent), puis un léger grossissement
    [[-6, 0], [6, 0.07], [-4, 0.14], [3, 0.21], [0, 0.28]].forEach(([r, dt]) => {
      js += `tl.to('#${p}o${k}', { rotation: ${r}, duration: 0.07, ease: 'sine.inOut' }, ${f3(t + dt)});\n`;
    });
    js += `tl.to('#${p}o${k}', { scale: 1.1, duration: 0.3, ease: 'back.out(2)' }, ${f3(t + 0.3)});\n`;
  }
  if (o.sortie !== undefined) js += `tl.to('.${p}o', { opacity: 0, filter: 'blur(10px)', duration: 0.14, ease: 'power1.in' }, ${f3(o.sortie)});\n`;
  return { css, html, js };
}
