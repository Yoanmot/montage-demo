// Couper-silences, journal du monteur de Yoan (2026-12-06) :
// - marge de fin sûre : la coupe automatique du serveur finissait 0,15 s après le dernier mot et mangeait la fin du CTA
//   (« Chaque matin... », rallongé de 0,3 s à la main) ; réglage du client « couper_fin_marge_s » (Yoan : 0,45 s) ou
//   « fin_marge » de cuts.json ; sans réglage (Romain), la sortie du serveur est écrite telle quelle ;
// - une seule prise (« Tes meilleures idées de contenu ») : cuts.json { "une_prise": true } garde tout d'un bloc,
//   blancs compris, seulement le début et la fin coupés, sans le serveur.
// Lancer : node --test skills/couper-silences/tests/*.test.mjs   (node, ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const COUPER = path.join(ICI, '..', 'scripts', 'couper.mjs');

// 10 mots ; le mot 7 (« abonne-toi. ») finit à 6,52 s, le mot 8 commence à 8 s (coupé par cuts.json).
const MOTS = ['Salut', 'à', 'toi.', 'euh', 'bon', 'Et', 'surtout', 'abonne-toi.', 'coupe', 'ça.'].map((t, i) => ({
  text: t, start: [1, 1.4, 1.8, 2.6, 3.2, 5.2, 5.6, 6.1, 8, 8.5][i], end: [1.3, 1.7, 2.3, 2.9, 3.6, 5.5, 6.0, 6.52, 8.4, 8.9][i] }));

function dossier(cuts) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'couper-fin-')));
  const video = path.join(d, 'essai.mp4');
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x112:r=30:d=10', '-f', 'lavfi',
    '-i', 'sine=f=300:d=10', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const w = path.join(d, 'essai-montage'); fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, 'info.json'), JSON.stringify({ video, fps: 30, largeur: 64, hauteur: 112, hdr: false, id: 'essai' }));
  fs.writeFileSync(path.join(w, 'words.json'), JSON.stringify({ words: MOTS }));
  fs.writeFileSync(path.join(w, 'cuts.json'), JSON.stringify(cuts));
  const racine = path.join(d, 'racine'); fs.mkdirSync(racine);
  fs.writeFileSync(path.join(racine, 'config'), 'CODE=essai');
  return { d, w, racine, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}

// Réponse du serveur : deux morceaux (mots 0-2, images 27-72 ; mots 5-7, images 153-200 : 0,15 s après « abonne-toi. »).
const REPONSE = {
  edl: { fps: 30, segments: [
    { i: 0, srcInF: 27, srcOutF: 72, outInF: 0, outOutF: 45, srcIn: 0.9, srcOut: 2.4, outIn: 0, outOut: 1.5, words: [0, 2], contiguous_prev: false },
    { i: 1, srcInF: 153, srcOutF: 200, outInF: 45, outOutF: 92, srcIn: 5.1, srcOut: 6.666667, outIn: 1.5, outOut: 3.066667, words: [5, 7], contiguous_prev: false }],
    joints_out_s: [1.5], stats: { segments: 2, kept_words: 6, total_words: 10, out_frames: 92, out_duration_s: 3.067, warnings: [] } },
  words_cut: { words: [] },
  filtre: '[0:v]fps=30:round=near,split=2[vi0][vi1];\n[0:a]aresample=48000,asplit=2[ai0][ai1];\n'
    + '[vi0]trim=start_frame=27:end_frame=72,setpts=PTS-STARTPTS[v0];\n'
    + '[ai0]atrim=start_sample=43200:end_sample=115200,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,afade=t=out:st=1.488000:d=0.012[a0];\n'
    + '[vi1]trim=start_frame=153:end_frame=200,setpts=PTS-STARTPTS[v1];\n'
    + '[ai1]atrim=start_sample=244800:end_sample=320000,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,afade=t=out:st=1.554667:d=0.012[a1];\n'
    + '[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]',
  sortie: 'Salut à toi. // Et surtout abonne-toi.',
};

async function compiler(x, client, { serveur = true } = {}) {
  let appels = 0;
  const srv = http.createServer((req, res) => { appels++; req.resume(); req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(REPONSE)); }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const env = { ...process.env, STUDIO_RACINE: x.racine, COUPER_API_TEST: `http://127.0.0.1:${srv.address().port}/v1` };
  if (client) env.STUDIO_CLIENT = client; else delete env.STUDIO_CLIENT;
  const p = spawn(process.execPath, [COUPER, 'compiler', x.w], { env });
  let out = ''; p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
  const code = await new Promise((ok) => p.on('close', ok));
  srv.close();
  if (!serveur) assert.equal(appels, 0, 'aucun appel au serveur');
  const lu = (f) => (fs.existsSync(path.join(x.w, f)) ? fs.readFileSync(path.join(x.w, f), 'utf8') : null);
  return { code, out, edl: JSON.parse(lu('edl.json') ?? 'null'), filtre: lu('filtre.txt') };
}

test('marge de fin : sans réglage (Romain), la sortie du serveur est écrite telle quelle', async () => {
  for (const client of ['romain', null]) {
    const x = dossier({ cuts: [[3, 4], [8, 9]] });
    const r = await compiler(x, client);
    assert.equal(r.code, 0, r.out);
    assert.equal(r.filtre, REPONSE.filtre);
    assert.deepEqual(r.edl, REPONSE.edl);
    assert.doesNotMatch(r.out, /marge de fin/);
    x.fin();
  }
});

test('marge de fin : chez Yoan, le dernier morceau finit 0,45 s après le dernier mot (vidéo, son, fondu, edl)', async () => {
  const x = dossier({ cuts: [[3, 4], [8, 9]] });
  const r = await compiler(x, 'yoan');
  assert.equal(r.code, 0, r.out);
  // 6,52 + 0,45 = 6,97 s -> image 210 (exclue)
  assert.match(r.filtre, /\[vi1\]trim=start_frame=153:end_frame=210,/);
  assert.match(r.filtre, /\[ai1\]atrim=start_sample=244800:end_sample=336000,.*afade=t=out:st=1\.888000:d=0\.012\[a1\]/);
  assert.match(r.filtre, /\[vi0\]trim=start_frame=27:end_frame=72,/, 'les autres morceaux ne bougent pas');
  const s = r.edl.segments.at(-1);
  assert.deepEqual([s.srcOutF, s.outOutF, r.edl.stats.out_frames], [210, 102, 102]);
  assert.match(r.out, /Fin : 0,33 s gardées en plus/);
  x.fin();
});

test('marge de fin : « fin_marge » de cuts.json, bornée par le mot suivant (coupé) et par la vidéo', async () => {
  let x = dossier({ cuts: [[3, 4], [8, 9]], fin_marge: 2 });
  let r = await compiler(x, 'romain');
  assert.equal(r.code, 0, r.out);
  assert.match(r.filtre, /\[vi1\]trim=start_frame=153:end_frame=240,/, 'jusqu\'à 0,02 s avant « coupe » (8 s)');
  x.fin();
  x = dossier({ cuts: [], fin_marge: 'beaucoup' });
  r = await compiler(x, 'yoan');
  assert.equal(r.code, 8, r.out);
  assert.match(r.out, /fin_marge/);
  x.fin();
});

test('une prise : tout gardé d\'un bloc (blancs compris), seulement le début et la fin coupés, sans le serveur', async () => {
  const x = dossier({ une_prise: true, fin: 7 });
  const r = await compiler(x, 'romain', { serveur: false });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /UNE PRISE : mots 0 à 7/);
  // début : 1 - 0,15 = 0,85 s -> image 25 ; fin : 6,52 + 0,45 = 6,97 s -> image 210
  assert.equal(r.filtre, '[0:v]fps=30:round=near,trim=start_frame=25:end_frame=210,setpts=PTS-STARTPTS[v];\n'
    + '[0:a]aresample=48000,atrim=start_sample=40000:end_sample=336000,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,afade=t=out:st=6.154667:d=0.012[a]');
  assert.deepEqual(r.edl.segments.map((s) => [s.srcInF, s.srcOutF, s.outOutF, s.words]), [[25, 210, 185, [0, 7]]]);
  const wc = JSON.parse(fs.readFileSync(path.join(x.w, 'words.cut.json'), 'utf8')).words;
  assert.equal(wc.length, 8, 'les mots 0 à 7, « euh » compris');
  assert.deepEqual([wc[0].start, wc[7].text], [0.167, 'abonne-toi.']);
  // la vidéo coupée se fabrique (filtre lisible par ffmpeg, bonne durée)
  const f = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', JSON.parse(fs.readFileSync(path.join(x.w, 'info.json'), 'utf8')).video,
    '-filter_complex', r.filtre, '-map', '[v]', '-map', '[a]', '-f', 'null', '-'], { encoding: 'utf8' });
  assert.equal(f.status, 0, f.stderr);
  x.fin();
});

test('une prise : refusée avec des « cuts » en plus', async () => {
  const x = dossier({ une_prise: true, cuts: [[3, 4]] });
  const r = await compiler(x, 'yoan', { serveur: false });
  assert.equal(r.code, 8, r.out);
  assert.match(r.out, /pas de « cuts » en plus/);
  x.fin();
});
