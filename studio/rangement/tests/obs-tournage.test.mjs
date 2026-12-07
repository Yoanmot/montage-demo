// Le vrai tournage de Yoan du 29/11/2026, rejoué avec de fausses vidéos et les textes réels (fixtures) : deux reels en
// écran partagé, deux paires de l'enregistreur (webcam du Mac et écran, une vidéo par source, même son). Ce qu'on
// vérifie : une seule écoute par paire (la caméra ; l'écran suit par l'horodatage), le début seulement d'une prise
// longue, la prise improvisée rangée dans le bon reel, les vrais scores dans « À ranger », et plus d'attente de 10 s
// pour des fichiers posés à la main (déjà immobiles).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isoZurich, outil } from '../lib/commun.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const F = JSON.parse(fs.readFileSync(path.join(ICI, 'fixtures', 'tournage-2026-11-29.json'), 'utf8'));
const R = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'obs-tournage-')));
after(() => fs.rmSync(R, { recursive: true, force: true }));
const ecrire = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const ff = (args) => {
  const r = spawnSync(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
};
const meta = (d) => ['-movflags', 'use_metadata_tags', '-metadata', `com.apple.quicktime.creationdate=${isoZurich(d).replace(/:(\d\d)$/, '$1')}`];
const video = (f, taille, d, { son = true, duree = 3 } = {}) => ff(['-f', 'lavfi', '-i', `color=c=gray:s=${taille}:r=30:d=${duree}`,
  ...(son ? ['-f', 'lavfi', '-i', `sine=frequency=220:duration=${duree}`, '-c:a', 'aac', '-shortest'] : []),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...meta(d), f]);

const CE_COACH = 'ce-coach-allait-embaucher-quelqu', IDEES = 'tes-meilleures-idees-de-contenu';
const H1 = '2026-11-29 17-39-29', H2 = '2026-11-29 17-46-27';

function monter(nom, { longue = false, camMuette = false } = {}) {
  const racine = path.join(R, nom);
  const depot = path.join(racine, 'depot'), media = path.join(racine, 'Contenu'), arrivees = path.join(racine, 'arrivees');
  fs.mkdirSync(arrivees, { recursive: true });
  for (const [slug, md] of Object.entries(F.scripts)) {
    ecrire(path.join(depot, 'contenus', slug, 'etat.json'), JSON.stringify({ version: 1, titre: slug, format: 'reel', genre: 'face-camera' }));
    ecrire(path.join(depot, 'contenus', slug, 'script.md'), md);
  }
  const creeLe = new Date(Math.floor(Date.now() / 1000) * 1000 - 600e3);
  const prise = (n, slug) => ({ n, type: 'face', genre: 'ecran_partage', mindmap: `https://ressources.yoanmottier.com/m/${slug}/`,
    contenus: [{ slug, usages: [] }], lieu: 'ton bureau', materiel: ['ton Mac'], ce_qu_on_voit: 'toi et ta mindmap', mouvements: [],
    duree_s: 60, deja_en_bibliotheque: null });
  ecrire(path.join(depot, 'tournages', 'obs.json'), JSON.stringify({ version: 1, id: 'obs', cree_le: isoZurich(creeLe),
    contenus: [CE_COACH, IDEES], duree_estimee_min: 15, prises: [prise(1, CE_COACH), prise(2, IDEES)] }));
  const d1 = new Date(creeLe.getTime() + 60e3), d2 = new Date(creeLe.getTime() + 120e3);
  const duree1 = longue ? 80 : 3;
  video(path.join(arrivees, `${H1} cam.mov`), '640x360', d1, { duree: duree1, son: !camMuette });
  video(path.join(arrivees, `${H1} screen.mov`), '394x364', d1, { duree: duree1 });
  video(path.join(arrivees, `${H2} cam.mov`), '640x360', d2);
  video(path.join(arrivees, `${H2} screen.mov`), '394x364', d2);
  const config = path.join(racine, 'studio.config.json');
  ecrire(config, JSON.stringify({ version: 1, depot_hoc: depot, media, arrivees }));
  const traces = { noms: path.join(racine, 'trace.txt'), durees: path.join(racine, 'durees.txt'), sondage: path.join(racine, 'sondage.txt') };
  return { racine, media, arrivees, config, traces };
}

// Les caméras disent le texte réel ; chaque écran dit la même chose que sa caméra (même micro).
const TEXTES = {
  [`${H1} cam`]: F.transcriptions[`${H1} cam`], [`${H1} screen`]: F.transcriptions[`${H1} cam`],
  [`${H2} cam`]: F.transcriptions[`${H2} cam`], [`${H2} screen`]: F.transcriptions[`${H2} cam`],
};

// Réglages du rangement par plan de Yoan (retirés des fichiers des clients le 07/12/2026) : posés pour l'essai.
const REGLAGES_YOAN = JSON.stringify({ ecoute_s: 60, couverture: true, indices: true });
function lancer(s, client, { env = {} } = {}) {
  const debut = Date.now();
  const r = spawnSync(process.execPath, [path.join(ICI, '..', 'ranger.mjs'), '--tournage', 'obs', '--config', s.config], { encoding: 'utf8',
    env: { ...process.env, STUDIO_CLIENT: client, RANGEMENT_REGLAGES: client === 'yoan' ? REGLAGES_YOAN : '', STUDIO_HOME: path.join(s.racine, 'studio'), RANGEMENT_ATTENTE_S: '0', ARRIVEES_CALME_S: '0',
      RANGEMENT_MODELE: path.join(ICI, 'faux-modele.mjs'), FAUX_MODELE_TABLE: '{}', RANGEMENT_COUPER: path.join(ICI, 'faux-couper.mjs'),
      FAUX_COUPER_TEXTES: JSON.stringify(TEXTES), FAUX_COUPER_TRACE: s.traces.noms, FAUX_COUPER_DUREES: s.traces.durees,
      FAUX_COUPER_SONDAGE: s.traces.sondage, COUPER_SONDAGE_MS: '', ...env } });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return { lignes: r.stdout.trim().split('\n'), ms: Date.now() - debut };
}
const lignesDe = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : []);
const dans = (s, slug, type) => { try { return fs.readdirSync(path.join(s.media, slug, type)).filter((n) => !n.startsWith('.')).sort(); } catch { return []; } };

test('Yoan : chaque paire dans son reel, une seule écoute par paire, le début seulement de la prise longue', () => {
  const s = monter('yoan', { longue: true });
  const { lignes } = lancer(s, 'yoan');
  for (const [h, slug] of [[H1, CE_COACH], [H2, IDEES]]) {
    assert.ok(lignes.includes(`PLACE ${h} cam.mov -> ${slug}/face`), lignes.join('\n'));
    assert.ok(lignes.includes(`PLACE ${h} screen.mov -> ${slug}/ecran`), lignes.join('\n'));
    assert.deepEqual(dans(s, slug, 'face'), [`${h} cam.mov`]);
    assert.deepEqual(dans(s, slug, 'ecran'), [`${h} screen.mov`]);
  }
  assert.equal(lignes.at(-1), 'FIN places=4 a_ranger=0');
  // Deux écoutes, les deux caméras ; aucun écran.
  assert.deepEqual(lignesDe(s.traces.noms).sort(), [`${H1} cam`, `${H2} cam`]);
  // La prise de 80 s n'est écoutée que sur ses 60 premières secondes ; celle de 3 s en entier.
  const durees = Object.fromEntries(lignesDe(s.traces.durees).map((l) => l.split('\t')).map(([n, d]) => [n, Number(d)]));
  assert.ok(durees[`${H1} cam`] <= 60.5 && durees[`${H1} cam`] >= 59, JSON.stringify(durees));
  assert.ok(durees[`${H2} cam`] >= 2.9 && durees[`${H2} cam`] <= 3.1, JSON.stringify(durees));
  // La brique demande où en est la transcription chaque seconde (au lieu de 4).
  assert.deepEqual([...new Set(lignesDe(s.traces.sondage))], ['1000']);
});

test('Romain : vidéo entière, chaque vidéo écoutée, la prise improvisée reste à ranger (rien ne change)', () => {
  const s = monter('romain', { longue: true });
  const { lignes } = lancer(s, 'romain');
  assert.deepEqual(lignesDe(s.traces.noms).sort(), [`${H1} cam`, `${H1} screen`, `${H2} cam`, `${H2} screen`]);
  const durees = Object.fromEntries(lignesDe(s.traces.durees).map((l) => l.split('\t')).map(([n, d]) => [n, Number(d)]));
  assert.ok(durees[`${H1} cam`] >= 79.5, JSON.stringify(durees));
  assert.ok(lignes.some((l) => l.startsWith(`A_RANGER ${H1} cam.mov`)), lignes.join('\n'));
  assert.ok(lignes.includes(`PLACE ${H2} cam.mov -> ${IDEES}/face`), lignes.join('\n'));
});

test('Yoan : caméra sans son, l\'écran est écouté à sa place et la caméra le suit', () => {
  const s = monter('cam-muette', { camMuette: true });
  const { lignes } = lancer(s, 'yoan');
  assert.ok(lignes.includes(`PLACE ${H1} cam.mov -> ${CE_COACH}/face`), lignes.join('\n'));
  assert.ok(lignes.includes(`PLACE ${H1} screen.mov -> ${CE_COACH}/ecran`), lignes.join('\n'));
  assert.deepEqual(lignesDe(s.traces.noms).sort(), [`${H1} screen`, `${H2} cam`]);
});

test('Yoan : texte pas reconnu, « À ranger » propose les reels dans l\'ordre de ce qui a été entendu, avec les vrais scores', () => {
  const s = monter('melange');
  // Un texte qui ressemble un peu plus à « tes meilleures idées » qu'à l'autre, sans assez de mots pour trancher.
  const texte = "Bon alors aujourd'hui je vais te parler de plein de choses, de mes clients, de contenu, de base de données et de questions, et puis on verra bien ce qui sort de tout ça pour la suite.";
  const { lignes } = lancer(s, 'yoan', { env: { FAUX_COUPER_TEXTES: JSON.stringify({ ...TEXTES, [`${H1} cam`]: texte, [`${H1} screen`]: texte }) } });
  assert.ok(lignes.some((l) => l.startsWith(`A_RANGER ${H1} cam.mov`)), lignes.join('\n'));
  const j = JSON.parse(fs.readFileSync(path.join(s.media, '_a-ranger', 'a-ranger.json'), 'utf8'));
  for (const nom of [`${H1} cam.mov`, `${H1} screen.mov`]) {
    const c = j.fichiers.find((f) => f.nom === nom).candidats;
    assert.deepEqual(c.map((x) => x.slug), [IDEES, CE_COACH], JSON.stringify(c));
    assert.ok(c.every((x) => x.score !== 0.5) && c[0].score > c[1].score, JSON.stringify(c));
  }
});

test('Yoan : des fichiers posés à la main et déjà immobiles se rangent sans l\'attente de 10 s', () => {
  const s = monter('attente');
  spawnSync('/bin/sleep', ['1.2']);
  const { lignes, ms } = lancer(s, 'yoan', { env: { RANGEMENT_ATTENTE_S: '6', ARRIVEES_CALME_S: '1' } });
  assert.equal(lignes.at(-1), 'FIN places=4 a_ranger=0');
  assert.ok(ms < 6000, `${ms} ms`);
});
