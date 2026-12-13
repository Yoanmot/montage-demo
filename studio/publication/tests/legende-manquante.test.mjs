// Un reel sans légende au récapitulatif (studio de Yoan, 13/12/2026) : node --test studio/publication/tests/
//
// Un reel monté sans brief (un trend en plans de sa Galerie) n'a pas de légende. Le récapitulatif lui donne toujours son
// champ, vide et modifiable ; tant qu'il est vide, rien ne part, avec une phrase claire. La légende tapée est enregistrée
// au clic par l'outil du brief (brief.py ecrire --empreinte aucun : un script.md réduit à elle), relu par la publication.
// Chez Romain (outil du brief sans LEGENDE_SEULE) : rien ne change.
//
// Même montage que youtube.test.mjs : le faux zernio.py charge le vrai (head of content de Yoan, ZERNIO_REEL, sinon sa
// place dans le Workspace) ; l'outil du brief est le vrai aussi (BRIEF_REEL, à côté du zernio.py), copié avec ses
// briques dans le dépôt de test. Sans eux, sauté.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { confirmer, legendeSeulePossible, oublierRecaps, PHRASE_LEGENDE_MANQUANTE, recap } from '../publication.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
// Les outils du head of content de Yoan : HOC_OUTILS, sinon son dépôt (hoc-depot) s'il sait déjà écrire une légende seule,
// sinon la branche de ce lot (hoc-depot-sans-brief).
const aLegendeSeule = (d) => fs.existsSync(path.join(d, 'brief.py')) && /\bLEGENDE_SEULE\b/.test(fs.readFileSync(path.join(d, 'brief.py'), 'utf8'));
const HOC = process.env.HOC_OUTILS || ['hoc-depot', 'hoc-depot-sans-brief'].map((x) => path.resolve(ICI, `../../../../../../../perso/studio-yoan/${x}/outils`)).find(aLegendeSeule)
  || path.resolve(ICI, '../../../../../../../perso/studio-yoan/hoc-depot/outils');
const REEL = process.env.ZERNIO_REEL || path.join(HOC, 'zernio.py');
const PRET = fs.existsSync(REEL) && fs.existsSync(path.join(HOC, 'brief.py')) && /\bLEGENDE_SEULE\b/.test(fs.readFileSync(path.join(HOC, 'brief.py'), 'utf8'));
const DEMAIN = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const TT = '6af200000000000000000077';
const PROFIL_DEFAUT = '6ac75dec9a27558cf4810eff';
const ETAT_TIKTOK = {
  relie: true, compte: TT, nom: 'iayoan',
  video: { public: true, peut_poster: true, commentaires: true, duo: true, collage: true },
  photo: { public: true, peut_poster: true, commentaires: true, duo: null, collage: null },
};

let racine, depot, media, log, config;
function ecrire(f, t) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
const appels = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const publier = () => appels().filter((a) => a.argv[0] === 'publier');
const quand = () => `${DEMAIN} 18:30`;
const val = (argv, opt) => (argv.includes(opt) ? argv[argv.indexOf(opt) + 1] : undefined);

before(() => {
  if (!PRET) return;
  racine = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-legende-'));
  depot = path.join(racine, 'hoc');
  media = path.join(racine, 'Contenu');
  log = path.join(racine, 'appels.jsonl');
  fs.mkdirSync(path.join(depot, 'outils'), { recursive: true });
  for (const f of fs.readdirSync(HOC)) if (f.endsWith('.py') && f !== 'zernio.py') fs.copyFileSync(path.join(HOC, f), path.join(depot, 'outils', f));
  fs.copyFileSync(path.join(ICI, 'faux_zernio.py'), path.join(depot, 'outils', 'zernio.py'));
  // Le profil Zernio du client (client.json du head of content) : le compte TikTok se découvre sur lui.
  const client = path.join(path.dirname(HOC), 'client.json');
  if (fs.existsSync(client)) fs.copyFileSync(client, path.join(depot, 'client.json'));
  const PROFIL = (fs.existsSync(client) && JSON.parse(fs.readFileSync(client, 'utf8')).zernio?.profil) || PROFIL_DEFAUT;
  const lectures = path.join(racine, 'tiktok.json');
  fs.writeFileSync(lectures, JSON.stringify({
    accounts: [{ _id: TT, platform: 'tiktok', username: 'iayoan', profileId: { _id: PROFIL }, isActive: true, enabled: true }],
    creator: { creator: { canPostMore: true }, privacyLevels: [{ value: 'PUBLIC_TO_EVERYONE' }],
      postingLimits: { maxVideoDurationSec: 600, interactionSettings: { allow_comment: { enabled: true }, allow_duet: { enabled: true }, allow_stitch: { enabled: true } } } },
  }));
  process.env.FAUX_ZERNIO_LOG = log;
  process.env.FAUX_ZERNIO_REEL = REEL;
  process.env.FAUX_ZERNIO_TIKTOK = lectures;
  delete process.env.FAUX_ZERNIO_YOUTUBE;
  delete process.env.STUDIO_SIMULATION;
  config = { depot_hoc: depot, depot_mac: depot, media, publication: { simulation: true }, client: { id: 'yoan' } };
  // Un trend sans brief : ni script.md, ni légende.
  ecrire(path.join(depot, 'contenus', 'trend', 'etat.json'), JSON.stringify({ version: 1, titre: 'Ce que j\'entends', format: 'reel', genre: 'plans-texte' }));
  ecrire(path.join(media, 'trend', 'face', 'plan-monte.mp4'), 'video');
});

beforeEach(() => {
  if (!PRET) return;
  oublierRecaps();
  if (fs.existsSync(log)) fs.unlinkSync(log);
  fs.rmSync(path.join(depot, 'contenus', 'trend', 'script.md'), { force: true });
});

describe('légende manquante au récapitulatif', { skip: PRET ? false : 'outils du head of content sans LEGENDE_SEULE (HOC_OUTILS)' }, () => {
  test('sans légende : champ vide et modifiable, verdict bloqué avec la phrase, le reste du verdict gardé à part', async () => {
    assert.equal(legendeSeulePossible(config), true);
    const r = await recap([{ slug: 'trend', quand: quand() }], config, { tiktok: ETAT_TIKTOK });
    const e = r.elements[0];
    assert.equal(e.legende, null);
    assert.equal(e.legende_modifiable, true);
    assert.equal(e.verdict, 'BLOQUE');
    assert.deepEqual(e.legende_manquante, { message: PHRASE_LEGENDE_MANQUANTE, verdict_sinon: 'OK' });
    assert.ok(e.messages.includes(PHRASE_LEGENDE_MANQUANTE));
    assert.ok(!e.messages.some((m) => /Je ne trouve pas la légende|pas encore de légende validée/.test(m)), e.messages.join(' / '));
    // TikTok : il reprendra la légende tapée ; bloqué tant qu'elle est vide, « OK » sinon.
    const tk = e.plateformes.tiktok;
    assert.equal(tk.possible, true);
    assert.equal(tk.verdict, 'BLOQUE');
    assert.equal(tk.legende_modifiable, true);
    assert.notEqual(tk.legende_manquante?.verdict_sinon, 'BLOQUE', 'sans la légende, rien ne bloque TikTok (le faux fichier vidéo y laisse une alerte)');
  });

  test('chez Romain (outil du brief sans LEGENDE_SEULE) : pas de champ, l\'ancienne phrase', async () => {
    const brief = path.join(depot, 'outils', 'brief.py');
    const avant = fs.readFileSync(brief, 'utf8');
    fs.writeFileSync(brief, avant.replace(/LEGENDE_SEULE/g, 'AUTRE_CHOSE'));
    try {
      const e = (await recap([{ slug: 'trend', quand: quand() }], config)).elements[0];
      assert.equal(e.legende_modifiable, false);
      assert.equal(e.legende_manquante, undefined);
      assert.ok(e.messages.some((m) => /pas encore de légende validée/.test(m)), e.messages.join(' / '));
    } finally { fs.writeFileSync(brief, avant); }
  });

  test('au clic sans légende : rien ne part, la phrase dit quoi faire ; avec la légende tapée : elle part (simulation)', async () => {
    let r = await recap([{ slug: 'trend', quand: quand() }], config, { tiktok: ETAT_TIKTOK });
    let c = await confirmer(r.recap_id, config, { plateformes: { trend: ['instagram'] }, textes: { trend: { legende: '   ' } } });
    assert.equal(c.resultats[0].statut, 'bloque');
    assert.equal(c.resultats[0].message, `Pas programmé : ${PHRASE_LEGENDE_MANQUANTE}`);
    assert.equal(publier().length, 0);

    r = await recap([{ slug: 'trend', quand: quand() }], config, { tiktok: ETAT_TIKTOK });
    c = await confirmer(r.recap_id, config, { plateformes: { trend: ['instagram', 'tiktok'] }, tiktok: { trend: { consentement: true } },
      textes: { trend: { legende: 'Monstre des ténèbres' } } });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    assert.equal(c.resultats[0].envoi.legende, 'Monstre des ténèbres');
    assert.equal(c.resultats[0].envoi.legende_tiktok, 'Monstre des ténèbres', 'TikTok reprend la légende tapée');
    assert.ok(val(publier()[0].argv, '--legende-fichier'));
    assert.equal(fs.existsSync(path.join(depot, 'contenus', 'trend', 'script.md')), false, 'simulation : rien d\'écrit');
  });

  test('TikTok seul : sa légende tapée sert de légende', async () => {
    const r = await recap([{ slug: 'trend', quand: quand() }], config, { tiktok: ETAT_TIKTOK });
    const c = await confirmer(r.recap_id, config, { plateformes: { trend: ['tiktok'] }, tiktok: { trend: { consentement: true } },
      textes: { trend: { legende_tiktok: 'Pour TikTok' } } });
    assert.equal(c.resultats[0].statut, 'simulation', c.resultats[0].message);
    assert.equal(c.resultats[0].envoi.legende_tiktok, 'Pour TikTok');
  });

  test('pour de vrai : la légende est écrite par l\'outil du brief (script.md réduit à elle), relue, puis le post part', async () => {
    const vrai = { ...config, publication: { simulation: false } };
    const vus = [];
    const { lancerZernio } = await import('../publication.mjs');
    const executer = async (args, o) => {
      vus.push({ args, o });
      // L'outil du brief pour de vrai, sans git ; publier --envoyer : réponse d'un envoi réussi, rien ne sort d'ici.
      if (o.script === 'brief.py') return lancerZernio(vrai, args.filter((x) => x !== '--pousser'), o);
      if (args[0] === 'publier') return { code: 0, sortie: 'PLATEFORME instagram statut=programmé lien=à venir\nPOST 6aa statut=programmé lien=à venir\n' };
      return lancerZernio(vrai, args, o);
    };
    const r = await recap([{ slug: 'trend', quand: quand() }], vrai, { executer });
    assert.equal(r.elements[0].legende_modifiable, true);
    const c = await confirmer(r.recap_id, vrai, { executer, plateformes: { trend: ['instagram'] }, textes: { trend: { legende: 'Monstre des ténèbres' } } });
    assert.equal(c.resultats[0].statut === 'bloque', false, c.resultats[0].message);
    const b = vus.find((v) => v.o.script === 'brief.py');
    assert.deepEqual([b.args[0], b.args[1], val(b.args, '--empreinte')], ['ecrire', 'trend', 'aucun']);
    const md = fs.readFileSync(path.join(depot, 'contenus', 'trend', 'script.md'), 'utf8');
    assert.match(md, /- Brief : aucun \(reel tourné sans brief/);
    assert.match(md, /## Légende\n\nMonstre des ténèbres\n/);
    assert.ok(vus.some((v) => v.args[0] === 'publier' && v.args.includes('--envoyer')));
    // Le récapitulatif suivant la lit comme une légende normale (plus de champ « manquante »).
    oublierRecaps();
    const e = (await recap([{ slug: 'trend', quand: quand() }], vrai, { executer })).elements[0];
    assert.equal(e.legende, 'Monstre des ténèbres');
    assert.equal(e.legende_manquante, undefined);
    assert.equal(e.legende_modifiable, true);
  });
});
