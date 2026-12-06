// Les réglages par défaut du style de Yoan revus le 06/12/2026 (retours de ses 17 premiers montages du studio) :
// étalonnage léger (moyenne de ce qu'il a validé, sans les coins noirs du « filtre rond »), et ses trois sons validés
// (iPhone Message, notification iOS, Whoosh Blow) posables par le plan, au niveau qu'il a choisi, depuis les deux
// dossiers où ils sont lus (le style du moteur et celui du rendu).
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, node, ffmpeg ; ~5 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SK = path.resolve(ICI, '..', '..');
const STYLE_DIR = path.join(SK, 'animations-yoan', 'moteur', 'style');
const STYLE = JSON.parse(fs.readFileSync(path.join(STYLE_DIR, 'style.json'), 'utf8'));
const RENDU_DIR = path.join(SK, 'animations', 'bibliotheque', 'styles', 'yoan');
const RENDU = JSON.parse(fs.readFileSync(path.join(RENDU_DIR, 'style.json'), 'utf8'));
const env = () => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.ENCRE_GLYPHES; return e; };

test('étalonnage : une seule recette (style, recette.txt, rendu), légère, sans coins noirs', () => {
  const recette = fs.readFileSync(path.join(STYLE_DIR, 'recette.txt'), 'utf8').split('\n').find((l) => l.startsWith('colortemperature='));
  assert.equal(STYLE.etalonnage.ffmpeg, recette);
  assert.equal(RENDU.ETALONNAGE, recette, 'celle que lit le rendu');
  const mix = Number(/mix=([\d.]+)/.exec(recette)[1]), temp = Number(/temperature=(\d+)/.exec(recette)[1]);
  assert.ok(mix >= 0.25 && mix <= 0.30, `mix ${mix} (validé entre 0,25 et 0,30)`);
  assert.ok(temp >= 5000 && temp <= 5900, `température ${temp}`);
  assert.ok(!/hue=s=0/.test(recette), 'sans noir et blanc');
  // le rendu la prend telle quelle pour un reel
  const r = spawnSync('python3', ['-c', `import sys; sys.path.insert(0, ${JSON.stringify(path.join(SK, 'rendu', 'scripts'))})
import rendu as R; print(R.constantes(R.trouve_node(), R.bibliotheque())["ETALONNAGE"])`], { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), recette);
  // coins du bas d'une image blanche 1080 x 1920 : jamais noirs (le « filtre rond » refusé le 05/12)
  const f = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=1080x1920:d=0.04', '-vf',
    `${recette},crop=4:4:1076:1916,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
  assert.equal(f.status, 0, String(f.stderr));
  assert.ok(Math.min(...f.stdout) > 100, `coin bas droit à ${Math.min(...f.stdout)} sur 255`);
});

test('sons validés : dans les deux dossiers, au niveau validé, et acceptés par le plan', () => {
  const niveaux = { 'iphone-message': 15, notification: 25, 'whoosh-blow': 11 };
  for (const [nom, niv] of Object.entries(niveaux)) {
    const e = STYLE.son.effets[nom];
    assert.ok(e, nom);
    assert.equal(e.rmsSousVoix, niv, `${nom} : niveau validé`);
    assert.equal(e.fichier, `sons/${nom}.wav`);
    const a = fs.readFileSync(path.join(STYLE_DIR, e.fichier)), b = fs.readFileSync(path.join(RENDU_DIR, 'sons', `${nom}.wav`));
    assert.ok(a.length > 10000 && a.equals(b), `${nom} : la même copie des deux côtés`);
    assert.equal(JSON.parse(fs.readFileSync(path.join(RENDU_DIR, 'sons', `${nom}.json`), 'utf8')).debut_echantillon, 0, 'posé depuis le début, comme validé');
  }
  // son_style du monteur : le bon fichier, le bon niveau
  const r = spawnSync('python3', ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(SK, 'animations-yoan', 'scripts'))})
import yoan as Y; print(json.dumps([Y.son_style(n, 30, "essai", None) for n in ("iphone-message", "notification", "whoosh-blow")]))`],
  { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.deepEqual(s.map((x) => [path.basename(x.fichier), x.niveau.rms_db_sous_voix]), [['iphone-message.wav', 15], ['notification.wav', 25], ['whoosh-blow.wav', 11]]);
  assert.ok(s.every((x) => fs.existsSync(x.fichier)));
});

test('plan : les trois sons validés passent la validation, un nom inconnu est refusé', () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sons-valides-')));
  const w = path.join(d, 'essai-montage');
  fs.cpSync(path.join(SK, 'rendu', 'tests', 'fixture-essai'), w, { recursive: true });
  const plan = (sons) => fs.writeFileSync(path.join(w, 'plan-montage.json'), JSON.stringify({ contrat: 'timeline/1', densite: 'sobre', ambiance: null,
    elements: [1, 2, 3].map((n) => ({ type: 'faisceau', a: `@coupe${n}` })).concat(
      [{ type: 'plein_ecran', de: 'Trois', a: 'dos', variante: 'seule', lignes: ['TROIS', 'EXERCICES'] }],
      sons.map((n, i) => ({ type: 'son', son: n, a: `exercices+${(0.1 * i).toFixed(1)}` })),
      [{ type: 'sous_titres', auto: true }]) }));
  const valider = () => spawnSync('python3', [path.join(SK, 'animations-yoan', 'scripts', 'yoan.py'), 'valider', w], { env: env(), encoding: 'utf8' });
  plan(['iphone-message', 'notification', 'whoosh-blow']);
  let r = valider();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  plan(['bubble']);
  r = valider();
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /iphone-message/, 'le refus cite les sons possibles');
  fs.rmSync(d, { recursive: true, force: true });
});
