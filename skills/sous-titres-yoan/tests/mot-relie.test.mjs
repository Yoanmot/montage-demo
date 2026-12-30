// Le mot à commenter vient de la ressource reliée au contenu (06/12/2026). Le 01/12, le monteur a demandé « DICTER ou
// DICTEE ? » alors que `ressource-liee.json` disait DICTEE ; la vidéo est partie avec « commente DICTER ». Désormais le
// mot du fichier (`$STUDIO_DEPOT/contenus/<slug>/ressource-liee.json`, champ `mot`) s'affiche tel quel, dans le CTA
// (plan résolu) et dans les sous-titres (le mot doré), même si Yoan dit un autre mot ; un avertissement le dit au
// monteur, qui le signale à Yoan sans question. Sans fichier ou sans `mot` : rien ne change.
// Lancer : node --test skills/sous-titres-yoan/tests/*.test.mjs   (python3, node ; ~10 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const SCRIPTS = path.join(SK, 'sous-titres-yoan', 'scripts');
const YOAN = path.join(SK, 'animations-yoan', 'scripts', 'yoan.py');
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');

function py(code) {
  const r = spawnSync('python3', ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(SCRIPTS)}); import affichage as A\n${code}`],
    { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('mot_relie_affiche : le mot dit devient le mot relié, une expression devient un seul mot, ponctuation gardée', () => {
  const out = py(`print(json.dumps([
    A.mot_relie_affiche("commente dicter.", [False, True], "DICTEE"),
    A.mot_relie_affiche("commente «mon|site» et", [False, True, True, False], "MONSITE"),
    A.mot_relie_affiche("commente mon site»", [False, True, True], "MONSITE"),
    A.mot_relie_affiche("commente guide", [False, True], "GUIDE"),
    A.mot_relie_affiche("rien ici", [False, False], "GUIDE"),
  ]))`);
  assert.deepEqual(out[0], ['commente DICTEE.', [true, true], 'DICTEE.']);
  // coupée sur deux lignes : un seul mot, sur la ligne du premier
  assert.deepEqual(out[1], ['commente «MONSITE»|et', [true, true, false, true], '«MONSITE»']);
  assert.deepEqual(out[2], ['commente MONSITE»', [true, true, false], 'MONSITE»']);
  assert.deepEqual(out[3], ['commente guide', [true, true], null], 'même mot à la casse près : rien ne change');
  assert.deepEqual(out[4], ['rien ici', [true, true], null]);
});

// Un studio d'essai : médias/<slug>/essai-montage (vidéo d'essai où « Tiens » devient « Commente » : « commente douze
// semaines ») et dépôt/contenus/<slug>/ressource-liee.json.
function studio(plan, liaison) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mot-relie-')));
  const slug = 'ma-video';
  const w = path.join(d, 'medias', slug, 'face', 'essai-montage');
  fs.mkdirSync(path.dirname(w), { recursive: true });
  fs.cpSync(FIXTURE, w, { recursive: true });
  const wc = JSON.parse(fs.readFileSync(path.join(w, 'words.cut.json'), 'utf8'));
  wc.words.find((m) => m.text === 'Tiens').text = 'Commente';
  fs.writeFileSync(path.join(w, 'words.cut.json'), JSON.stringify(wc));
  const faisceaux = [1, 2, 3].map((n) => ({ type: 'faisceau', a: `@coupe${n}` }));
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, elements: [...faisceaux, ...plan] }));
  const depot = path.join(d, 'depot');
  fs.mkdirSync(path.join(depot, 'contenus', slug), { recursive: true });
  if (liaison) fs.writeFileSync(path.join(depot, 'contenus', slug, 'ressource-liee.json'), JSON.stringify({ version: 1, ressource: 'sovo', ...liaison }));
  const env = { ...process.env, STUDIO_CLIENT: 'yoan', STUDIO_DEPOT: depot };
  delete env.STYLE_VIDEO; delete env.ENCRE_GLYPHES;
  return { w, env, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const lance = (env, ...args) => spawnSync('python3', args, { env, encoding: 'utf8' });
const groupes = (html) => [...html.matchAll(/<div class="grp" id="sg\d+">(.*?)<\/div>\n/g)].map(([, g]) =>
  g.replace(/<span class="stcr".*?<\/span><\/span>/g, '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).join(' '));

test('sous-titres : le mot doré est celui de la ressource reliée, pas celui que Yoan dit ; sans mot relié, rien ne change', () => {
  let s = studio([{ type: 'sous_titres', auto: true }], { mot: 'PROGRAMME' });
  let r = lance(s.env, path.join(SCRIPTS, 'sous-titres.py'), 'preparer', s.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  let html = fs.readFileSync(path.join(s.w, 'calques', 'st00', 'index.html'), 'utf8');
  let gs = groupes(html);
  // le groupe peut garder la suite de la phrase quand elle tient sur la ligne (SF Pro 58 px depuis le 30/12)
  assert.ok(gs.some((g) => g.startsWith('commente PROGRAMME')), JSON.stringify(gs));
  assert.ok(!gs.some((g) => /\b12\b|douze/.test(g)), 'le mot dit ne s\'affiche plus');
  const part = JSON.parse(fs.readFileSync(path.join(s.w, 'animations-yoan', 'sous-titres-pilote.json'), 'utf8'))[0].parts[0];
  assert.deepEqual(part.specs.filter((x) => x[2].crochets).map((x) => x[1]), ['PROGRAMME'], 'doré avec ses crochets');
  assert.equal(part.mots.length, part.specs.reduce((n, x) => n + x[0].replace(/\|/g, ' ').split(' ').length, 0), 'un mot de la voix par mot affiché');
  s.fin();
  // ressource reliée sans mot (forme du 22/11) : le mot que Yoan dit
  s = studio([{ type: 'sous_titres', auto: true }], {});
  r = lance(s.env, path.join(SCRIPTS, 'sous-titres.py'), 'preparer', s.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  gs = groupes(fs.readFileSync(path.join(s.w, 'calques', 'st00', 'index.html'), 'utf8'));
  assert.ok(gs.some((g) => g.startsWith('commente 12')), JSON.stringify(gs));
  s.fin();
});

test('plan : le CTA prend le mot de la ressource reliée, avec un avertissement à dire à Yoan (pas une question)', () => {
  const cta = { type: 'cta', support: 'camera', mot: 'DOUZE', consigne: 'COMMENTE', bas: "ET JE T'AIDE EN DM",
    quand: { consigne: 'Commente', mot: 'douze', bas: 'semaines' }, jusqua: '@fin' };
  let s = studio([{ type: 'sous_titres', auto: true, jusqua: 'tous' }, cta], { mot: 'DICTEE' });
  let r = lance(s.env, YOAN, 'valider', s.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /AVERTISSEMENT MOT_RELIE : le CTA disait « DOUZE », la ressource reliée à ce contenu attend « DICTEE »/);
  let dev = JSON.parse(fs.readFileSync(path.join(s.w, 'animations-yoan', 'plan-developpe.json'), 'utf8'));
  let c = dev.elements.find((e) => e.type === 'cta');
  assert.equal(c.mot, 'DICTEE');
  assert.equal(c.mot_dit, 'DOUZE');
  const res = JSON.parse(fs.readFileSync(path.join(s.w, 'animations-yoan', 'plan-resolu.json'), 'utf8'));
  assert.equal(res.elements.find((e) => e.type === 'cta').mot, 'DICTEE', 'le calque du CTA lit ce mot');
  s.fin();
  // même mot (casse près) : aucun avertissement ; pas de fichier : le mot du plan
  s = studio([{ type: 'sous_titres', auto: true, jusqua: 'tous' }, { ...cta, mot: 'dictee' }], { mot: 'DICTEE' });
  r = lance(s.env, YOAN, 'valider', s.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /MOT_RELIE/);
  s.fin();
  s = studio([{ type: 'sous_titres', auto: true, jusqua: 'tous' }, cta], null);
  r = lance(s.env, YOAN, 'valider', s.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  dev = JSON.parse(fs.readFileSync(path.join(s.w, 'animations-yoan', 'plan-developpe.json'), 'utf8'));
  assert.equal(dev.elements.find((e) => e.type === 'cta').mot, 'DOUZE');
  s.fin();
});
