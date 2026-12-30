// Brique angles (30/12/2026) : ouvertures de versions d'essai trop semblables refaites sous un autre angle.
// Tout passe par un faux service local (OpenRouter et stockage en ligne sur 127.0.0.1) : aucun accès réseau, rien de payé.
// Maître synthétique : studio/tests-communs/test-accroches/fabriquer-maitre.sh (sans visage : la décision de ressemblance
// est posée par une mesure écrite dans le test, la vraie mesure est éprouvée sur les vrais cas, voir SKILL.md).
// Lancer : node --test skills/angles/tests/angles.test.mjs   (python3 du système avec numpy, scipy, pyobjc ; ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DEPOT = path.resolve(ICI, '..', '..', '..');
const SK = path.join(DEPOT, 'skills');
const A = path.join(SK, 'angles', 'scripts', 'angles.py');
const V = path.join(SK, 'versions', 'scripts', 'versions.py');
const RENDU = path.join(SK, 'rendu', 'scripts', 'rendu.py');
const FIX = path.join(DEPOT, 'studio', 'tests-communs', 'test-accroches');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const FP = FF.replace(/ffmpeg$/, 'ffprobe');
const PY = '/usr/bin/python3';
const lire = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ecrire = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2));
const tmp = (n) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), n)));

// ------------------------------------------------------------------------------------------------ outils
function lancer(script, args, env, limite = 300000) {
  return new Promise((ok) => {
    const p = spawn(PY, [script, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => p.kill('SIGKILL'), limite);
    p.on('close', (code) => { clearTimeout(t); ok({ code, sortie: out + err, lignes: out.trim().split('\n') }); });
  });
}
const ligne = (r, debut) => r.lignes.find((l) => l.startsWith(debut)) || '';

// Le faux service : OpenRouter (/api/v1/credits, /api/v1/videos, suivi, fichier) et le stockage (PUT, DELETE).
// mode : 'ok' (rend une mire), 'meme' (rend le plan reçu), 'lent' (jamais fini), 'echec'.
function fauxService(clip) {
  const s = { mode: 'ok', credit: 10, recus: [], depots: {}, postes: 0, suivis: 0 };
  const srv = http.createServer((req, res) => {
    let corps = [];
    req.on('data', (d) => corps.push(d));
    req.on('end', () => {
      corps = Buffer.concat(corps);
      const u = new URL(req.url, 'http://x');
      s.recus.push({ methode: req.method, chemin: u.pathname, auth: req.headers.authorization || '' });
      const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (u.pathname.startsWith('/seau/')) {   // stockage : clé signée dans la requête
        if (!u.searchParams.get('X-Amz-Signature')) return json(403, {});
        if (req.method === 'PUT') { s.depots[u.pathname] = corps; res.writeHead(200); return res.end(); }
        if (req.method === 'DELETE') { delete s.depots[u.pathname]; res.writeHead(204); return res.end(); }
        if (req.method === 'GET') { res.writeHead(200); return res.end(s.depots[u.pathname] || ''); }
      }
      if (req.headers.authorization !== 'Bearer cle-de-test') return json(401, { error: 'cle' });
      if (u.pathname === '/api/v1/credits') return json(200, { data: { total_credits: 20, total_usage: 20 - s.credit } });
      if (u.pathname === '/api/v1/videos' && req.method === 'POST') {
        const b = JSON.parse(corps.toString());
        s.postes += 1; s.dernier = b;
        if (s.mode === 'pauvre') return json(402, { error: { message: 'Insufficient credits' } });
        const id = `tache-${s.postes}`;
        s.taches = { ...(s.taches || {}), [id]: b };
        return json(200, { id, status: 'pending', polling_url: `http://127.0.0.1:${s.port}/api/v1/videos/${id}` });
      }
      const m = u.pathname.match(/^\/api\/v1\/videos\/(tache-\d+)$/);
      if (m) {
        s.suivis += 1;
        if (s.mode === 'lent') return json(200, { status: 'in_progress' });
        if (s.mode === 'echec') return json(200, { status: 'failed', error: 'refus' });
        return json(200, { status: 'completed', unsigned_urls: [`http://127.0.0.1:${s.port}/fichiers/${m[1]}.mp4`], usage: { cost: 0.64 } });
      }
      if (u.pathname.startsWith('/fichiers/')) {
        const id = path.basename(u.pathname, '.mp4');
        let octets = fs.readFileSync(clip);
        if (s.mode === 'meme') {   // le plan reçu, tel quel : un modèle qui ne change rien
          const lien = new URL(s.taches[id].input_references[0].video_url.url);
          octets = s.depots[lien.pathname] || Buffer.alloc(0);
        }
        res.writeHead(200, { 'Content-Type': 'video/mp4' }); return res.end(octets);
      }
      json(404, {});
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => { s.port = srv.address().port; s.fermer = () => new Promise((f) => srv.close(f)); ok(s); }));
}

// Un studio de test : racine (clés, stockage vers le faux service), client à réglage donné, maître synthétique repéré.
function studio(reglage, { cle = true, port = 9 } = {}) {
  const d = tmp('angles-');
  const r = spawnSync('bash', [path.join(FIX, 'fabriquer-maitre.sh'), path.join(d, 'contenu')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const face = path.join(d, 'contenu', 'ton-tableur-te-fait-perdre-des-clients', 'face');
  const M = path.join(face, 'rush-montage');
  const racine = path.join(d, 'racine');
  fs.mkdirSync(racine);
  if (cle) fs.writeFileSync(path.join(racine, 'openrouter.env'), 'OPENROUTER_API_KEY=cle-de-test\n');
  fs.writeFileSync(path.join(racine, 'r2.env'), `R2_COMPTE=compte\nR2_BUCKET=seau\nR2_ACCESS_KEY_ID=id\nR2_SECRET_ACCESS_KEY=secret\nR2_ENDPOINT=http://127.0.0.1:${port}\n`);
  const client = path.join(d, 'client.json');
  ecrire(client, { id: 'essai', ...(reglage ? { angles_accroches: reglage } : {}) });
  const env = (o = {}) => {
    const e = { ...process.env, STUDIO_RACINE: racine, STUDIO_CLIENT: 'essai', STUDIO_CLIENT_FICHIER: client,
      ANGLES_SERVICE: `http://127.0.0.1:${port}/api/v1`, ANGLES_ATTENTE_S: '0.1', ...o };
    delete e.STUDIO_DEPOT; delete e.STYLE_VIDEO;
    return e;
  };
  const rv = spawnSync(PY, [V, 'reperer', M, '--brief', path.join(face, 'versions-brief.json')], { encoding: 'utf8', env: env() });
  assert.equal(rv.status, 0, rv.stdout + rv.stderr);
  return { d, M, racine, env, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}

// La mesure qui dit « trop semblables » pour les accroches données (le maître synthétique n'a pas de visage à mesurer).
function mesureTropSemblables(M, groupe, env) {
  const code = `import sys, json; sys.path.insert(0, sys.argv[1]); import angles as A, versions as V
M = V.Maitre(sys.argv[2]); parties = M.parties(); ids = [p for p in V.ACCROCHES if p in parties]; g = json.loads(sys.argv[3])
A.dossier_angles(M)
V.ecrire(M.w / "angles" / "mesure.json", {"version": 1, "le": "test", "signatures": A.signatures(M, parties, ids), "seuils": A.seuils(),
  "ouvertures": {p: {"statut": "mesuree", "visage": 0.1, "personne": 0.3, "mouvement": 0.5} for p in ids}, "paires": [], "mesurees": ids,
  "trop_semblables": [{"groupe": g, "gardee": g[0], "a_refaire": g[1:]}]})`;
  const r = spawnSync(PY, ['-c', code, path.dirname(A), M, JSON.stringify(groupe)], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
}

function images(f) {
  return Number(spawnSync(FP, ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim());
}
// Couleur moyenne (R, G, B) de l'image n d'une vidéo.
function couleur(f, n) {
  const r = spawnSync(FF, ['-v', 'error', '-i', f, '-vf', `select=eq(n\\,${n}),scale=8:8`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 });
  const b = r.stdout; const m = [0, 0, 0];
  for (let i = 0; i < b.length; i += 3) for (let k = 0; k < 3; k++) m[k] += b[i + k] / (b.length / 3);
  return m.map(Math.round);
}

let CLIP;
test.before(() => {
  const d = tmp('angles-clip-');
  CLIP = path.join(d, 'magenta.mp4');   // ce que « rend le modèle » : un plan uni magenta, 720 x 1280, 24 i/s, 4 s, son muet
  const r = spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xFF00FF:s=720x1280:r=24:d=4', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono',
    '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', CLIP]);
  assert.equal(r.status, 0, String(r.stderr));
});

// ------------------------------------------------------------------------------------------------ réglage
test('réglage : allumé chez Yoan, absent chez Romain ; éteint = rien mesuré, rien payé', async () => {
  const yoan = lire(path.join(DEPOT, 'studio', 'clients', 'yoan.json'));
  assert.equal(yoan.angles_accroches.modele, 'meta/muse-video-2');
  assert.ok(yoan.angles_accroches.plafond_usd > 0);
  for (const c of ['romain', 'romain-test']) assert.equal(lire(path.join(DEPOT, 'studio', 'clients', `${c}.json`)).angles_accroches, undefined, c);
  const s = await fauxService(CLIP);
  const t = studio(null, { port: s.port });
  try {
    const r = await lancer(A, ['regenerer', t.M], t.env());
    assert.equal(r.code, 0, r.sortie);
    assert.match(r.lignes.at(-1), /^OK eteint/);
    assert.ok(!fs.existsSync(path.join(t.M, 'angles')));
    assert.equal(s.recus.length, 0);
    // Romain pour de vrai (son fichier client du dépôt) : éteint aussi
    const r2 = await lancer(A, ['regenerer', t.M], t.env({ STUDIO_CLIENT: 'romain', STUDIO_CLIENT_FICHIER: '' }));
    assert.match(r2.lignes.at(-1), /^OK eteint/, r2.sortie);
  } finally { t.fin(); await s.fermer(); }
});

test('mesure sur le maître synthétique : ouvertures sans visage ignorées, raison dite, rien à refaire', async () => {
  const t = studio({});
  try {
    const r = await lancer(A, ['mesurer', t.M], t.env());
    assert.equal(r.code, 0, r.sortie);
    for (const p of ['a1', 'a2', 'a3', 'a4', 'a5']) assert.ok(r.lignes.includes(`OUVERTURE ${p} IGNOREE sans_visage`), r.sortie);
    assert.equal(r.lignes.at(-1), 'OK mesure trop_semblables=0');
  } finally { t.fin(); }
});

test('décision : seuils de ressemblance et de selfie (valeurs mesurées sur les vrais reels)', () => {
  const code = `import sys, json; sys.path.insert(0, sys.argv[1]); import angles as A, numpy as np
rng = np.random.default_rng(1); fond = rng.uniform(40, 220, (480, 270)).astype(np.float32)
m = np.ones((480, 270), bool); m[150:400, 80:190] = False
def car(img, masque=m): return {"mediane": img.astype(np.float32), "fond": masque}
meme = A.comparer(car(fond), car(fond + rng.normal(0, 1.5, fond.shape)))
bouge = A.comparer(car(fond), car(np.roll(fond, 12, axis=1)))
autre = A.comparer(car(fond), car(rng.uniform(40, 220, (480, 270))))
cache = A.comparer(car(fond, np.zeros((480, 270), bool)), car(fond))
print(json.dumps([meme["semblables"], bouge["semblables"], autre["semblables"], cache["semblables"], cache["correlation"],
  A.est_selfie({"visage": 0.26, "mouvement": 2.2}), A.est_selfie({"visage": 0.19, "mouvement": 1.24}),
  A.est_selfie({"visage": 0.26, "mouvement": 0.5}), A.est_selfie({"visage": 0.09, "mouvement": 3.0})]))`;
  const r = spawnSync(PY, ['-c', code, path.dirname(A)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [true, false, false, false, null, true, false, false, false]);
});

test('brief qui dit selfie : accroche ignorée sans rien mesurer à refaire', async () => {
  const t = studio({});
  try {
    const b = path.join(path.dirname(t.M), 'versions-brief.json');
    const brief = lire(b);
    brief.liste = brief.liste.map((x) => ({ ...x, debut: { genre: 'face', cadrage: 'en selfie, à bout de bras' } }));
    ecrire(b, brief);
    const r = await lancer(A, ['mesurer', t.M], t.env());
    assert.ok(r.lignes.includes('OUVERTURE a2 SELFIE le brief dit selfie'), r.sortie);
  } finally { t.fin(); }
});

// ------------------------------------------------------------------------------------------------ génération
test('trop semblables : une gardée, les autres refaites chacune sous un angle différent, plafond tenu, puis composées et rendues', async () => {
  const s = await fauxService(CLIP);
  const t = studio({ plafond_usd: 1.5, prix_usd_par_s: 0.16 }, { port: s.port });
  try {
    mesureTropSemblables(t.M, ['a1', 'a2', 'a3', 'a4', 'a5'], t.env());
    const r = await lancer(A, ['regenerer', t.M], t.env());
    assert.equal(r.code, 0, r.sortie);
    // 4 s à 0,16 $ = 0,64 $ par ouverture : deux tiennent sous 1,50 $, la troisième est refusée et le dit
    assert.match(r.lignes.at(-1), /^OK refaites=2 deja=0 echecs=0 refus=PLAFOND cout=1\.28$/, r.sortie);
    assert.equal(s.postes, 2);
    assert.equal(s.dernier.task, 'edit'); assert.equal(s.dernier.duration, 4); assert.equal(s.dernier.model, 'meta/muse-video-2');
    assert.match(s.dernier.prompt, /different camera position/);
    assert.ok(s.recus.filter((x) => x.chemin.startsWith('/api/')).every((x) => x.auth === 'Bearer cle-de-test'));
    assert.deepEqual(Object.keys(s.depots), [], 'plan envoyé laissé dans le stockage');
    const notes = lire(path.join(t.M, 'angles', 'angles.json'));
    assert.deepEqual(Object.keys(notes.parties), ['a2', 'a3']);
    assert.notEqual(notes.parties.a2.angle, notes.parties.a3.angle);
    assert.equal(notes.depense_usd, 1.28);
    const parties = lire(path.join(t.M, 'versions', 'versions.json')).parties;
    for (const p of ['a2', 'a3']) {
      const n = parties[p].images[1] - parties[p].images[0];
      assert.equal(notes.parties[p].images, n);
      assert.equal(images(path.join(t.M, notes.parties[p].fichier)), n, `${p} : images du plan refait`);
    }
    const resume = ligne(r, 'RESUME ');
    assert.match(resume, /refait sous un autre angle celui de l'accroche 2 \(de trois quarts, côté gauche\) et l'accroche 3 \(en plan serré\)\./);
    assert.match(resume, /plafond de dépense/);
    assert.match(resume, /Coût : 1,28 \$/);
    assert.doesNotMatch(resume, /OpenRouter|muse|angles\.py|\/|v2|\u2014/);
    // relancé : rien n'est refait ni payé deux fois
    const r2 = await lancer(A, ['regenerer', t.M], t.env({ STUDIO_CLIENT_FICHIER: (() => { const f = path.join(t.d, 'client2.json'); ecrire(f, { id: 'essai', angles_accroches: { plafond_usd: 1.5 } }); return f; })() }));
    assert.match(r2.lignes.at(-1), /^OK refaites=0 deja=2 echecs=0 refus=PLAFOND cout=0\.00$/, r2.sortie);
    assert.equal(s.postes, 2);

    // composer : seules les versions qui ouvrent sur a2 et a3 changent et reçoivent leur plan refait
    const yoan = t.env({ STUDIO_CLIENT: 'yoan', STUDIO_CLIENT_FICHIER: '' });   // le style de Yoan pour les briques et le rendu
    const c = await lancer(V, ['composer', t.M], yoan);
    assert.equal(c.code, 0, c.sortie);
    const v2 = path.join(t.M, 'versions', 'v2');
    const a = lire(path.join(v2, 'angle.json'));
    assert.equal(a.partie, 'a2'); assert.ok(path.isAbsolute(a.fichier));
    assert.ok(!fs.existsSync(path.join(t.M, 'versions', 'v1', 'angle.json')));
    assert.ok(!fs.existsSync(path.join(t.M, 'versions', 'v4', 'angle.json')));
    // le rendu de la version (coupes seules : rapide) : ses premières images sont le plan refait, la suite l'originale,
    // le nombre d'images et la durée du son ne bougent pas
    const out = path.join(t.d, 'v2.mp4');
    const rr = spawnSync(PY, [RENDU, v2, 'coupes', '--sortie', out], { encoding: 'utf8', env: yoan, timeout: 600000 });
    assert.equal(rr.status, 0, rr.stdout + rr.stderr);
    const total = lire(path.join(v2, 'edl.json')).segments.at(-1).outOutF;
    assert.equal(images(out), total);
    const [R, G, B] = couleur(out, 3);
    assert.ok(R > 180 && B > 180 && G < 90, `image 3 : ${[R, G, B]} (plan refait magenta attendu)`);
    const apres = couleur(out, a.images + 3);
    assert.ok(!(apres[0] > 180 && apres[2] > 180 && apres[1] < 90), `image ${a.images + 3} : ${apres} (vidéo d'origine attendue)`);
    // une ouverture qui change ensuite (ici le recadrage du montage) rend le plan refait caduc : composer le dit et la
    // version revient à l'originale
    ecrire(path.join(t.M, 'cadre.json'), { echelle: 1.05, x: 0, y: 0 });
    const c2 = await lancer(V, ['composer', t.M], yoan);
    assert.equal(c2.code, 0, c2.sortie);
    assert.match(c2.sortie, /AVERTISSEMENT ANGLE a2 PERIME/);
    assert.ok(!fs.existsSync(path.join(v2, 'angle.json')));
  } finally { t.fin(); await s.fermer(); }
});

test('sans clé, crédit trop bas, réseau coupé : rien n\'est envoyé, le montage continue et la phrase le dit', async () => {
  const s = await fauxService(CLIP);
  try {
    let t = studio({}, { cle: false, port: s.port });
    mesureTropSemblables(t.M, ['a1', 'a2'], t.env());
    let r = await lancer(A, ['regenerer', t.M], t.env());
    assert.equal(r.code, 0, r.sortie);
    assert.match(r.lignes.at(-1), /refus=CLE_ABSENTE/);
    assert.match(ligne(r, 'RESUME '), /clé du service qui refait les plans n'est pas posée/);
    assert.equal(s.postes, 0); t.fin();

    s.credit = 0.3;
    t = studio({}, { port: s.port });
    mesureTropSemblables(t.M, ['a1', 'a2'], t.env());
    r = await lancer(A, ['regenerer', t.M], t.env());
    assert.match(r.lignes.at(-1), /refus=CREDIT/, r.sortie);
    assert.match(ligne(r, 'RESUME '), /crédit/);
    assert.equal(s.postes, 0);

    s.credit = 10; s.mode = 'pauvre';   // le service refuse lui-même (402) : même refus, rien de gardé en cours
    r = await lancer(A, ['regenerer', t.M], t.env());
    assert.match(r.lignes.at(-1), /refus=CREDIT/, r.sortie);
    assert.deepEqual(lire(path.join(t.M, 'angles', 'angles.json')).en_cours || {}, {});
    assert.deepEqual(Object.keys(s.depots), []);

    // service réel demandé pendant un test : coupé avant tout envoi
    const e = t.env(); delete e.ANGLES_SERVICE;
    r = await lancer(A, ['regenerer', t.M], { ...e, NODE_TEST_CONTEXT: 'child' });
    assert.match(r.lignes.at(-1), /refus=RESEAU_COUPE/, r.sortie);
    t.fin();
  } finally { await s.fermer(); }
});

test('un modèle qui rend le même plan : un autre angle essayé une fois, puis plan d\'origine gardé ; tâche trop longue : reprise sans payer deux fois', async () => {
  const s = await fauxService(CLIP);
  const t = studio({ attente_max_s: 1 }, { port: s.port });
  try {
    mesureTropSemblables(t.M, ['a1', 'a2'], t.env());
    s.mode = 'meme';
    let r = await lancer(A, ['regenerer', t.M], t.env());
    assert.equal(r.code, 0, r.sortie);
    assert.match(r.lignes.at(-1), /^OK refaites=0 deja=0 echecs=1 cout=1\.28$/, r.sortie);
    assert.equal(s.postes, 2, 'deux essais, deux angles');
    assert.match(r.sortie, /MEME_PLAN a2 de trois quarts, côté gauche/); assert.match(r.sortie, /MEME_PLAN a2 en plan serré/);
    assert.match(ligne(r, 'RESUME '), /ressemblait encore trop/);
    let notes = lire(path.join(t.M, 'angles', 'angles.json'));
    assert.equal(Object.keys(notes.parties).length, 0);
    assert.deepEqual(notes.rates.a2, ['de trois quarts, côté gauche', 'en plan serré']);
    assert.deepEqual(fs.readdirSync(path.join(t.M, 'angles')).filter((f) => f.endsWith('.mp4')), []);

    s.mode = 'lent';
    r = await lancer(A, ['regenerer', t.M], t.env());
    assert.match(r.sortie, /ECHEC a2 ATTENTE/);
    assert.equal(s.postes, 3);
    assert.ok(lire(path.join(t.M, 'angles', 'angles.json')).en_cours.a2);
    s.mode = 'ok';
    r = await lancer(A, ['regenerer', t.M], t.env());
    assert.match(r.sortie, /REPRISE a2 tache-3/);
    assert.match(r.lignes.at(-1), /^OK refaites=1 /, r.sortie);
    assert.equal(s.postes, 3, 'tâche renvoyée au lieu d\'être reprise');
    notes = lire(path.join(t.M, 'angles', 'angles.json'));
    assert.equal(notes.depense_usd, 1.92);
    assert.equal(notes.parties.a2.angle, 'de trois quarts, côté droit', 'un angle déjà raté n\'est pas réessayé');
  } finally { t.fin(); await s.fermer(); }
});

test('rendu : sans angle.json le graphe des coupes est inchangé (Romain), avec il pose le plan refait sur les N premières images', () => {
  const d = tmp('angles-rendu-');
  try {
    for (const f of ['edl.json', 'filtre.txt', 'info.json']) fs.copyFileSync(path.join(SK, 'rendu', 'tests', 'fixture-essai', f), path.join(d, f));
    const code = `import sys; sys.path.insert(0, sys.argv[1]); import rendu as R
from pathlib import Path
w = Path(sys.argv[2]); f = (w / "filtre.txt").read_text(encoding="utf-8-sig").strip()
print(R.angle_ouverture(w, f) == f)
(w / "a.mp4").write_bytes(b"x")
(w / "angle.json").write_text('{"partie": "a2", "fichier": "%s", "images": 12}' % (w / "a.mp4"))
g = R.angle_ouverture(w, f)
print(g.endswith("[vca][vang]overlay=0:0:eof_action=pass:format=auto[v]"), "trim=end_frame=12" in g, g.count("[v][a]") == 0)`;
    const r = spawnSync(PY, ['-c', code, path.join(SK, 'rendu', 'scripts'), d], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split('\n'), ['True', 'True True True']);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
