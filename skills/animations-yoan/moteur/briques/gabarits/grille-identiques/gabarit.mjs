// Grille de posts identiques (montage libre du 30/12/2026, « Avant d'écrire quoi que ce soit », gardé tel quel par Yoan) :
// plein cadre sur son propre fond (dégradé sombre du test et grain fin), quinze posts identiques en 3 x 5 (« Voici 3
// conseils pour trouver plus de clients. ») qui arrivent du centre vers les bords, puis la grille se grise sous un voile
// et la phrase dite s'écrit par-dessus, mot par mot sur sa voix : une ligne d'amorce discrète (« Il sonne quand même »)
// puis la chute en grand (« comme tout le monde. »). Pour un propos sur les contenus tous pareils, génériques.
// Port fidèle de overlay.html (fonction F1 et bloc « grille de posts identiques ») : mêmes tailles, couleurs, délais et
// courbes ; seule la mécanique change (GSAP au lieu d'un rendu image par image), pour un résultat identique.
// Les posts sont un décor (data-zone-libre : leur texte peut passer sous l'interface d'Instagram, comme dans l'original) ;
// la phrase, elle, reste dans la zone sûre. Entrée et sortie franches (coupe), comme l'original ; la police est SF Pro, celle du système du Mac (copiée dans le calque
// pour le rendu, jamais dans le dépôt).
import { S, f3 } from '../commun.mjs';

const SFNS = '/System/Library/Fonts/SFNS.ttf';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// o = {
//   entree                 instant où la grille apparaît d'un coup (s, dans le calque)
//   sortie?                instant où elle disparaît d'un coup (sinon : fin du calque)
//   haut: [[mot, t], ...]  amorce, mots dits dans l'ordre avec leur instant (s) ; ex. [["Il", 14.25], ["sonne", 14.31]...]
//   bas:  [[mot, t], ...]  la chute en grand ; ex. [["comme", 14.77], ["tout", 14.93], ["le", 15.03], ["monde.", 15.09]]
//   voile?                 instant où la grille se grise (défaut : premier mot de « haut » - 0,1 s)
//   post?                  texte des posts (défaut « Voici 3 conseils pour trouver plus de clients. »)
//   y = 800                haut du bloc de texte (px)
//   tailleBas?, tailleHaut?   corps de la chute (98) et de l'amorce (54), réduits seuls si la phrase dépasse 880 px
//   fin                    durée du calque
// }
export function grilleIdentiques(p, o) {
  const haut = o.haut ?? [], bas = o.bas ?? [];
  const tTexte = [...haut, ...bas].map(([, t]) => t);
  const voile = o.voile ?? (tTexte.length ? Math.min(...tTexte) - 0.1 : o.entree + 0.6);
  const post = esc(o.post ?? 'Voici 3 conseils pour trouver plus de clients.');
  const y = o.y ?? 800, fam = `SFGrille${p}`;
  // la chute tient dans la zone sûre d'Instagram (880 px de large) : 98 px comme l'original, réduite seulement si la phrase
  // est plus longue (largeur mesurée de SF Pro 720 à -0,035 em : 0,47 em par caractère ; amorce 560 : 0,5 em)
  const lg = (mots) => mots.map(([w]) => w).join(' ').length;
  const tB = o.tailleBas ?? Math.min(98, Math.floor(880 / Math.max(1, lg(bas) * 0.47)));
  const tH = o.tailleHaut ?? Math.min(54, Math.floor(880 / Math.max(1, lg(haut) * 0.5)));
  const cr = S.creme.replace('#', ''), rgbC = `${parseInt(cr.slice(0, 2), 16)},${parseInt(cr.slice(2, 4), 16)},${parseInt(cr.slice(4, 6), 16)}`;
  const grain = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='240' height='240' filter='url(%23n)'/></svg>")`;
  const css = `
@font-face{font-family:'${fam}';src:url('sfns-${p}.ttf');font-weight:1 1000;font-style:normal;}
#${p}g{position:absolute;left:0;top:0;width:1080px;height:1920px;opacity:0;z-index:38;overflow:hidden;font-family:'${fam}';color:${S.creme};
  -webkit-font-smoothing:antialiased;background:radial-gradient(120% 70% at 50% 42%,#2b170b 0%,${S.fondFS} 55%,#140a05 100%);}
#${p}g .gr{position:absolute;inset:0;opacity:.07;background-image:${grain};}
#${p}g .po{position:absolute;width:304px;height:300px;border-radius:24px;background:rgba(${rgbC},.06);border:1px solid rgba(${rgbC},.1);box-sizing:border-box;padding:26px;opacity:0;}
#${p}g .av{width:42px;height:42px;border-radius:50%;background:rgba(${rgbC},.18);}
#${p}g .tx{margin-top:22px;font-weight:600;font-size:27px;line-height:1.2;color:rgba(${rgbC},.78);letter-spacing:-.01em;}
#${p}sh{position:absolute;inset:0;opacity:0;background:radial-gradient(70% 40% at 50% 50%,rgba(20,10,5,.92),rgba(20,10,5,.55) 70%,rgba(20,10,5,.2));}
#${p}t{position:absolute;left:60px;width:960px;top:${y}px;text-align:center;}
#${p}a{font-weight:560;font-size:${tH}px;color:rgba(${rgbC},.62);letter-spacing:-.01em;white-space:pre;min-height:1.2em;}
#${p}b{margin-top:18px;font-weight:720;font-size:${tB}px;white-space:pre;line-height:1.02;letter-spacing:-.035em;}
#${p}t span{display:none;}`;
  let posts = '';
  const ordre = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
    const x = 60 + c * (304 + 24), yy = 110 + r * (300 + 24), d = Math.hypot(c - 1, r - 2), id = `${p}p${r}${c}`;
    ordre.push([id, d]);
    posts += `<div class="po" data-zone-libre id="${id}" style="left:${x}px;top:${yy}px"><div style="display:flex;align-items:center;gap:12px"><div class="av"></div><div style="flex:1">`
      + `<div style="height:10px;width:70%;border-radius:5px;background:rgba(${rgbC},.2)"></div><div style="height:8px;width:40%;border-radius:4px;background:rgba(${rgbC},.12);margin-top:8px"></div></div></div>`
      + `<div class="tx">${post}</div><div style="margin-top:16px;height:9px;width:90%;border-radius:5px;background:rgba(${rgbC},.1)"></div>`
      + `<div style="margin-top:9px;height:9px;width:62%;border-radius:5px;background:rgba(${rgbC},.1)"></div></div>`;
  }
  const ligne = (id, mots) => mots.map(([w], i) => `<span id="${id}${i}">${i ? ' ' : ''}${esc(w)}</span>`).join('');
  const html = `  <div id="${p}g"><div class="gr"></div>${posts}<div id="${p}sh"></div>`
    + `<div id="${p}t"><div id="${p}a">${ligne(`${p}a`, haut)}</div><div id="${p}b">${ligne(`${p}b`, bas)}</div></div></div>\n`;
  let js = `tl.set('#${p}g', { opacity: 1 }, ${f3(o.entree)});\n`;
  // chaque post : 0,07 s de retard par unité de distance au centre de la grille, montée expo de 0,5 s (opacité, 90 % -> 100 %)
  for (const [id, d] of ordre) js += `tl.fromTo('#${id}', { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'expo.out', immediateRender: true }, ${f3(o.entree + d * 0.07)});\n`;
  js += `tl.fromTo('#${p}sh', { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power3.out', immediateRender: true }, ${f3(voile)});\n`;
  // un mot apparaît 0,04 s avant d'être dit, sans animation (le texte se recentre, comme l'original)
  haut.forEach(([, t], i) => { js += `tl.set('#${p}a${i}', { display: 'inline' }, ${f3(Math.max(o.entree, t - 0.04))});\n`; });
  bas.forEach(([, t], i) => { js += `tl.set('#${p}b${i}', { display: 'inline' }, ${f3(Math.max(o.entree, t - 0.04))});\n`; });
  if (o.sortie !== undefined) js += `tl.set('#${p}g', { opacity: 0 }, ${f3(o.sortie)});\n`;
  return { css, html, js, fichiers: [[SFNS, `sfns-${p}.ttf`]] };
}
