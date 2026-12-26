// Ressource requise (studio de Yoan, 26/12/2026) : un contenu qui annonce un mot en commentaire ne part pas tant qu'aucune
// ressource gratuite EN LIGNE n'est choisie pour lui, reel normal comme reel d'essai ; un reel d'essai dont la fin dit le
// mot part avec la règle du mot sur chaque version (zernio.py essais --ressource). Cas réel : « Ton prénom écrit sur ton
// clavier », programmé le 25/12/2026 en 3 versions finissant par « Commente CLAVIER », sans ressource.
//
// Même montage que test-accroches.test.mjs : faux zernio.py qui charge le VRAI zernio.py de Yoan (réseau, git et --envoyer
// coupés), celui du worktree qui pose le mot sur les essais (ZERNIO_REEL_YOAN, sinon le premier qui a MOT_ESSAIS).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after, before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { confirmer, oublierRecaps, recap, motsDemandes, ressourceRequise, relierPosts } from '../publication.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(ICI, '../../tests-communs/test-accroches');
const PERSO = path.resolve(ICI, '../../../../../../../perso/studio-yoan');
const lire = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const REEL = process.env.ZERNIO_REEL_YOAN
  || ['hoc-depot-ressource-requise', 'hoc-depot'].map((d) => path.join(PERSO, d, 'outils', 'zernio.py')).find((f) => /\bMOT_ESSAIS\b/.test(lire(f) || ''));
const HOC = REEL ? path.resolve(REEL, '..', '..') : null;
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f));
const SAUTER = !REEL ? 'zernio.py qui pose le mot sur les essais introuvable' : !FFMPEG ? 'ffmpeg absent' : false;
const SLUG = 'ton-tableur-te-fait-perdre-des-clients';
const R = 'le-tableur-de-suivi';
const TIRET_LONG = String.fromCharCode(0x2014);
const RESSOURCE = `# Le modèle de tableur de suivi

- Statut : en ligne le 20/11/2026

## Message automatique
- Mot : TABLEUR
- Lien : https://ressources.yoanmottier.com/le-tableur-de-suivi/
- Message :
  > Salut {{first_name}}, voici le tableur.
- Validé par Yoan : 20/11/2026
`;
const PRETE = { slug: R, titre: 'Le modèle de tableur de suivi', mot: 'TABLEUR', disponible: true, a_valider: false,
  message: 'Salut [son prénom], voici le tableur.', bouton: '', empreinte: null };

let racine, depot, media, log, config, briefF;
const ecrire = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n), 'utf8'));
const appels = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
function video(f, couleur) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  assert.equal(spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${couleur}:s=64x112:d=2:r=1`, '-y', f], { stdio: 'ignore' }).status, 0);
}
// La fin des versions d'essai (versions-brief.json) : avec ou sans le mot.
function finEssai(texte) {
  const b = fixture('versions-brief-face.json');
  b.fin_essai = texte;
  ecrire(briefF, JSON.stringify(b));
}
const IG = { [SLUG]: ['instagram'] };
const TEST = { [SLUG]: { choix: 'test', jour: '2099-01-05' } };

before(() => {
  if (SAUTER) return;
  racine = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-ressource-requise-'));
  depot = path.join(racine, 'hoc');
  media = path.join(racine, 'Contenu');
  log = path.join(racine, 'appels.jsonl');
  fs.mkdirSync(path.join(depot, 'outils'), { recursive: true });
  fs.copyFileSync(path.join(ICI, 'faux_zernio.py'), path.join(depot, 'outils', 'zernio.py'));
  for (const n of ['commun.py', 'liaison.py']) fs.copyFileSync(path.join(HOC, 'outils', n), path.join(depot, 'outils', n));
  fs.copyFileSync(path.join(HOC, 'client.json'), path.join(depot, 'client.json'));
  ecrire(path.join(depot, 'outils', 'brief.py'), '# VERSIONS_ESSAI (témoin des tests du studio)\n');
  ecrire(path.join(depot, 'contenus', SLUG, 'etat.json'), JSON.stringify({ version: 1, titre: 'Ton tableur te fait perdre des clients', format: 'reel', genre: 'face-camera' }));
  fs.copyFileSync(path.join(FIX, 'script-versions-face.md'), path.join(depot, 'contenus', SLUG, 'script.md'));
  ecrire(path.join(depot, 'contenus', R, 'ressource.md'), RESSOURCE);
  ecrire(path.join(depot, 'site', R, 'index.html'), '<!doctype html>\n');
  const face = path.join(media, SLUG, 'face');
  const maitre = path.join(face, 'rush-montage');
  briefF = path.join(face, 'versions-brief.json');
  const etat = fixture('versions-etat-tout-fait.json');
  for (const v of Object.values(etat.versions)) delete v.a_jour;
  ecrire(path.join(maitre, 'versions', 'versions.json'), JSON.stringify(etat, null, 2));
  ['red', 'green', 'blue', 'yellow', 'purple'].forEach((c, i) => video(path.join(maitre, 'versions', `v${i + 1}`, `rush-v${i + 1}.mp4`), c));
  video(path.join(face, 'rush-monte.mp4'), 'black');
  process.env.FAUX_ZERNIO_LOG = log;
  process.env.FAUX_ZERNIO_REEL = REEL;
  process.env.STUDIO_RACINE = path.join(racine, 'racine');
  delete process.env.STUDIO_SIMULATION;
  config = { depot_hoc: depot, depot_mac: depot, media, publication: { simulation: true }, ressources: true,
    client: { id: 'yoan', racine: path.join(racine, 'racine'), reels_essai: true, zernio: { compte: 'ia.yoan' }, test_accroches: true } };
});
after(() => { if (racine) fs.rmSync(racine, { recursive: true, force: true }); delete process.env.STUDIO_RACINE; });
beforeEach(() => {
  if (SAUTER) return;
  try { fs.unlinkSync(log); } catch { /* rien */ }
  fs.rmSync(path.join(depot, 'publications'), { recursive: true, force: true });
  finEssai('Commente TABLEUR et je t\'envoie le modèle, et abonne-toi.');
  oublierRecaps();
});

test('les mots demandés : même règle que zernio.py (verbe en toutes casses, mot en capitales)', () => {
  assert.deepEqual(motsDemandes('Commente CLAVIER et je t\'envoie le prompt.'), ['CLAVIER']);
  assert.deepEqual(motsDemandes('commente « DICTÉE »', 'COMMENTEZ le mot GUIDE'), ['DICTEE', 'GUIDE']);
  assert.deepEqual(motsDemandes('Commente ce que tu en penses', 'Abonne-toi', '', null), []);
  assert.equal(ressourceRequise([], null, [], SLUG), null, 'un contenu sans mot n\'est pas touché');
  assert.equal(ressourceRequise(['CLAVIER'], null, [], SLUG),
    'La ressource gratuite promise par « Commente CLAVIER » n\'est pas encore en ligne : demande-la à ton head of content, puis reviens.');
  assert.match(ressourceRequise(['TABLEUR'], null, [PRETE], SLUG), /est en ligne : choisis « Le modèle de tableur de suivi »/);
  assert.equal(ressourceRequise(['TABLEUR'], R, [PRETE], SLUG), null);
  assert.match(ressourceRequise(['TABLEUR'], R, [{ ...PRETE, disponible: false }], SLUG), /pas encore en ligne/);
  assert.match(ressourceRequise(['CLAVIER'], R, [PRETE], SLUG), /la ressource choisie attend TABLEUR/);
});

describe('ressource requise au récapitulatif', { skip: SAUTER }, () => {
  test('reel normal qui dit le mot, aucune ressource en ligne : BLOQUE avec la phrase, rien ne part', async () => {
    const r = await recap([{ slug: SLUG, quand: '2099-01-05 18:30', ressource: '', test: { choix: 'normal' } }], config, { ressources: [] });
    const e = r.elements[0];
    assert.equal(e.verdict, 'BLOQUE');
    assert.ok(e.messages.includes('La ressource gratuite promise par « Commente TABLEUR » n\'est pas encore en ligne : demande-la à ton head of content, puis reviens.'), e.messages.join(' | '));
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: { [SLUG]: { choix: 'normal' } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.ok(!appels().some((y) => y.argv[0] === 'publier'));
  });

  test('reel d\'essai dont la fin dit le mot, sans ressource : BLOQUE en mode test, rien ne part', async () => {
    const r = await recap([{ slug: SLUG, quand: 'maintenant', ressource: '', test: { choix: 'test', jour: '2099-01-05' } }], config, { ressources: [] });
    const t = r.elements[0].test;
    assert.deepEqual(t.mots, ['TABLEUR']);
    assert.match(t.mot_requis, /« Commente TABLEUR » n'est pas encore en ligne/);
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: TEST });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.match(c.resultats[0].message, /^Pas programmé : La ressource gratuite promise par « Commente TABLEUR »/);
    assert.ok(!appels().some((y) => y.argv[0] === 'essais'), 'aucun essai lancé');
  });

  test('ressource en ligne choisie : programmable, et la règle du mot part avec chaque version (simulation)', async () => {
    const r = await recap([{ slug: SLUG, quand: 'maintenant', ressource: R, test: { choix: 'test', jour: '2099-01-05' } }], config, { ressources: [PRETE] });
    const e = r.elements[0];
    assert.equal(e.test.mot_requis, null);
    assert.ok(!e.messages.some((m) => /promise par/.test(m)), e.messages.join(' | '));
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: TEST });
    const x = c.resultats[0];
    assert.equal(x.statut, 'simulation', x.message);
    assert.match(x.message, /et ceux qui commentent TABLEUR sous une version recevraient « Le modèle de tableur de suivi »/);
    assert.equal(x.essais_envoi.length, 5);
    assert.ok(x.essais_envoi.every((v) => v.mot === 'TABLEUR'), JSON.stringify(x.essais_envoi.map((v) => v.mot)));
    const a = appels().find((y) => y.argv[0] === 'essais');
    assert.deepEqual(a.argv.slice(a.argv.indexOf('--ressource'), a.argv.indexOf('--ressource') + 2), ['--ressource', R]);
    assert.ok(!a.argv.includes('--envoyer'));
    assert.ok(!JSON.stringify(c).includes(TIRET_LONG));
  });

  test('ressource en ligne mais pas choisie : la phrase dit laquelle choisir', async () => {
    const r = await recap([{ slug: SLUG, quand: 'maintenant', ressource: '', test: { choix: 'test', jour: '2099-01-05' } }], config, { ressources: [PRETE] });
    assert.match(r.elements[0].test.mot_requis, /est en ligne : choisis « Le modèle de tableur de suivi »/);
  });

  test('pour de vrai : essais --ressource --envoyer ; règle non posée = « Brancher le mot » (mot-posts)', async () => {
    const vrai = { ...config, publication: { simulation: false } };
    const r = await recap([{ slug: SLUG, quand: 'maintenant', ressource: R, test: { choix: 'test', jour: '2099-01-05' } }], config, { ressources: [PRETE] });
    const vus = [];
    const executer = async (args) => { vus.push(args); return { code: 6, sortie: 'ESSAI v1 POST 6c01 statut=programmé quand=2099-01-05 09:00\nESSAI v2 MOT_NON_POSE refus\nMOT_NON_POSE essais=5 versions=v2 : relance\n' }; };
    const c = await confirmer(r.recap_id, vrai, { plateformes: IG, tests: TEST, executer });
    const x = c.resultats[0];
    assert.equal(x.statut, 'mot_non_pose', x.message);
    assert.deepEqual(x.relier_posts, { slug: SLUG, ressource: R });
    const e = vus.find((v) => v[0] === 'essais');
    assert.deepEqual(e.slice(-4), ['--ressource', R, '--envoyer', '--pousser']);
  });

  test('un contenu sans mot n\'est pas touché : ni blocage, ni ressource demandée aux versions', async () => {
    finEssai('Abonne-toi si tu veux voir la suite : je montre comment je le règle chez mes clients.');
    const r = await recap([{ slug: SLUG, quand: 'maintenant', ressource: '', test: { choix: 'test', jour: '2099-01-05' } }], config, { ressources: [] });
    assert.equal(r.elements[0].test.mots, undefined);
    assert.equal(r.elements[0].test.mot_requis, undefined);
    const c = await confirmer(r.recap_id, config, { plateformes: IG, tests: TEST });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    assert.match(c.resultats[0].message, /sans mot en commentaire/);
    assert.ok(!appels().find((y) => y.argv[0] === 'essais').argv.includes('--ressource'));
  });

  test('client sans ressources posées par le studio (Romain) : rien ne change', async () => {
    const romain = { ...config, ressources: false };
    const r = await recap([{ slug: SLUG, quand: 'maintenant', test: { choix: 'test', jour: '2099-01-05' } }], romain, { ressources: [] });
    assert.equal(r.elements[0].test.mots, undefined);
    assert.ok(!r.elements[0].messages.some((m) => /promise par/.test(m)));
  });

  test('relier aux posts déjà programmés : simulation de mot-posts, refus clair sans post', async () => {
    ecrire(path.join(depot, 'publications', 'essais', `${SLUG}.json`), JSON.stringify(fixture('essais-programme.json')));
    const s = await relierPosts(SLUG, R, config);
    assert.equal(s.statut, 'simulation', s.message);
    assert.match(s.message, /le mot serait branché sur 5 posts déjà programmés/);
    const a = appels().find((y) => y.argv[0] === 'mot-posts');
    assert.ok(a && !a.argv.includes('--envoyer'));
    const v = appels().find((y) => y.argv[0] === 'valider-message');
    assert.deepEqual(v.argv, ['valider-message', R, '--contenu', SLUG, '--essai'], 'le clic vaut validation (simulation : contrôle seul)');
    fs.rmSync(path.join(depot, 'publications'), { recursive: true, force: true });
    await assert.rejects(relierPosts(SLUG, R, config), /pas encore de post programmé/);
    fs.renameSync(path.join(depot, 'site', R), path.join(racine, 'site-de-cote'));
    try {
      ecrire(path.join(depot, 'publications', 'essais', `${SLUG}.json`), JSON.stringify(fixture('essais-programme.json')));
      await assert.rejects(relierPosts(SLUG, R, config), /n'est pas encore en ligne : demande-la à ton head of content/);
    } finally { fs.renameSync(path.join(racine, 'site-de-cote'), path.join(depot, 'site', R)); }
  });
});
