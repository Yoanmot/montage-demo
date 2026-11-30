// Les sons de sa Galerie au montage (studio de Yoan, 30/11/2026) : « mets le whoosh sur la coupe du hook », « prends ma
// musique X ». Le plan de montage pose un son de la Galerie par le chemin des sons propres au reel (élément `son` avec
// `fichier` et `sousVoix`), même hors d'une animation puisque c'est lui qui le demande, et sa musique par `ambiance`
// = { "fichier": ... } ; le rendu les mixe sous la voix. Vérifié sur un vrai rendu court : niveau mesuré à l'instant posé.
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3 avec numpy et scipy, node, ffmpeg ; ~20 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const FIXTURE = path.join(SK, 'rendu', 'tests', 'fixture-essai');
const YOAN = path.join(SK, 'animations-yoan', 'scripts', 'yoan.py');
const RENDU = path.join(SK, 'rendu', 'scripts', 'rendu.py');
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };

function ff(args) {
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
// Le niveau RMS (dB) d'une bande de fréquences entre deux instants d'un fichier.
function niveau(fichier, debut, duree, bande) {
  const r = spawnSync('ffmpeg', ['-nostdin', '-ss', String(debut), '-t', String(duree), '-i', fichier, '-af',
    `bandpass=f=${bande},astats=measure_overall=RMS_level:measure_perchannel=none`, '-f', 'null', '-'], { encoding: 'utf8' });
  const m = [...r.stderr.matchAll(/RMS level dB: (-?[\d.]+|-inf)/g)].pop();
  assert.ok(m, r.stderr.slice(-400));
  return m[1] === '-inf' ? -120 : Number(m[1]);
}
const lance = (script, ...args) => spawnSync('python3', [script, ...args], { env: env(), encoding: 'utf8' });

// Un dossier de montage d'essai : la vidéo coupée de la fixture, une « voix » (bruit entre 600 Hz et 3 kHz, rien à 220 Hz
// ni à 6 kHz), un bruitage de sa Galerie (6 kHz, 0,4 s) et une musique à lui (220 Hz, 3 s, plus courte que la vidéo).
function dossier(plan) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sons-galerie-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  ff(['-f', 'lavfi', '-i', 'color=c=0x806040:s=1080x1920:r=30:d=8.4', '-f', 'lavfi', '-i',
    "anoisesrc=d=8.4:c=pink:a=0.3,highpass=f=600,lowpass=f=3000,volume='0.6+0.4*sin(2*PI*3*t)':eval=frame,aformat=sample_rates=48000:channel_layouts=stereo",
    '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(d, 'essai.mp4')]);
  const galerie = path.join(d, 'Galerie', 'fichiers');
  fs.mkdirSync(galerie, { recursive: true });
  const whoosh = path.join(galerie, '20261130-120000-abcd.wav');
  const musique = path.join(galerie, '20261130-120100-efgh.mp3');
  ff(['-f', 'lavfi', '-i', 'sine=f=6000:d=0.4,afade=t=out:st=0.1:d=0.3,aformat=sample_rates=48000', whoosh]);
  ff(['-f', 'lavfi', '-i', 'sine=f=220:d=3,aformat=sample_rates=48000', musique]);
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify(plan({ whoosh, musique })));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  return { d, w, whoosh, musique };
}
const coupes = [{ type: 'faisceau', a: '@coupe1' }, { type: 'faisceau', a: '@coupe2' }, { type: 'faisceau', a: '@coupe3' }];

test('plan : un son de sa Galerie (hors animation) et sa musique sont acceptés, et le rendu les mixe à l\'instant posé', () => {
  const { d, w, whoosh, musique } = dossier(({ whoosh, musique }) => ({ contrat: 'timeline/1', densite: 'sobre',
    ambiance: { fichier: musique }, elements: [...coupes, { type: 'son', fichier: whoosh, sousVoix: 20, a: 'simples' }] }));
  let r = lance(YOAN, 'valider', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT plan valide/);
  r = lance(YOAN, 'sons', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT sons\.json : 1 son\(s\), musique la tienne \(20261130-120100-efgh\)/);
  const sj = JSON.parse(fs.readFileSync(path.join(w, 'sons.json'), 'utf8'));
  assert.deepEqual([sj.sons[0].fichier, sj.sons[0].niveau, sj.sons[0].calque], [whoosh, { rms_db_sous_voix: 20 }, null]);
  const mes = JSON.parse(fs.readFileSync(path.join(w, 'sons', 'musique-galerie.json'), 'utf8')).mesures;
  assert.equal(mes.boucle.reprises, 3, 'la musique de 3 s reprend du début jusqu\'à la fin de la vidéo');
  r = lance(RENDU, w, 'coupes,sons');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const sortie = path.join(d, 'essai-monte.mp4');
  const t = sj.sons[0].image / 30;
  // Le bruitage : sa bande (6 kHz) monte de plus de 15 dB à l'instant posé, rien juste avant ni juste après.
  const pendant = niveau(sortie, t, 0.3, '6000:w=600'), avant = niveau(sortie, t - 0.8, 0.3, '6000:w=600'), apres = niveau(sortie, t + 0.8, 0.3, '6000:w=600');
  assert.ok(pendant - avant > 15 && pendant - apres > 15, `whoosh ${pendant} dB, avant ${avant}, après ${apres}`);
  // La musique : présente du début à la fin (220 Hz, absente de la voix), y compris après sa première fin (3 s).
  const source = niveau(path.join(d, 'essai.mp4'), 1, 5, '220:w=20');
  for (const [a, b] of [[0.6, 2], [3.5, 2], [5.6, 1.5]]) {
    const m = niveau(sortie, a, b, '220:w=20');
    assert.ok(m - source > 20, `musique de ${a} à ${a + b} s : ${m} dB (source ${source})`);
  }
  fs.rmSync(d, { recursive: true, force: true });
});

test('plan : un son de sa Galerie introuvable, ou une musique à lui mal écrite, sont refusés avec la raison', () => {
  const { d, w } = dossier(({ musique }) => ({ contrat: 'timeline/1', densite: 'sobre', ambiance: { fichier: musique, tempo: 90 },
    elements: [...coupes, { type: 'son', fichier: '/nulle/part/whoosh.wav', sousVoix: 20, a: 'simples' }] }));
  const r = lance(YOAN, 'valider', w);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /son : fichier \/nulle\/part\/whoosh\.wav introuvable/);
  assert.match(r.stdout, /ambiance : clés inconnues \['tempo'\]/);
  // Un effet du style reste interdit hors d'une animation (la règle son ne change pas pour eux).
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null,
    elements: [...coupes, { type: 'son', son: 'whoosh', a: 'simples' }] }));
  const r2 = lance(YOAN, 'valider', w);
  assert.equal(r2.status, 3);
  assert.match(r2.stdout, /hors de toute animation/);
  fs.rmSync(d, { recursive: true, force: true });
});
