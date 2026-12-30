#!/usr/bin/env node
// L'envoi en fond des originaux vers le stockage en ligne (Galerie en ligne, contrat 18.2 ter). Un seul processus à la
// fois (GALERIE/.nuage/nuage.lock) ; le serveur le lance détaché de lui (une mise à jour du studio n'attend jamais un
// envoi d'une heure) et il reprend où il en était après une coupure ou un redémarrage (morceaux déjà envoyés gardés dans
// .nuage/envois/<id>.json, objet déjà complet relu au lieu d'être renvoyé). Le verrou de la Galerie n'est pris que pour
// écrire les fiches, jamais pendant un envoi.
//
//   node nuage.mjs envoyer [--config C]          tout ce qui est sur le Mac et pas encore confirmé en ligne, puis le cache
//   node nuage.mjs migrer --essai [--config C]   ce que la migration enverrait (ESSAI <id> <octets> <clé>), rien n'est écrit
//   node nuage.mjs migrer [--config C]           la migration de l'existant : le même envoi, erreurs d'il y a moins d'une
//                                               heure comprises
//   node nuage.mjs rapatrier <id>... [--config C] récupère les originaux qui ne sont plus sur le Mac
//
// Avancement : GALERIE/.nuage/etat.json { migration: { total, faits, octets_total, octets_faits, debut, maj, erreurs, pid,
// passe: { debut, octets }, fini_le } } ; journal : GALERIE/.nuage/journal.jsonl. Sortie : ENVOYE <id> <octets>, ERREUR
// <id> <code>, puis FIN ... ; OCCUPE (un autre envoi tourne) ; BLOQUE HORS_LIGNE (pas de connexion ou pas de clé).
import fs from 'node:fs';
import { lireConfig, isoZurich } from './lib/commun.mjs';
import { Galerie, dossierGalerie, ID_GALERIE } from './lib/galerie.mjs';
import { R2, stockageDe } from './lib/r2.mjs';
import { arriere, envoyerFiche, prendreVerrouNuage, ecrireEtatNuage, lireEtatNuage, journalNuage, cleOriginal } from './lib/nuage.mjs';
import { passerCache } from './cache.mjs';

const say = (l) => process.stdout.write(l + '\n');
const argv = process.argv.slice(2);
const iC = argv.indexOf('--config');
const config = lireConfig(iC >= 0 ? argv[iC + 1] : undefined);
const pos = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--config');
const cmd = pos[0];
const g = new Galerie(dossierGalerie(config));

async function envoyer({ toutes }) {
  const r2 = R2.depuis(config);
  if (!r2) { say("BLOQUE HORS_LIGNE je n'ai pas la clé du stockage en ligne"); return 2; }
  const liberer = prendreVerrouNuage(g);
  if (!liberer) { say('OCCUPE un envoi tourne déjà'); return 0; }
  try {
    const j = await r2.joignable();
    if (!j.ok) { journalNuage(g, 'injoignable', { code: j.code }); say('BLOQUE HORS_LIGNE pas de connexion au stockage en ligne'); return 2; }
    let liste = arriere(g, { toutes });
    if (liste.length) {
      ecrireEtatNuage(g, (e) => {
        const m = e.migration;
        const octets = liste.reduce((n, f) => n + (f.taille || 0), 0);
        // Une migration interrompue (coupure, redémarrage) reprend ses compteurs ; sinon une nouvelle commence.
        if (m && !m.fini_le) e.migration = { ...m, total: m.faits + liste.length, octets_total: m.octets_faits + octets, pid: process.pid, maj: isoZurich(), passe: { debut: isoZurich(), octets: m.octets_faits } };
        else e.migration = { total: liste.length, faits: 0, octets_total: octets, octets_faits: 0, debut: isoZurich(), maj: isoZurich(), erreurs: 0, pid: process.pid, passe: { debut: isoZurich(), octets: 0 }, fini_le: null };
      });
    }
    let horsLigne = false;
    const tentes = new Set();
    while (liste.length && !horsLigne) {
      for (const f of liste) {
        tentes.add(f.id);
        const base = lireEtatNuage(g).migration?.octets_faits || 0;
        let derniere = 0;
        const progression = (n) => {
          if (Date.now() - derniere < 2000) return;
          derniere = Date.now();
          ecrireEtatNuage(g, (e) => { if (e.migration) { e.migration.octets_faits = base + n; e.migration.maj = isoZurich(); } });
        };
        try {
          const r = await envoyerFiche(r2, g, f.id, { progression });
          ecrireEtatNuage(g, (e) => { if (e.migration) { e.migration.faits++; e.migration.octets_faits = base + (f.taille || 0); e.migration.maj = isoZurich(); } });
          say(r.absent ? `PARTI ${f.id}` : `ENVOYE ${f.id} ${r.octets}${r.deja ? ' deja=1' : ''}`);
        } catch (e) {
          ecrireEtatNuage(g, (x) => { if (x.migration) { x.migration.erreurs++; x.migration.octets_faits = base; x.migration.maj = isoZurich(); } });
          say(`ERREUR ${f.id} ${e.code || 'inconnu'}`);
          if (e.code === 'RESEAU') { horsLigne = true; break; }
        }
      }
      // Ce qui est arrivé pendant l'envoi part aussi (jamais deux fois le même dans un passage).
      liste = horsLigne ? [] : arriere(g, { toutes }).filter((f) => !tentes.has(f.id));
      if (liste.length) {
        const octets = liste.reduce((n, f) => n + (f.taille || 0), 0);
        ecrireEtatNuage(g, (e) => { if (e.migration) { e.migration.total += liste.length; e.migration.octets_total += octets; } });
      }
    }
    const reste = arriere(g, { toutes: true }).length;
    ecrireEtatNuage(g, (e) => { if (e.migration && !reste) { e.migration.fini_le = isoZurich(); e.migration.pid = null; } else if (e.migration) e.migration.pid = null; });
    const m = lireEtatNuage(g).migration;
    // Le cache après les envois (et toutes les heures : le serveur relance ce passage même sans rien à envoyer).
    const c = horsLigne ? null : await passerCache(config, { dire: say });
    say(`FIN faits=${m?.faits ?? 0} total=${m?.total ?? 0} erreurs=${m?.erreurs ?? 0} reste=${reste}${c ? ` cache_retires=${c.retires.length}` : ''}${horsLigne ? ' hors_ligne=1' : ''}`);
    return horsLigne ? 2 : 0;
  } finally { liberer(); }
}

function essai() {
  const liste = arriere(g, { toutes: true });
  for (const f of liste) say(`ESSAI ${f.id} ${f.taille || 0} ${f.distant?.cle || cleOriginal(f)}`);
  const octets = liste.reduce((n, f) => n + (f.taille || 0), 0);
  say(`FIN total=${liste.length} octets=${octets} essai=1`);
  return 0;
}

async function rapatrier() {
  const ids = pos.slice(1);
  if (!ids.length || ids.some((x) => !ID_GALERIE.test(x) || !g.fiche(x))) { say("BLOQUE INCONNU ce fichier n'est plus dans ta Galerie"); return 2; }
  const r2 = R2.depuis(config);
  if (!r2) { say("BLOQUE HORS_LIGNE je n'ai pas la clé du stockage en ligne"); return 2; }
  const absents = ids.filter((x) => !fs.existsSync(g.chemin(g.fiche(x))));
  const r = await g.rapatrier(r2, absents, { progression: () => {} });
  for (const x of absents) say(`RAPATRIE ${x}`);
  say(`FIN rapatries=${r.rapatries} octets=${r.octets}`);
  return 0;
}

let code;
try {
  if (!stockageDe(config)) { say("BLOQUE TYPE la Galerie en ligne n'est pas réglée pour ce studio"); code = 2; }
  else if (cmd === 'envoyer') code = await envoyer({ toutes: false });
  else if (cmd === 'migrer' && argv.includes('--essai')) code = essai();
  else if (cmd === 'migrer') code = await envoyer({ toutes: true });
  else if (cmd === 'rapatrier') code = await rapatrier();
  else { say('BLOQUE USAGE envoyer | migrer [--essai] | rapatrier <id>...'); code = 2; }
} catch (e) {
  process.stderr.write(`erreur : ${e.stack || e.message}\n`);
  say(e.code === 'RESEAU' ? 'BLOQUE HORS_LIGNE pas de connexion au stockage en ligne' : `ERREUR ${e.code || 'inconnu'}`);
  code = e.code === 'RESEAU' ? 2 : 1;
}
process.exitCode = code;
