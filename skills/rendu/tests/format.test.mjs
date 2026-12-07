// Le format de la vidéo montée (format.py, 04/12/2026) : sans format.json, 1080 x 1920 comme toujours (le monteur de
// Romain ne l'écrit jamais) ; format.json « youtube » : 1920 x 1080 pour le rendu, l'aperçu et la planche, et un calque
// d'une autre définition est refusé au lieu d'être posé de travers.
// Lancer : node --test skills/rendu/tests/*.test.mjs   (python3, node, ffmpeg, HyperFrames par npx ; ~1 min)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const SCRIPTS = path.join(SK, 'rendu', 'scripts');
const FIXTURE = path.join(ICI, 'fixture-essai');
const FORMAT = path.join(SCRIPTS, 'format.py');
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };
const py = (...args) => spawnSync('python3', args, { env: env(), encoding: 'utf8' });

function dossier(L = 1080, H = 1920) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'format-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(FIXTURE, w, { recursive: true });
  const info = JSON.parse(fs.readFileSync(path.join(w, 'info.json'), 'utf8'));
  fs.writeFileSync(path.join(w, 'info.json'), JSON.stringify({ ...info, largeur: L, hauteur: H }));
  return { d, w, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
// Définitions vues par rendu.py et apercu.py pour un dossier (sans rien fabriquer).
function definitions(w) {
  const code = `import sys; sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import rendu as R, apercu as A
A.regler_definition(${JSON.stringify(w)})
print(R.FORMAT, R.BASE_W, R.BASE_H, A.BW, A.BH, A.AW, A.AH, A.MW, A.MH)`;
  const r = py('-c', code);
  return { status: r.status, out: (r.stdout + r.stderr).trim() };
}

test('format.py : reel par défaut (aucun fichier), youtube écrit format.json, reel le retire ; inconnu refusé', () => {
  const { w, fin } = dossier();
  let r = py(FORMAT, 'lire', w);
  assert.match(r.stdout, /PRÊT format=reel 1080x1920/);
  assert.equal(definitions(w).out, 'reel 1080 1920 1080 1920 720 1280 216 384');
  r = py(FORMAT, 'youtube', w);
  assert.equal(r.status, 0, r.stdout);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w, 'format.json'), 'utf8')), { format: 'youtube', largeur: 1920, hauteur: 1080 });
  assert.equal(definitions(w).out, 'youtube 1920 1080 1920 1080 1280 720 384 216');
  // l'étalonnage de Yoan : son vignettage recentré en 16:9 (y0=h*0.42 rendait les coins du bas noirs), rien d'autre
  const et = py('-c', `import sys; from pathlib import Path; sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import rendu as R
for w in (${JSON.stringify(w)},):
    R.regler_definition(w); print(R.constantes(R.trouve_node(), R.bibliotheque(), Path(w))["ETALONNAGE"])`);
  assert.equal(et.status, 0, et.stderr);
  assert.match(et.stdout, /vignette=angle=[\d.]+:x0=w\/2:y0=h\/2,/);
  r = py(FORMAT, 'reel', w);
  assert.equal(r.status, 0);
  assert.ok(!fs.existsSync(path.join(w, 'format.json')));
  assert.equal(definitions(w).out, 'reel 1080 1920 1080 1920 720 1280 216 384');
  const et2 = py('-c', `import sys; from pathlib import Path; sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import rendu as R
R.regler_definition(${JSON.stringify(w)}); print(R.constantes(R.trouve_node(), R.bibliotheque(), Path(${JSON.stringify(w)}))["ETALONNAGE"])`);
  const styleYoan = JSON.parse(fs.readFileSync(path.join(SK, 'animations', 'bibliotheque', 'styles', 'yoan', 'style.json'), 'utf8')).ETALONNAGE;
  assert.equal(et2.stdout.trim(), styleYoan, 'reel : étalonnage du style inchangé');
  fs.writeFileSync(path.join(w, 'format.json'), JSON.stringify({ format: 'carre' }));
  const x = definitions(w);
  assert.equal(x.status, 3);
  assert.match(x.out, /FORMAT_INCONNU/);
  fin();
});

test('rendu en 16:9 : vidéo 1920 x 1080 avec ses sous-titres ; un calque 1080 x 1920 est refusé (CALQUE_MAUVAIS_FORMAT)', () => {
  const { d, w, fin } = dossier(1920, 1080);
  let r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x406080:s=1920x1080:r=30:d=8.4',
    '-f', 'lavfi', '-i', 'sine=f=300:d=8.4,aformat=sample_rates=48000:channel_layouts=stereo', '-shortest', '-c:v', 'libx264',
    '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(d, 'essai.mp4')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null,
    elements: [{ type: 'sous_titres', auto: true }] }));
  fs.writeFileSync(path.join(w, 'calques.json'), JSON.stringify({ calques: [] }));
  assert.equal(py(FORMAT, 'youtube', w).status, 0);
  r = py(path.join(SK, 'sous-titres-yoan', 'scripts', 'sous-titres.py'), 'preparer', w);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = py(path.join(SCRIPTS, 'rendu.py'), w, 'coupes,sous-titres');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /Fabrication de la vidéo \(1920x1080/);
  const sortie = path.join(d, 'essai-monte.mp4');
  const p = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', sortie], { encoding: 'utf8' });
  assert.equal(p.stdout.trim(), '1920,1080');
  assert.equal(JSON.parse(fs.readFileSync(path.join(w, 'rendu.json'), 'utf8')).definition, '1920x1080');
  // un calque resté à la définition d'un reel : refusé, rien n'est posé de travers
  const html = path.join(w, 'calques', 'st00', 'index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replaceAll('1920', 'XXXX').replaceAll('1080', '1920').replaceAll('XXXX', '1080'));
  r = py(path.join(SCRIPTS, 'rendu.py'), w, 'coupes,sous-titres');
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stdout, /CALQUE_MAUVAIS_FORMAT st00 : 1080x1920 pour une vidéo 1920x1080/);
  fin();
});

test('demi-écran en 16:9 : decalage_x pousse le plan de côté (overlay en x), decalage_y reste vers le bas', () => {
  const code = `import sys; sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import rendu as R
info = {"largeur": 1920, "hauteur": 1080}
for axe in ("x", "y"):
    c = dict(debut=10, images=3, decalage=[0.0, 120.0, 480.0], **({"axe": "x"} if axe == "x" else {}))
    L = []; R.BASE_W, R.BASE_H = 1920, 1080
    R.geometrie(L, "v", info, 1920, 1080, None, [c], None); print(L[-1])`;
  const r = py('-c', code);
  assert.equal(r.status, 0, r.stderr);
  const [x, y] = r.stdout.trim().split('\n');
  assert.match(x, /overlay=x='if\(between\(round\(t\*30\),10,12\),.*480.*:y=0:eval=frame/);
  assert.match(y, /overlay=x=0:y='if\(between\(round\(t\*30\),10,12\)/);
});
