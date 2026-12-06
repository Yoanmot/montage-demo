// Calage d'un B-roll sur les coupes (2026-12-05, « Chaque matin, les vidéos de coachs qui ont explosé ») : `debut` et
// `fin` de b-roll.json sont des numéros de words.cut.json (vidéo coupée), mais le calage les cherchait dans les numéros
// de la vidéo d'origine (edl.json, segments.words) : le plan filmé partait sur la coupe d'un autre morceau (36 s au
// lieu de 50,8 s), ou ne trouvait pas sa coupe.
// Lancer : node --test skills/b-roll/tests/*.test.mjs   (python3, ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const BROLL = path.join(ICI, '..', 'scripts', 'b-roll.py');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';

// Trois morceaux gardés ; dans la vidéo d'origine, leurs mots sont 0-2, 10-12 et 20-22 (des reprises coupées entre) ;
// dans la vidéo coupée, 0-2, 3-5 et 6-8. Morceau 2 : images 60 à 120 ; morceau 3 : images 120 à 180.
function montage({ retouche = false } = {}) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'broll-')));
  const w = path.join(d, 'essai-montage');
  fs.mkdirSync(w);
  const seg = (i, o0, o1, s0, mots) => ({ i, srcInF: s0, srcOutF: s0 + (o1 - o0), outInF: o0, outOutF: o1, srcIn: s0 / 30,
    srcOut: (s0 + o1 - o0) / 30, outIn: o0 / 30, outOut: o1 / 30, words: mots, contiguous_prev: false });
  const segs = [seg(0, 0, 60, 0, [0, 2]), seg(1, 60, 120, 300, [10, 12]), seg(2, 120, 180, 600, [20, 22])];
  if (retouche) segs[1].words = [10, 13];   // edl retouché à la main : le compte ne tombe plus juste
  fs.writeFileSync(path.join(w, 'edl.json'), JSON.stringify({ fps: 30, segments: segs }));
  const textes = ['Un', 'deux', 'trois.', 'Quatre', 'cinq', 'six.', 'Sept', 'huit', 'neuf.'];
  const words = textes.map((t, k) => { const m = Math.floor(k / 3), j = k % 3; const s = m * 2 + 0.2 + j * 0.5; return { text: t, start: s, end: s + 0.4 }; });
  fs.writeFileSync(path.join(w, 'words.cut.json'), JSON.stringify({ words }));
  fs.writeFileSync(path.join(w, 'info.json'), JSON.stringify({ largeur: 108, hauteur: 192, fps: 30 }));
  const clip = path.join(d, 'clip.mp4');
  const r = spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=108x192:rate=30:duration=4', '-pix_fmt', 'yuv420p', clip]);
  assert.equal(r.status, 0, String(r.stderr));
  return { d, w, clip, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const preparer = (w, brolls) => {
  fs.writeFileSync(path.join(w, 'b-roll.json'), JSON.stringify({ brolls }));
  return spawnSync('/usr/bin/python3', [BROLL, 'preparer', w], { encoding: 'utf8' });
};

test('b-roll : debut et fin en numéros de la vidéo coupée, calés sur les coupes de LEUR morceau', () => {
  const { w, clip, fin } = montage();
  // mots 3 à 5 = le 2e morceau en entier : de sa coupe d'entrée (image 60) à sa coupe de sortie (image 120)
  const r = preparer(w, [{ fichier: clip, debut: 3, fin: 5, vitesse: 'ajuster' }]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /n°1 images 60 à 119 .*de la coupe à la coupe/);
  fin();
});

test('b-roll : un mot qui n\'ouvre aucun morceau reste calé sur son mot (pas sur la coupe d\'un autre morceau)', () => {
  const { w, clip, fin } = montage();
  // mot 10 de la vidéo d'origine n'existe pas dans la vidéo coupée ; le mot 6 (« Sept ») ouvre le 3e morceau
  const r = preparer(w, [{ fichier: clip, debut: 6, fin: 8, vitesse: 'ajuster' }]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /n°1 images 120 à 179 .*de la coupe à la coupe/);
  const r2 = preparer(w, [{ fichier: clip, debut: 4, fin: 4 }]);
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.match(r2.stdout, /de son mot/);
  fin();
});

test('b-roll : edl.json retouché (compte faux) : le mot est retrouvé par son instant dans le morceau', () => {
  const { w, clip, fin } = montage({ retouche: true });
  const r = preparer(w, [{ fichier: clip, debut: 3, fin: 5, vitesse: 'ajuster' }]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /n°1 images 60 à 119 .*de la coupe à la coupe/);
  fin();
});

test('b-roll : un b-roll.json faux sort toujours avec son code et son message (13)', () => {
  const { w, clip, fin } = montage();
  const r = preparer(w, [{ fichier: clip, debut: 99 }]);
  assert.equal(r.status, 13);
  assert.match(r.stdout, /B-ROLL_ILLISIBLE : B-roll n°1, mot n°99 inexistant/);
  fin();
});
