// ouvertures.mjs : dessine les ouvertures de la liste fermée du monteur de Yoan (modèles du Hook Lab, 23/12/2026 ;
// moteur/briques/ouvertures/modeles.json) en calques HyperFrames, avec les briques de son moteur (sur-mesure.mjs).
// Lancé par « yoan.py calques » (jamais à la main) : node ouvertures.mjs <spec.json>. La spec vient du plan résolu
// (moteur/executeur/ouvertures.py) : instants en secondes depuis le début de l'ouverture, tête mesurée à sa 1re image.
//
// Règles du Hook Lab tenues ici pour tous les modèles (leçons du 22-23/12) :
//  - le titre écrit (ou l'étiquette) est posé en entier à l'image 1, sans animation ;
//  - le texte qui suit la voix arrive LIGNE PAR LIGNE sur l'image où la voix la commence : d'en bas (courbe APPLE mesurée
//    au tour 9), rempli d'un coup, ou en lignes de balayage ; jamais de fondu lent ni de rebond ;
//  - deux polices : petite ligne Satoshi Bold dorée inclinée de 11°, géant Anton blanc ; avec le titre fixe (style
//    hook.titreFixe, Yoan 2027-01-02) : Inter Display, petite ligne Bold blanche, ligne forte Black dorée, bloc fixe en haut ;
//  - un seul flash (ou un seul noir) par ouverture.
// Écrit dans <montage>/calques/ les calques dont la spec donne les noms (devant ; derrière lui pour ce qui passe derrière
// sa tête) ; dernière ligne « PRÊT <n> ouverture(s) ».
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { M, ecrireSurMesure } from './sur-mesure.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const BRIQUE = path.resolve(ICI, '..', 'moteur', 'briques', 'ouvertures');
const METR = JSON.parse(fs.readFileSync(path.join(BRIQUE, 'metriques.json'), 'utf8'));
const POLICE_SB = [path.join(BRIQUE, 'Satoshi-Bold.woff2'), 'Satoshi-Bold.woff2'];
const FONT_SB = `@font-face{font-family:'SatoshiB';src:url('Satoshi-Bold.woff2');font-weight:700;font-style:normal;}`;
const W = M.STYLE.format.largeur, H = M.STYLE.format.hauteur, F = 1 / 30;
const ST = M.STYLE, COL = M.STYLE.couleurs;
const ZS = M.STYLE.zoneSure || { x0: 91, x1: 990, y0: 237, y1: 1479 };
const HAUT = Math.max(252, ZS.y0 + 15);                 // rien d'important dans les 250 px du haut
const OMBRE_P = '0 2px 3px rgba(20,10,4,0.80),0 0 14px rgba(20,10,4,0.60),0 0 30px rgba(20,10,4,0.35)';
const ITAL = -11;
const f3 = (x) => (+x).toFixed(3);
const at = (t) => f3(Math.max(0, t - 0.0005));          // une pose image par image, une demi-milliseconde avant l'image
// Courbe « vient d'en bas » (Hook Lab, tour 9 : tuto Premiere mesuré) : décalage en fraction de 0,645 x hauteur des
// capitales, image par image depuis la 1re image visible ; opacité de la référence (40 % à 100 %).
const APPLE = { d: 0.645, y: [0.79, 0.61, 0.49, 0.39, 0.30, 0.22, 0.15, 0.09, 0.04, 0.005, -0.02, -0.035, -0.04, -0.038, -0.03, -0.02, -0.012, -0.006, -0.002, 0], o: [0.40, 0.55, 0.66, 0.73, 0.80, 0.84, 0.89, 0.91, 0.94, 0.97, 0.97, 0.98, 0.98, 0.99, 1] };
const fusion = (...ps) => ({ css: ps.map((x) => x.css || '').join('\n'), html: ps.map((x) => x.html || '').join(''), js: ps.map((x) => x.js || '').join('') });

// ------------------------------------------------------------------------------------------------ titre en deux polices
// lignes = [{ g: géant?, texte, t: instant (s) ou null = posé à l'image 0, arr: 'present'|'apple'|'sec'|'remplit'|'glitch' }]
// o = { haut | bas (px), plafond (px : le bloc ne monte pas plus haut ; corps réduit jusqu'à 75 %), cx, largeur (des
//       géants), max (taille max d'un géant), petite (taille max d'une petite ligne), align: 'gauche'|'centre', fin }
function duo(p, lignes, o = {}) {
  const css = FONT_SB + `
#${p}duo{position:absolute;left:0;top:0;width:${W}px;height:${H}px;}
.${p}l{position:absolute;white-space:nowrap;line-height:1;}
.${p}p{font-family:'SatoshiB';font-weight:700;color:${COL.dore};text-shadow:${OMBRE_P};letter-spacing:-0.005em;}
.${p}p .${p}w{transform:skewX(${ITAL}deg);}
.${p}g{font-family:'Anton';font-weight:400;color:${COL.blanc};text-shadow:${ST.hook.titre.ombre};}
.${p}w{display:inline-block;}
.${p}g .${p}vide .${p}w{color:rgba(242,238,230,0.14);-webkit-text-stroke:2.5px rgba(242,238,230,0.95);text-shadow:0 2px 10px rgba(20,10,4,0.45);}
.${p}p .${p}vide .${p}w{color:rgba(242,238,230,0.62);text-shadow:0 2px 6px rgba(20,10,4,0.60),0 0 14px rgba(20,10,4,0.40);}
.${p}gl{position:absolute;left:0;top:0;white-space:nowrap;}`;
  let html = `<div id="${p}duo">`, js = '';
  lignes.forEach((l, i) => {
    const arr = l.arr ?? 'present', t = l.t ?? 0;
    const cls = `${p}l ${l.g ? `${p}g` : `${p}p`}`;
    const corps = `<span class="${p}w">${M.esc(l.texte)}</span>`;
    if (arr === 'glitch') {
      // lignes de balayage (h13-15c) : la ligne en 40 bandes décalées de 46 px, puis de 14 px, recollée à la 3e image
      const N = 40;
      html += `<div class="${cls}" id="${p}l${i}" style="opacity:0"><span id="${p}l${i}m" style="visibility:hidden">${corps}</span>`
        + Array.from({ length: N }, (_, b) => `<div class="${p}gl" id="${p}l${i}b${b}" style="clip-path:inset(${b ? (b * 100 / N).toFixed(3) + '%' : '-200px'} -200px ${b < N - 1 ? (100 - (b + 1) * 100 / N).toFixed(3) + '%' : '-200px'} -200px)">${corps}</div>`).join('') + `</div>`;
      js += `tl.set('#${p}l${i}', { opacity: 1 }, ${at(t)});\n`;
      for (let b = 0; b < N; b++) {
        const s = b % 2 ? 1 : -1, s2 = (b % 3 === 0) ? -s : s;
        js += `tl.set('#${p}l${i}b${b}', { x: ${46 * s} }, ${at(t)});\ntl.set('#${p}l${i}b${b}', { x: ${14 * s2} }, ${at(t + F)});\ntl.set('#${p}l${i}b${b}', { opacity: 0 }, ${at(t + 2 * F)});\n`;
      }
      js += `tl.set('#${p}l${i}m', { visibility: 'visible' }, ${at(t + 2 * F)});\n`;
    } else if (arr === 'remplit') {
      // la ligne pleine (cachée) et sa copie en transparence par-dessus : là dès l'image 0, remplie d'un coup à son mot
      html += `<div class="${cls}" id="${p}l${i}"><span id="${p}f${i}" style="opacity:0">${corps}</span><span class="${p}vide" id="${p}v${i}" style="position:absolute;left:0;top:0">${corps}</span></div>`;
      js += `tl.set('#${p}f${i}', { opacity: 1 }, ${at(t)});\ntl.set('#${p}v${i}', { opacity: 0 }, ${at(t)});\n`;
    } else if (arr === 'apple') {
      html += `<div class="${cls}" id="${p}l${i}" style="opacity:0">${corps}</div>`;
      const cap = METR[l.g ? 'Anton' : 'SatoshiB'].lettres.H[1];
      APPLE.y.forEach((v, n) => { js += `tl.set('#${p}l${i}', { yPercent: ${(v * APPLE.d * cap * 100).toFixed(2)}, opacity: ${APPLE.o[n] ?? 1} }, ${at(t + n * F)});\n`; });
    } else {
      html += `<div class="${cls}" id="${p}l${i}"${arr === 'present' ? '' : ' style="opacity:0"'}>${corps}</div>`;
      if (arr === 'sec') js += `tl.set('#${p}l${i}', { opacity: 1 }, ${at(t)});\n`;
    }
  });
  html += `</div>`;
  const V = lignes.map((l) => {
    const Mx = METR[l.g ? 'Anton' : 'SatoshiB'];
    let hi = 0, lo = 0;
    for (const c of l.texte) { const b = Mx.lettres[c] ?? Mx.lettres[c.toLowerCase()] ?? [0, 0.75]; hi = Math.max(hi, b[1]); lo = Math.min(lo, b[0]); }
    return { asc: hi, desc: -lo, base: (1 - (Mx.asc + Mx.desc)) / 2 + Mx.asc };
  });
  // mise en page sur les vraies limites des lettres (Hook Lab, tour 6), refaite quand les polices sont chargées ; le bloc
  // garde sa place sous le plafond (zone sûre) : corps réduit jusqu'à 75 %, puis posé au plafond
  js += `{ const V = ${JSON.stringify(V)}; const lay = () => {
  const L = [...document.querySelectorAll('#${p}duo > .${p}l')].map((e, i) => ({ e, g: e.classList.contains('${p}g'), ...V[i] }));
  L.forEach((s) => { s.e.style.fontSize = '100px'; s.w100 = s.e.getBoundingClientRect().width; });
  const place = (k) => {
    L.forEach((s) => { if (s.g) s.f = k * Math.min(${o.max ?? 150}, 100 * ${o.largeur ?? 860} / s.w100); });
    const G = L.filter((s) => s.g);
    const Wb = G.length ? Math.max(...G.map((s) => s.w100 * s.f / 100)) : k * ${o.largeur ?? 860};
    const P = L.filter((s) => !s.g);
    const fP = P.length ? Math.min(k * ${o.petite ?? 58}, ...P.map((s) => 100 * Wb * 0.97 / s.w100), ...P.map((s) => 100 * 880 / s.w100)) : 0;
    P.forEach((s) => { s.f = ${o.petiteFixe != null ? `Math.min(k * ${o.petiteFixe}, 100 * 880 / s.w100)` : 'fP'}; });
    const jeu = (a, b) => k * (a.g && b.g ? 14 : 6);
    let total = 0; L.forEach((s, i) => { total += (s.asc + s.desc) * s.f + (i < L.length - 1 ? jeu(s, L[i + 1]) : 0); });
    return { Wb, total, jeu };
  };
  let k = 1, R = place(1);
  ${o.bas != null && o.plafond != null ? `if (${o.bas} - R.total < ${o.plafond}) { k = Math.max(0.75, (${o.bas} - ${o.plafond}) / R.total); R = place(k); }` : ''}
  L.forEach((s) => { s.e.style.fontSize = s.f.toFixed(1) + 'px'; });
  let y = ${o.bas != null ? `${o.bas} - R.total` : (o.haut ?? HAUT)};
  ${o.plafond != null ? `y = Math.max(${o.plafond}, y);` : ''}
  const x0 = ${o.cx ?? W / 2} - R.Wb / 2;
  L.forEach((s, i) => { const b = y + s.asc * s.f; s.e.style.top = (b - s.base * s.f).toFixed(1) + 'px';
    const w = s.e.getBoundingClientRect().width;
    s.e.style.left = (${o.align === 'centre' ? `${o.cx ?? W / 2} - w / 2` : 'x0'}).toFixed(1) + 'px';
    y = b + s.desc * s.f + (i < L.length - 1 ? R.jeu(s, L[i + 1]) : 0); }); };
  lay(); if (document.fonts) Promise.all([document.fonts.load('700 58px SatoshiB'), document.fonts.load('400 100px Anton')]).then(lay); document.fonts && document.fonts.ready.then(lay); }\n`;
  if (o.fin != null) js += `tl.set('#${p}duo', { opacity: 0 }, ${at(o.fin)});\n`;
  return { css, html, js };
}

// Titre fixe (style hook.titreFixe, Yoan 2027-01-02, maquette grille-B) : bloc centré en haut, toujours à la même place,
// posé à l'image 0 sans animation ; petite ligne Inter Display Bold blanche, ligne forte Inter Display Black en MAJUSCULES
// dorée sans halo, ligatures coupées ; une ligne trop large est réduite pour tenir dans TF.largeur.
function titreFixe(p, lignes, TF) {
  const c = (k) => COL[k] ?? k, P = TF.petite, G = TF.forte;
  const css = `@font-face{font-family:'InterD';src:url('${TF.police}');font-weight:100 900;}
#${p}tf{position:absolute;left:${(W - TF.largeur) / 2}px;width:${TF.largeur}px;top:${TF.haut}px;text-align:center;font-family:'InterD';
  font-variation-settings:'opsz' ${TF.opsz};font-feature-settings:"liga" 0,"calt" 0;text-shadow:${TF.ombre};}
.${p}tp,.${p}tg{display:block;white-space:nowrap;}
.${p}tp{color:${c(P.couleur)};font-weight:${P.poids};font-size:${P.taille}px;letter-spacing:${P.approche};line-height:${P.interligne};}
.${p}tg{color:${c(G.couleur)};font-weight:${G.poids};font-size:${G.taille}px;letter-spacing:${G.approche};line-height:${G.interligne};
  margin-top:${G.ecart}px;${G.majuscules ? 'text-transform:uppercase;' : ''}}
.${p}tg:first-child{margin-top:0;}`;
  const html = `<div id="${p}tf">${lignes.map((l) => `<span class="${l.g ? `${p}tg` : `${p}tp`}">${M.esc(l.texte)}</span>`).join('')}</div>`;
  const js = `{ const fit = () => document.querySelectorAll('#${p}tf > span').forEach((e) => { e.style.fontSize = ''; const f = parseFloat(getComputedStyle(e).fontSize);
    const w = e.scrollWidth; if (w > ${TF.largeur}) e.style.fontSize = (f * ${TF.largeur} / w).toFixed(1) + 'px'; });
  fit(); document.fonts && document.fonts.ready.then(fit); }\n`;
  return { css, html, js };
}

// groupes de lignes qui se remplacent : chaque groupe disparaît net à l'image où le suivant commence
function groupes(p, gs, o = {}) {
  return fusion(...gs.map((g, i) => duo(`${p}${i}`, g, { ...o, fin: gs[i + 1] ? gs[i + 1][0].t : o.fin })));
}

// étiquette : le texte natif d'Instagram (noir sur surlignage blanc), posé à l'image 0, sur sa poitrine
function etiquette(p, lignes, o = {}) {
  const b = M.texteInstagram(p, { lignes, ...o });
  return { css: b.css, html: b.html, js: `tl.set('#${p}ig', { opacity: 1 }, 0);\n`, avis: b.avis };
}

// petits sous-titres mot à mot sur sa poitrine (Inter extra gras en minuscules, plus petits que le titre) : chaque groupe
// posé sec sur l'image où sa voix le commence, remplacé net par le suivant
function petits(p, gs, o = {}) {
  const y = o.y ?? 1300, taille = o.taille ?? 40;
  const css = `.${p}s{position:absolute;left:${ZS.x0 + 9}px;width:${ZS.x1 - ZS.x0 - 18}px;top:${y}px;text-align:center;font-family:'Inter';font-weight:800;font-size:${taille}px;
  line-height:1.15;color:${COL.blanc};text-transform:lowercase;text-shadow:0 2px 10px rgba(0,0,0,0.5);opacity:0;}
.${p}s.${p}k{color:${COL.dore};text-shadow:${M.halo()};}`;
  let html = '', js = '';
  gs.forEach((g, i) => {
    html += `<div class="${p}s${g.dore ? ` ${p}k` : ''}" id="${p}s${i}">${M.esc(g.texte)}</div>`;
    js += `tl.set('#${p}s${i}', { opacity: 1 }, ${at(g.t)});\n`;
    const fin = gs[i + 1] ? gs[i + 1].t : o.fin;
    if (fin != null) js += `tl.set('#${p}s${i}', { opacity: 0 }, ${at(fin)});\n`;
  });
  return { css, html, js };
}

// le mot fort en Anton doré lumineux, posé sec sur sa poitrine (h10-03, h10-12), jusqu'à la fin de l'ouverture
function motSec(p, mot, t, o = {}) {
  const css = `#${p}m{position:absolute;left:0;width:${W}px;top:${o.y ?? 1260}px;text-align:center;font-family:'Anton';font-size:${o.taille ?? 160}px;line-height:1;
  color:${COL.dore};text-shadow:${M.halo()};opacity:0;white-space:nowrap;}`;
  return { css, html: `<div id="${p}m">${M.esc(mot)}</div>`, js: `tl.set('#${p}m', { opacity: 1 }, ${at(t)});\n` };
}

// l'image seule au noir les n premières images (h10-12) ; le titre, posé après dans la page, reste par-dessus
const noirImage = (p, n = 3) => ({
  css: `#${p}n{position:absolute;left:0;top:0;width:${W}px;height:${H}px;background:#000;}`,
  html: `<div id="${p}n"></div>`, js: `tl.set('#${p}n', { opacity: 0 }, ${at(n * F)});\n` });

// un logo : une marque du moteur (vraie couleur) ou une image du montage copiée dans le calque
function logoHtml(l, taille, fichiers, sombre = false) {
  if (l.marque) return M.logo(l.marque, taille, l.marque === 'openai' || l.marque === 'notion' ? (sombre ? '#0D0D0D' : 'creme') : 'marque');
  const nom = `logo-${fichiers.length}${path.extname(l.image).toLowerCase()}`;
  fichiers.push([l.image, nom]);
  return `<img src="${nom}" style="max-width:${taille}px;max-height:${taille}px;object-fit:contain;display:block">`;
}

// l'autocollant : carré blanc arrondi, penché, ombre ; le logo et le nom, qui changent sur place (arrivée sèche)
function autocollant(p, ias, o, fichiers) {
  const T = o.taille ?? 160;
  const css = `#${p}k{position:absolute;left:${o.x - T / 2}px;top:${o.y - T / 2}px;width:${T}px;height:${T}px;border-radius:32px;background:#FFFFFF;
  box-shadow:0 14px 34px rgba(0,0,0,0.45);transform:rotate(${o.rotation ?? 8}deg);opacity:0;}
.${p}i{position:absolute;left:0;top:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;opacity:0;}
.${p}i b{font-family:'Inter';font-weight:700;font-size:${Math.round(T * 0.14)}px;color:#111;}`;
  let html = `<div id="${p}k">`, js = '';
  ias.forEach((a, i) => {
    html += `<div class="${p}i" id="${p}i${i}">${logoHtml(a, Math.round(T * 0.5), fichiers, true)}<b>${M.esc(a.nom)}</b></div>`;
    if (i === 0) js += `tl.set('#${p}k', { opacity: 1 }, ${at(a.t)});\n`;
    js += `tl.set('#${p}i${i}', { opacity: 1 }, ${at(a.t)});\n`;
    if (ias[i + 1]) js += `tl.set('#${p}i${i}', { opacity: 0 }, ${at(ias[i + 1].t)});\n`;
  });
  return { css, html: html + `</div>`, js };
}

// les logos qui tombent au-dessus de sa tête (h2-02) : chute de 4 images, freinée, arrêt net ; gris sur le mot qui les
// désavoue
function logosTombent(p, L, o, fichiers) {
  const T = 124, n = L.length, pas = 180;
  const X = L.map((_, i) => Math.round(o.x + (i - (n - 1) / 2) * pas));
  const css = `.${p}lo{position:absolute;width:${T}px;height:${T}px;top:${o.y - T / 2}px;border-radius:30px;background:${M.S.tuile};box-sizing:border-box;
  border:3px solid rgba(242,238,230,0.16);box-shadow:0 18px 40px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;opacity:0;}`;
  let html = '', js = '';
  L.forEach((l, i) => {
    const teinte = l.marque ? M.tuileTeinte(l.marque, 0.32) : 'background:#FFFFFF;border-color:rgba(0,0,0,0.08);';
    html += `<div class="${p}lo" id="${p}lo${i}" style="left:${X[i] - T / 2}px;${teinte}">${logoHtml(l, Math.round(T * (l.marque ? 0.5 : 0.78)), fichiers, true)}</div>`;
    [-230, -70, -16, 0].forEach((y, k) => { js += `tl.set('#${p}lo${i}', { opacity: 1, y: ${y} }, ${at(l.t + k * F)});\n`; });
  });
  if (o.gris != null) js += `tl.set('.${p}lo', { filter: 'grayscale(1) brightness(0.75)', opacity: 0.6 }, ${at(o.gris)});\n`;
  return { css, html, js };
}

// deux captures fixes derrière lui, de part et d'autre de sa tête (h10-14) : bord blanc, ombre, pastille ; chacune monte
// d'en bas (courbe APPLE) sur le mot qui l'annonce
function captures(p, C, o, fichiers) {
  const w = 380, h = 280;
  const pos = [{ x: Math.max(30, Math.min(o.x - o.demi - 60 - w, 300)), rot: -5 }, { x: Math.min(W - 30 - w, Math.max(o.x + o.demi + 60, 700)), rot: 5 }];
  const css = `.${p}cp{position:absolute;border-radius:20px;overflow:hidden;border:7px solid #FFFFFF;box-shadow:0 18px 44px rgba(0,0,0,0.5);opacity:0;background:#111;}
.${p}cp img{width:100%;height:100%;object-fit:cover;display:block;object-position:left top;}
.${p}pa{position:absolute;top:12px;display:flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:#FFFFFF;
  font-family:'Inter';font-weight:700;font-size:22px;color:#111;box-shadow:0 4px 12px rgba(0,0,0,0.3);}`;
  let html = '', js = '';
  C.forEach((c, i) => {
    const nom = `capture-${i}${path.extname(c.image).toLowerCase()}`; fichiers.push([c.image, nom]);
    const P = pos[i], id = `${p}c${i}`;
    const pa = c.pastille || c.logo ? `<div class="${p}pa" style="${i === 0 ? 'right:12px' : 'left:12px'}">${c.logo ? M.logo(c.logo, 24, c.logo === 'openai' ? '#0D0D0D' : 'marque') : ''}${c.pastille ? M.esc(c.pastille) : ''}</div>` : '';
    html += `<div class="${p}cp" id="${id}" style="left:${P.x}px;top:${o.y}px;width:${w}px;height:${h}px;transform:rotate(${P.rot}deg)"><img src="${nom}">${pa}</div>`;
    js += APPLE.y.map((v, n) => `tl.set('#${id}', { y: ${(v * 90).toFixed(1)}, opacity: ${APPLE.o[n] ?? 1} }, ${at(c.t + n * F)});\n`).join('');
  });
  return { css, html, js };
}

// le visuel de l'accroche (titre fixe, Yoan 2027-01-02) : une capture ou une illustration en carte sur sa poitrine, sous
// son visage, entière, posée à l'image 0 (comme les maquettes grille-apres)
function visuelCarte(p, v, fichiers) {
  const nom = `visuel${path.extname(v.image).toLowerCase()}`; fichiers.push([v.image, nom]);
  const y = 1090, w = 880, h = 385;
  const css = `#${p}vb{position:absolute;left:${(W - w) / 2}px;top:${y}px;width:${w}px;height:${h}px;display:flex;align-items:flex-start;justify-content:center;}
#${p}vi{max-width:${w - 8}px;max-height:${h - 8}px;display:block;border:4px solid #FFFFFF;border-radius:24px;box-shadow:0 18px 44px rgba(0,0,0,0.5);background:#FFFFFF;}`;
  return { css, html: `<div id="${p}vb"><img id="${p}vi" src="${nom}"></div>`, js: '' };
}

// ------------------------------------------------------------------------------------------------ les modèles
const TITRE = (L, arr) => L.map((l) => ({ ...l, arr: l.t != null ? (arr ?? 'sec') : 'present' }));
function modele(s) {
  const tete = s.tete, fichiers = [POLICE_SB], devant = [], derriere = [];
  const basTitre = Math.round(tete.cheveux - 22);
  // titre fixe (Yoan, 2027-01-02) : le même bloc, à la même place sur chaque reel, quelle que soit la tête
  const TF = ST.hook.titreFixe?.actif ? ST.hook.titreFixe : null;
  const titre = (arr) => (TF
    ? titreFixe('h', s.titre, TF)
    : duo('h', TITRE(s.titre, arr), { bas: basTitre, plafond: HAUT, largeur: 860, max: 150 }));
  // avec un visuel, la carte prend la poitrine : pas de petits sous-titres pendant l'ouverture
  const st = () => (s.sous_titres?.length && !s.visuel ? petits('s', s.sous_titres, { fin: s.sous_titres_fin }) : null);
  const coller = () => ({ x: Math.round(Math.min(ZS.x1 - 95, tete.x + Math.max(tete.demi * 1.7, 200))), y: Math.round(Math.max(HAUT + 120, Math.min(1150, tete.cheveux + 300))) });
  switch (s.modele) {
    case 't0':   // le titre fixe seul (Yoan, 2027-01-02)
      devant.push(titre());
      if (st()) devant.push(st());
      break;
    case 'h2-02':
      devant.push(etiquette('e', s.etiquette), logosTombent('g', s.logos, { x: tete.x, y: Math.round(Math.max(HAUT + 66, tete.cheveux - 92)), gris: s.gris }, fichiers));
      break;
    case 'h7-05':
      devant.push(duo('h', s.voix.map((l) => ({ ...l, arr: 'remplit' })), { align: 'centre', bas: basTitre, plafond: HAUT, largeur: 880, max: 130, petite: 54 }));
      break;
    case 'h10-01':
      devant.push(etiquette('e', s.etiquette));
      derriere.push(groupes('t', s.voix.map((g) => g.map((l) => ({ ...l, arr: 'apple' }))), { align: 'centre', bas: Math.round(tete.cheveux - 12), plafond: HAUT, largeur: 760, max: 130, petite: 60 }));
      break;
    case 'h10-03': case 'h10-12':
      if (s.modele === 'h10-12') devant.push(noirImage('n', 3));
      devant.push(titre(), motSec('m', s.mot.texte, s.mot.t));
      if (st()) devant.push(st());
      break;
    case 'h10-04': case 'h13-15c':
      devant.push(titre(s.modele === 'h13-15c' ? 'glitch' : 'sec'), autocollant('a', s.autocollant, coller(), fichiers));
      if (st()) devant.push(st());
      break;
    case 'h10-14':
      devant.push(titre());
      if (st()) devant.push(st());
      derriere.push(captures('c', s.captures, { x: tete.x, demi: tete.demi, y: Math.round(Math.max(HAUT + 190, Math.min(900, tete.cheveux + 70))) }, fichiers));
      break;
    default:
      throw new Error(`OUVERTURE_INCONNUE ${s.modele}`);
  }
  if (s.visuel) devant.push(visuelCarte('v', s.visuel, fichiers));
  return { devant, derriere, fichiers };
}

const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let n = 0;
for (const s of spec.ouvertures) {
  const { devant, derriere, fichiers } = modele(s);
  const pol = ['anton', 'inter'];
  ecrireSurMesure(spec.dossier, s.ids.devant, s.duree, devant, { polices: pol, fichiers });
  if (derriere.length) {
    if (!s.ids.derriere) throw new Error(`OUVERTURE ${s.modele} : calque derrière lui sans nom`);
    ecrireSurMesure(spec.dossier, s.ids.derriere, s.duree, derriere, { polices: pol, fichiers });
  }
  for (const a of [...devant, ...derriere].flatMap((x) => x.avis || [])) console.log(`AVIS ${s.ids.devant} ${a}`);
  n++;
}
console.log(`PRÊT ${n} ouverture(s)`);
