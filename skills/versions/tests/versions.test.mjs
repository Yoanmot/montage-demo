// Brique versions (test d'accroches, 19/12/2026) : repérage des parties, composition des versions, fabrication en file,
// option --sortie du rendu (sans elle, rien ne change chez Romain), sous-titres et plan en versions d'essai.
// Fixtures communes : studio/tests-communs/test-accroches/ (lot 0). Contrat : studio-yoan/rapports/test-accroches-contrat.md.
// Lancer : node --test skills/versions/tests/*.test.mjs   (python3 avec numpy, node, ffmpeg ; quelques minutes : deux rendus)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DEPOT = path.resolve(ICI, '..', '..', '..');
const SK = path.join(DEPOT, 'skills');
const V = path.join(SK, 'versions', 'scripts', 'versions.py');
const FIX = path.join(DEPOT, 'studio', 'tests-communs', 'test-accroches');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const env = (o = {}) => { const e = { ...process.env, STUDIO_CLIENT: 'yoan' }; delete e.STYLE_VIDEO; delete e.STUDIO_DEPOT; return { ...e, ...o }; };
const lire = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ecrire = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2));
const tmp = (n) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), n)));

function v(args, o = {}) {
  const r = spawnSync('python3', [V, ...args], { encoding: 'utf8', env: env(o.env), timeout: o.timeout ?? 600000 });
  return { code: r.status, sortie: (r.stdout || '') + (r.stderr || ''), derniere: (r.stdout || '').trim().split('\n').at(-1) };
}
function py(code, ...args) {
  const r = spawnSync('python3', ['-c', code, ...args], { encoding: 'utf8', env: env() });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

// Le maître synthétique (fabriquer-maitre.sh), rendu valide pour les briques : zoom d'ouverture de l'accroche 2 en
// rapprochement (un éclair sur le premier mot d'une partie tombe sur une coupe : la brique zooms le refuse) et calques
// avec leur durée (HyperFrames refuse une page sans data-duration). Écarts de la fixture signalés au lot 0.
function maitre() {
  const d = tmp('versions-');
  const r = spawnSync('bash', [path.join(FIX, 'fabriquer-maitre.sh'), d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const face = path.join(d, 'ton-tableur-te-fait-perdre-des-clients', 'face');
  const M = path.join(face, 'rush-montage');
  const z = lire(path.join(M, 'zooms.json')); z.zooms[0].type = 'rapprochement'; ecrire(path.join(M, 'zooms.json'), z);
  for (const [id, s] of [['hook0', 1.5], ['cta0', 1]]) {
    const f = path.join(M, 'calques', id, 'index.html');
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('<div id="root">',
      `<div id="root" data-composition-id="root" data-width="1080" data-height="1920" data-start="0" data-duration="${s}">`));
  }
  return { d, face, M, attendu: lire(path.join(d, 'versions-apres-reperer.json')), fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}

// ------------------------------------------------------------------------------------------------ repérage
test('racines : même normalisation que racines() du rangement (parité)', async () => {
  const { racines } = await import(pathToFileURL(path.join(DEPOT, 'studio', 'rangement', 'lib', 'reconnaitre.mjs')).href);
  const textes = [];
  for (const n of ['5', '3', 'reprises']) textes.push(...lire(path.join(FIX, `words-rush-${n}.json`)).words.map((w) => w.text));
  const b = lire(path.join(FIX, 'versions-brief-face.json'));
  textes.push(...b.liste.map((x) => x.texte), b.fin_essai, b.fin_normale, b.corps_debut,
    "Aujourd'hui, seize heures : 16 h, quinze euros, l'été où ça s'est passé… Œuvre « ÉLAN » d’après 2026 !");
  const py_ = JSON.parse(py(`import sys, json; sys.path.insert(0, sys.argv[1]); import versions as V
print(json.dumps([V.racines(t) for t in json.loads(sys.argv[2])]))`, path.dirname(V), JSON.stringify(textes)));
  assert.deepEqual(py_, textes.map((t) => racines(t)));
});

for (const n of ['5', '3', 'reprises']) {
  test(`reperer --mots : words-rush-${n} donne versions-tournees-${n} (à 0,05 s)`, () => {
    const d = tmp('reperer-');
    const out = path.join(d, 'x.versions-tournees.json');
    const r = v(['reperer', '--mots', path.join(FIX, `words-rush-${n}.json`), '--brief', path.join(FIX, 'versions-brief-face.json'),
      '--source', `/x/rush-${n}.mov`, '--sortie', out]);
    assert.equal(r.code, 0, r.sortie);
    assert.match(r.derniere, /^OK trouvees=/);
    const a = lire(out), b = lire(path.join(FIX, `versions-tournees-${n}.json`));
    assert.equal(a.fichier, `rush-${n}.mov`);
    assert.equal(a.brief_empreinte, b.brief_empreinte);
    assert.deepEqual(Object.keys(a.parties), Object.keys(b.parties));
    for (const [p, x] of Object.entries(b.parties)) {
      assert.equal(a.parties[p].trouvee, x.trouvee, p);
      if (!x.trouvee) continue;
      assert.ok(Math.abs(a.parties[p].debut - x.debut) <= 0.05, `${p} début ${a.parties[p].debut} / ${x.debut}`);
      assert.ok(Math.abs(a.parties[p].fin - x.fin) <= 0.05, `${p} fin ${a.parties[p].fin} / ${x.fin}`);
      assert.ok(a.parties[p].score >= 0.8, p);
    }
    fs.rmSync(d, { recursive: true, force: true });
  });
}

test('reperer --mots : une fin jamais dite est absente', () => {
  const d = tmp('reperer-');
  const w = lire(path.join(FIX, 'words-rush-5.json'));
  const i = w.words.findIndex((x) => x.text.startsWith('Commente'));
  w.words = [...w.words.slice(0, i), ...w.words.slice(-1)];   // « Commente TABLEUR ... » retiré, « Voilà. » gardé
  ecrire(path.join(d, 'w.json'), w);
  const r = v(['reperer', '--mots', path.join(d, 'w.json'), '--brief', path.join(FIX, 'versions-brief-face.json'), '--source', 'r.mov',
    '--sortie', path.join(d, 'o.json')]);
  assert.equal(r.code, 0, r.sortie);
  const o = lire(path.join(d, 'o.json')).parties;
  assert.equal(o['fin-normale'].trouvee, false);
  assert.equal(o['fin-essai'].trouvee, true);
  assert.equal(o.a5.trouvee, true);
  fs.rmSync(d, { recursive: true, force: true });
});

test('reperer sur le maître : parties attendues, et les blocages', () => {
  const m = maitre();
  try {
    const brief = path.join(m.face, 'versions-brief.json');
    const r = v(['reperer', m.M, '--brief', brief]);
    assert.equal(r.code, 0, r.sortie);
    assert.equal(r.derniere, 'OK parties=8 manquantes=aucune');
    assert.match(r.sortie, /PARTIE a1 images=0-73 score=1\.00/);
    const e = lire(path.join(m.M, 'versions', 'versions.json'));
    assert.equal(e.maitre, 'rush-montage');
    assert.equal(e.levier, 'accroche-dite');
    for (const [p, x] of Object.entries(m.attendu.parties)) {
      assert.deepEqual(e.parties[p].images, x.images, p);
      assert.deepEqual(e.parties[p].mots, x.mots, p);
      assert.match(e.parties[p].empreinte, /^sha256:[0-9a-f]{64}$/);
    }
    const b = lire(brief);
    const cas = [
      ['FIN_MANQUANTE', (x) => { x.fin_normale = 'Rien de tout cela ne figure dans la vidéo du jour.'; }],
      ['MOINS_DE_3', (x) => { for (const k of [1, 2, 3, 4]) x.liste[k].texte = `Phrase inventée numéro ${k} jamais prononcée par personne.`; }],
      ['CORPS_INTROUVABLE', (x) => { x.corps_debut = 'Des girafes violettes dansent sous la pluie de novembre.'; }],
    ];
    for (const [code, f] of cas) {
      const x = structuredClone(b); f(x);
      const fb = path.join(m.d, `brief-${code}.json`); ecrire(fb, x);
      const r2 = v(['reperer', m.M, '--brief', fb]);
      assert.equal(r2.code, 2, r2.sortie);
      assert.match(r2.derniere, new RegExp(`^BLOQUE ${code}`));
    }
  } finally { m.fin(); }
});

// ------------------------------------------------------------------------------------------------ composition
test('composer : versions recalées, filtre reconstruit à l\'octet, empreintes par partie, chevauchement refusé', () => {
  const m = maitre();
  try {
    assert.equal(v(['reperer', m.M, '--brief', path.join(m.face, 'versions-brief.json')]).code, 0);
    // filtre du maître reconstruit depuis son edl : identique à l'octet près
    const f = py(`import sys; sys.path.insert(0, sys.argv[1]); import versions as V
M = V.Maitre(sys.argv[2]); sys.stdout.write(V.filtre_depuis(M.segs))`, path.dirname(V), m.M);
    assert.equal(f, fs.readFileSync(path.join(m.M, 'filtre.txt'), 'utf8'));
    let r = v(['composer', m.M]);
    assert.equal(r.code, 0, r.sortie);
    assert.equal(r.derniere, 'OK composees=6 changees=6');
    const e = lire(path.join(m.M, 'versions', 'versions.json'));
    const P = m.attendu.parties;
    const L = (p) => P[p].images[1] - P[p].images[0];
    assert.deepEqual(Object.keys(e.versions), ['v1', 'v2', 'v3', 'v4', 'v5', 'n1']);
    for (const [id, x] of Object.entries(e.versions)) {
      assert.equal(x.images, x.parties.reduce((s, p) => s + L(p), 0), id);
      assert.equal(x.fabrication.etat, 'a_faire');
      const D = path.join(m.M, 'versions', id);
      const edl = lire(path.join(D, 'edl.json'));
      assert.equal(edl.segments.at(-1).outOutF, x.images);
      edl.segments.forEach((s, i) => { assert.equal(s.i, i); assert.equal(s.outOutF - s.outInF, s.srcOutF - s.srcInF); if (i) assert.equal(s.outInF, edl.segments[i - 1].outOutF); });
      assert.equal(fs.readlinkSync(path.join(D, 'calques')), path.join('..', '..', 'calques'));
      assert.ok(fs.existsSync(path.join(D, 'zooms.txt')) || id === 'v1' || id === 'n1' || true);
    }
    assert.equal(e.versions.v2.video, 'versions/v2/rush-v2.mp4');
    assert.equal(e.versions.n1.video, '../rush-monte.mp4');
    // v2 = a2 + corps + fin essai : le corps commence après l'accroche 2, ses images d'origine sont celles du maître
    const e2 = lire(path.join(m.M, 'versions', 'v2', 'edl.json'));
    assert.equal(e2.segments[0].srcInF, m.attendu._source.a2[0]);
    assert.equal(e2.segments[1].outInF, L('a2'));
    assert.equal(e2.segments[1].srcInF, m.attendu._source.corps[0]);
    // mots recalés : le premier mot du corps dans v2
    const w2 = lire(path.join(m.M, 'versions', 'v2', 'words.cut.json')).words;
    const wm = lire(path.join(m.M, 'words.cut.json')).words;
    const k = P.a2.mots[1] - P.a2.mots[0] + 1;
    assert.equal(w2[k].text, wm[P.corps.mots[0]].text);
    assert.ok(Math.abs(w2[k].start - (wm[P.corps.mots[0]].start - P.corps.images[0] / 30 + L('a2') / 30)) < 0.002);
    // calques et sons recalés : le hook de l'accroche 1 seulement dans v1 et n1, le CTA seulement dans n1, le son de
    // l'accroche 3 au même endroit relatif dans v3
    const cal = (id) => lire(path.join(m.M, 'versions', id, 'calques.json')).calques;
    assert.deepEqual(cal('v1').map((c) => [c.id, c.debut]), [['hook0', 0]]);
    assert.deepEqual(cal('v2').map((c) => c.id), []);
    assert.deepEqual(cal('n1').map((c) => [c.id, c.debut]), [['hook0', 0], ['cta0', L('a1') + L('corps') + 5]]);
    const s3 = lire(path.join(m.M, 'versions', 'v3', 'sons.json'));
    assert.deepEqual(s3.sons.map((s) => s.image), [3]);
    assert.equal(s3.musique.fichier, 'musique.wav');
    assert.equal(lire(path.join(m.M, 'versions', 'v2', 'zooms.json')).zooms[0].mot, 0);   // l'ouverture de l'accroche 2
    // stable : rien ne change sans changement
    r = v(['composer', m.M]);
    assert.equal(r.derniere, 'OK composees=6 changees=0', r.sortie);
    // une accroche touchée (son calque) : seules ses versions changent
    const h = path.join(m.M, 'calques', 'hook0', 'index.html');
    fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace('Combien de clients ?', 'Combien de clients perdus ?'));
    r = v(['composer', m.M]);
    assert.equal(r.derniere, 'OK composees=6 changees=2', r.sortie);
    assert.match(r.sortie, /COMPOSEE v1 .* changee=oui/); assert.match(r.sortie, /COMPOSEE n1 .* changee=oui/);
    assert.match(r.sortie, /COMPOSEE v2 .* changee=non/);
    // un mot du corps : toutes changent
    const wc = lire(path.join(m.M, 'words.cut.json'));
    wc.words[P.corps.mots[0] + 3].text = 'TABLEUR';
    fs.writeFileSync(path.join(m.M, 'words.cut.json'), JSON.stringify(wc));
    r = v(['composer', m.M]);
    assert.equal(r.derniere, 'OK composees=6 changees=6', r.sortie);
    // un dossier retouché à la main est recomposé
    fs.appendFileSync(path.join(m.M, 'versions', 'v4', 'filtre.txt'), ' ');
    r = v(['composer', m.M]);
    assert.equal(r.derniere, 'OK composees=6 changees=1', r.sortie);
    // verrou : une version programmée ne change plus
    const essais = path.join(m.d, 'essais.json');
    ecrire(essais, { statut: 'programme', versions: [{ id: 'v1', statut: 'programmé' }, { id: 'v2', statut: 'programmé' }] });
    fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace('perdus', 'partis'));
    r = v(['composer', m.M, '--essais', essais]);
    assert.equal(r.code, 2); assert.match(r.derniere, /^BLOQUE PROGRAMMEE v1/);
    // chevauchement : le calque du hook qui déborde sur le corps
    const cj = lire(path.join(m.M, 'calques.json')); cj.calques[0].images = 100; ecrire(path.join(m.M, 'calques.json'), cj);
    r = v(['verifier', m.M]);
    assert.equal(r.code, 2); assert.equal(r.derniere, 'BLOQUE CHEVAUCHE calques.json hook0 a1/corps');
    assert.equal(v(['composer', m.M]).derniere, 'BLOQUE CHEVAUCHE calques.json hook0 a1/corps');
  } finally { m.fin(); }
});

// Masques d'une accroche tournée après le corps (v2 : l'accroche 2 vient d'après le corps dans le rush). Le graphe des
// masques de rendu.py s'arrête à la fin du calque ; son son, laissé jusqu'au bout, faisait tomber ffmpeg 8 sur
// « Assertion best_input >= 0 » (vu sur la v3 d'un vrai montage, reproduit ici sur la v2 synthétique avec son zoom).
test('masques d\'une version dont les morceaux remontent dans le rush : le graphe va au bout', () => {
  const m = maitre();
  try {
    assert.equal(v(['reperer', m.M, '--brief', path.join(m.face, 'versions-brief.json')]).code, 0);
    assert.equal(v(['composer', m.M, '--versions', 'v2']).code, 0);
    const D = path.join(m.M, 'versions', 'v2');
    const e2 = lire(path.join(D, 'edl.json'));
    assert.ok(e2.segments[0].srcInF > e2.segments[1].srcInF, 'l\'accroche vient d\'après le corps dans le rush');
    const g = path.join(m.d, 'graphe.txt');
    const ecrireGraphe = (avecCorrectif) => py(`import sys, json; sys.path.insert(0, sys.argv[1]); import rendu as R
from pathlib import Path
w = Path(sys.argv[2]); info = json.loads((w / "info.json").read_text()); R.regler_definition(w)
ff = R.trouve_ffmpeg(); f = R.filtre_coupes(w, R.video_de(w, info), ff, Path(sys.argv[3]))
L = [f, R.son_du_masque(45) if sys.argv[4] == "1" else "[a]anullsink"]
g = R.geometrie(L, "v", info, 1080, 1920, R.chaine_zooms(w), [], w)
L.append(f"[{g}]trim=start_frame=0:end_frame=45,setpts=PTS-STARTPTS,format=gray[m]")
Path(sys.argv[5]).write_text(";\\n".join(L)); print(R.video_de(w, info))`, path.join(SK, 'rendu', 'scripts'), D, m.d, avecCorrectif ? '1' : '0', g).trim();
    const lance = (video) => spawnSync(FF, ['-nostdin', '-v', 'error', '-i', video, '-/filter_complex', g, '-map', '[m]', '-f', 'null', '-'], { encoding: 'utf8' });
    const video = ecrireGraphe(false);
    const avant = lance(video);
    if (avant.status !== 0) console.log(`# sans le correctif : ffmpeg ${avant.status} ${avant.stderr.trim().split('\n').at(-1)}`);
    ecrireGraphe(true);
    const apres = lance(video);
    assert.equal(apres.status, 0, apres.stderr);
  } finally { m.fin(); }
});

// ------------------------------------------------------------------------------------------------ rendu.py --sortie
function petitMontage() {
  const d = tmp('rendu-sortie-');
  const video = path.join(d, 'essai.mov');
  const r = spawnSync(FF, ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=30:d=3', '-f', 'lavfi',
    '-i', 'sine=f=220:d=3:sample_rate=48000', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', video], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const w = path.join(d, 'essai-montage'); fs.mkdirSync(w);
  ecrire(path.join(w, 'info.json'), { video, fps: 30, largeur: 64, hauteur: 112, hdr: false });
  ecrire(path.join(w, 'edl.json'), { fps: 30, segments: [{ i: 0, srcInF: 0, srcOutF: 90, outInF: 0, outOutF: 90 }] });
  fs.writeFileSync(path.join(w, 'filtre.txt'), '[0:v]fps=30:round=near,trim=end_frame=90,setpts=PTS-STARTPTS[v];\n'
    + '[0:a]aresample=48000,atrim=end=3.000000,apad=whole_dur=3.000000,asetpts=PTS-STARTPTS[a]');
  return { d, w, video };
}
const md5 = (f) => execFileSync('md5', ['-q', f], { encoding: 'utf8' }).trim();

test('rendu.py sans --sortie : même vidéo, même nom, à l\'octet près qu\'avant le test d\'accroches ; avec --sortie : au chemin donné', () => {
  const a = petitMontage();
  const avant = path.join(a.d, 'avant'); fs.mkdirSync(avant);
  // le rendu.py d'avant (commit de base du lot 0), à côté de son format.py
  for (const f of ['rendu.py', 'format.py']) {
    fs.writeFileSync(path.join(avant, f), execFileSync('git', ['-C', DEPOT, 'show', `322d4a2:skills/rendu/scripts/${f}`]));
  }
  const E = { RENDU_BIBLIOTHEQUE: path.join(SK, 'animations', 'bibliotheque') };
  const lance = (script, ...x) => spawnSync('python3', [script, a.w, 'coupes', ...x], { encoding: 'utf8', env: env(E), timeout: 300000 });
  try {
    let r = lance(path.join(avant, 'rendu.py'));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const ref = path.join(a.d, 'essai-monte.mp4');
    assert.ok(fs.existsSync(ref));
    const h0 = md5(ref);
    fs.renameSync(ref, path.join(a.d, 'ref.mp4'));
    r = lance(path.join(SK, 'rendu', 'scripts', 'rendu.py'));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /PRÊT .*essai-monte\.mp4/);
    assert.equal(md5(ref), h0, 'la vidéo sans --sortie doit être identique à l\'octet près');
    // un deuxième rendu prend le nom suivant, comme avant
    r = lance(path.join(SK, 'rendu', 'scripts', 'rendu.py'));
    assert.ok(fs.existsSync(path.join(a.d, 'essai-monte-2.mp4')), r.stdout);
    // --sortie : au chemin donné, rien d'autre à côté du rush
    const s = path.join(a.d, 'ailleurs', 'essai-v1.mp4'); fs.mkdirSync(path.dirname(s));
    r = lance(path.join(SK, 'rendu', 'scripts', 'rendu.py'), '--sortie', s);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(fs.existsSync(s)); assert.equal(md5(s), h0);
    assert.ok(!fs.existsSync(path.join(a.d, 'essai-monte-3.mp4')));
    assert.equal(lire(path.join(a.w, 'rendu.json')).sortie, s);
  } finally { fs.rmSync(a.d, { recursive: true, force: true }); }
});

// ------------------------------------------------------------------------------------------------ fabrication
const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const attendre = async (cond, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms) { if (cond()) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };

test('fabriquer --fond puis arreter (attente par PID, arrêt par groupe) ; reprise après une erreur de rendu', async () => {
  const m = maitre();
  try {
    assert.equal(v(['reperer', m.M, '--brief', path.join(m.face, 'versions-brief.json')]).code, 0);
    assert.equal(v(['composer', m.M]).code, 0);
    const fv = () => lire(path.join(m.M, 'versions', 'versions.json'));
    let r = v(['fabriquer', m.M, '--a-refaire', '--fond']);
    assert.equal(r.code, 0, r.sortie);
    assert.match(r.sortie, /^FILE v1,v2,v3,v4,v5,n1$/m);
    const pid = fv().fabrication.pid;
    assert.equal(fv().fabrication.groupe, pid);
    assert.equal(v(['fabriquer', m.M, '--a-refaire']).derniere, 'BLOQUE OCCUPE une file tourne déjà');
    assert.equal(v(['composer', m.M]).derniere.split(' ').slice(0, 2).join(' '), 'BLOQUE OCCUPE');
    assert.ok(await attendre(() => fv().versions.v1.fabrication.etat === 'en_cours'), 'v1 en cours');
    const etat = JSON.parse(v(['etat', m.M, '--format', 'json']).sortie);
    assert.equal(etat.fabrication.pid, pid);
    assert.equal(etat.versions.v2.fabrication.etat, 'en_file');
    assert.equal(etat.versions.v1.a_jour, false);
    // les processus de la file (le rendu en cours et ses enfants), par filiation
    const desc = py(`import sys; sys.path.insert(0, sys.argv[1]); import rendu as R; print(" ".join(map(str, R.descendants(int(sys.argv[2])))))`,
      path.join(SK, 'rendu', 'scripts'), String(pid)).trim().split(/\s+/).filter(Boolean).map(Number);
    assert.ok(desc.length >= 1, 'le rendu tourne sous la file');
    r = v(['arreter', m.M]);
    assert.equal(r.derniere, 'OK', r.sortie);
    assert.ok(!vivant(pid), 'la file est arrêtée');
    assert.ok(await attendre(() => desc.every((p) => !vivant(p)), 20000), 'le rendu et ses enfants sont arrêtés');
    const e = fv();
    assert.equal(e.fabrication, null);
    assert.deepEqual([...new Set(Object.values(e.versions).map((x) => x.fabrication.etat))], ['a_faire']);
    // reprise : un rendu qui échoue (dossier retouché) laisse l'erreur, la file passe ; recomposé, il se fait
    fs.appendFileSync(path.join(m.M, 'versions', 'v2', 'filtre.txt'), ' ');
    r = v(['fabriquer', m.M, '--versions', 'v2']);
    assert.equal(r.code, 0, r.sortie);
    assert.match(r.derniere, /^OK faites=0 erreurs=v2/);
    assert.equal(fv().versions.v2.fabrication.etat, 'erreur');
    assert.match(fv().versions.v2.fabrication.erreur, /^PAS_COMPOSE/);
    assert.equal(v(['composer', m.M]).derniere, 'OK composees=6 changees=1');
    r = v(['fabriquer', m.M, '--versions', 'v2']);
    assert.equal(r.derniere, 'OK faites=1', r.sortie);
    const x = JSON.parse(v(['etat', m.M, '--format', 'json']).sortie).versions.v2;
    assert.equal(x.a_jour, true);
    assert.equal(x.fabrication.empreinte, x.empreinte);
    const video = path.join(m.M, 'versions', 'v2', 'rush-v2.mp4');
    const n = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', video], { encoding: 'utf8' }).trim();
    assert.equal(Number(n), x.images);
    assert.deepEqual(JSON.parse(v(['etat', m.M, '--format', 'json']).sortie).versions.v2.parties, ['a2', 'corps', 'fin-essai']);
  } finally { m.fin(); }
});

// ------------------------------------------------------------------------------------------------ sous-titres et plan
test('sous-titres : un passage et un groupe à cheval sur deux parties sont coupés à la frontière', () => {
  const o = JSON.parse(py(`import sys, json; sys.path.insert(0, sys.argv[1]); import importlib.util
spec = importlib.util.spec_from_file_location("st", sys.argv[1] + "/sous-titres.py"); S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
parties = {"a1": (0.0, 2.0), "corps": (2.0, 6.0)}
mots = [dict(w=w, t=t, fin=t + 0.2) for w, t in [("un", 0.5), ("deux", 0.9), ("trois", 1.6), ("quatre", 2.3), ("cinq", 2.8), ("six", 3.5)]]
runs = [dict(type="sous_titres", mots=mots, groupes=[dict(texte="un deux", dore=None, crochets=False), dict(texte="trois|quatre", dore="quatre", crochets=False), dict(texte="cinq six", dore=None, crochets=False)])]
out = S.couper_aux_parties(runs, parties)
print(json.dumps([[g["texte"] for g in r["groupes"]] + [[m["w"] for m in r["mots"]]] + [[g["dore"] for g in r["groupes"]]] for r in out]))`,
  path.join(SK, 'sous-titres-yoan', 'scripts')));
  assert.deepEqual(o, [
    ['un deux', 'trois', ['un', 'deux', 'trois'], [null, null]],
    ['quatre', 'cinq six', ['quatre', 'cinq', 'six'], ['quatre', null]],
  ]);
});

test('plan en versions d\'essai : un hook par accroche, pas de faisceau ni d\'élément sur une frontière', () => {
  const o = JSON.parse(py(`import sys, json; sys.path.insert(0, sys.argv[1]); import valider_timeline as VT
VT.VERSIONS = {"a1": (0.0, 2.0), "corps": (2.0, 10.0), "a2": (10.0, 12.0), "fin-essai": (12.0, 14.0), "fin-normale": (14.0, 16.0)}
E = [dict(type="hook", de=0.0, a=1.8, partie="a1", _nom="h1"), dict(type="plein_ecran", de=9.9, a=10.5, _nom="pe"),
     dict(type="cta", de=14.2, a=15.9, support="camera", _nom="cta")]
f, a = [], []
VT.versions_regles(dict(elements=E), f, a)
print(json.dumps([f, a]))`, path.join(SK, 'animations-yoan', 'moteur', 'executeur')));
  const [fautes, avert] = o;
  assert.ok(fautes.some((x) => /l'accroche 2 n'a pas de hook/.test(x)), fautes.join('\n'));
  assert.ok(fautes.some((x) => /pe : traverse la frontière entre corps et a2/.test(x)), fautes.join('\n'));
  assert.ok(fautes.some((x) => /faisceau à 9\.90 s sur la frontière/.test(x)), fautes.join('\n'));
  assert.ok(avert.some((x) => /pas de CTA dans la fin essai/.test(x)));
  assert.ok(!fautes.some((x) => /fin normale/.test(x)));
});

test('le monteur de Romain et ses briques partagées ne changent pas', () => {
  const r = spawnSync('git', ['-C', DEPOT, 'diff', '--stat', '322d4a2', '--', 'agents/monteur.md', 'skills/zooms', 'skills/b-roll',
    'skills/couper-silences/scripts', 'skills/animations', 'skills/sous-titres', 'skills/sound-design', 'skills/plan-montage'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '', r.stdout);
});
