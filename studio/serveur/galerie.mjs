// La Galerie vue par le serveur (lot 15, CONTRAT-STUDIO.md section 18) : listes et fiches pour l'interface, le stock
// d'un brief, les photos d'un carrousel, la copie sans chemins pour le head of content, la description par la file.
// Lecture seule ici, sauf la description (validée par le schéma, écrite sous le verrou de la Galerie) ; les écritures
// qui touchent le dossier média passent par rangement/galerie.mjs (outilGalerie).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CODE } from "./config.mjs";
import { lireJson, existe, isoZurich } from "./outils.mjs";
import { executer, lireVerdict } from "./commandes.mjs";
import { ErreurStudio, MESSAGE_GENERIQUE } from "./depot-outils.mjs";
import { contact, clientActif } from "./client.mjs";
import {
  Galerie, dossierGalerie, ID_GALERIE, ecart, postes, plansEffectifs, photosDesSlides, validerDescription, consigneDescription,
  bloquantsSuppression, reservationsStock, brollsPartages, sonsActifs,
} from "../rangement/lib/galerie.mjs";
import { outil } from "../rangement/lib/commun.mjs";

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

// Ce que la recherche lit : la description entière, les mots-clés, le type.
function texteRecherche(f) {
  if (f.type === "son") return [f.son?.nom, f.son?.genre, String(f.nom_origine || "").replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[_\-.]+/g, " "), "son"].filter(Boolean).join(" ");
  const d = f.description || {};
  return [d.titre, d.ce_qu_on_voit, d.action, d.lieu, d.cadrage, ...(d.mots_cles || []), f.type === "photo" ? "photo" : "b-roll video",
    f.origine?.ligne, f.origine?.vu].filter(Boolean).join(" ");
}

function resume(f, enFile, reservations = null) {
  // Un brief qui compte dessus (plan pris dans la Galerie, lien posé seulement avant le montage) l'utilise déjà.
  const slugs = [...new Set([...(f.utilisations || []).map((u) => u.slug), ...((reservations?.get(f.id)) || []).map((r) => r.slug)])];
  // Un son n'a pas de description écrite par une session : son nom et son genre (bruitage ou musique) en tiennent lieu.
  const son = f.type === "son";
  return {
    id: f.id, type: f.type, titre: son ? f.son?.nom || null : f.description?.titre || null,
    ...(son ? { son: { nom: f.son?.nom || null, genre: f.son?.genre || null, par: f.son?.par || "studio" } } : {}), taille: f.taille || 0, duree_s: f.duree_s ?? null,
    orientation: f.orientation || null, pris_le: f.pris_le || null, ajoute_le: f.ajoute_le || null,
    utilise: slugs.length, contenus: slugs,
    description: son ? "sans" : enFile.has(f.id) ? "en_cours" : f.description ? "faite" : f.description_erreur ? "erreur" : "a_faire",
    url: urlFichier(f), vignette_url: urlVignette(f), recherche: texteRecherche(f),
  };
}

// GET /api/galerie : tous les fichiers (le plus récent d'abord), les compteurs et la place prise.
export function vueGalerie(config, { actions = [], pour = null, cartes = [] } = {}) {
  const g = galerieDe(config);
  const enFile = descriptions(actions);
  const sorties = pour ? postes(config.depot) : null;
  const reservations = reservationsStock(config.depot);
  const partage = brollsPartages(config);
  const titres = new Map(cartes.filter((c) => c.slug).map((c) => [c.slug, c.titre || c.slug]));
  // Pour un contenu (sélecteur du brief, du montage, d'une slide) : ce qui peut y resservir, et sinon pourquoi.
  // Chez un client qui partage ses b-rolls (réglage « reutiliser_brolls », studio de Yoan) : le sélecteur sert à son
  // propre choix, tout b-roll y est sélectionnable ; les autres vidéos qui s'en servent sont dites, sans bloquer.
  const fichiers = g.index().fichiers.map((f) => {
    const r = resume(f, enFile, reservations);
    if (!pour) return r;
    const e = ecart(f, config.depot, { pour, sorties, reservations, partage });
    if (partage && f.type === "b-roll") {
      const aussi = r.contenus.filter((s) => s !== pour).map((s) => ({ slug: s, titre: titres.get(s) || s }));
      return { ...r, reutilisable: true, raison: null, attendre: 0, aussi_dans: aussi };
    }
    return { ...r, reutilisable: e.reutilisable, raison: e.raison, attendre: e.attendre };
  });
  return {
    ...(pour && partage ? { brolls_partages: true } : {}),
    fichiers,
    total: fichiers.length,
    photos: fichiers.filter((f) => f.type === "photo").length,
    brolls: fichiers.filter((f) => f.type === "b-roll").length,
    // Les sons (studio de Yoan, réglage « galerie_sons ») : absents chez Romain.
    ...(sonsActifs(config) ? { sons: fichiers.filter((f) => f.type === "son").length } : {}),
    pas_utilises: fichiers.filter((f) => !f.utilise).length,
    taille_totale: fichiers.reduce((s, f) => s + (f.taille || 0), 0),
    en_description: fichiers.filter((f) => f.description === "en_cours").length,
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
  return {
    ...resume(f, descriptions(actions), reservations),
    description_detail: f.description || null,
    description_erreur: f.description_erreur?.message || null,
    nom_origine: f.nom_origine || null,
    origine: { genre: f.origine?.genre || "ajout", ligne: f.origine?.ligne || null, tournage },
    utilisations,
    supprimable: bloquants.length ? { ok: false, slug: bloquants[0], titre: b?.titre || bloquants[0], format: b?.format || null } : { ok: true },
    ecart: ecart(f, config.depot, { sorties, reservations }),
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
  return {
    version: 1,
    regle: { ecart_min_videos: 3 },
    // Les sons servent au montage seulement : pas dans la copie du head of content (ses plans et ses photos).
    fichiers: g.index().fichiers.filter((f) => f.type !== "son").map((f) => {
      const { fichier, vignettes, nom_origine, ...reste } = f;
      return { ...reste, ecart: ecart(f, config.depot, { sorties, reservations }) };
    }),
  };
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
  throw new ErreurStudio("GALERIE_ECHEC", `Ça n'a pas marché. Réessaie, et si ça recommence, préviens ${contact()}.`, 500);
}

function phraseRecente(message) {
  const n = /attends encore (\d+)/.exec(String(message || ""))?.[1];
  return n ? `Ce plan est passé dans une vidéo trop récente : attends encore ${n} vidéo${n > 1 ? "s" : ""} avant de le reprendre.`
    : "Ce plan est passé dans une vidéo trop récente : prends-en un autre.";
}

// ---------------------------------------------------------------- la description (file des actions)

// Les images d'un clip, prises à intervalles réguliers (3 à 8), avec leur instant ; une photo réduite.
function imagesDe(g, f, travail) {
  const chemin = g.chemin(f);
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
  if (!f || !existe(g.chemin(f))) return null;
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
  return galerieDe(config).index().fichiers.filter((f) => f.type !== "son" && !f.description && !f.description_erreur).map((f) => f.id);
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
