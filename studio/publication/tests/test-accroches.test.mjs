// Test d'accroches au récapitulatif (studio de Yoan, 19/12/2026, lot D) : node --test studio/publication/tests/
//
// Même montage que essai.test.mjs : dépôt temporaire avec le client.json de Yoan, faux zernio.py qui charge le VRAI
// zernio.py de Yoan (réseau, git et --envoyer coupés). Le vrai zernio.py est celui du worktree du lot D
// (ZERNIO_REEL_YOAN, sinon projets/perso/studio-yoan/hoc-depot-ta-zernio, sinon hoc-depot). Le chemin « pour de vrai »
// passe par un exécuteur injecté. Fixtures communes : studio/tests-communs/test-accroches/.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after, before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { confirmer, oublierRecaps, recap, videoMontee } from '../publication.mjs';
import { etatTest, essaisSimules, erreurLegendeEssai } from '../test-accroches.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(ICI, '../../tests-communs/test-accroches');
const PERSO = path.resolve(ICI, '../../../../../../../perso/studio-yoan');
const HOC = process.env.ZERNIO_REEL_YOAN ? path.resolve(process.env.ZERNIO_REEL_YOAN, '..', '..')
  : [path.join(PERSO, 'hoc-depot-ta-zernio'), path.join(PERSO, 'hoc-depot')].find((d) => /\bTEST_ACCROCHES\b/.test(lire(path.join(d, 'outils', 'zernio.py')) || ''))
    || path.join(PERSO, 'hoc-depot');
const REEL = path.join(HOC, 'outils', 'zernio.py');
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f));
const SAUTER = !/\bTEST_ACCROCHES\b/.test(lire(REEL) || '') ? `zernio.py avec le test d'accroches introuvable (${REEL})` : !FFMPEG ? 'ffmpeg absent' : false;
const SLUG = 'ton-tableur-te-fait-perdre-des-clients';
const TIRET_LONG = String.fromCharCode(0x2014);

let racine, depot, media, log, config, configTemoin, maitre;

function lire(f) { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } }
function ecrire(f, t) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
function fixture(n) { return JSON.parse(fs.readFileSync(path.join(FIX, n), 'utf8')); }
function appels() {
  if (!fs.existsSync(log)) return [];
  return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
function video(f, couleur) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const r = spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${couleur}:s=64x112:d=2:r=1`, '-y', f], { stdio: 'ignore' });
  assert.equal(r.status, 0, 'ffmpeg');
}
const vj = () => JSON.parse(fs.readFileSync(path.join(maitre, 'versions', 'versions.json'), 'utf8'));
function toutOuvrir(ids = ['v1', 'v2', 'v3', 'v4', 'v5', 'n1', 'n3']) {
  const v = vj().versions;
  ecrire(path.join(maitre, 'versions', 'vues-videos.json'), JSON.stringify({ version: 1,
    videos: Object.fromEntries(ids.filter((k) => v[k]).map((k) => [k, { le: '2026-12-20T18:00:00Z', empreinte: v[k].fabrication.empreinte }])) }));
}
function poserEssais(nom, change = {}) {
  ecrire(path.join(depot, 'publications', 'essais', `${SLUG}.json`), JSON.stringify({ ...fixture(nom), ...change }));
}

before(() => {
  if (SAUTER) return;
  racine = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-pub-accroches-'));
  depot = path.join(racine, 'hoc');
  media = path.join(racine, 'Contenu');
  log = path.join(racine, 'appels.jsonl');
  fs.mkdirSync(path.join(depot, 'outils'), { recursive: true });
  fs.copyFileSync(path.join(ICI, 'faux_zernio.py'), path.join(depot, 'outils', 'zernio.py'));
  fs.copyFileSync(path.join(HOC, 'outils', 'commun.py'), path.join(depot, 'outils', 'commun.py'));
  fs.copyFileSync(path.join(HOC, 'outils', 'liaison.py'), path.join(depot, 'outils', 'liaison.py'));
  fs.copyFileSync(path.join(HOC, 'client.json'), path.join(depot, 'client.json'));
  // L'outil du brief suit le test (mot VERSIONS_ESSAI, lot A) : un simple témoin ici, il n'est pas lancé en simulation.
  ecrire(path.join(depot, 'outils', 'brief.py'), '# VERSIONS_ESSAI (témoin des tests du studio)\n');
  ecrire(path.join(depot, 'contenus', SLUG, 'etat.json'), JSON.stringify({ version: 1, titre: 'Ton tableur te fait perdre des clients', format: 'reel', genre: 'face-camera' }));
  fs.copyFileSync(path.join(FIX, 'script-versions-face.md'), path.join(depot, 'contenus', SLUG, 'script.md'));
  const face = path.join(media, SLUG, 'face');
  maitre = path.join(face, 'rush-montage');
  ecrire(path.join(face, 'versions-brief.json'), JSON.stringify(fixture('versions-brief-face.json')));
  const etat = fixture('versions-etat-tout-fait.json');
  for (const v of Object.values(etat.versions)) delete v.a_jour;
  // La normale de la V3 (après le verdict) : fabriquée aussi, sous le nom habituel d'une retouche.
  etat.versions.n3 = { ...etat.versions.n1, parties: ['a3', 'corps', 'fin-normale'], video: '../rush-monte-2.mp4',
    empreinte: 'sha256:n3', fabrication: { ...etat.versions.n1.fabrication, empreinte: 'sha256:n3' } };
  ecrire(path.join(maitre, 'versions', 'versions.json'), JSON.stringify(etat, null, 2));
  const couleurs = ['red', 'green', 'blue', 'yellow', 'purple'];
  for (let i = 1; i <= 5; i++) video(path.join(maitre, 'versions', `v${i}`, `rush-v${i}.mp4`), couleurs[i - 1]);
  video(path.join(face, 'rush-monte.mp4'), 'black');
  video(path.join(face, 'rush-monte-2.mp4'), 'white');
  // La retouche la plus récente n'est pas la normale du test : videoMontee doit suivre le verdict, pas la date.
  fs.utimesSync(path.join(face, 'rush-monte.mp4'), new Date(), new Date(Date.now() + 60e3));
  process.env.FAUX_ZERNIO_LOG = log;
  process.env.FAUX_ZERNIO_REEL = REEL;
  process.env.STUDIO_RACINE = path.join(racine, 'racine');
  delete process.env.STUDIO_SIMULATION;
  const base = { depot_hoc: depot, depot_mac: depot, media, publication: { simulation: true } };
  config = { ...base, client: { id: 'yoan', racine: path.join(racine, 'racine'), reels_essai: true, zernio: { compte: 'ia.yoan' }, test_accroches: true } };
  configTemoin = { ...base, client: { id: 'temoin', racine: path.join(racine, 'racine'), reels_essai: true, zernio: { compte: 'ia.yoan' } } };
});

after(() => { if (racine) fs.rmSync(racine, { recursive: true, force: true }); delete process.env.STUDIO_RACINE; });
beforeEach(() => {
  if (SAUTER) return;
  try { fs.unlinkSync(log); } catch { /* rien */ }
  fs.rmSync(path.join(depot, 'publications'), { recursive: true, force: true });
  fs.rmSync(path.join(maitre, 'versions', 'vues-videos.json'), { force: true });
  oublierRecaps();
});

const IG = { [SLUG]: ['instagram'] };

describe('test d\'accroches au récapitulatif', { skip: SAUTER }, () => {
  // 22/12/2026 (Yoan : « ça me regarde si je n'ai pas regardé toutes les versions ») : ouvertes ou pas, le reel d'essai
  // se programme ; aucune raison, aucun refus.
  test('vidéos pas toutes ouvertes : reel d\'essai proposé et allumé, sans raison', async () => {
    toutOuvrir(['v1', 'v2']);
    const r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    const t = r.elements[0].test;
    assert.equal(t.possible, true);
    assert.equal(t.choix, 'test');
    assert.equal(t.raison, null);
  });

  test('aucune vidéo ouverte : le reel d\'essai se programme (simulation), cinq versions', async () => {
    assert.equal(fs.existsSync(path.join(maitre, 'versions', 'vues-videos.json')), false);
    const r = await recap([{ slug: SLUG, quand: 'maintenant', test: { choix: 'test', jour: '2099-01-05' } }], config);
    assert.equal(r.elements[0].test.possible, true);
    assert.ok(!/Ouvre|ouvertes/.test(r.elements[0].messages.join(' ')));
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05' } } });
    const x = c.resultats[0];
    assert.equal(x.statut, 'simulation', x.message);
    assert.equal(x.essais_envoi.length, 5);
    const e = appels().find((y) => y.argv[0] === 'essais');
    assert.ok(e && !e.argv.includes('--envoyer'), 'simulation : rien ne part');
  });

  test('tout ouvert : « Tester les 5 accroches » par défaut, horaires 9 h à 17 h, légendes du brief', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    const t = r.elements[0].test;
    assert.equal(t.possible, true);
    assert.equal(t.choix, 'test');
    assert.match(t.jour, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(t.versions.map((v) => v.quand.slice(11)), ['09:00', '11:00', '13:00', '15:00', '17:00']);
    assert.ok(t.versions.every((v) => v.quand.startsWith(t.jour) && v.legende && v.video_url.includes('/versions/')));
    assert.ok(t.versions.every((v) => !('video' in v)), 'aucun chemin vers la page');
    assert.equal(t.versions[1].accroche_texte, fixture('versions-brief-face.json').liste[1].texte);
  });

  test('simulation du test : zernio.py essais sans --envoyer, cinq reels d\'essai MANUAL sans mot, légende retouchée suivie', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant', test: { choix: 'test', jour: '2099-01-05' } }], config);
    assert.equal(r.elements[0].test.jour, '2099-01-05');
    const c = await confirmer(r.recap_id, config, { plateformes: IG,
      tests: { [SLUG]: { choix: 'test', jour: '2099-01-05', legendes: { v2: 'Une autre légende pour la V2, retouchée au récapitulatif.' } } } });
    const x = c.resultats[0];
    assert.equal(x.statut, 'simulation', x.message);
    assert.match(x.message, /les 5 versions de ton reel d'essai partiraient lundi 5 janvier à 9 h, 11 h, 13 h, 15 h et 17 h/);
    assert.match(x.message, /Verdict mardi 6 janvier vers 17 h 30/);
    assert.equal(x.essais_envoi.length, 5);
    assert.deepEqual(x.essais_envoi.map((e) => e.quand), ['2099-01-05 09:00', '2099-01-05 11:00', '2099-01-05 13:00', '2099-01-05 15:00', '2099-01-05 17:00']);
    assert.ok(x.essais_envoi.every((e) => e.essai === 'MANUAL'));
    assert.equal(x.essais_envoi[1].legende, 'Une autre légende pour la V2, retouchée au récapitulatif.');
    const a = appels();
    const e = a.find((y) => y.argv[0] === 'essais');
    assert.ok(e && e.argv.includes('--plan') && !e.argv.includes('--envoyer'));
    assert.ok(!a.some((y) => y.argv[0] === 'publier'), 'le reel normal ne part pas');
    assert.ok(!JSON.stringify(x).includes(TIRET_LONG));
  });

  test('« Reel normal » : le chemin habituel, vidéo n1 (-monte.mp4), aucun essai', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant', test: { choix: 'normal' } }], config);
    assert.equal(r.elements[0].test.choix, 'normal');
    const c = await confirmer(r.recap_id, config, { plateformes: IG, quands: { [SLUG]: '2099-01-05 18:30' }, tests: { [SLUG]: { choix: 'normal' } } });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    const pub = appels().find((y) => y.argv[0] === 'publier');
    assert.ok(pub, 'publier lancé');
    assert.equal(path.basename(pub.argv[pub.argv.indexOf('--video') + 1]), 'rush-monte.mp4');
    assert.ok(!appels().some((y) => y.argv[0] === 'essais'));
  });

  test('pour de vrai : le clic envoie --envoyer --pousser avec l\'écriture ; refus d\'Instagram et partiel dits clairement', async () => {
    toutOuvrir();
    const vrai = { ...config, publication: { simulation: false } };
    const scenario = async (sortie, code) => {
      oublierRecaps();
      const r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
      const vus = [];
      const executer = async (args, o) => { vus.push({ args, o }); return { code, sortie }; };
      const c = await confirmer(r.recap_id, vrai, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05' } }, executer });
      return { x: c.resultats[0], vus };
    };
    let { x, vus } = await scenario('ESSAI v1 POST 6c01 statut=programmé quand=2099-01-05 09:00\nOK essais=5\n', 0);
    assert.equal(x.statut, 'programmé', x.message);
    assert.match(x.message, /Ton reel d'essai est programmé : ses 5 versions partent lundi 5 janvier/);
    const e = vus.find((v) => v.args[0] === 'essais');
    assert.deepEqual(e.args.slice(-2), ['--envoyer', '--pousser']);
    assert.equal(e.o.ecriture, true);
    ({ x } = await scenario('BLOQUE ESSAI_REFUSE Instagram refuse le reel d\'essai (400). Rien d\'autre n\'est parti.\n', 7));
    assert.equal((x.statut), 'bloque');
    assert.equal(x.reel_normal, true);
    assert.match(x.message, /Instagram refuse les reels d'essai sur ton compte/);
    ({ x } = await scenario('BLOQUE PARTIEL programmes=2 erreurs=3\n', 2));
    assert.equal(x.statut, 'partiel');
    assert.deepEqual(x.annuler, { slug: SLUG });
    ({ x } = await scenario('BLOQUE PARTIEL programmes=4 erreurs=1\n', 2));
    assert.equal(x.annuler, undefined);
    assert.match(x.message, /4 versions sur 5 sont programmées : le reel d'essai continue/);
  });

  test('légende d\'essai avec un mot à commenter : refusée avant tout envoi', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05', legendes: { v4: 'Commente TABLEUR !' } } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.match(c.resultats[0].message, /V4, une version d'essai ne montre ni mot en commentaire ni lien/);
    assert.ok(!appels().some((y) => y.argv[0] === 'essais'));
    assert.equal(erreurLegendeEssai('Rendez-vous sur www.exemple.ch'), "une version d'essai ne montre ni mot en commentaire ni lien : elle ne touche que des gens qui ne te suivent pas");
    assert.equal(erreurLegendeEssai('Un client qui décroche se voit trop tard.'), null);
  });

  test('test en cours : le reel normal ne part pas avant le verdict', async () => {
    toutOuvrir();
    poserEssais('essais-programme.json');
    const r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    const x = r.elements[0];
    assert.equal(x.verdict, 'BLOQUE');
    assert.match(x.messages.join(' '), /Ce reel est en reel d'essai : la version gagnante se programme après le verdict, mardi 22 décembre à 17 h 30/);
  });

  test('après le verdict : la vidéo de la normale gagnante (n3), pas la plus récente', async () => {
    poserEssais('essais-verdict-net.json');
    toutOuvrir();
    const v = videoMontee(SLUG, config);
    assert.equal(v.nom, 'rush-monte-2.mp4');
    const r = await recap([{ slug: SLUG, quand: '2099-01-06 18:30' }], config);
    const x = r.elements[0];
    assert.deepEqual(x.test, { possible: false, gagnante: 'v3', normale: 'n3', net: true });
    assert.match(x.video_url, /rush-monte-2\.mp4$/);
    // Pas encore ouverte : elle part quand même (22/12/2026), aucun message qui l'en empêche.
    toutOuvrir(['v1', 'v2', 'v3', 'v4', 'v5']);
    oublierRecaps();
    const r2 = await recap([{ slug: SLUG, quand: '2099-01-06 18:30' }], config);
    assert.ok(!/Ouvre d'abord/.test(r2.elements[0].messages.join(' ')));
    assert.notEqual(r2.elements[0].bloque_commun, true);
  });

  test('client témoin sans le réglage : aucun champ, aucun appel d\'essai, même récapitulatif', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant', test: { choix: 'test' } }], configTemoin);
    assert.equal(r.elements[0].test, undefined);
    assert.equal(etatTest(configTemoin, SLUG), null);
    assert.equal(videoMontee(SLUG, configTemoin).nom, 'rush-monte.mp4');
    const c = await confirmer(r.recap_id, configTemoin, { plateformes: IG, quands: { [SLUG]: '2099-01-05 18:30' }, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05' } } });
    assert.equal(c.resultats[0].statut, 'simulation');
    assert.ok(!appels().some((y) => y.argv[0] === 'essais'));
  });

  // 22/12/2026 : chaque essai a son jour et son heure, choisis par Yoan au récapitulatif.
  const QUANDS = { v1: '2099-01-05 09:00', v2: '2099-01-06 11:00', v3: '2099-01-05 13:30', v4: '2099-01-07 08:15', v5: '2099-01-05 17:00' };
  test('essais à leur jour et heure : le plan, les requêtes et le message suivent chaque essai ; verdict 24 h 30 après le dernier', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant', test: { choix: 'test', jour: '2099-01-05', quands: QUANDS } }], config);
    assert.deepEqual(r.elements[0].test.versions.map((v) => v.quand), Object.values(QUANDS), 'les heures choisies restent à la revérification');
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05', quands: QUANDS } } });
    const x = c.resultats[0];
    assert.equal(x.statut, 'simulation', x.message);
    assert.deepEqual(x.essais_envoi.map((e) => [e.id, e.quand]), Object.entries(QUANDS));
    assert.match(x.message, /les 5 versions de ton reel d'essai partiraient V1 lundi 5 janvier à 9 h, V2 mardi 6 janvier à 11 h, V3 lundi 5 janvier à 13 h 30, V4 mercredi 7 janvier à 8 h 15 et V5 lundi 5 janvier à 17 h/);
    assert.match(x.message, /Verdict jeudi 8 janvier vers 8 h 45/);
    assert.equal(x.test.jour, '2099-01-05', 'jour du test = jour du premier essai');
    const plan = appels().find((y) => y.argv[0] === 'essais');
    assert.ok(plan && !plan.argv.includes('--envoyer'));
  });

  test('un essai dans le passé : refusé avant tout envoi, avec son numéro', async () => {
    toutOuvrir();
    const r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05', quands: { ...QUANDS, v3: '2020-01-05 13:00' } } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.match(c.resultats[0].message, /la version 3 \(dimanche 5 janvier à 13 h 00\) est déjà passée/);
    assert.ok(!appels().some((y) => y.argv[0] === 'essais'));
  });

  test('un post normal programmé le même jour : accepté ; à la même minute qu\'un essai : refusé', async () => {
    toutOuvrir();
    ecrire(path.join(depot, 'contenus', 'autre-reel', 'etat.json'), JSON.stringify({ version: 1, titre: 'Un autre reel', format: 'reel' }));
    ecrire(path.join(depot, 'publications', 'registre.json'), JSON.stringify({ version: 1, publications: { 'autre-reel': { statut: 'programmé', prevu_le: '2099-01-05 18:30' } } }));
    let r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    let c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05', quands: QUANDS } } });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    oublierRecaps();
    r = await recap([{ slug: SLUG, quand: 'maintenant' }], config);
    c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'test', jour: '2099-01-05', quands: { ...QUANDS, v5: '2099-01-05 18:30' } } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.match(c.resultats[0].message, /la version 5 part lundi 5 janvier à 18 h 30, à la même minute que « Un autre reel »/);
  });

  test('requêtes simulées lues dans la sortie de zernio.py', () => {
    const s = 'REQUETE v2-3-post POST http://x/v1/posts  (en-tête Idempotency-Key: k)\n{\n  "content": "Légende",\n  "platforms": [\n    {\n      "platform": "instagram",\n      "platformSpecificData": {\n        "trialParams": {\n          "graduationStrategy": "MANUAL"\n        }\n      }\n    }\n  ],\n  "scheduledFor": "2099-01-05T11:00:00"\n}\nSIMULATION_OK essais=1\n';
    assert.deepEqual(essaisSimules(s), [{ id: 'v2', quand: '2099-01-05 11:00', legende: 'Légende', essai: 'MANUAL', mot: false }]);
  });
});
