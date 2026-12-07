// Multicam (monteur de Yoan, 2026-12-07) : d'où vient chaque morceau de la vidéo assemblée (par le son), jumeaux écran /
// webcam, caméra calée par le son (décalage connu), plans fabriqués à l'image près sur les coupes (16:9 et 9:16),
// entrées de b-roll.json reprises telles quelles par la brique b-roll, vérification des trous, refus clairs.
// Lancer : node --test skills/multicam/tests/*.test.mjs   (python3 du système, node et ffmpeg ; ~2 min)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const MC = path.join(SK, 'multicam', 'scripts', 'multicam.py');
const BR = path.join(SK, 'b-roll', 'scripts', 'b-roll.py');
const PY = '/usr/bin/python3';
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const FP = FF.replace(/ffmpeg$/, 'ffprobe');
const env = () => { const e = { ...process.env }; delete e.STYLE_VIDEO; return { ...e, STUDIO_CLIENT: 'yoan' }; };
const py = (args) => spawnSync(PY, args, { env: env(), encoding: 'utf8', timeout: 900000 });
const ff = (args) => execFileSync(FF, ['-nostdin', '-v', 'error', '-y', ...args]);

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'multicam '));   // un espace dans le chemin, comme le Workspace
const CAM_DECALAGE = 2.345;   // la caméra a démarré 2,345 s après la webcam A

// Deux voix simulées (bruit rose à l'enveloppe irrégulière), une par prise.
const voix = (nom, s, a, b) => ff(['-f', 'lavfi', '-i', `anoisesrc=d=14:c=pink:r=48000:a=0.5:s=${s}`, '-af',
  `volume='0.15+0.85*abs(sin(${a}*t)*sin(0.77*t+1)*sin(${b}*t))':eval=frame`, '-ac', '1', path.join(D, nom)]);
voix('va.wav', 7, 2.1, 5.3); voix('vb.wav', 99, 1.3, 4.1);

function contenu(nom) {
  const C = path.join(D, nom);
  for (const s of ['face', 'ecran', 'b-roll']) fs.mkdirSync(path.join(C, s), { recursive: true });
  // webcams 320 x 180 (A rouge, B magenta), un carré blanc à partir de 5 s dans A (repère de synchro)
  const webcam = (f, coul, wav, repere) => ff(['-f', 'lavfi', '-i', `color=c=${coul}:s=320x180:r=30:d=12`, '-i', path.join(D, wav),
    '-filter_complex', repere ? "[0:v]drawbox=x=120:y=50:w=80:h=80:color=white:t=fill:enable='gte(t,5)'[v]" : '[0:v]null[v]',
    '-map', '[v]', '-map', '1:a', '-t', '12', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]);
  webcam(path.join(C, 'face', '20261206-100000-aaaa.mov'), 'red', 'va.wav', true);
  webcam(path.join(C, 'face', '20261206-100500-bbbb.mov'), 'magenta', 'vb.wav', false);
  // leurs écrans (même durée, horodatage à 1 s, même son du Mac) : A bleu, B jaune
  const ecran = (f, coul, wav) => ff(['-f', 'lavfi', '-i', `color=c=${coul}:s=480x312:r=30:d=12`, '-i', path.join(D, wav), '-map', '0:v', '-map', '1:a',
    '-t', '12', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]);
  ecran(path.join(C, 'ecran', '20261206-100001-eeee.mov'), 'blue', 'va.wav');
  ecran(path.join(C, 'ecran', '20261206-100501-ffff.mov'), 'yellow', 'vb.wav');
  // la caméra (640 x 360, 25 i/s, vert, autre micro : filtré, bruité), partie 2,345 s après la webcam A ; son carré blanc
  // apparaît au même instant réel (5 s de la webcam A)
  ff(['-f', 'lavfi', '-i', `color=c=green:s=640x360:r=25:d=9`, '-ss', String(CAM_DECALAGE), '-t', '9', '-i', path.join(D, 'va.wav'),
    '-f', 'lavfi', '-i', 'anoisesrc=d=9:c=white:r=48000:a=0.02:s=3',
    '-filter_complex', `[0:v]drawbox=x=280:y=140:w=80:h=80:color=white:t=fill:enable='gte(t,${(5 - CAM_DECALAGE).toFixed(3)})'[v];`
      + '[1:a]highpass=f=200,lowpass=f=5000,volume=0.6[x];[x][2:a]amix=inputs=2:duration=first:normalize=0[a]',
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
    path.join(C, 'b-roll', '20220101-120000-cccc.mp4')]);
  // la vidéo assemblée : A de 2 à 8 s, puis B de 3 à 9 s (jointure à 6 s)
  const asm = path.join(C, 'face', 'test-coupe-assemble.mov');
  ff(['-ss', '2', '-t', '6', '-i', path.join(C, 'face', '20261206-100000-aaaa.mov'), '-ss', '3', '-t', '6', '-i', path.join(C, 'face', '20261206-100500-bbbb.mov'),
    '-filter_complex', '[0:v]fps=30[a0];[1:v]fps=30[b0];[0:a]aresample=48000[a1];[1:a]aresample=48000[b1];[a0][a1][b0][b1]concat=n=2:v=1:a=1[v][a]',
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', asm]);
  // le dossier de montage : trois morceaux gardés, le 2e à cheval sur la jointure
  const w = path.join(C, 'face', 'test-coupe-assemble-montage');
  fs.mkdirSync(w, { recursive: true });
  fs.writeFileSync(path.join(w, 'info.json'), JSON.stringify({ video: asm, fps: 30, largeur: 320, hauteur: 180, hdr: false }));
  const morceaux = [[15, 105], [120, 270], [285, 345]];   // images de la vidéo assemblée
  let o = 0, k = 0; const segs = [], mots = [];
  morceaux.forEach(([a, b], i) => {
    segs.push({ i, srcInF: a, srcOutF: b, outInF: o, outOutF: o + b - a, srcIn: a / 30, srcOut: b / 30, outIn: o / 30,
      outOut: (o + b - a) / 30, words: [k, k + 2], contiguous_prev: false });
    for (let j = 0; j < 3; j++) {
      const s = (o + (b - a) * (j + 0.1) / 3) / 30;
      mots.push({ text: `mot${k + j}${j === 2 ? '.' : ''}`, start: +s.toFixed(3), end: +(s + (b - a) / 30 / 3 * 0.7).toFixed(3) });
    }
    o += b - a; k += 3;
  });
  fs.writeFileSync(path.join(w, 'edl.json'), JSON.stringify({ fps: 30, segments: segs, stats: { out_frames: o } }));
  fs.writeFileSync(path.join(w, 'words.cut.json'), JSON.stringify({ words: mots }));
  return { C, w, total: o };
}

const pixel = (f, t, x, y) => {
  const r = execFileSync(FF, ['-nostdin', '-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-vf', `crop=1:1:${x}:${y},format=rgb24`, '-f', 'rawvideo', '-']);
  return [...r];
};
const images = (f) => +execFileSync(FP, ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets,width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim().split(',')[2];
const taille = (f) => execFileSync(FP, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

const H = contenu('horizontal');
fs.writeFileSync(path.join(H.w, 'format.json'), JSON.stringify({ format: 'youtube', largeur: 1920, hauteur: 1080 }));

test('analyser : extraits retrouvés par le son (jointure à l\'image), jumeaux, caméra calée au décalage connu', () => {
  const r = py([MC, 'analyser', H.w]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const d = JSON.parse(fs.readFileSync(path.join(H.w, 'multicam.json'), 'utf8'));
  const ex = d.extraits.map((e) => [path.basename(e.fichier), e.debut, e.fin, e.debut + e.decalage]);
  assert.equal(ex.length, 2, JSON.stringify(ex));
  assert.equal(ex[0][0], '20261206-100000-aaaa.mov');
  assert.equal(ex[1][0], '20261206-100500-bbbb.mov');
  assert.ok(Math.abs(ex[0][2] - 6) < 1.01 / 30, `jointure à ${ex[0][2]}`);
  assert.ok(Math.abs(ex[1][3] - 3) < 0.002, `B commence à ${ex[1][3]} s de son rush`);
  assert.equal(Object.keys(d.jumeaux).length, 2);
  const jA = Object.entries(d.jumeaux).find(([k]) => path.basename(k) === '20261206-100000-aaaa.mov');
  assert.equal(path.basename(jA[1].ecran), '20261206-100001-eeee.mov');
  assert.equal(d.cameras.length, 1, r.stdout);
  assert.ok(Math.abs(d.cameras[0].a - CAM_DECALAGE) < 0.01, `caméra à ${d.cameras[0].a} au lieu de ${CAM_DECALAGE}`);
  assert.ok(fs.readFileSync(path.join(H.w, 'texte-multicam.md'), 'utf8').includes('[caméra] [écran]'));
  assert.match(r.stdout, /^PRÊT multicam : 2 extraits, 2 écrans, 1 calages de caméra/m);
});

test('plans 16:9 : chaque plan a ses images exactes, posé par la brique b-roll sur les mêmes images, au bon contenu', () => {
  fs.writeFileSync(path.join(H.w, 'multicam-plans.json'), JSON.stringify({ plans: [
    { type: 'camera', de: 0, a: 2 },
    { type: 'ecran', de: 3, a: 5, mise_en_page: 'cote', cote_visage: 'gauche' },
    { type: 'ecran-accelere', de: 6, a: 8, depart: 0, jusqua: 8 },
  ] }));
  const r = py([MC, 'plans', H.w]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const b = JSON.parse(fs.readFileSync(path.join(H.w, 'b-roll.json'), 'utf8')).brolls;
  assert.equal(b.length, 3);
  assert.deepEqual(b.map((x) => x.multicam.type), ['camera', 'ecran', 'ecran-accelere']);
  assert.equal(images(b[2].fichier), 60);
  assert.ok(Math.abs(b[2].multicam.vitesse - 4) < 0.01, `écran accéléré à ${b[2].multicam.vitesse}`);
  for (const x of b) assert.equal(taille(x.fichier), '1920,1080');
  assert.equal(images(b[0].fichier), 90);    // morceau 1 : 90 images
  assert.equal(images(b[1].fichier), 150);   // morceau 2 : 150 images, à cheval sur la jointure A / B
  // l'écran du morceau 2 : celui de A (bleu) avant la jointure, celui de B (jaune) après ; son visage (webcam) à gauche
  const avant = pixel(b[1].fichier, 0.5, 1200, 540), apres = pixel(b[1].fichier, 4.5, 1200, 540);
  assert.ok(avant[2] > 150 && avant[0] < 90, `écran A bleu : ${avant}`);
  assert.ok(apres[0] > 150 && apres[1] > 150 && apres[2] < 100, `écran B jaune : ${apres}`);
  const rond = pixel(b[1].fichier, 0.5, 100, 540);   // le bord du rond : le centre de la webcam A a son carré blanc
  assert.ok(rond[0] > 120 && rond[1] < 90, `visage (webcam A, rouge) dans le rond à gauche : ${rond}`);
  // la brique b-roll les pose sur les images de leurs morceaux, à la vitesse 1
  const p = py([BR, 'preparer', H.w]);
  assert.equal(p.status, 0, p.stdout);
  assert.match(p.stdout, /n°1 images 0 à 89 \(0 s à 3 s, de la coupe à la coupe\)/);
  assert.match(p.stdout, /n°2 images 90 à 239 /);
  assert.doesNotMatch(p.stdout, /à la vitesse/);
  // vérification : pas de trou (tout est couvert)
  const v = py([MC, 'verifier', H.w]);
  assert.equal(v.status, 0, v.stdout);
  assert.match(v.stdout, /PRÊT vérification : 3 plans, 0 trou\(s\)/);
});

test('synchro : le repère de la caméra tombe à l\'image près sur celui de la webcam', () => {
  const b = JSON.parse(fs.readFileSync(path.join(H.w, 'b-roll.json'), 'utf8')).brolls;
  // morceau 1 = webcam A de 2,5 s à 5,5 s (images 15 à 105 de la vidéo assemblée) ; le repère à 5 s de A = image 75 du plan
  const vu = (t) => pixel(b[0].fichier, t, 960, 540)[0] > 200;   // carré blanc au centre de la caméra
  const premiere = [...Array(90).keys()].find((i) => vu((i + 0.5) / 30));
  assert.ok(premiere !== undefined && Math.abs(premiere - 75) <= 1, `repère de la caméra à l'image ${premiere} (75 attendue)`);
});

test('refus clairs : caméra absente, plans qui se chevauchent, analyse absente ; jamais d\'entrée en boucle infinie', () => {
  fs.writeFileSync(path.join(H.w, 'multicam-plans.json'), JSON.stringify({ plans: [{ type: 'camera', de: 6, a: 8 }] }));
  let r = py([MC, 'plans', H.w]);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /^CAMERA_ABSENTE : la caméra ne filme pas tout le passage/m);
  fs.writeFileSync(path.join(H.w, 'multicam-plans.json'), JSON.stringify({ plans: [{ type: 'webcam', de: 0, a: 4 }, { type: 'webcam', de: 4, a: 6 }] }));
  r = py([MC, 'plans', H.w]);
  assert.equal(r.status, 3, r.stdout);
  assert.match(r.stdout, /^PLANS_CHEVAUCHENT/m);
  const vide = contenu('sans-analyse');
  r = py([MC, 'plans', vide.w]);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stdout, /^ANALYSE_ABSENTE/m);
  const src = fs.readFileSync(MC, 'utf8');
  assert.doesNotMatch(src, /["']-loop["']/, 'aucune entrée en boucle');
  assert.match(src, /timeout=delai/, 'chaque appel sous limite de temps');
});

test('trous : la vidéo du montage seule plus de 8 s est signalée', () => {
  const r = py([MC, 'verifier', H.w, '--max', '1']);
  fs.writeFileSync(path.join(H.w, 'b-roll.json'), JSON.stringify({ brolls: [JSON.parse(fs.readFileSync(path.join(H.w, 'b-roll.json'), 'utf8')).brolls[0]] }));
  const t = py([MC, 'verifier', H.w, '--max', '2']);
  assert.equal(t.status, 0, t.stdout);
  assert.match(t.stdout, /^TROU 3\.00 à 10\.00 s : la vidéo du montage seule pendant 7\.0 s/m);
  assert.equal(r.status, 0);
});

test('9:16 : l\'écran avec son visage prend la mise en page de l\'écran partagé (visage en haut, écran en bas)', () => {
  const V = contenu('vertical');
  assert.equal(py([MC, 'analyser', V.w]).status, 0);
  fs.writeFileSync(path.join(V.w, 'multicam-plans.json'), JSON.stringify({ plans: [{ type: 'ecran', de: 6, a: 8, visage: 'webcam' }, { type: 'camera', de: 0, a: 2 }, { type: 'webcam', de: 3, a: 5 }] }));
  const r = py([MC, 'plans', V.w]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const b = JSON.parse(fs.readFileSync(path.join(V.w, 'b-roll.json'), 'utf8')).brolls;
  const e = b.find((x) => x.multicam.type === 'ecran');
  assert.equal(taille(e.fichier), '1080,1920');
  assert.equal(e.multicam.mise_en_page, 'partage');
  const haut = pixel(e.fichier, 0.5, 540, 480), bas = pixel(e.fichier, 0.5, 540, 1440);
  assert.ok(haut[0] > 120 && haut[2] > 120 && haut[1] < 100, `visage (webcam B, magenta) en haut : ${haut}`);
  assert.ok(bas[0] > 150 && bas[1] > 150 && bas[2] < 100, `écran B (jaune) en bas : ${bas}`);
  assert.equal(taille(b.find((x) => x.multicam.type === 'camera').fichier), '1080,1920');
  const wb = b.find((x) => x.multicam.type === 'webcam');
  assert.equal(taille(wb.fichier), '1080,1920');
  assert.equal(images(wb.fichier), 150);
});
