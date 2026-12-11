// Poster une vidéo YouTube (11/12/2026) : node --test studio/publication/tests/
//
// Même montage que tiktok.test.mjs, avec le zernio.py du head of content de Yoan (le seul qui connaît YouTube) :
// ZERNIO_REEL=<chemin>, sinon sa place dans le Workspace ; sans lui, sauté. Le faux zernio.py coupe le réseau, git et
// --envoyer ; la lecture des chaînes YouTube du profil vient d'un fichier (FAUX_ZERNIO_YOUTUBE). Le chemin « pour de
// vrai » passe par un exécuteur injecté qui note les appels.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compteYoutube, confirmer, erreursYoutube, oublierRecaps, recap, reposerMiniature, semaine, textesSimules } from '../publication.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const REEL = process.env.ZERNIO_REEL || path.resolve(ICI, '../../../../../../../perso/studio-yoan/hoc-depot/outils/zernio.py');
const SAIT_YOUTUBE = fs.existsSync(REEL) && /YOUTUBE_SEULEMENT/.test(fs.readFileSync(REEL, 'utf8'));
const CLIENT_HOC = path.join(path.dirname(path.dirname(REEL)), 'client.json');
const DEMAIN = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const YT = '6b1c54b1dd05d6b9f2a3ae4a';
const PROFIL = '6ab94a628e03c511f58e6cff';
const TITRE = 'Sept contenus en un après-midi : ma méthode';
const DESCRIPTION = 'Comment je prépare sept contenus en un après-midi.\nLe système, étape par étape.\n\n#contenu';
const TIRET_LONG = String.fromCharCode(0x2014);

let racine, depot, media, log, config;
function ecrire(f, t) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
function png(f, w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  ecrire(f, b);
}
const appels = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const publier = () => appels().filter((a) => a.argv[0] === 'publier');
const quand = () => `${DEMAIN} 18:30`;
const val = (argv, opt) => (argv.includes(opt) ? argv[argv.indexOf(opt) + 1] : undefined);

before(() => {
  racine = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-youtube-'));
  depot = path.join(racine, 'hoc');
  media = path.join(racine, 'Contenu');
  log = path.join(racine, 'appels.jsonl');
  fs.mkdirSync(path.join(depot, 'outils'), { recursive: true });
  fs.copyFileSync(path.join(ICI, 'faux_zernio.py'), path.join(depot, 'outils', 'zernio.py'));
  if (fs.existsSync(CLIENT_HOC)) fs.copyFileSync(CLIENT_HOC, path.join(depot, 'client.json'));
  const lectures = path.join(racine, 'youtube.json');
  fs.writeFileSync(lectures, JSON.stringify({ accounts: [{ _id: YT, platform: 'youtube', username: 'iayoan', profileId: { _id: PROFIL }, isActive: true, enabled: true }] }));
  process.env.FAUX_ZERNIO_LOG = log;
  process.env.FAUX_ZERNIO_REEL = REEL;
  process.env.FAUX_ZERNIO_YOUTUBE = lectures;
  delete process.env.FAUX_ZERNIO_TIKTOK;
  delete process.env.STUDIO_SIMULATION;
  config = { depot_hoc: depot, depot_mac: depot, media, publication: { simulation: true }, client: { id: 'yoan', zernio: { youtube: YT } } };

  ecrire(path.join(depot, 'contenus', 'sept-contenus', 'etat.json'), JSON.stringify({ version: 1, titre: 'Sept contenus', format: 'youtube' }));
  ecrire(path.join(depot, 'contenus', 'sept-contenus', 'script.md'),
    `# Sept contenus\n\n- Format : youtube\n\n## Texte complet\n\nJe me lance.\n\n## Titre YouTube\n\n${TITRE}\n\n## Description YouTube\n\n${DESCRIPTION}\n`);
  ecrire(path.join(media, 'sept-contenus', 'face', 'rush-monte.mp4'), 'video');
  // Un vlog sans brief : ni titre ni description.
  ecrire(path.join(depot, 'contenus', 'mon-vlog', 'etat.json'), JSON.stringify({ version: 1, titre: 'Mon vlog', format: 'youtube' }));
  ecrire(path.join(media, 'mon-vlog', 'face', 'vlog-monte.mp4'), 'video');
  ecrire(path.join(depot, 'contenus', 'faim', 'etat.json'), JSON.stringify({ version: 1, titre: 'Faim', format: 'reel' }));
  ecrire(path.join(depot, 'contenus', 'faim', 'script.md'), '# Faim\n\n## Légende\n\nTu as faim ?\n');
  ecrire(path.join(media, 'faim', 'face', 'rush-monte.mp4'), 'video');
});

beforeEach(() => {
  oublierRecaps();
  if (fs.existsSync(log)) fs.unlinkSync(log);
  fs.rmSync(path.join(media, 'sept-contenus', 'miniature'), { recursive: true, force: true });
});

describe('YouTube : le récapitulatif', { skip: SAIT_YOUTUBE ? false : 'zernio.py sans YouTube (ZERNIO_REEL)' }, () => {
  test('sans miniature : un bloc YouTube, ni Instagram ni TikTok, titre et description du brief', async () => {
    const r = await recap([{ slug: 'sept-contenus', quand: quand() }], config);
    const e = r.elements[0];
    assert.equal(e.type, 'youtube');
    assert.equal(e.plateformes.instagram.possible, false);
    assert.equal(e.plateformes.tiktok.possible, false);
    const y = e.plateformes.youtube;
    assert.equal(y.possible, true, JSON.stringify(e.messages));
    assert.equal(y.titre, TITRE);
    assert.equal(y.description, DESCRIPTION);
    assert.equal(y.visibilite, 'public');
    assert.equal(y.miniature_url, null);
    assert.deepEqual(y.limites, { titre: 100, description: 5000 });
    assert.equal(e.verdict, 'OK', JSON.stringify(y.messages));
    assert.ok(!('ressource' in e) && !e.message_dm, 'ni ressource ni mot sur YouTube');
    const v = appels()[0].argv;
    assert.equal(val(v, '--plateformes'), 'youtube');
    assert.equal(val(v, '--youtube-compte'), YT);
    assert.equal(val(v, '--visibilite'), 'public');
    assert.ok(!v.includes('--miniature'));
  });

  test('avec miniature : son chemin fixe est passé, son adresse est montrée', async () => {
    png(path.join(media, 'sept-contenus', 'miniature', 'miniature.png'), 1280, 720);
    const r = await recap([{ slug: 'sept-contenus', quand: quand(), visibilite: 'unlisted' }], config);
    const y = r.elements[0].plateformes.youtube;
    assert.match(y.miniature_url, /^\/api\/media\/sept-contenus\/miniature\/miniature\.png\?v=\d+$/);
    assert.equal(y.visibilite, 'unlisted');
    const v = appels()[0].argv;
    assert.equal(val(v, '--miniature'), path.join(media, 'sept-contenus', 'miniature', 'miniature.png'));
    assert.equal(val(v, '--visibilite'), 'unlisted');
  });

  test('miniature pas en 16:9 : bloquée avec une phrase claire', async () => {
    png(path.join(media, 'sept-contenus', 'miniature', 'miniature.png'), 800, 800);
    const r = await recap([{ slug: 'sept-contenus', quand: quand() }], config);
    const e = r.elements[0];
    assert.equal(e.verdict, 'BLOQUE');
    assert.ok(e.messages.some((m) => /pas au bon format \(800 x 800\)/.test(m)), JSON.stringify(e.messages));
  });

  test('vidéo sans brief : titre et description manquants, à écrire au récapitulatif', async () => {
    const r = await recap([{ slug: 'mon-vlog', quand: quand() }], config);
    const e = r.elements[0];
    assert.equal(e.verdict, 'BLOQUE');
    assert.equal(e.plateformes.youtube.modifiable, true);
    assert.ok(e.messages.some((m) => /pas encore de titre/.test(m)), JSON.stringify(e.messages));
  });

  test('chaîne pas reliée au studio : grisée, rien ne se vérifie', async () => {
    const r = await recap([{ slug: 'sept-contenus', quand: quand() }], { ...config, client: { id: 'temoin', zernio: { youtube: null } } });
    const e = r.elements[0];
    assert.equal(e.plateformes.youtube.possible, false);
    assert.match(e.plateformes.youtube.raison, /pas encore reliée/);
    assert.equal(appels().length, 0);
    assert.equal(compteYoutube({ client: { zernio: { youtube: 'pas-un-id' } } }), null);
  });
});

describe('YouTube : le clic', { skip: SAIT_YOUTUBE ? false : 'zernio.py sans YouTube (ZERNIO_REEL)' }, () => {
  test('simulation : YouTube seul, titre retouché, visibilité choisie au clic, miniature', async () => {
    png(path.join(media, 'sept-contenus', 'miniature', 'miniature.png'), 1280, 720);
    const r = await recap([{ slug: 'sept-contenus', quand: quand() }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: { 'sept-contenus': ['youtube'] }, youtube: { 'sept-contenus': { visibilite: 'private' } },
      textes: { 'sept-contenus': { titre_youtube: 'Mon après-midi <de> contenus' } } });
    const x = c.resultats[0];
    assert.equal(x.statut, 'simulation', x.message);
    assert.match(x.message, /programmée sur YouTube/);
    assert.match(x.message, /ton titre retouché serait enregistré/);
    assert.deepEqual(x.envoi.plateformes, ['youtube']);
    assert.equal(x.envoi.youtube.titre, 'Mon après-midi de contenus');
    assert.equal(x.envoi.youtube.description, DESCRIPTION);
    assert.equal(x.envoi.youtube.visibilite, 'private');
    assert.equal(x.envoi.youtube.miniature, true);
    const a = publier()[0].argv;
    assert.equal(val(a, '--plateformes'), 'youtube');
    assert.equal(val(a, '--visibilite'), 'private');
    assert.ok(a.includes('--titre-fichier') && !a.includes('--envoyer'));
    assert.ok(!a.includes('--ressource') && !a.includes('--son'));
  });

  test('rien de coché, ou Instagram coché : refusé, publier jamais lancé', async () => {
    for (const plateformes of [{}, { 'sept-contenus': ['instagram'] }, { 'sept-contenus': ['youtube', 'tiktok'] }]) {
      oublierRecaps();
      const r = await recap([{ slug: 'sept-contenus', quand: quand() }], config);
      const c = await confirmer(r.recap_id, config, { plateformes });
      assert.equal(c.resultats[0].statut, 'bloque');
      assert.match(c.resultats[0].message, /coche YouTube|YouTube seulement/);
    }
    assert.equal(publier().length, 0);
  });

  test('titre retouché faux : refusé avec la raison, rien ne part', async () => {
    const r = await recap([{ slug: 'sept-contenus', quand: quand() }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: { 'sept-contenus': ['youtube'] }, textes: { 'sept-contenus': { titre_youtube: 'T'.repeat(101) } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.match(c.resultats[0].message, /trop long pour YouTube \(101 caractères, 100 au plus\)/);
    assert.equal(publier().length, 0);
    assert.match(erreursYoutube({ description: `a ${TIRET_LONG} b` }).description_youtube, /tiret long/);
  });

  test('pour de vrai (exécuteur injecté) : le brief est écrit puis la vidéo part ; miniature refusée après le départ', async () => {
    const r = await recap([{ slug: 'mon-vlog', quand: quand() }], config);
    assert.equal(r.elements[0].verdict, 'BLOQUE');
    oublierRecaps();
    // Une vidéo sans brief, titre et description écrits au récapitulatif : brief.py youtube les enregistre.
    const vus = [];
    const sortieVerif = `CONTENU mon-vlog (youtube) sur @ia.yoan\nPLATEFORMES youtube\nYOUTUBE compte=${YT} nom=iayoan\n`
      + 'TITRE_YOUTUBE (titre retouché, 8 caractères) :\nMon vlog\nDESCRIPTION_YOUTUBE (description retouchée, 6 caractères) :\nLa vie\nVISIBILITE public\nMINIATURE aucune\nMOT aucun\nOK youtube\nOK prêt\n';
    const sortieBrief = 'CONTENU mon-vlog (youtube) sur @ia.yoan\nPLATEFORMES youtube\nYOUTUBE compte=x nom=y\nTITRE_YOUTUBE (contenus/mon-vlog/script.md, 8 caractères) :\nMon vlog\n'
      + 'DESCRIPTION_YOUTUBE (contenus/mon-vlog/script.md, 6 caractères) :\nLa vie\nVISIBILITE public\nMINIATURE aucune\nOK youtube\nOK prêt\n';
    let ecrit = false;
    const executer = async (args, o) => {
      vus.push({ args, o });
      if (o.script === 'brief.py') { ecrit = true; return { code: 0, sortie: 'OK youtube slug=mon-vlog empreinte=sha256:aa\n' }; }
      if (args[0] === 'verifier') {
        if (!ecrit) return { code: 1, sortie: 'CONTENU mon-vlog (youtube)\nPLATEFORMES youtube\nYOUTUBE compte=x nom=y\nVISIBILITE public\nMINIATURE aucune\nBLOQUE_YOUTUBE titre YouTube manquant : pas de brief\n' };
        return { code: 0, sortie: sortieBrief };
      }
      if (args[0] === 'publier') {
        return { code: 13, sortie: `PLATEFORME youtube statut=programmé lien=à venir\nPOST 6aa statut=programmé lien=à venir\nMINIATURE_NON_POSEE : la vidéo est programmé sur YouTube, mais...\n` };
      }
      return { code: 0, sortie: sortieVerif };
    };
    const vrai = { ...config, publication: { simulation: false } };
    const r2 = await recap([{ slug: 'mon-vlog', quand: quand() }], vrai, { executer });
    const y2 = r2.elements[0].plateformes.youtube;
    assert.equal(r2.elements[0].verdict, 'BLOQUE');
    assert.deepEqual(y2.a_ecrire, ['titre_youtube'], 'le titre manque : il s\'écrit ici');
    assert.equal(y2.verdict_sinon, 'OK');
    // Sans le titre au clic : rien ne part.
    const c0 = await confirmer(r2.recap_id, vrai, { executer, plateformes: { 'mon-vlog': ['youtube'] } });
    assert.equal(c0.resultats[0].statut, 'bloque');
    assert.match(c0.resultats[0].message, /pas encore de titre/);
    assert.equal(vus.filter((x) => x.args[0] === 'publier').length, 0);
    assert.equal(ecrit, false);

    // Le titre écrit au récapitulatif : enregistré dans le brief (créé), revérifié, la vidéo part ; la miniature est refusée après coup.
    oublierRecaps(); vus.length = 0;
    png(path.join(media, 'mon-vlog', 'miniature', 'miniature.png'), 1280, 720);
    const r3 = await recap([{ slug: 'mon-vlog', quand: quand() }], vrai, { executer });
    const c3 = await confirmer(r3.recap_id, vrai, { executer, plateformes: { 'mon-vlog': ['youtube'] }, textes: { 'mon-vlog': { titre_youtube: 'Mon vlog', description_youtube: 'La vie' } } });
    const x = c3.resultats[0];
    assert.equal(x.statut, 'miniature_non_posee', x.message);
    assert.match(x.message, /youtube\.com\/verify/);
    assert.deepEqual(x.miniature, { slug: 'mon-vlog' });
    const brief = vus.find((v) => v.o.script === 'brief.py');
    assert.deepEqual(brief.args.slice(0, 2), ['youtube', 'mon-vlog'], 'pas de script.md : brief.py youtube le crée');
    const pub = vus.find((v) => v.args[0] === 'publier');
    assert.ok(pub.args.includes('--envoyer') && pub.args.includes('--miniature'));
    fs.rmSync(path.join(media, 'mon-vlog', 'miniature'), { recursive: true, force: true });
  });

  test('reposer la miniature : simulation, puis refus clair', async () => {
    await assert.rejects(() => reposerMiniature('sept-contenus', config), /pas de miniature/);
    png(path.join(media, 'sept-contenus', 'miniature', 'miniature.png'), 1280, 720);
    const vus = [];
    const r = await reposerMiniature('sept-contenus', config, { executer: async (args, o) => { vus.push({ args, o }); return { code: 0, sortie: 'SIMULATION_OK\n' }; } });
    assert.equal(r.statut, 'simulation');
    assert.deepEqual(vus[0].args.slice(0, 3), ['miniature', 'sept-contenus', '--miniature']);
    assert.equal(vus[0].o.ecriture, false);
    const vrai = { ...config, publication: { simulation: false } };
    await assert.rejects(() => reposerMiniature('sept-contenus', vrai, { executer: async () => ({ code: 12, sortie: 'MINIATURE_REFUSEE : YouTube refuse la miniature (400)\n' }) }),
      /youtube\.com\/verify/);
  });

  test('semaine : une vidéo YouTube montée est proposée quand sa chaîne est reliée', async () => {
    const lundi = DEMAIN;
    const r = await semaine(lundi, config, [{ slug: 'sept-contenus', format: 'youtube', stade: 'monte' }]);
    assert.equal(r.elements[0].type, 'youtube');
    await assert.rejects(() => semaine(lundi, { ...config, client: { zernio: { youtube: null } } }, [{ slug: 'sept-contenus', format: 'youtube', stade: 'monte' }]), /Aucun contenu/);
  });

  test('un reel coché pour YouTube : refusé', async () => {
    const r = await recap([{ slug: 'faim', quand: quand() }], config);
    const c = await confirmer(r.recap_id, config, { plateformes: { faim: ['youtube'] } });
    assert.match(c.resultats[0].message, /seule une vidéo YouTube part sur YouTube/);
  });

  test('textesSimules lit le bloc YouTube', () => {
    const t = textesSimules(`REQUETE 3-post POST x/v1/posts\n${JSON.stringify({ content: 'D', mediaItems: [{ type: 'video', url: 'u', thumbnail: 'm' }],
      platforms: [{ platform: 'youtube', accountId: YT, platformSpecificData: { title: 'T', visibility: 'unlisted' } }] }, null, 2)}\n`);
    assert.deepEqual(t.youtube, { titre: 'T', description: 'D', visibilite: 'unlisted', miniature: true });
  });
});
