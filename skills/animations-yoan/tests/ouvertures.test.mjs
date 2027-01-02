// Ouvertures de la liste fermée (décision de Yoan du 01/01/2027) : chaque accroche d'un reel d'essai s'ouvre sur un modèle
// du Hook Lab que le moteur sait faire (moteur/briques/ouvertures/modeles.json), recette entière ; cinq versions = cinq
// modèles différents, une famille par vidéo, au plus 2 en commun avec le reel d'essai d'avant (journal des ouvertures),
// « le défaut ici serait X » ; la validation du plan refuse le reste. Puis les calques, le zoom et les sons du modèle.
// Lancer : node --test skills/animations-yoan/tests/ouvertures.test.mjs   (python3, node, ffmpeg ; ~30 s)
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
const CAT = JSON.parse(fs.readFileSync(path.join(SK, 'animations-yoan', 'moteur', 'briques', 'ouvertures', 'modeles.json'), 'utf8'));
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((f) => fs.existsSync(f));
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };
const lance = (...args) => spawnSync('python3', [YOAN, ...args], { env: env(), encoding: 'utf8', timeout: 240000 });
const D = 'le défaut ici serait le titre derrière ta tête, comme les autres versions';
// trois accroches dans la vidéo d'essai (coupes à 0,53 s, 1,97 s et 4,9 s), puis le corps et les deux fins
const PARTIES = { a1: [0, 16], a2: [16, 59], a3: [59, 147], corps: [147, 190], 'fin-essai': [190, 210], 'fin-normale': [210, 227] };
const H1 = { type: 'hook', modele: 'h10-04', jusqua: '@coupe1', sortie: 'coupe', defaut: D,
  titre: [{ p: 'Un essai de ton monteur' }, { g: 'TROIS EXERCICES' }], autocollant: [{ logo: 'claude', nom: 'Claude', a: 'Salut' }] };
const H2 = { type: 'hook', modele: 'h7-05', jusqua: '@coupe2', sortie: 'coupe', defaut: D, voix: [{ p: "c'est un essai" }, { g: 'DE TON MONTEUR.' }] };
const H3 = { type: 'hook', modele: 'h10-03', jusqua: '@coupe3', sortie: 'coupe', defaut: D,
  titre: [{ p: 'Trois exercices pour ton dos' }, { g: 'TOUS LES MATINS' }], mot: { texte: 'SIMPLES', a: 'simples' } };
const PLAN = (hooks) => ({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, elements: [...hooks] });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
function dossier(hooks, { journal, fixe = false, visuels = true } = {}) {
  // titre fixe : chaque accroche a son visuel dès l'image 1 (un par version), sauf s'il est donné ou refusé exprès
  if (fixe && visuels) hooks = hooks.map((h, i) => (h.visuel ? h : { ...h, visuel: { image: `visuel-${i + 1}.png` } }));
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ouvertures-')));
  const w = path.join(d, 'Contenu', 'reel-essai', 'face', 'essai-montage');
  fs.mkdirSync(path.dirname(w), { recursive: true });
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(d, 'Contenu', '_journal-rangement.json'), '{}');
  for (let i = 1; i <= 5; i++) fs.writeFileSync(path.join(w, `visuel-${i}.png`), PNG);
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify(PLAN(hooks)));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  fs.mkdirSync(path.join(w, 'versions'));
  fs.writeFileSync(path.join(w, 'versions', 'versions.json'), JSON.stringify({ version: 1, parties: Object.fromEntries(Object.entries(PARTIES).map(([k, v]) => [k, { images: v }])) }));
  if (journal) fs.writeFileSync(path.join(d, 'Contenu', '_journal-ouvertures.json'), JSON.stringify({ reels: journal }));
  // les tests d'avant le titre fixe (2027-01-02) tournent avec l'ancien comportement, coupé par la vidéo
  if (!fixe) fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify({ style: { hook: { titreFixe: { actif: false } } } }));
  return { w, contenu: path.join(d, 'Contenu'), fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const refuse = (hooks, attendu, o) => {
  const x = dossier(hooks, o);
  try {
    const r = lance('valider', x.w);
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stdout, attendu);
  } finally { x.fin(); }
};

test('catalogue : 8 modèles branchés, les 9 autres du Hook Lab hors liste avec leur raison, aucun tiret cadratin', () => {
  assert.deepEqual(Object.keys(CAT.modeles).sort(), ['h10-01', 'h10-03', 'h10-04', 'h10-12', 'h10-14', 'h13-15c', 'h2-02', 'h7-05', 't0']);
  assert.deepEqual(Object.keys(CAT.hors_liste).sort(), ['h10-05', 'h10-10', 'h2-17', 'h3-04', 'h4-06', 'h7-06', 'h9-09', 'h9-11', 'h9-13']);
  const txt = fs.readFileSync(path.join(SK, 'animations-yoan', 'moteur', 'briques', 'ouvertures', 'modeles.json'), 'utf8');
  assert.ok(!txt.includes('—'));
  for (const [id, m] of Object.entries(CAT.modeles)) assert.ok(m.famille && m.quand && m.recette && m.requis.length && m.defaut_lab, id);
});

test('versions d\'essai : une accroche sans modèle, un modèle en double ou deux de la même famille sont refusés', () => {
  refuse([{ type: 'hook', lignes: ['UN ESSAI', 'DE TON MONTEUR'], dore: 'MONTEUR', jusqua: '@coupe1', sortie: 'coupe' }, H2, H3], /OUVERTURE_REQUISE : l'accroche 1/);
  refuse([H1, H2, { ...H1, jusqua: '@coupe3', autocollant: [{ logo: 'claude', nom: 'Claude', a: 'simples' }] }], /OUVERTURE_EN_DOUBLE : le modèle h10-04 ouvre les accroches 1, 3/);
  const h10_03_a2 = { ...H3, jusqua: '@coupe2', mot: { texte: 'ESSAI', a: 'essai' } };
  refuse([H1, h10_03_a2, { ...H3, modele: 'h10-12' }], /OUVERTURE_MEME_FAMILLE : h10-03 \(accroche 2\) et h10-12 \(accroche 3\)/);
});

test('un modèle hors liste, sans « le défaut ici serait », ou une recette trahie sont refusés avec la raison', () => {
  refuse([{ ...H1, modele: 'h9-13' }, H2, H3], /OUVERTURE_HORS_LISTE : « h9-13 » est hors de la liste fermée \(détouré sur fond doré/);
  refuse([{ ...H1, defaut: 'rien' }, H2, H3], /OUVERTURE_DEFAUT/);
  refuse([H1, { ...H2, voix: [{ p: "c'est un test" }, { g: 'DE TON MONTEUR.' }] }, H3], /« test » affiché, sa voix dit « essai »/);
  refuse([H1, { ...H2, voix: [{ p: "c'est un essai" }, { p: 'de ton monteur.' }] }, H3], /deux polices, toujours/);
  refuse([{ ...H1, titre: [{ p: 'Un essai' }, { g: 'TROIS EXERCICES', a: 'Salut' }] }, H2, H3], /le titre écrit est en place dès l'image 1, sans animation/);
  refuse([H1, H2, { ...H3, mot: { texte: 'SIMPLES', a: 'pour' } }], /« SIMPLES » n'est pas ce que dit sa voix à « pour »/);
  refuse([H1, { ...H2, logos: [{ logo: 'claude', a: 'essai' }] }, H3], /logos n'appartiennent pas à ce modèle/);
});

test('journal : plus de 2 modèles en commun avec le reel d\'essai d\'avant, refusé (les modèles qu\'il n\'a pas eus sont proposés)', () => {
  const avant = { 'reel-d-avant': { le: '2030-01-01T10:00:00+01:00', modeles: { a1: 'h10-04', a2: 'h7-05', a3: 'h10-03' } } };
  refuse([H1, H2, H3], /OUVERTURE_DEJA_SERVIE : h10-03, h10-04, h7-05 ont déjà ouvert le reel d'essai d'avant \(« reel-d-avant »\) : 2 en commun au plus ; les modèles qu'il n'a pas eus : t0, h2-02, h10-01, h10-12, h13-15c, h10-14/, { journal: avant });
});

test('plan valide : calques du modèle, zoom éclair du modèle à la place du zoom d\'ouverture, sons, journal écrit', { skip: !FF && 'ffmpeg absent' }, () => {
  const avant = { 'reel-d-avant': { le: '2030-01-01T10:00:00+01:00', modeles: { a1: 'h10-04', a2: 'h2-02', a3: 'h10-14' } } };
  const x = dossier([H1, H2, H3], { journal: avant });
  try {
    // une vidéo sans personne : la tête n'est pas trouvée, les textes se posent au milieu (avertissement)
    spawnSync(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x404040:s=1080x1920:r=30:d=7.6', '-pix_fmt', 'yuv420p', path.join(path.dirname(x.w), 'essai.mp4')]);
    let r = lance('valider', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    r = lance('zooms', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const Z = JSON.parse(fs.readFileSync(path.join(x.w, 'zooms.json'), 'utf8')).zooms;
    assert.equal(Z.filter((z) => z.type === 'rapprochement').length, 0, 'plan fixe : pas de zoom d\'ouverture sur les accroches des modèles');
    assert.deepEqual(Z.filter((z) => /modèle h10-03/.test(z.pourquoi)).map((z) => [z.type, z.echelle]), [['eclair', 1.2]]);
    r = lance('calques', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const C = JSON.parse(fs.readFileSync(path.join(x.w, 'calques.json'), 'utf8')).calques;
    const ids = C.map((c) => c.id);
    for (const id of ['ouv-a1', 'ouv-a2', 'ouv-a3']) assert.ok(ids.includes(id), id);
    assert.ok(!ids.some((i) => i.startsWith('hook-titre')), 'le titre natif du hook n\'est plus dessiné');
    const page = (id) => fs.readFileSync(path.join(x.w, 'calques', id, 'index.html'), 'utf8');
    assert.match(page('ouv-a1'), /UN ESSAI DE TON MONTEUR|Un essai de ton monteur/);
    assert.match(page('ouv-a1'), /SatoshiB/);
    assert.match(page('ouv-a2'), /vide/);                       // la phrase en transparence, remplie ligne par ligne
    assert.match(page('ouv-a3'), /SIMPLES/);
    const son = (id) => C.find((c) => c.id === id).sons_suggeres.map((s) => path.basename(s.fichier));
    assert.deepEqual(son('ouv-a1'), ['pop-doux.wav']);
    assert.deepEqual(son('ouv-a2'), []);
    assert.deepEqual(son('ouv-a3'), ['whoosh-blow.wav']);
    const J = JSON.parse(fs.readFileSync(path.join(x.contenu, '_journal-ouvertures.json'), 'utf8')).reels;
    assert.deepEqual(J['reel-essai'].modeles, { a1: 'h10-04', a2: 'h7-05', a3: 'h10-03' });
    r = lance('ouvertures', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /## h10-04 : L'autocollant : le titre dès la 1re image  \[famille autocollant ; au reel d'avant\]/);
    assert.match(r.stdout, /h9-13 : détouré sur fond doré/);
  } finally { x.fin(); }
});

// Titre fixe (décision de Yoan du 2027-01-02, audit @growwithmath) : le titre entier dès l'image 1, fixe, même système et
// même place sur chaque reel ; le hook natif et les modèles qui cachent le titre à l'image 1 sont refusés.
// titres au format du titre fixe (6 mots au plus, mot fort de 1 à 3 mots)
const F1 = { ...H1, titre: [{ p: 'Ton monteur' }, { g: 'À L\'ESSAI' }] };
const F3 = { ...H3, titre: [{ p: 'Ton dos' }, { g: 'SANS DOULEUR' }] };
const T0 = (j, titre) => ({ type: 'hook', modele: 't0', jusqua: j, sortie: 'coupe', defaut: D, titre });

test('titre fixe : hook natif, modèles qui cachent le titre à l\'image 1 refusés ; t0 répétable ; famille et reel d\'avant en avertissement', () => {
  const natif = { type: 'hook', lignes: ['UN ESSAI', 'DE TON MONTEUR'], dore: 'MONTEUR', jusqua: '@coupe1', sortie: 'coupe' };
  const a2 = T0('@coupe2', [{ p: 'Deux' }, { g: 'TITRES' }]), a3 = T0('@coupe3', [{ p: 'Trois' }, { g: 'VERSIONS' }]);
  refuse([F1, a2, T0('@coupe3', [{ p: 'Encore' }, { g: 'TITRES' }])], /VERSIONS_SEMBLABLES : les accroches 2, 3 ont le même mot fort/, { fixe: true });
  refuse([natif, a2, a3], /TITRE_FIXE : chez Yoan, le titre entier se lit dès la première image/, { fixe: true });
  refuse([F1, H2, a3], /OUVERTURE_TITRE_CACHE : « h7-05 »/, { fixe: true });
  refuse([F1, T0('@coupe2', [{ p: "c'est un essai" }, { g: 'DE TON MONTEUR' }]), a3], /TITRE_REDIT_LA_VOIX/, { fixe: true });
  refuse([H1, a2, a3], /TITRE_FORMAT : hook h10-04 : 6 mots au plus/, { fixe: true });
  refuse([F1, a2, a3], /VISUEL_REQUIS : l'accroche 1 n'a pas de visuel/, { fixe: true, visuels: false });
  refuse([{ ...F1, visuel: { image: 'visuel-5.png' } }, { ...a2, visuel: { image: 'visuel-5.png' } }, a3], /VERSIONS_SEMBLABLES : les accroches 1, 2 montrent la même capture \(visuel-5.png\)/, { fixe: true });
  refuse([H1, a2, { ...H3, modele: 'h10-12' }], /OUVERTURE_TITRE_CACHE : « h10-12 »/, { fixe: true });
  const avant = { 'reel-d-avant': { le: '2030-01-01T10:00:00+01:00', modeles: { a1: 't0', a2: 'h10-04', a3: 'h10-03' } } };
  const x = dossier([F1, a2, { ...a3, jusqua: '@coupe3' }], { fixe: true, journal: avant });
  try {
    const r = lance('valider', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /OUVERTURE_EN_DOUBLE/);
  } finally { x.fin(); }
});

test('titre fixe : t0 dessiné en deux niveaux à la même place, Inter Display, petite ligne blanche, ligne forte dorée, en place à l\'image 0', { skip: !FF && 'ffmpeg absent' }, () => {
  const x = dossier([F1, T0('@coupe2', [{ p: 'Un titre fixe' }, { g: 'DÈS LE DÉBUT' }]), F3], { fixe: true });
  try {
    spawnSync(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x404040:s=1080x1920:r=30:d=7.6', '-pix_fmt', 'yuv420p', path.join(path.dirname(x.w), 'essai.mp4')]);
    let r = lance('valider', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    r = lance('calques', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const ST = JSON.parse(fs.readFileSync(path.join(SK, 'animations-yoan', 'moteur', 'style', 'style.json'), 'utf8'));
    const TF = ST.hook.titreFixe, C = ST.couleurs;
    for (const id of ['ouv-a1', 'ouv-a2', 'ouv-a3']) {
      const h = fs.readFileSync(path.join(x.w, 'calques', id, 'index.html'), 'utf8');
      assert.match(h, new RegExp(`color:${C[TF.petite.couleur]};font-weight:700;`), id + ' : petite ligne blanche, Inter Display Bold');
      assert.match(h, new RegExp(`color:${C[TF.forte.couleur]};font-weight:900;`), id + ' : ligne forte Inter Display Black dorée');
      assert.match(h, /text-transform:uppercase/); assert.match(h, /"liga" 0/); assert.match(h, /'opsz' 32/);
      assert.match(h, new RegExp(`top:${TF.haut}px`), id + ' : même place sur chaque reel');
      assert.ok(TF.haut >= 1920 * 0.125, 'entier dans le recadrage 3:4 du profil');
      assert.doesNotMatch(h, /id="hduo"/, id);
      assert.match(h, /id="vvi" src="visuel\.png"/, id + ' : visuel en carte dès l\'image 0');
      assert.ok(fs.existsSync(path.join(x.w, 'calques', id, 'visuel.png')), id);
    }
    assert.match(fs.readFileSync(path.join(x.w, 'calques', 'ouv-a2', 'index.html'), 'utf8'), /DÈS LE DÉBUT/);
  } finally { x.fin(); }
});

// Titre à l'écran du head of content (02/01/2027) : « - À l'écran : petite ligne | mot fort » sous chaque accroche du brief,
// recopié en titre_ecran dans versions-brief.json ; il passe avant le titre du plan, pour un reel d'essai comme normal.
test('titre fixe : titre_ecran du brief (reel d\'essai) et ligne « À l\'écran » de l\'accroche retenue (reel normal)', { skip: !FF && 'ffmpeg absent' }, () => {
  const x = dossier([F1, T0('@coupe2', [{ p: 'Titre du plan' }, { g: 'PAS CELUI-LA' }]), F3], { fixe: true });
  try {
    spawnSync(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x404040:s=1080x1920:r=30:d=7.6', '-pix_fmt', 'yuv420p', path.join(path.dirname(x.w), 'essai.mp4')]);
    fs.writeFileSync(path.join(path.dirname(x.w), 'versions-brief.json'), JSON.stringify({ liste: [
      { id: 'v2', titre_ecran: { texte: 'Ton dos tient SANS RAIDEUR', contexte: 'Ton dos tient', fort: 'sans raideur', mots: 5 } }] }));
    let r = lance('valider', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /titre du plan remplacé par le titre à l'écran du brief/);
    r = lance('calques', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const h2 = fs.readFileSync(path.join(x.w, 'calques', 'ouv-a2', 'index.html'), 'utf8');
    assert.match(h2, /Ton dos tient/); assert.match(h2, /SANS RAIDEUR/); assert.doesNotMatch(h2, /PAS CELUI-LA/);
    // reel normal : plus de versions, un seul hook, script.md du contenu avec l'accroche retenue 2
    fs.rmSync(path.join(x.w, 'versions'), { recursive: true });
    fs.writeFileSync(path.join(x.w, 'plan-montage.json'), JSON.stringify({ ...PLAN([T0('@coupe1', [{ p: 'Titre du plan' }, { g: 'PAS CELUI-LA' }])]), coupes: 'franches' }));
    fs.writeFileSync(path.join(x.contenu, 'reel-essai', 'script.md'), [
      '# Reel', '- Accroche retenue : 2 (choisie par Yoan dans son studio)', '', '## Accroches proposées',
      '1. (contre-pied) Première accroche', "   - À l'écran : Pas celle-ci | NON", '2. (promesse) Deuxième accroche',
      "   - À l'écran : Trois exercices | POUR TON DOS", ''].join('\n'));
    r = lance('valider', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    r = lance('calques', x.w);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const h = fs.readFileSync(path.join(x.w, 'calques', 'ouv', 'index.html'), 'utf8');
    assert.match(h, /Trois exercices/); assert.match(h, /POUR TON DOS/); assert.doesNotMatch(h, /PAS CELUI-LA|>NON</);
  } finally { x.fin(); }
});
