// Zone sûre d'Instagram chez Yoan (2026-12-10, « chez moi, la safe zone comme pour lui ») : la zone de Romain (x 91 à 990,
// y 237 à 1479, style.json « zoneSure »), contrôlée image par image (moteur/executeur/zone.mjs) et appliquée à ce que le
// moteur calcule (sous-titres et leur hauteur sur un passage, texte natif, CTA, titre du hook). 16:9 : non contrôlé.
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, node, Chrome de HyperFrames ; ~30 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const SANS_SATOSHI = ![path.join(SK, 'animations-yoan', 'moteur', 'style', 'polices', 'Satoshi-Black.woff2'),
  path.join(SK, 'animations', 'bibliotheque', 'styles', 'yoan', 'fonts', 'Satoshi-Black.ttf')].some((f) => fs.existsSync(f))
  && 'Satoshi non posée (police hors dépôt)';
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');
const YOAN = path.join(SK, 'animations-yoan', 'scripts', 'yoan.py');
const ST = path.join(SK, 'sous-titres-yoan', 'scripts', 'sous-titres.py');
const EXE = path.join(SK, 'animations-yoan', 'moteur', 'executeur');
const ZONE = path.join(EXE, 'zone.mjs');
const GESTES = path.join(EXE, 'calques', 'index.mjs');
const STYLE = JSON.parse(fs.readFileSync(path.join(SK, 'animations-yoan', 'moteur', 'style', 'style.json'), 'utf8'));
const env = (o = {}) => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return { ...e, ...o }; };
const lance = (script, ...args) => spawnSync('python3', [script, ...args], { env: env(), encoding: 'utf8' });
const PLAN = (elements) => ({ contrat: 'timeline/1', densite: 'sobre', ambiance: null, elements });
const FAISCEAUX = [{ type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe2' }, { type: 'faisceau', a: '@coupe3' }];
function geste(code, styleVideo) {
  const e = env();
  if (styleVideo) { const f = path.join(os.tmpdir(), `sv-${process.pid}-${Math.random()}.json`); fs.writeFileSync(f, JSON.stringify(styleVideo)); e.STYLE_VIDEO = f; }
  return JSON.parse(execFileSync('node', ['--input-type=module', '-e', `const G = await import(${JSON.stringify(GESTES)}); console.log(JSON.stringify((${code})(G)));`],
    { env: e, encoding: 'utf8' }));
}
function dossier(plan) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zone-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify(plan));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  return { d, w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
// Un calque d'essai : un texte posé en absolu (left, top), visible de l'image 0 à la fin, avec une classe ou un attribut
function calqueTexte(w, id, { left, top, texte = 'TEXTE', attr = '', images = 20 }) {
  const code = `(G) => { const p = { css: '#t{position:absolute;left:${left}px;top:${top}px;font-family:sans-serif;font-size:60px;line-height:1;color:#fff;white-space:nowrap;}',
    html: '<div id="t"${attr}>${texte}</div>', js: '' }; G.ecrireCalque(${JSON.stringify(path.join(w, 'calques', id))}, G.page(${images / 30}, [p], ['inter'], 'transparent'), ['inter'], false); return 1; }`;
  geste(code);
  const cj = path.join(w, 'calques.json'), c = JSON.parse(fs.readFileSync(cj, 'utf8'));
  c.calques.push({ id, source: 'animations', dossier: `calques/${id}`, debut: 100, images, couche: 'devant', ordre: 40 });
  fs.writeFileSync(cj, JSON.stringify(c));
}
const zone = (w, env2) => spawnSync('node', [ZONE, w], { env: env(env2), encoding: 'utf8' });

test('zone sûre : la zone de Romain dans le style de Yoan, nulle en 16:9', () => {
  assert.deepEqual({ ...STYLE.zoneSure, _source: undefined }, { _source: undefined, x0: 91, x1: 990, y0: 237, y1: 1479, boutons: { x0: 990, y0: 997 } });
  assert.equal(STYLE.youtube.zoneSure, null);
  const romain = fs.readFileSync(path.join(SK, 'animations', 'bibliotheque', 'commun.mjs'), 'utf8');
  assert.match(romain, /ZONE_SURE = \{ x0: 91, x1: 990, y0: 237, y1: 1479, boutons: \{ x0: 990, y0: 997 \} \}/);
});

test('zone sûre : un texte hors zone est une faute (calque, texte, élément, images, encre) ; dedans, il passe', () => {
  const x = dossier(PLAN([]));
  calqueTexte(x.w, 'dedans', { left: 300, top: 800 });
  calqueTexte(x.w, 'bas', { left: 300, top: 1500, texte: 'DESSOUS' });
  calqueTexte(x.w, 'droite', { left: 900, top: 800, texte: 'BOUTONS' });
  let r = zone(x.w);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /FAUTE ZONE bas « DESSOUS » \(#t\) : images 100-119, encre x \d+-\d+ y 15\d\d-15\d\d \(\d+ px trop bas ; zone sûre x 91-990, y 237-1479\)/);
  assert.match(r.stdout, /FAUTE ZONE droite « BOUTONS » \(#t\) : images 100-119, .*px trop à droite/);
  assert.ok(!/FAUTE ZONE dedans/.test(r.stdout), r.stdout);
  // en 16:9 (zoneSure nulle, clé youtube) : rien n'est contrôlé
  const sv = path.join(x.d, 'sv.json'); fs.writeFileSync(sv, JSON.stringify({ style: { zoneSure: null } }));
  r = zone(x.w, { STYLE_VIDEO: sv });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /non contrôlée : vidéo 16:9/);
  x.fin();
});

test('zone sûre : mêmes exclusions que Romain (objet, décor marqué, texte invisible ou coupé par son cadre)', () => {
  const x = dossier(PLAN([]));
  calqueTexte(x.w, 'objet', { left: 300, top: 1600, attr: ' class="objet"' });
  calqueTexte(x.w, 'decor', { left: 300, top: 1600, attr: ' data-zone-libre' });
  calqueTexte(x.w, 'invisible', { left: 300, top: 1600, attr: ' style="opacity:0.3"' });
  calqueTexte(x.w, 'horscadre', { left: 1200, top: 800 });
  const r = zone(x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /ZONE OK 4 calque\(s\)/);
  x.fin();
});

test('zone sûre : texte natif, néon et CTA ramenés dedans, et dit', () => {
  const ig = geste(`(G) => G.texteInstagram('x', { lignes: ['une', 'deux', 'trois'] })`);
  assert.ok(ig.top + ig.hauteur + STYLE.hook.secondaire.instagram.padding[2] <= 1479, JSON.stringify(ig));
  assert.match(ig.avis.join(), /texte natif : posé à y \d+ au lieu de 1295/);
  const deux = geste(`(G) => G.texteInstagram('x', { lignes: ['une', 'deux'] })`);
  assert.equal(deux.top, 1330); assert.deepEqual(deux.avis, []);   // le cas courant ne bouge pas
  const neon = geste(`(G) => G.hookSecondaire('e', { lignes: ['UN', 'DEUX'], t: 0, variante: 'presente' })`, { style: { hook: { secondaire: { forme: 'neon', centreY: 1460 } } } });
  assert.match(neon.avis.join(), /hook secondaire : posé à y/);
  const cta = geste(`(G) => G.cta('k', { support: 'camera', mot: 'ABRACADABRANTESQUE', consigne: 'COMMENTE', bas: 'ET JE TE L ENVOIE', tConsigne: 0.1, tMot: 0.3, tBas: 0.5, fin: 2, hautCheveux: 330, hautCheveuxMin: 320 })`);
  assert.match(cta.avis.join(), /CTA : le mot « ABRACADABRANTESQUE » passe à \d+ px/);
  assert.match(cta.avis.join(), /CTA : posé à y 237 au lieu de -?\d+/);
  assert.ok(cta.motTop - STYLE.cta.consigneAuDessus >= 237, cta.motTop);
  // 16:9 : rien n'est borné
  const yt = geste(`(G) => G.texteInstagram('x', { lignes: ['une', 'deux', 'trois'] })`, { style: { zoneSure: null } });
  assert.equal(yt.top, 1295); assert.deepEqual(yt.avis, []);
});

test('zone sûre : sous-titres demandés sous la zone (buste à y 1585) ramenés dedans, dits, puis contrôlés', { skip: SANS_SATOSHI }, () => {
  const x = dossier(PLAN([...FAISCEAUX, { type: 'sous_titres_hauteur', de: 'trois', a: 'tiens', top: 1585 }, { type: 'sous_titres', auto: true }]));
  let r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = lance(ST, 'preparer', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // bas de la zone (1479) moins une ligne (taille x interligne du style : 1400 avec Inter 70 px, 1411 avec SF Pro 58 px)
  const yBas = Math.floor(1479 - STYLE.sousTitres.taille * STYLE.sousTitres.interligne);
  assert.match(r.stdout, new RegExp(`AVERTISSEMENT zone sûre, st\\d\\d : sous-titres demandés à y 1585 : posés à y ${yBas} pour rester dans la zone sûre`));
  const pages = fs.readdirSync(path.join(x.w, 'calques')).filter((d) => d.startsWith('st')).map((d) => fs.readFileSync(path.join(x.w, 'calques', d, 'index.html'), 'utf8')).join('');
  assert.ok(!/top:1585px/.test(pages)); assert.ok(pages.includes(`top:${yBas}px`), `top:${yBas}px`);
  r = lance(YOAN, 'zone', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT zone sûre : tous les textes sont dans la zone sûre/);
  x.fin();
});

test('zone sûre : titre du hook posé trop haut ramené dedans (mesuré), animation sur mesure hors zone refusée', { skip: SANS_SATOSHI }, () => {
  const x = dossier(PLAN([{ type: 'hook', lignes: ['TROIS', 'EXERCICES'], dore: 'EXERCICES', jusqua: '@coupe2', sortie: 'coupe' },
    { type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe3' }, { type: 'sous_titres', auto: true }]));
  fs.writeFileSync(path.join(x.w, 'style-video.json'), JSON.stringify({ style: { hook: { titreFixe: { actif: false }, titre: { tops: [60, 205] } } } }));
  const v = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x406080:s=1080x1920:r=30:d=8.4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(x.d, 'essai.mp4')], { encoding: 'utf8' });
  assert.equal(v.status, 0, v.stderr);
  let r = lance(YOAN, 'calques', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /AVERTISSEMENT zone sûre : le titre du hook descendu de \d+ px/);
  r = lance(YOAN, 'zone', x.w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  x.fin();
  // sur mesure : le moteur ne le borne pas (le monteur l'a écrit), le contrôle le refuse
  const y = dossier(PLAN([...FAISCEAUX, { type: 'sur_mesure', calque: 'calques/sm-bas', de: 'tiens', a: 'verras' }, { type: 'sous_titres', auto: true }]));
  geste(`(G) => { const p = { css: '#q{position:absolute;left:200px;top:1560px;font-size:70px;color:#fff;}', html: '<div id="q">EN BAS</div>', js: '' };
    G.ecrireCalque(${JSON.stringify(path.join(y.w, 'calques', 'sm-bas'))}, G.page(1, [p], ['inter'], 'transparent'), ['inter'], false); return 1; }`);
  r = lance(YOAN, 'calques', y.w);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /FAUTE ZONE sm-bas « EN » \(#q\)/);
  assert.match(r.stdout, /PLAN_REFUSÉ \d+ texte\(s\) hors de la zone sûre d'Instagram/);
  y.fin();
});
