// Gestes ajoutés après les retours de Yoan du 2026-12-06 (lot B2) : hook secondaire au texte natif d'Instagram (défaut,
// néon en option), titre du hook sur trois lignes, sous-titres à une autre hauteur sur un passage, animation sur mesure
// qui efface les sous-titres, plan filmé dans un téléphone, coupes franches et montage simple.
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, node, ffmpeg ; ~20 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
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
const GESTES = path.join(SK, 'animations-yoan', 'moteur', 'executeur', 'calques', 'index.mjs');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const env = (o = {}) => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return { ...e, ...o }; };
const lance = (script, ...args) => spawnSync('python3', [script, ...args], { env: env(), encoding: 'utf8' });
const PLAN = (elements, plus = {}) => ({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, ...plus, elements });
const FAISCEAUX = [{ type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe2' }, { type: 'faisceau', a: '@coupe3' }];

function dossier(plan) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gestes-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify(plan));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  // hook natif testé ici : titre fixe (2027-01-02) coupé pour ces vidéos
  if (!fs.existsSync(path.join(w, 'style-video.json'))) fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify({ style: { hook: { titreFixe: { actif: false } } } }));
  return { d, w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const page = (w, id) => fs.readFileSync(path.join(w, 'calques', id, 'index.html'), 'utf8');
// Une page des gestes, écrite par node avec le style de la vidéo (STYLE_VIDEO) s'il y en a un
function geste(code, styleVideo) {
  const e = env();
  if (styleVideo) { const f = path.join(os.tmpdir(), `sv-${process.pid}-${Math.random()}.json`); fs.writeFileSync(f, JSON.stringify(styleVideo)); e.STYLE_VIDEO = f; }
  return execFileSync('node', ['--input-type=module', '-e', `const G = await import(${JSON.stringify(GESTES)}); const r = (${code})(G); console.log(JSON.stringify(r));`],
    { env: e, encoding: 'utf8' });
}

test('hook secondaire : texte natif d\'Instagram par défaut (noir, surlignage blanc par ligne, police du système, pas de majuscules)', () => {
  const r = JSON.parse(geste(`(G) => G.hookSecondaire('e', { lignes: ["Utiliser l'IA dans ton contenu", 'sans faire de la merde'], t: 0, variante: 'presente' })`));
  assert.match(r.html, /<div id="eig" data-natif><span>Utiliser l'IA dans ton contenu<\/span><br><span>sans faire de la merde<\/span><\/div>/);
  assert.match(r.css, /font-family:-apple-system,'SF Pro Display',system-ui,'Inter',sans-serif/);
  assert.match(r.css, /font-weight:600;font-size:50px;line-height:70px;/);
  assert.match(r.css, /color:#000000;text-transform:none;/);
  assert.match(r.css, /background:#FFFFFF;padding:6px 20px 8px;border-radius:13px;-webkit-box-decoration-break:clone;box-decoration-break:clone;/);
  assert.match(r.css, /top:1330px;/);   // deux lignes centrées sur y 1400 : le haut du bloc sur sa poitrine, comme ses montages
  assert.match(r.js, /tl\.set\('#eig', \{ opacity: 1 \}, 0\);/);
  // sans trou : chaque surlignage (taille × ~1,19 + 6 + 8 px) est plus haut que l'interligne
  assert.ok(50 * 1.19 + 14 > 70);
  // l'ancien néon reste en option (style-video.json)
  const n = JSON.parse(geste(`(G) => G.hookSecondaire('e', { lignes: ['COMMENT DONNER'], t: 0, variante: 'presente' })`, { style: { hook: { secondaire: { forme: 'neon' } } } }));
  assert.match(n.html, /id="esg"/);
  assert.match(n.css, /text-transform:uppercase/);
});

test('hook : titre en trois lignes alignées par le bas (la dernière reste derrière la tête) ; deux lignes inchangées', () => {
  const l3 = JSON.parse(geste(`(G) => G.hookTitre('h', { lignes: [[["C'EST", 0.02]], [['QUI', 0.1]], [['MAUVAIS', 0.2, true]]] })`));
  assert.deepEqual([...l3.html.matchAll(/top:([\d.]+)px/g)].map((m) => +m[1]), [90.76, 235.76, 380.76]);
  const l2 = JSON.parse(geste(`(G) => G.hookTitre('h', { lignes: [[['QUI', 0.1]], [['MAUVAIS', 0.2, true]]] })`));
  assert.deepEqual([...l2.html.matchAll(/top:([\d.]+)px/g)].map((m) => +m[1]), [235.76, 380.76]);
});

test('hook : trois lignes et secondaire en phrase validés ; quatre lignes, secondaire en capitales ou trop long refusés', () => {
  const hook = (o) => [{ type: 'hook', lignes: ["C'EST PAS L'IA", 'QUI REND TON', 'CONTENU MAUVAIS'], dore: 'MAUVAIS', jusqua: '@coupe2', sortie: 'coupe', ...o },
    { type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe3' }];
  let x = dossier(PLAN(hook({ secondaire: "De l'IA dans ton contenu|sans slop ?" })));
  let r = lance(YOAN, 'valider', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr); x.fin();
  x = dossier(PLAN(hook({ lignes: ['A', 'B', 'C', 'MAUVAIS'] }))); r = lance(YOAN, 'valider', x.w);
  assert.match(r.stdout, /hook : deux ou trois lignes/); x.fin();
  x = dossier(PLAN(hook({ secondaire: 'COMMENT DONNER|TA VOIX' }))); r = lance(YOAN, 'valider', x.w);
  assert.match(r.stdout, /jamais en MAJUSCULES/); x.fin();
  x = dossier(PLAN(hook({ secondaire: 'une ligne beaucoup trop longue pour le texte natif' }))); r = lance(YOAN, 'valider', x.w);
  assert.match(r.stdout, /trop longue \(\d+ car\., 34 au plus\)/); x.fin();
});

test('sous-titres : un passage posé sur le buste, et une animation sur mesure qui efface ceux qu\'elle recouvre', { skip: SANS_SATOSHI }, () => {
  const x = dossier(PLAN([...FAISCEAUX, { type: 'sous_titres_hauteur', de: 'trois', a: 'tiens', top: 'buste' },
    { type: 'sur_mesure', calque: 'calques/sm-x', de: 'tiens', a: 'verras', efface_sous_titres: true }, { type: 'sous_titres', auto: true }]));
  fs.mkdirSync(path.join(x.w, 'calques', 'sm-x'), { recursive: true });
  fs.writeFileSync(path.join(x.w, 'calques', 'sm-x', 'index.html'), '<!doctype html><div id="root"></div>');
  let r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(ST, 'preparer', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const pages = fs.readdirSync(path.join(x.w, 'calques')).filter((d) => d.startsWith('st')).map((d) => page(x.w, d)).join('\n');
  const grp = [...pages.matchAll(/<div class="grp" id="[^"]+"([^>]*)>(.*?)<\/div>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()]);
  const buste = grp.filter(([a]) => /top:1260px/.test(a)).map(([, t]) => t).join(' ');
  assert.match(buste, /3 exercices/);   // nombres dits affichés en chiffres (lot A) assert.match(buste, /matins/);
  assert.ok(!/salut|tiens|douze/.test(buste), buste);
  const tout = grp.map(([, t]) => t).join(' ');
  assert.ok(!/douze|semaines/.test(tout), `mots recouverts par l'animation encore sous-titrés : ${tout}`);
  assert.match(tout, /verras/);
  x.fin();
  // des sous-titres écrits à la main pendant l'animation qui les efface : refusés
  const y = dossier(PLAN([...FAISCEAUX, { type: 'sur_mesure', calque: 'calques/sm-x', de: 'tiens', a: 'verras', efface_sous_titres: true },
    { type: 'sous_titres', depuis: 'tiens', groupes: [['tiens douze']] }]));
  fs.mkdirSync(path.join(y.w, 'calques', 'sm-x'), { recursive: true });
  fs.writeFileSync(path.join(y.w, 'calques', 'sm-x', 'index.html'), '<!doctype html>');
  r = lance(YOAN, 'valider', y.w);
  assert.match(r.stdout, /pendant le animation sur mesure qui efface les sous-titres/);
  y.fin();
});

test('téléphone : la vidéo de la Galerie accélérée dans le mockup d\'iPhone, sur la caméra floutée ; plein écran avec faisceaux', { skip: SANS_SATOSHI }, () => {
  const x = dossier(PLAN([{ type: 'faisceau', a: '@coupe1' }, { type: 'telephone', video: '../scroll.mp4', de: '@coupe2', a: 'tiens', vitesse: 4 },
    { type: 'faisceau', a: '@coupe3' }, { type: 'sous_titres', auto: true }]));
  execFileSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=590x1278:r=60:d=14', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(x.d, 'scroll.mp4')]);
  let r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /tel0 .*\(caméra floutée\)/);
  const c = JSON.parse(fs.readFileSync(path.join(x.w, 'calques.json'), 'utf8')).calques.find((k) => k.id === 'tel0');
  assert.deepEqual(c.plan, { flou: { rayon: 38, assombrir: 0.42 } });
  const dc = path.join(x.w, 'calques', 'tel0');
  assert.ok(fs.existsSync(path.join(dc, 'iphone.png')) && fs.existsSync(path.join(dc, 'clip.mp4')));
  const dur = +execFileSync(FF.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dc, 'clip.mp4')], { encoding: 'utf8' });
  assert.ok(Math.abs(dur - c.images / 30) < 0.2, `clip ${dur} s pour ${c.images / 30} s`);
  const h = page(x.w, 'tel0');
  assert.match(h, /<video id="tvd" src="clip\.mp4" muted playsinline/);
  assert.match(h, /<img id="tfr" src="iphone\.png">/);
  assert.match(h, /border-radius:71px;overflow:hidden/);   // coins de l'écran à l'échelle du cadre (170 px sur 2822)
  x.fin();
  // trop de vidéo demandée : refus clair
  const y = dossier(PLAN([...FAISCEAUX, { type: 'telephone', video: '../scroll.mp4', de: '@coupe2', a: 'tiens', vitesse: 8, debut: 10 }]));
  execFileSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=590x1278:r=30:d=14', '-c:v', 'libx264', '-preset', 'ultrafast', path.join(y.d, 'scroll.mp4')]);
  r = lance(YOAN, 'valider', y.w);
  assert.match(r.stdout, /telephone : il faut [\d.]+ s de vidéo .* elle dure 14\.0 s/);
  y.fin();
  // plein écran : sur le fond du style, entre deux faisceaux (la coupe est cachée)
  const z = dossier(PLAN([{ type: 'faisceau', a: '@coupe1' }, { type: 'telephone', video: '../scroll.mp4', de: '@coupe2', a: '@coupe3', support: 'plein' },
    { type: 'sous_titres', auto: true }]));
  execFileSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=590x1278:r=30:d=14', '-c:v', 'libx264', '-preset', 'ultrafast', path.join(z.d, 'scroll.mp4')]);
  r = lance(YOAN, 'calques', z.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ids = JSON.parse(fs.readFileSync(path.join(z.w, 'calques.json'), 'utf8')).calques.map((k) => k.id);
  assert.deepEqual(ids.filter((i) => i.startsWith('fx')).length, 3, ids.join(','));
  assert.match(page(z.w, 'tel0'), /id="pffs"/);
  z.fin();
});

test('coupes franches : un plan sans geste passe (« coupes »: « franches ») ; valeur inconnue refusée', () => {
  let x = dossier(PLAN([{ type: 'sous_titres', auto: true }], { coupes: 'franches' }));
  let r = lance(YOAN, 'valider', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /AVERTISSEMENT densité/); x.fin();
  x = dossier(PLAN([{ type: 'sous_titres', auto: true }], { coupes: 'nettes' }));
  r = lance(YOAN, 'valider', x.w);
  assert.match(r.stdout, /coupes : « franches »/); x.fin();
});

test('montage simple : un réglage pose sous-titres classiques, coupes franches, aucun geste (plan d\'avant gardé)', () => {
  const x = dossier(PLAN([...FAISCEAUX, { type: 'zoom', geste: 'adouci', a: 'exercices' }, { type: 'sous_titres', auto: true, dores: ['exercices#1'] }]));
  fs.writeFileSync(path.join(x.w, 'style-video.json'), JSON.stringify({ etalonnage: 'eq=contrast=1.02', style: { sousTitres: { top: 330 } } }));
  let r = lance(YOAN, 'simple', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT montage simple : .* caméra seule/);
  const plan = JSON.parse(fs.readFileSync(path.join(x.w, 'plan-montage.json'), 'utf8'));
  assert.equal(plan.coupes, 'franches'); assert.equal(plan.montage, 'simple');
  assert.deepEqual(plan.elements.map((e) => e.type), ['sous_titres']);
  assert.ok(fs.existsSync(path.join(x.w, 'plan-montage.avant-simple.json')));
  const sv = JSON.parse(fs.readFileSync(path.join(x.w, 'style-video.json'), 'utf8'));
  assert.equal(sv.etalonnage, 'eq=contrast=1.02');   // le reste du style de la vidéo est gardé
  assert.equal(sv.style.sousTitres.top, 330);
  assert.equal(sv.style.sousTitres.casse, 'minuscules'); assert.equal(sv.style.sousTitres.motsMax, 4);
  assert.equal(sv.style.sousTitres.entree.mode, 'groupe'); assert.equal(sv.style.sousTitres.crochets.mode, 'encre');
  r = lance(YOAN, 'valider', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(ST, 'preparer', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const st = page(x.w, 'st00');
  assert.match(st, /text-transform:lowercase/);
  assert.doesNotMatch(st, /filter: 'blur\([1-9]/);
  x.fin();
});

test('sous-titres : mot en police de titre + emoji, les mots d\'avant en petit, sans chevaucher le groupe d\'avant', { skip: SANS_SATOSHI }, () => {
  const x = dossier(PLAN([...FAISCEAUX, { type: 'sous_titres', auto: true, titres: [{ a: 'exercices#1', emoji: '🤔' }] }]));
  let r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(ST, 'preparer', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const st = fs.readdirSync(path.join(x.w, 'calques')).filter((d) => d.startsWith('st')).map((d) => page(x.w, d)).join('\n');
  const m = st.match(/<div id="(s\w+)"><span id="\1p">([^<]*)<\/span><div id="\1g"><span id="\1t">([^<]*)<\/span><span id="\1e">🤔<\/span><\/div><\/div>/);
  assert.ok(m, 'groupe titre absent');
  assert.equal(m[3], 'exercices');
  assert.match(m[2], /^3\b/);   // « trois » dit, affiché en chiffre (lot A)
  assert.match(st, /font-family:'Anton'/);
  assert.match(st, /text-transform:uppercase;\s*color:#F2B544/);
  const dirs = fs.readdirSync(path.join(x.w, 'calques')).filter((d) => d.startsWith('st'));
  assert.ok(dirs.some((d) => fs.existsSync(path.join(x.w, 'calques', d, 'Anton-Regular.ttf'))), 'police de titre copiée');
  // le groupe d'avant disparaît quand le titre arrive (groupes successifs, jamais l'un sur l'autre)
  const id = m[1], g = st.match(new RegExp(`tl\\.set\\('#${id}', \\{ opacity: 1 \\}, ([\\d.]+)\\)`))[1];
  const avant = [...st.matchAll(/tl\.set\('#(s\w+)', \{ opacity: 0 \}, ([\d.]+)\)/g)].filter(([, i]) => i !== id && i < id).map(([, , t]) => +t);
  assert.ok(avant.every((t) => t <= +g + 1e-3), `${avant} / ${g}`);
  x.fin();
  // écrit à la main : le titre termine son groupe
  const y = dossier(PLAN([...FAISCEAUX, { type: 'sous_titres', depuis: 'trois', groupes: [['trois exercices simples', 'exercices', { titre: true, emoji: '🤔' }]] }]));
  r = lance(YOAN, 'valider', y.w);
  assert.match(r.stdout, /le titre « exercices » termine le groupe/);
  y.fin();
});

test('recadrer toute la vidéo : cadre.json posé sur l\'original avant les coupes (rendu, aperçu, planche, masques, zooms)', () => {
  const x = dossier(PLAN([...FAISCEAUX, { type: 'sous_titres', auto: true }]));
  let r = lance(YOAN, 'cadre', x.w, '1.1', '0.05', '-0.02');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT cadre : zoom 1\.10/);
  const code = `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(SK, 'rendu', 'scripts'))}); import rendu as R
from pathlib import Path
w = Path(sys.argv[1]); print(json.dumps([R.cadre_camera(w), R.filtre_coupes(w, w / "essai.mp4", R.trouve_ffmpeg(), w / "rendu-cache").split(";")[0]]))`;
  const o = spawnSync('python3', ['-c', code, x.w], { env: env(), encoding: 'utf8' });
  assert.equal(o.status, 0, o.stdout + o.stderr);
  const [cad, tete] = JSON.parse(o.stdout);
  assert.equal(cad, 'crop=980:1744:1:123,scale=1080:1920:flags=lanczos,setsar=1');   // image poussée à droite et vers le haut
  assert.ok(tete.startsWith(`[0:v]${cad},`), tete);
  r = lance(YOAN, 'cadre', x.w, '2', '0', '0');
  assert.equal(r.status, 2);
  r = lance(YOAN, 'cadre', x.w, 'retirer');
  assert.equal(r.status, 0);
  const o2 = spawnSync('python3', ['-c', code, x.w], { env: env(), encoding: 'utf8' });
  assert.deepEqual(JSON.parse(o2.stdout)[0], '');
  x.fin();
});
