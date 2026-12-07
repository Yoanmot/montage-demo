// Le vrai tournage de Yoan du 30/11/2026, rejoué avec de fausses vidéos (mêmes dates de prise, mêmes durées) et les
// textes réels entendus par la transcription (fixtures/tournage-2026-11-30.json) : quatre reels, onze vidéos posées
// d'un coup par AirDrop, tournées hors de l'ordre du plan, « Ton site » dit en six morceaux (dont quatre sur l'écran),
// deux plans où il dicte un message, un plan d'écran sans parole, et cinq prises sautées.
// Ce qu'on vérifie (réglage « indices » de Yoan) : chaque morceau parlé dans son reel, le plan d'écran dans le reel
// tourné juste après lui, les deux plans de dictée demandés avec une proposition de plan, rien dans la Galerie, rien de
// mal rangé ; chez Romain (sans le réglage), le résultat d'avant.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { outil } from '../lib/commun.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const F = JSON.parse(fs.readFileSync(path.join(ICI, 'fixtures', 'tournage-2026-11-30.json'), 'utf8'));
const R = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tournage-30-11-')));
after(() => { if (!process.env.GARDER) fs.rmSync(R, { recursive: true, force: true }); });
const ecrire = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const ff = (args) => {
  const r = spawnSync(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
};

// Ce que le faux modèle « voit » (couleur de la vidéo) : le plan d'écran de ChatGPT (prise 11), et les deux plans de
// dictée (prise 9 pour le premier, 10 pour le second ; la 12, sautée, ne peut pas être proposée). Les autres sont gris : aucune prise reconnue.
const COULEUR = { 'IMG_7954.MOV': 'yellow', 'IMG_7962.MOV': 'magenta', 'IMG_7992.MOV': 'green' };
const TABLE = {
  jaune: { prise: 11, ce_qu_on_voit: "l'écran de ChatGPT, une demande dictée s'écrit", mouvements: ['le texte dicté apparaît'] },
  magenta: { prise: 9, ce_qu_on_voit: 'un message dicté dans un tableau', mouvements: ['il dicte, le texte s\'écrit'] },
  vert: { prise: 10, ce_qu_on_voit: 'il dicte un retour dans une conversation', mouvements: ['il dicte, le texte s\'écrit'] },
};
const PLAN = F.plan.id;
const SITE = 'ton-site-de-coach-sans-agence-en-4', DOMMAGE = 'c-est-dommage-que-ca-existe', MOIS = 'ca-fait-des-mois-que-je-n-utilise-plus';
const COACH = 'ce-coach-bloque-en-2010-contre-ce-coach';

function monter(nom, { suivi = F.suivi, textes = {}, couleurs = {}, seulement = null } = {}) {
  const racine = path.join(R, nom);
  const depot = path.join(racine, 'depot'), media = path.join(racine, 'Contenu'), arrivees = path.join(racine, 'arrivees');
  const home = path.join(racine, 'studio');
  fs.mkdirSync(arrivees, { recursive: true });
  for (const [slug, md] of Object.entries(F.scripts)) {
    ecrire(path.join(depot, 'contenus', slug, 'etat.json'), JSON.stringify({ version: 1, titre: slug, format: 'reel', genre: F.genres[slug] }));
    ecrire(path.join(depot, 'contenus', slug, 'script.md'), md);
  }
  // Le plan créé un peu avant les vidéos (la vraie date de création suit, les dates de prise gardent leurs écarts).
  const premiere = Math.min(...Object.values(F.videos).map((v) => Date.parse(v.pris_le.replace(/(\d\d)(\d\d)$/, '$1:$2'))));
  const decalage = Date.now() - 3600e3 - premiere;
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
  ecrire(path.join(depot, 'tournages', `${PLAN}.json`), JSON.stringify({ ...F.plan, cree_le: iso(premiere + decalage - 600e3) }));
  if (suivi) ecrire(path.join(home, 'tournages', `${PLAN}.json`), JSON.stringify({ version: 1, ...suivi }));
  for (const [n, v] of Object.entries(F.videos)) {
    if (seulement && !seulement.includes(n)) continue;
    const quand = iso(Date.parse(v.pris_le.replace(/(\d\d)(\d\d)$/, '$1:$2')) + decalage);
    ff(['-f', 'lavfi', '-i', `color=c=${couleurs[n] || COULEUR[n] || 'gray'}:s=90x160:r=5:d=${v.duree_s}`, '-f', 'lavfi', '-i', `sine=frequency=220:duration=${v.duree_s}`,
      '-c:a', 'aac', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', 'use_metadata_tags',
      '-metadata', `com.apple.quicktime.creationdate=${quand}`, path.join(arrivees, n)]);
  }
  const config = path.join(home, 'studio.config.json');
  ecrire(config, JSON.stringify({ version: 1, depot_hoc: depot, media, arrivees }));
  const tx = Object.fromEntries(Object.entries(F.videos).map(([n, v]) => [path.parse(n).name, v.texte]));
  return { racine, media, arrivees, home, config, textes: { ...tx, ...textes } };
}

// Les réglages du rangement par plan de Yoan au 30/11 (retirés des fichiers des clients le 07/12/2026, Galerie d'abord) :
// posés pour l'essai par RANGEMENT_REGLAGES ; Romain sans eux.
const REGLAGES_YOAN = JSON.stringify({ ecoute_s: 60, couverture: true, indices: true });
function lancer(s, client) {
  const r = spawnSync(process.execPath, [path.join(ICI, '..', 'ranger.mjs'), '--tournage', PLAN, '--config', s.config], { encoding: 'utf8',
    env: { ...process.env, STUDIO_CLIENT: client, STUDIO_HOME: s.home, RANGEMENT_REGLAGES: client === 'yoan' ? REGLAGES_YOAN : '', RANGEMENT_ATTENTE_S: '0', ARRIVEES_CALME_S: '0',
      RANGEMENT_MODELE: path.join(ICI, 'faux-modele.mjs'), FAUX_MODELE_TABLE: JSON.stringify(TABLE), RANGEMENT_COUPER: path.join(ICI, 'faux-couper.mjs'),
      FAUX_COUPER_TEXTES: JSON.stringify(s.textes) }, timeout: 300000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return r.stdout.trim().split('\n');
}
const dans = (s, slug, type) => { try { return fs.readdirSync(path.join(s.media, slug, type)).filter((n) => !n.startsWith('.')).sort(); } catch { return []; } };
const aRanger = (s) => { try { return JSON.parse(fs.readFileSync(path.join(s.media, '_a-ranger', 'a-ranger.json'), 'utf8')).fichiers; } catch { return []; } };
const galerie = (s) => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(s.media), 'Galerie', 'index.json'), 'utf8')).fichiers; } catch { return []; } };

test('Yoan : le tournage du 30/11 rangé sans erreur, ce qui reste demandé avec une proposition', () => {
  const s = monter('yoan');
  const lignes = lancer(s, 'yoan');
  // Les six morceaux de « Ton site » (dont « Première étape », qui hésitait, rangé par les reels tournés autour).
  assert.deepEqual(dans(s, SITE, 'face'), ['IMG_7974.MOV', 'IMG_7977.MOV', 'IMG_7982.MOV', 'IMG_7983.MOV', 'IMG_7985.MOV', 'IMG_7988.MOV'], lignes.join('\n'));
  assert.deepEqual(dans(s, DOMMAGE, 'face'), ['IMG_7961.MOV']);
  assert.deepEqual(dans(s, MOIS, 'face'), ['IMG_7968.MOV']);
  // Le plan d'écran de ChatGPT : l'image dit prise 11, celle de « C'est dommage », tourné juste après lui.
  assert.ok(lignes.includes(`PLACE IMG_7954.MOV -> ${DOMMAGE}/b-roll`), lignes.join('\n'));
  assert.equal(dans(s, DOMMAGE, 'b-roll').length, 1);
  // Rien dans la Galerie sans contenu.
  assert.equal(galerie(s).filter((f) => !(f.utilisations || []).length).length, 0, JSON.stringify(galerie(s)));
  // Les deux plans de dictée : demandés, l'image propose le plan, avant les reels entendus.
  const ar = aRanger(s);
  assert.deepEqual(ar.map((f) => f.nom).sort(), ['IMG_7962.MOV', 'IMG_7992.MOV']);
  const d1 = ar.find((f) => f.nom === 'IMG_7962.MOV'), d2 = ar.find((f) => f.nom === 'IMG_7992.MOV');
  assert.equal(d1.code, 'parle_sans_texte');
  assert.deepEqual(d1.candidats[0], { slug: COACH, type: 'b-roll', score: 0.5, prise: 9 });
  assert.deepEqual(d2.candidats[0], { slug: COACH, type: 'b-roll', score: 0.5, prise: 10 });
  assert.equal(d1.type_probable, null);
  assert.equal(lignes.at(-1), 'FIN places=9 a_ranger=2');
});

test('Yoan : un plan sans contenu ni voisin reste demandé, jamais rangé dans la Galerie en silence', () => {
  // Le plan d'écran sans voisin (tourné longtemps avant tout le reste) et que l'image ne reconnaît pas.
  const s = monter('seul', { textes: {} });
  fs.rmSync(path.join(s.arrivees, 'IMG_7961.MOV'));
  const env = TABLE.jaune; TABLE.jaune = { prise: null, ce_qu_on_voit: 'un écran', mouvements: [] };
  try {
    const lignes = lancer(s, 'yoan');
    assert.ok(!lignes.some((l) => l.startsWith('GALERIE ')), lignes.join('\n'));
    const e = aRanger(s).find((f) => f.nom === 'IMG_7954.MOV');
    assert.equal(e?.code, 'plan_a_choisir', JSON.stringify(aRanger(s)));
    assert.ok(e.candidats.length >= 1 && e.candidats.every((c) => c.type === 'b-roll'), JSON.stringify(e.candidats));
    // Une prise sautée n'est jamais proposée.
    const sautees = new Set(F.suivi.sautees);
    assert.ok(e.candidats.every((c) => !sautees.has(c.prise)), JSON.stringify(e.candidats));
  } finally { TABLE.jaune = env; }
});

test('Yoan : « c\'est le même plan que la prise 10 » range le plan dans les deux reels', () => {
  // Un plan de dictée sans parole, que l'image et l'ordre donnent tous deux à la prise 10 (« Ce coach ») ; la prise 8 de
  // « Ça fait des mois », sautée, a été marquée « même plan que la prise 10 » dans le plan de tournage.
  const avec = monter('memes', { suivi: { ...F.suivi, memes: { 8: 10 } }, textes: { IMG_7962: '' }, couleurs: { 'IMG_7962.MOV': 'green' }, seulement: ['IMG_7962.MOV'] });
  const l1 = lancer(avec, 'yoan');
  assert.ok(l1.includes(`PLACE IMG_7962.MOV -> ${COACH}/b-roll`), l1.join('\n'));
  assert.ok(l1.includes(`PLACE IMG_7962.MOV -> ${MOIS}/b-roll`), l1.join('\n'));
  assert.equal(dans(avec, MOIS, 'b-roll').length, 1);
  assert.equal(l1.at(-1), 'FIN places=1 a_ranger=0');
  // Sans la marque : seulement « Ce coach ».
  const sans = monter('sans-memes', { textes: { IMG_7962: '' }, couleurs: { 'IMG_7962.MOV': 'green' }, seulement: ['IMG_7962.MOV'] });
  const l2 = lancer(sans, 'yoan');
  assert.ok(l2.includes(`PLACE IMG_7962.MOV -> ${COACH}/b-roll`), l2.join('\n'));
  assert.equal(dans(sans, MOIS, 'b-roll').length, 0);
});

test('Romain (sans le réglage) : le même tournage donne le résultat d\'avant', () => {
  const s = monter('romain', { suivi: null });
  const lignes = lancer(s, 'romain');
  // Les morceaux courts restent à ranger, le plan d'écran part dans la Galerie, comme avant le 30/11.
  assert.deepEqual(dans(s, SITE, 'face'), ['IMG_7982.MOV', 'IMG_7985.MOV']);
  assert.ok(lignes.some((l) => l.startsWith('GALERIE IMG_7954.MOV ')), lignes.join('\n'));
  assert.deepEqual(aRanger(s).map((f) => f.nom).sort(), ['IMG_7962.MOV', 'IMG_7974.MOV', 'IMG_7977.MOV', 'IMG_7983.MOV', 'IMG_7988.MOV', 'IMG_7992.MOV']);
});

test('Yoan : une phrase du texte dite seule, alors que le reel a déjà sa face caméra complète, est demandée (plan ou morceau)', () => {
  // Le plan de « C'est dommage » où il lâche la phrase d'accroche devant l'écran (prise 7), tourné après sa face caméra.
  const phrase = "Putain c'est vraiment bien ça. Dommage que ça existe que dans ChatGPT, franchement le micro.";
  const s = monter('morceau', { textes: { IMG_7962: phrase }, seulement: ['IMG_7961.MOV', 'IMG_7962.MOV'] });
  const lignes = lancer(s, 'yoan');
  assert.deepEqual(dans(s, DOMMAGE, 'face'), ['IMG_7961.MOV'], lignes.join('\n'));
  const e = aRanger(s).find((f) => f.nom === 'IMG_7962.MOV');
  assert.equal(e?.code, 'morceau_ou_plan', JSON.stringify(aRanger(s)));
  assert.deepEqual(e.candidats.map((c) => [c.slug, c.type, c.prise ?? null]), [[DOMMAGE, 'b-roll', 7], [DOMMAGE, 'face', null]]);
});

test('reconnaissance des morceaux courts et des voisins, sur les textes réels', async () => {
  const { reconnaitreFace, texteDuScript, voisins, reelVoisin, FACE } = await import('../lib/reconnaitre.mjs');
  const scripts = F.plan.prises.filter((p) => p.type === 'face').map((p) => p.contenus[0].slug)
    .map((slug) => ({ slug, texte: texteDuScript(F.scripts[slug]) }));
  const r = (n, court) => reconnaitreFace(F.videos[n].texte, scripts, FACE, { couverture: true, court });
  assert.equal(r('IMG_7983.MOV', true).decision, 'place');
  assert.equal(r('IMG_7983.MOV', true).slug, SITE);
  assert.equal(r('IMG_7974.MOV', true).slug, SITE);
  assert.equal(r('IMG_7988.MOV', true).slug, SITE);
  assert.equal(r('IMG_7977.MOV', true).decision, 'ambigu');
  assert.equal(r('IMG_7954.MOV', true).decision, 'sans_parole');   // 4 mots, aucun script : un plan
  for (const n of ['IMG_7974.MOV', 'IMG_7977.MOV', 'IMG_7983.MOV', 'IMG_7988.MOV']) assert.equal(r(n, false).decision, 'sans_parole');
  const m = (h) => Date.parse(`2026-11-30T${h}+01:00`);
  const rec = [{ slug: 'a', debut: m('15:20:00'), fin: m('15:20:08') }, { slug: 'a', debut: m('15:24:00'), fin: m('15:24:07') },
    { slug: 'b', debut: m('15:13:00'), fin: m('15:15:30') }];
  const v = voisins({ debut: m('15:21:40'), fin: m('15:21:44') }, rec);
  assert.deepEqual(v, { avant: { slug: 'a', ecart_s: 92 }, apres: { slug: 'a', ecart_s: 136 } });
  assert.equal(reelVoisin(v), 'a');
  assert.equal(reelVoisin({ avant: { slug: 'a', ecart_s: 10 }, apres: { slug: 'b', ecart_s: 10 } }), null);
  assert.equal(reelVoisin({ avant: null, apres: { slug: 'b', ecart_s: 500 } }), null);
  assert.equal(reelVoisin({ avant: null, apres: { slug: 'b', ecart_s: 100 } }), 'b');
});

test('Yoan : un plan où il parle, que l\'image ne reconnaît pas, propose les plans des reels tournés autour', () => {
  const s = monter('parle-sans-image', { couleurs: { 'IMG_7962.MOV': 'gray' }, seulement: ['IMG_7961.MOV', 'IMG_7962.MOV', 'IMG_7968.MOV'] });
  lancer(s, 'yoan');
  const e = aRanger(s).find((f) => f.nom === 'IMG_7962.MOV');
  assert.equal(e?.code, 'parle_sans_texte', JSON.stringify(aRanger(s)));
  assert.equal(e.type_probable, null);
  // Tourné entre « C'est dommage » (2 min avant) et « Ça fait des mois » (dont le plan, la prise 8, est sauté) :
  // les plans encore à tourner de « C'est dommage » d'abord, puis les reels entendus.
  assert.deepEqual(e.candidats.filter((c) => c.type === 'b-roll').map((c) => [c.slug, c.prise]), [[DOMMAGE, 7], [DOMMAGE, 11]]);
});
