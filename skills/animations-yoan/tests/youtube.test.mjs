// Vidéo YouTube horizontale (studio de Yoan, 04/12/2026) : format.json (format.py youtube, brique rendu) pose la
// déclinaison 16:9 de son style (clé « youtube » de style.json) : calques en 1920 x 1080, sous-titres en bas, zooms plus
// doux, coupes franches permises. Depuis le 07/12/2026 (« on ne met aucune limitation ») : hook, CTA, demi-écran, mot
// derrière la tête, gabarits de motion, téléphone et écran partagé existent aussi en 16:9, mis au cadre. Sans
// format.json, rien ne change (reel 1080 x 1920).
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, node ; ~15 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
// Satoshi (licence Fontshare) n'est pas dans le dépôt : posée à l'installation (style ou bibliothèque). Sans elle, les tests
// qui écrivent des calques ne peuvent pas tourner (POLICE_ABSENTE) : sautés en le disant, comme style-video.test.mjs.
const SANS_SATOSHI = ![path.join(SK, 'animations-yoan', 'moteur', 'style', 'polices', 'Satoshi-Black.woff2'),
  path.join(SK, 'animations', 'bibliotheque', 'styles', 'yoan', 'fonts', 'Satoshi-Black.ttf')].some((f) => fs.existsSync(f))
  && 'Satoshi non posée (police hors dépôt)';
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');
const YOAN = path.join(SK, 'animations-yoan', 'scripts', 'yoan.py');
const ST = path.join(SK, 'sous-titres-yoan', 'scripts', 'sous-titres.py');
const FORMAT = path.join(SK, 'rendu', 'scripts', 'format.py');
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };
const lance = (script, ...args) => spawnSync('python3', [script, ...args], { env: env(), encoding: 'utf8' });

function dossier(plan, youtube) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'youtube-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, elements: plan }));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  if (youtube) {
    const r = lance(FORMAT, 'youtube', w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /PRÊT format=youtube 1920x1080/);
  }
  return { d, w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const page = (w, id) => fs.readFileSync(path.join(w, 'calques', id, 'index.html'), 'utf8');

test('YouTube : coupes franches permises (sans format.json, une coupe visible reste refusée)', () => {
  const plan = [{ type: 'sous_titres', auto: true }];
  const yt = dossier(plan, true);
  let r = lance(YOAN, 'valider', yt.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT plan valide/);
  yt.fin();
  const reel = dossier(plan, false);
  r = lance(YOAN, 'valider', reel.w);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /visible : aucun geste ne la cache/);
  reel.fin();
});

test('YouTube : hook, mot derrière la tête, CTA, demi-écran et gabarits de motion acceptés par la validation', () => {
  const { w, fin } = dossier([
    { type: 'hook', lignes: ['TROIS', 'EXERCICES'], dore: 'EXERCICES', jusqua: '@coupe2', sortie: 'coupe' },
    { type: 'mot_derriere', mot: 'DOS', a: 'dos', jusqua: '@coupe3' },
    { type: 'cta', support: 'camera', mot: 'DOS', consigne: 'COMMENTE', bas: "ET JE T'AIDE EN DM",
      quand: { consigne: 'tiens', mot: 'douze', bas: 'semaines' }, jusqua: '@fin' },
    { type: 'sous_titres', auto: true }], true);
  let r = lance(YOAN, 'valider', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT plan valide : 4 éléments \(cta 1, hook 1, mot_derriere 1, sous_titres 1\)/);
  assert.doesNotMatch(r.stdout, /en YouTube/);
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'dense', ambiance: null, elements: [
    { type: 'faisceau', a: '@coupe1' },
    { type: 'demi_ecran', de: '@coupe2', a: '@coupe3',
      contenu: { gabarit: 'champ-chat', params: { texte: 'trois exercices', entree: { '@t': 3.4 }, debutFrappe: { '@t': 3.6 } } } },
    { type: 'motion', gabarit: 'champ-saisie', support: 'plein', de: '@coupe3', a: 'différence',
      params: { x: 188, y: 860, entree: { '@t': 5.2 }, lignes: ['douze semaines'], frappe: { debut: { '@t': 5.4 }, cps: 18 } } },
    { type: 'sous_titres', auto: true }] }));
  r = lance(YOAN, 'valider', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /demi_ecran 1/);
  assert.match(r.stdout, /motion 1/);
  fin();
});

// Une vidéo sans visage (couleur unie) suffit pour les calques : la tête introuvable, le panneau va à gauche et le plan
// est poussé de côté de 480 px au plus (decalage_x, jamais vers le bas), le gabarit de motion est dans sa scène 9:16.
test('YouTube : demi-écran sur une moitié (plan poussé de côté), gabarit de motion dans sa scène mise à l\'échelle', { skip: SANS_SATOSHI }, () => {
  const { d, w, fin } = dossier([
    { type: 'faisceau', a: '@coupe1' },
    { type: 'demi_ecran', de: '@coupe2', a: '@coupe3',
      contenu: { gabarit: 'champ-chat', params: { texte: 'trois exercices', entree: { '@t': 3.4 }, debutFrappe: { '@t': 3.6 } } } },
    { type: 'motion', gabarit: 'champ-saisie', support: 'plein', de: '@coupe3', a: 'différence',
      params: { x: 188, y: 860, entree: { '@t': 5.2 }, lignes: ['douze semaines'], frappe: { debut: { '@t': 5.4 }, cps: 18 } } },
    { type: 'sous_titres', auto: true }], true);
  const v = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x406080:s=1920x1080:r=30:d=8.4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(d, 'essai.mp4')], { encoding: 'utf8' });
  assert.equal(v.status, 0, v.stderr);
  const info = JSON.parse(fs.readFileSync(path.join(w, 'info.json'), 'utf8'));
  fs.writeFileSync(path.join(w, 'info.json'), JSON.stringify({ ...info, largeur: 1920, hauteur: 1080 }));
  const r = lance(YOAN, 'calques', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const cj = JSON.parse(fs.readFileSync(path.join(w, 'calques.json'), 'utf8')).calques;
  const de = cj.find((c) => c.id === 'de0');
  assert.deepEqual(Object.keys(de.plan), ['decalage_x']);
  const dec = JSON.parse(fs.readFileSync(path.join(w, de.plan.decalage_x), 'utf8'));
  assert.equal(Math.max(...dec), 480);
  assert.ok(Math.min(...dec) >= 0);
  const de0 = page(w, 'de0');
  assert.match(de0, /data-width="1920" data-height="1080"/);
  assert.match(de0, /#dvoile\{position:absolute;left:0;top:0;width:960px;height:1080px;/);
  assert.match(de0, /#dsc\{position:absolute;left:0px;top:60px;width:1080px;height:1920px;transform:scale\(0\.88889\)/);
  assert.match(de0, /x: -960 \}, \{ x: 0,/);                         // le fond arrive par la gauche
  const mo = page(w, 'mo0');
  assert.match(mo, /left:656\.250px;top:0\.000px;width:1080px;height:1920px;transform:scale\(0\.5625\)/);
  fin();
});

// La géométrie des gestes mesurés, sur le style 16:9 (clé « youtube » posée comme le fait style.py) : tout dans 1920 x 1080.
test('YouTube : hook, mot derrière la tête, CTA et téléphone restent dans le cadre 1920 x 1080', () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'youtube-geo-')));
  const st = JSON.parse(fs.readFileSync(path.join(SK, 'animations-yoan', 'moteur', 'style', 'style.json'), 'utf8')).youtube;
  delete st.ecranPartage;
  fs.writeFileSync(path.join(d, 'style.json'), JSON.stringify({ style: st }));
  const code = `
import('${path.join(SK, 'animations-yoan', 'moteur', 'executeur', 'calques', 'index.mjs')}').then((M) => {
  const r = {};
  const h = M.hookTitre('h', { lignes: [[['TROIS', 0.1, false]], [['EXERCICES', 0.3, true]]] });
  r.hook = [...h.html.matchAll(/top:([\\d.]+)px/g)].map((x) => +x[1]);
  r.hookTaille = +h.css.match(/font-size:(\\d+)px/)[1];
  r.mdHaut = M.motDerriere('g', { mot: 'DOS', t: 0.1, hautCheveux: 10, xCentre: 960, demiLargeur: 180 });
  r.mdPlace = M.motDerriere('g', { mot: 'DOS', t: 0.1, hautCheveux: 400, xCentre: 960 });
  const base = { support: 'camera', mot: 'DOS', consigne: 'COMMENTE', bas: "ET JE T'AIDE EN DM", tConsigne: 0, tMot: 0.2, tBas: 0.4, fin: 3 };
  const geo = (c) => ({ gauche: +c.css.match(/\\.kct\\{position:absolute;left:(-?\\d+)px;width:(\\d+)px/)[1],
    largeur: +c.css.match(/\\.kct\\{position:absolute;left:(-?\\d+)px;width:(\\d+)px/)[2],
    consigne: +c.css.match(/#kconsigne\\{top:(-?\\d+)px/)[1], bas: +c.css.match(/#kbas\\{top:(-?\\d+)px/)[1], cote: c.cote ?? null });
  r.ctaDessus = geo(M.cta('k', { ...base, hautCheveux: 520, hautCheveuxMin: 510, xCentre: 1100, demiLargeur: 200 }));
  r.ctaCote = geo(M.cta('k', { ...base, hautCheveux: 40, hautCheveuxMin: 30, xCentre: 1300, demiLargeur: 260 }));
  const t = M.telephone('t', { duree: 3, clip: 'x.mp4', support: 'camera' });
  r.tel = t.css.match(/#tph\\{position:absolute;left:(\\d+)px;top:(\\d+)px;width:(\\d+)px;height:(\\d+)px/).slice(1).map(Number);
  console.log(JSON.stringify(r));
});`;
  const r = spawnSync('node', ['--input-type=module', '-e', code], { env: { ...env(), STYLE_VIDEO: path.join(d, 'style.json') }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const g = JSON.parse(r.stdout);
  // hook : deux lignes dans le haut du cadre
  assert.deepEqual(g.hook, [140, 295]);
  assert.ok(g.hook[1] + g.hookTaille < 1080 - 200);
  // mot derrière la tête : cheveux au ras du haut, le mot reste à 30 px du bord ; avec de la place, la taille du style
  assert.equal(g.mdHaut.top, 30);
  assert.ok(g.mdHaut.taille >= 150 && g.mdHaut.taille <= 380, String(g.mdHaut.taille));
  assert.equal(g.mdPlace.taille, 240);
  assert.ok(g.mdPlace.top > 30);
  // CTA : au-dessus de sa tête, centré sur elle ; sans place au-dessus, à côté d'elle (du côté le plus large), jamais sur les sous-titres
  assert.equal(g.ctaDessus.cote, null);
  assert.equal(g.ctaDessus.gauche + g.ctaDessus.largeur / 2, 1100);
  assert.ok(g.ctaDessus.consigne >= 30 && g.ctaDessus.bas < 510);
  assert.equal(g.ctaCote.cote, 'gauche');
  assert.ok(g.ctaCote.gauche >= 0 && g.ctaCote.gauche + g.ctaCote.largeur <= 1300 - 260, JSON.stringify(g.ctaCote));
  assert.ok(g.ctaCote.consigne >= 30 && g.ctaCote.bas + 28 <= 860, JSON.stringify(g.ctaCote));
  // téléphone : dans le cadre
  const [x, y, lw, lh] = g.tel;
  assert.ok(x >= 0 && x + lw <= 1920 && y >= 0 && y + lh <= 1080, String(g.tel));
  fs.rmSync(d, { recursive: true, force: true });
});

test('YouTube : zooms plus doux (échelles du style horizontal passées à la brique zooms) ; reel : défaut de la brique', () => {
  const plan = [{ type: 'zoom', geste: 'adouci', a: 'exercices' }, { type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe2' },
    { type: 'faisceau', a: '@coupe3' }, { type: 'sous_titres', auto: true }];
  const yt = dossier(plan, true);
  let r = lance(YOAN, 'zooms', yt.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(yt.w, 'zooms.json'), 'utf8')).zooms.map((z) => [z.type, z.echelle]), [['rapprochement', 1.06]]);
  yt.fin();
  const reel = dossier(plan, false);
  r = lance(YOAN, 'zooms', reel.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(reel.w, 'zooms.json'), 'utf8')).zooms[0].echelle, undefined);
  reel.fin();
});

test('YouTube : calques en 1920 x 1080, sous-titres posés par le bas, faisceau et plein écran au cadre 16:9', { skip: SANS_SATOSHI }, () => {
  const plan = [{ type: 'faisceau', a: '@coupe1' }, { type: 'plein_ecran', de: '@coupe2', a: 'tous', variante: 'seule', lignes: ['TROIS', 'EXERCICES'] },
    { type: 'faisceau', a: '@coupe3' }, { type: 'sous_titres', auto: true }];
  const yt = dossier(plan, true);
  let r = lance(YOAN, 'calques', yt.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(ST, 'preparer', yt.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ids = JSON.parse(fs.readFileSync(path.join(yt.w, 'calques.json'), 'utf8')).calques.map((c) => c.id);
  assert.ok(ids.includes('st00') && ids.includes('pe0') && ids.includes('fx00'), ids.join(','));
  for (const id of ids) assert.match(page(yt.w, id), /data-width="1920" data-height="1080"/, id);
  const st = page(yt.w, 'st00');
  assert.match(st, /\.grp\{position:absolute;left:260px;bottom:96px;width:1400px;/);
  assert.match(st, /font-size:56px/);
  assert.match(page(yt.w, 'fx00'), /width:3400px;height:2400px/);
  assert.match(page(yt.w, 'pe0'), /width:1920px;height:1080px/);
  yt.fin();
  // Reel : rien ne change (1080 x 1920, sous-titres par le haut, 70 px)
  const reel = dossier(plan, false);
  assert.equal(lance(YOAN, 'calques', reel.w).status, 0);
  assert.equal(lance(ST, 'preparer', reel.w).status, 0);
  const s2 = page(reel.w, 'st00');
  assert.match(s2, /data-width="1080" data-height="1920"/);
  assert.match(s2, /\.grp\{position:absolute;left:100px;top:330px;width:880px;/);
  assert.match(page(reel.w, 'fx00'), /width:2200px;height:3200px/);
  reel.fin();
});

test('YouTube : le format ne se change jamais par style-video.json ; format.py accepte l\'écran partagé', () => {
  const { w, fin } = dossier([{ type: 'sous_titres', auto: true }], false);
  fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify({ style: { format: { largeur: 1920, hauteur: 1080 } } }));
  let r = lance(YOAN, 'valider', w);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /STYLE_VIDEO_CLE_INTERDITE format/);
  fs.rmSync(path.join(w, 'style-video.json'));
  // un fichier d'écran partagé illisible : le format passe quand même (le coin se choisira au rendu, défaut du style)
  fs.writeFileSync(path.join(w, 'ecran-partage.json'), '{}');
  r = lance(FORMAT, 'youtube', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT format=youtube 1920x1080/);
  assert.ok(fs.existsSync(path.join(w, 'format.json')));
  fin();
});
