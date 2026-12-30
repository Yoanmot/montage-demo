// Style de CETTE vidéo (style-video.json du dossier de montage, 2026-11-19) : le style du client reste le défaut, un
// réglage pour une vidéo change l'étalonnage (rendu, aperçu, planche) et les sous-titres (police, couleur, taille,
// arrivée des mots) de cette vidéo seulement. Sans fichier : rien ne change.
// Lancer : node --test skills/rendu/tests/*.test.mjs   (python3, node et ffmpeg ; aucune vidéo, aucun rendu)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const FIXTURE = path.join(ICI, 'fixture-essai');
const PY = '/usr/bin/python3';
const SATOSHI = path.join(SK, 'animations', 'bibliotheque', 'styles', 'yoan', 'fonts', 'Satoshi-Black.ttf');

function dossier(styleVideo) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'style-video-'));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  if (styleVideo) fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify(styleVideo));
  return w;
}
const env = (o = {}) => { const e = { ...process.env }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return { ...e, ...o }; };

function etalonnage(w, client = 'yoan') {
  const code = `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(SK, 'rendu', 'scripts'))}); import rendu as R
C = R.constantes(R.trouve_node(), R.bibliotheque(), ${w ? 'sys.argv[1]' : 'None'}); print(json.dumps(C["ETALONNAGE"]))`;
  const r = spawnSync(PY, ['-c', code, ...(w ? [w] : [])], { env: env({ STUDIO_CLIENT: client }), encoding: 'utf8' });
  return { code: r.status, sortie: r.stdout.trim(), erreur: r.stdout + r.stderr };
}

test('étalonnage : sans style-video.json, celui du style ; avec, celui de la vidéo (remplacé ou complété)', () => {
  for (const client of ['yoan', 'romain']) {
    const style = JSON.parse(etalonnage(null, client).sortie);
    assert.equal(JSON.parse(etalonnage(dossier(), client).sortie), style, `${client} : sans fichier, rien ne change`);
    assert.equal(JSON.parse(etalonnage(dossier({ style: {} }), client).sortie), style, `${client} : fichier sans étalonnage`);
    const autre = 'colortemperature=temperature=5800:mix=0.30,eq=contrast=1.02';
    assert.equal(JSON.parse(etalonnage(dossier({ etalonnage: autre }), client).sortie), autre);
    assert.equal(JSON.parse(etalonnage(dossier({ etalonnage_en_plus: 'eq=brightness=0.04' }), client).sortie), `${style},eq=brightness=0.04`);
  }
});

test('étalonnage : une chaîne fausse ou une clé inconnue est refusée tout de suite', () => {
  const faux = etalonnage(dossier({ etalonnage: 'pasunfiltre=3' }));
  assert.equal(faux.code, 3); assert.match(faux.erreur, /STYLE_VIDEO_ETALONNAGE_FAUX/);
  const cle = etalonnage(dossier({ etalonage: 'eq=contrast=1' }));
  assert.equal(cle.code, 3); assert.match(cle.erreur, /STYLE_VIDEO_CLE_INCONNUE etalonage/);
});

function sousTitresYoan(w) {
  const r = spawnSync('python3', [path.join(SK, 'sous-titres-yoan', 'scripts', 'sous-titres.py'), 'preparer', w],
    { env: env({ STUDIO_CLIENT: 'yoan' }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return fs.readFileSync(path.join(w, 'calques', 'st00', 'index.html'), 'utf8');
}
const arrivees = (html) => [...html.matchAll(/tl\.fromTo\('#sg(\d+)m(\d+)t?', \{ opacity: 0, filter: 'blur\((\d+)px\)'([^}]*)\}, \{[^}]*duration: ([\d.]+)[^}]*\}, ([\d.]+)\)/g)]
  .map(([, g, m, flou, de, duree, t]) => ({ g: +g, m: +m, flou: +flou, de: de.trim(), duree: +duree, t: +t }));

// Groupes affichés d'une page : [[mots de la ligne 1], [ligne 2]...] par groupe
const groupesPage = (html) => [...html.matchAll(/<div class="grp" id="sg\d+">(.*?)<\/div>/g)].map(([, g]) =>
  g.split(/<span class="saut"[^>]*><\/span>/).map((l) => l.replace(/<span class="stcr".*?<\/span><\/span>/g, '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean)));
const ANCIEN = { police: 'satoshi', casse: 'capitales', taille: 70, interligne: 1.12, interlettrage: 0, doreHalo: true, motsMax: 6, ligneMax: 700, deuxLignes: 14,
  ombre: '0 2px 12px rgba(0,0,0,0.28)', entree: { mode: 'mot', flou: 14, duree: 0.22, montee: 0 }, crochets: { afficher: true, mode: 'capitales' } };
// le défaut du 30/11 au 30/12 (Inter 800, la ligne d'un coup), repris par le montage simple
const INTER = { police: 'interSousTitres', taille: 70, interligne: 1.12, interlettrage: 0, doreHalo: true,
  entree: { flou: 0, duree: 0.06, montee: 0, avance: 0.04, courbe: 'power2.out', mode: 'groupe' } };

test('sous-titres de Yoan : le défaut du 2026-12-30 (SF Pro 640 en minuscules, chaque mot sur sa voix, doré sans halo, 4 mots)', () => {
  const html = sousTitresYoan(dossier());
  assert.equal(sousTitresYoan(dossier()), html, 'deux préparations sans réglage : même page');
  assert.equal(sousTitresYoan(dossier({ pourquoi: 'rien pour les sous-titres', etalonnage: 'eq=contrast=1.02' })), html,
    'un réglage d\'étalonnage seul ne touche pas aux sous-titres');
  assert.match(html, /@font-face\{font-family:'SF Pro Sous-titres';src:url\('SFNS\.ttf'\);font-weight:640;/);
  assert.match(html, /\.grp\{[^}]*top:330px;[^}]*font-family:'SF Pro Sous-titres';font-weight:640;font-size:58px;line-height:1\.16;[^}]*text-transform:lowercase;\s*letter-spacing:-0\.012em;text-shadow:0 2px 3px rgba\(0,0,0,0\.55\), 0 2px 14px rgba\(0,0,0,0\.6\);\}/);
  const gs = groupesPage(html);
  assert.ok(gs.length >= 6, `${gs.length} groupes`);
  assert.ok(gs.every((g) => g.length === 1 && g[0].length <= 4), `une ligne de 4 mots au plus : ${JSON.stringify(gs)}`);
  assert.ok(gs.flat(2).every((w) => w === w.toLowerCase()), 'texte écrit en minuscules');
  const a = arrivees(html);
  assert.ok(a.length >= 20 && a.every((x) => x.flou === 6 && x.duree === 0.2 && x.de === ', y: 14'), 'flou 6 px, montée de 14 px, 0,2 s');
  assert.ok([...new Set(a.map((x) => x.g))].some((g) => new Set(a.filter((x) => x.g === g).map((x) => x.t)).size > 1), 'chaque mot sur sa voix');
  assert.match(html, /ease: 'power3\.out'/);
  // le plan d'essai demande un doré : il reste doré (demande du plan), couleur seule, sans crochets (style)
  assert.match(html, /<span class="m k" id="sg\d+m\d+">exercices<\/span>/);
  assert.match(html, /\.k\{color:#F2B544;\}/);
  assert.doesNotMatch(html, /class="stcr"/, 'aucun crochet par défaut');
  // l'ancien défaut (Inter 800, la ligne d'un coup) reste un réglage
  const inter = sousTitresYoan(dossier({ style: { sousTitres: INTER } }));
  assert.match(inter, /\.grp\{[^}]*font-family:'Inter';font-weight:800;font-size:70px;line-height:1\.12;[^}]*text-transform:lowercase;\s*text-shadow:/);
  const ai = arrivees(inter);
  assert.ok(ai.length >= 20 && ai.every((x) => x.flou === 0 && x.duree === 0.06 && x.de === ''), 'sans flou, 0,06 s');
  for (const g of new Set(ai.map((x) => x.g))) assert.equal(new Set(ai.filter((x) => x.g === g).map((x) => x.t)).size, 1, `groupe ${g} : la ligne arrive d'un coup`);
});

test('sous-titres de Yoan : crochets, mot à mot et ancien style sur demande pour une vidéo', { skip: !fs.existsSync(SATOSHI) && 'Satoshi non posée' }, () => {
  const cr = sousTitresYoan(dossier({ style: { sousTitres: { crochets: { afficher: true } } } }));
  assert.match(cr, /<span class="stcr" id="sg\d+cr">/, 'crochets autour du doré quand il les demande');
  const mot = arrivees(sousTitresYoan(dossier({ style: { sousTitres: { entree: { mode: 'mot' } } } })));
  assert.ok([...new Set(mot.map((x) => x.g))].some((g) => new Set(mot.filter((x) => x.g === g).map((x) => x.t)).size > 1), 'mot à mot : chaque mot sur sa voix');

  const ancien = sousTitresYoan(dossier({ style: { sousTitres: ANCIEN } }));
  assert.match(ancien, /font-family:'Satoshi';font-weight:900;font-size:70px;[^}]*text-transform:uppercase;/);
  assert.match(ancien, /<span class="stcr"/);
  const a0 = arrivees(ancien);
  assert.ok(a0.length >= 20 && a0.every((x) => x.flou === 14 && x.duree === 0.22), 'ancien style : flou 14 px en 0,22 s');
  assert.ok(groupesPage(ancien).flat(2).every((w) => w === w.toUpperCase()), 'ancien style : texte en capitales');
  assert.ok(groupesPage(ancien).some((g) => g.length === 2), 'ancien style : groupes sur deux lignes au-delà de 14 caractères');

  const simple = arrivees(sousTitresYoan(dossier({ style: { sousTitres: { ...ANCIEN, entree: { mode: 'mot', flou: 0, duree: 0.06, montee: 0 } } } })));
  assert.equal(simple.length, a0.length);
  assert.deepEqual(simple.map((x) => x.t), a0.map((x) => x.t), 'mêmes instants : chaque mot arrive toujours sur sa voix');
});

test('sous-titres de Yoan : groupes écrits à la main en capitales, affichés en minuscules ; casse inconnue refusée', () => {
  const w = dossier();
  const plan = JSON.parse(fs.readFileSync(path.join(w, 'plan-montage.json'), 'utf8'));
  const mots = JSON.parse(fs.readFileSync(path.join(w, 'words.cut.json'), 'utf8')).words.slice(0, 3).map((m) => m.text.toUpperCase());
  plan.elements = [...plan.elements.filter((e) => e.type !== 'sous_titres'), { type: 'sous_titres', depuis: 'w0', groupes: [[mots.join(' ')]] }];
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify(plan));
  const html = sousTitresYoan(w);
  assert.match(html, /text-transform:lowercase;/, 'la page écrit la casse du style, sans retouche du calque');
  const w2 = dossier({ style: { sousTitres: { casse: 'petites' } } });
  const r = spawnSync('python3', [path.join(SK, 'sous-titres-yoan', 'scripts', 'sous-titres.py'), 'preparer', w2], { env: env({ STUDIO_CLIENT: 'yoan' }), encoding: 'utf8' });
  assert.notEqual(r.status, 0); assert.match(r.stdout + r.stderr, /casse « petites »/);
});

test('sous-titres de Yoan : couleur, taille et autre police pour une vidéo', { skip: !fs.existsSync(SATOSHI) && 'Satoshi non posée' }, () => {
  const anton = path.join(SK, 'animations-yoan', 'moteur', 'style', 'polices', 'Anton-Regular.ttf');
  const w = dossier({ style: {
    polices: { videoPolice: { fichier: anton, famille: 'Anton', poids: 400 } },
    sousTitres: { police: 'videoPolice', taille: 60, interligne: 1.12, couleur: '#FFFFFF', couleurDore: '#7FD1FF', doreHalo: true } } });
  const html = sousTitresYoan(w);
  assert.match(html, /font-family:'Anton';font-weight:400;font-size:60px;line-height:1\.12;color:#FFFFFF;/);
  assert.match(html, /\.k\{color:#7FD1FF;text-shadow:0 0 [^;]*rgba\(127,209,255,/);
  assert.ok(fs.existsSync(path.join(w, 'calques', 'st00', 'Anton-Regular.ttf')), 'la police est copiée à côté de la page');
  assert.ok(fs.readdirSync(path.join(w, 'animations-yoan')).some((f) => /^glyphes-.*\.json$/.test(f)), 'mesures de la police faites');
});

test('sous-titres de Romain : SOUS_TITRES de la vidéo lus par commun.mjs seulement avec STYLE_VIDEO', () => {
  const commun = pathToFileURL(path.join(SK, 'animations', 'bibliotheque', 'commun.mjs')).href;
  const lit = (e) => JSON.parse(execFileSync('node', ['--input-type=module', '-e',
    `const m = await import(${JSON.stringify(commun)}); console.log(JSON.stringify({ st: m.SOUS_TITRES, et: m.ETALONNAGE }))`], { env: env(e), encoding: 'utf8' }));
  const ref = lit({ STUDIO_CLIENT: 'romain' });
  const w = dossier({ style: { SOUS_TITRES: { taille: 0.05, entree: { duree: 0.05 } } } });
  const sv = lit({ STUDIO_CLIENT: 'romain', STYLE_VIDEO: path.join(w, 'style-video.json') });
  assert.equal(sv.st.taille, 0.05); assert.equal(sv.st.entree.duree, 0.05);
  assert.equal(sv.st.entree.montee, ref.st.entree.montee, 'le reste du style ne bouge pas');
  assert.equal(sv.et, ref.et, 'l\'étalonnage passe par le rendu, pas par commun.mjs');
  assert.deepEqual(lit({ STUDIO_CLIENT: 'romain', STYLE_VIDEO: path.join(dossier(), 'style-video.json') }), ref, 'fichier absent : rien ne change');
});
