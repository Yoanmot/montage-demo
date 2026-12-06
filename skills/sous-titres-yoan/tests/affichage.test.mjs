// Le texte des sous-titres de Yoan tel qu'il s'affiche (06/12/2026) : les nombres dits en chiffres (« 4 étapes »,
// « 15 € »), le mot à commenter en doré avec ses crochets (même quand les crochets sont coupés ailleurs) et l'emoji
// dit à l'oral à la place du mot. Fonctions seules (affichage.py), puis la page écrite par sous-titres.py sur la vidéo
// d'essai de la brique rendu.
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
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };

function py(code) {
  const r = spawnSync('python3', ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(SCRIPTS)}); import affichage as A\n${code}`],
    { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('chiffres : les nombres dits en chiffres, mot pour mot, sans toucher aux articles ni à « neuf »', () => {
  const cas = {
    'ton site en quatre étapes': 'ton site en 4 étapes',
    'quinze euros par mois': '15 € par mois',
    '20 euros': '20 €',
    'vingt-cinq ans': '25 ans',
    'quatre-vingt-dix-neuf|vues,': '99|vues,',
    'vingt-et-un jours': '21 jours',
    'deux-cents abonnés': '200 abonnés',
    '(quatre,': '(4,',
    'les deux.': 'les 2.',
    'un truc neuf': 'un truc neuf',
    'une seule fois': 'une seule fois',
    'dix pour cent': '10 pour cent',
    'deux-trois trucs': 'deux-trois trucs',
    'des euros': 'des euros',
  };
  const out = py(`print(json.dumps({k: A.chiffres(k) for k in ${JSON.stringify(Object.keys(cas))}}))`);
  assert.deepEqual(out, cas);
  for (const [a, b] of Object.entries(out)) {
    assert.equal(b.replace(/\|/g, ' ').split(' ').length, a.replace(/\|/g, ' ').split(' ').length, `même nombre de mots : ${a}`);
  }
});

test('mots_cta : le mot qui suit « commente », entre guillemets ou non ; ailleurs le même mot reste ordinaire', () => {
  const out = py(`print(json.dumps([sorted(A.mots_cta(*x)) for x in [
    ("alors commente le mot GUIDE et je t'envoie le guide".split(), None),
    (["commente", "«", "mon", "site", "»", "et"], None),
    (["commente", "«", "mon", "site", "»", "et"], "MONSITE"),
    ("le fichier de contexte est simple écris contexte en commentaire".split(), "CONTEXTE"),
    ("tu tapes Vercel et tu écris ton prompt".split(), None),
  ]]))`);
  assert.deepEqual(out, [[4], [2, 3], [2, 3], [7], []]);
});

test('emojis : le premier mot devient l\'emoji, les suivants partent avec leur place dans la voix', () => {
  const out = py(`print(json.dumps([A.emojis("j'ai dit emoji fusée|et voilà", [1, 2, 3, 4, 5, 6], {3: "🚀", 4: None}),
    A.emojis("c'est fini.", [1, 2], {2: "❌"}), A.emojis("rien ici", [1, 2], {9: "❌"})]))`);
  assert.deepEqual(out, [["j'ai dit 🚀|et voilà", [true, true, true, false, true, true]], ["c'est ❌.", [true, true]], ['rien ici', [true, true]]]);
});

// La vidéo d'essai, avec un CTA dit à la place de « Tiens » : « commente douze semaines » ; plan en sous-titres auto.
function dossier(plan, cta = true) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'st-affichage-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  if (cta) {
    const wc = JSON.parse(fs.readFileSync(path.join(w, 'words.cut.json'), 'utf8'));
    wc.words.find((m) => m.text === 'Tiens').text = 'Commente';
    fs.writeFileSync(path.join(w, 'words.cut.json'), JSON.stringify(wc));
  }
  const faisceaux = [1, 2, 3].map((n) => ({ type: 'faisceau', a: `@coupe${n}` }));   // les coupes de la vidéo d'essai, cachées
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, elements: [...faisceaux, ...plan] }));
  return { w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
function preparer(w) {
  const r = spawnSync('python3', [path.join(SCRIPTS, 'sous-titres.py'), 'preparer', w], { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return { sortie: r.stdout, html: fs.readFileSync(path.join(w, 'calques', 'st00', 'index.html'), 'utf8'),
    pilote: JSON.parse(fs.readFileSync(path.join(w, 'animations-yoan', 'sous-titres-pilote.json'), 'utf8')) };
}
const groupes = (html) => [...html.matchAll(/<div class="grp" id="sg\d+">(.*?)<\/div>\n/g)].map(([, g]) =>
  g.replace(/<span class="stcr".*?<\/span><\/span>/g, '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).join(' '));

test('page : chiffres, mot à commenter doré avec crochets (le reste sans crochets), emoji à la place du mot', () => {
  const { w, fin } = dossier([{ type: 'sous_titres', auto: true, emojis: [{ a: 'Salut,', emoji: '👋' }] }]);
  const { sortie, html, pilote } = preparer(w);
  const gs = groupes(html);
  assert.ok(gs.includes('👋,'), JSON.stringify(gs));
  assert.ok(gs.some((g) => /^3 exercices/.test(g)), `« trois » en chiffre : ${JSON.stringify(gs)}`);
  assert.ok(gs.some((g) => /^commente 12\b/.test(g)), JSON.stringify(gs));
  assert.match(sortie, /1 doré\(s\)/);
  const part = pilote[0].parts[0];
  assert.equal(part.crochets, true, 'crochets permis sur ce passage');
  const avecCrochets = part.specs.filter((s) => s[2].crochets);
  assert.deepEqual(avecCrochets.map((s) => s[1]), ['12'], 'seul le mot à commenter a ses crochets');
  assert.equal((html.match(/class="stcr"/g) || []).length, 1, 'une seule paire de crochets dans la page');
  assert.equal(part.mots.length, part.specs.reduce((n, s) => n + s[0].replace(/\|/g, ' ').split(' ').length, 0), 'un mot de la voix par mot affiché');
  fin();
});

test('page : sans « commente » ni réglage, rien de doré ni de crochets ; réglages chiffres et motCta coupables', () => {
  let x = dossier([{ type: 'sous_titres', auto: true }], false);
  let p = preparer(x.w);
  assert.match(p.sortie, /0 doré\(s\)/);
  assert.ok(!/class="stcr"/.test(p.html));
  assert.equal(p.pilote[0].parts[0].crochets, undefined);
  x.fin();
  x = dossier([{ type: 'sous_titres', auto: true }]);
  fs.writeFileSync(path.join(x.w, 'style-video.json'), JSON.stringify({ pourquoi: 'essai', style: { sousTitres: { chiffres: false, motCta: { dore: false } } } }));
  p = preparer(x.w);
  const gs = groupes(p.html);
  assert.ok(gs.some((g) => /^trois exercices/.test(g)) && gs.some((g) => /douze/.test(g)), JSON.stringify(gs));
  assert.match(p.sortie, /0 doré\(s\)/);
  x.fin();
});
