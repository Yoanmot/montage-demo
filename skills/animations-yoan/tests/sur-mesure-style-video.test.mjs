// Animation sur mesure dans un montage dont style-video.json règle les sous-titres de Yoan (2026-12-05, « Tu as écrit
// commente GUIDE ») : sur-mesure.mjs plantait (STYLE_VIDEO_CLE_INCONNUE sousTitres), parce qu'il charge commun.mjs de
// la bibliothèque de Romain, qui lisait ce fichier écrit pour le moteur de Yoan. Le style de la vidéo s'applique aux
// briques de Yoan ; commun.mjs de Romain garde sa validation (une clé inconnue y reste refusée).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');
const env = (plus = {}) => { const e = { ...process.env, STUDIO_CLIENT: 'yoan', ...plus }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };

function montage(styleVideo) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sm-style-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify(styleVideo));
  fs.mkdirSync(path.join(w, 'sur-mesure'));
  const s = path.join(w, 'sur-mesure', 'essai.mjs');
  fs.writeFileSync(s, `import { M, monteeSaccade } from ${JSON.stringify(pathToFileURL(path.join(SK, 'animations-yoan', 'scripts', 'sur-mesure.mjs')).href)};
console.log(JSON.stringify({ top: M.STYLE.sousTitres.top, montee: typeof monteeSaccade('#x', 0) }));`);
  return { d, w, s, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}

test('sur mesure : un style-video.json qui règle les sous-titres de Yoan ne fait plus planter le script', () => {
  const { s, fin } = montage({ pourquoi: 'essai', style: { sousTitres: { top: 333 } } });
  const r = spawnSync(process.execPath, [s], { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const o = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(o.top, 333, 'le style de la vidéo est appliqué aux briques de Yoan');
  assert.equal(o.montee, 'string');
  fin();
});

test('sur mesure : même chose avec STYLE_VIDEO déjà posé par l\'appelant (yoan.py, sous-titres)', () => {
  const { w, s, fin } = montage({ style: { sousTitres: { top: 321 }, polices: {} } });
  const r = spawnSync(process.execPath, [s], { env: env({ STYLE_VIDEO: path.join(w, 'style-video.json') }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout.trim().split('\n').at(-1)).top, 321);
  fin();
});

test('commun.mjs de Romain : une clé inconnue de style-video.json reste refusée (validation inchangée)', () => {
  const { w, fin } = montage({ style: { sousTitres: { top: 1 } } });
  const commun = pathToFileURL(path.join(SK, 'animations', 'bibliotheque', 'commun.mjs')).href;
  const r = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(commun)}).then(() => console.log('OK'))`],
    { env: { ...env(), STUDIO_CLIENT: 'romain', STYLE_VIDEO: path.join(w, 'style-video.json') }, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /STYLE_VIDEO_CLE_INCONNUE sousTitres/);
  fin();
});
