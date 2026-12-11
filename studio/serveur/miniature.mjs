// La miniature d'une vidéo YouTube (studio de Yoan, 11/12/2026) : fichier « Miniature » du dossier d'un contenu au
// format youtube, chez un client qui a le réglage « miniature ». La source est un fichier Blender que le head of content
// construit et retouche (outils/miniature.py du dépôt, skill « miniature ») ; l'image courante est
// MEDIA/<slug>/miniature/miniature.png (1280 x 720), celle que la publication YouTube envoie. Ce module lit l'état sur
// le disque (jamais de mémoire) et lance les gestes du studio : revenir à une version, ouvrir dans Blender, refaire
// l'image quand Yoan a enregistré le fichier dans Blender. Contrat : CONTRAT-STUDIO.md, « La miniature ».
import path from "node:path";
import fs from "node:fs";
import { lireJson, existe, stat } from "./outils.mjs";
import { estVideo } from "../interface/app/formats.js";
import { executer } from "./commandes.mjs";
import { outilDepot, ErreurStudio, MESSAGE_GENERIQUE } from "./depot-outils.mjs";

export const DOSSIER = "miniature";
export const POIDS_MAX = 2 * 1024 * 1024;

export function miniatureActive(config) {
  return config?.client?.miniature === true;
}

// Le fichier « Miniature » existe pour une vidéo YouTube seulement (un reel a sa vignette tirée du montage).
export function aUneMiniature(config, format) {
  return miniatureActive(config) && estVideo(format) && format === "youtube";
}

export function dossierMiniature(config, slug) {
  return path.join(config.media, slug, DOSSIER);
}

// Blender sur ce Mac : STUDIO_BLENDER le remplace (tests : un chemin, ou « absent »).
export function blenderPresent() {
  const v = process.env.STUDIO_BLENDER;
  if (v) return v !== "absent" && existe(v);
  if (existe("/Applications/Blender.app/Contents/MacOS/Blender")) return true;
  return String(process.env.PATH || "").split(":").some((d) => d && existe(path.join(d, "blender")));
}

function vivant(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

const url = (slug, ...seg) => "/api/media/" + [slug, DOSSIER, ...seg].map(encodeURIComponent).join("/");

// L'état de la miniature, lu sur le disque. « a_mettre_a_jour » : le fichier Blender a été enregistré après l'image
// courante (retouche à la main), l'image doit se refaire. « en_cours » : un travail tient le verrou (PID vivant).
export function etatMiniature(config, slug) {
  const d = dossierMiniature(config, slug);
  const blend = path.join(d, "miniature.blend");
  const png = path.join(d, "miniature.png");
  const sb = stat(blend);
  const sp = stat(png);
  const cour = lireJson(path.join(d, "courante.json"), null) || {};
  const verrou = lireJson(path.join(d, ".verrou"), null);
  const enCours = Boolean(verrou && vivant(verrou.pid));
  let etat = "aucune";
  if (sb || sp) etat = sb && (!sp || Math.floor(sb.mtimeMs) > Number(cour.blend_ms || 0) + 5) ? "a_mettre_a_jour" : "prete";
  const versions = [];
  let noms = [];
  try { noms = fs.readdirSync(path.join(d, "versions")).filter((n) => /^\d{3}\.png$/.test(n)).sort(); } catch { /* aucune */ }
  for (const n of noms) {
    const v = Number(n.slice(0, 3));
    const info = lireJson(path.join(d, "versions", `${n.slice(0, 3)}.json`), null) || {};
    versions.push({ version: v, url: `${url(slug, "versions", n)}?v=${Math.round(stat(path.join(d, "versions", n))?.mtimeMs || 0)}`,
      le: info.le || null, par: info.par || null, note: info.note || null, courante: v === cour.version });
  }
  const r = { etat, en_cours: enCours, blender: blenderPresent(), versions, version: cour.version || null, blend: Boolean(sb) };
  if (sp) {
    r.image_url = `${url(slug, "miniature.png")}?v=${Math.round(sp.mtimeMs)}`;
    r.poids = sp.size;
    if (sp.size > POIDS_MAX) r.trop_lourde = true;
    r.maj = Math.round(sp.mtimeMs);
  }
  if (sb) r.blend_ms = Math.floor(sb.mtimeMs);
  return r;
}

// Ce que la carte en dit (arborescence) : « en_cours » passe avant le reste.
export function etatCourt(e) {
  return e.en_cours ? "en_cours" : e.etat;
}

const PHRASES = {
  BLENDER_ABSENT: "Blender n'est pas installé sur ce Mac.",
  OCCUPE: "Ta miniature est déjà en train de se faire : attends quelques secondes.",
  PAS_DE_MINIATURE: "Il n'y a pas encore de miniature : décris-la d'abord.",
  VERSION: "Je ne trouve plus cette version.",
  DELAI: "Blender a mis trop de temps à répondre : réessaie.",
  BLENDER: "Blender n'a pas réussi à refaire l'image. Réessaie, et si ça recommence, demande-le dans le chat.",
  IMAGE_ABSENTE: "Une image utilisée par la miniature a disparu : demande dans le chat de la refaire.",
};

async function outil(config, args, delaiMs = 240000) {
  const env = process.env.STUDIO_BLENDER ? { MINIATURE_BLENDER: process.env.STUDIO_BLENDER } : {};
  try {
    return await outilDepot(config, "miniature.py", [...args, "--media", config.media], { delaiMs, env });
  } catch (e) {
    if (e instanceof ErreurStudio && PHRASES[e.code]) throw new ErreurStudio(e.code, PHRASES[e.code], e.code === "BLENDER_ABSENT" ? 503 : 409);
    throw e;
  }
}

export function exigerMiniature(config, carte) {
  if (!carte || !aUneMiniature(config, carte.format)) {
    throw new ErreurStudio("INTROUVABLE", "Ce contenu n'a pas de miniature.", 404);
  }
}

export async function revenirVersion(config, slug, version) {
  const v = Number(version);
  if (!Number.isInteger(v) || v < 1 || v > 999) throw new ErreurStudio("VERSION", PHRASES.VERSION, 400);
  return outil(config, ["revenir", slug, String(v)], 60000);
}

export async function refaireImage(config, slug, par = "studio") {
  return outil(config, ["rendre", slug, "--par", par]);
}

// « Ouvrir dans Blender » : le fichier s'ouvre dans Blender sur le Mac (STUDIO_OUVRIR le remplace dans les tests).
export async function ouvrirDansBlender(config, slug) {
  const blend = path.join(dossierMiniature(config, slug), "miniature.blend");
  if (!blenderPresent()) throw new ErreurStudio("BLENDER_ABSENT", PHRASES.BLENDER_ABSENT, 503);
  if (!existe(blend)) throw new ErreurStudio("PAS_DE_MINIATURE", PHRASES.PAS_DE_MINIATURE, 409);
  const commande = process.env.STUDIO_OUVRIR || "/usr/bin/open";
  const r = await executer(commande, ["-a", "Blender", blend], { delaiMs: 20000 });
  if (r.code !== 0) throw new ErreurStudio("OUVERTURE", "Je n'ai pas pu ouvrir Blender. Réessaie.", 500);
  return true;
}

// La veille du fichier Blender : Yoan l'enregistre dans Blender, l'image se refait seule (sans fenêtre). Une seule fois
// par enregistrement (heure du fichier) : un échec ne repart pas en boucle, il s'affiche avec le bouton « Mettre à jour
// l'image ». Rien ne part pendant un travail (verrou), ni dans la seconde qui suit l'enregistrement.
export class VeilleMiniatures {
  constructor({ config, journal = () => {}, apres = () => {} }) {
    this.config = config;
    this.journal = journal;
    this.apres = apres;
    this.tentes = new Map();     // slug -> blend_ms déjà tenté
    this.erreurs = new Map();    // slug -> { blend_ms, message }
    this.enCours = new Set();
    this.minuteur = null;
  }

  erreur(slug, e) {
    const x = this.erreurs.get(slug);
    return x && e && x.blend_ms === e.blend_ms ? x.message : null;
  }

  verifier(cartes) {
    if (!miniatureActive(this.config) || !blenderPresent()) return;
    for (const c of cartes) {
      if (!c.slug || !(c.fichiers || []).includes("miniature") || c.miniature !== "a_mettre_a_jour") continue;
      if (this.enCours.has(c.slug)) continue;
      const e = etatMiniature(this.config, c.slug);
      if (e.etat !== "a_mettre_a_jour" || e.en_cours) continue;
      if (this.tentes.get(c.slug) === e.blend_ms) continue;
      if (Date.now() - e.blend_ms < 1000) {
        clearTimeout(this.minuteur);
        this.minuteur = setTimeout(() => this.apres(), 1200);
        this.minuteur.unref?.();
        continue;
      }
      this.tentes.set(c.slug, e.blend_ms);
      this.enCours.add(c.slug);
      this.journal("miniature_refaite_auto", { slug: c.slug });
      refaireImage(this.config, c.slug, "blender")
        .then(() => this.erreurs.delete(c.slug))
        .catch((x) => {
          this.erreurs.set(c.slug, { blend_ms: e.blend_ms, message: x?.messageRomain || MESSAGE_GENERIQUE });
          this.journal("miniature_echec", { slug: c.slug, code: x?.code || "ECHEC" });
        })
        .finally(() => { this.enCours.delete(c.slug); this.apres(); });
    }
  }

  // Le dernier rendu automatique de ce contenu a raté (pour l'enregistrement en cours) : la carte le dit.
  echoue(slug) {
    const x = this.erreurs.get(slug);
    return Boolean(x && this.tentes.get(slug) === x.blend_ms && !this.enCours.has(slug));
  }

  // Pendant que l'image se refait (verrou pas encore posé par l'outil), la carte le dit déjà.
  occupe(slug) {
    return this.enCours.has(slug);
  }
}
