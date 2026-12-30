// La Galerie en ligne, côté Mac (studio de Yoan, 2026-12-19, contrat 18.2 ter) : ce que le Mac sait de chaque fichier
// (sur le Mac, en ligne, à envoyer), l'envoi d'un original vers R2 avec relecture, l'état et le journal du nuage.
// Rien ici ne tourne sans le réglage `stockage` du client : chez Romain et les témoins, aucune fiche n'a `distant`.
//
//   GALERIE/.nuage/journal.jsonl     une ligne par envoi, retrait du cache, arrivée abandonnée, corbeille en ligne
//   GALERIE/.nuage/etat.json         { version, migration: { total, faits, octets_total, octets_faits, debut, maj, erreurs, pid, fini_le } }
//   GALERIE/.nuage/envois/<id>.json  reprise d'un envoi en plusieurs morceaux (r2.envoyer)
//   GALERIE/.nuage/nuage.lock        le seul processus d'envoi (PID vivant)
//   GALERIE/legeres/<id>.mp4         version légère (540p, environ 1 Mbit/s), toujours sur le Mac
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { lireJson, ecrireJson, isoZurich, sha256, outil, typeFichier } from './commun.mjs';
import { stockageDe } from './r2.mjs';

export const dossierNuage = (g) => path.join(g.racine, '.nuage');
export const estLocal = (g, f) => Boolean(f?.fichier) && fs.existsSync(g.chemin(f));
// Confirmé en ligne : l'empreinte relue en ligne (lecture complète) est celle du fichier.
export const enLigne = (f) => Boolean(f?.distant?.verifie && f.empreinte && f.distant.verifie === f.empreinte);
export const cheminLegere = (g, f) => (f?.legere ? path.join(g.racine, f.legere) : null);
export const aUneLegere = (g, f) => Boolean(f?.legere) && fs.existsSync(cheminLegere(g, f));

// Le nom d'un objet : le nom d'origine, sans dossier ni caractère de contrôle.
export function nomSur(nom) {
  const n = path.basename(String(nom || 'fichier')).replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim();
  return n && n !== '.' && n !== '..' ? n.slice(0, 200) : 'fichier';
}
export const cleOriginal = (f) => `originaux/${f.id}/${nomSur(f.nom_origine || f.fichier)}`;
export const cleCorbeille = (id, nom) => `corbeille/${id}/${nomSur(nom)}`;

const TYPES_MIME = { '.mov': 'video/quicktime', '.mp4': 'video/mp4', '.m4v': 'video/x-m4v', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.heic': 'image/heic', '.heif': 'image/heif', '.png': 'image/png', '.dng': 'image/x-adobe-dng', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.m4a': 'audio/mp4', '.aiff': 'audio/aiff', '.aif': 'audio/aiff' };
export const typeMime = (nom) => TYPES_MIME[path.extname(String(nom || '')).toLowerCase()] || 'application/octet-stream';

export function journalNuage(g, op, champs = {}) {
  try {
    fs.mkdirSync(dossierNuage(g), { recursive: true });
    fs.appendFileSync(path.join(dossierNuage(g), 'journal.jsonl'), JSON.stringify({ le: isoZurich(), op, ...champs }) + '\n');
  } catch { /* le journal ne bloque jamais */ }
}
export const lireEtatNuage = (g) => lireJson(path.join(dossierNuage(g), 'etat.json'), null) || { version: 1, migration: null };
export function ecrireEtatNuage(g, fn) {
  const e = lireEtatNuage(g);
  fn(e);
  fs.mkdirSync(dossierNuage(g), { recursive: true });
  ecrireJson(path.join(dossierNuage(g), 'etat.json'), e);
  return e;
}

// ---------------------------------------------------------------- le verrou du processus d'envoi (un seul à la fois)

function vivant(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (k) { return k.code === 'EPERM'; }
}
export const verrouNuageP = (g) => path.join(dossierNuage(g), 'nuage.lock');
export function nuageEnCours(g) {
  try { const pid = Number(fs.readFileSync(verrouNuageP(g), 'utf8')); return vivant(pid) ? pid : null; } catch { return null; }
}
export function prendreVerrouNuage(g) {
  fs.mkdirSync(dossierNuage(g), { recursive: true });
  const p = verrouNuageP(g);
  for (let i = 0; i < 3; i++) {
    try {
      const fd = fs.openSync(p, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return () => { try { if (fs.readFileSync(p, 'utf8') === String(process.pid)) fs.unlinkSync(p); } catch { /* déjà parti */ } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (nuageEnCours(g)) return null;
      fs.rmSync(p, { force: true });
    }
  }
  return null;
}

// ---------------------------------------------------------------- l'arriéré

// Une erreur d'envoi se retente au plus une fois par heure (sauf demande explicite).
export const ERREUR_RETENTE_MS = 3600e3;
// Les fiches dont l'original est sur le Mac mais pas encore confirmé en ligne : les plus anciennes d'abord.
export function arriere(g, { maintenant = Date.now(), toutes = false } = {}) {
  return g.fiches().filter((f) => estLocal(g, f) && !enLigne(f))
    .filter((f) => toutes || f.envoi?.etat !== 'erreur' || maintenant - (Date.parse(f.envoi.le) || 0) > ERREUR_RETENTE_MS)
    .sort((a, b) => String(a.ajoute_le || '').localeCompare(String(b.ajoute_le || '')) || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- envoyer un original (envoi, relecture, fiche)

// Envoie l'original d'une fiche dans `originaux/<id>/<nom>` (ou la clé déjà notée), relit l'objet en entier et écrit
// `distant` sous le verrou de la Galerie (jamais pendant l'envoi). Un objet déjà là à la bonne taille n'est pas renvoyé
// (reprise après une coupure entre l'envoi et l'écriture de la fiche). Rend { id, octets, deja } ou { absent: true }.
export async function envoyerFiche(r2, g, id, { progression = null, signal = null } = {}) {
  let f = g.fiche(id);
  if (!f || !estLocal(g, f)) return { id, absent: true };
  if (enLigne(f)) return { id, octets: 0, deja: true };
  const chemin = g.chemin(f);
  const taille = fs.statSync(chemin).size;
  try {
    let empreinte = f.empreinte;
    if (!empreinte) {
      empreinte = `sha256:${await sha256(chemin)}`;
      g.completer(id, (x) => { x.empreinte ||= empreinte; });
    }
    const cle = f.distant?.cle || cleOriginal(f);
    g.completer(id, (x) => { x.envoi = { etat: 'en_cours', le: isoZurich() }; });
    const deja = await r2.regarder(cle);
    let octets = 0;
    if (!deja || deja.taille !== taille) {
      if (deja && f.distant?.cle) throw Object.assign(new Error("l'objet en ligne n'a pas la taille du fichier"), { code: 'DIFFERENT' });
      await r2.envoyer(chemin, cle, { type: typeMime(f.nom_origine || f.fichier), etatP: path.join(dossierNuage(g), 'envois', `${id}.json`), progression, signal });
      octets = taille;
    }
    const relu = await r2.empreinte(cle);
    if (relu.taille !== taille || relu.empreinte !== empreinte) {
      throw Object.assign(new Error('la copie en ligne ne correspond pas au fichier'), { code: 'RELECTURE' });
    }
    const h = await r2.regarder(cle);
    const fin = g.completer(id, (x) => {
      x.distant = { cle, taille, etag: h?.etag || null, envoye_le: x.distant?.envoye_le || isoZurich(), verifie: relu.empreinte, verifie_le: isoZurich() };
      delete x.envoi;
    });
    // La fiche est partie pendant l'envoi (Corbeille) : l'objet suit dans la corbeille en ligne.
    if (!fin) { await versCorbeilleEnLigne(r2, cle, id, f.nom_origine); journalNuage(g, 'envoi_sans_fiche', { id, cle }); return { id, absent: true }; }
    journalNuage(g, 'envoye', { id, cle, taille, deja: !octets });
    return { id, octets, deja: !octets };
  } catch (e) {
    try { g.completer(id, (x) => { x.envoi = { etat: 'erreur', le: isoZurich(), message: String(e.message || e).slice(0, 200) }; }); } catch { /* fiche partie */ }
    journalNuage(g, 'envoi_erreur', { id, code: e.code || null, message: String(e.message || e).slice(0, 200) });
    throw e;
  }
}

// Une copie dans `corbeille/` (effacée par la règle du bucket après `corbeille_jours`), puis l'objet d'origine effacé.
export async function versCorbeilleEnLigne(r2, cle, id, nom) {
  const vers = cleCorbeille(id, nom || path.basename(cle));
  await r2.copier(cle, vers);
  await r2.effacer(cle);
  return vers;
}

// ---------------------------------------------------------------- la version légère

// 540p (le petit côté), H.264 par VideoToolbox, environ 1 Mbit/s ; repli sur libx264 si VideoToolbox refuse.
export function faireLegere(source, dest, { delaiMs = 30 * 60000 } = {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.tmp.mp4`;
  const essai = (codec) => new Promise((ok) => {
    const args = ['-nostdin', '-v', 'error', '-y', '-i', source, '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', "scale='if(gt(iw,ih),-2,540)':'if(gt(iw,ih),540,-2)'", '-pix_fmt', 'yuv420p',
      ...(codec === 'videotoolbox' ? ['-c:v', 'h264_videotoolbox', '-b:v', '1000k'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '1000k']),
      '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', tmp];
    let p;
    try { p = spawn(outil('ffmpeg'), args, { stdio: ['ignore', 'ignore', 'pipe'] }); } catch { ok(false); return; }
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* fini */ } }, delaiMs);
    p.stderr.resume();
    p.on('error', () => { clearTimeout(t); ok(false); });
    p.on('close', (code) => { clearTimeout(t); ok(code === 0 && fs.existsSync(tmp) && fs.statSync(tmp).size > 0); });
  });
  return (async () => {
    if (!(await essai('videotoolbox')) && !(await essai('libx264'))) { fs.rmSync(tmp, { force: true }); return false; }
    fs.renameSync(tmp, dest);
    return true;
  })();
}

// La version légère d'une fiche vidéo, faite si elle manque (original sur le Mac). Rend vrai si elle est là.
export async function assurerLegere(g, id) {
  const f = g.fiche(id);
  if (!f || typeFichier(f.fichier || '') !== 'video') return false;
  if (aUneLegere(g, f)) return true;
  if (!estLocal(g, f)) return false;
  const rel = path.join('legeres', `${id}.mp4`);
  if (!(await faireLegere(g.chemin(f), path.join(g.racine, rel)))) return false;
  g.completer(id, (x) => { x.legere = rel; });
  return true;
}

// ---------------------------------------------------------------- ce que montre la Galerie (API, contrat 18.2 ter)

// Le prix de R2 (tarifs officiels, décembre 2026) : Standard 0,015 $ par Go-mois jusqu'au 15/03/2027 puis 0,0185 $ ;
// Infrequent Access 0,01 $ par Go-mois (objets de plus de `ia_apres_jours`) ; 10 Go Standard gratuits par mois.
// Conversion prudente : 1 $ compté pour 1 € (le dollar vaut moins d'un euro : l'estimation est un peu haute), Go = 10^9
// octets, arrondi au centime supérieur.
export function coutMois(objets, { iaApresJours = 30, maintenant = Date.now() } = {}) {
  const prixStd = maintenant < Date.parse('2027-03-15T00:00:00Z') ? 0.015 : 0.0185;
  let std = 0, ia = 0;
  for (const o of objets) {
    const age = (maintenant - (Date.parse(o.envoye_le) || maintenant)) / 86400e3;
    if (age >= iaApresJours) ia += o.taille || 0; else std += o.taille || 0;
  }
  const dollars = Math.max(0, std / 1e9 - 10) * prixStd + (ia / 1e9) * 0.01;
  return Math.ceil(dollars * 100) / 100;
}

export function tailleDossier(d) {
  let n = 0;
  let noms = [];
  try { noms = fs.readdirSync(d, { withFileTypes: true }); } catch { return 0; }
  for (const e of noms) { try { if (e.isFile()) n += fs.statSync(path.join(d, e.name)).size; } catch { /* parti */ } }
  return n;
}

// Le stockage d'un client : réglage et accès (null sans réglage).
export const stockageActif = (config) => stockageDe(config);
