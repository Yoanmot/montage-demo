// Un bac pour la Galerie en ligne (contrat 18.2 ter) : dossier temporaire (studio, dépôt, Contenu, Galerie), faux R2,
// clé d'essai, client « temoin-cloud ». Jamais les vrais dossiers, jamais le vrai bucket.
//
//   const b = await bacCloud();   ->  { racine, home, depot, media, galerie, configP, env, faux, r2, fiche(), video(), arreter() }
// `env` : les variables à donner aux outils (STUDIO_CLIENT, STUDIO_HOME, STUDIO_R2_*), aussi posées dans process.env
// (les outils lancés par le serveur lisent process.env).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { demarrerFauxR2 } from './faux-r2.mjs';
import { R2 } from '../rangement/lib/r2.mjs';

export const sha = (b) => `sha256:${crypto.createHash('sha256').update(b).digest('hex')}`;

function ffmpeg() {
  for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) if (fs.existsSync(p)) return p;
  return 'ffmpeg';
}

// Une vraie petite vidéo (H.264), avec une date de prise si demandée (métadonnée de création de QuickTime).
export function video(chemin, { duree = 2, prise = null, taille = '360x640' } = {}) {
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  const r = spawnSync(ffmpeg(), ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${taille}:rate=30:duration=${duree}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(prise ? ['-metadata', `creation_time=${new Date(prise).toISOString()}`] : []), chemin], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return chemin;
}

export async function bacCloud({ client = 'temoin-cloud', racine: racineVoulue = null } = {}) {
  const racine = racineVoulue || fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bac-cloud-')));
  fs.mkdirSync(racine, { recursive: true });
  const home = path.join(racine, 'studio');
  const depot = path.join(racine, 'depot');
  const media = path.join(racine, 'Contenu');
  const galerie = path.join(racine, 'Galerie');
  for (const d of [home, depot, media, galerie, path.join(depot, 'contenus'), path.join(home, 'tournages'), path.join(depot, 'tournages')]) fs.mkdirSync(d, { recursive: true });
  const faux = await demarrerFauxR2({ dossier: path.join(racine, 'faux-r2'), bucket: 'essai' });
  const cle = path.join(racine, 'r2.env');
  fs.writeFileSync(cle, 'R2_COMPTE=essai\nR2_BUCKET=essai\nR2_ACCESS_KEY_ID=cle-essai\nR2_SECRET_ACCESS_KEY=secret-essai\nENVOI_CODE=code-essai-1234\n', { mode: 0o600 });
  const configP = path.join(home, 'studio.config.json');
  fs.writeFileSync(configP, JSON.stringify({ version: 1, prenom: 'Test', depot_hoc: depot, depot_mac: path.join(racine, 'copie-mac'), media, galerie,
    arrivees: null, corbeille: path.join(racine, 'Corbeille'), claude: { binaire: 'claude', modele: null } }, null, 2));
  const env = { STUDIO_CLIENT: client, STUDIO_HOME: home, STUDIO_R2_ENV: cle, STUDIO_R2_ENDPOINT: faux.url, STUDIO_R2_BUCKET: 'essai' };
  Object.assign(process.env, env);
  const r2 = new R2({ endpoint: faux.url, bucket: 'essai', cleId: 'cle-essai', secret: 'secret-essai' });
  const b = {
    racine, home, depot, media, galerie, configP, env, faux, r2, cle,
    // Une fiche écrite à la main (fichier local de `octets` octets au hasard, ou `source`), comme une entrée d'avant.
    fiche(id, { type = 'b-roll', octets = 1000, source = null, nom = `${id}.mov`, ajoute_le = '2026-01-10T10:00:00+01:00', utilisations = [], ext = '.mov', ...reste } = {}) {
      fs.mkdirSync(path.join(galerie, 'fichiers'), { recursive: true });
      fs.mkdirSync(path.join(galerie, 'fiches'), { recursive: true });
      const p = path.join(galerie, 'fichiers', `${id}${ext}`);
      if (source) fs.copyFileSync(source, p); else fs.writeFileSync(p, crypto.randomBytes(octets));
      const f = { version: 1, id, type, fichier: `fichiers/${id}${ext}`, nom_origine: nom, taille: fs.statSync(p).size, empreinte: sha(fs.readFileSync(p)),
        duree_s: type === 'photo' ? null : 2, orientation: 'portrait', pris_le: ajoute_le, ajoute_le, origine: { genre: 'ajout' },
        vignettes: [], description: null, description_erreur: null, utilisations, ...reste };
      fs.writeFileSync(path.join(galerie, 'fiches', `${id}.json`), JSON.stringify(f, null, 2));
      return f;
    },
    lireFiche(id) { try { return JSON.parse(fs.readFileSync(path.join(galerie, 'fiches', `${id}.json`), 'utf8')); } catch { return null; } },
    ecrireFiche(f) { fs.writeFileSync(path.join(galerie, 'fiches', `${f.id}.json`), JSON.stringify(f, null, 2)); },
    // Un objet posé dans le faux R2 comme par le raccourci (et son billet, au format du contrat).
    async arrivee(source, { id, nom, etat = 'recu', cree_le = new Date().toISOString(), objet = true, taille = null }) {
      const cleO = `originaux/${id}/${nom}`;
      const t = taille ?? fs.statSync(source).size;
      if (objet) await r2.ecrire(cleO, fs.readFileSync(source), { type: 'video/quicktime' });
      await r2.ecrire(`arrivees/${id}.json`, JSON.stringify({ version: 1, id, nom, taille: t, type: 'video/quicktime', cle: cleO, etat, cree_le,
        ...(etat === 'recu' ? { recu_le: new Date().toISOString() } : {}) }), { type: 'application/json' });
      return cleO;
    },
    async arreter() { await faux.arreter(); if (!process.env.GARDER) fs.rmSync(racine, { recursive: true, force: true }); },
  };
  return b;
}
