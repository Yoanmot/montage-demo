// Décisions de Yoan du 30/12/2026 : sous-titres du montage libre (SF Pro semi-gras, chaque mot qui monte sur sa voix, doré
// sans halo) avec la règle de parcimonie du doré, et « imager le propos » : logo de ce qu'il nomme (logo-nomme), teaser de
// N objets mystère (objets-mystere), grille de posts identiques du montage libre (grille-identiques) qui efface les
// sous-titres (efface_sous_titres sur un motion).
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
const SANS_SATOSHI = ![path.join(SK, 'animations-yoan', 'moteur', 'style', 'polices', 'Satoshi-Black.woff2'),
  path.join(SK, 'animations', 'bibliotheque', 'styles', 'yoan', 'fonts', 'Satoshi-Black.ttf')].some((f) => fs.existsSync(f))
  && 'Satoshi non posée (police hors dépôt)';
const SANS_SF = !fs.existsSync('/System/Library/Fonts/SFNS.ttf') && 'SF Pro absente (pas un Mac)';
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');
const YOAN = path.join(SK, 'animations-yoan', 'scripts', 'yoan.py');
const ST = path.join(SK, 'sous-titres-yoan', 'scripts', 'sous-titres.py');
const STYLE = JSON.parse(fs.readFileSync(path.join(SK, 'animations-yoan', 'moteur', 'style', 'style.json'), 'utf8'));
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };
const lance = (script, ...args) => spawnSync('python3', [script, ...args], { env: env(), encoding: 'utf8' });
const PLAN = (elements) => ({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, elements });
const FAISCEAUX = [{ type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe2' }, { type: 'faisceau', a: '@coupe3' }];
function dossier(plan) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'imager-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify(plan));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  return { w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const page = (w, id) => fs.readFileSync(path.join(w, 'calques', id, 'index.html'), 'utf8');
const st = (dores) => [...FAISCEAUX, { type: 'sous_titres', auto: true, dores }];

test('style : sous-titres du montage libre (SF Pro 640, 58 px, mot par mot depuis un flou, doré sans halo) et règle du doré', () => {
  const T = STYLE.sousTitres;
  assert.equal(STYLE.polices[T.police].fichier, '/System/Library/Fonts/SFNS.ttf');
  assert.equal(STYLE.polices[T.police].poids, 640);
  assert.deepEqual([T.taille, T.interligne, T.interlettrage, T.casse, T.top], [58, 1.16, -0.012, 'minuscules', 330]);
  assert.deepEqual({ ...T.entree, _source: undefined }, { _source: undefined, flou: 6, duree: 0.2, montee: 14, avance: 0.05, courbe: 'power3.out', echelle: 1, mode: 'mot' });
  assert.equal(T.doreHalo, false);
  assert.deepEqual([T.parcimonie.parPhrase, T.parcimonie.groupesParDore, T.parcimonie.motsMax, T.parcimonie.suiteInterdite], [1, 4, 3, true]);
});

test('parcimonie du doré : un par phrase, un groupe sur 4, 3 mots, jamais deux groupes de suite ; dans la règle, il passe', () => {
  const cas = [
    [['essai', 'monteur'], /DORES_MEME_PHRASE : 2 mots dorés dans la même phrase \(essai, monteur\./],
    [[{ a: 'trois', mots: 4 }], /DORES_EXPRESSION_LONGUE : l'expression dorée qui commence à « Trois » fait 4 mots \(au plus 3\)/],
    [['monteur', 'exercices'], /DORES_DE_SUITE : deux groupes dorés de suite/],
    [['essai', 'exercices', 'différence'], /DORES_TROP : 3 groupes dorés sur \d+ groupes de sous-titres \(au plus 2, un sur 4\)/],
  ];
  for (const [dores, attendu] of cas) {
    const x = dossier(PLAN(st(dores)));
    const r = lance(YOAN, 'valider', x.w);
    assert.notEqual(r.status, 0, `${JSON.stringify(dores)} : ${r.stdout}`);
    assert.match(r.stdout + r.stderr, attendu);
    x.fin();
  }
  const x = dossier(PLAN(st(['essai', 'différence'])));
  const r = lance(YOAN, 'valider', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT plan valide/);
  x.fin();
});

test('sous-titres : la page porte SF Pro 640, l\'arrivée mot par mot et le doré sans halo', { skip: SANS_SATOSHI || SANS_SF }, () => {
  const x = dossier(PLAN(st(['différence'])));
  let r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(ST, 'preparer', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const h = page(x.w, 'st00');
  assert.match(h, /@font-face\{font-family:'SF Pro Sous-titres';src:url\('SFNS\.ttf'\);font-weight:640;/);
  assert.match(h, /font-family:'SF Pro Sous-titres';font-weight:640;font-size:58px;line-height:1\.16;/);
  assert.match(h, /letter-spacing:-0\.012em;/);
  assert.match(h, /\.k\{color:#F2B544;\}/, 'doré : la couleur seule');
  assert.match(h, /\{ opacity: 0, filter: 'blur\(6px\)', y: 14 \}, \{ opacity: 1, filter: 'blur\(0px\)', y: 0, duration: 0\.2, ease: 'power3\.out'/);
  assert.match(h, /<span class="m k" id="[^"]+">différence<\/span>/);
  assert.ok(fs.existsSync(path.join(x.w, 'calques', 'st00', 'SFNS.ttf')));
  x.fin();
});

test('imager le propos : logo nommé, objets mystère, grille de posts identiques qui efface les sous-titres', { skip: SANS_SATOSHI || SANS_SF }, () => {
  const x = dossier(PLAN([...FAISCEAUX,
    { type: 'motion', gabarit: 'logo-nomme', support: 'camera', de: 'essai-0.1', a: 'monteur:fin',
      params: { image: 'animations/images/logo.svg', nom: 'Nano Banana 3', entree: { '@': 'essai-0.1' } } },
    { type: 'motion', gabarit: 'objets-mystere', support: 'camera', de: 'trois', a: 'matins:fin',
      params: { n: 2, entrees: [{ '@': 'trois' }, { '@': 'exercices' }], accent: { i: 1, t: { '@': 'simples' } } } },
    { type: 'motion', gabarit: 'grille-identiques', support: 'camera', de: 'tiens', a: 'verras', efface_sous_titres: true,
      params: { entree: { '@': 'tiens' }, haut: [['Tiens', { '@': 'tiens' }]], bas: [['douze', { '@': 'douze' }], ['semaines', { '@': 'semaines' }]] } },
    { type: 'sous_titres', auto: true }]));
  fs.mkdirSync(path.join(x.w, 'animations', 'images'), { recursive: true });
  fs.writeFileSync(path.join(x.w, 'animations', 'images', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#4285F4"/></svg>');
  let r = lance(YOAN, 'valider', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const mo = fs.readdirSync(path.join(x.w, 'calques')).filter((d) => d.startsWith('mo')).sort().map((d) => page(x.w, d));
  assert.equal(mo.length, 3);
  assert.match(mo[0], /<img src="logo-[a-z]+\.svg">/); assert.match(mo[0], />Nano Banana 3</);
  assert.ok(fs.readdirSync(path.join(x.w, 'calques', 'mo0')).some((f) => /^logo-.*\.svg$/.test(f)), 'le logo copié dans le calque');
  assert.equal((mo[1].match(/<svg class="[a-z]+sv"/g) || []).length, 2, 'deux coffres');
  assert.match(mo[1], /rotation: -6/, 'le coffre visé tremble');
  assert.equal((mo[2].match(/class="po"/g) || []).length, 15, 'quinze posts');
  assert.match(mo[2], /Voici 3 conseils pour trouver plus de clients\./);
  assert.match(mo[2], />Tiens<\/span>/); assert.match(mo[2], /> semaines<\/span>/);
  assert.ok(fs.readdirSync(path.join(x.w, 'calques', 'mo2')).some((f) => /^sfns-.*\.ttf$/.test(f)), 'SF Pro copiée dans le calque');
  r = lance(ST, 'preparer', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const tout = fs.readdirSync(path.join(x.w, 'calques')).filter((d) => d.startsWith('st')).map((d) => page(x.w, d)).join('\n')
    .match(/<div class="grp"[^>]*>.*?<\/div>/g).map((g) => g.replace(/<[^>]+>/g, ' ')).join(' ');
  assert.ok(!/douze|semaines/.test(tout), `mots portés par la grille encore sous-titrés : ${tout}`);
  assert.match(tout, /verras/);
  x.fin();
});

test('grille-identiques couvre tout le cadre : une coupe sur laquelle elle finit est cachée (sans faisceau)', () => {
  const grille = (a) => ({ type: 'motion', gabarit: 'grille-identiques', support: 'camera', de: '@coupe3-0.5', a, efface_sous_titres: true,
    params: { entree: { '@': '@coupe3-0.5' }, haut: [], bas: [] } });
  const sans = dossier(PLAN([FAISCEAUX[0], FAISCEAUX[1], { type: 'sous_titres', auto: true }]));
  let r = lance(YOAN, 'valider', sans.w);
  assert.match(r.stdout, /jointure 3 \(@coupe3, [\d.]+ s\) visible/); sans.fin();
  const x = dossier(PLAN([FAISCEAUX[0], FAISCEAUX[1], grille('@coupe3'), { type: 'sous_titres', auto: true }]));
  r = lance(YOAN, 'valider', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr); x.fin();
});
