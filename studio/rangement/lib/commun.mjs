// Outils communs du rangement des rushs (lot 4 du studio) : config, JSON atomique, dates de Zurich, ffprobe,
// types de fichiers, verrou. Aucune clé, aucune donnée de Romain ici (dépôt public).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

export const VIDEOS = new Set(['.mov', '.mp4', '.m4v', '.hevc']);
export const PHOTOS = new Set(['.jpg', '.jpeg', '.heic', '.heif', '.png', '.dng']);
// Fichiers pas encore arrivés en entier (téléchargement ou transfert en cours).
export const PARTIELS = new Set(['.download', '.crdownload', '.part', '.partial', '.tmp']);

import { chargerClient } from '../../serveur/client.mjs';
import { genreDe } from './reconnaitre.mjs';

// Le client du studio (STUDIO_CLIENT, défaut romain) : racine d'installation et dossier de config Claude.
const CLIENT = chargerClient({ maison: os.homedir() });
// Réglages du rangement par plan : ceux du fichier du client, et pour un essai ceux de RANGEMENT_REGLAGES (voir lireConfig).
const RANGEMENT = (() => {
  let essai = {};
  try { essai = process.env.RANGEMENT_REGLAGES ? JSON.parse(process.env.RANGEMENT_REGLAGES) : {}; } catch { essai = {}; }
  return { ...(CLIENT.rangement || {}), ...(essai && typeof essai === 'object' ? essai : {}) };
})();
export const STUDIO_HOME = process.env.STUDIO_HOME ? deplierTot(process.env.STUDIO_HOME) : path.join(CLIENT.racineAbs, 'studio');

function deplierTot(p) {
  return p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : path.resolve(p);
}

export function deplier(p) {
  if (p == null) return p;
  p = String(p);
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return path.resolve(p);
}

export function lireJson(p, defaut = undefined) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); }
  catch (e) { if (defaut !== undefined) return defaut; throw e; }
}

// Écriture atomique : fichier temporaire dans le même dossier puis rename (contrat, en-tête).
export function ecrireJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = path.join(path.dirname(p), `.${path.basename(p)}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n');
  fs.renameSync(tmp, p);
}

// Un modèle fixé par le fichier du client (null s'il n'en fixe pas).
function modeleClient(cle) {
  const v = CLIENT.claude?.[cle];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export function lireConfig(fichier) {
  const p = deplier(fichier || path.join(STUDIO_HOME, 'studio.config.json'));
  const c = lireJson(p);
  return {
    fichier: p,
    home: path.dirname(p),
    depot: deplier(c.depot_hoc),
    media: deplier(c.media || '~/Contenu'),
    // La Galerie (lot 15) : à côté du dossier média sauf réglage contraire (`galerie`).
    galerie: c.galerie ? deplier(c.galerie) : path.join(path.dirname(deplier(c.media || '~/Contenu')), 'Galerie'),
    arrivees: deplier(c.arrivees || '~/Downloads'),
    disque: c.disque_externe ? deplier(c.disque_externe) : null,
    skills: deplier(c.skills || path.join(CLIENT.dossierClaude, 'skills')),
    // Le regard sur les vignettes prend claude.modele_rangement (contrat section 11) : celui de la config s'il est
    // fixé, sinon celui du fichier du client (clients/<id>.json, « claude »), sinon sonnet (absent) ou rien (null).
    claude: { binaire: c.claude?.binaire || 'claude', modele: c.claude?.modele || modeleClient('modele') || null,
      modeleRangement: c.claude?.modele_rangement || modeleClient('modele_rangement')
        || (c.claude?.modele_rangement === undefined ? 'sonnet' : null) },
    simulation: process.env.STUDIO_SIMULATION === '1' || c.publication?.simulation === true,
    // Le format écran partagé (studio de Yoan, contrat 5.2) : réglé dans le fichier du client, faux chez Romain.
    ecranPartage: CLIENT.ecran_partage === true,
    // La reconnaissance des face caméra du rangement par plan (studio de Yoan, 29-30/11/2026) : ecoute_s = n'écouter que
    // le début d'une vidéo longue ; couverture = reconnaître aussi une prise improvisée par la part du texte entendue
    // (voir reconnaitreFace) ; indices = tenir compte de ce que le client a dit dans son plan, des morceaux courts et du
    // reel tourné juste avant ou après, et demander dans le doute. Retirés des fichiers des clients le 07/12/2026 : avec
    // la Galerie d'abord (Yoan et Romain), le rangement par plan (ranger.mjs --tournage) ne tourne plus ; sans eux, comme
    // avant. Le mode reste dans le code, posé pour un essai par RANGEMENT_REGLAGES (JSON, mêmes clés).
    ecouteS: Number(RANGEMENT.ecoute_s) > 0 ? Number(RANGEMENT.ecoute_s) : null,
    couverture: RANGEMENT.couverture === true,
    indices: RANGEMENT.indices === true,
    // reutiliserBrolls (studio de Yoan, 30/11/2026) : un b-roll de la Galerie que le client choisit lui-même peut servir
    // à plusieurs vidéos, même pas encore postées ou trop récentes ; les propositions gardent leur préférence pour un plan
    // neuf. Faux (témoin) : la règle des 3 vidéos bloque comme avant.
    reutiliserBrolls: CLIENT.reutiliser_brolls === true,
    // regle3Videos (06/12/2026) : la règle des 3 vidéos, vraie par défaut (témoin) ; fausse chez Yoan (06/12) et Romain (07/12), aucun plan écarté.
    regle3Videos: CLIENT.regle_3_videos !== false,
    // galerieSons (studio de Yoan, 30/11/2026) : la Galerie garde aussi des sons (bruitages et musiques) pour le montage.
    // Faux chez Romain : un fichier audio y est refusé comme avant.
    galerieSons: CLIENT.galerie_sons === true,
    // galerieDAbord (studio de Yoan, 30/11/2026) : tout ce qui arrive entre dans la Galerie, le client choisit lui-même
    // les fichiers de chaque vidéo ; types de la Galerie lus dans le fichier du client. Faux chez Romain : comme avant.
    galerieDAbord: c.galerie_d_abord !== false && CLIENT.galerie_d_abord === true,
    typesGalerie: Array.isArray(CLIENT.galerie_types) ? CLIENT.galerie_types : null,
    // Galerie de Romain (01/12/2026, « galerie_analyse ») : ecoute_ajout faux = une vidéo ajoutée à la main n'est pas écoutée
    // (transcription payante, imports de milliers de rushs) ; sa description dit si c'est une face caméra. Ce qui arrive pendant
    // un tournage, ou qu'il range lui-même dans une vidéo, s'écoute toujours.
    ecouteAjout: CLIENT.galerie_analyse?.ecoute_ajout !== false,
    typeParDescription: CLIENT.galerie_analyse?.type_par_description === true,
    // Les types de la Galerie décrits par une session (06/12/2026, « galerie_decrire ») : b-roll et photo par défaut
    // (Romain) ; Yoan y ajoute ecran (l'écran de son Mac).
    decrireGalerie: Array.isArray(CLIENT.galerie_decrire) ? CLIENT.galerie_decrire : null,
    retardH: Number(CLIENT.rangement?.retard_h) > 0 ? Number(CLIENT.rangement.retard_h) : null,
    // La Corbeille du Mac (fin de montage, Galerie d'abord) : réglable pour un bac à sable.
    corbeille: deplier(c.corbeille || '~/.Trash'),
    // Le client (Galerie en ligne, 19/12/2026 : son réglage « stockage », lu par stockageDe de lib/r2.mjs).
    client: CLIENT,
    brut: c,
  };
}

// Dates : ISO 8601 au fuseau de Zurich (contrat, en-tête).
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function partsZurich(d) {
  const o = {};
  for (const { type, value } of FMT.formatToParts(d)) o[type] = value;
  return o;
}
export function isoZurich(d = new Date()) {
  const o = partsZurich(d);
  const local = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute, +o.second);
  const off = Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const s = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}:${o.second}${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
export function horodatageZurich(d) {   // AAAAMMJJ-HHMMSS (clip_id)
  const o = partsZurich(d);
  return `${o.year}${o.month}${o.day}-${o.hour}${o.minute}${o.second}`;
}
// « 2026-11-16T14:30:12+0100 » (iPhone) ou « 2026-11-16T13:30:12.000000Z » (creation_time) -> Date
export function lireDate(s) {
  if (!s) return null;
  const t = String(s).trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(' ', 'T');
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

export function clipId(date) {
  const lettres = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let r = '';
  for (const b of crypto.randomBytes(4)) r += lettres[b % lettres.length];
  return `${horodatageZurich(date)}-${r}`;
}

export function outil(nom) {
  for (const p of [process.env[`MONTAGE_${nom.toUpperCase()}`], `/opt/homebrew/bin/${nom}`, `/usr/local/bin/${nom}`]) {
    if (p && fs.existsSync(p)) return p;
  }
  const w = spawnSync('which', [nom], { encoding: 'utf8' });
  if (w.status === 0 && w.stdout.trim()) return w.stdout.trim();
  throw new Error(`OUTIL_MANQUANT ${nom}`);
}

// Lance un programme et attend sa fin par son PID (jamais par un motif de commande). Le groupe de processus est tué
// au dépassement du délai.
export function lancer(cmd, args, { cwd, entree, delaiS = 600, env } = {}) {
  return new Promise((ok) => {
    const p = spawn(cmd, args, { cwd, env: env || process.env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '', fini = false;
    const minuteur = setTimeout(() => { if (!fini) { try { process.kill(-p.pid, 'SIGKILL'); } catch {} } }, delaiS * 1000);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { fini = true; clearTimeout(minuteur); ok({ code: -1, out, err: err + String(e.message) }); });
    p.on('close', (code, signal) => { fini = true; clearTimeout(minuteur); ok({ code: code ?? (signal ? 128 : -1), out, err }); });
    p.stdin.on('error', () => {});
    if (entree != null) p.stdin.end(entree); else p.stdin.end();
  });
}

// Métadonnées d'une vidéo : date de prise (com.apple.quicktime.creationdate d'abord), durée, orientation, son.
export function sonder(fichier) {
  const r = spawnSync(outil('ffprobe'), ['-v', 'error', '-show_entries',
    'format=duration:format_tags:stream=codec_type,width,height:stream_tags=creation_time:stream_side_data=rotation',
    '-of', 'json', fichier], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  let j;
  try { j = JSON.parse(r.stdout); } catch { return null; }
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  if (!v || !v.width) return null;
  const tags = j.format?.tags || {};
  const date = lireDate(tags['com.apple.quicktime.creationdate'])
    || lireDate(tags.creation_time) || lireDate(v.tags?.creation_time);
  const rot = Number((v.side_data_list || []).find((d) => 'rotation' in d)?.rotation || 0);
  let [l, h] = [v.width, v.height];
  if (Math.abs(rot) % 180 === 90) [l, h] = [h, l];
  const duree = Number(j.format?.duration || 0);
  return {
    date, source_date: tags['com.apple.quicktime.creationdate'] ? 'creationdate' : (date ? 'creation_time' : null),
    duree_s: Math.round(duree * 10) / 10, duree,
    orientation: h > l ? 'portrait' : (h === l ? 'carre' : 'paysage'),
    son: (j.streams || []).some((s) => s.codec_type === 'audio'),
    // Taille de l'image (après rotation) et l'appareil qui l'a filmée (« Apple iPhone 14 Pro ») : un enregistrement
    // d'écran de l'iPhone n'a pas d'appareil et a la forme de l'écran (Galerie, 06/12/2026).
    largeur: l, hauteur: h,
    appareil: [tags['com.apple.quicktime.make'], tags['com.apple.quicktime.model']].filter(Boolean).join(' ') || null,
  };
}

export function typeFichier(nom) {
  const ext = path.extname(nom).toLowerCase();
  if (VIDEOS.has(ext)) return 'video';
  if (PHOTOS.has(ext)) return 'photo';
  if (PARTIELS.has(ext)) return 'partiel';
  return null;
}

export function sha256(fichier) {
  return new Promise((ok, ko) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(fichier).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', ko);
  });
}

// Déplace un fichier ; d'un disque à l'autre : copie, vérification (taille), puis suppression de l'original.
export function deplacer(de, vers) {
  fs.mkdirSync(path.dirname(vers), { recursive: true });
  if (fs.existsSync(vers)) throw new Error(`destination déjà prise : ${vers}`);
  try { fs.renameSync(de, vers); }
  catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.copyFileSync(de, vers, fs.constants.COPYFILE_EXCL);
    if (fs.statSync(de).size !== fs.statSync(vers).size) { fs.rmSync(vers, { force: true }); throw new Error('copie incomplète'); }
    fs.unlinkSync(de);
  }
}

// Nom libre dans un dossier : IMG_1.MOV, sinon IMG_1-2.MOV, IMG_1-3.MOV...
export function nomLibre(dossier, nom) {
  const { name, ext } = path.parse(nom);
  let n = 1, c = nom;
  while (fs.existsSync(path.join(dossier, c)) || estLien(path.join(dossier, c))) c = `${name}-${++n}${ext}`;
  return c;
}
export function estLien(p) { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } }

// Verrou : un seul rangement ou archivage à la fois sur un même dossier média.
export function prendreVerrou(media) {
  fs.mkdirSync(media, { recursive: true });
  const p = path.join(media, '.rangement.lock');
  for (let essai = 0; essai < 2; essai++) {
    try {
      const fd = fs.openSync(p, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      const liberer = () => { try { if (fs.readFileSync(p, 'utf8') === String(process.pid)) fs.unlinkSync(p); } catch {} };
      process.on('exit', liberer);
      return liberer;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const pid = Number(fs.readFileSync(p, 'utf8'));
      let vivant = false;
      try { process.kill(pid, 0); vivant = true; } catch (k) { vivant = k.code === 'EPERM'; }
      if (vivant) return null;
      fs.rmSync(p, { force: true });
    }
  }
  return null;
}

// Un rangement tient-il le verrou en ce moment (processus vivant) ? Un verrou laissé par un processus mort ne compte pas.
export function verrouPris(media) {
  let pid;
  try { pid = Number(fs.readFileSync(path.join(media, '.rangement.lock'), 'utf8')); } catch { return false; }
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (k) { return k.code === 'EPERM'; }
}

export const SLUG = /^[a-z0-9-]{3,60}$/;

// ---------- Un contenu dont toutes les prises ont été sautées (2026-12-03) ----------
// Yoan avait mis un reel dans un plan, n'en a tourné aucune prise (« Je ne la fais pas » sur chacune) et a validé la fin
// du tournage : le contenu passait « tourné, à choisir ». Une fois la fin du plan validée, un contenu dont toutes les
// prises qui font sa vidéo sont sautées (voir `principales` plus bas) n'a pas été tourné : il ne fait plus partie de ce tournage (ni stade
// « à tourner », ni fichiers attendus) et peut entrer dans un prochain plan. Une prise sautée parce qu'un autre plan du
// même tournage la remplace (« c'est le même plan que la prise N ») compte comme faite. Tant que le plan est en cours,
// rien ne change. `suivi` : STUDIO_HOME/tournages/<id>.json, écrit par le serveur, jamais par le modèle.
const PRISES_A_FILMER = new Set(['face', 'b-roll', 'photo']);
export function contenusSautes(t, suivi) {
  const r = new Set();
  if (!suivi?.valide_le || !Array.isArray(t?.contenus)) return r;
  const sautees = new Set(Array.isArray(suivi.sautees) ? suivi.sautees.filter(Number.isInteger) : []);
  if (!sautees.size) return r;
  const memes = suivi.memes && typeof suivi.memes === 'object' ? suivi.memes : {};
  const remplacee = (n) => Number.isInteger(memes[n]) && !sautees.has(memes[n]);
  for (const slug of t.contenus) {
    const prises = (t.prises || []).filter((p) => PRISES_A_FILMER.has(p.type) && !p.deja_en_bibliotheque && !p.en_galerie
      && (p.contenus || []).some((c) => c?.slug === slug));
    // Ce qui fait la vidéo (19/12/2026) : sa prise face caméra s'il en a une ; sinon les prises filmées pour lui seul ;
    // sinon toutes. Un b-roll partagé avec un autre contenu et tourné pour lui ne rend pas tourné un reel dont la face
    // caméra a été sautée (« Mets l'IA... », tournage 2026-12-15-1541 : prise 12 sautée, b-roll commun 10 coché).
    const faces = prises.filter((p) => p.type === 'face');
    const propres = prises.filter((p) => (p.contenus || []).filter((c) => c?.slug).length === 1);
    const principales = faces.length ? faces : propres.length ? propres : prises;
    if (principales.length && principales.every((p) => sautees.has(p.n) && !remplacee(p.n))) r.add(slug);
  }
  return r;
}

// Le suivi d'un plan tel que le serveur l'écrit (null s'il n'y en a pas).
export function suiviDuPlan(config, t) {
  const id = t?.id || String(t?.fichier || '').replace(/\.json$/, '');
  return config?.home && id ? lireJson(path.join(config.home, 'tournages', `${id}.json`), null) : null;
}

// Les contenus qui font vraiment partie d'un plan : ceux du plan, moins ceux dont toutes les prises ont été sautées.
export function contenusDuPlan(config, t, suivi = suiviDuPlan(config, t)) {
  const sautes = contenusSautes(t, suivi);
  return (t?.contenus || []).filter((s) => !sautes.has(s));
}

export function dansLePlan(config, t, slug) {
  return (t?.contenus || []).includes(slug) && contenusDuPlan(config, t).includes(slug);
}

// ---------- Ce qui compte comme arrivée d'un tournage (lot 12) ----------
// Le dossier d'arrivée est le dossier Téléchargements de Romain (AirDrop y dépose ses fichiers) : il y a
// aussi tout le reste de sa vie. Ne compte, et ne sera jamais déplacé, que ce qui ressemble à un envoi de
// son téléphone : une vidéo (MOV, MP4) ou une photo (HEIC, JPG) arrivée après la création du plan, qui
// n'est ni un dossier, ni un lien, ni un fichier caché, ni un téléchargement venu d'internet (macOS note
// la page d'origine de ceux-là ; un AirDrop n'en a pas). Les autres fichiers ne sont jamais touchés.
export const ARRIVEES_VIDEOS = new Set(['.mov', '.mp4']);
export const ARRIVEES_PHOTOS = new Set(['.heic', '.heif', '.jpg', '.jpeg']);
// Un mémo vocal (2026-11-20) : la voix d'un reel en plans filmés avec sa voix, enregistrée avec Dictaphone. Compté
// seulement quand le plan attend une voix (option audio, voir voixAttendues) : sinon un fichier audio de ses
// Téléchargements n'est jamais lu, nommé ni déplacé.
export const ARRIVEES_AUDIOS = new Set(['.m4a', '.mp3', '.wav', '.aac']);

// Les attributs étendus d'un fichier (noms seulement), et la quarantaine que macOS pose à la réception.
function attributs(chemin) {
  if (process.platform !== 'darwin') return new Set();
  const r = spawnSync('/usr/bin/xattr', [chemin], { encoding: 'utf8' });
  return new Set(r.status === 0 ? (r.stdout || '').split('\n').filter(Boolean) : []);
}

export function venuDInternet(chemin) {
  return attributs(chemin).has('com.apple.metadata:kMDItemWhereFroms');
}

// « 0081;6afca6b7;sharingd;<uuid> » : drapeaux, instant de réception (secondes, en hexadécimal), qui l'a posée.
export function quarantaine(chemin) {
  const r = spawnSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', chemin], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const [drapeaux, hex, agent] = String(r.stdout || '').trim().split(';');
  const s = parseInt(hex, 16);
  return { drapeaux: drapeaux || '', quand: Number.isFinite(s) && s > 0 ? s * 1000 : null, agent: agent || '' };
}

// Une copie du Finder en cours : type « brok » dans com.apple.FinderInfo.
function copieFinderEnCours(chemin) {
  const r = spawnSync('/usr/bin/xattr', ['-px', 'com.apple.FinderInfo', chemin], { encoding: 'utf8' });
  return r.status === 0 && /^62\s*72\s*6F\s*6B/i.test(String(r.stdout || '').trim());
}

// Ce qu'un AirDrop fait vraiment sur macOS 15 (journal de sharingd relu le 2026-11-18, essai de Yoan) :
//  - au début, le fichier est créé tout de suite dans Téléchargements sous son NOM FINAL (IMG_7254.mov), vide,
//    et grossit pendant tout le transfert (plusieurs minutes pour une grosse vidéo), sans extension temporaire ;
//  - à la fin seulement, sharingd pose la quarantaine « 0081;<instant>;sharingd;… » puis remet au fichier les
//    dates de l'iPhone : création et modification redeviennent la date de prise de la vidéo (16 août pour une
//    vidéo filmée le 16 août), seule la date de changement (ctime) dit qu'il vient d'arriver.
// Donc : un fichier reçu par AirDrop est fini quand sa quarantaine « sharingd » est là, et il est arrivé à
// l'instant écrit dans cette quarantaine (pas à sa date de création). Sans cette quarantaine (copie par un
// autre moyen), un fichier qui a bougé il y a moins de ARRIVEES_CALME_S secondes (20 par défaut) est encore
// en train d'arriver.
export const CALME_S = () => Number(process.env.ARRIVEES_CALME_S ?? 20);

// ---------- Le dossier d'arrivée dans iCloud Drive (studio de Yoan, 03/12/2026) ----------
// Plus d'AirDrop chez Yoan : à la fin d'un tournage, il enregistre ses vidéos depuis l'iPhone dans Fichiers, dossier
// « Studio » d'iCloud Drive (réglage « arrivees » de son fichier client). Ce dossier ne sert qu'au studio : tout ce qui
// y est compte, quelle que soit sa date. Ce que fait iCloud sur macOS 15 (essais du 03/12/2026) :
//  - un fichier pas encore sur le Mac (évincé, ou annoncé par iCloud avant d'être téléchargé) est « sans données » :
//    drapeau SF_DATALESS (0x40000000) de stat, taille complète annoncée, aucun bloc ; toute lecture le ferait télécharger
//    en bloquant. Le drapeau tombe d'un coup quand le contenu est là (le contenu arrive en entier, jamais à moitié) ;
//  - les anciennes versions d'iCloud posaient à la place un fichier caché « .<nom>.icloud » ;
//  - les dates de création et de modification sont celles de l'iPhone (prise de vue), seule la date de changement dit
//    quand il est arrivé sur le Mac.
// Un fichier pas encore là n'est donc ni prêt, ni lu, ni déplacé : il est « en cours d'arrivée », et on le redemande à
// iCloud (redemanderICloud).
export const ICLOUD_RACINE = path.join(os.homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
const SF_DATALESS = 0x40000000;

// Le nom du dossier dans iCloud Drive (« Studio ») si le dossier y est, sinon null.
export function nomICloud(dossier) {
  const m = /\/Library\/Mobile Documents\/com~apple~CloudDocs\/(.+?)\/*$/.exec(String(dossier || ''));
  return m ? m[1] : null;
}
export const estICloud = (dossier) => /\/Library\/Mobile Documents\//.test(String(dossier || ''));

// Les fichiers sans données (pas encore sur le Mac) parmi des chemins : un seul appel à stat pour tous.
// ICLOUD_SANS_DONNEES (essais) : noms de fichiers à traiter comme pas encore là, séparés par des virgules.
export function sansDonnees(chemins) {
  const r = new Set();
  if (!chemins.length) return r;
  const faux = process.env.ICLOUD_SANS_DONNEES;
  if (faux != null) {
    const noms = new Set(faux.split(',').map((x) => x.trim()).filter(Boolean));
    for (const c of chemins) if (noms.has(path.basename(c))) r.add(c);
    return r;
  }
  if (process.platform !== 'darwin') return r;
  const x = spawnSync('/usr/bin/stat', ['-f', '%Xf', '--', ...chemins], { encoding: 'utf8' });
  const lignes = String(x.stdout || '').split('\n');
  // stat saute un fichier disparu entre-temps (message d'erreur à part) : on ne lit les drapeaux que s'il y a une ligne
  // par chemin, sinon un par un.
  if (lignes.filter(Boolean).length === chemins.length) {
    chemins.forEach((c, i) => { if (parseInt(lignes[i], 16) & SF_DATALESS) r.add(c); });
    return r;
  }
  for (const c of chemins) {
    const y = spawnSync('/usr/bin/stat', ['-f', '%Xf', '--', c], { encoding: 'utf8' });
    if (y.status === 0 && parseInt(String(y.stdout).trim(), 16) & SF_DATALESS) r.add(c);
  }
  return r;
}
export const estSansDonnees = (chemin) => sansDonnees([chemin]).has(chemin);

// Le nom réel derrière un fichier de substitution d'iCloud (« .IMG_1.mov.icloud » -> « IMG_1.mov »), sinon null.
export function nomDuSubstitut(nom) {
  const m = /^\.(.+)\.icloud$/.exec(String(nom || ''));
  return m && !m[1].startsWith('.') ? m[1] : null;
}

// Les arrivées pertinentes : [{ nom, chemin, type: 'video' | 'photo' | 'audio', taille, quand }], les fichiers encore en
// cours de réception (en_cours : même forme, taille du moment) et ceux à extension partielle (partiels : noms),
// pour pouvoir dire « attends que l'envoi soit fini ». Un fichier en cours n'est jamais compté comme reçu.
// audio : compter aussi les mémos vocaux (seulement quand le plan attend une voix, voir voixAttendues).
export function arriveesPertinentes(dossier, depuis, { maintenant = Date.now(), audio = false, media = null, sourcesConnues = null } = {}) {
  const r = { fichiers: [], partiels: [], en_cours: [], sorties: [] };
  if (!dossier || !fs.existsSync(dossier)) return r;
  // Dossier d'iCloud Drive : réservé au studio, tout ce qui y est compte (pas de date de départ).
  const icloud = estICloud(dossier);
  const seuil = icloud ? 0 : depuis instanceof Date ? depuis.getTime() : Number(depuis) || 0;
  const calme = CALME_S() * 1000;
  const noms = fs.readdirSync(dossier);
  // sorties : la sortie principale d'un tournage enregistré source par source (voir sourceEnregistreur), ni comptée,
  // ni rangée, ni dans la Galerie ; laissée où elle est. sourcesConnues (Galerie d'abord) : les noms des sources déjà
  // entrées dans la Galerie, pour reconnaître la sortie principale restée seule dans les Téléchargements.
  const sources = horodatagesSources([...noms, ...(sourcesConnues || [])], media);
  const candidats = [];
  for (const nom of noms) {
    // iCloud (ancienne façon) : « .IMG_1.mov.icloud » tient la place d'IMG_1.mov, pas encore sur le Mac.
    const substitut = icloud ? nomDuSubstitut(nom) : null;
    if (substitut && !noms.includes(substitut)) {
      const ext = path.extname(substitut).toLowerCase();
      const type = ARRIVEES_VIDEOS.has(ext) ? 'video' : ARRIVEES_PHOTOS.has(ext) ? 'photo' : audio && ARRIVEES_AUDIOS.has(ext) ? 'audio' : null;
      let st = null;
      try { st = fs.lstatSync(path.join(dossier, nom)); } catch { /* parti entre-temps */ }
      if (type && st?.isFile()) r.en_cours.push({ nom: substitut, chemin: path.join(dossier, substitut), substitut: path.join(dossier, nom), type, taille: 0, quand: st.ctimeMs, airdrop: false, icloud: 'absent' });
      continue;
    }
    if (nom.startsWith('.')) continue;
    const chemin = path.join(dossier, nom);
    let st;
    try { st = fs.lstatSync(chemin); } catch { continue; }
    if (st.isSymbolicLink() || st.isDirectory() || !st.isFile()) continue;
    const ext = path.extname(nom).toLowerCase();
    const type = ARRIVEES_VIDEOS.has(ext) ? 'video' : ARRIVEES_PHOTOS.has(ext) ? 'photo'
      : audio && ARRIVEES_AUDIOS.has(ext) ? 'audio' : null;
    const cree = Math.max(st.birthtimeMs || 0, st.mtimeMs || 0);
    // La date de changement est toujours au moins l'instant d'arrivée : en dessous du seuil, rien de neuf.
    if (Math.max(cree, st.ctimeMs || 0) < seuil) continue;
    if (estSortiePrincipale(nom, sources)) { r.sorties.push(nom); continue; }
    if (PARTIELS.has(ext)) { if (cree >= seuil) r.partiels.push(nom); continue; }
    if (!type) continue;
    const attrs = attributs(chemin);
    if (attrs.has('com.apple.metadata:kMDItemWhereFroms')) continue;   // téléchargé d'internet
    const q = attrs.has('com.apple.quarantine') ? quarantaine(chemin) : null;
    const airdrop = Boolean(q && /sharingd/i.test(q.agent));
    // iCloud : arrivé sur le Mac à sa date de changement (création et modification sont celles de l'iPhone).
    const quand = airdrop && q.quand ? q.quand : icloud ? Math.max(cree, st.ctimeMs || 0) : cree;
    if (quand < seuil) continue;
    const bouge = calme > 0 && maintenant - Math.max(st.mtimeMs || 0, st.ctimeMs || 0) < calme;
    const enCours = st.size === 0
      || attrs.has('com.apple.progress.fractionCompleted')
      || (attrs.has('com.apple.FinderInfo') && copieFinderEnCours(chemin))
      || (!airdrop && bouge);
    candidats.push({ x: { nom, chemin, type, taille: st.size, quand, airdrop }, enCours });
  }
  // iCloud : un fichier sans données (pas encore téléchargé sur le Mac) est en cours d'arrivée, quoi qu'il annonce.
  const absents = icloud ? sansDonnees(candidats.map((c) => c.x.chemin)) : new Set();
  for (const { x, enCours } of candidats) {
    if (absents.has(x.chemin)) r.en_cours.push({ ...x, icloud: 'absent' });
    else (enCours ? r.en_cours : r.fichiers).push(icloud ? { ...x, icloud: 'la' } : x);
  }
  r.fichiers.sort((a, b) => a.quand - b.quand || a.nom.localeCompare(b.nom));
  r.en_cours.sort((a, b) => a.nom.localeCompare(b.nom));
  return r;
}

// ---------- L'enregistrement d'écran d'un reel en écran partagé (studio de Yoan, 29/11/2026) ----------

// Le nom que l'enregistreur d'écran du Mac donne par défaut (« 2026-11-29 15-02-41.mp4 », aussi « _ » ou « T »
// entre le jour et l'heure). L'iPhone, lui, nomme « IMG_1234.MOV ».
export const NOM_ENREGISTREUR = /^\d{4}-\d{2}-\d{2}[ _T]\d{2}-\d{2}-\d{2}(\.\d+)?\.(mp4|mov)$/i;

// L'enregistreur avec une piste par source (studio de Yoan, 29/11/2026 : webcam du Mac et écran dans OBS) : un tournage
// donne trois fichiers au même horodatage, « 2026-11-23 14-30-05 cam.mov » (la webcam, en largeur, avec son),
// « 2026-11-23 14-30-05 screen.mov » (l'écran) et « 2026-11-23 14-30-05.mov » (la sortie principale, petite, qui
// mélange les deux : jamais rangée). Le suffixe est le nom de la source dans l'enregistreur (nomLibre peut ajouter -2).
const HORO = String.raw`\d{4}-\d{2}-\d{2}[ _T]\d{2}-\d{2}-\d{2}(?:\.\d+)?`;
const NOM_SOURCE = new RegExp(String.raw`^(${HORO})[ _-](cam|camera|webcam|screen|ecran|display)(?:-\d+)?\.(mp4|mov)$`, 'i');
const NOM_PRINCIPAL = new RegExp(String.raw`^(${HORO})\.(mp4|mov)$`, 'i');
// { horodatage, source: 'cam' | 'screen' } pour un fichier d'une source, sinon null.
export function sourceEnregistreur(nom) {
  const m = NOM_SOURCE.exec(String(nom || '').normalize('NFC'));
  if (!m) return null;
  return { horodatage: m[1].replace(/[_T]/, ' '), source: /^(cam|camera|webcam)$/i.test(m[2]) ? 'cam' : 'screen' };
}
const horodatagePrincipal = (nom) => { const m = NOM_PRINCIPAL.exec(String(nom || '')); return m ? m[1].replace(/[_T]/, ' ') : null; };
// Un nom que l'enregistreur donne (sortie principale ou une source).
export const nomDeLEnregistreur = (nom) => NOM_ENREGISTREUR.test(String(nom || '')) || Boolean(sourceEnregistreur(nom));

// Les horodatages déjà vus avec des sources à part : dans le dossier d'arrivée (noms) et dans Contenu (face/ et
// ecran/ de chaque contenu, « À ranger »), pour qu'une sortie principale laissée dans les Téléchargements après le
// rangement de sa caméra et de son écran ne revienne pas comme « ton enregistrement d'écran ».
function horodatagesSources(noms, media) {
  const vus = new Set();
  const voir = (n) => { const s = sourceEnregistreur(n); if (s) vus.add(s.horodatage); };
  noms.forEach(voir);
  if (media && fs.existsSync(media)) {
    let slugs = [];
    try { slugs = fs.readdirSync(media); } catch { /* illisible */ }
    for (const s of slugs) {
      if (s.startsWith('.')) continue;
      const dossiers = s === '_a-ranger' ? [path.join(media, s)] : [path.join(media, s, 'face'), path.join(media, s, 'ecran')];
      for (const d of dossiers) { try { fs.readdirSync(d).forEach(voir); } catch { /* pas de dossier */ } }
    }
  }
  return vus;
}
// La sortie principale d'un tournage enregistré source par source : son horodatage a une source à part.
export function estSortiePrincipale(nom, horodatages) {
  const h = horodatagePrincipal(nom);
  return Boolean(h && horodatages.has(h));
}

// Une vidéo qui a l'air d'un enregistrement d'écran : la source écran de l'enregistreur, sa sortie principale (un
// seul fichier : l'ancien réglage, caméra à l'iPhone), ou une image qui n'est pas en hauteur (la fenêtre de la mindmap
// fait environ 1080 x 960 ; une vidéo de l'iPhone est filmée en hauteur). La source caméra de l'enregistreur (webcam,
// en largeur) n'en est jamais une.
export function aLairDunEcran(f) {
  const src = sourceEnregistreur(f?.nom);
  if (src) return src.source === 'screen';
  return NOM_ENREGISTREUR.test(String(f?.nom || '')) || (f?.orientation != null && f.orientation !== 'portrait');
}

// Les contenus du plan t tournés en écran partagé (prise face caméra « genre: ecran_partage », contrat 5.1).
export function slugsEcranPartage(t) {
  return [...new Set((t?.prises || []).filter((p) => p.type === 'face' && p.genre === 'ecran_partage' && !p.deja_en_bibliotheque)
    .flatMap((p) => (p.contenus || []).map((c) => c.slug)).filter((s) => SLUG.test(String(s || ''))))];
}

// Ceux qui attendent encore leur enregistrement d'écran (rien dans <media>/<slug>/ecran/).
export function ecransAttendus(config, t) {
  return slugsEcranPartage(t).filter((s) => {
    let noms = [];
    try { noms = fs.readdirSync(path.join(config.media, s, 'ecran')); } catch { /* pas encore de dossier */ }
    return !noms.some((n) => !n.startsWith('.') && typeFichier(n) === 'video');
  });
}

// ---------- La voix d'un reel en plans filmés avec sa voix (2026-11-20) ----------

// Les contenus du plan t qui attendent encore leur voix : reel « plans-voix » avec une prise face (sa voix) à filmer,
// et pas encore de vidéo dans son dossier face/. Vide : aucun mémo vocal n'est attendu, l'audio reste ignoré.
export function voixAttendues(config, t) {
  const slugs = new Set();
  for (const p of t?.prises || []) {
    if (p.type !== 'face' || p.deja_en_bibliotheque) continue;
    for (const { slug } of p.contenus || []) {
      if (!SLUG.test(String(slug || '')) || slugs.has(slug)) continue;
      const dossier = path.join(config.depot, 'contenus', slug);
      let md = null;
      try { md = fs.readFileSync(path.join(dossier, 'script.md'), 'utf8'); } catch { /* pas de script */ }
      if (genreDe(lireJson(path.join(dossier, 'etat.json'), null), md) !== 'plans-voix') continue;
      const face = path.join(config.media, slug, 'face');
      let noms = [];
      try { noms = fs.readdirSync(face); } catch { /* pas encore de dossier */ }
      if (!noms.some((n) => !n.startsWith('.') && typeFichier(n) === 'video' && !/-monte(-\d+)?\.mp4$/i.test(n) && !/-coupe/i.test(n))) slugs.add(slug);
    }
  }
  return [...slugs];
}

// Un mémo vocal lisible : sa durée (secondes), ou null s'il n'a pas de son qu'on sait lire.
export function sonderAudio(fichier) {
  const r = spawnSync(outil('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', fichier], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  let j;
  try { j = JSON.parse(r.stdout); } catch { return null; }
  if (!(j.streams || []).some((s) => s.codec_type === 'audio')) return null;
  const duree = Number(j.format?.duration || 0);
  return duree > 0 ? duree : null;
}

// Le monteur part d'une vidéo : le mémo devient une vidéo verticale noire avec sa voix (l'image ne sert pas, ses
// clips la couvrent). Même date que le mémo, pour que la transcription déjà faite resserve au passage suivant.
export function voixEnVideo(audio, sortie) {
  const r = spawnSync(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=1080x1920:r=30',
    '-i', audio, '-map', '0:v', '-map', '1:a', '-shortest', '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', sortie], { encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(sortie)) { fs.rmSync(sortie, { force: true }); return false; }
  try { const st = fs.statSync(audio); fs.utimesSync(sortie, st.atime, st.mtime); } catch { /* date laissée */ }
  return true;
}
