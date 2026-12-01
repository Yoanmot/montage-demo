import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { texteSaccade, monteeSaccade } from '../scripts/sur-mesure.mjs';

test('texteSaccade : mot par mot, accents, chiffres et apostrophe, sans masque ni steps()', () => {
  const t = texteSaccade('m', [[["J'AI", 1.1], ['TAPÉ', 1.4]], [['15 €', 2, true]]]);
  assert.equal((t.html.match(/<span/g) || []).length, 3);
  assert.equal((t.js.match(/tl\.fromTo/g) || []).length, 3);
  assert.ok(t.html.includes('class="mw mor"'));
  assert.ok(!/overflow/.test(t.css) && !/steps\(/.test(t.js));
  assert.ok(t.taille > 0 && t.taille <= 132);
});

test('montée : de 40 px et transparent, paliers de 1/12 s, décélère, posée à la fin', () => {
  let a;
  vm.runInNewContext(monteeSaccade('#x', 0), { tl: { fromTo: (...x) => { a = x; } }, Math });
  const [, de, vers] = a;
  assert.equal(de.y, 40); assert.equal(de.opacity, 0); assert.equal(vers.duration, 0.4);
  const v = [...new Set(Array.from({ length: 13 }, (_, i) => +vers.ease(Math.min(1, i / 30 / 0.4)).toFixed(4)))];
  assert.equal(v[0], 0); assert.equal(v.at(-1), 1);
  assert.ok(v.length <= 7, `${v.length} positions`);
  const e = v.slice(1).map((x, i) => x - v[i]);
  assert.ok(e.every((x, i) => !i || x <= e[i - 1] + 1e-9), 'chaque palier plus court que le précédent');
});
