// L'analyse d'un fichier arrivé dans la Galerie (Galerie d'abord, studio de Yoan, 30/11/2026), sans Claude :
//  - la vignette : l'image la plus nette autour du milieu d'une vidéo (pas la première image) ;
//  - le visage : Apple Vision sur ces mêmes images (visage.py, /usr/bin/python3 avec pyobjc) ;
//  - la parole : le début transcrit par la brique de transcription (sens.mjs, transcrire) ;
//  - le type (face caméra, écran, b-roll) et le titre (sa première phrase pour une face caméra).
// Rien ici n'écrit dans la Galerie : analyser.mjs écrit la fiche sous son verrou.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { outil, sourceEnregistreur, NOM_ENREGISTREUR } from './commun.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));

// Les instants regardés : 7 images réparties entre 35 % et 65 % de la vidéo.
export function instantsMilieu(duree, n = 7) {
  const L = Math.max(0.2, Number(duree) || 0.2);
  if (L < 1) return [L / 2];
  return Array.from({ length: n }, (_, i) => Math.round((L * (0.35 + (0.3 * i) / (n - 1))) * 1000) / 1000);
}

// La netteté d'une image en niveaux de gris (largeur l, hauteur h, un octet par pixel) : variance du laplacien. Plus
// c'est grand, plus l'image a de contours francs (une image floue ou bougée a des contours mous).
export function nettete(gris, l, h) {
  if (!gris || l < 3 || h < 3 || gris.length < l * h) return 0;
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    const o = y * l;
    for (let x = 1; x < l - 1; x++) {
      const i = o + x;
      const v = 4 * gris[i] - gris[i - 1] - gris[i + 1] - gris[i - l] - gris[i + l];
      s += v; s2 += v * v; n++;
    }
  }
  const m = s / n;
  return s2 / n - m * m;
}

function executer(cmd, args, { delaiMs = 60000, entree = null } = {}) {
  return new Promise((ok) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], err = [];
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* fini */ } }, delaiMs);
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('error', () => { clearTimeout(t); ok({ code: -1, out: Buffer.alloc(0), err: '' }); });
    p.on('close', (code) => { clearTimeout(t); ok({ code, out: Buffer.concat(out), err: Buffer.concat(err).toString('utf8') }); });
    if (entree != null) p.stdin.end(entree); else p.stdin.end();
  });
}

const LARGEUR_GRIS = 240;

// Une image de la vidéo à l'instant t : un JPEG de 720 px de haut (pour la vignette et le regard) et la même image en
// gris, petite, pour mesurer sa netteté. Rend { t, jpg, score } ou null.
async function imageA(fichier, t, jpg) {
  const r = await executer(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', '-ss', String(t), '-i', fichier,
    '-frames:v', '1', '-vf', 'scale=-2:720', '-q:v', '3', jpg,
    '-frames:v', '1', '-vf', `scale=${LARGEUR_GRIS}:-2,format=gray`, '-f', 'rawvideo', 'pipe:1'], { delaiMs: 60000 });
  if (r.code !== 0 || !fs.existsSync(jpg) || !r.out.length) return null;
  const h = Math.floor(r.out.length / LARGEUR_GRIS);
  return { t, jpg, score: Math.round(nettete(r.out, LARGEUR_GRIS, h)) };
}

// Les images du milieu d'une vidéo, la plus nette d'abord. dossier : où écrire les JPEG.
export async function imagesDuMilieu(fichier, duree, dossier) {
  fs.mkdirSync(dossier, { recursive: true });
  const instants = instantsMilieu(duree);
  const r = await Promise.all(instants.map((t, i) => imageA(fichier, t, path.join(dossier, `milieu-${i + 1}.jpg`))));
  return r.filter(Boolean).sort((a, b) => b.score - a.score || a.t - b.t);
}

// Le visage sur des images (Apple Vision). GALERIE_VISAGE=<programme> le remplace (tests) : il reçoit les mêmes
// arguments. Rend { vu, part, images, mesurees } : vu = un visage d'au moins 10 % de la largeur sur au moins 40 % des
// images ; part = la plus grande largeur de visage trouvée (part de la largeur de l'image). { erreur } si Vision manque.
export const VISAGE_MIN = 0.1;
export async function visages(video, images) {
  if (!images.length) return { vu: false, part: 0, images: 0, mesurees: 0 };
  const faux = process.env.GALERIE_VISAGE;
  const prog = faux ? (/\.m?js$/.test(faux) ? process.execPath : faux) : '/usr/bin/python3';
  const args = faux ? [...(/\.m?js$/.test(faux) ? [faux] : []), '--video', video, ...images]
    : [path.join(ICI, 'visage.py'), '--video', video, ...images];
  const r = await executer(prog, args, { delaiMs: 90000 });
  let j = null;
  try { j = JSON.parse(r.out.toString('utf8')); } catch { /* sortie illisible */ }
  if (r.code !== 0 || !Array.isArray(j?.images)) return { erreur: (r.err || `code ${r.code}`).trim().split('\n').at(-1)?.slice(0, 200) || 'vision' };
  const parts = j.images.map((x) => Math.max(0, ...(x.visages || []).map((v) => Number(v.l) || 0)));
  const avec = parts.filter((p) => p >= VISAGE_MIN).length;
  return { vu: avec >= Math.max(1, Math.ceil(parts.length * 0.4)), part: Math.round(Math.max(0, ...parts) * 1000) / 1000, images: parts.length, mesurees: avec };
}

// Le nom donné par un enregistreur d'écran du Mac : l'enregistreur (« 2026-11-29 15-02-41.mov ») ou la capture d'écran
// de macOS (« Enregistrement de l'écran 2026-... », « Screen Recording 2026-... » avec une espace). C'est son écran
// d'ordinateur : le type « ecran » (l'écran partagé avec sa caméra).
const NOM_CAPTURE_ECRAN = /^(enregistrement de l['’]?écran|screen recording )/i;
export const estEnregistrementDEcran = (nom) => NOM_ENREGISTREUR.test(String(nom || '')) || NOM_CAPTURE_ECRAN.test(String(nom || '').normalize('NFC'));

// L'enregistrement de l'écran de l'iPhone (06/12/2026) : « ScreenRecording_12-06-2026 11-02-11_1.MP4 » (iOS 17 et
// après, sans espace), « RPReplay_Final1700000000.MP4 » (avant). On y voit et on y entend d'autres gens (un fil
// Instagram qui défile) : Apple Vision trouve leurs visages, la transcription leurs voix. Ce n'est jamais une face
// caméra : c'est un plan (b-roll) que le monteur pose dans un cadre de téléphone.
const NOM_ECRAN_TELEPHONE = /^(screenrecording[_ -]|rpreplay)/i;
export const estEcranDeTelephone = (nom) => NOM_ECRAN_TELEPHONE.test(String(nom || '').normalize('NFC'));
// Le même, reconnu à l'image quand le fichier a été renommé : aucun appareil photo dans ses métadonnées (une vidéo de
// l'iPhone porte « Apple iPhone ... ») et la forme de l'écran du téléphone (au moins deux fois plus haute que large,
// 1180 x 2556 sur un iPhone récent), qu'aucune caméra ne filme (16:9 = 1,78).
export const RAPPORT_ECRAN_TELEPHONE = 2;
export function formatEcranDeTelephone(infos) {
  const l = Number(infos?.largeur) || 0, h = Number(infos?.hauteur) || 0;
  if (!l || !h || infos?.appareil) return false;
  return Math.max(l, h) / Math.min(l, h) >= RAPPORT_ECRAN_TELEPHONE;
}

// Le type qu'on sait dès l'arrivée, par le nom du fichier : { type, raison, sur } (sur = pas besoin de regarder).
export function typeParLeNom(nom, genre) {
  if (genre === 'photo') return { type: 'photo', raison: 'photo', sur: true };
  const src = sourceEnregistreur(nom);
  if (src) return src.source === 'cam' ? { type: 'face', raison: 'enregistreur_camera', sur: true } : { type: 'ecran', raison: 'enregistreur_ecran', sur: true };
  if (estEnregistrementDEcran(nom)) return { type: 'ecran', raison: 'enregistrement_ecran', sur: true };
  if (estEcranDeTelephone(nom)) return { type: 'b-roll', raison: 'ecran_telephone', sur: true };
  return { type: 'b-roll', raison: 'provisoire', sur: false };
}

// Les mots qui comptent comme de la parole (une vidéo où on n'entend qu'un mot ou deux n'est pas une face caméra).
export const PAROLE_MIN_MOTS = 5;
export const compterMots = (texte) => String(texte || '').split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;

// Le type d'une vidéo après analyse : face caméra = son visage ET sa voix ; sinon un plan (b-roll). infos : ce que
// sonder() a lu du fichier (taille de l'image, appareil) ; un écran de téléphone n'est jamais une face caméra.
export function typeDeVideo({ nom, visage, mots, infos = null }) {
  const n = typeParLeNom(nom, 'video');
  if (n.sur) return n;
  if (formatEcranDeTelephone(infos)) return { type: 'b-roll', raison: 'ecran_telephone', sur: true };
  if (visage?.vu && mots >= PAROLE_MIN_MOTS) return { type: 'face', raison: 'visage_et_parole', sur: true };
  if (visage?.vu) return { type: 'b-roll', raison: 'visage_sans_parole', sur: true };
  return { type: 'b-roll', raison: mots >= PAROLE_MIN_MOTS ? 'parole_sans_visage' : 'ni_visage_ni_parole', sur: true };
}

// La première phrase d'une transcription, pour titre : jusqu'au premier point (ou ? !), 90 signes au plus, coupée à un mot.
export function premierePhrase(texte, max = 90) {
  let t = String(texte || '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const m = /^(.+?[.?!…])(\s|$)/.exec(t);
  if (m && compterMots(m[1]) >= 3) t = m[1];
  t = t.replace(/[.…]+$/, '').trim();
  if (t.length > max) t = `${t.slice(0, max).replace(/\s+\S*$/, '')}…`;
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : null;
}

// Le titre provisoire, tant que rien de mieux n'est prêt : « Vidéo du 30 nov. à 15:02 », « Écran du 30 nov. à 15:02 ».
export function titreProvisoire(type, prisLe) {
  const d = new Date(prisLe || Date.now());
  const quand = Number.isFinite(d.getTime())
    ? ` du ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Zurich' }).format(d)} à ${new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' }).format(d)}`
    : '';
  const quoi = type === 'photo' ? 'Photo' : type === 'ecran' ? 'Écran' : type === 'face' ? 'Face caméra' : 'Vidéo';
  return `${quoi}${quand}`;
}
