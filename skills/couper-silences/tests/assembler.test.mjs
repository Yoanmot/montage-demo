// Plusieurs rushs face caméra en une vidéo (vlog tourné en plusieurs prises, studio de Yoan, 04/12/2026) :
// « couper.mjs assembler » les met bout à bout dans l'ordre donné, sans réencodage quand ils ont le même format, refuse
// des formats différents sauf --reencoder (ProRes 422 HQ au cadre du premier rush).
// Lancer : node --test skills/couper-silences/tests/*.test.mjs   (node, ffmpeg ; ~10 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const COUPER = path.join(ICI, '..', 'scripts', 'couper.mjs');

function rush(f, { taille = '1920x1080', d = 2, couleur = 'red', freq = 300 } = {}) {
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${couleur}:s=${taille}:r=30:d=${d}`,
    '-f', 'lavfi', '-i', `sine=f=${freq}:d=${d},aformat=sample_rates=48000:channel_layouts=stereo`, '-shortest',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac', f], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return f;
}
const sonde = (f, e) => spawnSync('ffprobe', ['-v', 'error', ...e, '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim();
const couper = (...a) => spawnSync('node', [COUPER, 'assembler', ...a], { encoding: 'utf8' });
// Couleur moyenne (r, g, b) de l'image à l'instant t.
function couleur(f, t) {
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {});
  return [...r.stdout];
}

test('assembler : mêmes réglages, bout à bout sans réencodage, dans l\'ordre donné', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'assembler-'));
  const a = rush(path.join(d, 'prise-1.mp4'), { couleur: 'red' }), b = rush(path.join(d, 'prise-2.mp4'), { couleur: 'blue', d: 3 });
  const out = path.join(d, 'vlog-coupe-assemble.mp4');
  const r = couper(out, a, b);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PRÊT_ASSEMBLÉ .* 2 rushs, 5\.0 s, sans réencodage/);
  assert.equal(sonde(out, ['-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height']), 'h264,1920,1080');
  const [ra, , ba] = couleur(out, 1), [rb, , bb] = couleur(out, 3.5);
  assert.ok(ra > 200 && ba < 60, `rouge d'abord (${ra}, ${ba})`);
  assert.ok(bb > 200 && rb < 60, `bleu ensuite (${rb}, ${bb})`);
  fs.rmSync(d, { recursive: true, force: true });
});

test('assembler : formats différents refusés, puis remis au format du premier rush avec --reencoder', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'assembler-'));
  const a = rush(path.join(d, 'webcam.mp4')), b = rush(path.join(d, 'iphone.mp4'), { taille: '1080x1920', couleur: 'green' });
  const out = path.join(d, 'vlog-coupe-assemble.mov');
  let r = couper(out, a, b);
  assert.equal(r.status, 9, r.stdout + r.stderr);
  assert.match(r.stdout, /ASSEMBLAGE_FORMATS_DIFFERENTS : webcam\.mp4 \(1920x1080\), iphone\.mp4 \(1080x1920\)/);
  assert.ok(!fs.existsSync(out));
  r = couper(out, a, b, '--reencoder');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /réencodé en ProRes 422 HQ/);
  assert.equal(sonde(out, ['-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height']), 'prores,1920,1080');
  assert.ok(Math.abs(Number(sonde(out, ['-show_entries', 'format=duration'])) - 4) < 0.1);
  // la vidéo assemblée se monte comme une rush : son dossier de montage est « <nom>-montage » à côté d'elle
  const s = spawnSync('node', [COUPER, 'sans-parole', out], { encoding: 'utf8' });
  assert.equal(s.status, 0, s.stdout + s.stderr);
  const w = path.join(d, 'vlog-coupe-assemble-montage');
  assert.equal(JSON.parse(fs.readFileSync(path.join(w, 'info.json'), 'utf8')).video, out);
  const vd = spawnSync('python3', ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(ICI, '..', '..', 'rendu', 'scripts'))})
import rendu as R
w = ${JSON.stringify(w)}
print(R.video_de(w, json.load(open(w + "/info.json"))))`], { encoding: 'utf8' });
  assert.equal(vd.stdout.trim(), out, vd.stderr);
  // un nom sans « -coupe » : refusé (le studio la prendrait pour un rush de plus)
  r = couper(path.join(d, 'vlog-assemble.mov'), a, b, '--reencoder');
  assert.equal(r.status, 2);
  assert.match(r.stdout, /le nom doit contenir « -coupe »/);
  assert.ok(!fs.existsSync(path.join(d, 'vlog-assemble.mov')));
  // une seule rush : refus (rien à assembler)
  r = couper(out, a);
  assert.equal(r.status, 1);
  fs.rmSync(d, { recursive: true, force: true });
});
