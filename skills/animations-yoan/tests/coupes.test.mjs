// Contrôle des coupes du plan (2026-12-06, journal du monteur) :
// - coupes franches voulues (« coupes »: « franches » dans le plan) : plus refusées (« aucun geste ne la cache ») ;
// - un plan filmé en plus posé par la brique b-roll (b-roll.json) cache les coupes qu'il couvre.
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, node, ffmpeg)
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
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };
const valider = (w) => spawnSync('python3', [YOAN, 'valider', w], { env: env(), encoding: 'utf8' });

// Fixture : 4 morceaux, coupes @coupe1 (0,53 s), @coupe2 (1,97 s), @coupe3 (4,9 s) ; mots 7 à 15 = le 3e morceau.
function dossier(plan, extra = {}) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coupes-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, ...extra, elements: plan }));
  return { d, w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
function clip(d) {
  const f = path.join(d, 'clip.mp4');
  const r = spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=108x192:rate=30:duration=4', '-pix_fmt', 'yuv420p', f]);
  assert.equal(r.status, 0, String(r.stderr));
  return f;
}

test('coupes franches : « coupes »: « franches » permet un plan sans aucun geste qui cache les coupes', () => {
  const { w, fin } = dossier([{ type: 'sous_titres', auto: true }], { coupes: 'franches' });
  const r = valider(w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT plan valide/);
  assert.doesNotMatch(r.stdout, /AVERTISSEMENT densité/, 'pas de plancher de gestes en coupes franches');
  fin();
});

test('coupes franches : sans le réglage, une coupe visible reste refusée ; une valeur inconnue est refusée', () => {
  let x = dossier([{ type: 'sous_titres', auto: true }]);
  let r = valider(x.w);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /visible : aucun geste ne la cache/);
  x.fin();
  x = dossier([{ type: 'sous_titres', auto: true }], { coupes: 'franche' });
  r = valider(x.w);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /coupes : « cachees » \(défaut\) ou « franches »/);
  x.fin();
});

test('b-roll : un plan filmé posé par la brique b-roll cache les coupes qu\'il couvre', () => {
  const plan = [{ type: 'faisceau', a: '@coupe1' }, { type: 'sous_titres', auto: true }];
  const sans = dossier(plan);
  let r = valider(sans.w);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /jointure 2 .* visible/);
  assert.match(r.stdout, /jointure 3 .* visible/);
  assert.doesNotMatch(r.stdout, /jointure 1 .* visible/);
  sans.fin();
  const avec = dossier(plan);
  fs.writeFileSync(path.join(avec.w, 'b-roll.json'), JSON.stringify({ brolls: [{ fichier: clip(avec.d), debut: 7, fin: 15, vitesse: 'ajuster' }] }));
  r = valider(avec.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT plan valide/);
  avec.fin();
});

test('b-roll : un b-roll.json pas encore posable est signalé, ses plans ne cachent rien', () => {
  const { w, fin } = dossier([{ type: 'faisceau', a: '@coupe1' }, { type: 'sous_titres', auto: true }]);
  fs.writeFileSync(path.join(w, 'b-roll.json'), JSON.stringify({ brolls: [{ fichier: '/nulle/part.mov', debut: 7, fin: 15 }] }));
  const r = valider(w);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /b-roll.json pas encore posable/);
  assert.match(r.stdout, /jointure 2 .* visible/);
  fin();
});
