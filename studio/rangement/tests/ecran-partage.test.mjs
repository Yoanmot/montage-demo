// Écran partagé, rangé depuis les arrivées (studio de Yoan, 29/11/2026) : Yoan filme sa cam à l'iPhone (AirDrop) et
// enregistre son écran sur le Mac, puis pose l'enregistrement (nom par défaut de l'enregistreur) dans ses
// Téléchargements. Les deux vidéos disent le même texte : la vidéo en hauteur de l'iPhone va dans face/, celle de
// l'enregistreur dans ecran/. Sans voix, l'enregistrement attend dans « À ranger », jamais dans la Galerie. Chez Romain
// (pas de format écran partagé), rien ne change : les deux vont dans face/ comme avant.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isoZurich, outil, aLairDunEcran, NOM_ENREGISTREUR, slugsEcranPartage, sourceEnregistreur, arriveesPertinentes } from '../lib/commun.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const R = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ecran-partage-')));
after(() => fs.rmSync(R, { recursive: true, force: true }));
const ecrire = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const ff = (args) => {
  const r = spawnSync(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
};
const meta = (d) => ['-movflags', 'use_metadata_tags', '-metadata', `com.apple.quicktime.creationdate=${isoZurich(d).replace(/:(\d\d)$/, '$1')}`];
const video = (f, taille, d, { son = true } = {}) => ff(['-f', 'lavfi', '-i', `color=c=gray:s=${taille}:r=30:d=3`,
  ...(son ? ['-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-c:a', 'aac', '-shortest'] : []),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...meta(d), f]);

const SLUG = 'ton-systeme-d-idees';
const TEXTE = "Si j'étais coach et que je cherchais mes idées de contenu, voilà le système tout simple que je mettrais en place. Je connecterais mon compte WhatsApp à une base de données, j'y ajouterais les transcriptions de mes appels, et quand j'ai besoin d'idées, un assistant fouille dedans pour sortir les questions qui reviennent.";
const OBS = '2026-11-29 15-02-41.mp4';

// Webcam du Mac et écran dans l'enregistreur, une piste par source (29/11/2026) : trois fichiers au même horodatage.
const HORO = '2026-11-29 15-02-41';
const CAM = `${HORO} cam.mov`, SCREEN = `${HORO} screen.mov`, PRINCIPALE = `${HORO}.mov`;

function monter(nom, { sansVoix = false, trio = false, voixEcran = true, voixCam = true } = {}) {
  const racine = path.join(R, nom);
  const depot = path.join(racine, 'depot'), media = path.join(racine, 'Contenu'), arrivees = path.join(racine, 'arrivees');
  fs.mkdirSync(arrivees, { recursive: true });
  ecrire(path.join(depot, 'contenus', SLUG, 'etat.json'), JSON.stringify({ version: 1, titre: 'Ton système', format: 'reel', genre: 'face-camera' }));
  ecrire(path.join(depot, 'contenus', SLUG, 'script.md'), `# Ton système\n\n- Format : face caméra en écran partagé\n- Écran partagé : mindmap (tu la parcours en parlant)\n\n## Texte complet\n${TEXTE}\n\n## Plans à tourner\n- rien\n\n## Légende\nTout.\n`);
  const creeLe = new Date(Math.floor(Date.now() / 1000) * 1000 - 120e3);
  ecrire(path.join(depot, 'tournages', 'ecran.json'), JSON.stringify({ version: 1, id: 'ecran', cree_le: isoZurich(creeLe),
    contenus: [SLUG], duree_estimee_min: 5, prises: [
      { n: 1, type: 'face', genre: 'ecran_partage', mindmap: `https://ressources.yoanmottier.com/m/${SLUG}/`,
        contenus: [{ slug: SLUG, usages: [] }], lieu: 'ton bureau', materiel: ['iPhone', 'ton Mac'],
        ce_qu_on_voit: 'toi face caméra, ta mindmap enregistrée sur ton Mac', mouvements: [], duree_s: 60, deja_en_bibliotheque: null }] }));
  if (trio) {
    const d = new Date(creeLe.getTime() + 60e3);
    video(path.join(arrivees, CAM), '640x360', d, { son: voixCam });
    video(path.join(arrivees, SCREEN), '756x492', d, { son: voixEcran });
    video(path.join(arrivees, PRINCIPALE), '336x218', d);
  } else {
    video(path.join(arrivees, 'IMG_5001.MOV'), '360x640', new Date(creeLe.getTime() + 60e3));
    video(path.join(arrivees, OBS), '540x480', new Date(creeLe.getTime() + 61e3), { son: !sansVoix });
  }
  const config = path.join(racine, 'studio.config.json');
  ecrire(config, JSON.stringify({ version: 1, depot_hoc: depot, media, arrivees }));
  return { racine, depot, media, arrivees, config };
}

function lancer(s, client, ...args) {
  const r = spawnSync(process.execPath, [path.join(ICI, '..', 'ranger.mjs'), ...args, '--config', s.config], { encoding: 'utf8',
    env: { ...process.env, STUDIO_CLIENT: client, STUDIO_HOME: path.join(s.racine, 'studio'), RANGEMENT_ATTENTE_S: '0', ARRIVEES_CALME_S: '0',
      RANGEMENT_MODELE: path.join(ICI, 'faux-modele.mjs'), FAUX_MODELE_TABLE: '{}', RANGEMENT_COUPER: path.join(ICI, 'faux-couper.mjs'),
      FAUX_COUPER_TEXTES: JSON.stringify({ IMG_5001: TEXTE, [path.parse(OBS).name]: TEXTE, ...(s.textes || { [`${HORO} cam`]: TEXTE, [`${HORO} screen`]: TEXTE, [HORO]: TEXTE }) }) } });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return r.stdout.trim().split('\n');
}
const dans = (s, type) => { try { return fs.readdirSync(path.join(s.media, SLUG, type)).filter((n) => !n.startsWith('.')).sort(); } catch { return []; } };

test('ce qui a l\'air d\'un enregistrement d\'écran', () => {
  for (const n of [OBS, '2026-11-29_15-02-41.mov', '2026-11-29T15-02-41.MP4']) assert.ok(NOM_ENREGISTREUR.test(n), n);
  for (const n of ['IMG_5001.MOV', '2026-11-29 15-02-41.mkv', 'Enregistrement 2026-11-29.mp4']) assert.ok(!NOM_ENREGISTREUR.test(n), n);
  assert.ok(aLairDunEcran({ nom: 'Capture.mov', orientation: 'paysage' }));
  assert.ok(!aLairDunEcran({ nom: 'IMG_5001.MOV', orientation: 'portrait' }));
  assert.deepEqual(slugsEcranPartage({ prises: [{ type: 'face', genre: 'ecran_partage', contenus: [{ slug: SLUG }] }, { type: 'face', contenus: [{ slug: 'autre-reel' }] }] }), [SLUG]);
});

test('Yoan : la vidéo de l\'iPhone dans face, l\'enregistrement d\'écran dans ecran', () => {
  const s = monter('yoan');
  const lignes = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(lignes.includes(`PLACE IMG_5001.MOV -> ${SLUG}/face`), lignes.join('\n'));
  assert.ok(lignes.includes(`PLACE ${OBS} -> ${SLUG}/ecran`), lignes.join('\n'));
  assert.equal(lignes.at(-1), 'FIN places=2 a_ranger=0');
  assert.deepEqual(dans(s, 'face'), ['IMG_5001.MOV']);
  assert.deepEqual(dans(s, 'ecran'), [OBS]);
  assert.deepEqual(fs.readdirSync(s.arrivees), []);
  // Annuler remet les deux dans les arrivées.
  const annule = lancer(s, 'yoan', 'annuler', 'dernier');
  assert.ok(annule.some((l) => l.startsWith(`ANNULE ${OBS}`)), annule.join('\n'));
  assert.deepEqual(fs.readdirSync(s.arrivees).sort(), [OBS, 'IMG_5001.MOV'].sort());
});

test('Yoan : un enregistrement d\'écran sans voix attend dans « À ranger », jamais dans la Galerie', () => {
  const s = monter('sans-voix', { sansVoix: true });
  const lignes = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(lignes.includes(`PLACE IMG_5001.MOV -> ${SLUG}/face`), lignes.join('\n'));
  assert.ok(lignes.some((l) => l.startsWith(`A_RANGER ${OBS} c'est ton enregistrement d'écran`)), lignes.join('\n'));
  assert.ok(!lignes.some((l) => l.startsWith('GALERIE')), lignes.join('\n'));
  const j = JSON.parse(fs.readFileSync(path.join(s.media, '_a-ranger', 'a-ranger.json'), 'utf8'));
  const f = (Array.isArray(j.fichiers) ? j.fichiers : Object.entries(j.fichiers).map(([nom, v]) => ({ nom, ...v }))).find((x) => x.nom === OBS);
  assert.equal(f.type_probable, 'ecran');
  assert.deepEqual(f.candidats.map((c) => [c.slug, c.type]), [[SLUG, 'ecran']]);
  // Et il se range à la main comme enregistrement d'écran.
  const p = lancer(s, 'yoan', 'placer', OBS, SLUG, 'ecran');
  assert.ok(p.includes(`PLACE ${OBS} -> ${SLUG}/ecran`), p.join('\n'));
  assert.deepEqual(dans(s, 'ecran'), [OBS]);
});

test('Romain : rien ne change, pas de dossier ecran', () => {
  const s = monter('romain');
  const lignes = lancer(s, 'romain', '--tournage', 'ecran');
  assert.ok(!lignes.some((l) => l.includes('/ecran')), lignes.join('\n'));
  assert.deepEqual(dans(s, 'ecran'), []);
  assert.deepEqual(dans(s, 'face'), [OBS, 'IMG_5001.MOV'].sort());
});

test('les noms de l\'enregistreur source par source', () => {
  assert.deepEqual(sourceEnregistreur(CAM), { horodatage: HORO, source: 'cam' });
  assert.deepEqual(sourceEnregistreur(SCREEN), { horodatage: HORO, source: 'screen' });
  assert.deepEqual(sourceEnregistreur('2026-11-29_15-02-41 screen-2.MP4'), { horodatage: HORO, source: 'screen' });
  for (const n of [PRINCIPALE, 'IMG_5001.MOV', `${HORO} cam.mkv`, `${HORO} autre.mov`]) assert.equal(sourceEnregistreur(n), null, n);
  // La webcam est en largeur mais n'est jamais un enregistrement d'écran ; la source écran en est toujours un.
  assert.ok(!aLairDunEcran({ nom: CAM, orientation: 'paysage' }));
  assert.ok(aLairDunEcran({ nom: SCREEN, orientation: 'paysage' }));
});

test('la sortie principale n\'est jamais une arrivée, même restée seule après le rangement', () => {
  const s = monter('principale', { trio: true });
  const r = arriveesPertinentes(s.arrivees, 0, { maintenant: Date.now() + 60e3, media: s.media });
  assert.deepEqual(r.fichiers.map((f) => f.nom).sort(), [CAM, SCREEN].sort());
  assert.deepEqual(r.sorties, [PRINCIPALE]);
  // Caméra et écran rangés : la sortie principale restée dans les Téléchargements est toujours reconnue.
  fs.mkdirSync(path.join(s.media, SLUG, 'ecran'), { recursive: true });
  fs.renameSync(path.join(s.arrivees, SCREEN), path.join(s.media, SLUG, 'ecran', SCREEN));
  fs.rmSync(path.join(s.arrivees, CAM));
  const apres = arriveesPertinentes(s.arrivees, 0, { maintenant: Date.now() + 60e3, media: s.media });
  assert.deepEqual(apres.fichiers, []);
  assert.deepEqual(apres.sorties, [PRINCIPALE]);
  // Seule, sans source à part nulle part : c'est l'ancien réglage (un seul enregistrement d'écran), elle compte.
  fs.rmSync(path.join(s.media, SLUG, 'ecran', SCREEN));
  assert.deepEqual(arriveesPertinentes(s.arrivees, 0, { maintenant: Date.now() + 60e3, media: s.media }).fichiers.map((f) => f.nom), [PRINCIPALE]);
});

test('Yoan, webcam et écran dans l\'enregistreur : cam dans face, screen dans ecran, la sortie principale laissée', () => {
  const s = monter('trio', { trio: true });
  const lignes = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(lignes.includes(`PLACE ${CAM} -> ${SLUG}/face`), lignes.join('\n'));
  assert.ok(lignes.includes(`PLACE ${SCREEN} -> ${SLUG}/ecran`), lignes.join('\n'));
  assert.ok(lignes.some((l) => l.startsWith(`ECARTE ${PRINCIPALE} `)), lignes.join('\n'));
  assert.ok(!lignes.some((l) => /^(IGNORE|A_RANGER|GALERIE)/.test(l)), lignes.join('\n'));
  assert.equal(lignes.at(-1), 'FIN places=2 a_ranger=0');
  assert.deepEqual(dans(s, 'face'), [CAM]);
  assert.deepEqual(dans(s, 'ecran'), [SCREEN]);
  assert.deepEqual(fs.readdirSync(s.arrivees), [PRINCIPALE]);
  const galerie = path.join(s.racine, 'Galerie');   // dossierGalerie : à côté de Contenu
  assert.ok(!fs.existsSync(galerie) || !JSON.stringify(fs.readdirSync(galerie, { recursive: true })).includes(HORO), 'rien dans la Galerie');
  // Un second rangement ne la ramène pas.
  const encore = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(!encore.some((l) => /^(PLACE|IGNORE|A_RANGER|GALERIE)/.test(l)), encore.join('\n'));
});

test('Yoan : l\'écran sans voix reconnue suit sa caméra (même horodatage)', () => {
  const s = monter('trio-sans-voix', { trio: true, voixEcran: false });
  const lignes = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(lignes.includes(`PLACE ${CAM} -> ${SLUG}/face`), lignes.join('\n'));
  assert.ok(lignes.includes(`PLACE ${SCREEN} -> ${SLUG}/ecran`), lignes.join('\n'));
  assert.equal(lignes.at(-1), 'FIN places=2 a_ranger=0');
});

test('Yoan : texte pas reconnu, la caméra et l\'écran attendent dans « À ranger », jamais dans la Galerie', () => {
  const s = monter('trio-inconnu', { trio: true });
  s.textes = { [`${HORO} cam`]: 'bonjour', [`${HORO} screen`]: 'bonjour' };
  const lignes = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(!lignes.some((l) => l.startsWith('GALERIE') || l.startsWith('PLACE')), lignes.join('\n'));
  const j = JSON.parse(fs.readFileSync(path.join(s.media, '_a-ranger', 'a-ranger.json'), 'utf8'));
  const liste = Array.isArray(j.fichiers) ? j.fichiers : Object.entries(j.fichiers).map(([nom, v]) => ({ nom, ...v }));
  assert.deepEqual(liste.map((f) => [f.nom, f.type_probable]).sort(), [[CAM, 'face'], [SCREEN, 'ecran']]);
  assert.deepEqual(liste.find((f) => f.nom === CAM).candidats.map((c) => [c.slug, c.type]), [[SLUG, 'face']]);
  assert.deepEqual(fs.readdirSync(s.arrivees), [PRINCIPALE]);
});

test('Yoan : caméra et écran sans voix (son coupé dans l\'enregistreur) : « À ranger », la caméra dit pourquoi', () => {
  const s = monter('trio-muet', { trio: true, voixCam: false, voixEcran: false });
  const lignes = lancer(s, 'yoan', '--tournage', 'ecran');
  assert.ok(lignes.some((l) => l.startsWith(`A_RANGER ${CAM} c'est ta caméra, mais je n'y entends pas ta voix`)), lignes.join('\n'));
  assert.ok(lignes.some((l) => l.startsWith(`A_RANGER ${SCREEN} c'est ton enregistrement d'écran`)), lignes.join('\n'));
  assert.ok(!lignes.some((l) => /^(GALERIE|PLACE)/.test(l)), lignes.join('\n'));
});
