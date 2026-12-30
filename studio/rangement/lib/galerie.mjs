// La Galerie (lot 15 du studio, CONTRAT-STUDIO.md section 18) : les photos et les b-rolls gardés pour resservir,
// jamais la face caméra. Un fichier réel par élément dans GALERIE/fichiers/, une fiche JSON par élément dans
// GALERIE/fiches/, un index reconstruit après chaque écriture. Un contenu qui s'en sert le reçoit par lien physique
// (copie seulement si la Galerie est sur un autre disque) : archiver ou retirer le contenu n'efface que le lien.
//
// Toutes les écritures passent par ce module, sous le verrou de la Galerie (GALERIE/.galerie.lock), pris par un
// processus vivant ; jamais d'état dans la mémoire d'un modèle. Le serveur et les scripts lisent l'index.
import { typeParDescription } from './type-description.mjs';
import { genreDe } from './reconnaitre.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { lireJson, ecrireJson, isoZurich, lireDate, clipId, sonder, sonderAudio, typeFichier, deplacer, estLien, SLUG } from './commun.mjs';

export const ID_GALERIE = /^\d{8}-\d{6}-[a-z0-9]{4}$/;
// Le nom d'un lien dans un contenu : <id>.<ext>, ou slide-NN-<id>.<ext> pour la photo d'une slide de carrousel.
const NOM_LIEN = /^(?:slide-(\d{2})-)?(\d{8}-\d{6}-[a-z0-9]{4})\.[A-Za-z0-9]{2,5}$/;
export const brollsPartages = (config) => config?.reutiliserBrolls === true || config?.client?.reutiliser_brolls === true;
// La règle des 3 vidéos (réglage « regle_3_videos » du fichier du client, vraie si absent) : un b-roll ne revient pas à
// moins de 3 vidéos postées d'écart, ni s'il sert déjà à un autre contenu pas encore posté. Fausse chez Yoan (06/12/2026 :
// « je peux mettre un b-roll deux vidéos d'affilée, c'est moi qui choisis ») : aucun plan n'est plus écarté par elle,
// ni par le studio, ni par le monteur, ni par le head of content. Fausse aussi chez Romain depuis le 07/12/2026.
export const regle3Videos = (config) => !(config?.regle3Videos === false || config?.client?.regle_3_videos === false);
// Les sons (studio de Yoan, 30/11/2026, réglage « galerie_sons » du fichier du client) : bruitages et musiques importés
// pour le montage. Pas de vignette ni de description par une session : un nom tiré du nom du fichier, un genre proposé
// d'après la durée, retouchables. Faux chez Romain : un fichier audio est refusé comme avant.
export const sonsActifs = (config) => config?.galerieSons === true || config?.client?.galerie_sons === true;
export const EXT_SONS = new Set(['.mp3', '.wav', '.m4a', '.aiff', '.aif']);
export const estSon = (nom) => EXT_SONS.has(path.extname(String(nom || '')).toLowerCase());
export const GENRES_SON = ['bruitage', 'musique'];
export const BRUITAGE_MAX_S = 10;   // au-delà, proposé comme musique
export const genreSonPropose = (duree) => (Number(duree) > 0 && Number(duree) < BRUITAGE_MAX_S ? 'bruitage' : 'musique');
// « whoosh_grave-02 (1).wav » -> « Whoosh grave 02 ».
export function nomDeSon(nomFichier) {
  let t = path.basename(String(nomFichier || '')).replace(/\.[A-Za-z0-9]{2,5}$/, '');
  t = t.replace(/\s*\(\d+\)$/, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) t = 'Son';
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 80);
}
// Le dossier d'un contenu où arrive le lien d'un fichier de la Galerie. La face caméra et l'enregistrement d'écran
// (Galerie d'abord, studio de Yoan) vont là où le rangement les mettait : face/ et ecran/.
export const sousDossier = (type) => (type === 'photo' ? 'photos' : type === 'son' ? 'sons' : type === 'face' ? 'face'
  : type === 'ecran' ? 'ecran' : 'b-roll');
const SOUS_DOSSIERS = ['b-roll', 'photos', 'sons', 'face', 'ecran'];

// Le dossier où va le lien d'un fichier de la Galerie posé dans un contenu (2026-12-05). D'ordinaire celui de son type.
// Un reel sans face caméra n'a pas de « face caméra » : sa vidéo principale (face/, « Ta vidéo du reel » ou « Ta voix »)
// est une vidéo que la Galerie range en b-roll (un plan filmé sans parler, ou une voix sans visage). Tant que le contenu
// n'a pas de vidéo principale dans face/, la première de ces vidéos qu'on y pose devient la sienne (face/), sans changer
// le type de la fiche : le plan reste un b-roll partout ailleurs, seule son utilisation dans ce contenu est « face ».
// Une vidéo de plus, la principale posée, est un plan en plus. plans-texte : tout b-roll ; plans-voix : une voix
// seulement (parole sans visage), un plan muet reste un plan en plus.
export function sousDossierPour(config, slug, f, { slide = null } = {}) {
  const sous = sousDossier(f?.type);
  if (sous !== 'b-roll' || slide || !config?.depot || !config?.media || !SLUG.test(String(slug || ''))) return sous;
  const dossier = path.join(config.depot, 'contenus', slug);
  let md = null;
  try { md = fs.readFileSync(path.join(dossier, 'script.md'), 'utf8'); } catch { /* pas de brief */ }
  const genre = genreDe(lireJson(path.join(dossier, 'etat.json'), null), md);
  if (genre !== 'plans-texte' && !(genre === 'plans-voix' && f.type_raison === 'parole_sans_visage')) return sous;
  return aUneVideoPrincipale(config.media, slug) ? sous : 'face';
}

// Une vidéo d'origine dans face/ (pas une vidéo fabriquée par le montage, pas un dossier de montage).
export function aUneVideoPrincipale(mediaRacine, slug) {
  let noms = [];
  try { noms = fs.readdirSync(path.join(mediaRacine, slug, 'face'), { withFileTypes: true }); } catch { return false; }
  return noms.some((e) => !e.isDirectory() && !e.name.startsWith('.') && typeFichier(e.name) === 'video'
    && !/-monte(-\d+)?\.mp4$/i.test(e.name) && !/-coupe/i.test(e.name));
}

// ---------------------------------------------------------------- la Galerie d'abord (studio de Yoan, 30/11/2026)

// Réglage « galerie_d_abord » du fichier du client : tout ce qui arrive (AirDrop, Téléchargements, enregistreur) entre
// dans la Galerie, et le client choisit lui-même les fichiers de chaque vidéo. Faux chez Romain : le rangement
// automatique range comme avant.
// « galerie_d_abord: false » dans studio.config.json le coupe pour ce studio (retour au rangement, tests du rangement).
export const galerieDAbord = (config) => config?.brut?.galerie_d_abord !== false
  && (config?.galerieDAbord === true || (config?.galerieDAbord !== false && config?.client?.galerie_d_abord === true));
// Les types de la Galerie, lus dans le fichier du client (« galerie_types » : [{ id, nom }]) ; sans liste, ceux d'avant
// (photo, b-roll, et son quand le client garde des sons). Les vidéos se partagent face, ecran et b-roll.
export const TYPES_VIDEO = ['face', 'ecran', 'b-roll'];
const NOMS_TYPES = { face: 'Face caméra', ecran: 'Écran', 'b-roll': 'B-roll', exercice: 'Exercice', photo: 'Photo', son: 'Son' };
// « Exercice » (studio de Romain, 01/12/2026) : une famille de b-rolls, montrée à part. Le fichier reste un b-roll partout
// ailleurs (dossier du contenu, plans proposés, règle des 3 vidéos). Choix du client (categorie), sinon sa description.
// Les types qu'une session décrit (réglage « galerie_decrire » du fichier du client, 06/12/2026) : b-roll et photo par
// défaut (Romain : comme avant) ; Yoan y ajoute « ecran » (l'écran de son Mac). « face » est possible : une face caméra
// ne se décrit alors que tant qu'elle ne sert à aucun contenu (sinon elle se retrouve par ce qu'il y dit).
export const DECRITS_PAR_DEFAUT = ['b-roll', 'photo'];
export function typesDecrits(config) {
  const l = config?.decrireGalerie || config?.client?.galerie_decrire;
  return Array.isArray(l) && l.length ? l.filter((t) => ['b-roll', 'photo', 'ecran', 'face'].includes(t)) : DECRITS_PAR_DEFAUT;
}
export function seDecrit(f, config) {
  if (!f || !typesDecrits(config).includes(f.type)) return false;
  return f.type !== 'face' || !(f.utilisations || []).length;
}
export const avecExercices = (config) => (config?.typesGalerie || config?.client?.galerie_types || []).some((t) => t?.id === 'exercice');
export function typeVu(f, config) {
  if (f.type !== 'b-roll' || !avecExercices(config)) return f.type;
  if (f.categorie) return f.categorie === 'exercice' ? 'exercice' : 'b-roll';
  return typeParDescription(f.description) === 'exercice' ? 'exercice' : 'b-roll';
}
export function typesGalerie(config) {
  const l = config?.typesGalerie || config?.client?.galerie_types;
  if (Array.isArray(l) && l.length) {
    const r = l.filter((t) => t && /^[a-z][a-z-]{1,19}$/.test(String(t.id || ''))).map((t) => ({ id: t.id, nom: String(t.nom || NOMS_TYPES[t.id] || t.id) }));
    if (r.length) return r;
  }
  return [{ id: 'b-roll', nom: 'B-roll' }, { id: 'photo', nom: 'Photo' }, ...(sonsActifs(config) ? [{ id: 'son', nom: 'Son' }] : [])];
}

// Le plan de tournage auquel se rattache un fichier arrivé à l'instant `quand` (ms) : le plus récent créé avant lui,
// pas encore fini (7 jours au plus après sa création), ou fini depuis moins de `retard_h` heures (24 par défaut : un
// envoi en retard). Aucun : null (le fichier se rattache à son jour de tournage).
export function tournageAuMoment(config, quand) {
  const dossier = path.join(config.depot, 'tournages');
  let noms = [];
  try { noms = fs.readdirSync(dossier).filter((n) => n.endsWith('.json')); } catch { return null; }
  const retardMs = (Number(config.client?.rangement?.retard_h ?? config.retardH) > 0 ? Number(config.client?.rangement?.retard_h ?? config.retardH) : 24) * 3600e3;
  const plans = [];
  for (const n of noms) {
    const t = lireJson(path.join(dossier, n), null);
    const id = t?.id || n.replace(/\.json$/, '');
    const cree = lireDate(t?.cree_le)?.getTime();
    if (!cree || cree > quand) continue;
    const suivi = config.home ? lireJson(path.join(config.home, 'tournages', `${id}.json`), null) : null;
    const fini = lireDate(suivi?.valide_le)?.getTime() || null;
    const ouvert = fini ? quand <= fini + retardMs : quand - cree <= 7 * 86400e3;
    if (ouvert) plans.push({ id, cree });
  }
  return plans.sort((a, b) => b.cree - a.cree)[0]?.id || null;
}

// La fenêtre de tournage (Galerie d'abord, Yoan 30/11/2026) : seul ce qui arrive pendant un tournage entre tout seul
// dans la Galerie. Elle s'ouvre à la première action de tournage sur un plan (première prise cochée, « Préparer ton écran
// de tournage » : suivi.fenetre.ouverte_le) et se ferme à « Valider la fin du tournage » (fermee_le). Rend [{ id,
// ouverte, fermee }] en ms (fermee null : encore ouverte).
export function fenetresTournage(config) {
  const d = path.join(config.home, 'tournages');
  let noms = [];
  try { noms = fs.readdirSync(d).filter((n) => n.endsWith('.json')); } catch { return []; }
  const r = [];
  for (const n of noms) {
    const s = lireJson(path.join(d, n), null);
    const o = lireDate(s?.fenetre?.ouverte_le)?.getTime();
    if (!o) continue;
    r.push({ id: n.replace(/\.json$/, ''), ouverte: o, fermee: lireDate(s.fenetre.fermee_le)?.getTime() || null });
  }
  return r.sort((a, b) => b.ouverte - a.ouverte);
}
// Après la fermeture, un envoi en retard entre encore pendant ce délai si sa prise de vue tombe dans la fenêtre.
export const RETARD_FENETRE_MS = 6 * 3600e3;
// Le plan auquel va un fichier arrivé à `quand`, pris à `prise` (date de prise de vue de la vidéo ou de la photo, lue
// dans ses métadonnées ; null si inconnue) : celui dont la fenêtre était ouverte à son arrivée, sinon celui qu'il a filmé
// pendant sa fenêtre et envoyé moins de 6 h après la fermeture. null : hors tournage, il n'entre pas.
export function planDeLArrivee(fenetres, quand, prise, { retardMs = RETARD_FENETRE_MS } = {}) {
  const ouvert = fenetres.find((f) => quand >= f.ouverte && (f.fermee == null || quand <= f.fermee));
  if (ouvert) return ouvert.id;
  if (prise == null) return null;
  const tardif = fenetres.find((f) => f.fermee != null && quand > f.fermee && quand <= f.fermee + retardMs && prise >= f.ouverte && prise <= f.fermee);
  return tardif ? tardif.id : null;
}

// Le jour (Zurich) d'une date : « 2026-11-30 ».
export const jourDe = (d) => isoZurich(d instanceof Date ? d : new Date(d)).slice(0, 10);
export const ECART_MIN = 3;   // un b-roll ne revient pas à moins de 3 vidéos postées d'écart (Yoan, 2026-11-21)

export function dossierGalerie(config) {
  if (config.galerie) return config.galerie;
  return path.join(path.dirname(config.media), 'Galerie');
}

export function lienVersId(nom) {
  const m = NOM_LIEN.exec(String(nom || ''));
  return m ? { id: m[2], slide: m[1] ? Number(m[1]) : null } : null;
}

const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function lectureSeule(p) { try { fs.chmodSync(p, 0o444); } catch { /* disque qui ne le permet pas : rien de plus */ } }

// L'empreinte d'un fichier (sha256 de tout le fichier, lu par morceaux) : sert à reconnaître un doublon.
export function empreinteFichier(p) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(p, 'r');
  try {
    const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return `sha256:${h.digest('hex')}`;
}

// ---------------------------------------------------------------- le verrou

function vivant(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (k) { return k.code === 'EPERM'; }
}

// Attend le verrou (les écritures durent quelques millisecondes) ; null après `attenteMs`.
export function prendreVerrouGalerie(racine, { attenteMs = 8000 } = {}) {
  fs.mkdirSync(racine, { recursive: true });
  const p = path.join(racine, '.galerie.lock');
  const fin = Date.now() + attenteMs;
  for (;;) {
    try {
      const fd = fs.openSync(p, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      const liberer = () => { try { if (fs.readFileSync(p, 'utf8') === String(process.pid)) fs.unlinkSync(p); } catch {} };
      return liberer;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let pid = null;
      try { pid = Number(fs.readFileSync(p, 'utf8')); } catch { /* relâché entre-temps */ }
      if (pid === process.pid) return () => {};   // déjà tenu par ce processus (appel imbriqué)
      if (pid !== null && !vivant(pid)) { fs.rmSync(p, { force: true }); continue; }
      if (Date.now() > fin) return null;
      dormir(40);
    }
  }
}

export function verrouGaleriePris(racine) {
  try { return vivant(Number(fs.readFileSync(path.join(racine, '.galerie.lock'), 'utf8'))); } catch { return false; }
}

// ---------------------------------------------------------------- la description (schéma)

const TIRET_LONG = /\s*\u2014\s*/g;
const propre = (s, max) => String(s ?? '').replace(TIRET_LONG, ', ').replace(/\s+/g, ' ').trim().slice(0, max);

// Valide une description (sortie du modèle, ou retouche du client) avant toute écriture. Renvoie
// { ok, description } ou { ok: false, pourquoi }. Les champs inconnus sont retirés.
export function validerDescription(brut, { type, duree_s = null } = {}) {
  let d = brut;
  if (typeof d === 'string') {
    const t = d.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const i = t.indexOf('{'), j = t.lastIndexOf('}');
    if (i < 0 || j <= i) return { ok: false, pourquoi: 'pas de JSON' };
    try { d = JSON.parse(t.slice(i, j + 1)); } catch { return { ok: false, pourquoi: 'JSON illisible' }; }
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, pourquoi: 'pas un objet' };
  const r = {};
  for (const [k, max] of [['titre', 100], ['ce_qu_on_voit', 900], ['action', 900], ['lieu', 300], ['cadrage', 500]]) {
    const v = propre(d[k], max);
    if (!v) return { ok: false, pourquoi: `champ vide : ${k}` };
    r[k] = v;
  }
  if (r.titre.length < 3) return { ok: false, pourquoi: 'titre trop court' };
  // Le modèle écrit parfois « "true" » entre guillemets (vu en essai réel, deux fois de suite) : le sens est sûr, on le lit.
  const personne = typeof d.personne_a_l_image === 'string'
    ? ({ true: true, vrai: true, oui: true, false: false, faux: false, non: false })[d.personne_a_l_image.trim().toLowerCase()]
    : d.personne_a_l_image;
  if (typeof personne !== 'boolean') return { ok: false, pourquoi: 'personne_a_l_image doit être vrai ou faux' };
  r.personne_a_l_image = personne;
  const mots = Array.isArray(d.mots_cles) ? d.mots_cles.map((m) => propre(m, 40).toLowerCase()).filter(Boolean) : [];
  if (!mots.length) return { ok: false, pourquoi: 'mots_cles vide' };
  r.mots_cles = [...new Set(mots)].slice(0, 12);
  const passages = Array.isArray(d.passages) ? d.passages : [];
  if (type === 'photo') {
    r.passages = [];
  } else {
    const L = Number(duree_s) || null;
    r.passages = [];
    for (const p of passages) {
      // Des secondes écrites « 0,8 » entre guillemets (vu en essai réel) : la virgule française se lit comme un point.
      const nombre = (v) => Number(typeof v === 'string' ? v.trim().replace(',', '.') : v);
      const debut = Math.round(nombre(p?.debut) * 10) / 10, fin = Math.round(nombre(p?.fin) * 10) / 10;
      if (!Number.isFinite(debut) || !Number.isFinite(fin) || debut < 0 || fin <= debut) return { ok: false, pourquoi: 'passage illisible' };
      if (L && fin > L + 0.5) return { ok: false, pourquoi: 'passage après la fin du clip' };
      r.passages.push({ debut, fin: L ? Math.min(fin, Math.round(L * 10) / 10) : fin, ...(propre(p?.note, 200) ? { note: propre(p.note, 200) } : {}) });
    }
    // Une face caméra ou un écran (enregistrements longs) sans passage donné : le clip entier est utilisable.
    if (!r.passages.length && !passages.length && (type === 'face' || type === 'ecran') && L) r.passages.push({ debut: 0, fin: Math.round(L * 10) / 10 });
    if (!r.passages.length) return { ok: false, pourquoi: 'aucun passage utilisable' };
    r.passages.sort((a, b) => a.debut - b.debut);
  }
  return { ok: true, description: r };
}

// Le message de la courte session qui décrit un fichier (texte seulement ; les images sont jointes par le serveur).
export function consigneDescription(fiche, { prenom = 'la personne' } = {}) {
  // Toute vidéo (b-roll, écran, face caméra) se décrit comme un clip, avec ses passages ; seule une photo n'en a pas.
  // Avant le 06/12/2026, un écran ou une face caméra recevait la consigne d'une photo : réponse refusée deux fois.
  const video = fiche.type !== 'photo';
  const l = [
    `Tu décris ${video ? "un clip vidéo (des images prises à intervalles réguliers, l'instant de chacune est écrit juste avant)" : 'une photo'} de la Galerie de ${prenom}, un créateur de contenu qui filme son quotidien.`,
    "Cette description sert à retrouver ce fichier plus tard, quand un script demande un plan : sois concret et précis sur ce qu'on voit vraiment, n'invente rien.",
  ];
  if (fiche.type === 'ecran') l.push(`C'est un enregistrement de l'écran de son ordinateur : dis ce qui est affiché (le site ou l'appli, ce qu'il fait défiler ou ouvre, les textes lisibles, les noms de comptes).`);
  if (fiche.type === 'face') l.push(`${prenom} y parle face caméra : décris où il est, comment il est cadré et habillé, ce qu'on voit derrière lui.`);
  if (fiche.type === 'b-roll' && fiche.type_raison === 'ecran_telephone') l.push("C'est un enregistrement de l'écran de son téléphone : dis ce qui est affiché (l'appli, ce qui défile, les textes lisibles, les noms de comptes, le genre de vidéos ou de personnes qu'on voit passer).");
  const entendu = String(fiche.parole?.debut || '').replace(/\s+/g, ' ').trim();
  if (video && entendu) l.push(`Ce qu'on entend au début (transcrit, pour t'aider à comprendre ; ne le recopie pas, décris ce qu'on voit) : « ${entendu.slice(0, 300)} ».`);
  if (fiche.origine?.genre === 'tournage' && fiche.origine.ligne) {
    l.push(`Il a été filmé pour cette ligne d'un plan de tournage : « ${fiche.origine.ligne} ». Décris ce que tu vois, même si ça ne correspond pas à cette ligne.`);
  }
  if (video && fiche.duree_s) l.push(`Le clip dure ${fiche.duree_s} s.`);
  l.push('Réponds uniquement par un objet JSON, sans texte autour, en français, tutoiement quand tu parles de lui :');
  l.push(JSON.stringify({
    titre: 'ce qu\'on voit en quelques mots, comme un titre (« Barre chargée sur le rack, vue de côté »)',
    ce_qu_on_voit: 'une ou deux phrases',
    action: video ? 'ce qui bouge ou se passe, en deux phrases au plus (« Personne ne bouge : la caméra glisse... »)' : '« Aucune : photo. » ou ce que fait la personne',
    lieu: 'le lieu (« Ta salle, zone des racks. »)',
    cadrage: 'vertical ou horizontal, plan large, moyen ou serré, angle, place libre pour un texte',
    personne_a_l_image: true,
    passages: video ? [{ debut: 1.5, fin: 4, note: 'pourquoi ce passage est bon (net, stable)' }] : [],
    mots_cles: ['5 à 10 mots simples pour la recherche'],
  }, null, 1));
  l.push('« personne_a_l_image » : true si une personne est visible, sinon false (sans guillemets).');
  if (video) l.push('« passages » : les moments propres et utilisables (image nette, sans à-coup), au moins un ; « debut » et « fin » en secondes, des nombres (1.5, pas « 1,5 »).');
  l.push('Aucun tiret long.');
  return l.join('\n');
}

// ---------------------------------------------------------------- la Galerie

export class Galerie {
  constructor(racine) {
    this.racine = racine;
    this.fichesD = path.join(racine, 'fiches');
    this.fichiersD = path.join(racine, 'fichiers');
    this.vignettesD = path.join(racine, 'vignettes');
    this.indexP = path.join(racine, 'index.json');
  }

  fiche(id) {
    if (!ID_GALERIE.test(String(id || ''))) return null;
    return lireJson(path.join(this.fichesD, `${id}.json`), null);
  }
  chemin(f) { return path.join(this.racine, f.fichier); }

  fiches() {
    let noms = [];
    try { noms = fs.readdirSync(this.fichesD); } catch { return []; }
    return noms.filter((n) => n.endsWith('.json') && ID_GALERIE.test(n.slice(0, -5)))
      .map((n) => lireJson(path.join(this.fichesD, n), null)).filter((f) => f && f.id);
  }

  // L'index : les fiches, rangées de la plus récente à la plus ancienne (arrivée).
  index() { return lireJson(this.indexP, null) || { version: 1, maj: null, fichiers: [] }; }
  reindexer() {
    const fichiers = this.fiches().sort((a, b) => String(b.ajoute_le || '').localeCompare(String(a.ajoute_le || '')) || a.id.localeCompare(b.id));
    ecrireJson(this.indexP, { version: 1, maj: isoZurich(), fichiers });
    // L'index des sons pour le monteur (lisible d'un coup d'oeil : nom, genre, durée, chemin), seulement s'il y en a.
    const sons = fichiers.filter((f) => f.type === 'son');
    const sonsP = path.join(this.racine, 'sons.json');
    if (sons.length || fs.existsSync(sonsP)) ecrireJson(sonsP, { version: 1, maj: isoZurich(), sons: sons.map((f) => resumeSon(this, f)) });
    return fichiers;
  }

  ecrireFiche(f) {
    ecrireJson(path.join(this.fichesD, `${f.id}.json`), f);
  }

  // Exécute fn sous le verrou, puis reconstruit l'index.
  sousVerrou(fn) {
    const liberer = prendreVerrouGalerie(this.racine);
    if (!liberer) { const e = new Error('galerie occupée'); e.code = 'OCCUPE'; throw e; }
    try { const r = fn(); this.reindexer(); return r; } finally { liberer(); }
  }

  // Ajoute un fichier : il est DÉPLACÉ dans GALERIE/fichiers/ (déplacer: true) ou copié. Vignettes faites ici.
  // infos : { type, nom_origine, date, duree_s, orientation, origine }. Renvoie la fiche.
  // preparer(fiche) : la complète avant sa première écriture (type choisi, analyse à faire). Écrite en deux fois, le
  // serveur lisait entre les deux un b-roll provisoire sans analyse et mettait sa description en file (06/12/2026 :
  // 10 faces caméra et écrans décrits avec la consigne d'une photo, refusés).
  ajouter(source, infos, { copier = false, media = null, vignettes = null, preparer = null } = {}) {
    return this.sousVerrou(() => {
      // Le même fichier envoyé deux fois (AirDrop refait, deux « Ajouter ») : il n'entre qu'une fois, la fiche qui
      // existe sert (même taille, même contenu octet par octet). Le doublon ne reste pas où il était (sauf copie).
      const deja = this.memeFichier(source);
      if (deja) {
        if (!copier) { fs.rmSync(source, { force: true }); media?.noter({ op: 'galerie_doublon', id: deja.id, nom: path.basename(source) }); }
        return { ...deja, doublon: true };
      }
      const date = infos.date instanceof Date ? infos.date : (lireDate(infos.date) || new Date());
      let id;
      do { id = clipId(date); } while (fs.existsSync(path.join(this.fichesD, `${id}.json`)));
      const ext = infos.ext || path.extname(infos.nom_origine || source).toLowerCase() || path.extname(source).toLowerCase();
      const dest = path.join(this.fichiersD, `${id}${ext}`);
      fs.mkdirSync(this.fichiersD, { recursive: true });
      if (copier) fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
      else if (media) media.deplacer(source, dest, 'galerie');
      else deplacer(source, dest);
      // Lecture seule : un contenu le reçoit par lien physique (même fichier) ; un outil qui écrirait dans le lien
      // (recadrage d'une photo, réencodage sur place) changerait la Galerie et tous les autres contenus.
      lectureSeule(dest);
      const vigs = [];
      if (vignettes) {
        try {
          for (const [i, src] of vignettes(dest, id).entries()) {
            const v = path.join(this.vignettesD, infos.type === 'photo' ? `${id}.jpg` : `${id}-${i + 1}.jpg`);
            fs.mkdirSync(this.vignettesD, { recursive: true });
            if (src !== v) fs.copyFileSync(src, v);
            vigs.push(path.relative(this.racine, v));
          }
        } catch { /* sans vignette : la fiche reste lisible */ }
      }
      const f = {
        version: 1, id, type: infos.type, fichier: path.relative(this.racine, dest),
        nom_origine: infos.nom_origine || path.basename(source), taille: fs.statSync(dest).size, empreinte: empreinteFichier(dest),
        duree_s: infos.type === 'b-roll' || infos.type === 'son' ? (infos.duree_s ?? null) : null,
        orientation: infos.orientation || null,
        pris_le: isoZurich(date), ajoute_le: isoZurich(),
        origine: infos.origine || { genre: 'ajout' },
        vignettes: vigs, description: null, description_erreur: null, utilisations: [],
        ...(infos.type === 'son' ? { son: { nom: nomDeSon(infos.nom_origine || source), genre: genreSonPropose(infos.duree_s), par: 'studio' } } : {}),
      };
      if (preparer) preparer(f);
      this.ecrireFiche(f);
      media?.noter({ op: 'galerie_ajout', id, fichier: dest, vignettes: vigs.map((v) => path.join(this.racine, v)) });
      return f;
    });
  }

  // La Galerie d'abord (studio de Yoan) : un fichier arrivé entre tout de suite. Il est DÉPLACÉ dans fichiers/ (même
  // disque : un simple renommage), sa fiche est écrite sans vignette ni empreinte ; l'analyse (analyser.mjs) les complète
  // en fond. Un doublon (même taille, même contenu) n'entre pas et reste où il était. infos : { type, type_raison,
  // nom_origine, date, duree_s, orientation, origine, arrive_le }.
  entrer(source, infos, { media = null } = {}) {
    return this.sousVerrou(() => {
      const deja = this.memeFichier(source);
      if (deja) return { ...deja, doublon: true };
      const date = infos.date instanceof Date ? infos.date : (lireDate(infos.date) || new Date());
      let id;
      do { id = clipId(date); } while (fs.existsSync(path.join(this.fichesD, `${id}.json`)));
      const ext = path.extname(infos.nom_origine || source).toLowerCase();
      const dest = path.join(this.fichiersD, `${id}${ext}`);
      fs.mkdirSync(this.fichiersD, { recursive: true });
      if (media) media.deplacer(source, dest, 'galerie'); else deplacer(source, dest);
      lectureSeule(dest);
      const f = {
        version: 1, id, type: infos.type, type_raison: infos.type_raison || null, type_par: 'studio', fichier: path.relative(this.racine, dest),
        nom_origine: infos.nom_origine || path.basename(source), taille: fs.statSync(dest).size, empreinte: null,
        duree_s: infos.type === 'photo' ? null : (infos.duree_s ?? null), orientation: infos.orientation || null,
        pris_le: isoZurich(date), ajoute_le: isoZurich(), arrive_le: infos.arrive_le ? isoZurich(new Date(infos.arrive_le)) : isoZurich(),
        origine: infos.origine || { genre: 'arrivee' },
        vignettes: [], analyse: { etat: 'a_faire', le: isoZurich() }, titre_auto: null,
        description: null, description_erreur: null, utilisations: [],
      };
      this.ecrireFiche(f);
      media?.noter({ op: 'galerie_ajout', id, fichier: dest, vignettes: [] });
      return f;
    });
  }

  // Galerie en ligne (contrat 18.2 ter) : un fichier arrivé de l'iPhone dans le bucket entre sans être sur le Mac. La fiche
  // dit où il est en ligne (`distant`) ; `fichier` est la place qu'il prendra une fois téléchargé. `source` (une photo, déjà
  // téléchargée) y est déplacée tout de suite. L'id du billet est gardé s'il est libre. infos : { id, type, type_raison,
  // nom_origine, date, duree_s, orientation, origine, arrive_le, distant, empreinte }.
  entrerDistant(infos, { source = null } = {}) {
    return this.sousVerrou(() => {
      const date = infos.date instanceof Date ? infos.date : (lireDate(infos.date) || new Date());
      let id = ID_GALERIE.test(String(infos.id || '')) && !fs.existsSync(path.join(this.fichesD, `${infos.id}.json`)) ? infos.id : null;
      while (!id || fs.existsSync(path.join(this.fichesD, `${id}.json`))) id = clipId(date);
      const ext = path.extname(infos.nom_origine || '').toLowerCase();
      const dest = path.join(this.fichiersD, `${id}${ext}`);
      if (source) {
        fs.mkdirSync(this.fichiersD, { recursive: true });
        deplacer(source, dest);
        lectureSeule(dest);
      }
      const f = {
        version: 1, id, type: infos.type, type_raison: infos.type_raison || null, type_par: 'studio', fichier: path.relative(this.racine, dest),
        nom_origine: infos.nom_origine, taille: infos.distant?.taille ?? null, empreinte: infos.empreinte || null,
        duree_s: infos.type === 'photo' ? null : (infos.duree_s ?? null), orientation: infos.orientation || null,
        pris_le: isoZurich(date), ajoute_le: isoZurich(), arrive_le: infos.arrive_le ? isoZurich(new Date(infos.arrive_le)) : isoZurich(),
        origine: infos.origine || { genre: 'iphone' },
        vignettes: [], analyse: { etat: 'a_faire', le: isoZurich() }, titre_auto: null,
        description: null, description_erreur: null, utilisations: [],
        distant: infos.distant, legere: null,
      };
      this.ecrireFiche(f);
      return f;
    });
  }

  // Galerie en ligne : télécharge les originaux qui ne sont plus sur le Mac (reprise sur coupure, taille vérifiée par
  // r2.telecharger, empreinte comparée à la fiche). Le verrou n'est pris que pour écrire la fiche. progression(faits,
  // total) en octets. Rend { rapatries, octets }. Code ABSENT : une fiche sans fichier ni original en ligne.
  async rapatrier(r2, ids, { progression = null, signal = null } = {}) {
    const a = [...new Set(ids)].map((id) => this.fiche(id)).filter((f) => f && !fs.existsSync(this.chemin(f)));
    const sans = a.find((f) => !f.distant?.cle);
    if (sans) throw Object.assign(new Error(`${sans.id} n'est nulle part`), { code: 'ABSENT', id: sans.id });
    const total = a.reduce((n, f) => n + (Number(f.distant.taille) || 0), 0);
    let faits = 0;
    for (const f of a) {
      const dest = this.chemin(f);
      const r = await r2.telecharger(f.distant.cle, dest, { taille: f.distant.taille ?? null, signal,
        progression: progression ? (n) => progression(faits + n, total) : null });
      if (f.empreinte) {
        const e = empreinteFichier(dest);
        if (e !== f.empreinte) { fs.rmSync(dest, { force: true }); throw Object.assign(new Error("l'original récupéré n'est pas le bon"), { code: 'EMPREINTE', id: f.id }); }
      }
      lectureSeule(dest);
      faits += r.taille;
      this.completer(f.id, (x) => { x.cache = { ...(x.cache || {}), utilise_le: isoZurich() }; });
    }
    return { rapatries: a.length, octets: faits };
  }

  // Complète une fiche sous le verrou (analyse en fond) : fn(fiche) la modifie ; rien si elle est partie entre-temps.
  completer(id, fn) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) return null;
      fn(f);
      this.ecrireFiche(f);
      return f;
    });
  }

  // Change le type d'une vidéo (face caméra, écran, b-roll) : la fiche, puis le lien de chaque contenu qui s'en sert passe
  // dans le dossier du nouveau type (face/, ecran/, b-roll/). par : « toi » quand c'est le client. Code TYPE pour une
  // photo, un son, ou un type qui n'est pas une vidéo.
  changerType(id, type, { mediaRacine = null, media = null, par = 'toi', categorie = null } = {}) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) throw Object.assign(new Error('fichier inconnu'), { code: 'INCONNU' });
      if (!TYPES_VIDEO.includes(f.type) || !TYPES_VIDEO.includes(type)) throw Object.assign(new Error('pas une vidéo'), { code: 'TYPE' });
      const avant = f.type;
      // Chaque lien part du dossier de son utilisation (une vidéo principale d'un reel sans face caméra est dans face/
      // alors que sa fiche est un b-roll) : changer le type, même pour le même, remet tous les liens au dossier du type.
      const aDeplacer = (f.utilisations || []).some((u) => !u.slide && (u.type || avant) !== type);
      if ((avant !== type || aDeplacer) && mediaRacine) {
        for (const slug of [...new Set((f.utilisations || []).map((u) => u.slug))]) {
          const sources = [...new Set((f.utilisations || []).filter((u) => u.slug === slug && !u.slide).map((u) => sousDossier(u.type || avant)))];
          for (const sous of sources.length ? sources : [sousDossier(avant)]) {
            if (sous === sousDossier(type)) continue;
            const de = path.join(mediaRacine, slug, sous);
            let noms = [];
            try { noms = fs.readdirSync(de); } catch { continue; }
            for (const n of noms) {
              if (lienVersId(n)?.id !== id || lienVersId(n)?.slide) continue;
              const vers = path.join(mediaRacine, slug, sousDossier(type), n);
              fs.mkdirSync(path.dirname(vers), { recursive: true });
              if (!fs.existsSync(vers)) fs.renameSync(path.join(de, n), vers); else fs.rmSync(path.join(de, n), { force: true });
              media?.noter({ op: 'lien_galerie_type', de: path.join(de, n), vers, id });
            }
          }
        }
        f.utilisations = (f.utilisations || []).map((u) => ({ ...u, type }));
      }
      f.type = type;
      if (categorie) f.categorie = categorie; else if (type !== 'b-roll') delete f.categorie;
      f.type_par = par;
      f.type_le = isoZurich();
      this.ecrireFiche(f);
      return f;
    });
  }

  // Fin de montage (Galerie d'abord) : le fichier part dans la Corbeille du Mac (récupérable), jamais effacé. Refusé
  // (code UTILISE) si un autre contenu pas encore posté s'en sert ; `pour` (le contenu dont le montage est fini) ne compte
  // pas. Les liens des contenus (celui-ci et ceux déjà postés) sont retirés, la fiche et les vignettes partent ; une ligne
  // est gardée dans corbeille.json. Renvoie { vers, taille }.
  // Galerie en ligne (contrat 18.2 ter) : `enLigne` = l'objet est déjà copié dans la corbeille en ligne (clé) ; l'original
  // du Mac, s'il y est, est alors effacé (récupérable 30 jours en ligne) au lieu d'aller dans la Corbeille du Mac.
  mettreALaCorbeille(id, { mediaRacine, depot, corbeille, pour = null, media = null, maintenant = Date.now(), enLigne = null }) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) throw Object.assign(new Error('fichier inconnu'), { code: 'INCONNU' });
      const bloquant = bloquantsSuppression(f, depot, { maintenant }).filter((s) => s !== pour);
      if (bloquant.length) throw Object.assign(new Error(bloquant[0]), { code: 'UTILISE', slug: bloquant[0] });
      for (const slug of [...new Set([...(f.utilisations || []).map((u) => u.slug), ...(pour ? [pour] : [])])]) {
        for (const sous of SOUS_DOSSIERS) {
          const dossier = path.join(mediaRacine, slug, sous);
          let noms = [];
          try { noms = fs.readdirSync(dossier); } catch { continue; }
          for (const n of noms) {
            const p = path.join(dossier, n);
            if (lienVersId(n)?.id === id && !estLien(p)) { fs.rmSync(p, { force: true }); media?.noter({ op: 'lien_galerie_retrait', chemin: p, id }); }
          }
        }
      }
      let vers = null;
      if (enLigne || (f.distant && !fs.existsSync(this.chemin(f)))) {
        fs.rmSync(this.chemin(f), { force: true });
        if (f.legere) fs.rmSync(path.join(this.racine, f.legere), { force: true });
      } else {
        fs.mkdirSync(corbeille, { recursive: true });
        const nom = path.basename(f.nom_origine || f.fichier);
        const { name, ext } = path.parse(nom);
        vers = path.join(corbeille, nom);
        for (let k = 2; fs.existsSync(vers); k++) vers = path.join(corbeille, `${name} ${k}${ext}`);
        deplacer(this.chemin(f), vers);
        try { fs.chmodSync(vers, 0o644); } catch { /* il redevient un fichier ordinaire */ }
      }
      for (const v of f.vignettes || []) fs.rmSync(path.join(this.racine, v), { force: true });
      fs.rmSync(path.join(this.fichesD, `${id}.json`), { force: true });
      const journalP = path.join(this.racine, 'corbeille.json');
      const j = lireJson(journalP, null) || { version: 1, fichiers: [] };
      j.fichiers.push({ id, type: f.type, nom_origine: f.nom_origine || null, taille: f.taille || 0, vers, pour, le: isoZurich(), ...(enLigne ? { en_ligne: enLigne } : {}) });
      ecrireJson(journalP, j);
      media?.noter({ op: 'galerie_corbeille', id, vers });
      return { vers, taille: f.taille || 0 };
    });
  }

  // Une fiche dont le fichier est identique à `source` (taille, puis contenu), ou null.
  memeFichier(source) {
    let taille;
    try { taille = fs.statSync(source).size; } catch { return null; }
    // Galerie en ligne : une fiche dont l'original n'est plus sur le Mac compte par son empreinte (jamais lue de mémoire :
    // elle a été calculée sur le fichier et relue en ligne).
    const memes = this.fiches().filter((f) => f.taille === taille && (fs.existsSync(this.chemin(f)) || (f.distant && f.empreinte)));
    if (!memes.length) return null;
    const e = empreinteFichier(source);
    return memes.find((f) => (f.empreinte || empreinteFichier(this.chemin(f))) === e) || null;
  }

  // Pose le lien d'un fichier dans un contenu : <media>/<slug>/b-roll/<id>.<ext> ou photos/[slide-NN-]<id>.<ext>.
  // Lien physique (même disque), sinon copie. Note l'utilisation dans la fiche. Renvoie le chemin posé.
  // sous : le dossier choisi pour cette utilisation (sousDossierPour : « face » pour la vidéo principale d'un reel sans
  // face caméra) ; l'utilisation note alors son type (« face »), la fiche garde le sien.
  lier(mediaRacine, slug, id, { slide = null, source = 'tournage', media = null, sous: sousVoulu = null } = {}) {
    if (!SLUG.test(slug)) throw Object.assign(new Error('contenu inconnu'), { code: 'CONTENU' });
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) throw Object.assign(new Error('fichier inconnu'), { code: 'INCONNU' });
      // Galerie en ligne : l'original n'est plus sur le Mac, il se récupère d'abord (rapatrier) ; jamais de lien vers rien.
      if (f.distant && !fs.existsSync(this.chemin(f))) throw Object.assign(new Error("l'original est en ligne"), { code: 'DISTANT' });
      // Déjà posé dans ce contenu : son lien reste où il est (jamais un deuxième lien dans un autre dossier).
      const deja = (f.utilisations || []).find((x) => x.slug === slug && (x.slide || null) === (slide ? Number(slide) : null));
      const sous = deja ? sousDossier(deja.type || f.type) : sousVoulu && SOUS_DOSSIERS.includes(sousVoulu) && !slide ? sousVoulu : sousDossier(f.type);
      const dossier = path.join(mediaRacine, slug, sous);
      fs.mkdirSync(dossier, { recursive: true });
      const ext = path.extname(f.fichier);
      const nom = slide ? `slide-${String(slide).padStart(2, '0')}-${id}${ext}` : `${id}${ext}`;
      const dest = path.join(dossier, nom);
      if (!fs.existsSync(dest)) {
        try { fs.linkSync(this.chemin(f), dest); }
        catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(this.chemin(f), dest); }
        media?.noter({ op: 'lien_galerie', chemin: dest, id });
      }
      const u = { slug, type: sous === 'face' && f.type !== 'face' ? 'face' : f.type, le: isoZurich(), source, ...(slide ? { slide: Number(slide) } : {}) };
      // Galerie en ligne : le dernier usage de l'original sur le Mac (le cache retire d'abord les moins utilisés).
      if (f.distant && !deja) f.cache = { ...(f.cache || {}), utilise_le: isoZurich() };
      if (!deja) {
        f.utilisations = [...(f.utilisations || []), u];
        this.ecrireFiche(f);
        media?.noter({ op: 'galerie_utilisation', id, slug, slide: slide ? Number(slide) : null });
      }
      // Test d'accroches (19/12/2026) : une vidéo posée en face caméra d'un contenu ; celui qui a construit la Galerie
      // (ligne de commande, rangement) peut y brancher le repérage des accroches tournées (en fond, sans retenir le lien).
      if (sous === 'face' && !deja && typeof this.apresFace === 'function') { try { this.apresFace(slug, dest); } catch { /* le lien reste */ } }
      return dest;
    });
  }

  // Retire le lien d'un contenu (le fichier de la Galerie reste) et l'utilisation de la fiche.
  delier(mediaRacine, slug, id, { slide = null, media = null, garderUtilisation = false } = {}) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      let retire = 0;
      // Le dossier du type, et celui de chaque utilisation dans ce contenu (une vidéo principale posée dans face/).
      const dossiers = f ? [...new Set([sousDossier(f.type), ...(f.utilisations || []).filter((x) => x.slug === slug && x.type).map((x) => sousDossier(x.type))])] : SOUS_DOSSIERS;
      for (const s of dossiers) {
        const dossier = path.join(mediaRacine, slug, s);
        let noms = [];
        try { noms = fs.readdirSync(dossier); } catch { continue; }
        for (const n of noms) {
          const l = lienVersId(n);
          if (!l || l.id !== id || (slide != null && l.slide !== Number(slide))) continue;
          const p = path.join(dossier, n);
          if (estLien(p)) continue;
          fs.unlinkSync(p);
          media?.noter({ op: 'lien_galerie_retrait', chemin: p, id, source: f ? this.chemin(f) : null });
          retire++;
        }
      }
      if (f && !garderUtilisation) {
        const avant = (f.utilisations || []).length;
        const partie = (f.utilisations || []).find((x) => x.slug === slug && (slide == null || (x.slide || null) === Number(slide)));
        f.utilisations = (f.utilisations || []).filter((x) => !(x.slug === slug && (slide == null || (x.slide || null) === Number(slide))));
        if (f.utilisations.length !== avant) { this.ecrireFiche(f); media?.noter({ op: 'galerie_utilisation_retrait', id, slug, slide, type: partie?.type || null }); }
      }
      return retire;
    });
  }

  // Sort un fichier de la Galerie (b-roll devenu face caméra) : la fiche et les vignettes partent, le fichier est
  // déplacé vers `vers`. Les liens des contenus ne sont pas touchés ici.
  sortir(id, vers, { media = null } = {}) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) return null;
      if (media) media.deplacer(this.chemin(f), vers, 'galerie_sortie'); else deplacer(this.chemin(f), vers);
      try { fs.chmodSync(vers, 0o644); } catch { /* il redevient un fichier ordinaire du contenu */ }
      for (const v of f.vignettes || []) fs.rmSync(path.join(this.racine, v), { force: true });
      fs.rmSync(path.join(this.fichesD, `${id}.json`), { force: true });
      media?.noter({ op: 'galerie_retrait', id, fiche: f });
      return f;
    });
  }

  // Le nom et le genre d'un son (retouche du client). Renvoie la fiche ; code TYPE si ce n'est pas un son.
  reglerSon(id, { nom = null, genre = null } = {}) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) throw Object.assign(new Error('fichier inconnu'), { code: 'INCONNU' });
      if (f.type !== 'son') throw Object.assign(new Error('pas un son'), { code: 'TYPE' });
      const n = nom == null ? f.son?.nom : propre(nom, 80);
      if (!n || n.length < 2) throw Object.assign(new Error('nom trop court'), { code: 'NOM' });
      if (genre != null && !GENRES_SON.includes(genre)) throw Object.assign(new Error('genre inconnu'), { code: 'GENRE' });
      f.son = { ...(f.son || {}), nom: n, genre: genre || f.son?.genre || genreSonPropose(f.duree_s), par: 'toi', le: isoZurich() };
      this.ecrireFiche(f);
      return f;
    });
  }

  // Écrit une description validée (du modèle : par = "studio" ; du client : par = "toi").
  decrire(id, description, { par = 'studio', action = null } = {}) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) throw Object.assign(new Error('fichier inconnu'), { code: 'INCONNU' });
      f.description = { ...description, ecrite_le: isoZurich(), par, ...(action ? { action_id: action } : {}) };
      f.description_erreur = null;
      this.ecrireFiche(f);
      return f;
    });
  }

  noterErreurDescription(id, message) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) return null;
      f.description_erreur = { le: isoZurich(), message };
      this.ecrireFiche(f);
      return f;
    });
  }

  // Supprime pour de bon : fichier, fiche, vignettes, et les liens des contenus déjà postés ou mis de côté (sinon la
  // place n'est pas libérée). Refusé (code UTILISE) si un contenu pas encore posté s'en sert. Renvoie les octets libérés.
  supprimer(id, { mediaRacine, depot, maintenant = Date.now() }) {
    return this.sousVerrou(() => {
      const f = this.fiche(id);
      if (!f) throw Object.assign(new Error('fichier inconnu'), { code: 'INCONNU' });
      const bloquant = bloquantsSuppression(f, depot, { maintenant });
      if (bloquant.length) throw Object.assign(new Error(bloquant[0]), { code: 'UTILISE', slug: bloquant[0] });
      const taille = f.taille || 0;
      for (const u of f.utilisations || []) {
        for (const sous of SOUS_DOSSIERS) {
          const dossier = path.join(mediaRacine, u.slug, sous);
          let noms = [];
          try { noms = fs.readdirSync(dossier); } catch { continue; }
          for (const n of noms) if (lienVersId(n)?.id === id && !estLien(path.join(dossier, n))) fs.rmSync(path.join(dossier, n), { force: true });
        }
      }
      fs.rmSync(this.chemin(f), { force: true });
      for (const v of f.vignettes || []) fs.rmSync(path.join(this.racine, v), { force: true });
      fs.rmSync(path.join(this.fichesD, `${id}.json`), { force: true });
      return taille;
    });
  }
}

// ---------------------------------------------------------------- posté, pas posté ; la règle des 3 vidéos

// Les publications sorties (statut « publié », ou « programmé » dont l'heure est passée), par date croissante.
export function postes(depot, { maintenant = Date.now() } = {}) {
  const reg = lireJson(path.join(depot, 'publications', 'registre.json'), {})?.publications || {};
  const r = [];
  for (const [slug, e] of Object.entries(reg)) {
    if (!e || !['publié', 'programmé'].includes(e.statut)) continue;
    const quand = lireDate(e.publie_le) || lireDate(e.prevu_le) || lireDate(e.enregistre_le);
    if (e.statut === 'programmé' && (!quand || quand.getTime() > maintenant)) continue;
    const etat = lireJson(path.join(depot, 'contenus', slug, 'etat.json'), null);
    // Une vidéo YouTube (04/12/2026) garde son format : la règle des 3 vidéos compte les reels d'Instagram.
    const format = etat?.format === 'carrousel' || (!etat && fs.existsSync(path.join(depot, 'rendus', 'carrousels', `${slug}.md`))) ? 'carrousel'
      : etat?.format === 'youtube' ? 'youtube' : 'reel';
    r.push({ slug, quand: quand ? quand.getTime() : 0, format });
  }
  return r.sort((a, b) => a.quand - b.quand || a.slug.localeCompare(b.slug));
}

function existeContenu(depot, slug) {
  return fs.existsSync(path.join(depot, 'contenus', slug)) || fs.existsSync(path.join(depot, 'a-rendre', 'carrousels', `${slug}.md`))
    || fs.existsSync(path.join(depot, 'rendus', 'carrousels', `${slug}.md`));
}
function misDeCote(depot, slug) {
  return Boolean(lireJson(path.join(depot, 'contenus', slug, 'etat.json'), null)?.refuse);
}

// Les contenus pas encore postés (ni mis de côté) qui se servent de ce fichier : ils empêchent la suppression. Un brief
// qui compte dessus sans l'avoir encore reçu (plan pris dans la Galerie, lien posé seulement avant le montage) aussi.
export function bloquantsSuppression(f, depot, { maintenant = Date.now(), reservations = null } = {}) {
  const sortis = new Set(postes(depot, { maintenant }).map((p) => p.slug));
  const parStock = ((reservations || reservationsStock(depot)).get(f.id) || []).map((r) => r.slug);
  return [...new Set([...(f.utilisations || []).map((u) => u.slug), ...parStock])]
    .filter((s) => !sortis.has(s) && existeContenu(depot, s) && !misDeCote(depot, s));
}

// Les plans des briefs qui comptent sur un fichier de la Galerie (stock.json à jour du brief, choix du client) sans
// l'avoir encore reçu : id -> [{ slug, le }]. Le lien n'est posé qu'avant le montage ; sans ceci, deux briefs comparés
// l'un après l'autre prenaient le même plan, et le second partait au tournage sans lui au moment du montage.
export function reservationsStock(depot) {
  const r = new Map();
  let slugs = [];
  try { slugs = fs.readdirSync(path.join(depot, 'contenus')); } catch { return r; }
  for (const slug of slugs) {
    if (!SLUG.test(slug)) continue;
    const st = stockAJour(depot, slug);
    if (!st) continue;
    const choix = lireJson(path.join(depot, 'contenus', slug, 'stock-choix.json'), null)?.plans || {};
    const le0 = st.comparaison?.fait_le || st.essentiel_fixe_le || null;
    for (const p of st.plans) {
      if (!p || !Number.isInteger(Number(p.n))) continue;
      const c = choixDuPlan(choix, p);
      if (c?.choix === 'tourner') continue;
      const id = c?.choix === 'stock' ? c.id : p.stock?.id;
      if (!ID_GALERIE.test(String(id || ''))) continue;
      const le = c?.choix === 'stock' ? c.le || le0 : le0;
      r.set(id, [...(r.get(id) || []), { slug, le }]);
    }
  }
  return r;
}

// stock.json d'un reel s'il est à jour de son brief (même empreinte des plans), sinon null.
function stockAJour(depot, slug) {
  const dossier = path.join(depot, 'contenus', slug);
  const stock = lireJson(path.join(dossier, 'stock.json'), null);
  if (!stock || !Array.isArray(stock.plans)) return null;
  if (stock.plans_empreinte) {
    let script = '';
    try { script = fs.readFileSync(path.join(dossier, 'script.md'), 'utf8'); } catch { /* pas de brief : rien à comparer */ }
    if (empreintePlans(script) !== stock.plans_empreinte) return null;
  }
  return stock;
}

// Le choix du client pour ce plan, s'il porte bien sur lui : il est rangé par numéro, et un brief retouché (plan inséré
// ou retiré) donne ce numéro à un autre plan. Un choix qui garde le texte de son plan ne vaut que pour ce texte.
const sansEspaces = (t) => String(t || '').normalize('NFC').replace(/\s+/g, ' ').trim();
function choixDuPlan(choix, p) {
  const c = choix?.[String(Number(p.n))] || null;
  if (!c) return null;
  if (c.texte != null && sansEspaces(c.texte) !== sansEspaces(p.texte)) return null;
  return c;
}

// Avant ou après : deux dates ISO (fuseaux différents possibles), puis le nom du contenu pour départager.
function avant(a, b) {
  const ta = lireDate(a.le)?.getTime() ?? Infinity, tb = lireDate(b.le)?.getTime() ?? Infinity;
  return ta < tb || (ta === tb && a.slug < b.slug);
}

// La règle des 3 vidéos, calculée sur le registre des publications (jamais de mémoire) : pour chaque fichier,
// sa dernière vidéo postée (il_y_a = 1 pour la dernière vidéo sortie du compte), les contenus pas encore postés
// qui le réservent, et s'il peut resservir à `pour` (un slug, facultatif). Les photos de carrousel resservent sans
// limite ; la règle vaut pour les b-rolls.
// partage (réglage du client « reutiliser_brolls », studio de Yoan) : le premier contenu qui l'a pris le garde, lien
// compris. Un contenu qui l'avait déjà n'est plus gêné par un second qui le prend après lui : sa proposition reste.
// regle (réglage du client « regle_3_videos », voir regle3Videos) : fausse, tout fichier peut resservir ; le reste
// (dernière vidéo postée, contenus qui s'en servent) est seulement dit.
export function ecart(f, depot, { pour = null, maintenant = Date.now(), sorties = null, reservations = null, partage = false, regle = true } = {}) {
  const liste = sorties || postes(depot, { maintenant });
  const videos = liste.filter((p) => p.format === 'reel');
  const slugs = [...new Set((f.utilisations || []).map((u) => u.slug))];
  const sortis = new Set(liste.map((p) => p.slug));
  let derniere = null;
  videos.forEach((p, i) => { if (slugs.includes(p.slug)) derniere = { slug: p.slug, le: isoZurich(new Date(p.quand)), il_y_a: videos.length - i }; });
  const postees = videos.filter((p) => slugs.includes(p.slug)).length;
  const libre = (s) => s !== pour && !sortis.has(s) && existeContenu(depot, s) && !misDeCote(depot, s);
  // Les briefs qui comptent dessus sans l'avoir reçu : le premier qui l'a pris le garde (date de sa comparaison ou du
  // choix du client) ; pour un contenu qui ne l'a pas pris, tous comptent.
  const prises = f.type === 'b-roll' ? ((reservations || reservationsStock(depot)).get(f.id) || []) : [];
  const premier = (l) => l.sort((a, b) => (avant(a, b) ? -1 : 1))[0] || null;
  const liens = (s) => (f.utilisations || []).filter((u) => u.slug === s).map((u) => ({ slug: s, le: u.le || null }));
  const mien = partage && pour ? premier([...prises.filter((x) => x.slug === pour), ...liens(pour)])
    : premier(prises.filter((x) => x.slug === pour));
  const reserveLiens = partage && mien ? slugs.filter((s) => libre(s) && liens(s).some((u) => avant(u, mien))) : slugs.filter(libre);
  const parStock = prises.filter((x) => libre(x.slug) && (!mien || avant(x, mien))).map((x) => x.slug);
  const reserve = [...new Set([...reserveLiens, ...parStock])];
  let reutilisable = true, raison = null;
  if (f.type === 'b-roll' && regle) {
    if (reserve.length) { reutilisable = false; raison = 'reserve'; }
    else if (derniere && derniere.il_y_a < ECART_MIN && derniere.slug !== pour) { reutilisable = false; raison = 'recent'; }
  }
  return { videos_postees: postees, derniere, reserve, reserve_liens: reserveLiens, reutilisable, raison, attendre: raison === 'recent' ? ECART_MIN - derniere.il_y_a : 0 };
}

// ---------------------------------------------------------------- le stock d'un brief (format de la phase 2)

// DEPOT/contenus/<slug>/stock.json (écrit par le head of content) et stock-choix.json (écrit par le studio, les
// boutons du client) : les plans effectifs, déjà en stock ou à tourner. Déterministe, lu sur les fichiers.
// L'empreinte des plans d'un brief, calculée comme outils/stock.py du head of content : la section « Plans à tourner »
// de script.md, lignes sans espaces autour ni lignes vides. stock.json la garde : des plans changés depuis (retouche
// du client) rendent sa comparaison caduque, le brief se montre alors comme avant jusqu'à la nouvelle comparaison.
export function empreintePlans(texte) {
  const sansAccents = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").toLowerCase();
  const lignes = [];
  let dans = false, code = false;
  for (const l of String(texte || '').replace(/\r\n/g, '\n').split('\n')) {
    if (l.startsWith('```')) code = !code;
    const m = code ? null : /^##\s+(.+?)\s*$/.exec(l);
    if (m) {
      if (dans) break;
      dans = sansAccents(m[1]).replace(/\s+/g, ' ').trim().startsWith('plans a tourner');
      continue;
    }
    if (dans && l.trim()) lignes.push(l.trim());
  }
  return `sha256:${crypto.createHash('sha256').update(lignes.join('\n')).digest('hex').slice(0, 16)}`;
}

// Les plans d'un brief, numérotés comme outils/stock.py du head of content (plans_du_script) : la section « Plans à
// tourner » (sinon, dans un ancien script, « À filmer en plus » puis « Photos à envoyer »), une entrée par ligne qui
// commence par « Vidéo » ou « Photo », dans l'ordre ; les lignes vides et les autres lignes ne comptent pas.
const sansAccentsMin = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'").toLowerCase();
export function plansDuScript(texte) {
  const sections = {};
  let cle = null, code = false;
  for (const l of String(texte || '').replace(/\r\n/g, '\n').split('\n')) {
    if (l.startsWith('```')) code = !code;
    const m = code ? null : /^##\s+(.+?)\s*$/.exec(l);
    if (m) {
      const t = sansAccentsMin(m[1]).replace(/\s+/g, ' ').trim();
      cle = t.startsWith('plans a tourner') ? 'plans' : t.startsWith('a filmer en plus') ? 'a_filmer' : t.startsWith('photos a envoyer') ? 'photos' : null;
      if (cle && sections[cle]) cle = `_${cle}`;   // seule la première section de ce nom compte (comme brief.py)
      if (cle) sections[cle] = [];
      continue;
    }
    if (cle) sections[cle].push(l);
  }
  let lignes;
  if (sections.plans) lignes = sections.plans;
  else {
    const photos = (sections.photos || []).map((l) => l.trim()).filter((l) => l && !/^[-*\s(]*rien[\s.)]*$/i.test(l))
      .map((l) => l.replace(/^[-*]\s*/, '')).map((l) => (sansAccentsMin(l).startsWith('photo') ? l : `Photo : ${l}`));
    lignes = [...(sections.a_filmer || []), ...photos];
  }
  const plans = [];
  for (const l of lignes) {
    const s = l.replace(/^\s*[-*]\s*/, '').trim();
    const tete = sansAccentsMin(s.slice(0, 12)).replace(/[^a-z0-9]+/g, ' ').trim();
    if (!tete.startsWith('video') && !tete.startsWith('photo')) continue;
    const d = /^vid[ée]o\s*,\s*(\d+(?:[.,]\d+)?)\s*s\b/i.exec(s);
    const pour = /\bPour\b(.*)$/.exec(s);
    const q = pour ? /[«"“]\s*(.+?)\s*[»"”]/.exec(pour[1]) : null;
    plans.push({ n: plans.length + 1, type: tete.startsWith('photo') ? 'photo' : 'b-roll', texte: s,
      phrase: q ? q[1] : null, duree_s: d ? Number(d[1].replace(',', '.')) : null });
  }
  return plans;
}

// Les plans que le client a retirés de son brief (outils/brief.py, « retires » de stock-choix.json) et qui n'y sont pas
// revenus depuis : le plan de tournage déjà écrit ne les demande plus.
export function plansRetires(depot, slug) {
  const retires = lireJson(path.join(depot, 'contenus', slug, 'stock-choix.json'), null)?.retires;
  if (!Array.isArray(retires) || !retires.length) return [];
  let script = '';
  try { script = fs.readFileSync(path.join(depot, 'contenus', slug, 'script.md'), 'utf8'); } catch { return []; }
  const actuels = plansDuScript(script);
  const cle = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  return retires.filter((r) => r && (r.type === 'photo' || r.phrase)
    && !actuels.some((p) => cle(p.texte) === cle(r.texte) || (r.type !== 'photo' && p.type === r.type && memePhrase(p.phrase, r.phrase))));
}

// Retire d'un plan de tournage ce qui ne sert plus qu'à des plans retirés du brief : une phrase d'une prise, le
// mouvement qui ne servait qu'elle, la prise entière s'il ne lui reste rien ; une photo par photo retirée (la plus
// proche de sa description). Les prises déjà filmées ne passent pas par ici : le studio refuse de retirer leur plan.
function sansRetires(config, prises, contenus) {
  let r = prises;
  for (const slug of contenus) {
    if (!SLUG.test(String(slug || ''))) continue;
    let retires;
    try { retires = plansRetires(config.depot, slug); } catch { retires = []; }
    if (!retires.length) continue;
    const phrases = retires.filter((x) => x.type !== 'photo').map((x) => x.phrase);
    r = r.flatMap((p) => {
      if (p.type !== 'b-roll' || p.deja_en_bibliotheque) return [p];
      const avaient = new Set((p.contenus || []).flatMap((c) => (c.usages || []).map((u) => u.mouvement || 1)));
      const contenusP = (p.contenus || []).map((c) => c.slug !== slug ? c
        : { ...c, usages: (c.usages || []).filter((u) => !phrases.some((ph) => memePhrase(ph, u.phrase))) });
      const ont = new Set(contenusP.flatMap((c) => (c.usages || []).map((u) => u.mouvement || 1)));
      const gardes = (p.mouvements || []).map((m, i) => i + 1).filter((i) => !avaient.has(i) || ont.has(i));
      if (!ont.size && avaient.size) return [];
      if (gardes.length === (p.mouvements || []).length && contenusP.every((c, i) => c.usages.length === (p.contenus[i].usages || []).length)) return [p];
      const nouveau = new Map(gardes.map((i, k) => [i, k + 1]));
      return [{ ...p, mouvements: gardes.map((i) => p.mouvements[i - 1]),
        contenus: contenusP.filter((c) => c.slug !== slug || c.usages.length || !(p.contenus.find((x) => x.slug === slug)?.usages || []).length)
          .map((c) => ({ ...c, usages: (c.usages || []).map((u) => ({ ...u, mouvement: nouveau.get(u.mouvement || 1) || 1 })) })) }];
    });
    const photosRetirees = retires.filter((x) => x.type === 'photo');
    if (photosRetirees.length) {
      let script = '';
      try { script = fs.readFileSync(path.join(config.depot, 'contenus', slug, 'script.md'), 'utf8'); } catch { /* rien */ }
      const voulues = plansDuScript(script).filter((x) => x.type === 'photo').length;
      const pp = r.filter((p) => p.type === 'photo' && !p.deja_en_bibliotheque && (p.contenus || []).length === 1 && p.contenus[0].slug === slug);
      const mots = (t) => new Set(normPhrase(t).split(' ').filter((m) => m.length > 3));
      const enlever = new Set();
      for (const x of photosRetirees.slice(0, Math.max(0, pp.length - voulues))) {
        const mx = mots(String(x.texte || '').replace(/^\s*photo\s*:?\s*/i, ''));
        const choix = pp.filter((p) => !enlever.has(p))
          .map((p) => ({ p, score: [...mots(p.ce_qu_on_voit)].filter((m) => mx.has(m)).length }))
          .sort((a, b) => b.score - a.score)[0];
        if (choix) enlever.add(choix.p);
      }
      r = r.filter((p) => !enlever.has(p));
    }
  }
  return r;
}

export function plansEffectifs(config, slug, { galerie = new Galerie(dossierGalerie(config)), maintenant = Date.now(), reservations = null } = {}) {
  const dossier = path.join(config.depot, 'contenus', slug);
  const stock = stockAJour(config.depot, slug);
  if (!stock) return null;
  const choix = lireJson(path.join(dossier, 'stock-choix.json'), null)?.plans || {};
  const sorties = postes(config.depot, { maintenant });
  const resa = reservations || reservationsStock(config.depot);
  return stock.plans.filter((p) => p && Number.isInteger(Number(p.n))).map((p) => {
    const n = Number(p.n);
    const c = choixDuPlan(choix, p);
    const base = { n, type: p.type === 'photo' ? 'photo' : 'b-roll', texte: String(p.texte || ''), phrase: p.phrase || null,
      essentiel: p.essentiel || null, detail: p.detail || null, duree_s: Number(p.duree_s) || null };
    if (c?.choix === 'tourner') return { ...base, etat: 'a_tourner', par: 'toi', note: p.manque || null, proposition: p.stock?.id || null };
    const pris = c?.choix === 'stock' ? { id: c.id, debut: c.debut ?? null, fin: c.fin ?? null, pourquoi: null, par: 'toi' }
      : p.stock?.id ? { id: p.stock.id, debut: p.stock.debut ?? null, fin: p.stock.fin ?? null, pourquoi: p.stock.pourquoi || null, par: 'proposition' } : null;
    const f = pris ? galerie.fiche(pris.id) : null;
    if (!pris) return { ...base, etat: 'a_tourner', note: p.manque || null };
    if (!f) return { ...base, etat: 'a_tourner', note: "Le fichier prévu n'est plus dans ta Galerie : celui-là, il faut le faire." };
    const e = ecart(f, config.depot, { pour: slug, sorties, reservations: resa, partage: brollsPartages(config), regle: regle3Videos(config) });
    // Le choix du client ne prend qu'un fichier du bon genre (un choix d'avant pour un plan changé depuis).
    if (f.type !== base.type) return { ...base, etat: 'a_tourner', note: p.manque || null };
    if (!e.reutilisable && pris.par === 'proposition') {
      return { ...base, etat: 'a_tourner', note: e.raison === 'reserve' ? 'Le plan prévu sert déjà à un autre contenu pas encore posté : celui-là, il faut le faire.'
        : `Le plan prévu est passé dans une vidéo trop récente : celui-là, il faut le faire.` };
    }
    return { ...base, etat: 'stock', stock: { ...pris, id: f.id }, ecart: e };
  });
}

// Pose (ou retire) les liens des plans pris dans la Galerie pour ce reel : seuls les liens posés par le stock
// (source « stock ») sont retirés quand le plan repasse à tourner.
export function relierStock(config, slug, { galerie = new Galerie(dossierGalerie(config)) } = {}) {
  const plans = plansEffectifs(config, slug, { galerie }) || [];
  const voulus = new Set(plans.filter((p) => p.etat === 'stock').map((p) => p.stock.id));
  const faits = [];
  for (const id of voulus) {
    const f = galerie.fiche(id);
    if (!f) continue;
    if ((f.utilisations || []).some((u) => u.slug === slug)) continue;
    galerie.lier(config.media, slug, id, { source: 'stock' });
    faits.push(`LIE ${id} -> ${slug}`);
  }
  for (const f of galerie.fiches()) {
    if (voulus.has(f.id)) continue;
    if ((f.utilisations || []).some((u) => u.slug === slug && u.source === 'stock')) {
      galerie.delier(config.media, slug, f.id);
      faits.push(`DELIE ${f.id} -> ${slug}`);
    }
  }
  return faits;
}

// ---------------------------------------------------------------- le plan de tournage face au stock

// Même règle que tournage.py (meme_phrase) : deux phrases égales sans accents ni ponctuation, ou l'une dans l'autre.
function normPhrase(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
export function memePhrase(a, b) {
  const x = normPhrase(a), y = normPhrase(b);
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 8 && (x.includes(y) || y.includes(x)));
}

// Ce que montre un plan du brief, sans « Vidéo, 3 s : » devant ni « Pour « ... » » derrière.
function sujetDuPlan(texte) {
  return String(texte || '').replace(/^\s*(?:vid[ée]o|photo)\b[^:]*:\s*/i, '').replace(/\s*[.,;]?\s*Pour\s*[«"“].*$/i, '').trim() || String(texte || '').trim();
}

// Les prises d'un plan de tournage telles qu'elles valent maintenant (lot 15) : le plan de tournage est écrit une fois,
// mais le client peut encore choisir dans la Galerie. Une prise dont tous les plans sont désormais pris dans la Galerie
// n'est plus à tourner (en_galerie) ; un plan passé « à tourner » après coup (« J'en tourne un nouveau ») qu'aucune prise
// ne couvre devient une prise ajoutée (ajoutee, numéro stable : 1000 + 100 x rang du contenu + numéro du plan).
// B-rolls : par la phrase du plan (comme tournage.py verifier) ; photos : par leur nombre. Sans stock.json : rien ne change.
export function prisesEffectives(config, t, { galerie = null } = {}) {
  const contenus = Array.isArray(t?.contenus) ? t.contenus : [];
  // Les plans retirés du brief après coup (bouton « Retirer » ou retouche) ne se tournent plus.
  const prises = sansRetires(config, (t?.prises || []).map((p) => ({ ...p })), contenus);
  const g = galerie || new Galerie(dossierGalerie(config));
  let resa = null;
  const couverts = new Map();   // n -> slugs pour lesquels la prise n'a plus rien à montrer
  const ajoutees = [];
  contenus.forEach((slug, k) => {
    if (!SLUG.test(String(slug || ''))) return;
    let plans = null;
    try { plans = plansEffectifs(config, slug, { galerie: g, reservations: resa ||= reservationsStock(config.depot) }); } catch { plans = null; }
    if (!plans) return;
    const phrasesDe = (p) => (p.contenus || []).filter((c) => c.slug === slug).flatMap((c) => (c.usages || []).map((u) => u.phrase).filter(Boolean));
    const ajouter = (plan, type) => ajoutees.push({
      n: 1000 + 100 * k + plan.n, type, contenus: [{ slug, usages: plan.phrase ? [{ phrase: plan.phrase, mouvement: 1 }] : [] }],
      lieu: null, materiel: [], ce_qu_on_voit: sujetDuPlan(plan.texte), mouvements: type === 'b-roll' ? [sujetDuPlan(plan.texte)] : [],
      duree_s: plan.duree_s || null, deja_en_bibliotheque: null, ajoutee: true,
    });
    // B-rolls : par la phrase.
    const bp = plans.filter((x) => x.type === 'b-roll');
    const enStock = bp.filter((x) => x.etat === 'stock'), aTourner = bp.filter((x) => x.etat === 'a_tourner');
    const pb = prises.filter((p) => p.type === 'b-roll' && (p.contenus || []).some((c) => c.slug === slug));
    for (const p of pb) {
      const ph = phrasesDe(p);
      if (!ph.length) continue;
      if (ph.every((x) => enStock.some((s) => memePhrase(s.phrase, x)) && !aTourner.some((a) => memePhrase(a.phrase, x)))) {
        couverts.set(p.n, new Set([...(couverts.get(p.n) || []), slug]));
      }
    }
    for (const a of aTourner) {
      if (!a.phrase || pb.some((p) => phrasesDe(p).some((x) => memePhrase(a.phrase, x)))) continue;
      ajouter(a, 'b-roll');
    }
    // Photos : autant de prises que de photos à prendre (tournage.py verifier compte les photos).
    const photosATourner = plans.filter((x) => x.type === 'photo' && x.etat === 'a_tourner');
    const pp = prises.filter((p) => p.type === 'photo' && !p.deja_en_bibliotheque && (p.contenus || []).length === 1 && p.contenus[0].slug === slug);
    if (pp.length > photosATourner.length) {
      for (const p of pp.slice(photosATourner.length)) couverts.set(p.n, new Set([slug]));
    } else if (photosATourner.length > pp.length) {
      for (const a of photosATourner.slice(pp.length)) ajouter(a, 'photo');
    }
  });
  for (const p of prises) {
    const c = couverts.get(p.n);
    if (c && (p.contenus || []).every((x) => c.has(x.slug))) p.en_galerie = true;
  }
  const nums = new Set(prises.map((p) => p.n));
  return [...prises, ...ajoutees.filter((p) => !nums.has(p.n))];
}

// Écrit le choix du client pour un plan (« J'en tourne un nouveau », « Prends plutôt celui-là »).
export function ecrireChoixPlan(config, slug, n, choix, { texte = null } = {}) {
  const p = path.join(config.depot, 'contenus', slug, 'stock-choix.json');
  const d = lireJson(p, null) || { version: 1, plans: {} };
  d.plans = d.plans || {};
  // Le texte du plan est gardé avec le choix : un brief retouché qui renumérote les plans ne le reporte pas sur un autre.
  if (choix === null) delete d.plans[String(n)];
  else d.plans[String(n)] = { ...choix, ...(texte ? { texte } : {}), le: isoZurich() };
  ecrireJson(p, d);
  return d;
}

// Les photos posées pour chaque slide d'un carrousel (liens slide-NN-<id> de MEDIA/<slug>/photos/).
export function photosDesSlides(mediaRacine, slug) {
  const r = {};
  let noms = [];
  try { noms = fs.readdirSync(path.join(mediaRacine, slug, 'photos')); } catch { return r; }
  for (const n of noms.sort()) {
    const l = lienVersId(n);
    if (l?.slide) (r[l.slide] ||= []).push(l.id);
  }
  return r;
}

// ---------------------------------------------------------------- utilitaires d'entrée

// Les infos d'un fichier qui entre : type (photo | b-roll), date de prise, durée et orientation.
export function infosEntree(chemin, nom = path.basename(chemin), { sons = false } = {}) {
  if (sons && estSon(nom)) {
    const duree = sonderAudio(chemin);
    if (!duree) return null;
    return { type: 'son', date: fs.statSync(chemin).mtime, duree_s: Math.round(duree * 10) / 10, orientation: null };
  }
  const genre = typeFichier(nom);
  if (genre === 'photo') {
    const st = fs.statSync(chemin);
    return { type: 'photo', date: st.mtime, duree_s: null, orientation: null };
  }
  if (genre !== 'video') return null;
  const m = sonder(chemin);
  if (!m) return null;
  return { type: 'b-roll', date: m.date || fs.statSync(chemin).mtime, duree_s: m.duree_s, duree: m.duree, orientation: m.orientation };
}

export function empreinteCourte(texte) {
  return crypto.createHash('sha256').update(String(texte)).digest('hex').slice(0, 12);
}

// ---------------------------------------------------------------- les sons (monteur)

// Un son vu par le monteur : ce qu'il faut pour le choisir et le poser (chemin du fichier de la Galerie).
export function resumeSon(g, f) {
  return { id: f.id, nom: f.son?.nom || nomDeSon(f.nom_origine), genre: f.son?.genre || genreSonPropose(f.duree_s), duree_s: f.duree_s ?? null,
    nom_origine: f.nom_origine || null, fichier: g.chemin(f), ajoute_le: f.ajoute_le || null,
    contenus: [...new Set((f.utilisations || []).map((u) => u.slug))] };
}

// La recherche souple d'un son par son nom (« le whoosh », « ma musique lo-fi ») : chaque mot cherché (accents, casse
// et petits mots ignorés) compte s'il est dans le nom, le nom du fichier ou le genre ; un début de mot compte à moitié
// (« woosh » ne trouve rien, « whoo » trouve « whoosh »). Rend les sons triés, le meilleur d'abord, avec leur score.
const MOTS_VIDES = new Set(['le', 'la', 'les', 'l', 'de', 'des', 'du', 'd', 'un', 'une', 'ma', 'mon', 'mes', 'son', 'sons', 'sur', 'et', 'a', 'au', 'en']);
const motsDe = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export function chercherSons(sons, q) {
  const cherches = motsDe(q).filter((m) => !MOTS_VIDES.has(m));
  if (!cherches.length) return sons.map((s) => ({ ...s, score: 0 }));
  const r = [];
  for (const s of sons) {
    const mots = motsDe(`${s.nom} ${String(s.nom_origine || '').replace(/\.[A-Za-z0-9]{2,5}$/, '')}`);
    const genre = s.genre === 'musique' ? ['musique', 'music', 'musiques'] : ['bruitage', 'bruitages', 'effet', 'sfx'];
    let score = 0;
    for (const c of cherches) {
      if (mots.includes(c) || genre.includes(c)) score += 1;
      else if (mots.some((m) => m.startsWith(c) || (c.length >= 4 && c.startsWith(m) && m.length >= 4))) score += 0.5;
    }
    if (score > 0) r.push({ ...s, score: Math.round((score / cherches.length) * 100) / 100 });
  }
  return r.sort((a, b) => b.score - a.score || String(b.ajoute_le).localeCompare(String(a.ajoute_le)));
}

// ---------------------------------------------------------------- chercher avec les mots du client (06/12/2026)

// Le client nomme un plan par ce qu'il y voit (« le scroll insta avec que des coachs ») ou par ce qu'on y entend (un
// début de phrase transcrite, en capitales, avec ses fautes de frappe) : on le retrouve sans qu'il retape un titre exact.
// Lu dans la description, le titre, ce qui a été transcrit, le nom du fichier, la ligne du plan de tournage ; sans
// accents, sans casse, au pluriel comme au singulier, avec quelques synonymes du quotidien. Aucun modèle : pur calcul.
const VIDES_RECHERCHE = new Set(('le la les l un une des de du d et en a au aux ce cet cette ces se sa son ses ma mon mes ta ton tes '
  + 'il elle on je j tu t y est c ca qui que qu avec dans sur pour par pas ne n ou plan video videos fichier galerie celui celle '
  + 'ceux truc moi toi lui leur leurs nous vous me m te s tout tous toute toutes').split(' '));
const SYNONYMES = [
  ['scroll', 'scrolle', 'scroller', 'scrolling', 'defile', 'defiler', 'defilement', 'fil', 'feed'],
  ['insta', 'instagram', 'ig', 'reel', 'reels'],
  ['coach', 'coachs', 'coaches', 'coaching'],
  ['ecran', 'screen', 'capture', 'enregistrement', 'screenrecording'],
  ['telephone', 'iphone', 'portable', 'smartphone', 'mobile', 'tel'],
  ['ordi', 'ordinateur', 'mac', 'macbook', 'bureau'],
  ['salle', 'gym', 'muscu', 'musculation'],
  ['face', 'facecam', 'camera', 'selfie'],
  ['retour', 'feedback', 'bilan'],
  ['client', 'clients', 'eleve', 'eleves'],
];
const racineMot = (m) => (m.length > 3 ? m.replace(/(?:es|s|x)$/, '') : m);
export const motsNormalises = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ')
  .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const SYN = new Map();
for (const g of SYNONYMES) { const r = g.map(racineMot); for (const m of r) SYN.set(m, new Set([...(SYN.get(m) || []), ...r])); }

// Le texte où chercher, champ par champ (le champ trouvé est dit dans la réponse).
export function champsRecherche(f) {
  const d = f.description || {};
  const nom = String(f.nom_origine || '').replace(/\.[A-Za-z0-9]{2,5}$/, '');
  const quoi = f.type === 'face' ? 'face camera' : f.type === 'ecran' ? 'ecran ordinateur enregistrement'
    : f.type === 'photo' ? 'photo' : f.type === 'son' ? 'son' : `b-roll${f.type_raison === 'ecran_telephone' ? ' ecran telephone enregistrement' : ''}`;
  return {
    titre: [d.titre, f.titre_auto, f.son?.nom].filter(Boolean).join(' '),
    description: [d.ce_qu_on_voit, d.action, d.lieu, d.cadrage, ...(d.mots_cles || [])].filter(Boolean).join(' '),
    entendu: f.parole?.debut || '',
    plan: [f.origine?.ligne, ...(f.origine?.phrases || []), f.origine?.vu].filter(Boolean).join(' '),
    fichier: `${nom} ${quoi} ${f.son?.genre || ''}`,
  };
}

// Les fichiers qui répondent à la recherche q, le meilleur d'abord : { f, score (0 à 2), trouve: [champs], mots: [mots
// trouvés] }. score : la part des mots cherchés trouvés (1 = tous), plus jusqu'à 1 quand une suite de mots se lit telle
// quelle (une phrase entendue). min : score minimal gardé.
export function chercherGalerie(fichiers, q, { min = 0.5, max = 10 } = {}) {
  const tous = motsNormalises(q);
  const cherches = [...new Set(tous.filter((m) => !VIDES_RECHERCHE.has(m)).map(racineMot))];
  if (!cherches.length && tous.length < 2) return [];
  const r = [];
  for (const f of fichiers) {
    const champs = champsRecherche(f);
    const parChamp = Object.entries(champs).map(([k, t]) => [k, motsNormalises(t)]);
    const racines = new Map();
    for (const [k, ms] of parChamp) for (const m of ms) { const x = racineMot(m); if (!racines.has(x)) racines.set(x, k); }
    let points = 0;
    const trouve = new Set(), mots = [];
    for (const c of cherches) {
      const memes = SYN.get(c) || new Set([c]);
      let k = [...memes].map((m) => racines.get(m)).find(Boolean);
      let p = k ? 1 : 0;
      if (!k && c.length >= 3) {
        for (const [x, champ] of racines) {
          if ((x.startsWith(c) && x.length > c.length) || (c.length >= 5 && x.length >= 4 && c.startsWith(x))) { k = champ; p = 0.7; break; }
        }
      }
      if (k) { points += p; trouve.add(k); mots.push(c); }
    }
    let score = cherches.length ? points / cherches.length : 0;
    // Une suite de mots lue telle quelle (une phrase entendue ou un titre recopié) : les paires de mots qui se suivent.
    if (tous.length >= 3) {
      const paires = (ms) => new Set(ms.slice(1).map((m, i) => `${ms[i]} ${m}`));
      const voulues = [...paires(tous)];
      let meilleur = 0, ou = null;
      for (const [k, ms] of parChamp) {
        const ont = paires(ms);
        const n = voulues.filter((x) => ont.has(x)).length / voulues.length;
        if (n > meilleur) { meilleur = n; ou = k; }
      }
      if (meilleur >= 0.3) { score += meilleur; trouve.add(ou); }
    }
    if (score >= min) r.push({ f, score: Math.round(score * 100) / 100, trouve: [...trouve], mots });
  }
  return r.sort((a, b) => b.score - a.score || String(b.f.ajoute_le || '').localeCompare(String(a.f.ajoute_le || ''))).slice(0, max);
}
