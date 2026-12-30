// Le plan de tournage dans le studio (lot 12) : une bulle par prise (chaque fois que Romain appuie sur
// le bouton rouge puis coupe), cochable ; dernière étape « envoie tout sur ton Mac par AirDrop ».
// Le suivi (coches, prises sautées, envoi, vérification, fin validée) est écrit par le serveur seulement,
// dans STUDIO_HOME/tournages/<id>.json : jamais par le modèle.
//
// La vérification des fichiers tourne quand Romain coche la dernière étape, au clic sur « Valider la fin
// du tournage », et tant qu'un fichier est en cours de réception (l'écran du plan redemande où en est
// l'envoi toutes les deux secondes). Un fichier en cours de réception (AirDrop pas fini) n'est jamais
// compté comme reçu, et la fin du tournage ne se valide pas tant qu'il arrive.
import path from "node:path";
import { lireJson, ecrireJson, lireTexte, lister, isoZurich, lireDate, EXT_IMAGE, existe } from "./outils.mjs";
import { decouperScript, accrochesDe, accrocheDansTexte, aFinir, genreDuContenu } from "./lecture.mjs";
import { estOriginale } from "./stades.mjs";
import { arriveesPertinentes, voixAttendues, ecransAttendus, contenusSautes } from "../rangement/lib/commun.mjs";
import { enTeteEnMorceaux } from "../interface/app/morceaux.js";
import { contact } from "./client.mjs";
import { testAccroches } from "./test-accroches.mjs";
import { lireVersionsBrief } from "../rangement/versions.mjs";
import { Galerie, dossierGalerie, lienVersId, prisesEffectives, memePhrase } from "../rangement/lib/galerie.mjs";

const VIDE = { version: 1, coches: [], sautees: [], envoi: false, verification: null, valide_le: null, rangement: null };

export function cheminSuivi(config, id) {
  return path.join(config.home, "tournages", `${id}.json`);
}

export function lireSuivi(config, id) {
  const s = lireJson(cheminSuivi(config, id), null);
  if (!s || typeof s !== "object") return { ...VIDE, coches: [], sautees: [] };
  return {
    ...VIDE, ...s,
    coches: Array.isArray(s.coches) ? s.coches.filter(Number.isInteger) : [],
    sautees: Array.isArray(s.sautees) ? s.sautees.filter(Number.isInteger) : [],
    envoi: s.envoi === true,
    memes: memesValides(s),
  };
}

// « C'est le même plan que la prise N » (studio de Yoan, 30/11/2026) : une prise sautée parce qu'un autre plan du même
// tournage la remplace. { "<prise sautée>": <prise qui la remplace> } ; seulement pour une prise sautée.
function memesValides(s) {
  const sautees = new Set(Array.isArray(s.sautees) ? s.sautees : []);
  const r = {};
  for (const [n, m] of Object.entries(s.memes && typeof s.memes === "object" ? s.memes : {})) {
    if (Number.isInteger(Number(n)) && Number.isInteger(m) && sautees.has(Number(n)) && !sautees.has(m) && m !== Number(n)) r[n] = m;
  }
  return r;
}

export function ecrireSuivi(config, id, suivi) {
  ecrireJson(cheminSuivi(config, id), { ...suivi, version: 1 });
  return suivi;
}

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

// Le plan tel qu'il vaut maintenant (lot 15) : une prise dont le plan a été pris dans la Galerie après coup n'est plus
// à tourner, un plan passé « à tourner » après coup y est ajouté (rangement/lib/galerie.mjs, prisesEffectives).
export function planEffectif(config, t) {
  if (!t || t.effectif) return t;
  let prises = t.prises || [];
  try { prises = prisesEffectives(config, t); } catch { /* Galerie illisible : le plan tel qu'il est écrit */ }
  return { ...t, prises, effectif: true };
}

// Prises qu'il faut filmer : ni « déjà en bibliothèque », ni déjà dans la Galerie, ni sautées par Romain.
function aFilmer(config, t, suivi) {
  const sautees = new Set(suivi.sautees);
  return (planEffectif(config, t).prises || []).filter((p) => ["face", "b-roll", "photo"].includes(p.type) && !p.deja_en_bibliotheque && !p.en_galerie && !sautees.has(p.n));
}

// Ce qui est déjà rangé pour ce plan (plans d'avant le lot 12, rangés à l'arrivée) : ces prises ne sont
// plus attendues dans le dossier d'arrivée.
function dejaRangees(config, t) {
  const r = new Set();
  const index = lireJson(path.join(config.media, "_bibliotheque", "index.json"), null)?.clips || {};
  const clipsDuPlan = Object.values(index).filter((c) => c.tournage === t.id && c.prise != null).map((c) => c.prise);
  // Lot 15 : les b-rolls d'un tournage sont rangés dans la Galerie (fiche : tournage et prise), plus dans la bibliothèque.
  const g = new Galerie(dossierGalerie(config));
  const fiches = g.index().fichiers;
  for (const f of fiches) if (f.origine?.tournage === t.id && f.origine.prise != null) clipsDuPlan.push(f.origine.prise);
  const parId = new Map(fiches.map((f) => [f.id, f]));
  // Une photo du contenu compte pour ce plan si elle n'est pas un fichier de la Galerie venu d'ailleurs (un plan pris
  // dans la Galerie, une photo de slide) : seulement celles arrivées par ce tournage, ou d'avant la Galerie.
  const dePlan = (nom) => { const l = lienVersId(nom); const f = l ? parId.get(l.id) : null; return !f || f.origine?.tournage === t.id; };
  const photosPar = new Map();
  for (const p of planEffectif(config, t).prises || []) {
    const slugs = (p.contenus || []).map((c) => c.slug);
    if (p.type === "face") {
      if (slugs.some((s) => lister(path.join(config.media, s, "face")).some((e) => !e.isDirectory() && estOriginale(e.name)))) r.add(p.n);
    } else if (p.type === "b-roll") {
      if (clipsDuPlan.includes(p.n)) r.add(p.n);
    } else if (p.type === "photo" && slugs[0]) {
      const s = slugs[0];
      if (!photosPar.has(s)) {
        photosPar.set(s, lister(path.join(config.media, s, "photos")).filter((e) => !e.name.startsWith(".") && EXT_IMAGE.has(path.extname(e.name).toLowerCase()) && dePlan(e.name)).length);
      }
      if (photosPar.get(s) > 0) { r.add(p.n); photosPar.set(s, photosPar.get(s) - 1); }
    }
  }
  return r;
}

// La taille lisible d'un fichier qui arrive (« 120 Mo »).
export function tailleLisible(octets) {
  const mo = (Number(octets) || 0) / 1e6;
  if (mo < 0.1) return "moins de 0,1 Mo";
  if (mo >= 1000) return `${(mo / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Go`;
  return `${Math.max(mo < 10 ? Math.round(mo * 10) / 10 : Math.round(mo), 0).toLocaleString("fr-FR")} Mo`;
}

// Ce qui arrive en ce moment dans le dossier d'arrivée pour ce plan : les fichiers reçus en entier et ceux
// encore en réception, avec leur taille du moment (jamais de chemin : l'interface n'en montre pas).
export function receptionDuPlan(config, t) {
  const { fichiers, en_cours: enCours, partiels } = arriveesPertinentes(config.arrivees, lireDate(t.cree_le) || new Date(0),
    { audio: voixAttendues(config, t).length > 0, media: config.media });
  const vu = (f) => ({ nom: f.nom, type: f.type, taille: f.taille, taille_lisible: tailleLisible(f.taille) });
  return { recus: fichiers.map(vu), en_cours: enCours.map(vu), partiels: partiels.length, le: isoZurich() };
}

// Les enregistrements d'écran encore attendus (studio de Yoan, 29/11/2026) : un reel en écran partagé arrive en deux
// vidéos, la sienne de l'iPhone et l'enregistrement de son écran, posé par lui dans ses Téléchargements. Sa prise face
// caméra (pas sautée) compte donc une vidéo de plus tant que le dossier écran du reel est vide. Rien chez Romain.
function ecransEnPlus(config, t, suivi) {
  if (!config.client?.ecran_partage) return 0;
  const sautees = new Set(suivi.sautees);
  const prises = (planEffectif(config, t).prises || []).filter((p) => !sautees.has(p.n));
  return ecransAttendus(config, { prises }).length;
}

// Vérifie ce qui est arrivé : compare le nombre de vidéos et de photos attendues (prises à filmer, pas
// encore rangées) à ce que le dossier d'arrivée contient depuis la création du plan (mêmes règles que le
// rangement : vidéos et photos du téléphone seulement, jamais les autres fichiers ; un fichier encore en
// réception ne compte pas). Un mémo vocal compte comme la vidéo de sa voix, seulement quand un reel du plan attend
// sa voix (plans filmés avec sa voix).
export function verifierArrivees(config, t, suivi) {
  const rangees = dejaRangees(config, t);
  const attendues = aFilmer(config, t, suivi).filter((p) => !rangees.has(p.n));
  const attendu = { videos: attendues.filter((p) => p.type !== "photo").length + ecransEnPlus(config, t, suivi), photos: attendues.filter((p) => p.type === "photo").length };
  const { fichiers, partiels, en_cours: enCours } = arriveesPertinentes(config.arrivees, lireDate(t.cree_le) || new Date(0),
    { audio: voixAttendues(config, t).length > 0, media: config.media });
  const recu = { videos: fichiers.filter((f) => f.type !== "photo").length, photos: fichiers.filter((f) => f.type === "photo").length };
  const manque = { videos: Math.max(0, attendu.videos - recu.videos), photos: Math.max(0, attendu.photos - recu.photos) };
  const en_trop = { videos: Math.max(0, recu.videos - attendu.videos), photos: Math.max(0, recu.photos - attendu.photos) };
  const en_reception = enCours.map((f) => ({ nom: f.nom, type: f.type, taille: f.taille, taille_lisible: tailleLisible(f.taille) }));
  const complet = !manque.videos && !manque.photos && !partiels.length && !enCours.length;
  const morceaux = [];
  if (manque.videos) morceaux.push(pluriel(manque.videos, "vidéo", "vidéos"));
  if (manque.photos) morceaux.push(pluriel(manque.photos, "photo", "photos"));
  let message;
  if (!config.arrivees) message = `Je ne sais pas encore où arrivent tes fichiers sur ce Mac. Préviens ${contact()}.`;
  else if (enCours.length) {
    const quoi = enCours.length === 1
      ? `${enCours[0].type === "photo" ? "Une photo" : enCours[0].type === "audio" ? "Ton mémo vocal" : "Une vidéo"} est en cours de réception (${tailleLisible(enCours[0].taille)} reçus pour l'instant)`
      : `${pluriel(enCours.length, "fichier", "fichiers")} sont en cours de réception (${tailleLisible(enCours.reduce((n, f) => n + f.taille, 0))} reçus pour l'instant)`;
    message = `${quoi}. Laisse ton téléphone près du Mac jusqu'à la fin de l'envoi : je regarde tout seul et je te dis quand c'est fini.`;
  } else if (morceaux.length) {
    message = `Je ne vois pas encore tous tes fichiers : il manque ${morceaux.join(" et ")} (j'en vois ${pluriel(recu.videos, "vidéo", "vidéos")}${attendu.photos || recu.photos ? ` et ${pluriel(recu.photos, "photo", "photos")}` : ""}). Attends que l'envoi soit fini, puis recoche.`;
  } else if (partiels.length) message = "Un envoi est encore en cours. Attends qu'il soit fini, puis recoche.";
  else {
    const trop = [];
    if (en_trop.videos) trop.push(pluriel(en_trop.videos, "vidéo", "vidéos"));
    if (en_trop.photos) trop.push(pluriel(en_trop.photos, "photo", "photos"));
    message = `Tout est arrivé${trop.length ? `, et même ${trop.join(" et ")} de plus que prévu : ce que je ne reconnais pas t'attendra dans ta Galerie` : ""}. Tu peux valider la fin du tournage.`;
  }
  return { le: isoZurich(), complet: complet && Boolean(config.arrivees), attendu, recu, manque, en_trop, en_reception, message };
}

// Après un rangement : ce qui manque encore pour ce plan (prises à filmer ni rangées dans leur dossier, ni
// posées dans « À ranger »). Tant qu'il en reste, le plan reste « à finir » et propose de ranger à nouveau.
export function resteARanger(config, t, suivi) {
  const rangees = dejaRangees(config, t);
  const attendues = aFilmer(config, t, suivi).filter((p) => !rangees.has(p.n));
  const j = lireJson(path.join(config.media, "_a-ranger", "a-ranger.json"), null);
  const liste = Array.isArray(j?.fichiers) ? j.fichiers : j?.fichiers && typeof j.fichiers === "object"
    ? Object.entries(j.fichiers).map(([nom, v]) => ({ nom, ...v })) : [];
  const deCote = liste.filter((f) => f?.nom && f.tournage === t.id && existe(path.join(config.media, "_a-ranger", f.nom)));
  const photosDeCote = deCote.filter((f) => f.type_probable === "photo").length;
  const videosDeCote = deCote.length - photosDeCote;
  return {
    videos: Math.max(0, attendues.filter((p) => p.type !== "photo").length + ecransEnPlus(config, t, suivi) - videosDeCote),
    photos: Math.max(0, attendues.filter((p) => p.type === "photo").length - photosDeCote),
  };
}

// Ordre des sections du plan dans le studio (lot 13) : toutes les face caméra, puis tous les b-rolls,
// puis toutes les photos. Le plan est déjà écrit dans cet ordre (tournage.py le vérifie) ; le tri, stable,
// garde le numéro de chaque prise et rattrape un plan plus ancien qui ne le serait pas.
const ORDRE_TYPES = ["face", "b-roll", "photo"];

// Les bulles du plan, dans l'ordre de tournage. Face caméra : le texte complet du script, qui commence
// par l'accroche choisie (outils/brief.py). B-roll : chaque mouvement avec la phrase qu'il illustre.
export function bulles(config, t, titres = new Map()) {
  const textes = new Map();
  // Le texte complet, et l'accroche par laquelle il commence (pour la montrer en tête de la bulle).
  const texteDe = (slug) => {
    if (!textes.has(slug)) {
      const md = lireTexte(path.join(config.depot, "contenus", slug, "script.md"), null);
      const d = decouperScript(md);
      const liste = accrochesDe(d.accroches);
      const n = accrocheDansTexte(liste, d.script);
      // Lot 14 : « - Découpage : un morceau par ligne » dans l'en-tête = chaque ligne du texte est un
      // morceau dit d'une traite (skill reel-script) ; sinon l'interface regroupe les phrases (repli).
      textes.set(slug, { script: d.script || null, accroche: liste.find((a) => a.n === n)?.texte || null,
        decoupage: d.script && enTeteEnMorceaux(md) ? "morceaux" : null });
    }
    return textes.get(slug);
  };
  const contenusDe = (p) => (p.contenus || []).map((c) => ({ slug: c.slug, titre: titres.get(c.slug) || c.slug }));
  const prises = (planEffectif(config, t).prises || []).filter((p) => ORDRE_TYPES.includes(p.type))
    .map((p, i) => ({ p, i })).sort((a, b) => ORDRE_TYPES.indexOf(a.p.type) - ORDRE_TYPES.indexOf(b.p.type) || a.i - b.i)
    .map((x) => x.p);
  return prises.map((p) => {
    const b = { n: p.n, type: p.type, lieu: p.lieu || null, materiel: Array.isArray(p.materiel) ? p.materiel : [],
      duree_s: Number(p.duree_s) || null, deja: Boolean(p.deja_en_bibliotheque || p.en_galerie), contenus: contenusDe(p),
      // Lot 15 : pris dans la Galerie après le plan (rien à tourner), ou ajouté après le plan (« J'en tourne un nouveau »).
      ...(p.en_galerie ? { galerie: true } : {}), ...(p.ajoutee ? { ajoutee: true } : {}) };
    if (p.type === "face") {
      b.titre = "Face caméra";
      // Un reel en plans filmés avec sa voix : la prise face caméra est sa voix seule (2026-11-20).
      if (b.contenus[0] && genreDuContenu(config, b.contenus[0].slug) === "plans-voix") { b.titre = "Ta voix"; b.voix = true; }
      const x = b.contenus[0] ? texteDe(b.contenus[0].slug) : { script: null, accroche: null, decoupage: null };
      b.script = x.script;
      b.accroche = x.accroche;
      b.decoupage = x.decoupage;
      // Test d'accroches (19/12/2026) : les accroches à dire à la suite et les deux fins (plan de tournage, contrat 2.3),
      // avec le cadrage de chaque accroche lu dans le brief (brief.py lire).
      if (p.essais && typeof p.essais === "object" && b.contenus[0] && testAccroches(config)) b.essais = essaisDeLaPrise(config, b.contenus[0].slug, p.essais);
      // Écran partagé avec mindmap (studio de Yoan, contrat 5.1) : le lien public de sa mindmap, qu'il ouvre sur son Mac
      // pendant qu'il filme. Seulement une adresse https (jamais un chemin), et seulement chez un client qui a le format.
      if (p.genre === "ecran_partage" && config.client?.ecran_partage) {
        b.ecran_partage = true;
        b.titre = "Face caméra en écran partagé";
        b.mindmap = lienMindmap(p.mindmap);
      }
    } else if (p.type === "b-roll") {
      b.titre = "B-roll";
      const mouv = (p.mouvements || []).filter(Boolean);
      b.mouvements = (mouv.length ? mouv : [p.ce_qu_on_voit || ""]).map((m, i) => ({
        texte: String(m),
        phrases: (p.contenus || []).flatMap((c) => (c.usages || []).filter((u) => (u.mouvement || 1) === i + 1 && u.phrase)
          .map((u) => ({ phrase: u.phrase, titre: titres.get(c.slug) || c.slug }))),
      }));
      b.consigne = mouv.length ? (p.ce_qu_on_voit || null) : null;
    } else {
      b.titre = "Photo";
      b.photo = p.ce_qu_on_voit || null;
      b.phrases = (p.contenus || []).flatMap((c) => (c.usages || []).filter((u) => u.phrase).map((u) => ({ phrase: u.phrase, titre: titres.get(c.slug) || c.slug })));
    }
    return b;
  });
}

// Les essais d'une prise face (contrat 2.3) tels que l'interface les montre : chaque accroche avec son cadrage (ou son
// plan d'ouverture) pris dans les versions du brief, les deux fins. Rien d'autre que ce que dit le plan.
export function essaisDeLaPrise(config, slug, essais) {
  const brief = lireVersionsBrief(config.depot, slug);
  const debutDe = (id) => brief?.liste?.find((x) => x.id === id)?.debut || null;
  const accroches = (Array.isArray(essais.accroches) ? essais.accroches : []).filter((a) => a && a.texte).map((a) => {
    const d = debutDe(a.version);
    return { version: String(a.version || ""), n: Number(a.n) || null, texte: String(a.texte),
      cadrage: d?.genre === "face" && d.cadrage ? String(d.cadrage) : null };
  });
  const fins = (Array.isArray(essais.fins) ? essais.fins : []).filter((f) => f && f.texte && ["fin-essai", "fin-normale"].includes(f.id))
    .map((f) => ({ id: f.id, texte: String(f.texte) }));
  const v1 = debutDe("v1");
  return { accroches, fins, cadrage_v1: v1?.genre === "face" && v1.cadrage ? String(v1.cadrage) : null };
}

// Le lien d'une mindmap tel que le plan le donne : une adresse https seulement, sinon rien (le studio n'ouvre jamais un
// chemin ni une autre sorte d'adresse).
export function lienMindmap(v) {
  try {
    const u = new URL(String(v || ""));
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

// Le suivi tel que l'interface le lit (le bouton n'est actif qu'après une vérification complète, la
// dernière étape cochée).
export function suiviPublic(suivi, enCours = false) {
  return {
    coches: suivi.coches, sautees: suivi.sautees, memes: suivi.memes || {}, envoi: suivi.envoi, verification: suivi.verification,
    fenetre: suivi.fenetre || null,
    valide_le: suivi.valide_le, rangement: enCours ? { en_cours: true } : suivi.rangement,
    peut_valider: Boolean(suivi.envoi && suivi.verification?.complet && !enCours),
    a_finir: !enCours && aFinir(suivi),
  };
}

// Retirer un plan du brief (22/11/2026) : refusé quand il est déjà filmé, c'est-à-dire quand une prise qui le sert est
// cochée dans un plan de tournage, ou que la fin de ce tournage est validée (ses vidéos sont rangées). `retires` : les
// plans qui partent du brief ({ type, phrase }). Une photo : toute prise photo cochée de ce contenu compte (on ne sait
// pas laquelle des photos elle était).
export function dejaFilme(config, tournages, slug, retires) {
  for (const t of tournages || []) {
    if (!(t.contenus || []).includes(slug)) continue;
    const id = t.id || String(t.fichier || "").replace(/\.json$/, "");
    const suivi = lireSuivi(config, id);
    // Toutes ses prises sautées, fin validée : rien de ce contenu n'a été filmé dans ce plan (2026-12-03).
    if (contenusSautes(t, suivi).has(slug)) continue;
    const coches = new Set(suivi.coches);
    for (const p of t.prises || []) {
      const c = (p.contenus || []).find((x) => x.slug === slug);
      if (!c || p.deja_en_bibliotheque) continue;
      const sert = retires.some((r) => (r.type === "photo" ? p.type === "photo"
        : p.type === "b-roll" && (!r.phrase || (c.usages || []).some((u) => memePhrase(u.phrase, r.phrase)))));
      if (sert && (coches.has(p.n) || suivi.valide_le)) return true;
    }
  }
  return false;
}

