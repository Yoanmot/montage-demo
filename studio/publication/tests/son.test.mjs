// Son d'Instagram sous un reel (studio de Yoan, 10/12/2026) : node --test studio/publication/tests/
//
// Même montage que essai.test.mjs : dépôt temporaire avec le client.json de Yoan, faux zernio.py qui charge le VRAI
// zernio.py de Yoan (réseau, git et --envoyer coupés ; les lectures de sons données par FAUX_ZERNIO_SONS). Le chemin
// « pour de vrai » passe par un exécuteur injecté. Les fonctions pures (lien collé, volumes, durées) sont testées
// sans zernio.py. ZERNIO_REEL_YOAN=<.../outils/zernio.py> pour viser une autre copie du head of content de Yoan.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after, before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { confirmer, oublierRecaps, recap, textesSimules } from '../publication.mjs';
import { choixSon, choixSonActif, erreurDe, SonsInstagram, PHRASE_SON_FACEBOOK } from '../sons-instagram.mjs';
import { idDuLien, volume, gain, duree, phraseDuree, VOLUMES_DEFAUT } from '../../interface/app/son-instagram.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const HOC = process.env.ZERNIO_REEL_YOAN
  ? path.resolve(process.env.ZERNIO_REEL_YOAN, '..', '..')
  : path.resolve(ICI, '../../../../../../../perso/studio-yoan/hoc-depot');
const REEL = path.join(HOC, 'outils', 'zernio.py');
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f));
const AVEC_SON = fs.existsSync(REEL) && fs.readFileSync(REEL, 'utf8').includes('audioConfiguration');
const SAUTER = !fs.existsSync(REEL) ? `zernio.py de Yoan introuvable (${REEL})`
  : !AVEC_SON ? `zernio.py de Yoan sans le son d'Instagram (${REEL}) : branche choix-son du head of content pas encore fusionnée`
  : !FFMPEG ? 'ffmpeg absent' : false;
const DANS_3_JOURS = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const QUAND = `${DANS_3_JOURS} 18:30`;
const IG = (slugs) => Object.fromEntries(slugs.map((s) => [s, ['instagram']]));

// Les sons que le faux Zernio connaît (forme réelle d'une réponse de Zernio, lue le 10/12/2026).
const SONS = [
  { audioId: '322565551554019', title: 'Deck The Halls (Jazz)', audioType: 'music', durationInMs: 141791, displayArtist: 'Global Genius',
    coverArtworkThumbnailUrl: 'https://scontent.xx.fbcdn.net/pochette.jpg', downloadUrl: 'https://scontent.xx.fbcdn.net/o1/extrait.mp4', igUsername: null },
  { audioId: '29681284078172916', title: 'Audio d’origine', audioType: 'original_sound', durationInMs: 11566, displayArtist: null,
    downloadUrl: 'https://scontent.xx.fbcdn.net/o1/origine.mp4', igUsername: 'un_espaceatoi' },
];

let racine, depot, media, log, sonsF, config, configRomain;

function ecrire(f, t) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
function appels() {
  if (!fs.existsSync(log)) return [];
  return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
function reel(slug, secondes) {
  ecrire(path.join(depot, 'contenus', slug, 'etat.json'), JSON.stringify({ version: 1, titre: slug, format: 'reel' }) + '\n');
  ecrire(path.join(depot, 'contenus', slug, 'script.md'), `# ${slug}\n\n## Texte complet\n\nBla.\n\n## Légende\n\nUne légende sans appel à commenter.\n`);
  const f = path.join(media, slug, 'face', 'rush-monte.mp4');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const r = spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=64x112:d=${secondes}:r=1`, '-y', f], { stdio: 'ignore' });
  assert.equal(r.status, 0, 'ffmpeg');
}
const sons = (o) => fs.writeFileSync(sonsF, JSON.stringify({ audio: SONS, ...o }));
const arg = (argv, k) => argv[argv.indexOf(k) + 1];

describe('son : fonctions pures', () => {
  test('le lien collé : /reels/audio/ et /reel/audio/, avec ou sans www, paramètres ou #, ou l\'identifiant seul', () => {
    for (const l of ['https://www.instagram.com/reels/audio/29681284078172916/', 'https://www.instagram.com/reels/audio/29681284078172916',
      'https://instagram.com/reel/audio/29681284078172916/?igsh=MWQ1ZGUxMzBkMA==', 'www.instagram.com/reels/audio/29681284078172916/#x',
      'http://m.instagram.com/reels/audio/29681284078172916/?utm_source=ig_web_copy_link', '  https://www.instagram.com/reels/audio/29681284078172916/  ',
      '29681284078172916']) assert.equal(idDuLien(l), '29681284078172916', l);
    for (const l of ['', 'bonjour', 'https://www.instagram.com/reel/DAbc123/', 'https://www.instagram.com/reels/audio/abc/',
      'https://evil.com/reels/audio/29681284078172916/', 'https://www.instagram.com.evil.com/reels/audio/29681284078172916/',
      'javascript:alert(1)', 'https://www.instagram.com/reels/audio/29681284078172916/extra/', '1234']) assert.equal(idDuLien(l), null, l);
  });

  test('volumes : entiers de 0 à 100, défaut son 25 et voix 100, gain linéaire volume/100', () => {
    assert.deepEqual(VOLUMES_DEFAUT, { son: 25, voix: 100 });
    assert.equal(volume('42.6', 1), 43); assert.equal(volume(-3, 1), 0); assert.equal(volume(250, 1), 100);
    assert.equal(volume(undefined, 25), 25); assert.equal(volume('', 25), 25); assert.equal(volume('abc', 25), 25);
    assert.equal(gain(25), 0.25); assert.equal(gain(100), 1); assert.equal(gain(0), 0);
  });

  test('durées : « 12 s », « 2 min 22 s » ; un son plus court que la vidéo est signalé, pas un son assez long', () => {
    assert.equal(duree(11566), '12 s'); assert.equal(duree(141791), '2 min 22 s');
    assert.match(phraseDuree(11566, 34.2), /^Le son dure 12 s, ta vidéo 34 s\. Dans l'aperçu, il s'arrête à 12 s .*Instagram ne dit pas s'il le répète\.$/);
    assert.equal(phraseDuree(141791, 34.2), null);
    assert.equal(phraseDuree(34000, 34.2), null, 'à une demi-seconde près : pas d\'alerte');
    assert.equal(phraseDuree(null, 34), null);
    assert.ok(!phraseDuree(11566, 34.2).includes(String.fromCharCode(0x2014)));
  });

  test('réglage par client : allumé seulement si le fichier du client le dit', () => {
    assert.equal(choixSonActif({ client: { choix_son: true } }), true);
    assert.equal(choixSonActif({ client: { choix_son: false } }), false);
    assert.equal(choixSonActif({ client: {} }), false);
  });

  test('choix du clic : propre, bornée, ou une phrase ; rien de choisi = null', () => {
    assert.equal(choixSon(null), null); assert.equal(choixSon({}), null); assert.equal(choixSon({ id: '' }), null);
    assert.deepEqual(choixSon({ id: '29681284078172916', son_volume: 140, voix_volume: '80', titre: 'X' }),
      { id: '29681284078172916', son_volume: 100, voix_volume: 80, titre: 'X' });
    assert.deepEqual(choixSon({ id: '29681284078172916' }), { id: '29681284078172916', son_volume: 25, voix_volume: 100, titre: null });
    assert.match(choixSon({ id: '../etc' }).erreur, /Je ne reconnais pas ce lien/);
  });

  test('erreurs : Facebook -> la phrase de reconnexion (jamais le code brut) ; indisponible ; lien', () => {
    const f = erreurDe({ erreur: 'FACEBOOK' });
    assert.equal(f.code, 'SON_FACEBOOK'); assert.equal(f.statut, 409);
    assert.match(f.message, /^Reconnecte ton compte Instagram par Facebook pour choisir un son/);
    assert.doesNotMatch(f.message, /instagram_audio|Zernio|API|audioId/i);
    assert.equal(erreurDe({ erreur: 'INDISPONIBLE' }).statut, 404);
    assert.equal(erreurDe({ erreur: 'LIEN' }).statut, 400);
    assert.equal(erreurDe(null).code, 'SON_ILLISIBLE');
  });

  test('textesSimules lit audioConfiguration dans la requête du post', () => {
    const sortie = 'REQUETE 3-post POST https://zernio.com/api/v1/posts\n{\n  "content": "x",\n  "platforms": [{"platform": "instagram", "platformSpecificData": {"audioConfiguration": {"audioId": "1234567", "audioVolume": 25, "videoVolume": 100}}}]\n}\n';
    assert.deepEqual(textesSimules(sortie).son, { id: '1234567', son_volume: 25, voix_volume: 100 });
  });
});

before(() => {
  if (SAUTER) return;
  racine = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-pub-son-'));
  depot = path.join(racine, 'hoc');
  media = path.join(racine, 'Contenu');
  log = path.join(racine, 'appels.jsonl');
  sonsF = path.join(racine, 'sons.json');
  fs.mkdirSync(path.join(depot, 'outils'), { recursive: true });
  fs.copyFileSync(path.join(ICI, 'faux_zernio.py'), path.join(depot, 'outils', 'zernio.py'));
  fs.copyFileSync(path.join(HOC, 'outils', 'commun.py'), path.join(depot, 'outils', 'commun.py'));
  fs.copyFileSync(path.join(HOC, 'client.json'), path.join(depot, 'client.json'));
  process.env.FAUX_ZERNIO_LOG = log;
  process.env.FAUX_ZERNIO_REEL = REEL;
  process.env.FAUX_ZERNIO_SONS = sonsF;
  process.env.STUDIO_RACINE = path.join(racine, 'racine');
  delete process.env.STUDIO_SIMULATION;
  const base = { depot_hoc: depot, depot_mac: depot, media, publication: { simulation: true } };
  config = { ...base, client: { id: 'yoan', racine: path.join(racine, 'racine'), choix_son: true, zernio: { compte: 'ia.yoan' } } };
  configRomain = { ...base, client: { id: 'romain', racine: path.join(racine, 'racine'), choix_son: false, zernio: { compte: 'fitavecromain' } } };
  reel('mon-reel', 34);
  reel('autre-reel', 8);
  ecrire(path.join(depot, 'contenus', 'un-carrousel', 'etat.json'), JSON.stringify({ version: 1, titre: 'c', format: 'carrousel' }) + '\n');
});

after(() => {
  if (racine) fs.rmSync(racine, { recursive: true, force: true });
  for (const k of ['STUDIO_RACINE', 'FAUX_ZERNIO_SONS']) delete process.env[k];
});
beforeEach(() => { if (SAUTER) return; try { fs.unlinkSync(log); } catch { /* rien */ } sons({}); oublierRecaps(); });

describe('son : lectures et publication (vrai zernio.py, faux Zernio)', { skip: SAUTER }, () => {
  test('tendances et recherche : zernio.py sons, sans adresse d\'extrait vers la page', async () => {
    const s = new SonsInstagram({ config });
    const t = await s.chercher('');
    assert.equal(t.tendances, true);
    assert.deepEqual(t.sons.map((x) => x.id), ['322565551554019', '29681284078172916']);
    assert.deepEqual(t.sons[1], { id: '29681284078172916', titre: 'Audio d’origine', type: 'original_sound', duree_ms: 11566, artiste: null, compte: 'un_espaceatoi', pochette: null });
    assert.ok(t.sons.every((x) => !('extrait' in x)));
    const r = await s.chercher('deck');
    assert.deepEqual(r.sons.map((x) => x.titre), ['Deck The Halls (Jazz)']);
    assert.deepEqual((await s.chercher('-h')).sons, [], 'un mot qui commence par un tiret reste un mot cherché');
    const a = appels().filter((x) => x.argv.includes('sons'));
    assert.deepEqual(a.map((x) => x.argv), [['sons', '--format', 'json'], ['sons', '--q=deck', '--format', 'json'], ['sons', '--q=-h', '--format', 'json']]);
    assert.ok(appels().every((x) => !x.ecriture), 'aucune variable d\'écriture');
  });

  test('un son par son lien : relu chez Zernio ; introuvable -> phrase « pas disponible »', async () => {
    const s = new SonsInstagram({ config });
    assert.equal((await s.lire('29681284078172916')).son.compte, 'un_espaceatoi');
    await assert.rejects(s.lire('12345678901'), (e) => e.code === 'SON_INDISPONIBLE' && /n'est pas disponible sur Instagram/.test(e.message));
    await assert.rejects(s.lire('abc'), (e) => e.code === 'SON_LIEN');
  });

  test('compte connecté sans Facebook : la phrase de reconnexion, jamais le code de Zernio', async () => {
    sons({ facebook: true });
    await assert.rejects(new SonsInstagram({ config }).chercher(''), (e) => e.code === 'SON_FACEBOOK' && e.message === PHRASE_SON_FACEBOOK);
  });

  test('Yoan : la section Son est proposée sur un reel, pas sur un carrousel ; Romain : jamais', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], config);
    assert.deepEqual(r.elements[0].son, { propose: true });
    const rr = await recap([{ slug: 'mon-reel', quand: QUAND }], configRomain);
    assert.equal(rr.elements[0].son, undefined);
    const c = await recap([{ slug: 'un-carrousel', quand: QUAND }], config);
    assert.equal(c.elements[0].son, undefined);
  });

  test('simulation avec son : relu, --son et les deux volumes passés à publier, audioConfiguration dans ce qui partirait', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: IG(['mon-reel']),
      sons: { 'mon-reel': { id: '29681284078172916', son_volume: 30, voix_volume: 90, titre: 'ce que la page dit' } } });
    const x = c.resultats[0];
    assert.equal(x.statut, 'simulation', x.message);
    assert.deepEqual(x.envoi.son, { id: '29681284078172916', son_volume: 30, voix_volume: 90, titre: 'Audio d’origine' });
    assert.match(x.message, /Sur Instagram, le son « Audio d’origine » serait en fond \(son à 30, ta voix à 90\)\./);
    const pub = appels().find((a) => a.argv[0] === 'publier');
    assert.deepEqual([arg(pub.argv, '--son'), arg(pub.argv, '--son-volume'), arg(pub.argv, '--voix-volume')], ['29681284078172916', '30', '90']);
    assert.ok(appels().some((a) => a.argv[0] === 'son' && a.argv[1] === '29681284078172916'), 'le son est relu juste avant');
    assert.ok(appels().every((a) => !a.argv.includes('--envoyer')));
  });

  test('simulation sans son : rien ne change (aucun --son, aucune lecture de son, rien dans ce qui partirait)', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: IG(['mon-reel']) });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    assert.equal(c.resultats[0].envoi.son, undefined);
    assert.doesNotMatch(c.resultats[0].message, /son/i);
    assert.ok(appels().every((a) => !a.argv.includes('--son') && a.argv[0] !== 'son'));
  });

  test('Romain : un son envoyé quand même est ignoré, aucun --son', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], configRomain);
    const c = await confirmer(r.recap_id, configRomain, { plateformes: IG(['mon-reel']), sons: { 'mon-reel': { id: '29681284078172916' } } });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    assert.ok(appels().every((a) => !a.argv.includes('--son') && a.argv[0] !== 'son'));
  });

  test('son devenu indisponible avant le clic : ce reel ne part pas, phrase claire ; le suivant part', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }, { slug: 'autre-reel', quand: QUAND }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: IG(['mon-reel', 'autre-reel']), sons: { 'mon-reel': { id: '99999999999' } } });
    const [a, b] = c.resultats;
    assert.equal(a.statut, 'bloque');
    assert.match(a.message, /^Pas programmé : Ce son n'est pas disponible sur Instagram .*choisis-en un autre, ou poste sans son\.$/);
    assert.equal(b.statut, 'simulation', b.message);
    assert.ok(appels().every((x) => !(x.argv[0] === 'publier' && x.argv[1] === 'mon-reel')));
  });

  test('compte sans Facebook au clic : rien ne part, phrase de reconnexion', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], config);
    sons({ facebook: true });
    const c = await confirmer(r.recap_id, config, { plateformes: IG(['mon-reel']), sons: { 'mon-reel': { id: '29681284078172916' } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.match(c.resultats[0].message, /Reconnecte ton compte Instagram par Facebook/);
  });

  test('TikTok seul : le son (Instagram seulement) n\'est ni relu ni passé', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], config);
    await confirmer(r.recap_id, config, { plateformes: { 'mon-reel': ['tiktok'] }, sons: { 'mon-reel': { id: '29681284078172916' } } });
    assert.ok(appels().every((a) => !a.argv.includes('--son') && a.argv[0] !== 'son'));
  });

  test('zernio.py refuse un son sur un carrousel, et des volumes hors de 0 à 100', () => {
    const run = (args) => spawnSync('python3', [path.join(depot, 'outils', 'zernio.py'), ...args], { cwd: depot, env: { ...process.env, HOC_DEPOT: depot }, encoding: 'utf8' });
    const v = run(['verifier', 'mon-reel', '--video', path.join(media, 'mon-reel', 'face', 'rush-monte.mp4'), '--son', '29681284078172916', '--son-volume', '120']);
    assert.match(v.stdout, /^BLOQUE son : volumes de 0 à 100/m);
    const ok = run(['verifier', 'mon-reel', '--video', path.join(media, 'mon-reel', 'face', 'rush-monte.mp4'), '--son', '29681284078172916', '--son-volume', '0', '--voix-volume', '100']);
    assert.match(ok.stdout, /^SON 29681284078172916 son=0 voix=100$/m);
    assert.match(ok.stdout, /^OK prêt$/m);
    const car = run(['verifier', 'un-carrousel', '--carrousel', '--son', '29681284078172916']);
    assert.match(car.stdout, /^BLOQUE son : seulement pour un reel, pas un carrousel$/m);
    // Avec un reel d'essai : les deux réglages dans la même entrée Instagram.
    const pub = run(['publier', 'mon-reel', '--video', path.join(media, 'mon-reel', 'face', 'rush-monte.mp4'), '--quand', QUAND,
      '--reel-essai', 'MANUAL', '--son', '29681284078172916', '--son-volume', '25', '--voix-volume', '100']);
    assert.match(pub.stdout, /^SIMULATION_OK$/m, pub.stdout + pub.stderr);
    const ig = textesSimules(pub.stdout);
    assert.deepEqual([ig.reel_essai, ig.son], ['MANUAL', { id: '29681284078172916', son_volume: 25, voix_volume: 100 }]);
  });

  test('en vrai : SON_FACEBOOK ou SON_INDISPONIBLE à l\'envoi -> phrase claire, rien ne s\'arrête après', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }, { slug: 'autre-reel', quand: QUAND }], config);
    const vus = [];
    const reelZ = (args) => {
      const x = spawnSync('python3', [path.join(depot, 'outils', 'zernio.py'), ...args], { cwd: depot, env: { ...process.env, HOC_DEPOT: depot }, encoding: 'utf8' });
      return { code: x.status, sortie: x.stdout + x.stderr };
    };
    const executer = async (args, o) => {
      vus.push({ args, o });
      if (args[0] === 'verifier' || args[0] === 'son') return reelZ(args);
      if (args.includes('--son')) return { code: 10, sortie: 'SON_INDISPONIBLE : le son 29681284078172916 ne peut pas être relu chez Zernio (400). Rien n\'est parti.\n' };
      return { code: 0, sortie: 'POST 6aa000000000000000000001 statut=programmé lien=à\nFAIT\n' };
    };
    const c = await confirmer(r.recap_id, { ...config, publication: { simulation: false } }, { executer, plateformes: IG(['mon-reel', 'autre-reel']),
      sons: { 'mon-reel': { id: '29681284078172916', son_volume: 20, voix_volume: 100 } } });
    const [a, b] = c.resultats;
    assert.equal(a.statut, 'bloque');
    assert.match(a.message, /^Rien n'est parti : ce son n'est pas disponible sur Instagram/);
    assert.doesNotMatch(a.message, /Zernio|API|audio/i);
    assert.equal(b.statut, 'programmé', b.message);
    const pub = vus.find((x) => x.args[0] === 'publier' && x.args[1] === 'mon-reel');
    assert.ok(pub.args.includes('--envoyer') && pub.o.ecriture === true);
    assert.deepEqual([arg(pub.args, '--son'), arg(pub.args, '--son-volume'), arg(pub.args, '--voix-volume')], ['29681284078172916', '20', '100']);
    assert.ok(vus.filter((x) => x.args[0] === 'son').every((x) => x.o.ecriture === false), 'la relecture du son ne porte jamais l\'écriture');
  });

  test('en vrai, publié avec son : la phrase le dit', async () => {
    const r = await recap([{ slug: 'mon-reel', quand: QUAND }], config);
    const executer = async (args) => {
      if (args[0] === 'verifier' || args[0] === 'son') {
        const x = spawnSync('python3', [path.join(depot, 'outils', 'zernio.py'), ...args], { cwd: depot, env: { ...process.env, HOC_DEPOT: depot }, encoding: 'utf8' });
        return { code: x.status, sortie: x.stdout + x.stderr };
      }
      return { code: 0, sortie: 'POST 6aa000000000000000000001 statut=programmé lien=à\nFAIT\n' };
    };
    const c = await confirmer(r.recap_id, { ...config, publication: { simulation: false } }, { executer, plateformes: IG(['mon-reel']),
      sons: { 'mon-reel': { id: '322565551554019', son_volume: 25, voix_volume: 100 } } });
    assert.equal(c.resultats[0].statut, 'programmé');
    assert.match(c.resultats[0].message, /Sur Instagram, le son « Deck The Halls \(Jazz\) » est en fond \(son à 25, ta voix à 100\)\./);
  });
});
