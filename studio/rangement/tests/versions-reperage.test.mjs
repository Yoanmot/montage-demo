// Test d'accroches, lot C (19/12/2026) : les prises tournées d'un reel à versions d'essai. Un rush face caméra posé dans
// le contenu (choix dans la Galerie, chemin de Yoan) part en repérage en fond : transcription avec les mots horodatés
// (cache du rangement), repérage par la brique des versions (ici un faux versions.py qui rend la fixture), fichier
// <stem>.versions-tournees.json écrit à côté du rush. Le lien n'attend pas. Chez un client sans le réglage, ou pour un
// brief sans versions : rien ne part.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { outil } from '../lib/commun.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const STUDIO = path.resolve(ICI, '../..');
const FIXTURES = path.join(STUDIO, 'tests-communs', 'test-accroches');
const FAUX_VERSIONS = path.join(STUDIO, 'serveur', 'tests', 'faux-versions.py');
const SLUG = 'ton-tableur-te-fait-perdre-des-clients';
const R = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'versions-reperage-')));
after(() => { if (!process.env.GARDER) fs.rmSync(R, { recursive: true, force: true }); });
const ecrire = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); return p; };
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function attendre(cond, ms = 15000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { const r = cond(); if (r) return r; await dormir(50); }
  throw new Error('condition jamais remplie');
}

function monter(nom, { versions = true, client = 'temoin-accroches' } = {}) {
  const racine = path.join(R, nom);
  const depot = path.join(racine, 'depot'), media = path.join(racine, 'Contenu'), home = path.join(racine, 'studio');
  fs.mkdirSync(media, { recursive: true });
  ecrire(path.join(depot, 'contenus', SLUG, 'etat.json'), JSON.stringify({ version: 1, titre: 'Ton tableur', format: 'reel' }));
  ecrire(path.join(depot, 'contenus', SLUG, 'script.md'),
    fs.readFileSync(path.join(FIXTURES, versions ? 'script-versions-face.md' : 'script-sans-versions.md'), 'utf8'));
  // Faux brief.py : `lire` rend la fixture de la lecture du brief.
  ecrire(path.join(depot, 'outils', 'brief.py'), `"""Faux outil du brief. VERSIONS_ESSAI."""
import sys
print(open(${JSON.stringify(path.join(FIXTURES, versions ? 'brief-lire-face.json' : 'brief-lire-face.json'))}, encoding="utf-8").read() if ${versions ? 'True' : 'False'} else '{"genre": "reel"}')
`);
  ecrire(path.join(home, 'studio.config.json'), JSON.stringify({ version: 1, depot_hoc: depot, media, galerie: path.join(racine, 'Galerie'),
    arrivees: path.join(racine, 'arrivees'), skills: path.join(racine, 'skills') }));
  const journal = path.join(racine, 'faux-versions.jsonl');
  const env = { ...process.env, STUDIO_CLIENT: client, STUDIO_HOME: home, HOME: path.join(racine, 'maison'),
    RANGEMENT_COUPER: path.join(ICI, 'faux-couper.mjs'), FAUX_COUPER_TEXTES: JSON.stringify({}),
    STUDIO_VERSIONS_PY: FAUX_VERSIONS, FAUX_VERSIONS_TOURNEES: path.join(FIXTURES, 'versions-tournees-3.json'), FAUX_VERSIONS_JOURNAL: journal };
  // Une vidéo face caméra dans la Galerie (une seconde, image et son).
  const video = path.join(media, '_a-ranger', 'IMG_0001.MOV');
  fs.mkdirSync(path.dirname(video), { recursive: true });
  const r = spawnSync(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=90x160:r=5:d=1', '-f', 'lavfi', '-i',
    'sine=frequency=220:duration=1', '-c:a', 'aac', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
  assert.equal(r.status, 0);
  const galerie = (...args) => spawnSync(process.execPath, [path.join(STUDIO, 'rangement', 'galerie.mjs'), ...args, '--config', path.join(home, 'studio.config.json')],
    { env, encoding: 'utf8' });
  const a = galerie('ajouter', video, '--a-ranger', '--type', 'face');
  const id = /^AJOUTE (\S+)/m.exec(a.stdout)?.[1];
  assert.ok(id, a.stdout + a.stderr);
  const t = galerie('type', id, 'face');
  assert.equal(t.status, 0, t.stdout + t.stderr);
  const appels = () => { try { return fs.readFileSync(journal, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).args); } catch { return []; } };
  return { racine, media, home, env, id, galerie, appels };
}

test('Galerie, choix du rush face : le repérage part en fond et écrit les prises tournées à côté du rush', async () => {
  const w = monter('allume');
  const t0 = Date.now();
  const r = w.galerie('choisir', SLUG, w.id);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`^POSE ${w.id} -> ${SLUG}/face$`, 'm'));
  const sortie = path.join(w.media, SLUG, 'face', `${w.id}.versions-tournees.json`);
  const j = await attendre(() => { try { return JSON.parse(fs.readFileSync(sortie, 'utf8')); } catch { return null; } });
  assert.equal(j.fichier, `${w.id}.mov`);
  const attendu = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'versions-tournees-3.json'), 'utf8'));
  assert.deepEqual(j.parties, attendu.parties);
  // L'appel à la brique : les mots horodatés gardés dans le cache du rangement, la lecture du brief, le rush, la sortie.
  const [args] = w.appels();
  assert.equal(args[0], 'reperer');
  const opt = (n) => args[args.indexOf(n) + 1];
  assert.equal(opt('--source'), path.join(w.media, SLUG, 'face', `${w.id}.mov`));
  assert.equal(opt('--sortie'), sortie);
  assert.ok(opt('--mots').startsWith(path.join(w.home, 'cache-rangement', 'transcriptions')));
  assert.ok(fs.existsSync(opt('--mots')), 'les mots restent dans le cache');
  assert.ok(Date.now() - t0 < 15000);
  // Le fichier n'est pas une vidéo : la Galerie ne le voit pas comme un rush.
  assert.ok(!fs.readdirSync(path.join(w.media, SLUG, 'face')).some((n) => n.endsWith('.versions-tournees.json.mov')));
});

test('chez un client sans le réglage, ou pour un brief sans versions : aucun repérage', async () => {
  for (const [nom, o] of [['eteint', { client: 'temoin' }], ['sans-versions', { versions: false }]]) {
    const w = monter(nom, o);
    const r = w.galerie('choisir', SLUG, w.id);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    await dormir(1200);
    assert.deepEqual(w.appels(), [], nom);
    assert.deepEqual(fs.readdirSync(path.join(w.media, SLUG, 'face')).filter((n) => n.endsWith('.versions-tournees.json')), [], nom);
  }
});

test('repérer en ligne de commande : refus clairs (pas de versions, brique absente)', () => {
  const w = monter('cli', { versions: false });
  const rush = path.join(w.racine, 'IMG_0001.MOV');
  const cli = (env) => spawnSync(process.execPath, [path.join(STUDIO, 'rangement', 'versions.mjs'), 'reperer', SLUG, rush, '--config', path.join(w.home, 'studio.config.json')],
    { env: { ...w.env, ...env }, encoding: 'utf8' });
  let r = cli({});
  assert.equal(r.status, 2);
  assert.match(r.stdout, /^BLOQUE SANS_VERSIONS /m);
  const v = monter('cli-2');
  r = spawnSync(process.execPath, [path.join(STUDIO, 'rangement', 'versions.mjs'), 'reperer', SLUG, path.join(v.racine, 'absent.mov'), '--config', path.join(v.home, 'studio.config.json')],
    { env: { ...v.env, STUDIO_VERSIONS_PY: path.join(v.racine, 'rien.py') }, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stdout, /^BLOQUE (OUTIL_ABSENT|FICHIER) /m);
});
