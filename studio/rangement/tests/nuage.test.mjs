// La Galerie en ligne côté outils (contrat 18.2 ter) : arrivée depuis le bucket (billet, ancien format, doublon, objet
// refusé, tournage par la date de prise lue à distance), analyse en deux temps, envoi et migration (à blanc, réelle,
// coupée puis reprise), récupération coupée puis reprise, cache (rien de protégé retiré), corbeille en ligne, lien
// refusé tant que l'original n'est pas là. Faux R2 seulement, client « temoin-cloud ».
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.STUDIO_CLIENT = 'temoin-cloud';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const CODE = path.join(ICI, '..', '..');
const { bacCloud, video, sha } = await import('../../tests-communs/bac-cloud.mjs');
const { Galerie } = await import('../lib/galerie.mjs');
const { envoyerFiche, enLigne, lireEtatNuage } = await import('../lib/nuage.mjs');
const { MORCEAU } = await import('../lib/r2.mjs');

let b;
before(async () => { b = await bacCloud(); });
after(async () => { await b.arreter(); });

// Jamais spawnSync ici : le faux R2 tourne dans ce processus, il doit pouvoir répondre pendant que l'outil travaille.
const lancer = (script, args, env = {}) => new Promise((ok) => {
  const p = spawn(process.execPath, [path.join(CODE, 'rangement', script), ...args, '--config', b.configP], {
    env: { ...process.env, ...b.env, GALERIE_VISAGE: path.join(CODE, 'serveur', 'tests', 'faux-visage.mjs'), ...env } });
  let out = '', err = '';
  const t = setTimeout(() => p.kill('SIGKILL'), 300000);
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => { clearTimeout(t); ok({ code, out, err, lignes: out.trim().split('\n') }); });
});
const g = () => new Galerie(b.galerie);
const cles = (prefixe) => b.faux.objets().map((o) => o.cle).filter((c) => c.startsWith(prefixe));
const sansTiret = (t) => assert.ok(!String(t).includes(String.fromCharCode(0x2014)), 'tiret long');

test('arrivée : billet reçu -> fiche sans fichier local, id du billet gardé, billet effacé ; doublon et objet refusé à la corbeille en ligne', async () => {
  const src = video(path.join(b.racine, 'src', 'IMG_0001.MOV'), { duree: 2, prise: Date.now() - 3600e3 });
  const id = '20261219-100000-abcd';
  const cle = await b.arrivee(src, { id, nom: 'IMG_0001.MOV' });
  const r = await lancer('galerie.mjs', ['entrer', '--distant', cle, '--billet', `arrivees/${id}.json`, '--id', id, '--nom', 'IMG_0001.MOV']);
  assert.equal(r.code, 0, r.err + r.out);
  assert.match(r.out, new RegExp(`^ENTRE ${id} b-roll IMG_0001.MOV$`, 'm'));
  const f = b.lireFiche(id);
  assert.equal(f.origine.genre, 'iphone');
  assert.equal(f.analyse.etat, 'a_faire');
  assert.equal(f.distant.cle, cle);
  assert.equal(f.distant.taille, fs.statSync(src).size);
  assert.equal(f.distant.verifie, null);
  assert.ok(!fs.existsSync(path.join(b.galerie, f.fichier)), "pas encore sur le Mac");
  assert.ok(Math.abs(f.duree_s - 2) < 0.2, 'durée lue à distance');
  assert.deepEqual(cles('arrivees/'), [], 'billet effacé');

  // Le même fichier renvoyé : la fiche existante sert, l'objet en double part à la corbeille en ligne.
  const id2 = '20261219-100100-efgh';
  const cle2 = await b.arrivee(src, { id: id2, nom: 'IMG_0001.MOV' });
  const r2 = await lancer('galerie.mjs', ['entrer', '--distant', cle2, '--billet', `arrivees/${id2}.json`, '--id', id2, '--nom', 'IMG_0001.MOV']);
  assert.match(r2.out, new RegExp(`^DOUBLON ${id} IMG_0001.MOV$`, 'm'), r2.out + r2.err);
  assert.equal(b.lireFiche(id2), null);
  assert.ok(cles('corbeille/').includes(`corbeille/${id2}/IMG_0001.MOV`));
  assert.ok(!cles('originaux/').includes(cle2));

  // Pas un média : corbeille en ligne et journal ; trop gros (objet annoncé à 5 Go) : pareil.
  await b.r2.ecrire('originaux/20261219-100200-ijkl/notes.pdf', 'pdf');
  const r3 = await lancer('galerie.mjs', ['entrer', '--distant', 'originaux/20261219-100200-ijkl/notes.pdf', '--id', '20261219-100200-ijkl', '--nom', 'notes.pdf']);
  assert.match(r3.out, /^CORBEILLE TYPE notes.pdf$/m);
  await b.r2.ecrire('originaux/20261219-100300-mnop/gros.mov', 'x');
  const meta = `${b.faux.chemin('originaux/20261219-100300-mnop/gros.mov')}.meta.json`;
  fs.writeFileSync(meta, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta, 'utf8')), taille: 5e9 }));
  const r4 = await lancer('galerie.mjs', ['entrer', '--distant', 'originaux/20261219-100300-mnop/gros.mov', '--id', '20261219-100300-mnop', '--nom', 'gros.mov']);
  assert.match(r4.out, /^CORBEILLE TROP_GROS gros.mov$/m);
  const journal = fs.readFileSync(path.join(b.galerie, '.nuage', 'journal.jsonl'), 'utf8');
  assert.match(journal, /"op":"arrivee_refusee".*"raison":"TYPE"/);
  assert.match(journal, /"op":"arrivee_refusee".*"raison":"TROP_GROS"/);
  sansTiret(r.out + r2.out + r3.out + r4.out);
});

test("arrivée à l'ancien format du lot 0 (objet sans billet) : copiée sous originaux/<id>/, puis effacée", async () => {
  const src = video(path.join(b.racine, 'src', 'ancien.mov'), { duree: 1, prise: Date.now() - 7200e3 });
  await b.r2.ecrire('arrivees/2026/12/20261218-0900-x1y2.mov', fs.readFileSync(src));
  const r = await lancer('galerie.mjs', ['entrer', '--distant', 'arrivees/2026/12/20261218-0900-x1y2.mov', '--nom', '20261218-0900-x1y2.mov']);
  assert.equal(r.code, 0, r.err);
  const id = /^ENTRE (\S+) /m.exec(r.out)?.[1];
  assert.ok(id, r.out);
  assert.equal(b.lireFiche(id).distant.cle, `originaux/${id}/20261218-0900-x1y2.mov`);
  assert.ok(cles('originaux/').includes(`originaux/${id}/20261218-0900-x1y2.mov`));
  assert.deepEqual(cles('arrivees/'), []);
});

test('tournage par la date de prise lue à distance : filmé pendant la fenêtre, envoyé après sa fermeture (moins de 6 h) -> rattaché ; filmé hors fenêtre -> sans tournage', async () => {
  const ouverte = Date.now() - 5 * 3600e3, fermee = Date.now() - 2 * 3600e3;
  fs.writeFileSync(path.join(b.home, 'tournages', 'plan-essai.json'), JSON.stringify({ version: 1, fenetre: { ouverte_le: new Date(ouverte).toISOString(), fermee_le: new Date(fermee).toISOString() } }));
  const dedans = video(path.join(b.racine, 'src', 'IMG_0101.MOV'), { duree: 1, prise: ouverte + 3600e3, taille: '320x480' });
  const dehors = video(path.join(b.racine, 'src', 'IMG_0102.MOV'), { duree: 1, prise: ouverte - 86400e3, taille: '320x500' });
  for (const [src, id, nom] of [[dedans, '20261219-110000-tour', 'IMG_0101.MOV'], [dehors, '20261219-110100-hors', 'IMG_0102.MOV']]) {
    const cle = await b.arrivee(src, { id, nom });
    const r = await lancer('galerie.mjs', ['entrer', '--distant', cle, '--billet', `arrivees/${id}.json`, '--id', id, '--nom', nom, '--arrive-le', new Date().toISOString()]);
    assert.match(r.out, /^ENTRE /m, r.out + r.err);
  }
  assert.equal(b.lireFiche('20261219-110000-tour').origine.tournage, 'plan-essai');
  assert.equal(b.lireFiche('20261219-110100-hors').origine.tournage, null);
  fs.rmSync(path.join(b.home, 'tournages', 'plan-essai.json'));
});

test("analyse en deux temps : vignette lue à distance (IMAGE), puis téléchargement, empreinte relue, version légère", async () => {
  const id = '20261219-100000-abcd';
  const r = await lancer('analyser.mjs', [id]);
  assert.equal(r.code, 0, r.err + r.out);
  const ordre = r.lignes.map((l) => l.split(' ')[0]);
  assert.deepEqual(ordre.filter((x) => ['IMAGE', 'TELECHARGE', 'ANALYSE', 'LEGERE', 'OK'].includes(x)), ['IMAGE', 'TELECHARGE', 'ANALYSE', 'LEGERE', 'OK']);
  const f = b.lireFiche(id);
  assert.equal(f.analyse.etat, 'faite');
  assert.ok(f.vignettes.length && fs.existsSync(path.join(b.galerie, f.vignettes[0])));
  assert.ok(fs.existsSync(path.join(b.galerie, f.fichier)), 'original téléchargé');
  assert.equal(f.empreinte, sha(fs.readFileSync(path.join(b.galerie, f.fichier))));
  assert.equal(f.distant.verifie, f.empreinte, 'confirmé en ligne');
  assert.ok(enLigne(f));
  assert.equal(f.legere, `legeres/${id}.mp4`);
  const h = spawnSync('/opt/homebrew/bin/ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,codec_name', '-of', 'csv=p=0', path.join(b.galerie, f.legere)], { encoding: 'utf8' });
  if (h.status === 0) assert.match(h.stdout.trim(), /^h264,(540,960|540,\d+)$/);
});

test('migration : à blanc (rien ne bouge), puis réelle avec une coupure au milieu d\'un gros envoi, reprise sans renvoyer les morceaux déjà partis', async () => {
  // Trois petits fichiers d'avant et un gros (3 morceaux), le gros en dernier.
  b.fiche('20260101-100000-aaaa', { octets: 2000, ajoute_le: '2026-01-01T10:00:00+01:00' });
  b.fiche('20260102-100000-bbbb', { octets: 3000, ajoute_le: '2026-01-02T10:00:00+01:00', type: 'photo', ext: '.jpg', nom: 'photo.jpg' });
  b.fiche('20260103-100000-cccc', { octets: 4000, ajoute_le: '2026-01-03T10:00:00+01:00' });
  b.fiche('20260104-100000-gros', { octets: MORCEAU * 2 + 777, ajoute_le: '2026-01-04T10:00:00+01:00', nom: 'cam.mov' });
  const avant = cles('originaux/').length;
  const essai = await lancer('nuage.mjs', ['migrer', '--essai']);
  assert.equal(essai.code, 0, essai.err);
  assert.match(essai.out, /^ESSAI 20260104-100000-gros \d+ originaux\/20260104-100000-gros\/cam.mov$/m);
  assert.match(essai.out, /^FIN total=\d+ octets=\d+ essai=1$/m);
  assert.equal(cles('originaux/').length, avant, 'rien envoyé à blanc');
  assert.equal(b.lireFiche('20260101-100000-aaaa').distant, undefined);

  b.faux.pannes.couperPutPart = { n: 2, fois: 1000 };
  const r1 = await lancer('nuage.mjs', ['migrer']);
  b.faux.pannes.couperPutPart = null;
  assert.match(r1.out, /^ENVOYE 20260101-100000-aaaa 2000$/m, r1.out + r1.err);
  assert.match(r1.out, /^ERREUR 20260104-100000-gros RESEAU$/m, r1.out);
  assert.equal(b.lireFiche('20260104-100000-gros').envoi.etat, 'erreur');
  const etatEnvoi = JSON.parse(fs.readFileSync(path.join(b.galerie, '.nuage', 'envois', '20260104-100000-gros.json'), 'utf8'));
  assert.ok(etatEnvoi.parts[1] && !etatEnvoi.parts[2], 'le premier morceau est gardé');
  const m1 = lireEtatNuage(g()).migration;
  assert.equal(m1.erreurs, 1);
  assert.equal(m1.fini_le, null);

  const depuis = b.faux.journal.length;
  const r2 = await lancer('nuage.mjs', ['migrer']);
  assert.equal(r2.code, 0, r2.out + r2.err);
  assert.match(r2.out, /^ENVOYE 20260104-100000-gros \d+$/m);
  const parts = b.faux.journal.slice(depuis).filter((j) => j.methode === 'PUT' && j.requete.partNumber).map((j) => j.requete.partNumber).sort();
  const manquants = ['1', '2', '3'].filter((n) => !etatEnvoi.parts[n]);
  assert.deepEqual(parts, manquants, 'seuls les morceaux manquants repartent');
  assert.ok(!parts.includes('1'));
  const m = lireEtatNuage(g()).migration;
  assert.equal(m.faits, m.total, JSON.stringify(m));
  assert.equal(m.octets_faits, m.octets_total);
  assert.ok(m.fini_le);
  for (const id of ['20260101-100000-aaaa', '20260102-100000-bbbb', '20260103-100000-cccc', '20260104-100000-gros']) {
    const f = b.lireFiche(id);
    assert.ok(enLigne(f), id);
    assert.equal(f.envoi, undefined);
    assert.equal((await b.r2.empreinte(f.distant.cle)).empreinte, f.empreinte);
  }
  assert.match(fs.readFileSync(path.join(b.galerie, '.nuage', 'journal.jsonl'), 'utf8'), /"op":"envoye"/);
  // Un deuxième passage n'a plus rien à faire.
  assert.match((await lancer('nuage.mjs', ['migrer', '--essai'])).out, /^FIN total=0 octets=0 essai=1$/m);
});

test('récupérer un original coupé au milieu puis repris ; lier refuse tant que l\'original n\'est pas là ; choisir le récupère', async () => {
  const id = '20260104-100000-gros';
  const f = b.lireFiche(id);
  fs.rmSync(path.join(b.galerie, f.fichier), { force: true });
  fs.mkdirSync(path.join(b.depot, 'contenus', 'un-reel'), { recursive: true });
  fs.writeFileSync(path.join(b.depot, 'contenus', 'un-reel', 'etat.json'), JSON.stringify({ version: 1, titre: 'Un reel', format: 'reel' }));
  assert.throws(() => g().lier(b.media, 'un-reel', id), (e) => e.code === 'DISTANT');
  b.faux.pannes.couperGetApres = 20_000_000;
  const r = await g().rapatrier(b.r2, [id]);
  assert.equal(r.rapatries, 1);
  assert.equal(sha(fs.readFileSync(path.join(b.galerie, f.fichier))), f.empreinte);
  assert.ok(b.lireFiche(id).cache.utilise_le);
  // L'outil de la Galerie récupère lui-même avant de poser (agents).
  const autre = b.lireFiche('20260103-100000-cccc');
  fs.rmSync(path.join(b.galerie, autre.fichier));
  const c = await lancer('galerie.mjs', ['choisir', 'un-reel', autre.id]);
  assert.equal(c.code, 0, c.out + c.err);
  assert.match(c.out, new RegExp(`^RAPATRIE ${autre.id}$`, 'm'));
  assert.ok(fs.existsSync(path.join(b.media, 'un-reel', 'b-roll', `${autre.id}.mov`)));
});

test('cache plein : seuls les originaux en ligne, anciens, sans contenu en cours ni autre lien quittent le Mac ; version légère faite avant', async () => {
  const { passerCache } = await import('../cache.mjs');
  const { lireConfig } = await import('../lib/commun.mjs');
  const src = video(path.join(b.racine, 'src', 'vieux.mov'), { duree: 1 });
  const ids = { vieux: '20250101-100000-vvvv', photo: '20250102-100000-pppp', pasEnLigne: '20250103-100000-nnnn', lie: '20250104-100000-llll',
    recent: '20250105-100000-rrrr', utilise: '20250106-100000-uuuu' };
  b.fiche(ids.vieux, { source: src, ajoute_le: '2025-01-01T10:00:00+01:00' });
  b.fiche(ids.photo, { type: 'photo', ext: '.jpg', nom: 'p.jpg', octets: 5000, ajoute_le: '2025-01-02T10:00:00+01:00' });
  b.fiche(ids.pasEnLigne, { octets: 5000, ajoute_le: '2025-01-03T10:00:00+01:00' });
  b.fiche(ids.lie, { octets: 5000, ajoute_le: '2025-01-04T10:00:00+01:00' });
  b.fiche(ids.recent, { octets: 5000, ajoute_le: new Date().toISOString(), arrive_le: new Date().toISOString() });
  b.fiche(ids.utilise, { octets: 5000, ajoute_le: '2025-01-06T10:00:00+01:00', utilisations: [{ slug: 'un-reel', type: 'b-roll', le: '2025-01-06T10:00:00+01:00', source: 'toi' }] });
  for (const id of [ids.vieux, ids.photo, ids.lie, ids.recent, ids.utilise]) await envoyerFiche(b.r2, g(), id);
  fs.mkdirSync(path.join(b.media, 'autre'), { recursive: true });
  fs.linkSync(path.join(b.galerie, 'fichiers', `${ids.lie}.mov`), path.join(b.media, 'autre', `${ids.lie}.mov`));
  const config = lireConfig(b.configP);
  config.client = { ...config.client, stockage: { ...config.client.stockage, cache_go: 1e-9 } };
  const dits = [];
  const r = await passerCache(config, { dire: (l) => dits.push(l) });
  const retires = r.retires.map((x) => x.id);
  assert.ok(retires.includes(ids.vieux) && retires.includes(ids.photo), dits.join('\n'));
  for (const [id, raison] of [[ids.pasEnLigne, 'pas_en_ligne'], [ids.lie, 'lie'], [ids.recent, 'recent'], [ids.utilise, 'contenu_pas_poste']]) {
    assert.ok(!retires.includes(id), id);
    assert.ok(fs.existsSync(path.join(b.galerie, 'fichiers', `${id}${id === ids.photo ? '.jpg' : '.mov'}`)), id);
    assert.ok(dits.includes(`GARDE ${id} ${raison}`), `${id} ${raison} : ${dits.join(' | ')}`);
  }
  assert.ok(!fs.existsSync(path.join(b.galerie, 'fichiers', `${ids.vieux}.mov`)));
  assert.ok(fs.existsSync(path.join(b.galerie, 'legeres', `${ids.vieux}.mp4`)), 'version légère faite avant');
  assert.equal(b.lireFiche(ids.vieux).legere, `legeres/${ids.vieux}.mp4`);
  assert.match(fs.readFileSync(path.join(b.galerie, '.nuage', 'journal.jsonl'), 'utf8'), new RegExp(`"op":"cache_retrait","id":"${ids.vieux}"`));
});

test('corbeille en ligne : supprimer une fiche en ligne copie l\'objet dans corbeille/ puis l\'efface de originaux/ ; même sans original sur le Mac', async () => {
  const id = '20250102-100000-pppp';   // photo retirée du Mac par le cache, en ligne seulement
  const f = b.lireFiche(id);
  assert.ok(!fs.existsSync(path.join(b.galerie, f.fichier)));
  const r = await lancer('galerie.mjs', ['supprimer', id]);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, new RegExp(`^CORBEILLE ${id} octets=\\d+ en_ligne=1$`, 'm'));
  assert.equal(b.lireFiche(id), null);
  assert.ok(cles('corbeille/').includes(`corbeille/${id}/p.jpg`));
  assert.ok(!cles('originaux/').includes(f.distant.cle));
  // Original encore sur le Mac : effacé (la copie en ligne est récupérable 30 jours), pas dans la Corbeille du Mac.
  const id2 = '20260101-100000-aaaa';
  const f2 = b.lireFiche(id2);
  const r2 = await lancer('galerie.mjs', ['supprimer', id2]);
  assert.match(r2.out, /en_ligne=1/);
  assert.ok(!fs.existsSync(path.join(b.galerie, f2.fichier)));
  assert.ok(!fs.existsSync(path.join(b.racine, 'Corbeille', f2.nom_origine)));
  assert.ok(cles('corbeille/').includes(`corbeille/${id2}/${f2.nom_origine}`));
});

test("archiver (Galerie en ligne) : les liens des contenus publiés depuis plus de 30 jours vers un original confirmé en ligne partent, rien d'autre", async () => {
  const enL = b.fiche('20250201-100000-arc1', { octets: 3000, ajoute_le: '2025-02-01T10:00:00+01:00' });
  b.fiche('20250201-100100-arc2', { octets: 3000, ajoute_le: '2025-02-01T10:01:00+01:00' });
  await envoyerFiche(b.r2, g(), enL.id);
  fs.mkdirSync(path.join(b.depot, 'publications'), { recursive: true });
  fs.writeFileSync(path.join(b.depot, 'publications', 'registre.json'), JSON.stringify({ version: 1, publications: {
    'vieux-reel': { statut: 'publié', publie_le: '2025-03-01T18:30:00+01:00' }, 'reel-recent': { statut: 'publié', publie_le: new Date().toISOString() } } }));
  for (const slug of ['vieux-reel', 'reel-recent']) {
    fs.mkdirSync(path.join(b.media, slug, 'b-roll'), { recursive: true });
    fs.mkdirSync(path.join(b.media, slug, 'face'), { recursive: true });
    for (const id of ['20250201-100000-arc1', '20250201-100100-arc2']) fs.linkSync(path.join(b.galerie, 'fichiers', `${id}.mov`), path.join(b.media, slug, 'b-roll', `${id}.mov`));
    fs.writeFileSync(path.join(b.media, slug, 'face', `${slug}-monte.mp4`), 'monte');
  }
  const r = await lancer('archiver.mjs', []);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^DELIE 20250201-100000-arc1.mov en ligne$/m);
  assert.match(r.out, /^GARDE 20250201-100100-arc2.mov pas encore en ligne$/m);
  assert.match(r.out, /^FIN archives=1 gardes=1$/m);
  assert.ok(!fs.existsSync(path.join(b.media, 'vieux-reel', 'b-roll', '20250201-100000-arc1.mov')));
  assert.ok(fs.existsSync(path.join(b.media, 'reel-recent', 'b-roll', '20250201-100000-arc1.mov')), 'publié depuis moins de 30 jours : gardé');
  assert.ok(fs.existsSync(path.join(b.media, 'vieux-reel', 'face', 'vieux-reel-monte.mp4')), 'la vidéo montée reste');
  assert.ok(fs.existsSync(path.join(b.galerie, 'fichiers', '20250201-100000-arc1.mov')), 'la Galerie garde le fichier');
  assert.equal(b.lireFiche(enL.id).utilisations.length, 0, "rien d'autre ne change dans la fiche");
});

test('sans le réglage : nuage.mjs et cache.mjs ne font rien', async () => {
  const r = await lancer('nuage.mjs', ['envoyer'], { STUDIO_CLIENT: 'temoin' });
  assert.equal(r.code, 2);
  assert.match(r.out, /^BLOQUE TYPE /m);
  const c = await lancer('cache.mjs', [], { STUDIO_CLIENT: 'temoin' });
  assert.match(c.out, /^BLOQUE TYPE /m);
  for (const f of ['nuage.mjs', 'cache.mjs', 'lib/nuage.mjs', 'lib/arrivee-distante.mjs', 'analyser.mjs', 'galerie.mjs', 'lib/galerie.mjs']) {
    sansTiret(fs.readFileSync(path.join(CODE, 'rangement', f), 'utf8'));
  }
  void crypto;
});
