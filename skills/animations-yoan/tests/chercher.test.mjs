// chercher.py (06/12/2026) : le monteur de Yoan cherche lui-même un visuel ou un son avant de le lui demander (11 fichiers
// que Yoan est allé chercher à la main entre le 18/11 et le 06/12). Ordre de recherche local (contenu, fichiers joints,
// montages passés, banque, Mac), icônes du Mac en PNG, lecture des pages de Commons, Myinstants et Google Fonts
// (fonctions seules, sans réseau), son d'un lien YouTube avec un faux yt-dlp (le client web refusé, comme le 06/12).
// Lancer : node --test skills/animations-yoan/tests/*.test.mjs   (python3, ffmpeg, macOS pour les icônes)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(ICI, '..', 'scripts');
const OUTIL = path.join(SCRIPTS, 'chercher.py');
const FF = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
const MAC = process.platform === 'darwin';

const lance = (env, ...args) => spawnSync('python3', [OUTIL, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });
function py(code) {
  const r = spawnSync('python3', ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(SCRIPTS)}); import chercher as C\n${code}`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
function studio() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'chercher-')));
  const ecrire = (p, contenu = 'x') => { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.writeFileSync(path.join(d, p), contenu); };
  ecrire('medias/ma-video/b-roll/skype-ecran.png');
  ecrire('medias/vieille-video/face/20261201-montage/sons/skype-chat.wav');
  ecrire('medias/vieille-video/face/20261201-montage/animations/images/clawd-orange.png');
  ecrire('depot/contenus/autre/fichiers-joints/Skype Meme sound.mp3');
  ecrire('depot/contenus/autre/fichiers-joints/clawd.jpg');
  ecrire('systeme/GenericFolderIcon.icns');
  ecrire('systeme/TrashIcon.icns');
  const env = { STUDIO_MEDIA: path.join(d, 'medias'), STUDIO_DEPOT: path.join(d, 'depot'), CHERCHER_ICONES_SYSTEME: path.join(d, 'systeme') };
  return { d, env, fin: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const lignes = (r) => r.stdout.trim().split('\n');

test('local : le contenu, puis ses fichiers joints, puis ses montages passés, puis la banque et le Mac', () => {
  const s = studio();
  let r = lance(s.env, 'local', 'son skype', '--contenu', 'ma-video', '--sans-spotlight');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const L = lignes(r);
  const ou = (motif) => L.findIndex((l) => l.includes(motif));
  assert.match(L[0], /^TROUVE contenu .*skype-ecran\.png$/);
  assert.ok(ou('TROUVE joint') > 0 && ou('Skype Meme sound.mp3') === ou('TROUVE joint'), L.join('\n'));
  assert.ok(ou('TROUVE montage') > ou('TROUVE joint') && L[ou('TROUVE montage')].includes('skype-chat.wav'), L.join('\n'));
  // la mascotte : la banque (visuels.json) la connaît par ses mots, ses fichiers à lui passent avant
  r = lance(s.env, 'local', 'mascotte clawd', '--sans-spotlight');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(lignes(r).some((l) => /^TROUVE banque .*logos\/clawd\.png/.test(l)), r.stdout);
  r = lance(s.env, 'local', 'clawd', '--sans-spotlight');
  assert.deepEqual(lignes(r).slice(0, 2).map((l) => l.split(' ')[1]), ['joint', 'montage'], r.stdout);
  // les icônes de macOS : par les mots de la banque (« dossier », « corbeille »), avec la commande pour les sortir
  r = lance(s.env, 'local', 'icone dossier apple', '--sans-spotlight');
  assert.match(r.stdout, /TROUVE mac-icone .*GenericFolderIcon\.icns \(icône de dossier de macOS \(bleu\) : chercher\.py icone GenericFolderIcon/);
  assert.doesNotMatch(r.stdout, /TrashIcon/);
  // rien : code 1 et la suite (le web, puis seulement Yoan)
  r = lance(s.env, 'local', 'zzqxintrouvable', '--sans-spotlight');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^RIEN local .*logo-web, son-web, capture-ecran page/);
  s.fin();
});

test('local : un résultat qui n\'a pas tous les mots est marqué PROCHE, jamais TROUVE', () => {
  const s = studio();
  const r = lance(s.env, 'local', 'skype introuvablezz', '--sans-spotlight');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(lignes(r).every((l) => l.startsWith('PROCHE ')), r.stdout);
  s.fin();
});

test('icone : dossier de macOS, appli, fichier quelconque, en PNG à la taille demandée', { skip: !MAC }, () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'chercher-icone-')));
  const taille = (p) => { const b = fs.readFileSync(p); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  let r = lance({}, 'icone', 'dossier', path.join(d, 'dossier.png'), '--taille', '256');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^PRÊT icone=.*dossier\.png source=.*GenericFolderIcon\.icns 256x256/);
  r = lance({}, 'icone', 'fichier', path.join(d, 'fichier.png'), '--taille', '128');
  assert.match(r.stdout, /GenericDocumentIcon\.icns 128x128/);
  r = lance({}, 'icone', '/System/Library/CoreServices/Finder.app', path.join(d, 'finder.png'), '--taille', '128');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(taille(path.join(d, 'finder.png')), [128, 128]);
  r = lance({}, 'icone', d, path.join(d, 'sous', 'un-dossier.png'), '--taille', '64');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(taille(path.join(d, 'sous', 'un-dossier.png')), [64, 64]);
  r = lance({}, 'icone', 'Appli Qui Nexiste Pas Zq', path.join(d, 'x.png'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^RIEN icone .*capture-ecran page.*logo-web/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('web : lecture des réponses de Commons, Myinstants et Google Fonts (sans réseau)', () => {
  const html = `<div class="instant"><button class="small-button" onclick="play('/media/sounds/skype-incoming.mp3', 'loader-33541', 'skype-incoming-call')" title="Jouer le son de Skype Incoming Call" type="button"></button>
<div class="instant"><button class="small-button" onclick="play('/media/sounds/prout.mp3', 'loader-1', 'prout-57176')" title="Jouer le son de Prout!! l&#x27;original" type="button"></button>
<div class="instant"><button class="small-button" onclick="play('/media/sounds/skype-incoming.mp3', 'loader-2', 'skype-incoming-call')" title="Jouer le son de Skype Incoming Call" type="button"></button>`;
  const commons = { query: { pages: {
    2: { index: 2, title: 'File:Claude AI symbol.svg', imageinfo: [{ url: 'https://upload.wikimedia.org/b/b0/Claude_AI_symbol.svg?utm_source=x', mime: 'image/svg+xml', extmetadata: { LicenseShortName: { value: 'CC0' } } }] },
    1: { index: 1, title: 'File:Claude AI logo.svg', imageinfo: [{ url: 'https://upload.wikimedia.org/8/8a/Claude_AI_logo.svg', mime: 'image/svg+xml', extmetadata: { LicenseShortName: { value: 'Public domain' } } }] },
    3: { index: 3, title: 'File:Video.webm', imageinfo: [{ url: 'https://upload.wikimedia.org/v.webm', mime: 'video/webm' }] } } } };
  const fonts = [{ name: 'OFL.txt', type: 'file', download_url: 'u1' }, { name: 'OpenSans[wdth,wght].ttf', type: 'file', download_url: 'u2' },
    { name: 'METADATA.pb', type: 'file', download_url: 'u3' }, { name: 'static', type: 'dir', download_url: null }];
  const out = py(`print(json.dumps([C.analyser_myinstants(${JSON.stringify(html)}), C.analyser_commons(json.loads(${JSON.stringify(JSON.stringify(commons))})),
    C.analyser_google_fonts(json.loads(${JSON.stringify(JSON.stringify(fonts))})), C.slug_simple_icons("Wispr Flow"), C.garde(C.mots_de("son skype"), "Skype Incoming Call")]))`);
  assert.deepEqual(out[0], [
    { nom: 'Skype Incoming Call', mp3: 'https://www.myinstants.com/media/sounds/skype-incoming.mp3', page: 'https://www.myinstants.com/fr/instant/skype-incoming-call/' },
    { nom: "Prout!! l'original", mp3: 'https://www.myinstants.com/media/sounds/prout.mp3', page: 'https://www.myinstants.com/fr/instant/prout-57176/' }]);
  assert.deepEqual(out[1].map((x) => [x.titre, x.url, x.licence]), [
    ['Claude AI logo.svg', 'https://upload.wikimedia.org/8/8a/Claude_AI_logo.svg', 'Public domain'],
    ['Claude AI symbol.svg', 'https://upload.wikimedia.org/b/b0/Claude_AI_symbol.svg', 'CC0']]);
  assert.deepEqual(out[2], [['OFL.txt', 'u1'], ['OpenSans[wdth,wght].ttf', 'u2']]);
  assert.equal(out[3], 'wisprflow');
  assert.deepEqual(out[4], [true, 1, true], '« son » est un mot vague : « skype » suffit');
});

test('youtube : le client web refusé, le client android donne le son, coupé de --de à --a en WAV 48 kHz stéréo', () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'chercher-yt-')));
  const faux = path.join(d, 'faux-yt-dlp');
  fs.writeFileSync(faux, `#!/bin/bash
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
if [[ "$*" != *player_client=android* ]]; then echo "ERROR: [youtube] x: The page needs to be reloaded." >&2; exit 1; fi
"${FF}" -v error -y -f lavfi -i sine=f=700:d=3 -ac 1 -ar 44100 "\${out/\\%(ext)s/wav}"
`);
  fs.chmodSync(faux, 0o755);
  const sortie = path.join(d, 'sons', 'whoosh.wav');
  let r = lance({ YTDLP: faux }, 'youtube', 'https://www.youtube.com/shorts/vAmPEUigOGY', sortie, '--de', '0.5', '--a', '1.5');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^PRÊT son=.*whoosh\.wav source=https:\/\/www\.youtube\.com\/shorts\/vAmPEUigOGY durée=1\.0\ds client=android/);
  const p = spawnSync(FF.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-show_entries', 'stream=sample_rate,channels', '-of', 'csv=p=0', sortie], { encoding: 'utf8' });
  assert.equal(p.stdout.trim(), '48000,2');
  const fiche = JSON.parse(fs.readFileSync(sortie + '.source.json', 'utf8'));
  assert.equal(fiche.url, 'https://www.youtube.com/shorts/vAmPEUigOGY');
  r = lance({ YTDLP: faux }, 'youtube', 'https://exemple.com/video', sortie);
  assert.equal(r.status, 2);
  fs.rmSync(d, { recursive: true, force: true });
});
