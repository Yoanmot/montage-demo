#!/usr/bin/env node
// La Galerie en ligne de commande (lot 15, CONTRAT-STUDIO.md section 18). Appelée par le serveur du studio (boutons
// du client) et par les agents (head of content, monteur, carrousel) pour lire le stock. Toute écriture qui touche le
// dossier média prend le verrou du rangement, puis celui de la Galerie ; rien n'est écrit de mémoire.
//
//   node galerie.mjs lister [--pour <slug>] [--config C]                  -> JSON : les fichiers, leur description, la règle des 3 vidéos (null : pas de règle chez ce client)
//   node galerie.mjs lister ... --tout                                     -> les faces caméra et les écrans de l'ordinateur aussi
//   node galerie.mjs montrer <id> [--config C]                            -> JSON : une fiche
//   node galerie.mjs chercher "<ses mots>" [--config C]                   -> JSON : les fichiers qui répondent à ce qu'il voit
//                                                                            ou entend dans le plan, le meilleur d'abord (tous types)
//   node galerie.mjs rattraper [--appliquer] [--config C]                 -> ORPHELINE / RECLASSE / RELANCE / A_DECRIRE puis OK ... :
//                                                                            remise à jour d'une Galerie d'avant le 06/12/2026 (simulation sans --appliquer)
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
// Galerie d'abord (studio de Yoan, réglage « galerie_d_abord ») :
//   node galerie.mjs entrer <chemin>... [--plan P | --sans-tournage] [--config C] -> ENTRE <id> <type> <nom> ; DOUBLON <id> <nom> ;
//                                                                            LAISSE <code> <nom> : les fichiers arrivés (dossier
//                                                                            d'arrivée seulement) entrent tels quels
//   node galerie.mjs type <id> <face|ecran|b-roll> [--config C]           -> TYPE <id> <type> ; les liens des contenus suivent
//   node galerie.mjs choisir <slug> <id> [<id>...] [--config C]           -> POSE ... ; les fichiers choisis par le client
//   node galerie.mjs trier <slug> --depuis <choix.json> [--config C]      -> CORBEILLE <id> / GARDE <id> ; fin de montage
//   node galerie.mjs ajouter ... --type <face|ecran|b-roll>                -> le type choisi par le client à l'envoi
//
// Galerie en ligne (studio de Yoan, réglage « stockage », contrat 18.2 ter) :
//   node galerie.mjs entrer --distant <clé> [--billet <clé du billet>] [--id <id>] [--nom <nom>] [--arrive-le <date>]
//                                                                          -> ENTRE <id> <type> <nom> ; DOUBLON <id> <nom> ;
//                                                                            CORBEILLE <raison> <nom> ; LAISSE <code> <nom>
//   poser, choisir, relier-stock : un original qui n'est plus sur le Mac est d'abord récupéré (RAPATRIE <id>) ;
//   supprimer, trier : l'original en ligne part dans la corbeille en ligne (30 jours).
//
// Sortie : une ligne par effet, puis « OK ... » ; un refus : « BLOQUE <CODE> <phrase> » et le code 2.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { lireConfig, lireJson, ecrireJson, prendreVerrou, SLUG, typeFichier, isoZurich, outil, sonder, sourceEnregistreur, venuDInternet, quarantaine, estICloud, estSansDonnees } from './lib/commun.mjs';
import { typeParLeNom, formatEcranDeTelephone } from './lib/analyse.mjs';
import { vignettes, imagePhoto } from './lib/sens.mjs';
import { Media } from './lib/media.mjs';
import { Galerie, dossierGalerie, ID_GALERIE, validerDescription, ecart, postes, plansEffectifs, relierStock, ecrireChoixPlan,
  infosEntree, lienVersId, reservationsStock, brollsPartages, regle3Videos, ECART_MIN, sonsActifs, estSon, sousDossier, resumeSon, chercherSons,
  galerieDAbord, tournageAuMoment, jourDe, TYPES_VIDEO, bloquantsSuppression, avecExercices, sousDossierPour, chercherGalerie, seDecrit } from './lib/galerie.mjs';
import { typeParDescription } from './lib/type-description.mjs';
import { lancerReperageEnFond } from './versions.mjs';
import { R2, stockageDe } from './lib/r2.mjs';
import { entrerDepuisLeNuage } from './lib/arrivee-distante.mjs';
import { cleCorbeille, journalNuage } from './lib/nuage.mjs';

const say = (l) => process.stdout.write(l + '\n');
const bloque = (code, phrase) => { say(`BLOQUE ${code} ${phrase}`); return 2; };

function args(argv) {
  const o = { pos: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (['--config', '--pour', '--slug', '--slide', '--depuis', '--par', '--action', '--debut', '--fin', '--cherche', '--nom', '--genre', '--type', '--plan', '--distant', '--billet', '--id'].includes(a)) o[a.slice(2)] = argv[++i];
    else if (a === '--arrive-le') o.arriveLe = argv[++i];
    else if (a === '--envoi') o.envoi = true;
    else if (a === '--a-ranger') o.aRanger = true;
    else if (a === '--sans-tournage') o.sansTournage = true;
    else if (a === '--tout') o.tout = true;
    else if (a === '--appliquer') o.appliquer = true;
    else o.pos.push(a);
  }
  return o;
}

const o = args(process.argv.slice(2));
const config = lireConfig(o.config);
const galerie = new Galerie(dossierGalerie(config));
// Test d'accroches (19/12/2026) : un rush face caméra posé dans un contenu à versions d'essai, repéré en fond.
galerie.apresFace = (slug, chemin) => lancerReperageEnFond(config, slug, chemin);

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
// propositions et le monteur. Réglage absent ou faux (témoin) : bloqué comme avant.
const choixLibre = () => o.par === 'toi' && brollsPartages(config);
const partage = brollsPartages(config);
// Sans la règle des 3 vidéos (Yoan 06/12/2026, Romain 07/12/2026) : aucun plan n'est bloqué ni écarté par elle.
const regle = regle3Videos(config);
const contenuExiste = (slug) => SLUG.test(slug) && fs.existsSync(path.join(config.depot, 'contenus', slug));

// Galerie en ligne : les originaux de ces fichiers qui ne sont plus sur le Mac sont récupérés avant d'être posés (jamais
// un lien vers rien). Sans le réglage « stockage » : rien (un fichier absent reste refusé comme avant).
const stockage = stockageDe(config);
let r2Ici = null;
const r2 = () => {
  r2Ici ||= stockage ? R2.depuis(config) : null;
  if (!r2Ici) throw Object.assign(new Error('pas de clé'), { code: 'HORS_LIGNE' });
  return r2Ici;
};
async function rapatrierSiBesoin(ids) {
  if (!stockage) return;
  const absents = [...new Set(ids)].filter((x) => { const f = galerie.fiche(x); return f?.distant && !fs.existsSync(galerie.chemin(f)); });
  if (!absents.length) return;
  await galerie.rapatrier(r2(), absents);
  for (const x of absents) say(`RAPATRIE ${x}`);
}

function lister() {
  const sorties = postes(config.depot);
  const reservations = reservationsStock(config.depot);
  const pour = o.pour && SLUG.test(o.pour) ? o.pour : null;
  // Ni les faces caméra ni les écrans de l'ordinateur (Galerie d'abord) : ce ne sont pas des plans à reprendre dans une
  // autre vidéo ; --tout les montre aussi (un fichier que le client nomme lui-même). Un écran de téléphone est un b-roll.
  const fichiers = galerie.index().fichiers.filter((f) => o.tout || (f.type !== 'face' && f.type !== 'ecran')).map((f) => {
    const { fichier, vignettes: v, ...reste } = f;
    return { ...reste, ecart: ecart(f, config.depot, { pour, sorties, reservations, partage, regle }) };
  });
  say(JSON.stringify({ version: 1, regle: regle ? { ecart_min_videos: ECART_MIN } : null, fichiers }, null, 2));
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
        // Galerie d'abord (studio de Yoan) : une vidéo ajoutée est regardée comme une arrivée (vignette nette, type, titre),
        // sauf le type choisi par le client à l'envoi (--type : face, ecran, b-roll), qui reste le sien. Posé dans la
        // fiche dès sa première écriture : jamais un b-roll provisoire que le serveur mettrait en description.
        preparer: galerieDAbord(config) && infos.type !== 'son' ? (f) => {
          const voulu = TYPES_VIDEO.includes(o.type) && f.type !== 'photo' ? o.type : null;
          f.analyse = { etat: 'a_faire', le: isoZurich() };
          f.origine = { ...(f.origine || {}), jour: jourDe(new Date(f.pris_le || Date.now())),
            // Ajouté depuis la page d'un tournage : rattaché à ce plan.
            ...(o.plan && /^[A-Za-z0-9-]{1,64}$/.test(o.plan) ? { tournage: o.plan } : {}) };
          if (voulu) { f.type = voulu; f.type_par = 'toi'; f.type_raison = 'choisi'; }
          else if (f.type !== 'photo') { const t = typeParLeNom(nom, 'video'); f.type = t.type; f.type_raison = t.raison; f.type_par = 'studio'; }
        } : null,
      });
      say(fiche.doublon ? `DOUBLON ${fiche.id} ${fiche.type} déjà dans la Galerie` : `AJOUTE ${fiche.id} ${fiche.type}`);
      if (o.slug) {
        if (slide()) for (const autre of photosDeLaSlide(o.slug, slide())) if (autre !== fiche.id) galerie.delier(config.media, o.slug, autre, { slide: slide(), media });
        // Le type choisi à l'envoi (--type) décide du dossier ; sinon la vidéo principale d'un reel sans face caméra.
        const sous = TYPES_VIDEO.includes(o.type) ? sousDossier(fiche.type) : sousDossierPour(config, o.slug, fiche, { slide: slide() });
        const pose = galerie.lier(config.media, o.slug, fiche.id, { slide: slide(), source: 'toi', media, sous });
        say(`POSE ${fiche.id} -> ${o.slug}/${path.basename(path.dirname(pose))}`);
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

async function poser() {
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
    const e = ecart(f, config.depot, { pour: slug, partage, regle });
    if (!e.reutilisable) return bloque(e.raison === 'reserve' ? 'RESERVE' : 'RECENT', e.raison === 'reserve'
      ? 'ce plan sert déjà à un autre contenu pas encore posté' : `ce plan est passé dans une vidéo trop récente : attends encore ${e.attendre} vidéo${e.attendre > 1 ? 's' : ''}`);
  }
  await rapatrierSiBesoin([id]);
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    let chemin;
    const sous = sousDossierPour(config, slug, f, { slide: slide() });
    try {
      if (slide()) for (const autre of photosDeLaSlide(slug, slide())) if (autre !== id) galerie.delier(config.media, slug, autre, { slide: slide(), media });
      chemin = galerie.lier(config.media, slug, id, { slide: slide(), source: 'toi', media, sous });
    } finally { media.fermer(); }
    say(`POSE ${id} -> ${slug}/${path.basename(path.dirname(chemin))}`);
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

// Galerie en ligne : avant la Corbeille, l'original en ligne est copié dans `corbeille/` (rien n'est encore effacé) ;
// après, l'objet d'origine est effacé ; un refus (utilisé) retire la copie. Rend la clé de la copie, ou null.
async function copierEnCorbeille(f) {
  if (!stockage || !f?.distant?.cle) return null;
  const vers = cleCorbeille(f.id, f.nom_origine || path.basename(f.distant.cle));
  await r2().copier(f.distant.cle, vers);
  return vers;
}
async function finirCorbeille(f, vers, fait) {
  if (!vers) return;
  if (fait) {
    await r2().effacer(f.distant.cle);
    journalNuage(galerie, 'corbeille_en_ligne', { id: f.id, de: f.distant.cle, vers, taille: f.taille || 0 });
  } else await r2().effacer(vers).catch(() => {});
}

async function supprimer() {
  const id = o.pos[1];
  if (!ID_GALERIE.test(String(id || '')) || !galerie.fiche(id)) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  const f0 = galerie.fiche(id);
  // Galerie en ligne : refusé avant toute copie en ligne (sans le réglage, le refus vient de la Galerie comme avant).
  if (stockage && galerieDAbord(config) && bloquantsSuppression(f0, config.depot).length) return bloque('UTILISE', bloquantsSuppression(f0, config.depot)[0]);
  const enLigne = galerieDAbord(config) ? await copierEnCorbeille(f0) : null;
  let fait = false;
  try {
    return avecVerrouMedia(() => {
    try {
      // Galerie d'abord (studio de Yoan) : jamais d'effacement définitif, le fichier part dans la Corbeille du Mac
      // (Galerie en ligne : dans la corbeille en ligne).
      if (galerieDAbord(config)) {
        const r = galerie.mettreALaCorbeille(id, { mediaRacine: config.media, depot: config.depot, corbeille: config.corbeille, enLigne });
        fait = true;
        say(`CORBEILLE ${id} octets=${r.taille}${enLigne ? ' en_ligne=1' : ''}`);
        say(`OK id=${id}`);
        return 0;
      }
      const octets = galerie.supprimer(id, { mediaRacine: config.media, depot: config.depot });
      say(`SUPPRIME ${id} octets=${octets}`);
      say(`OK id=${id}`);
      return 0;
    } catch (e) {
      if (e.code === 'UTILISE') return bloque('UTILISE', e.slug);
      throw e;
    }
  });
  } finally { await finirCorbeille(f0, enLigne, fait); }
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
  // Ajoutée à la main sans avoir été écoutée : sa description dit s'il parle à la caméra (réglage galerie_analyse).
  const f2 = galerie.fiche(id);
  if (config.typeParDescription && f2?.type === 'b-roll' && f2.type_par !== 'toi' && !(f2.utilisations || []).length && typeParDescription(f2.description) === 'face') {
    galerie.completer(id, (x) => { x.type = 'face'; x.type_raison = 'description'; x.type_par = 'studio'; x.titre_auto = x.titre_auto || x.description?.titre || null; });
    say(`TYPE ${id} face`);
  }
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
    const e = ecart(f, config.depot, { pour: slug, partage, regle });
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

async function relier() {
  const slug = o.pos[1];
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  await rapatrierSiBesoin((plansEffectifs(config, slug, { galerie }) || []).filter((p) => p.etat === 'stock').map((p) => p.stock.id));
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

// ---------------------------------------------------------------- la Galerie d'abord (studio de Yoan)

// Un fichier arrivé dans le dossier d'arrivée (ses Téléchargements : AirDrop, enregistreur ; chez Yoan depuis le 03/12,
// le dossier « Studio » d'iCloud Drive) entre dans la Galerie tel
// quel, rattaché au plan de tournage en cours à son arrivée (sinon à son jour). Seulement un fichier posé directement
// dans le dossier d'arrivée, une vidéo ou une photo, jamais un téléchargement venu d'internet. Le serveur ne le donne
// qu'une fois arrivé en entier (arriveesPertinentes).
async function entrerDistant() {
  if (!galerieDAbord(config)) return bloque('TYPE', "la Galerie d'abord n'est pas réglée pour ce studio");
  if (!stockage) return bloque('TYPE', "la Galerie en ligne n'est pas réglée pour ce studio");
  const plan = o.plan && /^[A-Za-z0-9-]{1,64}$/.test(o.plan) ? o.plan : o.sansTournage ? null : undefined;
  const r = await entrerDepuisLeNuage({ config, galerie, r2: r2(), cle: o.distant, billet: o.billet || null, id: o.id || null,
    nom: o.nom || null, arriveLe: o.arriveLe || null, plan });
  say(r.ligne);
  say(r.code === 'ENTRE' ? `OK id=${r.id}` : 'OK n=0');
  return 0;
}

function entrer() {
  if (o.distant) return entrerDistant();
  if (!galerieDAbord(config)) return bloque('TYPE', "la Galerie d'abord n'est pas réglée pour ce studio");
  const sources = o.pos.slice(1);
  if (!sources.length) return bloque('FICHIER', 'je ne trouve pas ce fichier');
  const racine = config.arrivees && fs.existsSync(config.arrivees) ? fs.realpathSync(config.arrivees) : null;
  // Plusieurs fichiers d'un coup (un envoi AirDrop en entier) : un seul lancement, un seul verrou. Un fichier refusé est
  // dit (« LAISSE <code> <nom> ») et les autres entrent.
  const prets = [];
  for (const source of sources) {
    const nom = path.basename(String(source));
    const laisse = (code) => say(`LAISSE ${code} ${nom}`);
    if (!fs.existsSync(source) || !fs.statSync(source).isFile() || fs.lstatSync(source).isSymbolicLink()) { laisse('FICHIER'); continue; }
    const reel = fs.realpathSync(source);
    if (!racine || path.dirname(reel) !== racine) { laisse('FICHIER'); continue; }
    const genre = typeFichier(nom);
    if ((genre !== 'photo' && genre !== 'video') || nom.startsWith('.')) { laisse('FORMAT'); continue; }
    if (venuDInternet(reel)) { laisse('FORMAT'); continue; }
    // iCloud Drive : un fichier pas encore sur le Mac n'est ni lu ni déplacé (le serveur le redemande à iCloud).
    if (estICloud(racine) && estSansDonnees(reel)) { laisse('ICLOUD'); continue; }
    const infos = infosEntree(reel, nom);
    if (!infos) { laisse('ILLISIBLE'); continue; }
    // L'instant d'arrivée : celui de la réception AirDrop (quarantaine), sinon la dernière écriture du fichier.
    const st = fs.statSync(reel);
    const q = quarantaine(reel);
    const quand = q && /sharingd/i.test(q.agent) && q.quand ? q.quand : Math.max(st.mtimeMs, st.ctimeMs);
    prets.push({ reel, nom, infos, quand, t: typeParLeNom(nom, genre), src: sourceEnregistreur(nom) });
  }
  if (!prets.length) return 0;
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    try {
      for (const x of prets) {
        // --plan : le plan dont la fenêtre de tournage l'a fait entrer (le serveur le sait) ; --sans-tournage : arrivé hors
        // tournage dans le dossier d'iCloud Drive (rattaché à son jour) ; sinon le plan en cours.
        const tournage = o.plan && /^[A-Za-z0-9-]{1,64}$/.test(o.plan) ? o.plan : o.sansTournage ? null : tournageAuMoment(config, x.quand);
        const fiche = galerie.entrer(x.reel, { ...x.infos, type: x.t.type, type_raison: x.t.raison, nom_origine: x.nom, arrive_le: x.quand,
          origine: { genre: 'arrivee', tournage, jour: jourDe(x.infos.date || new Date(x.quand)), paire: x.src?.horodatage || null, source: x.src?.source || null } }, { media });
        say(fiche.doublon ? `DOUBLON ${fiche.id} ${x.nom}` : `ENTRE ${fiche.id} ${fiche.type} ${x.nom}`);
      }
    } finally { media.fermer(); }
    say(`OK n=${prets.length}`);
    return 0;
  });
}

// Le client corrige le type d'une vidéo (face caméra, écran, b-roll) : les liens des contenus passent dans le bon dossier.
function changerType() {
  const [, id, type] = o.pos;
  if (!ID_GALERIE.test(String(id || '')) || !galerie.fiche(id)) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  const exercice = type === 'exercice' && avecExercices(config);
  if (!TYPES_VIDEO.includes(type) && !exercice) return bloque('TYPE', 'face, ecran ou b-roll');
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    try {
      const f = galerie.changerType(id, exercice ? 'b-roll' : type, { mediaRacine: config.media, media, par: o.par === 'studio' ? 'studio' : 'toi',
        categorie: avecExercices(config) && (exercice || type === 'b-roll') ? type : null });
      say(`TYPE ${id} ${f.type}`);
    } catch (e) {
      if (e.code === 'TYPE') return bloque('TYPE', "ce n'est pas une vidéo");
      throw e;
    } finally { media.fermer(); }
    say(`OK id=${id}`);
    return 0;
  });
}

// Le choix du client dans « Choisir dans la Galerie » (onglet Montage) : chaque fichier est posé dans le contenu, au
// dossier de son type (face/, ecran/, b-roll/, photos/), par lien. Son choix : la règle des 3 vidéos ne bloque pas.
async function choisir() {
  const [, slug, ...ids] = o.pos;
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  if (!ids.length || ids.some((x) => !ID_GALERIE.test(x) || !galerie.fiche(x))) return bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  if (ids.some((x) => galerie.fiche(x).type === 'son')) return bloque('TYPE', "un son se demande au monteur");
  await rapatrierSiBesoin(ids);
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    try {
      // Un à un, dans l'ordre du choix : la première vidéo d'un reel sans face caméra devient sa vidéo principale (face/),
      // les suivantes sont des plans en plus (sousDossierPour regarde face/ après chaque lien).
      for (const x of [...new Set(ids)]) {
        const f = galerie.fiche(x);
        const pose = galerie.lier(config.media, slug, x, { source: 'toi', media, sous: sousDossierPour(config, slug, f) });
        say(`POSE ${x} -> ${slug}/${path.basename(path.dirname(pose))}`);
      }
    } finally { media.fermer(); }
    say(`OK slug=${slug} n=${ids.length}`);
    return 0;
  });
}

// La fin de montage (Galerie d'abord) : pour chaque fichier du contenu, « garder » (il reste dans la Galerie) ou
// « supprimer » (il part dans la Corbeille du Mac, récupérable). Un fichier dont se sert un autre contenu pas encore
// posté n'est jamais supprimé (« GARDE <id> utilise <slug> »). Le bilan est écrit dans STUDIO_HOME/fin-montage/<slug>.json.
async function trier() {
  const slug = o.pos[1];
  if (!contenuExiste(slug)) return bloque('CONTENU', 'je ne trouve pas ce contenu');
  let choix;
  try { choix = JSON.parse(fs.readFileSync(o.depuis, 'utf8'))?.choix; } catch { return bloque('USAGE', 'choix illisibles'); }
  if (!choix || typeof choix !== 'object') return bloque('USAGE', 'choix illisibles');
  const ids = Object.keys(choix);
  if (ids.some((x) => !ID_GALERIE.test(x) || !['garder', 'supprimer'].includes(choix[x]))) return bloque('USAGE', 'choix illisibles');
  // Galerie en ligne : les originaux en ligne de ce qui part sont d'abord copiés dans la corbeille en ligne.
  const copies = new Map();
  for (const x of ids) {
    const f = choix[x] === 'supprimer' ? galerie.fiche(x) : null;
    if (f && !bloquantsSuppression(f, config.depot).filter((s) => s !== slug).length) { const v = await copierEnCorbeille(f); if (v) copies.set(x, { f, v }); }
  }
  const faits = new Set();
  try {
  return avecVerrouMedia(() => {
    const media = new Media(config.media);
    media.galerie = galerie;
    media.ouvrir('galerie', null);
    const bilan = [];
    try {
      for (const x of ids) {
        const f = galerie.fiche(x);
        if (!f) { bilan.push({ id: x, choix: 'absent' }); say(`ABSENT ${x}`); continue; }
        const base = { id: x, type: f.type, nom_origine: f.nom_origine || null, taille: f.taille || 0 };
        if (choix[x] === 'garder') { bilan.push({ ...base, choix: 'garder' }); say(`GARDE ${x}`); continue; }
        const autres = bloquantsSuppression(f, config.depot).filter((s) => s !== slug);
        if (autres.length) { bilan.push({ ...base, choix: 'garder', utilise: autres[0] }); say(`GARDE ${x} utilise ${autres[0]}`); continue; }
        const r = galerie.mettreALaCorbeille(x, { mediaRacine: config.media, depot: config.depot, corbeille: config.corbeille, pour: slug, media, enLigne: copies.get(x)?.v || null });
        faits.add(x);
        bilan.push({ ...base, choix: 'corbeille' });
        say(`CORBEILLE ${x} ${r.taille}`);
      }
    } finally { media.fermer(); }
    const fin = path.join(config.home, 'fin-montage', `${slug}.json`);
    fs.mkdirSync(path.dirname(fin), { recursive: true });
    ecrireJson(fin, { version: 1, slug, le: isoZurich(), fichiers: bilan });
    say(`OK slug=${slug} corbeille=${bilan.filter((b) => b.choix === 'corbeille').length} garde=${bilan.filter((b) => b.choix === 'garder').length}`);
    return 0;
  });
  } finally { for (const [x, { f, v }] of copies) await finirCorbeille(f, v, faits.has(x)); }
}

// Chercher avec les mots du client (06/12/2026) : ce qu'il voit dans le plan ou ce qu'il y entend, sans le titre exact.
// Tous les types (face caméra et écran compris, ils se nomment aussi) ; le meilleur d'abord.
function chercher() {
  const q = o.pos.slice(1).join(' ').trim();
  if (!q) return bloque('USAGE', 'chercher "<ses mots>"');
  const trouves = chercherGalerie(galerie.index().fichiers, q, { max: 8 });
  say(JSON.stringify({ version: 1, cherche: q, fichiers: trouves.map(({ f, score, trouve }) => ({
    id: f.id, type: f.type, score, trouve_dans: trouve, titre: f.description?.titre || f.titre_auto || f.son?.nom || null,
    duree_s: f.duree_s ?? null, orientation: f.orientation || null, nom_origine: f.nom_origine || null,
    ce_qu_on_voit: f.description?.ce_qu_on_voit || null, entendu: f.parole?.debut ? f.parole.debut.slice(0, 200) : null,
    passages: f.description?.passages || [], contenus: [...new Set((f.utilisations || []).map((u) => u.slug))],
    chemin: path.join(galerie.racine, f.fichier),
  })) }, null, 2));
  return 0;
}

// Le rattrapage d'une Galerie remplie avant le 06/12/2026 (à lancer une fois, après la mise à jour du studio) :
//  1. une fiche dont le fichier n'existe plus (et qui ne sert à aucun contenu) est mise de côté dans .orphelines/ ;
//  2. un enregistrement de l'écran du téléphone typé face caméra par le studio redevient un b-roll (le client n'a pas
//     choisi son type) ; un contenu qui s'en sert garde son lien où il est (son utilisation note l'ancien dossier) ;
//  3. un écran ou une face caméra en échec de description (consigne d'une photo) repart à décrire ;
//  4. dit ce que le serveur va décrire (A_DECRIRE), sans rien lancer : il les met en file de lui-même.
// Sans --appliquer : rien n'est écrit, les mêmes lignes sont dites (simulation).
function rattraper() {
  const ecrire = o.appliquer === true;
  const fiches = galerie.fiches();
  let orphelines = 0, reclasses = 0, erreurs = 0;
  const deCote = [];
  for (const f of fiches) {
    if (!f.fichier || fs.existsSync(galerie.chemin(f))) continue;
    if ((f.utilisations || []).length) { say(`ORPHELINE_UTILISEE ${f.id} ${f.nom_origine || ''} (laissée)`); continue; }
    say(`ORPHELINE ${f.id} ${f.type} ${f.nom_origine || ''}`);
    orphelines++; deCote.push(f.id);
  }
  const aReclasser = [];
  for (const f of fiches) {
    if (deCote.includes(f.id) || !TYPES_VIDEO.includes(f.type) || f.type === 'b-roll' || f.type_par === 'toi') continue;
    if (!fs.existsSync(galerie.chemin(f))) continue;
    const parNom = typeParLeNom(f.nom_origine, 'video');
    const tel = parNom.raison === 'ecran_telephone' || (!parNom.sur && formatEcranDeTelephone(sonder(galerie.chemin(f))));
    if (!tel) continue;
    const liens = (f.utilisations || []).filter((u) => !u.slide).map((u) => `${u.slug}/${sousDossier(u.type || f.type)}`);
    say(`RECLASSE ${f.id} ${f.type} -> b-roll ${f.nom_origine || ''}${liens.length ? ` (lien laissé dans ${liens.join(', ')})` : ''}`);
    aReclasser.push(f.id); reclasses++;
  }
  const aRelancer = fiches.filter((f) => !deCote.includes(f.id) && f.description_erreur && !f.description
    && (f.type === 'face' || f.type === 'ecran' || aReclasser.includes(f.id))).map((f) => f.id);
  for (const id of aRelancer) { say(`RELANCE ${id}`); erreurs++; }
  if (ecrire && (deCote.length || aReclasser.length || aRelancer.length)) {
    galerie.sousVerrou(() => {
      if (deCote.length) {
        const d = path.join(galerie.racine, '.orphelines');
        fs.mkdirSync(d, { recursive: true });
        for (const id of deCote) {
          const de = path.join(galerie.fichesD, `${id}.json`);
          if (fs.existsSync(de)) fs.renameSync(de, path.join(d, `${id}.json`));
        }
      }
      for (const id of aReclasser) {
        const f = galerie.fiche(id);
        if (!f || f.type_par === 'toi') continue;
        const avant = f.type;
        f.utilisations = (f.utilisations || []).map((u) => (u.slide ? u : { ...u, type: u.type || avant }));
        f.type = 'b-roll'; f.type_raison = 'ecran_telephone'; f.type_par = 'studio'; f.type_le = isoZurich();
        if (f.description_erreur) f.description_erreur = null;
        galerie.ecrireFiche(f);
      }
      for (const id of aRelancer) {
        const f = galerie.fiche(id);
        if (f && f.description_erreur && !f.description) { f.description_erreur = null; galerie.ecrireFiche(f); }
      }
    });
  }
  // Ce que le serveur va décrire ensuite (mêmes règles que sa file : type décrit chez ce client, analyse finie).
  const apres = ecrire ? galerie.fiches() : fiches.filter((f) => !deCote.includes(f.id)).map((f) => (aReclasser.includes(f.id)
    ? { ...f, type: 'b-roll', type_raison: 'ecran_telephone' } : aRelancer.includes(f.id) ? { ...f, description_erreur: null } : f));
  const aDecrire = apres.filter((f) => seDecrit(f, config) && !f.description && !f.description_erreur && fs.existsSync(galerie.chemin(f))
    && (!f.analyse || ['faite', 'erreur'].includes(f.analyse.etat)));
  for (const f of aDecrire) say(`A_DECRIRE ${f.id} ${f.type} ${f.nom_origine || ''}`);
  say(`OK orphelines=${orphelines} reclasses=${reclasses} relances=${erreurs} a_decrire=${aDecrire.length}${ecrire ? '' : ' simulation=1'}`);
  return 0;
}

let code;
try {
  const cmd = o.pos[0];
  if (cmd === 'lister') code = lister();
  else if (cmd === 'montrer') { const f = galerie.fiche(o.pos[1]); code = f ? (say(JSON.stringify(f, null, 2)), 0) : bloque('INCONNU', "ce fichier n'est plus dans ta Galerie"); }
  else if (cmd === 'ajouter') code = ajouter();
  else if (cmd === 'poser') code = await poser();
  else if (cmd === 'retirer') code = retirer();
  else if (cmd === 'supprimer') code = await supprimer();
  else if (cmd === 'decrire') code = decrire();
  else if (cmd === 'plan') code = plan();
  else if (cmd === 'plans') code = plans();
  else if (cmd === 'relier-stock') code = await relier();
  else if (cmd === 'sons') code = sons();
  else if (cmd === 'son') code = regler();
  else if (cmd === 'entrer') code = await entrer();
  else if (cmd === 'type') code = changerType();
  else if (cmd === 'choisir') code = await choisir();
  else if (cmd === 'trier') code = await trier();
  else if (cmd === 'chercher') code = chercher();
  else if (cmd === 'rattraper') code = rattraper();
  else if (cmd === 'reindexer') { galerie.sousVerrou(() => {}); say(`OK fichiers=${galerie.index().fichiers.length} le=${isoZurich()}`); code = 0; }
  else code = bloque('USAGE', 'lister | montrer | chercher | ajouter | poser | retirer | supprimer | decrire | plan | plans | relier-stock | sons | son | rattraper | reindexer');
} catch (e) {
  process.stderr.write(`erreur : ${e.stack || e.message}\n`);
  if (e.code === 'OCCUPE') code = bloque('OCCUPE', 'la Galerie est occupée, réessaie dans un instant');
  // Galerie en ligne : l'original n'est plus sur le Mac et le stockage en ligne ne répond pas (ou pas de clé).
  else if (e.code === 'HORS_LIGNE' || e.code === 'RESEAU') code = bloque('HORS_LIGNE', 'pas de connexion au stockage en ligne');
  else if (e.code === 'DISTANT') code = bloque('DISTANT', "ce fichier est en ligne : il faut d'abord le récupérer");
  // Supprimé entre la vérification et l'écriture (une suppression passée juste avant) : un refus clair, pas un plantage.
  else if (e.code === 'INCONNU') code = bloque('INCONNU', "ce fichier n'est plus dans ta Galerie");
  else code = 1;
}
process.exitCode = code;
