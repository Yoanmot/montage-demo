#!/usr/bin/env node
// Le cache des originaux sur le Mac (Galerie en ligne, contrat 18.2 ter) : au-dessus de `stockage.cache_go`, les
// originaux les moins récemment utilisés quittent le Mac (ils restent en ligne et se récupèrent à la demande). La
// version légère d'une vidéo est faite AVANT de retirer son original. Jamais retiré :
//  - un original pas encore confirmé en ligne (empreinte relue en ligne différente ou absente) ;
//  - un fichier lié à un contenu pas encore posté (ni mis de côté), ou prévu par un brief ;
//  - le rush d'un contenu en test d'accroches (la gagnante se fabrique depuis lui) ;
//  - un fichier arrivé depuis moins de 7 jours ;
//  - un fichier à plusieurs liens physiques (un contenu le tient : le retirer de la Galerie ne libère rien).
// Chaque retrait est noté au journal du nuage (`cache_retrait`).
//
//   node cache.mjs [--essai] [--config <studio.config.json>]   -> RETIRE <id> <octets> | GARDE <id> <raison> ; FIN ...
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireConfig, isoZurich } from './lib/commun.mjs';
import { Galerie, dossierGalerie, bloquantsSuppression, reservationsStock } from './lib/galerie.mjs';
import { stockageDe } from './lib/r2.mjs';
import { estLocal, enLigne, assurerLegere, aUneLegere, journalNuage } from './lib/nuage.mjs';
import { rushUtileAuTest } from '../serveur/versions.mjs';

export const RECENT_MS = 7 * 86400e3;
const quand = (f) => Date.parse(f.cache?.utilise_le || '') || Date.parse(f.arrive_le || '') || Date.parse(f.ajoute_le || '') || 0;

// Pourquoi ce fichier reste sur le Mac (null : il peut partir).
export function protection(g, f, config, { maintenant = Date.now(), reservations = null } = {}) {
  if (!enLigne(f)) return 'pas_en_ligne';
  let st;
  try { st = fs.statSync(g.chemin(f)); } catch { return 'absent'; }
  if (st.nlink > 1) return 'lie';
  if (maintenant - (Date.parse(f.arrive_le || f.ajoute_le || '') || maintenant) < RECENT_MS) return 'recent';
  if (bloquantsSuppression(f, config.depot, { maintenant, reservations }).length) return 'contenu_pas_poste';
  for (const slug of new Set((f.utilisations || []).map((u) => u.slug))) {
    try { if (rushUtileAuTest(config, slug)) return 'test_accroches'; } catch { return 'test_accroches'; }
  }
  return null;
}

// Un passage du cache. Rend { retires: [{ id, octets }], gardes, octets_avant, octets_apres, max }.
export async function passerCache(config, { essai = false, maintenant = Date.now(), dire = () => {} } = {}) {
  const s = stockageDe(config);
  if (!s) return null;
  const g = new Galerie(dossierGalerie(config));
  const max = Math.round(Number(s.cache_go) * 1e9);
  const locales = g.fiches().filter((f) => estLocal(g, f)).map((f) => ({ f, taille: fs.statSync(g.chemin(f)).size }));
  let total = locales.reduce((n, x) => n + x.taille, 0);
  const avant = total;
  const retires = [];
  let gardes = 0;
  if (total > max) {
    const reservations = reservationsStock(config.depot);
    for (const { f, taille } of locales.sort((a, b) => quand(a.f) - quand(b.f) || a.f.id.localeCompare(b.f.id))) {
      if (total <= max) break;
      const raison = protection(g, f, config, { maintenant, reservations });
      if (raison) { gardes++; dire(`GARDE ${f.id} ${raison}`); continue; }
      if (essai) { dire(`RETIRE ${f.id} ${taille}`); total -= taille; retires.push({ id: f.id, octets: taille }); continue; }
      const video = f.type !== 'photo' && f.type !== 'son';
      if (video && !aUneLegere(g, f) && !(await assurerLegere(g, f.id))) { gardes++; dire(`GARDE ${f.id} legere_impossible`); continue; }
      // Revérifié sous le verrou (un lien a pu être posé pendant la version légère).
      const fait = g.sousVerrou(() => {
        const x = g.fiche(f.id);
        if (!x || protection(g, x, config, { maintenant, reservations }) || (video && !aUneLegere(g, x))) return false;
        fs.rmSync(g.chemin(x), { force: true });
        return true;
      });
      if (!fait) { gardes++; dire(`GARDE ${f.id} change`); continue; }
      total -= taille;
      retires.push({ id: f.id, octets: taille });
      journalNuage(g, 'cache_retrait', { id: f.id, octets: taille });
      dire(`RETIRE ${f.id} ${taille}`);
    }
  }
  return { retires, gardes, octets_avant: avant, octets_apres: total, max, le: isoZurich() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--config');
  const config = lireConfig(i >= 0 ? argv[i + 1] : undefined);
  const say = (l) => process.stdout.write(l + '\n');
  const r = await passerCache(config, { essai: argv.includes('--essai'), dire: say });
  if (!r) { say('BLOQUE TYPE la Galerie en ligne n\'est pas réglée pour ce studio'); process.exitCode = 2; }
  else say(`FIN retires=${r.retires.length} octets=${r.retires.reduce((n, x) => n + x.octets, 0)} gardes=${r.gardes} avant=${r.octets_avant} apres=${r.octets_apres} max=${r.max}${argv.includes('--essai') ? ' essai=1' : ''}`);
}
