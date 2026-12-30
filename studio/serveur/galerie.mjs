// La Galerie vue par le serveur (lot 15, CONTRAT-STUDIO.md section 18) : listes et fiches pour l'interface, le stock
// d'un brief, les photos d'un carrousel, la copie sans chemins pour le head of content, la description par la file.
// Lecture seule ici, sauf la description (validée par le schéma, écrite sous le verrou de la Galerie) ; les écritures
// qui touchent le dossier média passent par rangement/galerie.mjs (outilGalerie).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CODE } from "./config.mjs";
import { lireJson, existe, isoZurich, lister, dossierMontage } from "./outils.mjs";
import { estMonte } from "./stades.mjs";
import { retoucheEnAttente } from "./lecture.mjs";
import { rushUtileAuTest } from "./versions.mjs";
import { executer, lireVerdict } from "./commandes.mjs";
import { ErreurStudio, MESSAGE_GENERIQUE } from "./depot-outils.mjs";
import { contact, clientActif } from "./client.mjs";
import {
  Galerie, dossierGalerie, ID_GALERIE, ecart, postes, lienVersId, plansEffectifs, photosDesSlides, validerDescription, consigneDescription,
  bloquantsSuppression, reservationsStock, brollsPartages, regle3Videos, ECART_MIN, sonsActifs, galerieDAbord, typesGalerie, TYPES_VIDEO, typeVu, avecExercices,
  seDecrit, champsRecherche,
} from "../rangement/lib/galerie.mjs";
import { titreProvisoire } from "../rangement/lib/analyse.mjs";
import { outil } from "../rangement/lib/commun.mjs";
import { stockageDe, champsStockage, blocStockage } from "./stockage.mjs";

export { ID_GALERIE, dossierGalerie };
export const galerieDe = (config) => new Galerie(dossierGalerie(config));

const enc = encodeURIComponent;
export const urlFichier = (f) => `/api/galerie/${enc(f.id)}/fichier?v=${f.taille || 0}`;
export function urlVignette(f) {
  const v = f.vignettes || [];
  if (!v.length) return null;
  return `/api/galerie/${enc(f.id)}/vignette?v=${enc(String(f.ajoute_le || "")).slice(-12)}`;
}
// L'image d'une fiche : celle du milieu d'un clip, ou la photo réduite.
export function cheminVignette(g, f) {
  const v = f.vignettes || [];
  const rel = v[1] || v[0];
  return rel ? path.join(g.racine, rel) : null;
}

// Les actions de description de la file, par id de fichier.
function descriptions(actions = []) {
  const r = new Map();
  for (const a of actions) if (a.type === "description" && a.galerie && ["en_file", "en_cours"].includes(a.statut)) r.set(a.galerie, a.statut);
  return r;
}

// Ce que la recherche lit : la description entière, les mots-clés, le type ; et ce qu'on y entend, le titre tiré de la
// transcription, le nom du fichier (06/12/2026 : un plan se cherche aussi par une phrase qu'on y entend).
function texteRecherche(f) {
  if (f.type === "son") return [f.son?.nom, f.son?.genre, String(f.nom_origine || "").replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[_\-.]+/g, " "), "son"].filter(Boolean).join(" ");
  const c = champsRecherche(f);
  return [c.titre, c.description, c.entendu, c.plan, c.fichier.replace(/[_\-.]+/g, " "), f.type === "photo" ? "" : "video"].filter(Boolean).join(" ");
}

// Le titre d'un fichier : le nom d'un son ; la description d'un b-roll ou d'une photo ; la première phrase d'une face
// caméra (Galerie d'abord) ; sinon rien (l'interface dit « Description en cours »).
function titreFichier(f) {
  if (f.type === "son") return f.son?.nom || null;
  // Un écran : ce qu'on y voit dit mieux ce que c'est que sa première phrase entendue.
  if (f.description?.titre && (f.type === "b-roll" || f.type === "photo" || f.type === "ecran")) return f.description.titre;
  return f.titre_auto || f.description?.titre || null;
}

// La Galerie d'abord (studio de Yoan) : ce qu'on dit en plus d'un fichier arrivé : son tournage (plan, sinon jour), où en
// est son analyse, son type et qui l'a choisi, l'autre moitié d'un enregistrement caméra + écran, un titre provisoire.
function enPlus(f, paires) {
  const o = f.origine || {};
  const autre = o.paire ? (paires.get(o.paire) || []).find((x) => x.id !== f.id) || null : null;
  let titre = titreFichier(f);
  if (!titre && f.type === "ecran" && autre) { const t = titreFichier(autre); if (t) titre = `Écran de « ${t} »`; }
  return {
    ...(titre ? { titre } : { titre: null, titre_provisoire: titreProvisoire(f.type, f.pris_le) }),
    tournage_cle: o.tournage ? `plan:${o.tournage}` : o.jour ? `jour:${o.jour}` : f.pris_le ? `jour:${String(f.pris_le).slice(0, 10)}` : null,
    tournage_plan: o.tournage || null, tournage_jour: o.jour || (f.pris_le ? String(f.pris_le).slice(0, 10) : null),
    analyse: f.analyse?.etat || null, type_par: f.type_par || null, type_raison: f.type_raison || null,
    parole: f.parole?.debut ? f.parole.debut.slice(0, 160) : null,
    ...(autre ? { paire: { id: autre.id, type: autre.type, source: autre.origine?.source || null } } : {}),
  };
}

function resume(f, enFile, reservations = null, paires = null, config = null) {
  // Un brief qui compte dessus (plan pris dans la Galerie, lien posé seulement avant le montage) l'utilise déjà.
  const slugs = [...new Set([...(f.utilisations || []).map((u) => u.slug), ...((reservations?.get(f.id)) || []).map((r) => r.slug)])];
  // Un son n'a pas de description écrite par une session : son nom et son genre (bruitage ou musique) en tiennent lieu.
  const son = f.type === "son";
  // Un type que ce client ne fait pas décrire (face caméra ou écran chez Romain, face caméra déjà dans une vidéo chez
  // Yoan) non plus : son titre vient de ce qu'il dit. Une description déjà écrite se montre toujours.
  const sansDescription = son || (!f.description && !f.description_erreur && !seDecrit(f, config));
  return {
    id: f.id, type: f.type, ...(config && avecExercices(config) ? { type_vu: typeVu(f, config) } : {}), titre: titreFichier(f),
    ...(paires ? enPlus(f, paires) : {}),
    ...(son ? { son: { nom: f.son?.nom || null, genre: f.son?.genre || null, par: f.son?.par || "studio" } } : {}), taille: f.taille || 0, duree_s: f.duree_s ?? null,
    orientation: f.orientation || null, pris_le: f.pris_le || null, ajoute_le: f.ajoute_le || null,
    utilise: slugs.length, contenus: slugs,
    description: sansDescription ? "sans" : enFile.has(f.id) ? "en_cours" : f.description ? "faite" : f.description_erreur ? "erreur" : "a_faire",
    url: urlFichier(f), vignette_url: urlVignette(f), recherche: texteRecherche(f),
    // Galerie en ligne (réglage « stockage », contrat 18.2 ter) : sur le Mac, confirmé en ligne, envoi. Absents sinon.
    ...(config && stockageDe(config) ? champsStockage(dossierGalerie(config), f) : {}),
  };
}

// GET /api/galerie : tous les fichiers (le plus récent d'abord), les compteurs et la place prise.
// Les fichiers d'un même enregistrement caméra + écran (Galerie d'abord) : horodatage -> fiches.
function lesPaires(fichiers) {
  const r = new Map();
  for (const f of fichiers) if (f.origine?.paire) r.set(f.origine.paire, [...(r.get(f.origine.paire) || []), f]);
  return r;
}

export function vueGalerie(config, { actions = [], pour = null, cartes = [], reception = [], stockage = null } = {}) {
  const g = galerieDe(config);
  const enFile = descriptions(actions);
  const gda = galerieDAbord(config);
  const index = g.index().fichiers;
  const paires = gda ? lesPaires(index) : null;
  const sorties = pour ? postes(config.depot) : null;
  const reservations = reservationsStock(config.depot);
  const partage = brollsPartages(config);
  const regle = regle3Videos(config);
  const titres = new Map(cartes.filter((c) => c.slug).map((c) => [c.slug, c.titre || c.slug]));
  // Pour un contenu (sélecteur du brief, du montage, d'une slide) : ce qui peut y resservir, et sinon pourquoi.
  // Chez un client qui partage ses b-rolls (réglage « reutiliser_brolls », studio de Yoan) : le sélecteur sert à son
  // propre choix, tout b-roll y est sélectionnable ; les autres vidéos qui s'en servent sont dites, sans bloquer.
  const fichiers = index.map((f) => {
    const r = resume(f, enFile, reservations, paires, config);
    if (!pour) return r;
    // Galerie d'abord : le choix du client pour sa vidéo ; ce qui y est déjà est dit (il ne se choisit pas deux fois).
    if (gda) r.dans_ce_contenu = (f.utilisations || []).some((u) => u.slug === pour);
    const e = ecart(f, config.depot, { pour, sorties, reservations, partage, regle });
    if ((partage && f.type === "b-roll") || (gda && f.type !== "son")) {
      const aussi = r.contenus.filter((s) => s !== pour).map((s) => ({ slug: s, titre: titres.get(s) || s }));
      return { ...r, reutilisable: true, raison: null, attendre: 0, aussi_dans: aussi };
    }
    return { ...r, reutilisable: e.reutilisable, raison: e.raison, attendre: e.attendre };
  });
  // Galerie d'abord : les tournages (plan, sinon jour d'arrivée), du plus récent au plus ancien, et ce qui arrive.
  const extra = {};
  if (gda) {
    const t = new Map();
    for (const f of fichiers) {
      if (!f.tournage_cle) continue;
      const x = t.get(f.tournage_cle) || { cle: f.tournage_cle, plan: f.tournage_plan, jour: f.tournage_jour, n: 0, dernier: "" };
      x.n++;
      if (String(f.ajoute_le || "") > x.dernier) x.dernier = String(f.ajoute_le || "");
      t.set(f.tournage_cle, x);
    }
    extra.tournages = [...t.values()].sort((a, b) => b.dernier.localeCompare(a.dernier));
    extra.types = Object.fromEntries(typesGalerie(config).map((x) => [x.id, fichiers.filter((f) => (f.type_vu || f.type) === x.id).length]));
    extra.reception = reception.map((x) => ({ type: x.type, taille: x.taille, ...(x.icloud ? { icloud: true } : {}), ...(x.cloud ? { cloud: true } : {}) }));
    extra.en_analyse = fichiers.filter((f) => f.analyse && f.analyse !== "faite" && f.analyse !== "erreur").length;
  }
  return {
    ...(pour && partage ? { brolls_partages: true } : {}),
    ...(pour && !regle ? { sans_regle_3_videos: true } : {}),
    ...(gda ? { galerie_d_abord: true, ...extra } : {}),
    fichiers,
    total: fichiers.length,
    photos: fichiers.filter((f) => f.type === "photo").length,
    brolls: fichiers.filter((f) => f.type === "b-roll").length,
    // Les sons (studio de Yoan, réglage « galerie_sons ») : absents chez Romain.
    ...(sonsActifs(config) ? { sons: fichiers.filter((f) => f.type === "son").length } : {}),
    pas_utilises: fichiers.filter((f) => !f.utilise).length,
    taille_totale: fichiers.reduce((s, f) => s + (f.taille || 0), 0),
    en_description: fichiers.filter((f) => f.description === "en_cours").length,
    // Galerie en ligne : place en ligne et sur le Mac, coût estimé du mois, migration, récupération, ménage proposé.
    ...(stockageDe(config) ? { stockage: blocStockage(config, index, stockage || {}) } : {}),
  };
}

// GET /api/galerie/:id : la fiche, ses contenus (titre, étape, posté ou pas), si on peut la supprimer, la règle des 3 vidéos.
export function ficheGalerie(config, id, { actions = [], cartes = [] } = {}) {
  const g = galerieDe(config);
  const f = g.fiche(id);
  if (!f) return null;
  const parSlug = new Map(cartes.filter((c) => c.slug).map((c) => [c.slug, c]));
  const sorties = postes(config.depot);
  const sortis = new Map(sorties.map((p) => [p.slug, p]));
  const vus = new Set();
  const utilisations = [];
  for (const u of f.utilisations || []) {
    if (vus.has(u.slug)) continue;
    vus.add(u.slug);
    const c = parSlug.get(u.slug);
    utilisations.push({
      slug: u.slug, titre: c?.titre || u.slug, format: c?.format || null, stade: c?.stade || null, libelle: c?.libelle || null,
      poste_le: sortis.has(u.slug) ? new Date(sortis.get(u.slug).quand).toISOString() : null, le: u.le || null,
      slides: (f.utilisations || []).filter((x) => x.slug === u.slug && x.slide).map((x) => x.slide),
      existe: Boolean(c),
    });
  }
  // Les briefs qui comptent dessus sans l'avoir encore reçu (plan pris dans la Galerie) : montrés comme prévus.
  const reservations = reservationsStock(config.depot);
  for (const r of reservations.get(f.id) || []) {
    if (vus.has(r.slug)) continue;
    vus.add(r.slug);
    const c = parSlug.get(r.slug);
    utilisations.push({ slug: r.slug, titre: c?.titre || r.slug, format: c?.format || null, stade: c?.stade || null, libelle: c?.libelle || null,
      poste_le: sortis.has(r.slug) ? new Date(sortis.get(r.slug).quand).toISOString() : null, le: r.le || null, slides: [], existe: Boolean(c), prevu: true });
  }
  const bloquants = bloquantsSuppression(f, config.depot, { reservations });
  const b = bloquants[0] ? parSlug.get(bloquants[0]) : null;
  let tournage = null;
  if (f.origine?.tournage) {
    const t = lireJson(path.join(config.depot, "tournages", `${f.origine.tournage}.json`), null);
    tournage = t ? { id: f.origine.tournage, cree_le: t.cree_le || null } : { id: f.origine.tournage, cree_le: null };
  }
  const paires = galerieDAbord(config) ? lesPaires(g.index().fichiers) : null;
  return {
    ...resume(f, descriptions(actions), reservations, paires, config),
    ...(paires ? { types_possibles: TYPES_VIDEO.includes(f.type) ? typesGalerie(config).filter((t) => TYPES_VIDEO.includes(t.id) || t.id === "exercice") : [],
      parole_entiere: f.parole?.debut || null } : {}),
    description_detail: f.description || null,
    description_erreur: f.description_erreur?.message || null,
    nom_origine: f.nom_origine || null,
    origine: { genre: f.origine?.genre || "ajout", ligne: f.origine?.ligne || null, tournage, jour: f.origine?.jour || null },
    utilisations,
    supprimable: bloquants.length ? { ok: false, slug: bloquants[0], titre: b?.titre || bloquants[0], format: b?.format || null } : { ok: true },
    ecart: ecart(f, config.depot, { sorties, reservations, regle: regle3Videos(config) }),
  };
}

// Le stock d'un brief de reel (section 18) : les plans effectifs avec de quoi les montrer.
export function stockDuBrief(config, slug) {
  const g = galerieDe(config);
  const plans = plansEffectifs(config, slug, { galerie: g });
  if (!plans) return null;
  return plans.map((p) => {
    if (p.etat !== "stock") return p;
    const f = g.fiche(p.stock.id);
    return { ...p, fichier: f ? { id: f.id, type: f.type, titre: f.description?.titre || null, duree_s: f.duree_s ?? null,
      url: urlFichier(f), vignette_url: urlVignette(f) } : null };
  });
}

// Les photos d'un carrousel slide par slide, et les propositions écrites par l'agent (stock.json, « slides »).
export function photosDuCarrousel(config, slug) {
  const g = galerieDe(config);
  const montrer = (id) => {
    const f = g.fiche(id);
    return f ? { id: f.id, titre: f.description?.titre || null, vignette_url: urlVignette(f), url: urlFichier(f),
      utilise: new Set((f.utilisations || []).map((u) => u.slug)).size } : null;
  };
  const posees = photosDesSlides(config.media, slug);
  const choisies = {};
  for (const [n, ids] of Object.entries(posees)) choisies[n] = ids.map(montrer).filter(Boolean);
  const stock = lireJson(path.join(config.depot, "contenus", slug, "stock.json"), null);
  const propositions = {};
  for (const s of Array.isArray(stock?.slides) ? stock.slides : []) {
    const n = Number(s?.n);
    if (!Number.isInteger(n)) continue;
    propositions[n] = {
      propositions: (Array.isArray(s.propositions) ? s.propositions : []).map((p) => {
        const m = montrer(p?.id);
        return m ? { ...m, raison: String(p.raison || "") } : null;
      }).filter(Boolean),
      note: s.note ? String(s.note) : null,
    };
  }
  return { choisies, propositions };
}

// La copie sans chemins pour le head of content (DEPOT/galerie/index.json) : ce qui est en stock, décrit, utilisé, et
// la règle des 3 vidéos, pour qu'il cherche dans la Galerie depuis le cloud comme sur le Mac.
export function galerieSansChemins(config) {
  const g = galerieDe(config);
  if (!existe(g.racine)) return null;
  const sorties = postes(config.depot);
  const reservations = reservationsStock(config.depot);
  const regle = regle3Videos(config);
  return {
    version: 1,
    // null : pas de règle des 3 vidéos chez ce client (studio de Yoan, 06/12/2026), le head of content n'écarte rien.
    regle: regle ? { ecart_min_videos: ECART_MIN } : null,
    // Les sons servent au montage seulement : pas dans la copie du head of content (ses plans et ses photos).
    // Ni ses faces caméra ni ses écrans (Galerie d'abord) : ce ne sont pas des plans à proposer.
    fichiers: g.index().fichiers.filter((f) => f.type === "b-roll" || f.type === "photo").map((f) => {
      const { fichier, vignettes, nom_origine, ...reste } = f;
      return { ...reste, ...(avecExercices(config) ? { categorie: typeVu(f, config) } : {}), ecart: ecart(f, config.depot, { sorties, reservations, regle }) };
    }),
  };
}

// ---------------------------------------------------------------- un plan ajouté pendant le montage

// « Ajouter un plan de ta Galerie » depuis le chat du monteur (06/12/2026) : les fichiers posés dans le contenu
// (poses : [{ id, dossier }], lus dans la sortie de l'outil) et la note facultative du client (où le mettre).
// bulle : ce que le client voit dans le chat, à sa place (sans nom de fichier ni chemin) ; envoi : ce que reçoit le
// monteur, de quoi l'utiliser sans chercher (chemin posé, durée, description, moments utilisables, sa note).
const secondes = (n) => `${String(Math.round(Number(n) * 10) / 10).replace(".", ",")} s`;
export function messagePlansAjoutes(config, slug, poses, note = null) {
  const g = galerieDe(config);
  const prenom = (config.client || clientActif()).prenom;
  const fiches = poses.map((x) => ({ ...x, f: g.fiche(x.id) })).filter((x) => x.f);
  const titre = (f) => titreFichier(f) || (f.type === "photo" ? "photo sans titre" : "plan sans titre");
  const note1 = String(note || "").replace(/\s+/g, " ").trim();
  const photos = fiches.filter((x) => x.f.type === "photo").length;
  const quoi = fiches.length === 1 ? (photos ? "la photo" : "le plan") : photos === fiches.length ? `${fiches.length} photos` : `${fiches.length} plans`;
  const noms = fiches.map((x) => `« ${titre(x.f)} »`).join(", ");
  const bulle = fiches.length === 1
    ? `J'ai ajouté ${quoi} ${noms} de ma Galerie${note1 ? ` : ${note1}` : "."}`
    : `J'ai ajouté ${quoi} de ma Galerie (${noms})${note1 ? ` : ${note1}` : "."}`;
  const lignes = fiches.map(({ id, dossier, f }) => {
    const d = f.description || {};
    const ext = path.extname(f.fichier || "");
    const chemin = path.join(config.media, slug, dossier, `${id}${ext}`);
    const genre = f.type === "photo" ? "photo" : `vidéo${Number(f.duree_s) > 0 ? ` de ${secondes(f.duree_s)}` : ""}${f.orientation ? `, ${f.orientation}` : ""}`;
    const passages = (d.passages || []).filter((x) => x && Number.isFinite(Number(x.debut)) && Number.isFinite(Number(x.fin)))
      .map((x) => `${secondes(x.debut)} à ${secondes(x.fin)}${x.note ? ` (${x.note})` : ""}`);
    return `- ${chemin} (${genre}) : « ${titre(f)} ».`
      + (d.ce_qu_on_voit ? ` Ce qu'on voit : ${d.ce_qu_on_voit}` : "")
      + (d.action ? ` Action : ${d.action}` : "")
      + (passages.length ? ` Moments utilisables : ${passages.join(" ; ")}.` : "");
  });
  const un = fiches.length === 1;
  const envoi = [
    `${prenom} vient d'ajouter depuis sa Galerie ${un ? (photos ? "une photo" : "un plan") : `${fiches.length} fichiers`} pour cette vidéo. Il ${un ? "l'a" : "les a"} choisi${un ? "" : "s"} lui-même : tu ${un ? "l'" : "les "}utilises, tu ne ${un ? "l'" : "les "}écartes pas (consignes : « Un plan qu'il ajoute depuis sa Galerie pendant le montage »).`,
    ...lignes,
    note1 ? `Où le mettre, d'après lui : « ${note1} ».` : `Il n'a pas dit où : pose-${un ? "le" : "les"} sur la phrase qu'${un ? "il illustre" : "ils illustrent"} le mieux, et dis-lui où.`,
    `${un ? "Le fichier est déjà" : "Les fichiers sont déjà"} dans le dossier du contenu et noté${un ? "" : "s"} dans sa fiche : ne ${un ? "le" : "les"} repose pas avec galerie.mjs. Si tu es au milieu d'une étape, finis-la, puis intègre-${un ? "le" : "les"} (dans le plan s'il n'est pas encore validé, sinon comme une retouche, jusqu'à l'aperçu).`,
  ].join("\n");
  return { bulle, envoi, n: fiches.length };
}

// ---------------------------------------------------------------- l'outil (écritures)

const PHRASES = {
  OCCUPE: "Un rangement est en cours : réessaie dans un instant.",
  INCONNU: "Ce fichier n'est plus dans ta Galerie.",
  CONTENU: "Je ne trouve pas ce contenu.",
  TYPE: "Ce n'est pas le bon genre de fichier pour ici.",
  RESERVE: "Ce plan sert déjà à un autre contenu pas encore posté : prends-en un autre.",
  FORMAT: "Je ne sais garder que des vidéos (MOV, MP4) et des photos (JPG, HEIC, PNG).",
  SON_ILLISIBLE: "Je n'arrive pas à lire ce son : rien n'est gardé. Essaie de l'exporter à nouveau.",
  NOM: "Donne-lui un nom de deux lettres au moins.",
  GENRE: "Choisis bruitage ou musique.",
  ILLISIBLE: "Je n'arrive pas à lire cette vidéo : rien n'est gardé. Essaie de l'exporter à nouveau.",
  FICHIER: "Je ne trouve plus ce fichier.",
  PLAN: "Je ne trouve plus ce plan dans ton brief : recharge.",
  SLIDE: "Je ne trouve pas cette slide.",
  SCHEMA: "Cette description n'est pas complète : remplis chaque ligne.",
};

export async function outilGalerie(config, args, { delaiMs = 10 * 60000 } = {}) {
  const script = path.join(CODE, "rangement", "galerie.mjs");
  if (!existe(script)) throw new ErreurStudio("GALERIE_ABSENTE", `Cette partie n'est pas encore installée sur ton Mac. Préviens ${contact()}.`, 503);
  // Le client du studio va à l'outil (ses réglages, comme « reutiliser_brolls »), même si le processus ne l'a pas reçu.
  const client = config.client?.id ? { STUDIO_CLIENT: config.client.id } : {};
  const r = await executer(process.execPath, [script, ...args, "--config", config.fichier], {
    cwd: CODE, env: { ...process.env, STUDIO_CONFIG: config.fichier, ...client }, delaiMs,
  });
  const v = lireVerdict(r.sortie);
  if (v?.ok) return { ...v, sortie: r.sortie };
  if (v && !v.ok) {
    const e = new ErreurStudio(v.code, v.code === "RECENT" ? phraseRecente(v.message) : PHRASES[v.code] || MESSAGE_GENERIQUE, 409);
    e.detail = v.message || null;
    throw e;
  }
  // L'outil s'est arrêté sans verdict : ce qu'il a écrit en erreur part au journal du serveur (refus), jamais au client.
  const e = new ErreurStudio("GALERIE_ECHEC", `Ça n'a pas marché. Réessaie, et si ça recommence, préviens ${contact()}.`, 500);
  e.detail = `code ${r.code} ${String(r.erreurs || "").trim().slice(-500)}`;
  throw e;
}

function phraseRecente(message) {
  const n = /attends encore (\d+)/.exec(String(message || ""))?.[1];
  return n ? `Ce plan est passé dans une vidéo trop récente : attends encore ${n} vidéo${n > 1 ? "s" : ""} avant de le reprendre.`
    : "Ce plan est passé dans une vidéo trop récente : prends-en un autre.";
}

// ---------------------------------------------------------------- la description (file des actions)

// Ce que regarde une session de description : l'original, sinon (Galerie en ligne) la version légère d'une vidéo ou la
// vignette d'une photo (720 px), toujours sur le Mac. null : rien à regarder.
export function sourceDescription(g, f) {
  if (!f) return null;
  if (existe(g.chemin(f))) return g.chemin(f);
  if (!f.distant) return null;
  if (f.type === "photo") { const v = (f.vignettes || [])[0]; return v && existe(path.join(g.racine, v)) ? path.join(g.racine, v) : null; }
  return f.legere && existe(path.join(g.racine, f.legere)) ? path.join(g.racine, f.legere) : null;
}

// Les images d'un clip, prises à intervalles réguliers (3 à 8), avec leur instant ; une photo réduite.
function imagesDe(g, f, travail) {
  const chemin = sourceDescription(g, f);
  if (f.type === "photo") {
    const vers = path.join(travail, "photo.jpg");
    const r = spawnSync("/usr/bin/sips", ["-s", "format", "jpeg", "-Z", "1024", chemin, "--out", vers], { encoding: "utf8" });
    if (r.status !== 0 || !fs.existsSync(vers)) {
      spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-i", chemin, "-frames:v", "1", "-vf", "scale=-2:1024", vers]);
    }
    return fs.existsSync(vers) ? [{ chemin: vers, t: null }] : [];
  }
  const L = Math.max(0.2, Number(f.duree_s) || 1);
  const n = Math.max(3, Math.min(8, Math.ceil(L / 2)));
  const r = [];
  for (let i = 0; i < n; i++) {
    const t = Math.round(((i + 0.5) * L / n) * 10) / 10;
    const img = path.join(travail, `image-${i + 1}.jpg`);
    const x = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-ss", t.toFixed(2), "-i", chemin, "-frames:v", "1",
      "-vf", "scale=-2:480", "-q:v", "4", img]);
    if (x.status === 0 && fs.existsSync(img)) r.push({ chemin: img, t });
  }
  return r;
}

// Le message de la session qui décrit un fichier : la consigne, puis les images. null si le fichier n'est plus là.
export function messageDescription(config, id) {
  const g = galerieDe(config);
  const f = g.fiche(id);
  if (!f || !sourceDescription(g, f)) return null;
  fs.mkdirSync(path.join(config.home, "galerie-travail"), { recursive: true });
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "galerie-description-"));
  try {
    const images = imagesDe(g, f, travail);
    if (!images.length) return null;
    const prenom = (config.client || clientActif()).prenom;
    const contenu = [{ type: "text", text: consigneDescription(f, { prenom }) }];
    for (const im of images) {
      if (im.t != null) contenu.push({ type: "text", text: `Image à ${String(im.t).replace(".", ",")} s :` });
      contenu.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(im.chemin).toString("base64") } });
    }
    return contenu;
  } finally {
    fs.rmSync(travail, { recursive: true, force: true });
  }
}

// La réponse d'une session de description : validée par le schéma, puis écrite dans la fiche (sous le verrou).
export function ecrireDescriptionDeSession(config, id, texte, actionId, { action = null } = {}) {
  const g = galerieDe(config);
  const f = g.fiche(id);
  if (!f) return { ok: false, pourquoi: "fichier absent", absent: true };
  // Le client a écrit sa description pendant que la session tournait : la sienne reste (jamais écrasée par une
  // réponse arrivée après). « Redécrire » demandé après sa retouche crée une action plus récente : elle remplace.
  if (retoucheApres(f, action)) return { ok: true, garde: true };
  const v = validerDescription(texte, { type: f.type, duree_s: f.duree_s });
  if (!v.ok) return v;
  try {
    g.sousVerrou(() => {
      const x = g.fiche(id);
      if (!x) return;
      if (retoucheApres(x, action)) return;
      x.description = { ...v.description, ecrite_le: isoZurich(), par: "studio", ...(actionId ? { action_id: actionId } : {}) };
      x.description_erreur = null;
      g.ecrireFiche(x);
    });
  } catch (e) { if (e.code !== "OCCUPE") throw e; return { ok: false, pourquoi: "galerie occupée" }; }
  return { ok: true };
}
function retoucheApres(f, action) {
  if (f.description?.par !== "toi") return false;
  const quand = Date.parse(f.description.ecrite_le || "");
  const depuis = Date.parse(action?.cree_le || "");
  return !Number.isFinite(depuis) || !Number.isFinite(quand) || quand >= depuis;
}

export function noterEchecDescription(config, id) {
  try { galerieDe(config).noterErreurDescription(id, "Je n'ai pas réussi à décrire ce fichier."); } catch { /* fiche partie */ }
}

// La retouche du client (fiche) : même schéma, écrite par « toi ».
export function retoucherDescription(config, id, description) {
  const g = galerieDe(config);
  const f = g.fiche(id);
  if (!f) throw new ErreurStudio("INCONNU", PHRASES.INCONNU, 404);
  const v = validerDescription(description, { type: f.type, duree_s: f.duree_s });
  if (!v.ok) throw new ErreurStudio("SCHEMA", PHRASES.SCHEMA, 400);
  try { g.decrire(id, v.description, { par: "toi" }); }
  catch (e) { if (e.code === "OCCUPE") throw new ErreurStudio("OCCUPE", PHRASES.OCCUPE, 409); throw e; }
  return g.fiche(id);
}

// Les fichiers qui attendent leur description (ni décrits, ni en échec) : la file les prend un par un.
export function aDecrire(config) {
  // Les types que ce client fait décrire (« galerie_decrire » : b-roll et photo par défaut ; chez Yoan aussi l'écran et
  // la face caméra pas encore utilisée), seulement une fois l'analyse finie (avant, son type n'est pas sûr), et un
  // fichier encore là (une fiche sans fichier ne se décrit jamais).
  const g = galerieDe(config);
  return g.index().fichiers.filter((f) => seDecrit(f, config) && !f.description && !f.description_erreur
    && (!f.analyse || f.analyse.etat === "faite" || f.analyse.etat === "erreur") && sourceDescription(g, f)).map((f) => f.id);
}

// Une description en souci qui n'a plus lieu d'être (06/12/2026) : fiche ou fichier partis, fiche décrite depuis (par une
// autre action ou par le client), ou type que ce client ne fait plus décrire. Son action se clôt sans rien demander.
export function descriptionSansObjet(config, id) {
  const g = galerieDe(config);
  const f = g.fiche(id);
  if (!f || !sourceDescription(g, f)) return true;
  return Boolean(f.description) || !seDecrit(f, config);
}

// L'action de description est finie quand la fiche porte une description écrite par elle (ou que le fichier est parti).
export function descriptionFaitePar(config, id, actionId) {
  const f = galerieDe(config).fiche(id);
  if (!f) return true;
  return Boolean(f.description && (f.description.action_id === actionId || f.description.par === "toi"));
}

// ---------------------------------------------------------------- les sons (studio de Yoan)

// Le format refusé, dit avec ce que la Galerie de ce client garde.
export const phraseFormat = (config) => (sonsActifs(config)
  ? "Je ne sais garder que des vidéos (MOV, MP4), des photos (JPG, HEIC, PNG) et des sons (MP3, WAV, M4A, AIFF)."
  : PHRASES.FORMAT);

// Renomme un son ou change son genre (bruitage, musique), par l'outil de la Galerie (sous son verrou).
export async function reglerSon(config, id, { nom = null, genre = null } = {}) {
  if (!sonsActifs(config)) throw new ErreurStudio("TYPE", PHRASES.TYPE, 400);
  const f = galerieDe(config).fiche(id);
  if (!f) throw new ErreurStudio("INCONNU", PHRASES.INCONNU, 404);
  if (f.type !== "son") throw new ErreurStudio("TYPE", PHRASES.TYPE, 400);
  const args = ["son", id];
  if (nom != null) args.push("--nom", String(nom));
  if (genre != null) args.push("--genre", String(genre));
  await outilGalerie(config, args, { delaiMs: 60000 });
}

// ---------------------------------------------------------------- la Galerie d'abord (studio de Yoan)

// Ce qui est dans la Galerie pour un plan de tournage (fichiers arrivés pendant ce tournage), et ce qui arrive en ce
// moment : la dernière étape du plan le montre à la place de la vérification et du rangement.
export function galerieDuPlan(config, id, reception = []) {
  const index = galerieDe(config).index().fichiers;
  const fiches = index.filter((f) => f.origine?.tournage === id);
  const par = (t) => fiches.filter((f) => f.type === t).length;
  const paires = lesPaires(index);
  return {
    // Les fichiers reçus pendant ce tournage, le dernier arrivé d'abord (la page du plan les montre en direct).
    fichiers: fiches.sort((a, b) => String(b.arrive_le || b.ajoute_le).localeCompare(String(a.arrive_le || a.ajoute_le)))
      .map((f) => ({ ...resume(f, new Map(), null, paires), arrive_le: f.arrive_le || f.ajoute_le || null })),
    total: fiches.length, videos: fiches.filter((f) => f.type !== "photo" && f.type !== "son").length, photos: par("photo"),
    face: par("face"), ecran: par("ecran"), brolls: par("b-roll"),
    en_analyse: fiches.filter((f) => f.analyse && !["faite", "erreur"].includes(f.analyse.etat)).length,
    reception: reception.map((x) => ({ type: x.type, taille: x.taille })),
  };
}

// La fin de montage d'un reel (Galerie d'abord) : ouverte quand la vidéo est fabriquée (une vidéo montée dans face/) et
// qu'aucun montage ne tourne. Pour chaque fichier de la Galerie posé dans ce contenu : ce qui est proposé (face caméra
// et écran : supprimer ; b-roll et photo : garder), et s'il peut partir (pas s'il sert à un autre contenu pas encore
// posté, dit avec son titre). `fait` : le bilan du dernier tri (STUDIO_HOME/fin-montage/<slug>.json).
export function finDeMontage(config, slug, { actif = false, actions = [], cartes = [] } = {}) {
  if (!galerieDAbord(config)) return null;
  const faceDir = dossierMontage(config.media, slug);
  // Des corrections attendent (aperçu plus récent que la vidéo) : les fichiers servent encore, rien à trier. Pareil
  // pendant un test d'accroches : la gagnante se fabrique depuis la vidéo d'origine.
  const monte = lister(faceDir).some((e) => !e.isDirectory() && estMonte(e.name)) && !retoucheEnAttente(faceDir)
    && !rushUtileAuTest(config, slug);
  const montage = actif || actions.some((a) => a.slug === slug && a.type === "montage" && ["en_cours", "en_file"].includes(a.statut));
  const titres = new Map(cartes.filter((c) => c.slug).map((c) => [c.slug, c.titre || c.slug]));
  const g = galerieDe(config);
  const paires = lesPaires(g.index().fichiers);
  const reservations = reservationsStock(config.depot);
  const vus = new Set();
  const fichiers = [];
  for (const sous of ["face", "ecran", "b-roll", "photos"]) {
    for (const e of lister(path.join(config.media, slug, sous))) {
      const l = e.isDirectory() ? null : lienVersId(e.name);
      if (!l || vus.has(l.id)) continue;
      const f = g.fiche(l.id);
      if (!f) continue;
      vus.add(l.id);
      const autres = bloquantsSuppression(f, config.depot, { reservations }).filter((x) => x !== slug);
      const r = resume(f, new Map(), reservations, paires);
      fichiers.push({
        id: f.id, type: f.type, titre: r.titre || r.titre_provisoire || null, vignette_url: r.vignette_url, taille: f.taille || 0, duree_s: f.duree_s ?? null,
        propose: (f.type === "face" || f.type === "ecran") && !autres.length && config.client?.galerie_analyse?.apres_montage !== "garder" ? "supprimer" : "garder",
        supprimable: !autres.length, ...(autres.length ? { utilise_par: { slug: autres[0], titre: titres.get(autres[0]) || autres[0] } } : {}),
      });
    }
  }
  const ordre = ["face", "ecran", "b-roll", "photo"];
  fichiers.sort((a, b) => ordre.indexOf(a.type) - ordre.indexOf(b.type));
  const fait = lireJson(path.join(config.home, "fin-montage", `${slug}.json`), null);
  return {
    ouvert: monte && !montage, monte, montage_en_cours: montage, fichiers,
    fait: fait?.le ? { le: fait.le, corbeille: (fait.fichiers || []).filter((x) => x.choix === "corbeille").length,
      garde: (fait.fichiers || []).filter((x) => x.choix === "garder").length,
      liberes: (fait.fichiers || []).filter((x) => x.choix === "corbeille").reduce((n, x) => n + (Number(x.taille) || 0), 0) } : null,
  };
}
