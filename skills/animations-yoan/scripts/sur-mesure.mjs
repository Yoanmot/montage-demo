// sur-mesure.mjs : écrire une animation sur mesure du monteur de Yoan avec les briques de son pipeline (moteur/).
//
// Une animation sur mesure est un calque HyperFrames écrit pour ce montage (il ne rentre pas dans la banque). Elle se
// compose avec les mêmes briques que les gabarits : fond granuleux (fondC), faisceau, entrées depuis un flou (ent),
// sorties (sortie), croix « + », crochets dorés, icônes en trait, logos dans leur tuile, étiquettes JetBrains Mono, et la
// grammaire de references/motion-design.md (§10 pour un effet qui illustre un propos). Les instants sont en secondes
// depuis le début du calque ; toutes les valeurs de style viennent de moteur/style/style.json.
//
// Format : la page prend la taille du montage (1080 x 1920, ou 1920 x 1080 pour une vidéo YouTube : format.json),
// lue dans M.STYLE.format ; place tes éléments en conséquence (centre = largeur / 2, hauteur / 2).
// Usage, dans un petit script du dossier de montage (<dossier>-montage/sur-mesure/<id>.mjs), lancé avec node :
//   import { M, ecrireSurMesure, instant } from '<SK>/animations-yoan/scripts/sur-mesure.mjs';
//   const W = '<dossier>-montage';
//   const t0 = instant(W, 'milliseconde', -0.1);            // début du calque (ancre du plan, décalage en s)
//   const d = instant(W, '@coupe12') - t0;                   // durée
//   const r = (a, dec = 0) => instant(W, a, dec) - t0;      // un instant dans le calque
//   const fond = M.fondC('f', 0, d);                          // plein écran : le fond du style
//   const part = { css: '...', html: '...', js: M.ent('#x', r('caler')) };
//   ecrireSurMesure(W, 'sm-onde', d, [fond, part], { polices: ['satoshi', 'jetbrains'], grain: true });
// Puis, dans le plan : { "type": "sur_mesure", "calque": "calques/sm-onde", "de": "milliseconde-0.1", "a": "@coupe12",
// "plein": true } (de et a = les mêmes ancres qu'ici), et « yoan.py calques » le pose.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
// Le style de CE montage avant de charger les briques : le script est dans <dossier>-montage/sur-mesure/, son dossier de
// montage dit le format (format.json : 1920 x 1080 en YouTube) et le style de la vidéo (style-video.json), appliqués par
// style.py comme pour « yoan.py calques ». Sans dossier de montage reconnu ni STYLE_VIDEO : le style de Yoan tel quel.
function dossierMontage() {
  let d = path.dirname(path.resolve(process.argv[1] ?? '.'));
  for (let i = 0; i < 4 && d !== path.dirname(d); i++, d = path.dirname(d)) {
    if (d.endsWith('-montage') && fs.existsSync(path.join(d, 'words.cut.json'))) return d;
  }
  return null;
}
if (!process.env.STYLE_VIDEO) {
  const dm = dossierMontage();
  if (dm) {
    const py = `import os, sys; sys.path.insert(0, ${JSON.stringify(path.join(ICI, '..', 'moteur', 'executeur'))})
import style
style.appliquer_style_video(${JSON.stringify(dm)})
print(os.environ.get("STYLE_VIDEO", ""))`;
    const sv = execFileSync('python3', ['-c', py], { encoding: 'utf8' }).trim();
    if (sv) process.env.STYLE_VIDEO = sv;
  }
}
export const M = await import(path.join(ICI, '..', 'moteur', 'executeur', 'calques', 'index.mjs'));
// La montée du bas en peu d'images par seconde : le geste validé chez Romain, lu à sa source (bibliotheque/commun.mjs) :
// 40 px, 0,4 s, 12 i/s, sortie cubique, de transparent à plein. monteeSaccade(sel, t) = le code GSAP pour un élément.
// STYLE_VIDEO désigne ici un style-video.json écrit pour le moteur de Yoan (clés de moteur/style/style.json :
// sousTitres, polices...), que commun.mjs de Romain ne sait pas lire (il refuse ces clés : STYLE_VIDEO_CLE_INCONNUE,
// 2026-12-05) : il est chargé sans, le temps de son import ; le style de la vidéo reste appliqué aux briques de Yoan.
async function communRomain() {
  const sv = process.env.STYLE_VIDEO;
  delete process.env.STYLE_VIDEO;
  try {
    return await import(path.join(ICI, '..', '..', 'animations', 'bibliotheque', 'commun.mjs'));
  } finally {
    if (sv !== undefined) process.env.STYLE_VIDEO = sv;
  }
}
const { monteeAccentJs } = await communRomain();
export const monteeSaccade = monteeAccentJs;

// Texte plein écran (ou bloc) qui monte du bas en saccade, mot par mot, sur la voix. lignes : [[[MOT, t, doré?], ...], ...],
// t = attaque du mot en s depuis le début du calque (r('w62', -0.1)). La ligne a sa largeur finale dès le départ, jamais
// de masque ni de bord qui coupe les lettres. taille : 132 au plus, réduite pour tenir dans largeur ; haut : centré sur
// centreY. Rend { css, html, js, taille } à donner à ecrireSurMesure (après M.fondC pour un plein écran).
export function texteSaccade(p, lignes, { largeur = M.STYLE.pleinEcran.largeur, tailleMax = 132, interligne = 1.08, centreY = M.STYLE.format.hauteur / 2 } = {}) {
  const nu = (l) => l.map(([m]) => m).join(' ').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ '’.,!:]/g, 'I').replace(/[^A-Z]/g, 'N');   // largeurs : capitales seulement dans la table
  const max = Math.max(...lignes.map((l) => M.largeurSatoshi(nu(l), 100, -0.01)));
  const taille = Math.min(tailleMax, Math.floor(100 * largeur / max)), pas = Math.round(taille * interligne);
  const haut = Math.round(centreY - (lignes.length * pas) / 2);
  const css = `.${p}l{position:absolute;left:0;width:${M.STYLE.format.largeur}px;height:${pas}px;line-height:${pas}px;text-align:center;white-space:pre;font-family:'Satoshi';font-weight:900;
  font-size:${taille}px;letter-spacing:-0.01em;text-transform:uppercase;color:${M.S.creme};text-shadow:0 4px 30px rgba(0,0,0,0.25);}
.${p}w{display:inline-block;}
.${p}or{color:${M.S.dore};text-shadow:${M.halo()};}`;
  let html = '', js = '';
  lignes.forEach((l, i) => {
    html += `<div class="${p}l" style="top:${haut + i * pas}px">` + l.map(([m, t, or], j) => {
      js += monteeSaccade(`#${p}${i}_${j}`, t);
      return `<span class="${p}w${or ? ` ${p}or` : ''}" id="${p}${i}_${j}">${M.esc(m)}</span>`;
    }).join(' ') + '</div>\n';
  });
  return { css, html, js, taille };
}

// Instant (s, vidéo coupée) d'une ancre du plan (« mot#2 », « w12 », « @coupe3 », « mot:fin »), résolue par le validateur
// du pipeline de Yoan sur le dossier de montage, plus un décalage en secondes.
export function instant(dossier, ancre, decalage = 0) {
  const py = `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(ICI, '..', 'moteur', 'executeur'))})
import valider_timeline as VT
from pathlib import Path
w = Path(${JSON.stringify(path.resolve(dossier))})
A = VT.Ancres(json.loads((w / "words.cut.json").read_text())["words"], json.loads((w / "edl.json").read_text()))
print(A.t(${JSON.stringify(ancre)}))`;
  const t = parseFloat(execFileSync('python3', ['-c', py], { encoding: 'utf8' }).trim());
  return Math.round((t + decalage) * 30) / 30;
}

// Écrit <dossier>/calques/<id>/index.html (page HyperFrames du style, polices, grain et GSAP copiés à côté) et les
// fichiers donnés ([[source, nom]] : une image propre au reel, citée en chemin relatif dans le HTML).
export function ecrireSurMesure(dossier, id, duree, parts, { polices = ['satoshi'], grain = false, fichiers = [], fondPage = 'transparent' } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`id « ${id} » : minuscules, chiffres et tirets`);
  const dc = path.join(path.resolve(dossier), 'calques', id);
  fs.rmSync(dc, { recursive: true, force: true });
  M.ecrireCalque(dc, M.page(Math.round(duree * 30) / 30, parts, polices, fondPage), polices, grain);
  for (const [src, nom] of fichiers) fs.copyFileSync(src, path.join(dc, nom));
  console.log(`PRÊT ${dc}/index.html (${duree.toFixed(2)} s)`);
  return dc;
}
