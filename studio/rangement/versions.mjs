#!/usr/bin/env node
// Les prises tournées d'un reel à versions d'essai (test d'accroches, studio de Yoan, 19/12/2026). Contrat :
// projets/perso/studio-yoan/rapports/test-accroches-contrat.md, sections 2.2 et 2.4.
//
// Quand un rush face caméra arrive dans un contenu dont le brief a ses versions d'essai (lien de la Galerie, ou
// placement du rangement), le studio repère en fond chaque partie dite (accroches, corps, deux fins) et l'écrit à côté
// du rush : MEDIA/<slug>/face/<stem>.versions-tournees.json. Ce fichier n'est écrit qu'ici ; le repérage lui-même est
// celui de la brique des versions (`versions.py reperer --mots ...`), sur la transcription du rush (mêmes mots horodatés
// que le monteur, cache du rangement).
//
// Aussi la seule lecture des versions du brief pour le studio : `brief.py lire <slug>` (clé `versions`), jamais le
// Markdown (le serveur et le rangement passent par lireVersionsBrief).
//
//   node versions.mjs reperer <slug> <rush> [--config C]   -> OK trouvees=... ; BLOQUE <CODE> <phrase>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chargerClient } from '../serveur/client.mjs';
import { testAccroches } from '../serveur/test-accroches.mjs';
import { lireConfig, lancer, VIDEOS, SLUG } from './lib/commun.mjs';
import { transcrire } from './lib/sens.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MOI = fileURLToPath(import.meta.url);

// Le titre de la section du brief (contrat 2.2). Sert seulement à ne pas lancer l'outil du brief pour un brief qui n'en a
// pas : la lecture elle-même passe par brief.py.
export const SECTION_VERSIONS = /^##[ \t]+Versions d['’]essai[ \t]*$/m;
export const SUFFIXE_TOURNEES = '.versions-tournees.json';

// La brique des versions (lot B) : STUDIO_VERSIONS_PY (tests, bac à sable), le dépôt du studio, puis les skills du client.
export function cheminVersionsPy(config) {
  const candidats = [process.env.STUDIO_VERSIONS_PY,
    path.resolve(ICI, '../../skills/versions/scripts/versions.py'),
    config?.skills && path.join(config.skills, 'versions/scripts/versions.py')];
  return candidats.find((p) => p && fs.existsSync(p)) || null;
}

// Le réglage du client (clé « test_accroches ») : celui de la config du serveur, sinon celui du client du studio.
export function reglageActif(config) {
  return testAccroches(config?.client ? config : { client: chargerClient({ maison: os.homedir() }) });
}

const lectures = new Map();   // script.md -> { empreinte, versions }

// Les versions d'essai du brief d'un contenu (clé `versions` de `brief.py lire`), ou null (pas de section, outil absent
// ou en erreur). Relu seulement quand le script.md change (empreinte).
export function lireVersionsBrief(depot, slug) {
  if (!depot || !SLUG.test(String(slug || ''))) return null;
  const f = path.join(depot, 'contenus', slug, 'script.md');
  let brut;
  try { brut = fs.readFileSync(f); } catch { return null; }
  if (!SECTION_VERSIONS.test(brut.toString('utf8'))) return null;
  const empreinte = 'sha256:' + crypto.createHash('sha256').update(brut).digest('hex');
  const deja = lectures.get(f);
  if (deja && deja.empreinte === empreinte) return deja.versions;
  let versions = null;
  const outilBrief = path.join(depot, 'outils', 'brief.py');
  if (fs.existsSync(outilBrief)) {
    const r = spawnSync('python3', [outilBrief, 'lire', slug], { cwd: depot, encoding: 'utf8', timeout: 20000,
      env: { ...process.env, HOC_DEPOT: depot } });
    if (r.status === 0) {
      try {
        const v = JSON.parse(r.stdout)?.versions;
        if (v && typeof v === 'object' && Array.isArray(v.liste) && v.liste.length) versions = v;
      } catch { versions = null; }
    }
  }
  lectures.set(f, { empreinte, versions });
  return versions;
}

// Le fichier des prises tournées d'un rush : à côté de lui, même nom sans extension.
export function fichierTournees(rush) {
  return path.join(path.dirname(rush), `${path.parse(rush).name}${SUFFIXE_TOURNEES}`);
}

// Repère les parties dans un rush (attend la fin) : { ok, ligne } ; écrit le fichier des prises tournées.
export async function reperer(config, slug, rush) {
  const versions = lireVersionsBrief(config.depot, slug);
  if (!versions) return { ok: false, ligne: 'BLOQUE SANS_VERSIONS ce brief n\'a pas de versions d\'essai' };
  const py = cheminVersionsPy(config);
  if (!py) return { ok: false, ligne: 'BLOQUE OUTIL_ABSENT la brique des versions n\'est pas installée' };
  if (!fs.existsSync(rush)) return { ok: false, ligne: 'BLOQUE FICHIER je ne trouve plus ce rush' };
  const t = await transcrire(rush, config, { mots: true });
  if (!t.ok || !t.mots) return { ok: false, ligne: `BLOQUE ECOUTE ${t.detail || 'transcription impossible'}` };
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), 'versions-reperer-'));
  try {
    const brief = path.join(travail, 'versions-brief.json');
    fs.writeFileSync(brief, JSON.stringify(versions, null, 2) + '\n');
    const r = await lancer('python3', [py, 'reperer', '--mots', t.mots, '--brief', brief, '--source', rush,
      '--sortie', fichierTournees(rush)], { cwd: travail, delaiS: 120 });
    const lignes = (r.out || '').trim().split('\n').filter(Boolean);
    const fin = lignes.reverse().find((l) => /^(OK|BLOQUE)\b/.test(l)) || `BLOQUE ECHEC code ${r.code}`;
    return { ok: r.code === 0 && /^OK\b/.test(fin), ligne: fin };
  } finally {
    fs.rmSync(travail, { recursive: true, force: true });
  }
}

// Un rush face caméra vient d'être posé dans un contenu : le repérage part en fond (processus détaché, il ne retient
// ni le lien ni le rangement) seulement chez un client qui a le réglage et pour un brief qui a ses versions. Rend vrai
// quand il est parti.
export function lancerReperageEnFond(config, slug, rush) {
  try {
    if (!reglageActif(config) || !config?.depot || !config?.fichier) return false;
    if (!VIDEOS.has(path.extname(String(rush || '')).toLowerCase())) return false;
    const script = path.join(config.depot, 'contenus', String(slug), 'script.md');
    if (!SECTION_VERSIONS.test(fs.readFileSync(script, 'utf8'))) return false;
    const p = spawn(process.execPath, [MOI, 'reperer', slug, rush, '--config', config.fichier],
      { detached: true, stdio: 'ignore', env: process.env });
    p.on('error', () => {});
    p.unref();
    return true;
  } catch { return false; }
}

// ---------------------------------------------------------------- ligne de commande

async function principal(argv) {
  const pos = [];
  let fichierConfig = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') fichierConfig = argv[++i];
    else pos.push(argv[i]);
  }
  const [cmd, slug, rush] = pos;
  if (cmd !== 'reperer' || !SLUG.test(String(slug || '')) || !rush) {
    process.stdout.write('BLOQUE USAGE reperer <slug> <rush> [--config C]\n');
    return 2;
  }
  const config = lireConfig(fichierConfig || process.env.STUDIO_CONFIG || undefined);
  const r = await reperer(config, slug, path.resolve(rush));
  process.stdout.write(r.ligne + '\n');
  return r.ok ? 0 : 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === MOI) {
  principal(process.argv.slice(2)).then((c) => process.exit(c), (e) => {
    process.stdout.write(`BLOQUE ECHEC ${String(e?.message || e).split('\n')[0]}\n`);
    process.exit(2);
  });
}
