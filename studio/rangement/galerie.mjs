#!/usr/bin/env node
// La Galerie en ligne de commande (lot 15, CONTRAT-STUDIO.md section 18). Appelée par le serveur du studio (boutons
// du client) et par les agents (head of content, monteur, carrousel) pour lire le stock. Toute écriture qui touche le
// dossier média prend le verrou du rangement, puis celui de la Galerie ; rien n'est écrit de mémoire.
//
//   node galerie.mjs lister [--pour <slug>] [--config C]                  -> JSON : les fichiers, leur description, la règle des 3 vidéos
//   node galerie.mjs montrer <id> [--config C]                            -> JSON : une fiche
//   node galerie.mjs ajouter <chemin> (--envoi | --a-ranger) [--slug S [--slide N]] [--config C]
//                                                                          -> AJOUTE <id> <photo|b-roll> [puis POSE ...]
//   node galerie.mjs poser <slug> <id> [--slide N] [--config C]           -> POSE <id> -> <slug>/<b-roll|photos>
//   node galerie.mjs retirer <slug> <id> [--slide N] [--config C]         -> RETIRE <id> <slug>
//   node galerie.mjs supprimer <id> [--config C]                          -> SUPPRIME <id> octets=<n> ; BLOQUE UTILISE <slug>
//   node galerie.mjs decrire <id> --depuis <fichier.json> [--par toi] [--action <id>] [--config C]
//                                                                          -> DECRIT <id> ; BLOQUE SCHEMA <pourquoi>
//   node galerie.mjs plan <slug> <n> tourner|stock|proposition [<id>] [--debut s --fin s] [--config C]
//                                                                          -> PLAN <slug> <n> <stock|a_tourner>
//   node galerie.mjs plans <slug> [--config C]                            -> JSON : les plans effectifs du brief
//   node galerie.mjs relier-stock <slug> [--config C]                     -> LIE / DELIE ... puis FIN
//   node galerie.mjs sons [--cherche <texte>] [--config C]                -> JSON : les sons (nom, genre, durée, chemin), le
//                                                                            meilleur d'abord si --cherche (studio de Yoan)
//   node galerie.mjs son <id> [--nom <nom>] [--genre bruitage|musique] [--config C]
//                                                                          -> SON <id> ; renomme un son ou change son genre
//   node galerie.mjs reindexer [--config C]
//
// Sortie : une ligne par effet, puis « OK ... » ; un refus : « BLOQUE <CODE> <phrase> » et le code 2.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { lireConfig, lireJson, prendreVerrou, SLUG, typeFichier, isoZurich, outil } from './lib/commun.mjs';
import { vignettes, imagePhoto } from './lib/sens.mjs';
import { Media } from './lib/media.mjs';
import { Galerie, dossierGalerie, ID_GALERIE, validerDescription, ecart, postes, plansEffectifs, relierStock, ecrireChoixPlan,
  infosEntree, lienVersId, reservationsStock, brollsPartages, sonsActifs, estSon, sousDossier, resumeSon, chercherSons } from './lib/galerie.mjs';

const say = (l) => process.stdout.write(l + '\n');
const bloque = (code, phrase) => { say(`BLOQUE ${code} ${phrase}`); return 2; };

function args(argv) {
  const o = { pos: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (['--config', '--pour', '--slug', '--slide', '--depuis', '--par', '--action', '--debut', '--fin', '--cherche', '--nom', '--genre'].includes(a)) o[a.slice(2)] = argv[++i];
    else if (a === '--envoi') o.envoi = true;
    else if (a === '--a-ranger') o.aRanger = true;
    else o.pos.push(a);
  }
  return o;
}

const o = args(process.argv.slice(2));
const config = lireConfig(o.config);
const galerie = new Galerie(dossierGalerie(config));

function avecVerrouMedia(fn) {
  const liberer = prendreVerrou(config.media);
  if (!liberer) return bloque('OCCUPE', 'un rangement est en cours, réessaie dans un instant');
  try { return fn(); } finally { liberer(); }
}

const slide = () => (o.slide != null ? Number(o.slide) : null);
function exigerSlide() {
  const n = slide();
  return n == null || (Number.isInteger(n) && n >= 1 && n <= 99);
}
// Le client choisit lui-même (bouton du studio, « --par toi ») chez un client qui partage ses b-rolls (réglage
// « reutiliser_brolls », studio de Yoan) : la règle des 3 vidéos ne bloque pas, elle reste une préférence pour les
// propositions et le monteur. Chez Romain (réglage absent ou faux) : bloqué comme avant.
const choixLibre = () => o.par === 'toi' && brollsPartages(config);
const partage = brollsPartages(config);
const contenuExiste = (slug) => SLUG.test(slug) && fs.existsSync(path.join(config.depot, 'contenus', slug));

function lister() {
  const sorties = postes(config.depot);
  const reservations = reservationsStock(config.depot);
  const pour = o.pour && SLUG.test(o.pour) ? o.pour : null;
  const fichiers = galerie.index().fichiers.map((f) => {
    const { fichier, vignettes: v, ...reste } = f;
    return { ...reste, ecart: ecart(f, config.depot, { pour, sorties, reservations, partage }) };
  });
  say(JSON.stringify({ version: 1, regle: { ecart_min_videos: 3 }, fichiers }, null, 2));
  return 0;
}

function ajouter() {
  const source = o.pos[1];
  if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) return bloque('FICHIER', 'je ne trouve pas ce fichier');
  // Seulement un fichier envoyé depuis le studio (<home>/envois/) ou mis de côté par le rangement (_a-ranger/) : jamais
  // un fichier pris ailleurs sur le Mac.
  const reel = fs.realpathSync(source);
  const permis = o.envoi ? path.join(config.home, 'envois') : o.aRanger ? path.join(config.media, '_a-ranger') : null;
  const racine = permis && fs.existsSync(permis) ? fs.realpathSync(permis) : null;
  if (!racine || !reel.startsWith(racine + path.sep)) return bloque('FICHIER', 'je ne trouve pas ce fichier');
  if (o.slug && !contenuExiste(o.slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  if (!exigerSlide()) return bloque('SLIDE', 'je ne trouve pas cette slide');
  const nom = path.basename(reel);
  const genre = typeFichier(nom);
  const son = sonsActifs(config) && estSon(nom);
  if (genre !== 'photo' && genre !== 'video' && !son) return bloque('FORMAT', "ce n'est ni une photo ni une vidéo");
  if (son && o.slug) return bloque('TYPE', "un son entre dans la Galerie, pas dans un contenu");
  const infos = infosEntree(reel, nom, { sons: son });
  if (!infos) return son ? bloque('SON_ILLISIBLE', "je n'arrive pas à lire ce son") : bloque('ILLISIBLE', "je n'arrive pas à lire cette vidéo");
  if (o.slug && slide() && infos.type !== 'photo') return bloque('TYPE', "une slide prend une photo, pas une vidéo");
  // Un son AIFF devient un WAV (même son, sans perte) : le navigateur du studio ne lit pas l'AIFF.
  let entree = reel;
  if (son && /\.aiff?$/i.test(nom)) {
    entree = path.join(path.dirname(reel), `${path.basename(reel).replace(/\.aiff?$/i, '')}.son-galerie.wav`);
    const r = spawnSync(outil('ffmpeg'), ['-nostdin', '-v', 'error', '-y', '-i', reel, '-c:a', 'pcm_s24le', entree], { encoding: 'utf8' });
    if (r.status !== 0 || !fs.existsSync(entree)) { fs.rmSync(entree, { force: true }); return bloque('SON_ILLISIBLE', "je n'arrive pas à lire ce son"); }
    fs.rmSync(reel, { force: true });
    infos.ext = '.wav';
  }
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    let fiche;
    try {
      if (o.aRanger) media.retirerDeARanger(nom);
      fiche = galerie.ajouter(entree, { ...infos, nom_origine: nom, origine: { genre: 'ajout' } }, {
        media,
        vignettes: (fichier, id) => {
          if (infos.type === 'son') return [];
          fs.mkdirSync(galerie.vignettesD, { recursive: true });
          return infos.type === 'photo' ? imagePhoto(fichier, path.join(galerie.vignettesD, `${id}.jpg`))
            : vignettes(fichier, infos.duree, path.join(galerie.vignettesD, id));
        },
      });
      say(fiche.doublon ? `DOUBLON ${fiche.id} ${fiche.type} déjà dans la Galerie` : `AJOUTE ${fiche.id} ${fiche.type}`);
      if (o.slug) {
        if (slide()) for (const autre of photosDeLaSlide(o.slug, slide())) if (autre !== fiche.id) galerie.delier(config.media, o.slug, autre, { slide: slide(), media });
        galerie.lier(config.media, o.slug, fiche.id, { slide: slide(), source: 'toi', media });
        say(`POSE ${fiche.id} -> ${o.slug}/${sousDossier(fiche.type)}`);
      }
    } finally { media.fermer(); }
    say(`OK id=${fiche.id} type=${fiche.type}${fiche.doublon ? ' doublon=1' : ''}`);
    return 0;
  });
}

function photosDeLaSlide(slug, n) {
  let noms = [];
  try { noms = fs.readdirSync(path.join(config.media, slug, 'photos')); } catch { return []; }
  return noms.map(lienVersId).filter((l) => l && l.slide === n).map((l) => l.id);
}

function poser() {
  const [, slug, id] = o.pos;
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  if (!ID_GALERIE.test(String(id || '')) || !galerie.fiche(id)) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  if (!exigerSlide()) return bloque('SLIDE', 'je ne trouve pas cette slide');
  const f = galerie.fiche(id);
  if (slide() && f.type !== 'photo') return bloque('TYPE', "une slide prend une photo, pas une vidéo");
  if (f.type === 'son' && !sonsActifs(config)) return bloque('TYPE', "ce n'est ni une photo ni une vidéo");
  // La règle des 3 vidéos (b-roll) : jamais reposé à moins de 3 vidéos postées d'écart, ni s'il sert à un autre
  // contenu pas encore posté.
  if (f.type === 'b-roll' && !choixLibre()) {
    const e = ecart(f, config.depot, { pour: slug, partage });
    if (!e.reutilisable) return bloque(e.raison === 'reserve' ? 'RESERVE' : 'RECENT', e.raison === 'reserve'
      ? 'ce plan sert déjà à un autre contenu pas encore posté' : `ce plan est passé dans une vidéo trop récente : attends encore ${e.attendre} vidéo${e.attendre > 1 ? 's' : ''}`);
  }
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    let chemin;
    try {
      if (slide()) for (const autre of photosDeLaSlide(slug, slide())) if (autre !== id) galerie.delier(config.media, slug, autre, { slide: slide(), media });
      chemin = galerie.lier(config.media, slug, id, { slide: slide(), source: 'toi', media });
    } finally { media.fermer(); }
    say(`POSE ${id} -> ${slug}/${sousDossier(f.type)}`);
    // Un son : le chemin du lien, à écrire tel quel dans le plan de montage (« fichier »).
    if (f.type === 'son') say(`CHEMIN ${chemin}`);
    say(`OK id=${id}`);
    return 0;
  });
}

function retirer() {
  const [, slug, id] = o.pos;
  if (!SLUG.test(String(slug || ''))) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  if (!ID_GALERIE.test(String(id || ''))) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    let n;
    try { n = galerie.delier(config.media, slug, id, { slide: slide(), media }); } finally { media.fermer(); }
    say(`RETIRE ${id} ${slug} liens=${n}`);
    say(`OK id=${id}`);
    return 0;
  });
}

function supprimer() {
  const id = o.pos[1];
  if (!ID_GALERIE.test(String(id || '')) || !galerie.fiche(id)) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  return avecVerrouMedia(() => {
    try {
      const octets = galerie.supprimer(id, { mediaRacine: config.media, depot: config.depot });
      say(`SUPPRIME ${id} octets=${octets}`);
      say(`OK id=${id}`);
      return 0;
    } catch (e) {
      if (e.code === 'UTILISE') return bloque('UTILISE', e.slug);
      throw e;
    }
  });
}

function decrire() {
  const id = o.pos[1];
  const f = ID_GALERIE.test(String(id || '')) ? galerie.fiche(id) : null;
  if (!f) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  let brut;
  try { brut = fs.readFileSync(o.depuis, 'utf8'); } catch { return bloque('SCHEMA', 'description illisible'); }
  const v = validerDescription(brut, { type: f.type, duree_s: f.duree_s });
  if (!v.ok) return bloque('SCHEMA', v.pourquoi);
  galerie.decrire(id, v.description, { par: o.par === 'toi' ? 'toi' : 'studio', action: o.action || null });
  say(`DECRIT ${id}`);
  say(`OK id=${id}`);
  return 0;
}

function plan() {
  const [, slug, nBrut, choix, id] = o.pos;
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  const n = Number(nBrut);
  const plans = plansEffectifs(config, slug, { galerie });
  const p = plans?.find((x) => x.n === n);
  if (!p) return bloque('PLAN', 'je ne trouve pas ce plan dans ton brief');
  if (!['tourner', 'stock', 'proposition'].includes(choix)) return bloque('USAGE', 'plan <slug> <n> tourner|stock|proposition [<id>]');
  let ecrit;
  if (choix === 'tourner') ecrit = { choix: 'tourner' };
  else if (choix === 'proposition') ecrit = null;
  else {
    const f = ID_GALERIE.test(String(id || '')) ? galerie.fiche(id) : null;
    if (!f) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
    if (f.type !== p.type) return bloque('TYPE', p.type === 'photo' ? 'ce plan demande une photo' : 'ce plan demande une vidéo');
    const e = ecart(f, config.depot, { pour: slug, partage });
    if (!e.reutilisable && !choixLibre()) return bloque(e.raison === 'reserve' ? 'RESERVE' : 'RECENT', e.raison === 'reserve'
      ? 'ce plan sert déjà à un autre contenu pas encore posté' : `ce plan est passé dans une vidéo trop récente : attends encore ${e.attendre} vidéo${e.attendre > 1 ? 's' : ''}`);
    const debut = o.debut != null ? Number(o.debut) : null, fin = o.fin != null ? Number(o.fin) : null;
    ecrit = { choix: 'stock', id, debut: Number.isFinite(debut) ? debut : null, fin: Number.isFinite(fin) ? fin : null };
  }
  return avecVerrouMedia(() => {
    ecrireChoixPlan(config, slug, n, ecrit, { texte: p.texte });
    for (const l of relierStock(config, slug, { galerie })) say(l);
    const apres = plansEffectifs(config, slug, { galerie }).find((x) => x.n === n);
    say(`PLAN ${slug} ${n} ${apres.etat}`);
    say(`OK slug=${slug} n=${n} etat=${apres.etat}`);
    return 0;
  });
}

function plans() {
  const slug = o.pos[1];
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  say(JSON.stringify({ version: 1, slug, plans: plansEffectifs(config, slug, { galerie }) }, null, 2));
  return 0;
}

function relier() {
  const slug = o.pos[1];
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  return avecVerrouMedia(() => {
    const faits = relierStock(config, slug, { galerie });
    faits.forEach(say);
    say(`OK slug=${slug} changes=${faits.length}`);
    return 0;
  });
}

// Les sons de la Galerie (studio de Yoan) : la liste du monteur, ou ceux qui répondent à ce qu'il cherche.
function sons() {
  if (!sonsActifs(config)) return bloque('TYPE', "pas de sons dans cette Galerie");
  const tous = galerie.index().fichiers.filter((f) => f.type === 'son').map((f) => resumeSon(galerie, f));
  const liste = o.cherche ? chercherSons(tous, o.cherche) : tous;
  say(JSON.stringify({ version: 1, ...(o.cherche ? { cherche: o.cherche } : {}), sons: liste }, null, 2));
  return 0;
}

function regler() {
  const id = o.pos[1];
  if (!ID_GALERIE.test(String(id || '')) || !galerie.fiche(id)) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  if (galerie.fiche(id).type !== 'son' || !sonsActifs(config)) return bloque('TYPE', "ce n'est pas un son");
  try {
    const f = galerie.reglerSon(id, { nom: o.nom ?? null, genre: o.genre ?? null });
    say(`SON ${id} ${f.son.genre} ${f.son.nom}`);
    say(`OK id=${id}`);
    return 0;
  } catch (e) {
    if (e.code === 'NOM') return bloque('NOM', 'donne-lui un nom de deux lettres au moins');
    if (e.code === 'GENRE') return bloque('GENRE', 'bruitage ou musique');
    throw e;
  }
}

let code;
try {
  const cmd = o.pos[0];
  if (cmd === 'lister') code = lister();
  else if (cmd === 'montrer') { const f = galerie.fiche(o.pos[1]); code = f ? (say(JSON.stringify(f, null, 2)), 0) : bloque('INCONNU', "ce fichier n'est plus dans ta Galerie"); }
  else if (cmd === 'ajouter') code = ajouter();
  else if (cmd === 'poser') code = poser();
  else if (cmd === 'retirer') code = retirer();
  else if (cmd === 'supprimer') code = supprimer();
  else if (cmd === 'decrire') code = decrire();
  else if (cmd === 'plan') code = plan();
  else if (cmd === 'plans') code = plans();
  else if (cmd === 'relier-stock') code = relier();
  else if (cmd === 'sons') code = sons();
  else if (cmd === 'son') code = regler();
  else if (cmd === 'reindexer') { galerie.sousVerrou(() => {}); say(`OK fichiers=${galerie.index().fichiers.length} le=${isoZurich()}`); code = 0; }
  else code = bloque('USAGE', 'lister | montrer | ajouter | poser | retirer | supprimer | decrire | plan | plans | relier-stock | sons | son | reindexer');
} catch (e) {
  process.stderr.write(`erreur : ${e.stack || e.message}\n`);
  if (e.code === 'OCCUPE') code = bloque('OCCUPE', 'la Galerie est occupée, réessaie dans un instant');
  // Supprimé entre la vérification et l'écriture (une suppression passée juste avant) : un refus clair, pas un plantage.
  else if (e.code === 'INCONNU') code = bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  else code = 1;
}
process.exitCode = code;
