import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, execFile } from 'node:child_process';
import { choisir, adresse, lireArgs } from '../scripts/capture.mjs';
const C = new URL('../scripts/capture.mjs', import.meta.url).pathname.replace(/%20/g, ' ');
const F = (o) => ({ id: 1, appli: 'Claude', titre: '', visible: true, largeur: 800, hauteur: 600, ...o });

test('choisir : nom exact avant nom contenu, visible avant cachée, puis la plus grande, caractères invisibles ignorés', () => {
  const l = [F({ id: 1, appli: 'Claude Science', largeur: 2000 }), F({ id: 2, visible: false, largeur: 1500 }), F({ id: 3 }), F({ id: 4, largeur: 900 }), F({ id: 5, appli: '‎WhatsApp' })];
  assert.equal(choisir(l, 'claude').id, 4);
  assert.equal(choisir(l, 'WhatsApp').id, 5);
  assert.equal(choisir(l, 'Sovo'), null);
});
test('adresse : http(s) seulement ; arguments : options à valeur, répétées, sans valeur refusées', () => {
  assert.throws(() => adresse('file:///etc/passwd')); assert.throws(() => adresse('bonjour'));
  assert.equal(adresse('https://a.fr'), 'https://a.fr/');
  assert.deepEqual(lireArgs(['a', '--flou', '1,2,3,4', '--plein', '--flou', '5,6,7,8']), { pos: ['a'], o: { flou: ['1,2,3,4', '5,6,7,8'], plein: true } });
  assert.throws(() => lireArgs(['--largeur']));
});
test('page puis recadrer : le bon élément, le recadrage et le flou', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-'));
  const srv = http.createServer((q, r) => r.end('<body style="margin:0"><div id="a" style="width:300px;height:100px;background:linear-gradient(90deg,#f00 50%,#00f 50%)"></div>'));
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    const run = (...a) => new Promise((ok, ko) => execFile('node', [C, ...a], (e, s) => (e ? ko(new Error(s)) : ok(s))));
    const p = path.join(d, 'p.png'), q = path.join(d, 'q.png');
    assert.match(await run('page', `http://127.0.0.1:${srv.address().port}/`, p, '--selecteur', '#a', '--attendre', '0.2'), /PRÊT .* 600x200/);
    assert.match(await run('recadrer', p, q, '200', '0', '200', '200', '--flou', '200,0,200,200'), /PRÊT .* 200x200/);
    const px = execFileSync('python3', ['-c', `from PIL import Image;i=Image.open(${JSON.stringify(q)});print(*i.getpixel((99,100))[:3])`], { encoding: 'utf8' }).split(' ').map(Number);
    assert.ok(px[0] > 40 && px[2] > 40, `bord flouté : ${px}`);
    await assert.rejects(run('page', `http://127.0.0.1:${srv.address().port}/`, p, '--selecteur', '#zz', '--attendre', '0.2'), /SELECTEUR/);
  } finally { srv.close(); fs.rmSync(d, { recursive: true, force: true }); }
});
test("l'appli de capture du dépôt est signée, complète et universelle", () => {
  const a = path.join(path.dirname(C), '..', 'appli', 'Captures du studio.app');
  execFileSync('codesign', ['--verify', '--strict', a]);
  assert.match(execFileSync('lipo', ['-archs', path.join(a, 'Contents/MacOS/Captures')], { encoding: 'utf8' }), /x86_64 arm64|arm64 x86_64/);
});
