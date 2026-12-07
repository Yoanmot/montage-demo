// Planche d'une vidéo sans parole (2026-12-01, « Ce coach bloqué en 2010 ») : words.cut.json sans aucun mot faisait
// planter la planche (IndexError dans texte_dit). Rien de dit : la ligne de la vignette reste vide.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(ICI, '..', 'scripts');
const dit = (w, n) => spawnSync('python3', ['-c', `import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1])
import planche; print(repr(planche.texte_dit(Path(sys.argv[2]), int(sys.argv[3]))))`, SCRIPTS, w, String(n)], { encoding: 'utf8' });

test('planche : vidéo sans parole (aucun mot), texte dit vide au lieu de planter', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'planche-sp-'));
  fs.writeFileSync(path.join(d, 'words.cut.json'), JSON.stringify({ language: null, text: '', words: [] }));
  const r = dit(d, 30);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "''");
  fs.rmSync(d, { recursive: true, force: true });
});

test('planche : avec des mots, la phrase en cours (inchangé)', () => {
  const r = dit(path.join(ICI, 'fixture-essai'), 75);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Trois exercices simples pour ton dos tous les matins\./);
});
