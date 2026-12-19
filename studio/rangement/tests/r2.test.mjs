// La bibliothèque R2 du Mac (rangement/lib/r2.mjs) contre le faux R2 (tests-communs/faux-r2.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { R2, stockageDe, MORCEAU } from '../lib/r2.mjs';
import { demarrerFauxR2 } from '../../tests-communs/faux-r2.mjs';
import { chargerClient } from '../../serveur/client.mjs';

let faux, r2, dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r2-test-'));
  faux = await demarrerFauxR2({ dossier: path.join(dir, 'r2'), bucket: 'essai' });
  r2 = new R2({ endpoint: faux.url, bucket: 'essai', cleId: 'cle', secret: 'secret' });
});
after(async () => { await faux.arreter(); fs.rmSync(dir, { recursive: true, force: true }); });

const sha = (b) => `sha256:${crypto.createHash('sha256').update(b).digest('hex')}`;

test('petit objet : écrire, regarder, lister, lire une plage, copier, effacer', async () => {
  await r2.ecrire('arrivees/a.json', '{"ok":true}', { type: 'application/json' });
  const h = await r2.regarder('arrivees/a.json');
  assert.equal(h.taille, 11);
  assert.equal(await r2.lireTexte('arrivees/a.json'), '{"ok":true}');
  assert.equal((await r2.lirePlage('arrivees/a.json', 1, 4)).toString(), '"ok"');
  assert.deepEqual((await r2.lister('arrivees/')).map((o) => o.cle), ['arrivees/a.json']);
  await r2.copier('arrivees/a.json', 'originaux/x/a b é.json');
  assert.equal((await r2.regarder('originaux/x/a b é.json')).taille, 11);
  await r2.effacer('arrivees/a.json');
  assert.equal(await r2.regarder('arrivees/a.json'), null);
  assert.equal(await r2.lireTexte('arrivees/a.json'), null);
});

test('sans signature : refusé', async () => {
  const r = await fetch(`${faux.url}/essai/originaux/x/a b é.json`);
  assert.equal(r.status, 403);
});

test('envoi en morceaux coupé au milieu puis repris, téléchargement coupé puis repris, empreinte en ligne', async () => {
  const src = path.join(dir, 'gros.mov');
  const buf = crypto.randomBytes(MORCEAU * 2 + 12345);
  fs.writeFileSync(src, buf);
  const etatP = path.join(dir, 'envoi.json');
  faux.pannes.couperPutPart = { n: 2, fois: 20 };
  await assert.rejects(r2.envoyer(src, 'originaux/g/gros.mov', { etatP, paralleles: 1 }));
  faux.pannes.couperPutPart = null;
  const etat = JSON.parse(fs.readFileSync(etatP, 'utf8'));
  assert.ok(etat.parts[1] && !etat.parts[2], 'le premier morceau est gardé');
  const avant = faux.journal.length;
  const fin = await r2.envoyer(src, 'originaux/g/gros.mov', { etatP, paralleles: 1 });
  const putParts = faux.journal.slice(avant).filter((j) => j.methode === 'PUT' && j.requete.partNumber).map((j) => j.requete.partNumber);
  assert.deepEqual(putParts.sort(), ['2', '3'], 'seuls les morceaux manquants repartent');
  assert.equal(fin.taille, buf.length);
  assert.ok(!fs.existsSync(etatP));
  assert.deepEqual(await r2.empreinte('originaux/g/gros.mov'), { empreinte: sha(buf), taille: buf.length });

  const dest = path.join(dir, 'retour', 'gros.mov');
  faux.pannes.couperGetApres = 5_000_000;
  const vus = [];
  await r2.telecharger('originaux/g/gros.mov', dest, { progression: (n) => vus.push(n) });
  assert.equal(sha(fs.readFileSync(dest)), sha(buf));
  assert.ok(!fs.existsSync(`${dest}.part`));
  const reprises = faux.journal.filter((j) => j.methode === 'GET' && j.chemin.endsWith('gros.mov'));
  assert.ok(reprises.length >= 3, 'une lecture de plus après la coupure');
});

test('erreurs passagères retentées', async () => {
  await r2.ecrire('t.txt', 'x');
  faux.pannes.refus = 2;
  assert.equal(await r2.lireTexte('t.txt'), 'x');
});

test("réglage : absent chez tous les clients sauf ceux qui l'ont posé ; R2.depuis lit la clé du fichier", () => {
  for (const n of fs.readdirSync(new URL('../../clients/', import.meta.url))) {
    const c = chargerClient({ id: n.replace(/\.json$/, '') });
    if (!['yoan', 'temoin-cloud'].includes(c.id)) assert.equal(stockageDe(c), null, `${c.id} sans stockage`);
  }
  const cle = path.join(dir, 'r2.env');
  fs.writeFileSync(cle, 'R2_COMPTE=abc\nR2_BUCKET=b\nR2_ACCESS_KEY_ID=id\nR2_SECRET_ACCESS_KEY=s\n');
  const client = { racineAbs: dir, stockage: { fournisseur: 'r2', bucket: 'b' } };
  const x = R2.depuis(client, { env: {} });
  assert.equal(x.hote, 'abc.r2.cloudflarestorage.com');
  assert.equal(x.protocole, 'https');
  const y = R2.depuis(client, { env: { STUDIO_R2_ENDPOINT: faux.url, STUDIO_R2_BUCKET: 'essai' } });
  assert.equal(y.bucket, 'essai');
  assert.equal(R2.depuis({ racineAbs: path.join(dir, 'absent'), stockage: { fournisseur: 'r2' } }, { env: {} }), null);
  assert.equal(stockageDe(client).cache_go, 40);
});

test('sous node --test, jamais le vrai bucket : sans faux R2 donné, pas d\'accès', () => {
  const cle = path.join(dir, 'r2-vrai.env');
  fs.writeFileSync(cle, 'R2_COMPTE=abc\nR2_BUCKET=b\nR2_ACCESS_KEY_ID=id\nR2_SECRET_ACCESS_KEY=s\n');
  const client = { racineAbs: dir, stockage: { fournisseur: 'r2', bucket: 'b', cle } };
  assert.ok(process.env.NODE_TEST_CONTEXT, 'lancé par node --test');
  assert.equal(R2.depuis(client, { env: { NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT } }), null);
  assert.ok(R2.depuis(client, { env: { NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT, STUDIO_R2_ENDPOINT: faux.url } }));
  assert.equal(R2.depuis(client, { env: { NODE_TEST_CONTEXT: '1', STUDIO_STOCKAGE: 'aucun' } }), null);
});
