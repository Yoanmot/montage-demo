// Vidéo YouTube horizontale (studio de Yoan, 04/12/2026) : format.json (format.py youtube, brique rendu) pose la
// déclinaison 16:9 de son style (clé « youtube » de style.json) : calques en 1920 x 1080, sous-titres en bas, zooms plus
// doux, coupes franches permises ; hook, CTA, demi-écran, mot derrière la tête et gabarits de motion refusés. Sans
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

test('YouTube : hook, CTA, demi-écran et mot derrière la tête refusés avec ce qu\'on pose à la place', () => {
  const { w, fin } = dossier([
    { type: 'hook', lignes: ['TROIS', 'EXERCICES'], dore: 'EXERCICES', jusqua: '@coupe1', sortie: 'coupe' },
    { type: 'mot_derriere', mot: 'DOS', a: 'dos', jusqua: '@coupe3' },
    { type: 'cta', support: 'camera', mot: 'DOS', consigne: 'COMMENTE', bas: "ET JE T'AIDE EN DM",
      quand: { consigne: 'tiens', mot: 'douze', bas: 'semaines' }, jusqua: '@fin' },
    { type: 'sous_titres', auto: true }], true);
  const r = lance(YOAN, 'valider', w);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /pas de titre derrière la tête en YouTube/);
  assert.match(r.stdout, /pas de CTA au-dessus de la tête en YouTube/);
  assert.match(r.stdout, /pas de mot derrière la tête en YouTube/);
  fin();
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

test('YouTube : calques en 1920 x 1080, sous-titres posés par le bas, faisceau et plein écran au cadre 16:9', () => {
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

test('YouTube : le format ne se change jamais par style-video.json ; format.py refuse l\'écran partagé', () => {
  const { w, fin } = dossier([{ type: 'sous_titres', auto: true }], false);
  fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify({ style: { format: { largeur: 1920, hauteur: 1080 } } }));
  let r = lance(YOAN, 'valider', w);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /STYLE_VIDEO_CLE_INTERDITE format/);
  fs.rmSync(path.join(w, 'style-video.json'));
  fs.writeFileSync(path.join(w, 'ecran-partage.json'), '{}');
  r = lance(FORMAT, 'youtube', w);
  assert.equal(r.status, 3);
  assert.match(r.stdout, /FORMAT_IMPOSSIBLE/);
  assert.ok(!fs.existsSync(path.join(w, 'format.json')));
  fin();
});
