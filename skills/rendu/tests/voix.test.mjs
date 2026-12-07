// Effet sur sa voix (2026-12-06) : la voix aiguë (« POV : ChatGPT quand tu lui demandes un post ») et la « voix dans ma
// tête » se faisaient par des scripts maison qui retouchaient filtre.txt après chaque compilation des coupes. Réglage
// propre : « voix » de style-video.json, appliqué par voix_coupee (aperçu, rendu, écoute), même durée. Sans ce réglage,
// la voix est celle d'avant, à l'échantillon près.
// Lancer : node --test skills/rendu/tests/*.test.mjs   (python3 avec numpy, node, ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(ICI, '..', 'scripts');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const env = (o = {}) => { const e = { ...process.env }; delete e.STYLE_VIDEO; return { ...e, ...o }; };

// Une « voix » : un son pur à 220 Hz de 4 s, coupé en entier (120 images), comme sans-parole.
function montage(voix) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'voix-')));
  const video = path.join(d, 'essai.mp4');
  const r = spawnSync(FF, ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=64x112:r=30:d=4', '-f', 'lavfi',
    '-i', 'sine=f=220:d=4:sample_rate=48000', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', path.join(d, 'essai.mov')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  fs.renameSync(path.join(d, 'essai.mov'), video);
  const w = path.join(d, 'essai-montage'); fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, 'info.json'), JSON.stringify({ video, fps: 30, largeur: 64, hauteur: 112, hdr: false }));
  fs.writeFileSync(path.join(w, 'filtre.txt'), '[0:v]fps=30:round=near,trim=end_frame=120,setpts=PTS-STARTPTS[v];\n'
    + '[0:a]aresample=48000,atrim=end=4.000000,apad=whole_dur=4.000000,asetpts=PTS-STARTPTS[a]');
  if (voix !== undefined) fs.writeFileSync(path.join(w, 'style-video.json'), JSON.stringify({ pourquoi: 'essai', voix }));
  return { d, w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}

// Fréquence dominante de la voix coupée sur des fenêtres (secondes), nombre d'échantillons.
function analyse(w, fenetres) {
  const code = `import sys, json; sys.path.insert(0, sys.argv[1]); import numpy as np; import rendu as R
from pathlib import Path
w = Path(sys.argv[2]); info = json.loads((w / "info.json").read_text())
C = R.constantes(R.trouve_node(), R.bibliotheque(), w)
v = R.voix_coupee(R.trouve_ffmpeg(), w, info, 120, C, w / "cache")
def f0(a, b):
    x = v[int(a * R.SR):int(b * R.SR)]; s = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    return round(float(np.fft.rfftfreq(len(x), 1 / R.SR)[int(np.argmax(s))]))
print(json.dumps({"n": len(v), "f": [f0(a, b) for a, b in json.loads(sys.argv[3])], "effet": C.get("VOIX_EFFET")}))`;
  const r = spawnSync('python3', ['-c', code, SCRIPTS, w, JSON.stringify(fenetres)], { env: env({ STUDIO_CLIENT: 'yoan' }), encoding: 'utf8' });
  return { code: r.status, sortie: r.stdout + r.stderr, o: r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').at(-1)) : null };
}
const F = [[0.2, 0.9], [1.2, 1.8], [2.6, 3.6]];

test('voix : sans réglage, la voix de toujours (220 Hz partout, pas d\'effet)', () => {
  const x = montage();
  const r = analyse(x.w, F);
  assert.equal(r.code, 0, r.sortie);
  assert.deepEqual(r.o.f.map((f) => Math.abs(f - 220) <= 3), [true, true, true]);
  assert.equal(r.o.effet, null);
  assert.equal(r.o.n, 4 * 48000);
  x.fin();
});

test('voix : « aigue » sur un passage (1 à 2 s) monte ce passage seulement, même durée', () => {
  const x = montage({ effet: 'aigue', debut: 1, fin: 2 });
  const r = analyse(x.w, F);
  assert.equal(r.code, 0, r.sortie);
  const [a, b, c] = r.o.f;
  assert.ok(Math.abs(a - 220) <= 3 && Math.abs(c - 220) <= 3, `hors du passage : ${a}, ${c}`);
  assert.ok(Math.abs(b - 356) <= 8, `dans le passage : ${b} Hz (220 x 1,62 = 356)`);
  assert.equal(r.o.n, 4 * 48000);
  x.fin();
});

test('voix : « aigue » sur toute la vidéo, puis un « filtre » ffmpeg à la place d\'un effet nommé', () => {
  let x = montage({ effet: 'aigue' });
  let r = analyse(x.w, F);
  assert.equal(r.code, 0, r.sortie);
  assert.ok(r.o.f.every((f) => Math.abs(f - 356) <= 8), r.o.f.join(', '));
  x.fin();
  x = montage([{ effet: 'tete', debut: 0.5, fin: 1 }, { filtre: 'asetrate=96000,aresample=48000,atempo=0.5', debut: 2.5 }]);
  r = analyse(x.w, F);
  assert.equal(r.code, 0, r.sortie);
  assert.ok(Math.abs(r.o.f[2] - 440) <= 8, `${r.o.f[2]} Hz après 2,5 s (une octave)`);
  x.fin();
});

test('voix : réglage faux refusé tout de suite (code 3), avec la raison', () => {
  for (const [voix, raison] of [[{ effet: 'robot' }, /effet « robot » inconnu/], [{ effet: 'aigue', debut: 2, fin: 1 }, /debut avant fin/],
    [[{ effet: 'aigue', debut: 0, fin: 2 }, { effet: 'tete', debut: 1 }], /se chevauchent/], [{ filtre: 'pasunfiltre=1' }, /ffmpeg refuse l'effet/]]) {
    const x = montage(voix);
    const r = analyse(x.w, F);
    assert.equal(r.code, 3, r.sortie);
    assert.match(r.sortie, /STYLE_VIDEO_VOIX_FAUSSE/);
    assert.match(r.sortie, raison);
    x.fin();
  }
});
