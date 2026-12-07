// Sons propres au reel générés par ElevenLabs (2026-12-06, « Tu as écrit commente GUIDE » : aucun accès depuis le
// studio). effet-sonore.py lit la clé posée par l'installation ($MONTEUR_CONFIG/.env), ne l'affiche jamais, écrit
// sons/<nom>.wav dans le dossier de montage et ne rappelle pas l'API pour une même description. Faux serveur local :
// aucun vrai appel.
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const OUTIL = path.join(ICI, '..', 'scripts', 'effet-sonore.py');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const CLE = 'cle-de-test-' + 'x'.repeat(20);

function bac({ cle = true } = {}) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'effet-son-')));
  const w = path.join(d, 'essai-montage'); fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, 'info.json'), '{}');
  const conf = path.join(d, 'monteur'); fs.mkdirSync(conf);
  if (cle) fs.writeFileSync(path.join(conf, '.env'), `ELEVENLABS_API_KEY=${CLE}\n`);
  const mp3 = path.join(d, 'son.mp3');
  const r = spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=900:d=0.6', '-c:a', 'libmp3lame', mp3]);
  assert.equal(r.status, 0, String(r.stderr));
  return { d, w, conf, mp3: fs.readFileSync(mp3), fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}

async function lancer(b, args, { statut = 200 } = {}) {
  const recus = [];
  const srv = http.createServer((req, res) => {
    let corps = ''; req.on('data', (x) => { corps += x; });
    req.on('end', () => { recus.push({ url: req.url, cle: req.headers['xi-api-key'], corps: JSON.parse(corps) }); res.statusCode = statut; res.end(statut === 200 ? b.mp3 : '{"detail":"quota"}'); });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const env = { ...process.env, MONTEUR_CONFIG: b.conf, ELEVENLABS_API_TEST: `http://127.0.0.1:${srv.address().port}` };
  delete env.ELEVENLABS_API_KEY; delete env.MONTEUR_SONS_CACHE;
  const p = spawn('python3', [OUTIL, ...args], { env });
  let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
  const code = await new Promise((ok) => p.on('close', ok));
  srv.close();
  return { code, out, recus };
}

test('effet sonore : généré par l\'API avec la clé du studio, jamais affichée, posé dans sons/ ; même description = cache', async () => {
  const b = bac();
  let r = await lancer(b, ['a single dry card slap on a wooden table', b.w, 'clac-carte', '--duree', '1']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.recus.length, 1);
  assert.equal(r.recus[0].url, '/v1/sound-generation');
  assert.equal(r.recus[0].cle, CLE);
  assert.deepEqual(r.recus[0].corps, { text: 'a single dry card slap on a wooden table', prompt_influence: 0.5, duration_seconds: 1 });
  assert.match(r.out, /PRÊT son=.*sons\/clac-carte\.wav/);
  assert.match(r.out, /"fichier": "sons\/clac-carte\.wav", "sousVoix": 20/);
  assert.ok(!r.out.includes(CLE), 'la clé n\'est jamais affichée');
  const wav = path.join(b.w, 'sons', 'clac-carte.wav');
  assert.ok(fs.statSync(wav).size > 1000);
  const fiche = fs.readFileSync(path.join(b.w, 'sons', 'clac-carte.json'), 'utf8');
  assert.ok(!fiche.includes(CLE));
  r = await lancer(b, ['a single dry card slap on a wooden table', b.w, 'clac-carte-2', '--duree', '1']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.recus.length, 0, 'aucun appel : déjà généré');
  assert.match(r.out, /CACHE/);
  b.fin();
});

test('effet sonore : sans clé, ElevenLabs qui refuse, arguments faux : un message clair, rien d\'appelé à tort', async () => {
  let b = bac({ cle: false });
  let r = await lancer(b, ['whoosh', b.w, 'souffle']);
  assert.equal(r.code, 3, r.out);
  assert.match(r.out, /CLE_MANQUANTE/);
  assert.equal(r.recus.length, 0);
  b.fin();
  b = bac();
  r = await lancer(b, ['whoosh', b.w, 'souffle'], { statut: 401 });
  assert.equal(r.code, 5, r.out);
  assert.match(r.out, /API_ELEVENLABS 401/);
  r = await lancer(b, ['whoosh', b.w, 'Mauvais Nom']);
  assert.equal(r.code, 2, r.out);
  r = await lancer(b, ['whoosh', b.w, 'souffle', '--duree', '40']);
  assert.equal(r.code, 2, r.out);
  r = await lancer(b, ['whoosh', b.d, 'souffle']);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /DOSSIER_INTROUVABLE/);
  b.fin();
});
