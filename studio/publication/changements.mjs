#!/usr/bin/env node
// Changer ce qui est déjà programmé (studio de Yoan, 01/12/2026, réglage `changer_programmation`, faux chez Romain).
// Une session (head of content) PROPOSE : déplacer un post, en inverser deux, en retirer un. Rien ne bouge avant le clic
// du client sur la carte que le studio affiche ; le serveur l'applique alors par zernio.py (deplacer, deprogrammer).
// Le client peut aussi le faire lui-même dans « Poster » (même chemin, sans session).
//
//   node changements.mjs programmes [--config C]                          -> JSON : ce qui est programmé (slug, titre, quand)
//   node changements.mjs proposer --config C --deplacer <slug> "AAAA-MM-JJ HH:MM" [--deplacer ...] [--retirer <slug> ...]
//                                                                          -> PROPOSE <id> ; BLOQUE <CODE> <phrase> (code 2)
//   node changements.mjs oublier [--config C]                             -> la proposition en attente est retirée
// Proposition : <home>/changements.json { version, en_attente: { id, le, changements: [{ slug, titre, action, de, a }] } | null,
// derniere: { id, statut, le } }. Une seule à la fois : une nouvelle remplace la précédente.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plateformesDe } from './plateformes.mjs';
import { dateZurich, quandLisible, lancerZernio, enSimulation, ErreurPublication, phrase, lireVerifier } from './publication.mjs';
import { contact } from '../serveur/client.mjs';

const lire = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const fichier = (home) => path.join(home, 'changements.json');
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const actif = (config) => config?.client?.changer_programmation === true;

function ecrire(home, j) {
  const f = fichier(home), t = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(t, JSON.stringify(j, null, 1));
  fs.renameSync(t, f);
}

// Ce qui est programmé maintenant, lu dans le registre (jamais de mémoire).
export function programmes(depot) {
  const reg = lire(path.join(depot, 'publications', 'registre.json'), {});
  const r = [];
  for (const [slug, e] of Object.entries(reg?.publications || {})) {
    const x = Object.values(plateformesDe(e)).find((p) => p.statut === 'programmé' && p.zernio_post);
    if (!x) continue;
    const etat = lire(path.join(depot, 'contenus', slug, 'etat.json'), {});
    r.push({ slug, titre: etat?.titre || slug, quand: x.prevu_le || null });
  }
  return r.sort((a, b) => String(a.quand).localeCompare(String(b.quand)));
}

// Contrôle une liste de changements demandés ; rend les changements complets (titre, date d'avant) ou lève.
export function preparer(demandes, depot, maintenant = new Date()) {
  if (!Array.isArray(demandes) || !demandes.length || demandes.length > 20) throw new ErreurPublication('RIEN_A_CHANGER', 'Rien à changer.');
  const prog = new Map(programmes(depot).map((p) => [p.slug, p]));
  const vus = new Set();
  return demandes.map((d) => {
    const p = prog.get(d?.slug);
    if (!SLUG.test(String(d?.slug || '')) || !p) throw new ErreurPublication('PAS_PROGRAMME', `« ${d?.slug || '?'} » n'est pas programmé (ou plus) : rien à changer.`);
    if (vus.has(d.slug)) throw new ErreurPublication('DOUBLE', `« ${p.titre} » est demandé deux fois.`);
    vus.add(d.slug);
    if (d.action === 'retirer') return { slug: d.slug, titre: p.titre, action: 'retirer', de: p.quand, a: null };
    if (d.action !== 'deplacer') throw new ErreurPublication('ACTION', 'Je ne connais pas ce changement.');
    const t = dateZurich(d.a);
    if (!t) throw new ErreurPublication('DATE_ILLISIBLE', "Je n'ai pas compris la date choisie.");
    if (t.getTime() < maintenant.getTime() + 15 * 60e3) throw new ErreurPublication('DATE_PASSEE', 'Choisis une heure dans au moins un quart d\'heure.');
    if (d.a === p.quand) throw new ErreurPublication('MEME_DATE', `« ${p.titre} » est déjà à cette date.`);
    return { slug: d.slug, titre: p.titre, action: 'deplacer', de: p.quand, a: d.a };
  });
}

export function phraseChangement(c) {
  return c.action === 'retirer' ? `« ${c.titre} » est retiré de la programmation (il était prévu ${quandLisible(c.de)}).`
    : `« ${c.titre} » passe ${c.de ? `de ${quandLisible(c.de)} à` : 'au'} ${quandLisible(c.a)}.`;
}

// La proposition en attente, seulement si elle tient encore (mêmes posts, mêmes dates qu'au moment de la proposer).
export function enAttente(home, depot, maintenant = new Date()) {
  const p = lire(fichier(home), null)?.en_attente;
  if (!p?.id || !Array.isArray(p.changements) || !p.changements.length) return null;
  const prog = new Map(programmes(depot).map((x) => [x.slug, x]));
  if (p.changements.some((c) => prog.get(c.slug)?.quand !== c.de)) return null;
  if (p.changements.some((c) => c.action === 'deplacer' && !(dateZurich(c.a)?.getTime() >= maintenant.getTime() + 10 * 60e3))) return null;
  return { ...p, phrases: p.changements.map(phraseChangement) };
}

export function proposer(home, depot, demandes, maintenant = new Date()) {
  const changements = preparer(demandes, depot, maintenant);
  const id = `c-${maintenant.toISOString().replace(/\D/g, '').slice(0, 17)}`;
  ecrire(home, { version: 1, en_attente: { id, le: maintenant.toISOString(), changements }, derniere: lire(fichier(home), {})?.derniere || null });
  return { id, changements };
}

export function clore(home, id, statut) {
  const j = lire(fichier(home), {}) || {};
  if (id && j.en_attente?.id !== id) return false;
  ecrire(home, { version: 1, en_attente: null, derniere: j.en_attente ? { id: j.en_attente.id, statut, le: new Date().toISOString() } : j.derniere || null });
  return true;
}

// Applique les changements un par un (après le clic). Rend { simulation, resultats: [{ slug, ok, message }], message }.
// Une erreur arrête les suivants : on ne laisse pas une série partir à l'aveugle, et on dit ce qui est fait.
export async function appliquer(changements, config, opts = {}) {
  const simulation = enSimulation(config);
  const executer = opts.executer || ((args, o) => lancerZernio(config, args, o));
  const resultats = [];
  for (const c of changements) {
    const args = c.action === 'retirer' ? ['deprogrammer', c.slug] : ['deplacer', c.slug, '--quand', c.a];
    const { code, sortie } = simulation ? await executer(args, { ecriture: false })
      : await executer([...args, '--envoyer', '--pousser'], { ecriture: true, timeoutMs: 5 * 60e3 });
    if (simulation && /^SIMULATION_OK$/m.test(sortie)) { resultats.push({ slug: c.slug, ok: true, message: `Simulation : ${phraseChangement(c)}` }); continue; }
    if (!simulation && code === 0 && /^FAIT$/m.test(sortie)) {
      const regle = /^REGLE_RESTEE /m.test(sortie) ? ` Le mot en commentaire n'a pas pu être retiré : préviens ${contact()}.` : '';
      resultats.push({ slug: c.slug, ok: true, message: phraseChangement(c) + regle });
      continue;
    }
    const b = lireVerifier(sortie).bloque[0] || '';
    const quoi = /moins de 5 minutes|en train de partir/.test(b) ? 'il part dans un instant, trop tard pour le changer.'
      : /n'est plus programmé|n'existe plus|rien de programmé/.test(b) ? "il n'est plus programmé."
        : code === 9 ? "la date a bougé mais quelque chose n'est pas comme prévu : regarde ce post dans ton compte avant l'heure."
          : `ça n'a pas marché (rien d'autre n'a été changé). Si ça recommence, préviens ${contact()}.`;
    resultats.push({ slug: c.slug, ok: false, message: `« ${c.titre} » : ${quoi}` });
    break;
  }
  const faits = resultats.filter((r) => r.ok).length;
  const restants = changements.length - resultats.length;
  return { simulation, resultats, complet: faits === changements.length,
    message: resultats.map((r) => r.message).join(' ') + (restants ? ` ${restants > 1 ? `Les ${restants} autres changements n'ont` : "L'autre changement n'a"} pas été fait${restants > 1 ? 's' : ''}.` : '') };
}

// ------------------------------------------------------------------ ligne de commande (les sessions)
function cli() {
  const a = process.argv.slice(2), cmd = a.shift();
  let conf = process.env.STUDIO_CONFIG || null;
  const demandes = [];
  const usage = () => { console.log('BLOQUE USAGE commande incomplète'); process.exit(2); };
  while (a.length) {
    const k = a.shift();
    if (k === '--config') conf = a.shift();
    else if (k === '--deplacer') { const slug = a.shift(), quand = a.shift(); if (!quand) usage(); demandes.push({ slug, action: 'deplacer', a: quand }); }
    else if (k === '--retirer') { const slug = a.shift(); if (!slug) usage(); demandes.push({ slug, action: 'retirer' }); }
    else usage();
  }
  if (!conf || !['programmes', 'proposer', 'oublier'].includes(cmd)) usage();
  const brut = lire(conf, {});
  const home = path.dirname(path.resolve(conf));
  const depot = path.resolve(String(brut.depot_hoc || path.join(home, 'head-of-content')).replace(/^~(?=\/)/, process.env.HOME || '~'));
  try {
    if (cmd === 'programmes') console.log(JSON.stringify(programmes(depot), null, 1));
    else if (cmd === 'oublier') { clore(home, null, 'oublie'); console.log('OK'); }
    else {
      const r = proposer(home, depot, demandes);
      for (const c of r.changements) console.log(phraseChangement(c));
      console.log(`PROPOSE ${r.id} (rien n'est changé : le studio affiche la proposition, le client la confirme d'un clic)`);
    }
  } catch (e) {
    console.log(`BLOQUE ${e.code || 'ERREUR'} ${e.message}`);
    process.exit(2);
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) cli();
