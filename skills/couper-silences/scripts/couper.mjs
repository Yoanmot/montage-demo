#!/usr/bin/env node
// Couper les silences et les reprises d'une vidéo face caméra (brique couper-silences du monteur de Romain).
// La transcription calée se fait sur le serveur de Yoan Mottier (seul le son part) ; la vidéo n'est jamais envoyée.
// La vidéo coupée est fabriquée par la brique rendu, en un seul passage depuis l'originale.
//
//   node couper.mjs code <code>                    enregistre le code d'accès
//   node couper.mjs transcrire <vidéo>             envoie le son, récupère le transcript calé (dossier <nom>-montage)
//   node couper.mjs suivre <dossier>               reprend l'attente d'une transcription pas finie
//   node couper.mjs compiler <dossier> [rythme]    compile cuts.json (rythme : normal | serre | tres-serre), affiche le discours final
//                                                  cuts.json { "une_prise": true } : une seule prise gardée entière, seulement
//                                                  le début et la fin coupés (blancs gardés), sans le serveur
//   node couper.mjs sans-parole <vidéo>            vidéo sans voix : toute la vidéo gardée, sans coupe ni transcription
//   node couper.mjs assembler <sortie> <rush1> <rush2> [...] [--reencoder]   (sortie : <slug>-coupe-assemble.mov)
//                                                  plusieurs rushs face caméra (un vlog en plusieurs prises) mis bout à
//                                                  bout dans l'ordre donné, en une vidéo à transcrire ensuite comme une
//                                                  seule : sans réencodage quand les rushs ont le même format (même
//                                                  appareil, mêmes réglages) ; sinon refus, ou --reencoder (ProRes 422 HQ,
//                                                  au cadre et à la cadence du premier rush, son en PCM 48 kHz)
//
// Base de temps : toujours 30 images par seconde (vidéo de 60 i/s ou à cadence variable comprise : la coupe la remet
// à 30 i/s, la brique rendu aussi). Une vidéo HDR est acceptée : la brique rendu la convertit.
// Codes de sortie : 0 ok · 2 fichier introuvable · 3 code manquant · 4 code refusé · 5 erreur serveur
//                   6 réseau · 7 outil vidéo manquant · 8 coupes refusées · 9 rushs de formats différents (assembler)
//                   10 pas encore fini
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Tests seulement : un faux serveur local (COUPER_API_TEST, http://127.0.0.1 ou localhost), jamais une autre adresse.
const API = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.COUPER_API_TEST || '')
  ? process.env.COUPER_API_TEST.replace(/\/$/, '') : 'https://195-15-255-230.sslip.io/v1';
const FPS = 30;   // base de temps de tout le monteur (CONTRAT)
// Intervalle entre deux questions au serveur pendant une transcription : 4 s, ou COUPER_SONDAGE_MS (le rangement du
// studio demande 1 s : il attend la réponse pour ranger), jamais moins de 500 ms.
const SONDAGE_MS = Math.max(500, Number(process.env.COUPER_SONDAGE_MS) || 4000);
// Le code d'accès vit dans la racine du studio du client : STUDIO_RACINE (service, sessions), sinon la racine
// de l'installation qui contient cette copie (<racine>/client.json posé par l'installeur, autre client que
// Romain), sinon ~/.montage-yoan (Romain, inchangé).
function racineClient() {
  if (process.env.STUDIO_RACINE) return process.env.STUDIO_RACINE;
  const r = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  if (fs.existsSync(path.join(r, 'client.json'))) return r;
  return path.join(os.homedir(), '.montage-yoan');
}
const HOME_DIR = racineClient();
const CONF = path.join(HOME_DIR, 'config');

const say = (m) => console.log(m);
function fail(code, m) { console.log(m); process.exit(code); }
const lire = (p) => fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
const ecrire = (p, t) => fs.writeFileSync(p, t);
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };

function getCode() { return fs.existsSync(CONF) ? lire(CONF).replace(/^CODE=/, '').trim() : ''; }
function needCode() {
  const c = getCode();
  if (!c) fail(3, "CODE_MANQUANT : demande le code d'accès envoyé par Yoan, puis lance : couper.mjs code <le code>");
  return c;
}

// Appel au serveur. Renvoie { status, body }.
async function call(chemin, { method = 'GET', headers = {}, body, timeout = 120 } = {}) {
  try {
    const r = await fetch(`${API}${chemin}`, { method, body, headers: { Authorization: `Bearer ${getCode()}`, ...headers },
      signal: AbortSignal.timeout(timeout * 1000) });
    return { status: r.status, body: await r.text() };
  } catch (e) {
    fail(6, `Connexion au serveur impossible : ${e.cause?.message || e.message}`);
  }
}
const err = (r) => { const j = json(r.body); return j && j.erreur ? j.erreur : r.body; };

// ffmpeg et ffprobe : ceux du Mac (Homebrew), installés par le prompt d'installation.
function tool(nom) {
  for (const p of [process.env[`MONTAGE_${nom.toUpperCase()}`], `/opt/homebrew/bin/${nom}`, `/usr/local/bin/${nom}`]) if (p && fs.existsSync(p)) return p;
  const w = spawnSync('which', [nom], { encoding: 'utf8' });
  if (w.status === 0 && w.stdout.trim()) return w.stdout.trim();
  fail(7, `OUTIL_MANQUANT ${nom} : installe ffmpeg (brew install ffmpeg).`);
}

const workDir = (video) => path.join(path.dirname(video), `${path.parse(video).name}-montage`);

async function cmdCode(c) {
  if (!c) fail(3, 'Usage : couper.mjs code <code>');
  fs.mkdirSync(HOME_DIR, { recursive: true });
  ecrire(CONF, `CODE=${c}`);
  const r = await call('/compte');
  if (r.status !== 200) { fs.rmSync(CONF, { force: true }); fail(4, `CODE_REFUSÉ : ${err(r)}`); }
  say(`Code enregistré pour ${json(r.body).nom}.`);
}

async function cmdTranscrire(video) {
  if (!video || !fs.existsSync(video)) fail(2, `VIDÉO_INTROUVABLE : ${video}`);
  video = path.resolve(video);
  needCode();
  const ffmpeg = tool('ffmpeg'), ffprobe = tool('ffprobe');
  const w = workDir(video);
  fs.mkdirSync(w, { recursive: true });

  // Ce qu'il faut savoir de la vidéo pour la recouper à l'identique
  const p = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height,r_frame_rate,avg_frame_rate,codec_name,color_transfer,color_primaries,color_space,pix_fmt',
    '-of', 'json', video], { encoding: 'utf8' }));
  const s = p.streams[0];
  const cadence = (r) => { const [a, b] = String(r || '0/1').split('/').map(Number); return b ? a / b : 0; };
  const hdr = ['smpte2084', 'arib-std-b67'].includes(s.color_transfer);
  // Rotation (vidéo de téléphone tenue droite) : ffprobe donne la taille stockée, le rendu voit l'image tournée.
  let largeur = s.width, hauteur = s.height;
  let rot = 0;
  try {
    rot = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream_side_data=rotation',
      '-of', 'json', video], { encoding: 'utf8' })).streams?.[0]?.side_data_list?.find((d) => 'rotation' in d)?.rotation || 0;
  } catch { rot = 0; }
  if (rot && Math.abs(rot) % 180 === 90) [largeur, hauteur] = [hauteur, largeur];
  const info = { video, fps: FPS, fps_source: +cadence(s.avg_frame_rate || s.r_frame_rate).toFixed(3), largeur, hauteur, hdr,
    color_transfer: s.color_transfer ?? null, color_primaries: s.color_primaries ?? null, color_space: s.color_space ?? null };
  const infoP = path.join(w, 'info.json');
  ecrire(infoP, JSON.stringify(info, null, 2));

  say('Extraction du son…');
  const audio = path.join(w, 'audio.flac');
  const ex = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-y', '-i', video, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'flac', audio]);
  if (ex.status !== 0) fail(2, 'Lecture de la vidéo impossible (fichier abîmé ?).');
  const donnees = fs.readFileSync(audio);
  say(`Envoi du son au serveur (${(donnees.length / 1048576).toFixed(1).replace('.', ',')} Mo)…`);
  const r = await call('/transcriptions', { method: 'POST', body: donnees, timeout: 600,
    headers: { 'X-Filename': encodeURIComponent(path.basename(video)), 'Content-Type': 'application/octet-stream' } });
  fs.rmSync(audio, { force: true });
  if (r.status !== 202) fail(5, `ENVOI_REFUSÉ : ${err(r)}`);
  info.id = json(r.body).id;
  ecrire(infoP, JSON.stringify(info, null, 2));
  await cmdSuivre(w);
}

async function cmdSuivre(w) {
  if (!w || !fs.existsSync(path.join(w, 'info.json'))) fail(2, `DOSSIER_INTROUVABLE : ${w}`);
  w = path.resolve(w);
  const info = JSON.parse(lire(path.join(w, 'info.json')));
  const debut = Date.now(); let dernier = '', j;
  for (;;) {
    const r = await call(`/transcriptions/${info.id}`);
    if (r.status !== 200) fail(5, `ERREUR : ${err(r)}`);
    j = json(r.body);
    if (j.etape && j.etape !== dernier) { say(`… ${j.etape}`); dernier = j.etape; }
    if (j.etat === 'fini') break;
    if (j.etat === 'erreur') fail(5, `ERREUR_TRANSCRIPTION : ${j.message}`);
    if ((Date.now() - debut) / 1000 > 540) fail(10, `PAS_FINI : relance « couper.mjs suivre "${w}" »`);
    await new Promise((ok) => setTimeout(ok, SONDAGE_MS));
  }
  ecrire(path.join(w, 'draft.md'), nettoieDraft(j.draft));
  ecrire(path.join(w, 'words.json'), JSON.stringify(j.words));
  say(`PRÊT dossier=${w}`);
  say(`Lis ${path.join(w, 'draft.md')}, décide les coupes, écris ${path.join(w, 'cuts.json')}, puis lance : couper.mjs compiler "${w}"`);
}

// Le brouillon du serveur renvoie à son fichier de règles (regles-de-coupe.md), qui n'existe pas ici :
// les règles sont l'étape 3 du SKILL couper-silences.
function nettoieDraft(d) {
  return String(d)
    .replaceAll('trancher selon regles-de-coupe.md §1/§2/§8 : anaphore rhétorique = GARDER', "trancher selon les règles de l'étape 3 du SKILL couper-silences : répétition voulue = GARDER")
    .replaceAll(' Voir references/regles-de-coupe.md.', ' Règles : étape 3 du SKILL couper-silences.')
    .replace(/(references\/)?regles-de-coupe\.md( §[0-9/§]+)?/g, "les règles de l'étape 3 du SKILL couper-silences");
}

// La sortie du compilateur du serveur, nettoyée :
// - sans les lignes « -> /var/lib/montage/... » (chemins du serveur) ni les renvois « (§8) » ;
// - sans son alerte « % de la durée source coupée » : elle compte aussi les blancs coupés automatiquement et le silence
//   avant la première phrase, donc elle sonnait sur une vidéo sans aucune reprise. Remplacée par la part de la parole
//   retirée par cuts.json (reprises, faux départs, début et fin), la seule qui signale un problème de prise.
function nettoieSortie(sortie, cuts, w) {
  let out = String(sortie || '').split('\n')
    .filter((l) => !/^\s*-> /.test(l) && !/de la durée source coupée|de la parole retirée par cuts\.json/.test(l))
    .map((l) => l.replace(/ \(§[0-9]+\)/g, '')).join('\n').trimEnd();
  const wf = path.join(w, 'words.json');
  if (fs.existsSync(wf) && (cuts.cuts || []).length) {
    const mots = JSON.parse(lire(wf)).words;
    const parle = mots.filter((m) => String(m.text).trim());
    if (parle.length) {
      const total = parle.at(-1).end - parle[0].start;
      let retire = 0;
      for (const c of cuts.cuts) {
        const a = Math.trunc(c[0]), b = Math.trunc(c.at(-1));
        if (a < 0 || b >= mots.length || b < a) continue;
        retire += mots[b].end - mots[a].start;
      }
      const pct = Math.round(100 * retire / total);
      if (total > 0 && pct > 20) out += `\n⚠ ${pct} % de la parole retirée par cuts.json (plus de 20 %) : vérifie que chaque coupe enlève un raté (reprise, faux départ) et pas du propos.`;
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ fin de la vidéo
// Marge de fin sûre (2026-12-06, « Chaque matin... ») : la coupe automatique du serveur s'arrête juste après le dernier
// mot gardé (0,15 s), ce qui mangeait la fin du dernier mot ou du CTA ; le monteur rallongeait de 0,3 s à la main.
// La marge (secondes après la fin du dernier mot gardé) : « fin_marge » de cuts.json, sinon le réglage du client
// (« couper_fin_marge_s » de studio/clients/<client>.json), sinon 0 : rien ne change (Romain).
// La fin gardée ne dépasse jamais la vidéo ni l'attaque du mot suivant (un mot coupé par cuts.json reste coupé).
const MARGE_DEBUT = 0.15;          // une prise : avant le premier mot gardé
const MARGE_FIN_UNE_PRISE = 0.45;  // une prise : après le dernier mot gardé (sauf « fin_marge » de cuts.json)
const SR = 48000;
function idClient() {
  if (process.env.STUDIO_CLIENT) return process.env.STUDIO_CLIENT;
  const c = json(fs.existsSync(path.join(HOME_DIR, 'client.json')) ? lire(path.join(HOME_DIR, 'client.json')) : '');
  return c?.id || '';
}
function reglageClient(cle) {
  const id = idClient();
  if (!/^[a-z0-9-]+$/.test(id)) return undefined;
  const f = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../studio/clients', `${id}.json`);
  return fs.existsSync(f) ? json(lire(f))?.[cle] : undefined;
}
function margeFin(cuts, defaut = null) {
  // une prise (defaut donné) : sa propre marge, le réglage du client ne vaut que pour la coupe du serveur
  const v = cuts.fin_marge ?? (defaut ?? reglageClient('couper_fin_marge_s') ?? 0);
  if (typeof v !== 'number' || !(v >= 0 && v <= 2)) fail(8, `COUPES_REFUSÉES : « fin_marge » = ${JSON.stringify(v)} : des secondes, de 0 à 2.`);
  return v;
}
const motsSource = (w) => { const j = JSON.parse(lire(path.join(w, 'words.json'))); return Array.isArray(j) ? j : j.words; };
// La vidéo d'origine : celle à côté du dossier (même nom sans « -montage »), sinon celle d'info.json.
function videoDe(w, info) {
  const nom = path.basename(w).replace(/-montage$/, ''), dir = path.dirname(w);
  const voisine = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => path.parse(f).name === nom && !f.endsWith('-montage')) : null;
  return voisine ? path.join(dir, voisine) : info.video;
}
function imagesVideo(w, info) {
  const v = videoDe(w, info);
  if (!v || !fs.existsSync(v)) return Infinity;
  const d = Number(execFileSync(tool('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', v], { encoding: 'utf8' }).trim());
  return d > 0 ? Math.floor(d * FPS + 1e-6) : Infinity;
}
// Dernière image source gardée (exclue) pour finir « marge » s après le mot n, bornée par la vidéo et le mot suivant.
function finSure(mots, n, marge, maxF) {
  let fin = mots[n].end + marge;
  const suivant = mots.slice(n + 1).find((m) => String(m.text).trim());
  if (suivant) fin = Math.min(fin, suivant.start - 0.02);
  return Math.min(maxF, Math.ceil(fin * FPS - 1e-6));
}

// Rallonge le dernier morceau compilé par le serveur jusqu'à la marge de fin (edl.json et filtre.txt de sa réponse).
// Rend les secondes ajoutées (0 : déjà assez de marge, ou rien à faire).
function poserMargeFin(j, w, info, marge) {
  const segs = j.edl?.segments || [], s = segs.at(-1);
  if (!marge || !s || !s.words?.length) return 0;
  const mots = motsSource(w), n = Math.trunc(s.words.at(-1));
  if (!mots[n]) return 0;
  const neuf = finSure(mots, n, marge, imagesVideo(w, info));
  const ajout = neuf - s.srcOutF;
  if (ajout <= 0) return 0;
  const k = s.i ?? segs.length - 1;
  let f = j.filtre, vu = 0;
  const etq = segs.length === 1 ? '' : `\\[vi${k}\\]`, etqa = segs.length === 1 ? '' : `\\[ai${k}\\]`;
  f = f.replace(new RegExp(`(${etq}[^;]*?trim=start_frame=\\d+:end_frame=)(\\d+)`), (_, a) => { vu++; return `${a}${neuf}`; });
  f = f.replace(new RegExp(`(${etqa}[^;]*?atrim=start_sample=(\\d+):end_sample=)(\\d+)([^;]*?afade=t=out:st=)([\\d.]+)`),
    (_, a, debut, __, b) => { vu++; return `${a}${neuf * SR / FPS}${b}${((neuf * SR / FPS - Number(debut)) / SR - 0.012).toFixed(6)}`; });
  if (vu !== 2) { say('MARGE_FIN_NON_POSÉE : sortie des coupes inattendue, fin laissée telle quelle.'); return 0; }
  j.filtre = f;
  s.srcOutF = neuf; s.srcOut = +(neuf / FPS).toFixed(6);
  s.outOutF += ajout; s.outOut = +(s.outOutF / FPS).toFixed(6);
  const st = j.edl.stats || (j.edl.stats = {});
  st.out_frames = s.outOutF; st.out_duration_s = +(s.outOutF / FPS).toFixed(3);
  return ajout / FPS;
}

// Une seule prise (2026-12-06, « Tes meilleures idées de contenu ») : toute la parole gardée d'un bloc, blancs compris,
// seulement le début (avant le premier mot gardé) et la fin (après le dernier) coupés. cuts.json :
// { "une_prise": true, "debut": n?, "fin": m? } (numéros de mots de draft.md ; défaut : premier et dernier mot dit).
// Mêmes fichiers que compiler, sans appel au serveur.
function cmdUnePrise(w, info, cuts) {
  if ((cuts.cuts || []).length) fail(8, 'COUPES_REFUSÉES : « une_prise » garde tout entre le début et la fin : pas de « cuts » en plus.');
  const mots = motsSource(w);
  const dits = mots.map((m, i) => (String(m.text).trim() ? i : -1)).filter((i) => i >= 0);
  if (!dits.length) fail(8, 'COUPES_REFUSÉES : aucun mot dit : vidéo sans parole (sans-parole).');
  const a = cuts.debut ?? dits[0], b = cuts.fin ?? dits.at(-1);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b >= mots.length || b < a) {
    fail(8, `COUPES_REFUSÉES : « debut » et « fin » = numéros de mots (0 à ${mots.length - 1}), debut avant fin.`);
  }
  const avant = mots.slice(0, a).reverse().find((m) => String(m.text).trim());
  const debutS = Math.max(0, mots[a].start - MARGE_DEBUT, avant ? avant.end + 0.02 : 0);
  const F0 = Math.floor(debutS * FPS + 1e-6);
  const F1 = finSure(mots, b, margeFin(cuts, MARGE_FIN_UNE_PRISE), imagesVideo(w, info));
  const N = F1 - F0;
  if (N < FPS * 0.3) fail(8, 'COUPES_REFUSÉES : un passage gardé doit faire au moins 0,3 s.');
  const d = (N / FPS).toFixed(6);
  ecrire(path.join(w, 'filtre.txt'), `[0:v]fps=${FPS}:round=near,trim=start_frame=${F0}:end_frame=${F1},setpts=PTS-STARTPTS[v];\n`
    + `[0:a]aresample=${SR},atrim=start_sample=${F0 * SR / FPS}:end_sample=${F1 * SR / FPS},asetpts=PTS-STARTPTS,`
    + `afade=t=in:st=0:d=0.012,afade=t=out:st=${(N / FPS - 0.012).toFixed(6)}:d=0.012[a]`);
  const seg = { i: 0, srcInF: F0, srcOutF: F1, outInF: 0, outOutF: N, srcIn: +(F0 / FPS).toFixed(6), srcOut: +(F1 / FPS).toFixed(6),
    outIn: 0, outOut: +d, words: [a, b], contiguous_prev: false };
  ecrire(path.join(w, 'edl.json'), JSON.stringify({ fps: FPS, segments: [seg], joints_out_s: [], une_prise: true, stats: { segments: 1,
    kept_words: b - a + 1, total_words: mots.length, out_frames: N, out_duration_s: +(N / FPS).toFixed(3), warnings: [] } }, null, 2));
  const t0 = F0 / FPS, r3 = (x) => +x.toFixed(3);
  const garde = mots.slice(a, b + 1).map((m) => ({ text: m.text, start: r3(m.start - t0), end: r3(m.end - t0), logprob: m.logprob ?? 0 }));
  const texte = garde.map((m) => m.text).filter((x) => String(x).trim()).join(' ');
  ecrire(path.join(w, 'words.cut.json'), JSON.stringify({ language: null, text: texte, words: garde }));
  if (info.fps !== FPS) { info.fps_source = info.fps_source ?? info.fps; info.fps = FPS; ecrire(path.join(w, 'info.json'), JSON.stringify(info, null, 2)); }
  const sortie = `${texte}\n\nUNE PRISE : mots ${a} à ${b} gardés d'un bloc, blancs compris ; seulement le début et la fin coupés.`;
  ecrire(path.join(w, 'discours.txt'), sortie);
  say(sortie);
  say('');
  say(`COMPILÉ : 1 morceau, ${(N / FPS).toFixed(3)} s gardées (une prise). Rends la main au monteur : "${w}"`);
}

async function cmdCompiler(w, rythme = 'serre') {
  if (!w || !fs.existsSync(path.join(w, 'info.json'))) fail(2, `DOSSIER_INTROUVABLE : ${w}`);
  w = path.resolve(w);
  const info = JSON.parse(lire(path.join(w, 'info.json')));
  const cutsP = path.join(w, 'cuts.json');
  if (!fs.existsSync(cutsP)) fail(2, `cuts.json manquant dans ${w}`);
  const cuts = JSON.parse(lire(cutsP));
  if (cuts.une_prise) return cmdUnePrise(w, info, cuts);
  const marge = margeFin(cuts);
  // fps : toujours 30 (une ancienne info.json à 60 i/s se recompile à 30, base du monteur)
  const corps = { cuts: cuts.cuts || [], holds: (cuts.holds || []).filter(Boolean), fps: FPS, rythme };
  if (cuts.force) corps.force = true;
  const r = await call(`/transcriptions/${info.id}/coupes`, { method: 'POST', body: JSON.stringify(corps), headers: { 'Content-Type': 'application/json' } });
  const j = json(r.body);
  if (r.status === 422) { say(j?.sortie ?? ''); fail(8, 'COUPES_REFUSÉES : corrige cuts.json (un passage gardé doit faire au moins 0,3 s) et relance.'); }
  if (r.status !== 200) fail(5, `ERREUR : ${err(r)}`);
  if (info.fps !== FPS) { info.fps_source = info.fps_source ?? info.fps; info.fps = FPS; ecrire(path.join(w, 'info.json'), JSON.stringify(info, null, 2)); }
  const ajout = poserMargeFin(j, w, info, marge);
  ecrire(path.join(w, 'edl.json'), JSON.stringify(j.edl, null, 2));
  ecrire(path.join(w, 'words.cut.json'), JSON.stringify(j.words_cut));
  ecrire(path.join(w, 'filtre.txt'), j.filtre);
  const sortie = nettoieSortie(j.sortie, cuts, w);
  ecrire(path.join(w, 'discours.txt'), sortie);
  say(sortie);
  say('');
  if (ajout > 0) say(`Fin : ${ajout.toFixed(2).replace('.', ',')} s gardées en plus après le dernier mot (marge de fin ${marge.toString().replace('.', ',')} s).`);
  say(`COMPILÉ : ${j.edl.stats.segments} morceaux, ${j.edl.stats.out_duration_s} s gardées (rythme ${rythme}). Relis chaque jointure « // », puis rends la main au monteur : "${w}"`);
}

// Vidéo sans parole (démo muette, reel sur musique) : le serveur ne sait rien transcrire. On garde toute la vidéo,
// sans coupe, à 30 i/s, avec son son d'origine (ou un silence s'il n'y en a pas) : mêmes fichiers que compiler, pour
// que les autres briques et le rendu travaillent pareil (aucun mot : pas de sous-titres ni de zooms sur des mots).
async function cmdSansParole(video) {
  if (!video || !fs.existsSync(video)) fail(2, `VIDÉO_INTROUVABLE : ${video}`);
  video = path.resolve(video);
  const ffprobe = tool('ffprobe');
  const w = workDir(video);
  fs.mkdirSync(w, { recursive: true });
  const sonde = (args) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', ...args, '-of', 'json', video], { encoding: 'utf8' }));
  const v = sonde(['-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration,color_transfer,color_primaries,color_space:format=duration']);
  const s = v.streams[0];
  const duree = +(s.duration || v.format.duration);
  const avecSon = sonde(['-select_streams', 'a', '-show_entries', 'stream=index']).streams.length > 0;
  const N = Math.floor(duree * FPS + 1e-6);
  const info = { video, fps: FPS, largeur: s.width, hauteur: s.height, hdr: ['smpte2084', 'arib-std-b67'].includes(s.color_transfer),
    color_transfer: s.color_transfer ?? null, color_primaries: s.color_primaries ?? null, color_space: s.color_space ?? null, sans_parole: true };
  ecrire(path.join(w, 'info.json'), JSON.stringify(info, null, 2));
  const d = (N / FPS).toFixed(6);
  ecrire(path.join(w, 'filtre.txt'), `[0:v]fps=${FPS}:round=near,trim=end_frame=${N},setpts=PTS-STARTPTS[v];\n`
    + (avecSon ? `[0:a]aresample=48000,atrim=end=${d},apad=whole_dur=${d},asetpts=PTS-STARTPTS[a]`
      : `anullsrc=r=48000:cl=mono,atrim=end=${d}[a]`));
  const seg = { i: 0, srcInF: 0, srcOutF: N, outInF: 0, outOutF: N, srcIn: 0, srcOut: N / FPS, outIn: 0, outOut: N / FPS, words: [], contiguous_prev: false };
  ecrire(path.join(w, 'edl.json'), JSON.stringify({ fps: FPS, segments: [seg], joints_out_s: [], stats: { segments: 1, kept_words: 0, total_words: 0, out_frames: N, out_duration_s: +(N / FPS).toFixed(3), warnings: [] } }, null, 2));
  ecrire(path.join(w, 'words.cut.json'), JSON.stringify({ language: null, text: '', words: [] }));
  ecrire(path.join(w, 'cuts.json'), JSON.stringify({ cuts: [] }));
  say(`PRÊT_SANS_PAROLE dossier=${w} : ${N} images (${(N / FPS).toFixed(1)} s) gardées sans coupe, ${avecSon ? 'son d\'origine gardé' : 'pas de son (silence)'}.`);
}

// Plusieurs rushs face caméra en une vidéo (vlog tourné en plusieurs prises). Le montage se fait ensuite sur elle comme
// sur une seule rush (transcrire, compiler...). Même format partout : concaténation sans réencodage (l'image reste
// celle de l'appareil ; le rendu ne l'encode qu'une fois). Formats différents : refusé, sauf --reencoder (un encodage
// intermédiaire quasi sans perte, ProRes 422 HQ, dit à l'écran).
function formatRush(ffprobe, f) {
  const j = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries',
    'stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,sample_rate,channels,color_transfer:stream_side_data=rotation:format=duration',
    '-of', 'json', f], { encoding: 'utf8' }));
  const v = j.streams.find((x) => x.codec_type === 'video'), a = j.streams.find((x) => x.codec_type === 'audio');
  if (!v) fail(2, `RUSH_SANS_IMAGE : ${f}`);
  if (!a) fail(2, `RUSH_SANS_SON : ${f} (une face caméra a sa voix)`);
  const rot = v.side_data_list?.find((d) => 'rotation' in d)?.rotation || 0;
  return { cle: [v.codec_name, v.width, v.height, v.pix_fmt, v.r_frame_rate, rot, v.color_transfer ?? '', a.codec_name, a.sample_rate, a.channels].join('|'),
    largeur: Math.abs(rot) % 180 === 90 ? v.height : v.width, hauteur: Math.abs(rot) % 180 === 90 ? v.width : v.height,
    duree: +j.format.duration };
}

async function cmdAssembler(args) {
  const reenc = args.includes('--reencoder');
  const [sortie, ...rushs] = args.filter((x) => x !== '--reencoder');
  if (!sortie || rushs.length < 2) fail(1, 'Usage : couper.mjs assembler <sortie> <rush1> <rush2> [...] [--reencoder]');
  for (const r of rushs) if (!fs.existsSync(r)) fail(2, `VIDÉO_INTROUVABLE : ${r}`);
  const out = path.resolve(sortie);
  if (rushs.some((r) => path.resolve(r) === out)) fail(2, `SORTIE_INVALIDE : ${out} est un des rushs`);
  // Le studio tient pour rush original toute vidéo de face/ sans « -monte » ni « -coupe » dans son nom : la vidéo
  // assemblée porte « -coupe » (« <slug>-coupe-assemble.mov »), sinon elle serait prise pour un rush de plus.
  if (!path.basename(out).includes('-coupe')) fail(2, `SORTIE_INVALIDE : ${path.basename(out)} : le nom doit contenir « -coupe » (ex. <slug>-coupe-assemble.mov), sinon le studio la prend pour un rush.`);
  const ffmpeg = tool('ffmpeg'), ffprobe = tool('ffprobe');
  const fm = rushs.map((r) => formatRush(ffprobe, r));
  const pareil = fm.every((f) => f.cle === fm[0].cle);
  if (!pareil && !reenc) {
    fail(9, `ASSEMBLAGE_FORMATS_DIFFERENTS : ${rushs.map((r, i) => `${path.basename(r)} (${fm[i].largeur}x${fm[i].hauteur})`).join(', ')} `
      + "n'ont pas le même format : relance avec --reencoder (un encodage intermédiaire quasi sans perte).");
  }
  const tmp = `${out}.partiel${path.extname(out) || '.mov'}`;
  fs.rmSync(tmp, { force: true });
  let r;
  if (pareil) {
    const liste = `${out}.liste.txt`;
    ecrire(liste, rushs.map((x) => `file '${path.resolve(x).replace(/'/g, "'\\''")}'`).join('\n') + '\n');
    r = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', liste,
      '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-movflags', '+faststart', tmp], { encoding: 'utf8' });
    fs.rmSync(liste, { force: true });
  } else {
    const { largeur: L, hauteur: H } = fm[0];
    const ent = rushs.flatMap((x) => ['-i', x]);
    const g = rushs.map((_, i) => `[${i}:v:0]scale=${L}:${H}:force_original_aspect_ratio=increase,crop=${L}:${H},setsar=1,fps=${FPS},format=yuv422p10le[v${i}];`
      + `[${i}:a:0]aresample=48000,aformat=channel_layouts=stereo[a${i}]`).join(';')
      + `;${rushs.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${rushs.length}:v=1:a=1[v][a]`;
    say(`Formats différents : je les remets au format du premier rush (${L}x${H}, ${FPS} i/s), un encodage quasi sans perte.`);
    r = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-y', ...ent, '-filter_complex', g, '-map', '[v]', '-map', '[a]',
      '-c:v', 'prores_ks', '-profile:v', '3', '-c:a', 'pcm_s16le', tmp], { encoding: 'utf8' });
  }
  if (r.status !== 0 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); fail(7, `ASSEMBLAGE_RATÉ : ${(r.stderr || '').trim().slice(-400)}`); }
  const total = fm.reduce((a, f) => a + f.duree, 0), d = formatRush(ffprobe, tmp).duree;
  if (Math.abs(d - total) > 0.5 * rushs.length) { fs.rmSync(tmp, { force: true }); fail(7, `ASSEMBLAGE_RATÉ : ${d.toFixed(1)} s pour ${total.toFixed(1)} s de rushs.`); }
  fs.renameSync(tmp, out);
  say(`PRÊT_ASSEMBLÉ video=${out} : ${rushs.length} rushs, ${d.toFixed(1)} s, ${pareil ? 'sans réencodage' : 'réencodé en ProRes 422 HQ'}. Transcris maintenant cette vidéo.`);
}

const [commande, a1, a2] = process.argv.slice(2);
switch (commande) {
  case 'code': await cmdCode(a1); break;
  case 'transcrire': await cmdTranscrire(a1); break;
  case 'suivre': await cmdSuivre(a1); break;
  case 'compiler': await cmdCompiler(a1, a2 || 'serre'); break;
  case 'sans-parole': await cmdSansParole(a1); break;
  case 'assembler': await cmdAssembler(process.argv.slice(3)); break;
  default: say('Usage : couper.mjs code <code> | transcrire <vidéo> | suivre <dossier> | compiler <dossier> [rythme] | sans-parole <vidéo> | assembler <sortie> <rush1> <rush2> [...]'); process.exit(1);
}
