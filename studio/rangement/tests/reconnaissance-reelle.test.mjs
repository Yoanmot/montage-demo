// La reconnaissance sur le vrai tournage de Yoan du 29/11/2026 (textes réels en fixtures, aucune vidéo) : deux reels
// en écran partagé, filmés avec la webcam du Mac et l'écran dans l'enregistreur. La prise de 172 s du reel « ce coach
// allait embaucher » improvise largement autour d'un texte de 50 s (reprises, détails ajoutés) : la part des mots dits
// qu'on retrouve dans son script tombait à 0,348, sous le seuil de 0,35, alors que l'autre script n'en avait que 0,098.
// Elle était mise de côté « je n'ai pas reconnu ce que tu dis ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { texteDuScript, reconnaitreFace, FACE } from '../lib/reconnaitre.mjs';
import { SCRIPTS, AMBIGU, HORS_SUJET } from './fabrique.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const F = JSON.parse(fs.readFileSync(path.join(ICI, 'fixtures', 'tournage-2026-11-29.json'), 'utf8'));
const scripts = Object.entries(F.scripts).map(([slug, md]) => ({ slug, texte: texteDuScript(md) }));
const CE_COACH = 'ce-coach-allait-embaucher-quelqu', IDEES = 'tes-meilleures-idees-de-contenu';
const OUI = { couverture: true };

test('la prise improvisée de 172 s est reconnue par la part du texte entendue', () => {
  const r = reconnaitreFace(F.transcriptions['2026-11-29 17-39-29 cam'], scripts, FACE, OUI);
  assert.equal(r.decision, 'place', JSON.stringify(r));
  assert.equal(r.slug, CE_COACH);
  assert.equal(r.par, 'couverture');
  const [p, d] = r.scores;
  assert.deepEqual([p.slug, p.score, d.score], [CE_COACH, 0.348, 0.098]);
  assert.ok(p.couverture > 0.6 && d.couverture < 0.2, JSON.stringify(r.scores));
});

test('sans le réglage (Romain) : rien ne change, la prise reste non reconnue', () => {
  const r = reconnaitreFace(F.transcriptions['2026-11-29 17-39-29 cam'], scripts);
  assert.equal(r.decision, 'aucun');
});

test('la prise de 94 s de « tes meilleures idées » : reconnue comme avant, avec ou sans le réglage', () => {
  for (const o of [undefined, OUI]) {
    const r = reconnaitreFace(F.transcriptions['2026-11-29 17-46-27 cam'], scripts, FACE, o);
    assert.equal(r.decision, 'place');
    assert.equal(r.slug, IDEES);
    assert.equal(r.par, undefined, 'reconnue au seuil, comme avant');
  }
});

test('le début seul (60 s) suffit à reconnaître les deux prises, sans le réglage de couverture', () => {
  for (const [nom, slug] of [['2026-11-29 17-39-29 cam', CE_COACH], ['2026-11-29 17-46-27 cam', IDEES]]) {
    const mots = F.transcriptions[nom].split(/\s+/);
    const debut = mots.slice(0, Math.round((60 / F.durees_s[nom]) * mots.length)).join(' ');   // débit moyen de la prise
    const r = reconnaitreFace(debut, scripts);
    assert.equal(r.decision, 'place', `${nom} ${JSON.stringify(r.scores)}`);
    assert.equal(r.slug, slug);
  }
});

test('la couverture ne place jamais un texte ambigu ou hors sujet', () => {
  const s3 = Object.entries(SCRIPTS).map(([slug, texte]) => ({ slug, texte }));
  assert.equal(reconnaitreFace(AMBIGU, s3, FACE, OUI).decision, 'ambigu');
  assert.equal(reconnaitreFace(HORS_SUJET, s3, FACE, OUI).decision, 'aucun');
  // Les deux briefs réels l'un contre l'autre : une prise qui parle des deux à parts égales reste ambiguë.
  const melange = [texteDuScript(F.scripts[CE_COACH]).slice(0, 700), texteDuScript(F.scripts[IDEES]).slice(0, 700)].join(' ');
  assert.notEqual(reconnaitreFace(melange, scripts, FACE, OUI).decision, 'place');
});

test('réglages retirés des fichiers des clients (07/12/2026) : défauts pour tous, posés pour un essai par RANGEMENT_REGLAGES', () => {
  const lire = (client, reglages = '') => {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e',
      `import { lireConfig } from ${JSON.stringify(path.join(ICI, '..', 'lib', 'commun.mjs'))};
       import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
       const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-')); const f = path.join(d, 'studio.config.json');
       fs.writeFileSync(f, JSON.stringify({ version: 1, depot_hoc: d }));
       const c = lireConfig(f); fs.rmSync(d, { recursive: true });
       console.log(JSON.stringify({ ecouteS: c.ecouteS, couverture: c.couverture }));`],
      { encoding: 'utf8', env: { ...process.env, STUDIO_CLIENT: client, STUDIO_HOME: '/tmp/inexistant-studio', RANGEMENT_REGLAGES: reglages } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(lire('yoan'), { ecouteS: null, couverture: false });
  assert.deepEqual(lire('romain'), { ecouteS: null, couverture: false });
  assert.deepEqual(lire('temoin'), { ecouteS: null, couverture: false });
  assert.deepEqual(lire('yoan', JSON.stringify({ ecoute_s: 60, couverture: true })), { ecouteS: 60, couverture: true });
});
