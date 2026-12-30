// La Galerie (lot 15, CONTRAT-STUDIO.md section 18) : les photos et les b-rolls gardés pour resservir. La vue de la
// Galerie (bandeau « Arrivés, à placer » sans la Galerie d'abord, recherche, filtres, tri, grille, ajout par bouton ou glisser-déposer), la
// fiche d'un fichier (page à part), le sélecteur réutilisé par les carrousels, le brief d'un reel et le montage.
// Tout ce qui s'affiche vient du serveur (fiches écrites par des scripts), jamais de la mémoire d'un modèle.

import { el, icone, annoncer, pluriel } from "./outils.js";
import { titreTournage } from "./commun.js";
import { ouvrirLecteur, sourcesDe } from "./lecteur.js";
import { enLigne, ENVOI_IPHONE, signe, lu, etiquette as etiquetteNuage, lignesEtat, ligneRapatriement, suiviDe, aRecuperer, horsLigne, HORS_LIGNE, connaitre } from "./nuage.js";

const VIDEOS = [".mov", ".mp4", ".m4v", ".hevc"];
const PHOTOS = [".jpg", ".jpeg", ".heic", ".heif", ".png", ".dng"];
// Les sons (studio de Yoan, réglage « galerie_sons ») : bruitages et musiques pour le montage.
const SONS = [".mp3", ".wav", ".m4a", ".aiff", ".aif"];
const MAX = 20 * 1024 ** 3;
const ext = (nom) => { const i = nom.lastIndexOf("."); return i > 0 ? nom.slice(i).toLowerCase() : ""; };
const genreFichier = (nom, sons = false) => (VIDEOS.includes(ext(nom)) ? "video" : PHOTOS.includes(ext(nom)) ? "photo"
  : sons && SONS.includes(ext(nom)) ? "son" : null);
const GENRES_SON = { bruitage: "Bruitage", musique: "Musique" };

// « 212 Mo », « 4,1 Mo », « 11,4 Go ».
// Le dossier d'arrivée dans iCloud Drive (studio de Yoan, 03/12/2026 : plus d'AirDrop) : son nom (« Studio »), sinon
// null (Téléchargements et AirDrop, Romain). Et la phrase qui dit où enregistrer ses vidéos.
export const dossierICloud = (config) => config?.arrivees_icloud || null;
export const enregistreDans = (config) => `enregistre-les dans Fichiers, dossier ${dossierICloud(config)} d'iCloud Drive`;

export function poids(o) {
  const n = Number(o) || 0;
  const f = (x) => x.toLocaleString("fr-CH", { maximumFractionDigits: 1 });
  if (n >= 1e9) return `${f(n / 1e9)} Go`;
  if (n >= 1e7) return `${Math.round(n / 1e6)} Mo`;
  if (n >= 1e6) return `${f(n / 1e6)} Mo`;
  return `${Math.max(1, Math.round(n / 1e3))} Ko`;
}
// « 0:14 », « 1:05 ».
export function minutes(s) {
  const n = Math.max(0, Math.round(Number(s) || 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}
// La durée d'un son : « 0,3 s », « 2,4 s » pour un bruitage, « 1:35 » au-delà de 10 s.
const dureeSon = (s) => (Number(s) < 10 ? `${String(Math.round(Number(s) * 10) / 10).replace(".", ",")} s` : minutes(s));
const jour = (iso) => (iso ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "short" }).format(new Date(iso)) : "");
const jourCourt = (iso) => (iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso)) : "");
// « sam. 30 nov. à 15:27 » : le moment où la vidéo a été filmée (date de prise), sinon celui où elle est arrivée.
const momentFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const heureFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
export function moment(iso) {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? `${momentFmt.format(d)} à ${heureFmt.format(d)}` : null;
}
const sansAccents = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const maj = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
// Les mots cherchés sont tous dans la description (accents et majuscules ignorés).
export function correspond(f, q) {
  const mots = sansAccents(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!mots.length) return true;
  const t = sansAccents(`${f.titre || ""} ${f.recherche || ""}`);
  return mots.every((m) => t.includes(m));
}
// « Arrivé à l'instant », « Arrivée aujourd'hui », « Arrivé le 12 nov. » (photo au féminin).
function arrivee(f) {
  const e = f.type === "photo" ? "Arrivée" : "Arrivé";
  const t = Date.parse(f.ajoute_le || 0);
  if (Date.now() - t < 10 * 60e3) return `${e} à l'instant`;
  if (new Date(t).toDateString() === new Date().toDateString()) return `${e} aujourd'hui`;
  return `${e} le ${jourCourt(f.ajoute_le)}`;
}
// Une phrase qui finit par un point, sans doubler celui d'une abréviation (« 16 nov. »).
const point = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);
export const titreDe = (f) => f.titre || f.titre_provisoire || (f.type === "son" ? "Son" : f.description === "erreur" ? "Pas encore décrit" : "Description en cours");
// Galerie d'abord (studio de Yoan) : la face caméra et l'écran sont des types de la Galerie.
const NOMS_TYPES = { face: "Face caméra", ecran: "Écran", "b-roll": "B-roll", exercice: "Exercice", photo: "Photo", son: "Son" };
// Le type montré : « Exercice » est une famille de b-rolls (studio de Romain).
export const vu = (f) => f.type_vu || f.type;
export const nomType = (f) => (f.type === "son" ? GENRES_SON[f.son?.genre] || "Son" : NOMS_TYPES[vu(f)] || "B-roll");
// Le fichier est encore regardé (vignette, visage, ce qu'il dit) : son type n'est pas encore sûr.
export const enAnalyse = (f) => ["a_faire", "en_cours", "image"].includes(f.analyse);
const jourLong = new Intl.DateTimeFormat("fr-CH", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Zurich" });
// Le nom d'un tournage de la Galerie : celui de son plan, sinon « Tournage du dimanche 30 novembre » (le jour d'arrivée),
// avec « sans plan » si un plan porte le même nom.
export function nomsTournages(groupes = [], plans = []) {
  const r = new Map();
  const noms = new Set();
  for (const g of groupes) if (g.plan) { const t = plans.find((x) => x.id === g.plan) || { id: g.plan, cree_le: null }; const n = titreTournage(t, plans); r.set(g.cle, n); noms.add(n); }
  for (const g of groupes) {
    if (g.plan) continue;
    const d = /^\d{4}-\d{2}-\d{2}$/.test(g.jour || "") ? new Date(`${g.jour}T11:00:00Z`) : null;
    const n = d ? `Tournage du ${jourLong.format(d)}${g.jour.slice(0, 4) === new Date().toISOString().slice(0, 4) ? "" : ` ${g.jour.slice(0, 4)}`}` : "Sans date";
    r.set(g.cle, noms.has(n) ? `${n}, sans plan` : n);
  }
  return r;
}
// Les cartes de la Galerie d'abord : un enregistrement caméra + écran (les deux présents) forme une seule carte.
export function unites(liste) {
  const parId = new Map(liste.map((f) => [f.id, f]));
  const vus = new Set();
  const r = [];
  for (const f of liste) {
    if (vus.has(f.id)) continue;
    const autre = f.paire ? parId.get(f.paire.id) : null;
    if (autre && !vus.has(autre.id)) {
      vus.add(f.id); vus.add(autre.id);
      const cam = f.type === "ecran" && autre.type !== "ecran" ? autre : f;
      const ecran = cam === f ? autre : f;
      r.push({ paire: true, cam, ecran, membres: [cam, ecran], ids: [cam.id, ecran.id], ajoute_le: [cam.ajoute_le, ecran.ajoute_le].sort().at(-1),
        pris_le: cam.pris_le || ecran.pris_le || null, taille: (cam.taille || 0) + (ecran.taille || 0) });
    } else { vus.add(f.id); r.push({ paire: false, f, membres: [f], ids: [f.id], ajoute_le: f.ajoute_le, pris_le: f.pris_le || null, taille: f.taille || 0 }); }
  }
  return r;
}
// Où un plan est déjà passé, dit simplement (dernière vidéo postée qui l'a utilisé) : une information, jamais un refus.
export function phraseEcart(e) {
  if (!e?.derniere) return null;
  const n = e.videos_postees;
  return `Déjà vu dans ${pluriel(n, "vidéo postée", "vidéos postées")}, la dernière ${e.derniere.il_y_a === 1 ? "est ta dernière vidéo" : `il y a ${e.derniere.il_y_a} vidéos`}.`;
}
export function raisonPasPris(f) {
  if (f.reutilisable !== false) return null;
  if (f.raison === "reserve") return "déjà pris pour un contenu pas encore posté";
  if (f.raison === "recent") return `passé dans une vidéo trop récente, encore ${pluriel(f.attendre || 1, "vidéo", "vidéos")}`;
  return "pas disponible";
}
// Chez un client qui partage ses b-rolls (studio de Yoan) : les autres vidéos qui s'en servent, dites sans bloquer.
export function mentionAussi(f) {
  const t = (f.aussi_dans || []).map((c) => `« ${c.titre} »`);
  return t.length ? `aussi dans ${t.join(", ")}` : null;
}

// L'image d'un fichier, avec ses pastilles (« dans 2 contenus », durée) et l'état « je le décris ».
export function media(f, { pastilles = true } = {}) {
  const m = el("span", { class: "gal-media" },
    f.vignette_url ? el("img", { src: f.vignette_url, alt: "", loading: "lazy", draggable: "false" })
      : el("span", { class: "gal-media-vide", html: icone(f.type === "photo" ? "photo" : f.type === "son" ? "son" : "film") }));
  if (f.type === "son") m.classList.add("gal-media-son");
  if (pastilles && f.utilise) m.append(el("span", { class: "gal-pastille" }, `dans ${pluriel(f.utilise, "contenu", "contenus")}`));
  if (pastilles && f.type === "b-roll" && f.duree_s) m.append(el("span", { class: "gal-duree", html: `${icone("lecture")}<span>${minutes(f.duree_s)}</span>` }));
  if (pastilles && f.type === "son" && f.duree_s) m.append(el("span", { class: "gal-duree" }, dureeSon(f.duree_s)));
  return m;
}

// Une carte de la Galerie en grand, dans la fenêtre commune (lecteur.js) : le titre, le type, la durée, quand c'est
// filmé, « ce qu'on voit » (lu sur sa fiche) et les boutons propres à l'endroit. null quand il n'y a rien à montrer
// (un son, un fichier sans adresse) : l'appelant garde alors son geste d'avant.
export function regarderUnite(u, { api = null, actions = null, retour = null, retrouver = null, debut = null, fin = null } = {}) {
  const membres = u.membres || [u.f];
  const tete = u.paire ? u.cam : u.f || membres[0];
  const sources = sourcesDe(membres);
  if (!sources.length) return null;
  const photo = sources.every((x) => x.type === "photo");
  const type = u.paire ? "Écran partagé" : nomType(tete);
  const quand = moment(u.pris_le || tete.pris_le || u.ajoute_le || tete.ajoute_le);
  const duree = !photo && tete.duree_s ? minutes(tete.duree_s) : null;
  const passage = debut != null && fin != null ? `le passage de ${minutes(debut)} à ${minutes(fin)}` : null;
  return ouvrirLecteur({ titre: titreDe(tete), sources, debut, fin, retour, retrouver, actions, classe: tete.orientation === "portrait" ? "lecteur-debout" : "",
    details: [[type, duree, passage].filter(Boolean).join(" · "), quand ? `${photo ? "Prise" : "Filmé"} le ${quand}` : null],
    decrire: api?.ficheGalerie ? () => api.ficheGalerie(tete.id).then((f) => f?.description_detail?.ce_qu_on_voit || null) : null });
}

// ---------------------------------------------------------------- l'envoi de fichiers du Mac vers la Galerie

export class AjoutGalerie {
  // sons : une fonction qui dit si la Galerie garde aussi des sons (réglage du client, lu au moment du choix).
  // tournage : ajouté depuis la page d'un plan de tournage (Galerie d'abord), rattaché à ce plan.
  constructor({ api, slug = null, slide = null, photosSeulement = false, apres = null, libelle = "Ajouter", sons = () => false, tournage = null }) {
    Object.assign(this, { api, slug, slide, photosSeulement, apres, libelle, tournage });
    this.sons = () => !photosSeulement && !slug && Boolean(sons());
    this.lignes = [];
    this.envoi = null;
    this.input = el("input", { type: "file", multiple: true, class: "visuel-cache", tabindex: "-1", "aria-hidden": "true", accept: this.accept() });
    this.input.addEventListener("change", () => { const fs = [...this.input.files]; this.input.value = ""; this.ajouter(fs); });
    this.racine = el("div", { class: "ajout gal-ajout" });
    this.dessiner();
  }
  accept() {
    return (this.photosSeulement ? [...PHOTOS, "image/*"] : [...VIDEOS, ...PHOTOS, "video/*", "image/*", ...(this.sons() ? [...SONS, "audio/*"] : [])]).join(",");
  }
  get actif() { return this.lignes.length > 0; }
  choisir() { this.input.accept = this.accept(); this.input.click(); }
  brancher(zone) {
    const fichiers = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
    zone.addEventListener("dragover", (e) => { if (!fichiers(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; zone.classList.add("ajout-survol"); });
    zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove("ajout-survol"); });
    zone.addEventListener("drop", (e) => { zone.classList.remove("ajout-survol"); if (!fichiers(e)) return; e.preventDefault(); this.ajouter([...e.dataTransfer.files]); });
  }
  ajouter(fichiers) {
    if (!fichiers.length) return;
    this.lignes = this.lignes.filter((l) => ["pret", "envoi"].includes(l.etat));
    for (const f of fichiers) {
      const g = genreFichier(f.name, this.sons());
      const refus = !g ? (this.photosSeulement ? "Je ne garde ici que des photos (JPG, HEIC, PNG)."
        : this.sons() ? "Je ne garde que des vidéos (MOV, MP4), des photos (JPG, HEIC, PNG) et des sons (MP3, WAV, M4A, AIFF)."
          : "Je ne garde que des vidéos (MOV, MP4) et des photos (JPG, HEIC, PNG).")
        : this.photosSeulement && g !== "photo" ? "Une slide prend une photo, pas une vidéo."
          : f.size > MAX ? "Trop lourd : 20 Go au plus." : f.size === 0 ? "Ce fichier est vide." : null;
      this.lignes.push({ f, etat: refus ? "refus" : "pret", message: refus, n: 0, son: g === "son" });
    }
    this.dessiner();
    if (!this.enCours) this.envoyer();
  }
  dessiner() {
    const a = this.racine;
    a.replaceChildren(this.input);
    a.hidden = !this.lignes.length;
    if (!this.lignes.length) return;
    a.append(el("ul", { class: "ajout-liste" }, ...this.lignes.map((l, i) => {
      let fin;
      if (l.etat === "envoi") fin = el("span", { class: "ajout-progres" }, el("progress", { max: "100", value: String(l.n), "aria-label": `Envoi de ${l.f.name}` }),
        el("span", { class: "ajout-pct" }, l.n >= 100 ? "Je le garde..." : `${l.n} %`));
      else if (l.etat === "pret") fin = el("span", { class: "ajout-etat" }, "En attente");
      else if (l.etat === "fait") fin = el("span", { class: "ajout-etat ajout-ok", html: `${icone("coche")}<span>${l.doublon ? "Déjà dans ta Galerie" : "Dans ta Galerie"}</span>` });
      else fin = el("span", { class: "ajout-etat ajout-erreur" }, l.message || "Pas gardé.");
      return el("li", { class: `ajout-ligne ajout-${l.etat}`, dataset: { i: String(i) } },
        el("span", { class: "ajout-fichier" }, el("span", { class: "ajout-nom", title: l.f.name }, l.f.name), el("span", { class: "ajout-poids" }, poids(l.f.size))), fin);
    })));
    const pied = el("div", { class: "ajout-pied" });
    if (this.envoi) {
      const stop = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("arreter")}<span>Arrêter l'envoi</span>` });
      stop.addEventListener("click", () => this.envoi?.arreter());
      pied.append(stop);
    } else {
      const fermer = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Fermer");
      fermer.addEventListener("click", () => { this.lignes = []; this.dessiner(); });
      pied.append(fermer);
    }
    a.append(pied);
  }
  // Une seule boucle d'envoi à la fois. Elle reprend à chaque tour le prochain fichier « en attente » dans la liste
  // ACTUELLE : des fichiers ajoutés pendant un envoi (la liste est alors refaite) partent à leur tour. Avant le
  // 07/12/2026, elle parcourait l'ancienne liste et ceux-là restaient « En attente » pour toujours.
  async envoyer() {
    if (this.enCours) return;
    this.enCours = true;
    let arrete = false, faits = 0, sons = 0;
    try {
      for (let l = this.lignes.find((x) => x.etat === "pret"); l; l = this.lignes.find((x) => x.etat === "pret")) {
        if (arrete) { for (const x of this.lignes) if (x.etat === "pret") { x.etat = "arrete"; x.message = "Pas envoyé."; } break; }
        l.etat = "envoi"; l.n = 0;
        const maj = (n) => {
          l.n = n;
          const li = this.racine.querySelector(`.ajout-ligne[data-i="${this.lignes.indexOf(l)}"]`);
          const p = li?.querySelector("progress"); const t = li?.querySelector(".ajout-pct");
          if (p) p.value = n;
          if (t) t.textContent = n >= 100 ? "Je le garde..." : `${n} %`;
        };
        const tache = this.api.envoyerGalerie(l.f, { slug: this.slug, slide: this.slide, tournage: this.tournage }, maj);
        this.envoi = { arreter: () => { arrete = true; tache.arreter(); } };
        this.dessiner();
        try { const r = await tache.fin; l.etat = "fait"; if (r?.doublon) l.doublon = true; else if (r?.type === "son") sons++; else faits++; }
        catch (e) { l.etat = e.code === "ARRETE" ? "arrete" : "erreur"; l.message = e.code === "ARRETE" ? "Envoi arrêté : rien n'est gardé." : e.message; }
        this.envoi = null;
        this.dessiner();
      }
    } finally { this.enCours = false; this.envoi = null; }
    const doublons = this.lignes.filter((l) => l.etat === "fait" && l.doublon).length;
    if (faits) annoncer(faits > 1 ? `${faits} fichiers dans ta Galerie : je les décris un par un.` : "C'est dans ta Galerie : je le décris.");
    else if (sons) annoncer(sons > 1 ? `${sons} sons dans ta Galerie, rangés dans « Sons ».` : "Ton son est dans ta Galerie, rangé dans « Sons ».");
    else if (doublons) annoncer(doublons > 1 ? "Ces fichiers sont déjà dans ta Galerie : je ne les garde pas deux fois." : "Ce fichier est déjà dans ta Galerie : je ne le garde pas deux fois.");
    if (this.lignes.every((l) => l.etat === "fait" && !l.doublon)) this.lignes = [];
    this.dessiner();
    this.apres?.();
  }
}

// ---------------------------------------------------------------- le sélecteur (carrousels, brief, montage)

// Une grille compacte de la Galerie : recherche, un clic choisit, « Prendre celle-ci » valide. Ce qui ne peut pas être
// pris reste visible, grisé avec sa raison (jamais filtré en silence).
export class Selecteur {
  constructor({ api, type, pour = null, choisie = null, note = "", prendre, libelleOk }) {
    Object.assign(this, { api, type, pour, prendre });
    this.choix = choisie;
    this.q = "";
    this.liste = null;
    this.noteFixee = Boolean(note);
    this.note = note || (type === "photo" ? "Une photo peut servir à plusieurs carrousels." : "Un plan ne revient pas à moins de 3 vidéos postées d'écart.");
    this.libelleOk = libelleOk || (type === "photo" ? "Prendre celle-ci" : "Prendre celui-ci");
    this.racine = el("div", { class: "gal-choisir" });
    this.charger();
  }
  async charger() {
    this.racine.replaceChildren(el("p", { class: "vide-doux" }, "J'ouvre ta Galerie..."));
    try {
      const d = await this.api.galerie(this.pour);
      this.liste = d.fichiers.filter((f) => f.type === this.type);
      if ((d.brolls_partages || d.sans_regle_3_videos) && this.type !== "photo" && !this.noteFixee) this.note = "Un plan peut servir à plusieurs vidéos : je te dis seulement où il est déjà.";
    } catch (e) { this.racine.replaceChildren(el("p", { class: "recap-erreur" }, e.message)); return; }
    this.dessiner();
  }
  dessiner() {
    const quoi = this.type === "photo" ? ["photo", "photos"] : ["b-roll", "b-rolls"];
    const champ = el("input", { class: "champ", type: "search", placeholder: this.type === "photo" ? "Cherche dans tes photos" : "Cherche dans tes b-rolls", value: this.q });
    const visibles = this.liste.filter((f) => correspond(f, this.q));
    const grille = this.grilleDe(visibles);
    const ok = el("button", { class: "bouton bouton-plein bouton-petit gal-prendre", type: "button", disabled: this.choix ? null : true, html: `${icone("coche")}<span>${this.libelleOk}</span>` });
    ok.addEventListener("click", async () => {
      ok.disabled = true;
      try { await this.prendre(this.choix); } catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; }
    });
    champ.addEventListener("input", () => { this.q = champ.value; const pos = champ.selectionStart; this.dessiner(); const c = this.racine.querySelector("input"); c.focus(); c.setSelectionRange(pos, pos); });
    const compte = this.liste.length ? `${pluriel(this.liste.length, quoi[0], quoi[1])}, les plus ${this.type === "photo" ? "récentes" : "récents"} d'abord` : "";
    this.racine.replaceChildren(
      el("div", { class: "gal-outils" }, el("label", { class: "gal-recherche" }, el("span", { class: "visuel-cache" }, "Chercher"), el("span", { html: icone("chercher") }), champ),
        compte ? el("span", { class: "vide-doux gal-compte" }, compte) : null),
      !this.liste.length ? el("p", { class: "vide-doux" }, this.type === "photo" ? "Pas encore de photo dans ta Galerie : ajoutes-en une." : "Pas encore de b-roll dans ta Galerie.")
        : visibles.length ? grille : el("p", { class: "vide-doux" }, "Rien ne correspond à ta recherche."),
      el("div", { class: "gal-mini-pied" }, el("span", {}, this.note), ok));
  }
  // Un clic sur la carte la choisit ; le bouton de lecture l'ouvre en grand (30/12/2026). Ce qui est retenu par la page
  // pour retrouver la carte après un redessin : data-id.
  choisir(f) { this.choix = f.id; this.dessiner(); this.racine.querySelector(".gal-prendre")?.focus({ preventScroll: true }); }
  grilleDe(visibles) {
    return el("ul", { class: "gal-mini" }, ...visibles.map((f) => {
      const pas = raisonPasPris(f);
      const aussi = pas ? null : mentionAussi(f);
      const b = el("button", { type: "button", class: "gal-mini-choix", "aria-pressed": String(f.id === this.choix), disabled: pas ? true : null,
        "aria-label": `${titreDe(f)}${pas ? ` : ${pas}` : aussi ? ` : ${aussi}` : ""}` }, media(f, { pastilles: false }), el("span", {}, titreDe(f)),
        pas ? el("span", { class: "gal-mini-raison" }, pas) : aussi ? el("span", { class: "gal-mini-aussi" }, aussi) : null);
      b.addEventListener("click", () => this.choisir(f));
      const voir = this.boutonVoir(f);
      return el("li", { class: f.id === this.choix ? "choisie" : "", dataset: { id: f.id } }, b, voir ? el("span", { class: "gal-voir-zone" }, voir) : null);
    }));
  }
  boutonVoir(f, classe = "gal-voir") {
    if (!f.url) return null;
    const b = el("button", { type: "button", class: classe, "aria-label": `Regarder en grand : ${titreDe(f)}`, title: "Regarder en grand", html: icone(f.type === "photo" ? "oeil" : "lecture") });
    b.addEventListener("click", (e) => { e.stopPropagation(); this.voir(f, b); });
    return b;
  }
  // Le plan en grand, avant de le prendre : « Prendre celui-ci » dans la fenêtre, ou la raison s'il ne peut pas l'être.
  voir(f, retour) {
    const pas = raisonPasPris(f);
    return regarderUnite({ f, membres: [f] }, { api: this.api, retour, retrouver: () => this.racine.querySelector(`[data-id="${f.id}"] button`),
      actions: (fermer) => {
        if (pas) return [el("span", { class: "gal-mini-raison lecteur-raison" }, pas)];
        const ok = el("button", { class: "bouton bouton-plein bouton-petit lecteur-prendre", type: "button", html: `${icone("coche")}<span>${this.libelleOk}</span>` });
        ok.addEventListener("click", async () => {
          ok.disabled = true; this.choix = f.id;
          try { await this.prendre(f.id); fermer(); } catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; }
        });
        return [ok];
      } });
  }
}

// ---------------------------------------------------------------- « Choisir dans la Galerie » (Galerie d'abord)

// L'onglet Montage d'une vidéo, chez un client « Galerie d'abord » (studio de Yoan) : sa Galerie ouverte sur le dernier
// tournage (celui de cette vidéo s'il y a des fichiers), plusieurs fichiers d'un coup (face caméra, écran, b-rolls,
// photos), rien de coché d'avance : il sait ce qu'il vient de tourner. Un enregistrement caméra + écran se prend en une
// fois. Ce qui est déjà dans cette vidéo reste visible, sans se reprendre. Le choix survit aux mises à jour de la page.
// Options pour un autre usage (06/12/2026, « Ajouter un plan de ta Galerie » depuis le chat du monteur) : types (les
// seuls genres proposés), envoyer(ids) (à la place de les poser dans la vidéo), libelle(n), invite (la phrase du pied),
// avant (un élément posé au-dessus du pied, comme le champ « où le mettre »), tousLesTournages (ouvert sur tous les
// tournages plutôt que sur le dernier).
export class ChoixGalerie {
  constructor({ api, studio, pour, tournage = null, apres, fermer, types = null, envoyer = null, libelle = null, invite = null, avant = null, tousLesTournages = false }) {
    Object.assign(this, { api, studio, pour, apres, fermer, types, envoyer, libelle, invite, avant });
    this.prefere = tournage ? `plan:${tournage}` : null;
    this.choix = new Set();
    this.filtre = { type: "tous", tournage: tousLesTournages ? "tous" : null, q: "", tri: triChoix() };
    this.donnees = null;
    this.envoi = false;
    this.racine = el("div", { class: "gal-choisir gal-multi" });
    this.charger();
  }
  async charger() {
    if (!this.donnees) this.racine.replaceChildren(el("p", { class: "vide-doux" }, "J'ouvre ta Galerie..."));
    let d;
    try { d = await this.api.galerie(this.pour); } catch (e) { this.racine.replaceChildren(el("p", { class: "recap-erreur" }, e.message)); return; }
    this.donnees = { ...d, fichiers: d.fichiers.filter((f) => (this.types ? this.types.includes(f.type) : f.type !== "son")) };
    if (enLigne(this.studio?.config)) connaitre(d.fichiers);
    const tg = d.tournages || [];
    if (this.filtre.tournage === null || (this.filtre.tournage !== "tous" && !tg.some((t) => t.cle === this.filtre.tournage))) {
      this.filtre.tournage = tg.some((t) => t.cle === this.prefere) ? this.prefere : tg[0]?.cle || "tous";
    }
    const ids = new Set(this.donnees.fichiers.filter((f) => !f.dans_ce_contenu).map((f) => f.id));
    for (const x of [...this.choix]) if (!ids.has(x)) this.choix.delete(x);
    this.dessiner();
  }
  dessiner() {
    const d = this.donnees, f = this.filtre;
    const toutes = unites(d.fichiers);
    const visibles = toutes.filter((u) => (f.tournage === "tous" || u.membres.some((x) => x.tournage_cle === f.tournage))
      && (f.type === "tous" || u.membres.some((x) => vu(x) === f.type)) && u.membres.some((x) => correspond(x, f.q)))
      .sort(TRIS_CHOIX[f.tri]?.[1] || TRIS_CHOIX.filmes_recents[1]);
    const tri = el("select", { class: "champ", "aria-label": "Trier" },
      ...Object.entries(TRIS_CHOIX).map(([v, [t]]) => el("option", { value: v, selected: v === f.tri || null }, t)));
    tri.addEventListener("change", () => { f.tri = tri.value; try { localStorage.setItem(CLE_TRI_CHOIX, f.tri); } catch {} this.dessiner(); });
    const noms = nomsTournages(d.tournages || [], this.studio.tournages || []);
    const tournage = el("select", { class: "champ", "aria-label": "Tournage" }, el("option", { value: "tous", selected: f.tournage === "tous" || null }, "Tous les tournages"),
      ...(d.tournages || []).map((t) => el("option", { value: t.cle, selected: f.tournage === t.cle || null }, noms.get(t.cle))));
    tournage.addEventListener("change", () => { f.tournage = tournage.value; this.dessiner(); });
    const PLURIELS = [["tous", "Tout"], ["face", "Faces caméra"], ["ecran", "Écrans"], ["b-roll", "B-rolls"], ["exercice", "Exercices"], ["photo", "Photos"]]
      .filter(([v]) => v === "tous" || ((this.studio.config?.galerie_types || []).some((t) => t.id === v)
        && (!this.types || this.types.includes(v) || (v === "exercice" && this.types.includes("b-roll")))));
    const seg = el("div", { class: "segment", role: "group", "aria-label": "Quoi montrer" }, ...PLURIELS.map(([v, t]) => {
      const b = el("button", { type: "button", "aria-pressed": String(f.type === v) }, t);
      b.addEventListener("click", () => { f.type = v; this.dessiner(); });
      return b;
    }));
    const champ = el("input", { class: "champ", type: "search", placeholder: "Cherche : ce que tu dis, ce qu'on voit...", value: f.q, "aria-label": "Chercher dans ta Galerie" });
    champ.addEventListener("input", () => { f.q = champ.value; const pos = champ.selectionStart; this.dessiner(); const c = this.racine.querySelector('input[type="search"]'); c.focus(); c.setSelectionRange(pos, pos); });
    const grille = el("ul", { class: "gal-mini gal-mini-multi" }, ...visibles.map((u) => {
      const tete = u.paire ? u.cam : u.f;
      const deja = u.membres.every((x) => x.dans_ce_contenu);
      const pris = u.ids.every((x) => this.choix.has(x));
      const regarde = u.membres.some(enAnalyse);
      const type = u.paire ? "Écran partagé" : regarde && tete.type_raison === "provisoire" ? "Vidéo" : nomType(tete);
      const aussi = deja ? null : mentionAussi(tete);
      const m = media(tete, { pastilles: false });
      if (u.paire && u.ecran.vignette_url) m.append(el("span", { class: "gal-paire-mini" }, el("img", { src: u.ecran.vignette_url, alt: "", loading: "lazy", draggable: "false" })));
      if (pris) m.append(el("span", { class: "gal-coche", html: icone("coche") }));
      const nuage = enLigne(this.studio?.config);
      if (nuage && signe(tete)) m.append(signe(tete));
      const b = el("button", { type: "button", class: "gal-mini-choix", "aria-pressed": String(pris), disabled: deja || null,
        "aria-label": `${titreDe(tete)}, ${type.toLowerCase()}${nuage ? lu(tete) : ""}${deja ? " : déjà dans cette vidéo" : ""}` }, m,
        el("span", { class: "gal-mini-titre" }, titreDe(tete)),
        moment(u.pris_le || u.ajoute_le) ? el("span", { class: "gal-mini-date" }, moment(u.pris_le || u.ajoute_le)) : null,
        el("span", { class: "gal-mini-raison" }, deja ? "déjà dans cette vidéo" : [type, tete.duree_s ? minutes(tete.duree_s) : null, regarde ? "je regarde" : null].filter(Boolean).join(" · ")),
        aussi ? el("span", { class: "gal-mini-aussi" }, aussi) : null);
      b.addEventListener("click", () => {
        if (pris) u.ids.forEach((x) => this.choix.delete(x)); else u.ids.forEach((x) => this.choix.add(x));
        this.dessiner();
        this.racine.querySelector(`[data-ids="${u.ids.join(",")}"] button`)?.focus();
      });
      // Revoir la vidéo avant de la prendre : chargée seulement au clic, dans une boîte par-dessus.
      const video = u.membres.find((x) => x.url && x.type !== "photo" && x.type !== "son");
      let voir = null;
      if (video) {
        voir = el("button", { type: "button", class: "gal-voir", "aria-label": `Regarder ${titreDe(tete)}`, title: "Regarder", html: icone("lecture") });
        voir.addEventListener("click", () => this.regarder(u, voir));
      }
      return el("li", { class: pris ? "choisie" : "", dataset: { ids: u.ids.join(",") } }, b, voir ? el("span", { class: "gal-voir-zone" }, voir) : null);
    }));
    const n = this.choix.size;
    const ok = el("button", { class: "bouton bouton-plein bouton-petit gal-prendre", type: "button", disabled: !n || this.envoi || null,
      html: `${icone("coche")}<span>${this.libelle ? this.libelle(n) : n > 1 ? `Mettre les ${n} dans cette vidéo` : "Le mettre dans cette vidéo"}</span>` });
    ok.addEventListener("click", async () => {
      this.envoi = true; ok.disabled = true;
      // Galerie en ligne : ce qui n'est pas sur le Mac se récupère d'abord (le serveur attend la fin pour répondre).
      if (enLigne(this.studio?.config)) { this.horsLigne = null; this.rapat = aRecuperer(d.fichiers, [...this.choix]); if (this.rapat) this.dessiner(); }
      try {
        if (this.envoyer) await this.envoyer([...this.choix]);
        else {
          await this.api.choisirGalerie(this.pour, [...this.choix]);
          annoncer(n > 1 ? `C'est fait : ${n} fichiers dans cette vidéo.` : "C'est fait : ce fichier est dans cette vidéo.");
        }
        this.choix.clear();
        this.envoi = false; this.rapat = null;
        this.apres?.();
        return;
      } catch (e) {
        // Hors ligne : rien de cassé, la vidéo se pose au retour de la connexion (le serveur la garde).
        if (enLigne(this.studio?.config) && horsLigne(e)) { this.horsLigne = e.message || HORS_LIGNE; this.choix.clear(); annoncer(this.horsLigne); }
        else annoncer(e.message, "erreur");
      }
      this.envoi = false; this.rapat = null;
      this.dessiner();
    });
    const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Fermer");
    non.addEventListener("click", () => this.fermer?.());
    const vide = !d.fichiers.length && this.types ? "Pas encore de plan ni de photo dans ta Galerie."
      : !d.fichiers.length ? (enLigne(this.studio?.config) ? `Ta Galerie est vide. ${ENVOI_IPHONE}. Tes vidéos arrivent ici toutes seules.`
        : dossierICloud(this.studio?.config) ? `Ta Galerie est vide : ${enregistreDans(this.studio.config)}, elles arrivent ici toutes seules.` : "Ta Galerie est vide : envoie tes vidéos par AirDrop, elles arrivent ici toutes seules.")
      : !visibles.length ? (f.q ? "Rien ne correspond à ta recherche." : "Rien de ce genre dans ce tournage.") : null;
    this.racine.replaceChildren(
      el("div", { class: "gal-outils" }, el("label", { class: "gal-tri gal-tournage" }, "Tournage", tournage), el("label", { class: "gal-tri" }, "Trier", tri), seg),
      el("div", { class: "gal-outils" }, el("label", { class: "gal-recherche" }, el("span", { class: "visuel-cache" }, "Chercher"), el("span", { html: icone("chercher") }), champ)),
      vide ? el("p", { class: "vide-doux" }, vide) : grille,
      this.avant || "",
      ...[this.etatNuage()].filter(Boolean),
      el("div", { class: "gal-mini-pied" }, el("span", {}, n ? `${pluriel(n, "fichier choisi", "fichiers choisis")}` : this.invite || `Coche ce qui va dans cette vidéo : ta face caméra${this.studio.config?.ecran_partage ? ", ton écran" : ""}, tes plans.`), non, ok));
  }
  // Galerie en ligne : pendant l'envoi du choix, les fichiers qu'on récupère ; ou la phrase « hors ligne ». Sinon rien.
  etatNuage() {
    if (!enLigne(this.studio?.config)) return null;
    const r = this.envoi ? suiviDe(this.rapat) : null;
    if (r?.ids?.length) return ligneRapatriement(r);
    if (this.horsLigne) return el("p", { class: "nuage-ligne nuage-attente", role: "status" }, el("span", { html: icone("horsligne") }), el("span", {}, this.horsLigne));
    return null;
  }
  // La vidéo d'une carte en grand, par-dessus le choix (fenêtre commune, lecteur.js) : sa barre de lecture pour avancer,
  // « Caméra » ou « Écran » pour un enregistrement double (même moment gardé), et la prendre ou la retirer sans fermer.
  regarder(u, retour) {
    const deja = u.membres.every((x) => x.dans_ce_contenu);
    return regarderUnite(u, { api: this.api, retour, retrouver: () => this.racine.querySelector(`[data-ids="${u.ids.join(",")}"] .gal-voir`),
      actions: () => {
        if (deja) return [el("span", { class: "gal-mini-raison" }, "Déjà dans cette vidéo")];
        const prendre = el("button", { type: "button" });
        const majPrendre = () => {
          const pris = u.ids.every((x) => this.choix.has(x));
          prendre.className = `bouton bouton-petit${pris ? "" : " bouton-plein"}`;
          prendre.innerHTML = `${icone(pris ? "fermer" : "coche")}<span>${pris ? "Ne pas le prendre" : "Le prendre"}</span>`;
        };
        prendre.addEventListener("click", () => {
          const pris = u.ids.every((x) => this.choix.has(x));
          u.ids.forEach((x) => (pris ? this.choix.delete(x) : this.choix.add(x)));
          majPrendre();
          this.dessiner();
        });
        majPrendre();
        return [prendre];
      } });
  }
}
// Le tri du choix dans la Galerie : par moment filmé (date de prise, sinon arrivée), ou par arrivée. Gardé d'une fois à l'autre.
const quandFilme = (u) => String(u.pris_le || u.ajoute_le || "");
const TRIS_CHOIX = {
  filmes_recents: ["Derniers filmés d'abord", (a, b) => quandFilme(b).localeCompare(quandFilme(a))],
  filmes_ordre: ["Dans l'ordre du tournage", (a, b) => quandFilme(a).localeCompare(quandFilme(b))],
  ajoutes: ["Derniers arrivés d'abord", (a, b) => String(b.ajoute_le).localeCompare(String(a.ajoute_le))],
};
const CLE_TRI_CHOIX = "studio.choix-galerie.tri";
function triChoix() {
  try { const v = localStorage.getItem(CLE_TRI_CHOIX); if (v in TRIS_CHOIX) return v; } catch {}
  return "filmes_recents";
}

// ---------------------------------------------------------------- la vue Galerie et la fiche

export class VueGalerie {
  constructor(vue) {
    this.vue = vue; this.studio = vue.studio; this.api = vue.studio.api;
    // Galerie d'abord (studio de Yoan) : « pas encore utilisés » est la vue par défaut, et on filtre aussi par tournage.
    // (null : réglé à la première ouverture, quand la configuration du studio est arrivée.)
    this.filtre = { type: "tous", libres: null, q: "", tri: "recents", tournage: "tous" };
    this.ajout = new AjoutGalerie({ api: this.api, apres: () => this.vue.afficher(), sons: () => this.sons });
    this.donnees = null;
    this.ecoute = null;   // le son qu'on écoute depuis la grille : { id, audio }
  }
  get sons() { return Boolean(this.studio.config?.galerie_sons); }
  get gda() { return Boolean(this.studio.config?.galerie_d_abord); }

  // Une carte ouverte en grand par-dessus la Galerie (30/12/2026) : la page reste où elle est. « Ouvrir sa fiche » mène à
  // la page du fichier (retoucher sa description, son type, le supprimer). Un son, ou un fichier sans adresse : sa fiche.
  voir(u, retour) {
    const f = u.paire ? u.cam : u.f;
    const fiche = () => this.studio.selectionner({ genre: "transverse", quoi: "galerie", id: f.id });
    const lu = f.type === "son" ? null : regarderUnite(u, { api: this.api, retour, retrouver: () => this._grille?.querySelector(`[data-id="${f.id}"] button`),
      actions: (fermer) => [el("button", { class: "bouton bouton-discret bouton-petit lecteur-fiche", type: "button", html: `${icone("fleche")}<span>Ouvrir sa fiche</span>`, onclick: () => { fermer(); fiche(); } })] });
    if (!lu) fiche();
    return lu;
  }

  chemin(fin) {
    const s = this.studio;
    return el("nav", { class: "vue-chemin", "aria-label": "Où tu es" },
      el("button", { type: "button", onclick: () => s.selectionner({ genre: "accueil" }) }, "Studio"), el("span", { html: icone("fleche") }),
      fin ? el("button", { type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "galerie" }) }, "Galerie") : el("span", { class: "courant" }, "Galerie"),
      ...(fin ? [el("span", { html: icone("fleche") }), el("span", { class: "courant" }, fin.length > 48 ? `${fin.slice(0, 46)}…` : fin)] : []));
  }

  // Les fichiers arrivés qui attendent sa décision : une face caméra pas reconnue (elle va dans son reel), et ce que
  // le rangement d'avant la Galerie avait mis de côté.
  bandeau(d) {
    const s = this.studio;
    const liste = s.a_ranger || [];
    if (!liste.length || this.gda) return null;
    s.rangement.dessiner();
    const videos = liste.filter((f) => f.type !== "photo" && f.libelle !== "ta photo").length;
    const photos = liste.length - videos;
    const aide = [videos ? pluriel(videos, "vidéo", "vidéos") : null, photos ? pluriel(photos, "photo", "photos") : null].filter(Boolean).join(", ");
    return el("section", { class: "gal-arrives", "aria-label": "Arrivés, à placer" },
      el("header", { class: "bloc-tete" }, el("h3", {}, "Arrivés, à placer", el("span", { class: "aide" }, aide))), s.rangement.racine);
  }

  async page(jeton) {
    let d;
    try { d = await this.api.galerie(); } catch (e) { return el("article", { class: "vue" }, this.chemin(), el("p", { class: "recap-erreur" }, e.message)); }
    if (jeton !== this.vue.jeton) return null;
    this.donnees = d;
    if (this.filtre.libres === null) this.filtre.libres = this.gda;
    this.arreterEcoute();
    const intro = el("p", { class: "vide-doux gal-intro" }, this.gda
      ? `Tout ce que tu filmes pendant un tournage arrive ici, tout seul : tes faces caméra, ${this.studio.config?.ecran_partage ? "tes écrans, " : ""}tes b-rolls et tes photos. Tu choisis ensuite les fichiers de chaque vidéo, dans son onglet « Montage ».`
      : this.sons
      ? "Tes photos, tes b-rolls et tes sons, gardés pour resservir. Pour chaque brief, chaque montage et chaque carrousel, je regarde d'abord ici."
      : "Tes photos et tes b-rolls, gardés pour resservir. Pour chaque brief, chaque montage et chaque carrousel, je regarde d'abord ici.");
    const ajouter = el("button", { class: "bouton bouton-plein", type: "button", html: `${icone("plus")}<span>Ajouter</span>` });
    ajouter.addEventListener("click", () => this.ajout.choisir());
    const tete = el("header", { class: "vue-tete" }, el("div", {}, el("h1", { class: "vue-titre" }, "Galerie"), intro),
      d.total ? el("div", { class: "vue-reglages" }, ajouter) : null);
    const art = el("article", { class: "vue vue-galerie" }, this.chemin(), tete);
    const b = this.bandeau(d);
    if (b) art.append(b);
    if (!d.total) {
      const gros = el("button", { class: "bouton bouton-plein bouton-grand", type: "button", html: `${icone("plus")}<span>Ajouter des photos et des vidéos</span>` });
      gros.addEventListener("click", () => this.ajout.choisir());
      const vide = el("section", { class: "gal-vide", "aria-label": "Ta Galerie est vide" },
        el("span", { class: "gal-vide-ico", html: icone("galerie") }),
        el("h2", {}, "Commence par ce que tu as déjà sur ton téléphone"),
        el("p", {}, "Ajoute un maximum de photos et de petites vidéos de ton quotidien. Chaque fichier que tu mets ici, c'est un plan que tu n'auras plus à tourner : pour chaque brief, je regarde d'abord dans ta Galerie."),
        el("div", { class: "gal-vide-idees", "aria-label": "Ce qui resservira le plus" },
          ...["Ton lieu de travail et ton matériel", "Tes repas et ta cuisine", "Tes trajets et tes sorties", "Tes carnets et tes programmes", "Les lieux où tu coaches"].map((t) => el("span", {}, t))),
        el("div", { class: "gal-boutons gal-centre" }, gros),
        el("p", { class: "doux" }, this.gda && enLigne(this.studio.config) ? "Ou glisse-les ici, ou envoie-les de ton iPhone : touche Envoyer au studio et choisis-les. Ils arrivent ici tout seuls."
          : this.gda ? (dossierICloud(this.studio.config) ? `Ou glisse-les ici, ou ${enregistreDans(this.studio.config)} : ils arrivent ici tout seuls.` : "Ou glisse-les ici, ou envoie-les par AirDrop sur ce Mac : ils arrivent ici tout seuls.")
          : "Ou glisse-les ici, ou envoie-les par AirDrop sur ce Mac. Pas tes vidéos face caméra : elles vont dans leur reel."),
        this.sons ? el("p", { class: "doux" }, "Tes sons aussi (bruitages, musiques) : glisse-les ici, ils serviront au montage.") : null,
        this.ajout.racine);
      this.ajout.brancher(vide);
      art.append(vide);
      return art;
    }
    art.append(...this.outils(d), ...(enLigne(this.studio.config) ? lignesEtat(this, d) : []), ...(this.gda ? [this.reception(d)].filter(Boolean) : []), this.zoneDepot(), this.ajout.racine, this.grille());
    this.ajout.brancher(art);
    return art;
  }

  outils(d) {
    const f = this.filtre;
    const champ = el("input", { class: "champ", type: "search", placeholder: "Cherche : cuisine, course, barre...", value: f.q, "aria-label": "Chercher dans ta Galerie" });
    champ.addEventListener("input", () => { f.q = champ.value; this.majGrille(); });
    const tri = el("select", { class: "champ", "aria-label": "Trier" },
      ...[["recents", this.gda ? "Ajoutés récemment" : "Les plus récents"], ["lourds", "Les plus lourds"], ["anciens", this.gda ? "Ajoutés il y a longtemps" : "Les plus anciens"]].map(([v, t]) => el("option", { value: v, selected: v === f.tri || null }, t)));
    tri.addEventListener("change", () => { f.tri = tri.value; this.majGrille(); });
    // Galerie d'abord : les types viennent du fichier du client (face caméra, écran, b-roll, photo, son).
    const PLURIELS = { face: "Faces caméra", ecran: "Écrans", "b-roll": "B-rolls", exercice: "Exercices", photo: "Photos", son: "Sons" };
    const ICONES = { face: "camera", ecran: "film", "b-roll": "film", exercice: "film", photo: "photo", son: "son" };
    const typesGda = this.gda ? (this.studio.config?.galerie_types || []).map((t) => [t.id, PLURIELS[t.id] || t.nom, d.types?.[t.id] ?? 0, ICONES[t.id] || null]) : null;
    const seg = el("div", { class: "segment", role: "group", "aria-label": "Quoi montrer" },
      ...(typesGda ? [["tous", "Tout", d.total, null], ...typesGda] : [["tous", "Tout", d.total, null], ["photo", "Photos", d.photos, "photo"], ["b-roll", "B-rolls", d.brolls, "film"],
        ...(d.sons != null ? [["son", "Sons", d.sons, "son"]] : [])]).map(([v, t, n, ico]) => {
        const bt = el("button", { type: "button", "aria-pressed": String(f.type === v), html: `${ico ? icone(ico) : ""}${t} <span class="gal-nb">${n}</span>` });
        bt.addEventListener("click", () => { f.type = v; seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === bt))); this.majGrille(); });
        return bt;
      }));
    const libres = el("button", { class: "gal-bascule", type: "button", "aria-pressed": String(f.libres), html: `Pas encore utilisés <span class="gal-nb">${d.pas_utilises}</span>` });
    libres.addEventListener("click", () => { f.libres = !f.libres; libres.setAttribute("aria-pressed", String(f.libres)); this.majGrille(); });
    // Galerie d'abord : le tournage (plan, sinon jour d'arrivée), le plus récent d'abord.
    let tournage = null;
    if (this.gda && d.tournages?.length) {
      const noms = nomsTournages(d.tournages, this.studio.tournages || []);
      if (f.tournage !== "tous" && !d.tournages.some((t) => t.cle === f.tournage)) f.tournage = "tous";
      const sel = el("select", { class: "champ", "aria-label": "Tournage" }, el("option", { value: "tous", selected: f.tournage === "tous" || null }, "Tous les tournages"),
        ...d.tournages.map((t) => el("option", { value: t.cle, selected: f.tournage === t.cle || null }, `${noms.get(t.cle)} (${t.n})`)));
      sel.addEventListener("change", () => { f.tournage = sel.value; this.majGrille(); });
      tournage = el("label", { class: "gal-tri gal-tournage" }, "Tournage", sel);
    }
    return [
      el("div", { class: "gal-outils" }, el("label", { class: "gal-recherche" }, el("span", { class: "visuel-cache" }, "Chercher"), el("span", { html: icone("chercher") }), champ),
        tournage, el("label", { class: "gal-tri" }, "Trier", tri)),
      el("div", { class: "gal-outils" }, seg, libres),
      el("p", { class: "gal-resume" }, el("span", {}, el("strong", {}, String(d.total)), d.total > 1 ? " fichiers" : " fichier"),
        el("span", {}, el("strong", {}, poids(d.taille_totale)), " en tout sur ton disque"),
        el("span", {}, "Pour faire de la place : trie par « Les plus lourds »."),
        d.en_description ? el("span", {}, `${pluriel(d.en_description, "fichier", "fichiers")} à décrire`) : null),
    ];
  }

  zoneDepot() {
    return el("div", { class: "gal-depot" }, el("span", { html: icone("telecharger") }),
      this.gda && enLigne(this.studio.config)
        ? el("p", {}, el("strong", {}, ENVOI_IPHONE), `. Ce que tu envoies de ton iPhone arrive ici tout seul, même si ton Mac est éteint, avec son tournage s'il y en a un ouvert. ${this.studio.config?.ecran_partage ? "Glisse ici les vidéos de ton enregistreur, et tes photos, tes vidéos et tes sons." : "Tu peux aussi glisser ici tes photos, tes vidéos et tes sons."}`)
        : this.gda && dossierICloud(this.studio.config)
        ? el("p", {}, el("strong", {}, `Enregistre tes vidéos dans Fichiers, dossier ${dossierICloud(this.studio.config)} d'iCloud Drive`), `${this.studio.config?.ecran_partage ? ", et mets-y aussi les vidéos de ton enregistreur" : ""} : elles arrivent ici toutes seules, avec leur tournage s'il y en a un ouvert. Tu peux aussi glisser ici tes photos, tes vidéos et tes sons.`)
        : this.gda
        ? el("p", {}, el("strong", {}, "Envoie par AirDrop sur ce Mac"), `${this.studio.config?.ecran_partage ? ", ou mets les vidéos de ton enregistreur dans tes Téléchargements" : " pendant un tournage"} : elles arrivent ici toutes seules. Tu peux aussi glisser ici tes photos, tes vidéos et tes sons.`)
        : this.sons
        ? el("p", {}, el("strong", {}, "Glisse ici tes photos, tes vidéos et tes sons"), ", ou envoie-les par AirDrop sur ce Mac. Je décris chaque photo et chaque vidéo à son arrivée ; un son garde le nom de son fichier.")
        : el("p", {}, el("strong", {}, "Glisse ici tes photos et tes vidéos"), ", ou envoie-les par AirDrop sur ce Mac. Je décris chacune à son arrivée."));
  }

  // Galerie d'abord : les cartes (un enregistrement caméra + écran en une seule), filtrées par type, tournage, « pas
  // encore utilisés » et recherche ; triées par date d'ajout (ou poids).
  visiblesGda() {
    const f = this.filtre;
    const tous = unites(this.donnees?.fichiers || []);
    const l = tous.filter((u) => (f.type === "tous" || u.membres.some((x) => vu(x) === f.type))
      && (f.tournage === "tous" || u.membres.some((x) => x.tournage_cle === f.tournage))
      && (!f.libres || u.membres.every((x) => !x.utilise)) && u.membres.some((x) => correspond(x, f.q)));
    const cle = { recents: (a, b) => String(b.ajoute_le).localeCompare(String(a.ajoute_le)), anciens: (a, b) => String(a.ajoute_le).localeCompare(String(b.ajoute_le)),
      lourds: (a, b) => (b.taille || 0) - (a.taille || 0) }[f.tri];
    return l.sort(cle);
  }

  // Une carte de la Galerie d'abord : la vignette (celle de la caméra, l'écran en petit pour un écran partagé), le titre,
  // le type ; « je regarde » tant que l'analyse tourne, « je le décris » pendant la description d'un b-roll ou d'une photo.
  carteUnite(u) {
    const f = u.paire ? u.cam : u.f;
    const regarde = u.membres.some(enAnalyse);
    const decrit = !regarde && u.membres.some((x) => x.description === "en_cours" || x.description === "a_faire");
    const m = media(f);
    if (u.paire) {
      const mini = el("span", { class: "gal-paire-mini" }, u.ecran.vignette_url ? el("img", { src: u.ecran.vignette_url, alt: "", loading: "lazy", draggable: "false" })
        : el("span", { class: "gal-media-vide", html: icone("film") }));
      m.append(mini);
    }
    if (regarde || decrit) m.append(el("span", { class: "gal-attente" }, el("span", { class: "tag tag-cours" }, el("span", { class: "rond-cours", "aria-hidden": "true" }), regarde ? "je regarde" : "je le décris"),
      el("span", {}, arrivee(f))));
    const type = u.paire ? "Écran partagé" : regarde && f.type_raison === "provisoire" ? "Vidéo" : nomType(f);
    const nuage = enLigne(this.studio.config);
    if (nuage && signe(f)) m.append(signe(f));
    const b = el("button", { class: "gal-ouvrir", type: "button", "aria-label": `${titreDe(f)}, ${type.toLowerCase()}${nuage ? lu(f) : ""}` }, m,
      el("span", { class: "gal-corps" }, el("span", { class: "gal-titre" }, titreDe(f)), el("span", { class: "gal-meta" }, `${type} · ${poids(u.taille)}`)));
    b.addEventListener("click", () => this.voir(u, b));
    const ecouter = f.type === "son" ? this.boutonEcoute(f) : null;
    return el("li", { class: `gal-carte${regarde || decrit ? " gal-encours" : ""}${f.type === "son" ? " gal-carte-son" : ""}${u.paire ? " gal-carte-paire" : ""}`, dataset: { id: f.id } }, b, ecouter);
  }

  visibles() {
    if (this.gda) return this.visiblesGda();
    const f = this.filtre;
    const l = (this.donnees?.fichiers || []).filter((x) => (f.type === "tous" || x.type === f.type) && (!f.libres || !x.utilise) && correspond(x, f.q));
    const cle = { recents: (a, b) => String(b.ajoute_le).localeCompare(String(a.ajoute_le)), anciens: (a, b) => String(a.ajoute_le).localeCompare(String(b.ajoute_le)),
      lourds: (a, b) => (b.taille || 0) - (a.taille || 0) }[f.tri];
    return l.sort(cle);
  }

  grille() {
    this._grille = el("div", { class: "gal-grille-zone" });
    this.majGrille();
    return this._grille;
  }

  majGrille() {
    const l = this.visibles();
    if (!this._grille) return;
    if (!l.length) {
      const sansSon = this.filtre.type === "son" && !this.filtre.q && !this.filtre.libres;
      const toutUtilise = this.filtre.libres && !this.filtre.q && (this.donnees?.fichiers || []).length > 0;
      this._grille.replaceChildren(el("p", { class: "vide-doux" }, sansSon
        ? "Pas encore de son. Glisse ici tes bruitages et tes musiques (MP3, WAV, M4A, AIFF), ou clique sur « Ajouter »."
        : toutUtilise ? "Tout ce qui est ici sert déjà dans une vidéo. Enlève « Pas encore utilisés » pour tout revoir." : "Rien ne correspond à ta recherche."));
      return;
    }
    if (this.gda) { this._grille.replaceChildren(el("ul", { class: "gal-grille" }, ...l.map((u) => this.carteUnite(u)))); return; }
    this._grille.replaceChildren(el("ul", { class: "gal-grille" }, ...l.map((f) => {
      const cours = f.description === "en_cours" || f.description === "a_faire";
      const m = media(f);
      if (enLigne(this.studio.config) && signe(f)) m.append(signe(f));
      if (cours) m.append(el("span", { class: "gal-attente" }, el("span", { class: "tag tag-cours" }, el("span", { class: "rond-cours", "aria-hidden": "true" }), "je le décris"),
        el("span", {}, arrivee(f))));
      const b = el("button", { class: "gal-ouvrir", type: "button", "aria-label": `${titreDe(f)}, ${nomType(f).toLowerCase()}` }, m,
        el("span", { class: "gal-corps" }, el("span", { class: "gal-titre" }, titreDe(f)), el("span", { class: "gal-meta" }, `${nomType(f)} · ${poids(f.taille)}`)));
      b.addEventListener("click", () => this.voir({ f, membres: [f] }, b));
      // Un son s'écoute depuis la grille, sans ouvrir sa fiche.
      const ecouter = f.type === "son" ? this.boutonEcoute(f) : null;
      return el("li", { class: `gal-carte${cours ? " gal-encours" : ""}${f.type === "son" ? " gal-carte-son" : ""}`, dataset: { id: f.id } }, b, ecouter);
    })));
  }

  // ---------- écouter un son depuis la grille (un seul à la fois) ----------
  boutonEcoute(f) {
    const enCours = this.ecoute?.id === f.id && !this.ecoute.audio.paused;
    const b = el("button", { class: "gal-ecouter", type: "button", "aria-pressed": String(enCours), "aria-label": `${enCours ? "Arrêter" : "Écouter"} ${titreDe(f)}`,
      html: icone(enCours ? "pause" : "lecture") });
    b.addEventListener("click", () => {
      const meme = this.ecoute?.id === f.id;
      const jouait = meme && !this.ecoute.audio.paused;
      this.arreterEcoute();
      if (!jouait) {
        const audio = new Audio(f.url);
        this.ecoute = { id: f.id, audio };
        audio.addEventListener("ended", () => { if (this.ecoute?.audio === audio) { this.ecoute = null; this.majEcoute(); } });
        audio.play().catch(() => { annoncer("Je n'arrive pas à lire ce son ici.", "erreur"); this.ecoute = null; this.majEcoute(); });
      }
      this.majEcoute();
    });
    return b;
  }
  arreterEcoute() {
    if (this.ecoute) { this.ecoute.audio.pause(); this.ecoute = null; }
  }
  // Le bouton de chaque carte suit le son en cours (icône, libellé), sans redessiner la grille.
  majEcoute() {
    for (const li of this._grille?.querySelectorAll(".gal-carte-son") || []) {
      const b = li.querySelector(".gal-ecouter");
      const titre = li.querySelector(".gal-titre")?.textContent || "ce son";
      const id = li.dataset.id;
      const enCours = this.ecoute?.id === id && !this.ecoute.audio.paused;
      b.setAttribute("aria-pressed", String(enCours));
      b.setAttribute("aria-label", `${enCours ? "Arrêter" : "Écouter"} ${titre}`);
      b.innerHTML = icone(enCours ? "pause" : "lecture");
    }
  }

  // ---------- la fiche d'un fichier (page à part : Studio > Galerie > fichier) ----------
  async fiche(id, jeton) {
    let f;
    try { f = await this.api.ficheGalerie(id); }
    catch (e) {
      return el("article", { class: "vue" }, this.chemin("Fichier"), el("p", { class: "recap-erreur" }, e.message),
        el("button", { class: "bouton", type: "button", onclick: () => this.studio.selectionner({ genre: "transverse", quoi: "galerie" }) }, "Revenir à ta Galerie"));
    }
    if (jeton !== this.vue.jeton) return null;
    this.arreterEcoute();
    if (f.type === "son") return this.ficheSon(f);
    const photo = f.type === "photo";
    const titre = titreDe(f);
    const tags = el("div", { class: "vue-etiquettes" },
      el("span", { class: "tag" }, el("span", { class: "rond", "aria-hidden": "true" }), nomType(f)),
      f.duree_s ? el("span", { class: "tag" }, minutes(f.duree_s)) : null,
      el("span", { class: "tag" }, poids(f.taille)),
      el("span", { class: "tag" }, `${photo ? "arrivée" : "arrivé"} le ${jourCourt(f.ajoute_le)}`),
      enLigne(this.studio.config) ? etiquetteNuage(f) : null);
    const sup = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", html: `${icone("corbeille")}<span>Supprimer</span>` });
    const tete = el("header", { class: "vue-tete" }, el("div", {}, el("h1", { class: "vue-titre" }, titre), tags), el("div", { class: "vue-reglages" }, sup));
    const zoneSup = this.supprimer(f);
    sup.addEventListener("click", () => { zoneSup.scrollIntoView({ block: "center", behavior: "smooth" }); if (f.supprimable.ok) zoneSup.querySelector(".gal-sup-depart")?.click(); else zoneSup.querySelector("button")?.focus(); });
    // Galerie d'abord : ce que c'est (type, corrigeable), puis ce qu'il dit (face caméra, écran) ou sa description.
    // Une face caméra reconnue à sa description (pas écoutée) : on montre sa description, pas « je n'entends rien ».
    const parle = this.gda && (f.type === "face" || f.type === "ecran") && (f.parole_entiere || !f.description_detail);
    const corps = this.gda
      ? [this.blocType(f), parle ? this.blocParole(f) : this.description(f), this.utilisations(f), this.bloc("Supprimer", zoneSup)]
      : [this.description(f), this.utilisations(f), this.bloc("Supprimer", zoneSup)];
    const art = el("article", { class: "vue vue-galerie" }, this.chemin(titre), tete,
      el("div", { class: "gal-fiche" }, this.apercu(f), el("div", {}, ...corps)));
    return art;
  }

  // Ce que c'est (Galerie d'abord) : le type trouvé tout seul, et pourquoi ; une vidéo se corrige d'un clic.
  blocType(f) {
    const POURQUOI = {
      visage_et_parole: "Trouvé tout seul : on voit ton visage et on t'entend.",
      enregistreur_camera: "Ta caméra, enregistrée en même temps que ton écran.",
      enregistreur_ecran: "Ton écran, enregistré en même temps que ta caméra.",
      enregistrement_ecran: "Un enregistrement de ton écran.",
      ecran_telephone: "Un enregistrement de l'écran de ton téléphone : un plan.",
      parole_sans_visage: "On t'entend, mais on ne voit pas ton visage : un plan.",
      visage_sans_parole: "On te voit, sans t'entendre : un plan.",
      ni_visage_ni_parole: "Ni ton visage ni ta voix : un plan.",
      sans_vision: "Trouvé à ce que tu dis seulement : vérifie-le.",
      visage_sans_ecoute: "On voit ton visage, mais je n'ai pas pu t'écouter : vérifie-le.",
      photo: "Une photo.",
      pas_ecoute: "On te voit, mais je ne l'ai pas écouté : sa description dira si tu parles à la caméra.",
      description: "Trouvé tout seul : sa description dit que tu parles à la caméra.",
    };
    const regarde = enAnalyse(f);
    const dit = f.type_par === "toi" ? "Choisi par toi." : regarde ? "Je regarde ce que c'est : ça prend quelques secondes."
      : f.analyse === "erreur" ? "Je n'ai pas pu le regarder : dis-moi ce que c'est." : POURQUOI[f.type_raison] || "";
    const lignes = [el("p", { class: "gal-type-dit" }, dit)];
    if (f.paire) {
      const autre = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("fleche")}<span>${f.paire.type === "ecran" ? "Voir son écran" : "Voir sa caméra"}</span>` });
      autre.addEventListener("click", () => this.studio.selectionner({ genre: "transverse", quoi: "galerie", id: f.paire.id }));
      lignes.push(el("p", { class: "gal-type-dit" }, f.type === "ecran" ? "Enregistré avec ta caméra : ils vont ensemble dans une vidéo." : "Enregistré avec ton écran : ils vont ensemble dans une vidéo."), el("div", { class: "gal-boutons" }, autre));
    }
    const types = f.types_possibles || [];
    let outils = null;
    if (types.length > 1) {
      const sel = el("select", { class: "champ", "aria-label": "C'est" }, ...types.map((t) => el("option", { value: t.id, selected: t.id === vu(f) || null }, t.nom)));
      sel.addEventListener("change", async () => {
        sel.disabled = true;
        try { await this.api.typeGalerie(f.id, sel.value); annoncer("C'est noté."); this.vue.afficher(); }
        catch (e) { annoncer(e.message, "erreur"); this.vue.afficher(); }
      });
      outils = [el("label", { class: "gal-tri gal-type-choix" }, "C'est", sel)];
    }
    return this.bloc("Ce que c'est", el("div", { class: "gal-type" }, ...lignes), { aide: regarde ? null : nomType(f), outils });
  }

  // Ce qu'il dit au début (face caméra, écran : Galerie d'abord), transcrit à son arrivée.
  blocParole(f) {
    const regarde = enAnalyse(f);
    const texte = f.parole_entiere ? el("blockquote", { class: "prise-cite gal-parole" }, `« ${f.parole_entiere.trim()}${f.parole_entiere.length >= 400 ? "…" : ""} »`)
      : el("p", { class: "vide-doux" }, regarde ? "Je l'écoute : ce que tu dis au début arrive ici." : "Je n'entends rien au début de cette vidéo.");
    return this.bloc("Ce que tu dis au début", el("div", {}, texte, this.origine(f)), { aide: f.parole_entiere ? "ses 20 premières secondes" : null });
  }

  // D'où vient le fichier.
  origine(f) {
    const photo = f.type === "photo";
    const e = photo ? "Arrivée" : "Arrivé";
    const tournage = f.origine?.tournage?.cree_le ? ` de ton tournage du ${jour(f.origine.tournage.cree_le)}` : "";
    return el("p", { class: "gal-origine" }, el("span", { html: icone(f.origine?.genre === "ajout" ? "telecharger" : "camera") }),
      el("span", {}, f.origine?.genre === "ajout" ? point(`${photo ? "Ajoutée" : "Ajouté"} par toi le ${jour(f.ajoute_le)}`)
        : point(tournage ? `${e}${tournage}` : `${e} le ${jour(f.ajoute_le)}`)));
  }

  // Ce qui arrive en ce moment (AirDrop pas fini) et ce que je regarde encore (Galerie d'abord).
  reception(d) {
    const r = d.reception || [];
    const n = d.en_analyse || 0;
    if (!r.length && !n) return null;
    const morceaux = [];
    // Galerie en ligne : ce qui arrive du raccourci de l'iPhone (le Mac le voit avant qu'il soit fini d'envoyer).
    const photo = (x) => x.type === "photo";
    if (r.length === 1 && r[0].cloud) morceaux.push(`${photo(r[0]) ? "Une photo arrive" : "Une vidéo arrive"} de ton iPhone.`);
    else if (r.length && r.every((x) => x.cloud)) morceaux.push(`${r.length} ${r.every(photo) ? "photos arrivent" : r.some(photo) ? "fichiers arrivent" : "vidéos arrivent"} de ton iPhone.`);
    // iCloud Drive : un fichier pas encore descendu sur le Mac n'a pas de taille qui avance, on dit d'où il vient.
    else if (r.length === 1 && r[0].icloud) morceaux.push(`${r[0].type === "photo" ? "Une photo arrive" : "Une vidéo arrive"} de ton dossier ${dossierICloud(this.studio.config) || "Studio"} d'iCloud Drive.`);
    else if (r.length === 1) morceaux.push(`${r[0].type === "photo" ? "Une photo arrive" : "Une vidéo arrive"} sur ton Mac (${poids(r[0].taille)} pour l'instant).`);
    else if (r.length && r.every((x) => x.icloud)) morceaux.push(`${r.length} fichiers arrivent de ton dossier ${dossierICloud(this.studio.config) || "Studio"} d'iCloud Drive.`);
    else if (r.length) morceaux.push(`${r.length} fichiers arrivent sur ton Mac.`);
    if (n) morceaux.push(n > 1 ? `Je regarde les ${n} derniers arrivés : leur type et leur titre se complètent tout seuls.` : "Je regarde le dernier arrivé : son type et son titre se complètent tout seuls.");
    return el("p", { class: "recap-charge gal-reception", role: "status" }, el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i")), morceaux.join(" "));
  }

  // La fiche d'un son (studio de Yoan) : le lecteur, son nom et son genre (retouchables), où il a servi, Supprimer.
  ficheSon(f) {
    const titre = titreDe(f);
    const tags = el("div", { class: "vue-etiquettes" },
      el("span", { class: "tag" }, el("span", { class: "rond", "aria-hidden": "true" }), nomType(f)),
      f.duree_s ? el("span", { class: "tag" }, dureeSon(f.duree_s)) : null,
      el("span", { class: "tag" }, poids(f.taille)),
      el("span", { class: "tag" }, `arrivé le ${jourCourt(f.ajoute_le)}`));
    const sup = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", html: `${icone("corbeille")}<span>Supprimer</span>` });
    const tete = el("header", { class: "vue-tete" }, el("div", {}, el("h1", { class: "vue-titre" }, titre), tags), el("div", { class: "vue-reglages" }, sup));
    const zoneSup = this.supprimer(f);
    sup.addEventListener("click", () => { zoneSup.scrollIntoView({ block: "center", behavior: "smooth" }); if (f.supprimable.ok) zoneSup.querySelector(".gal-sup-depart")?.click(); else zoneSup.querySelector("button")?.focus(); });
    const lecteur = el("div", { class: "gal-son" },
      el("span", { class: "gal-son-ico", html: icone("son") }),
      el("audio", { src: f.url, controls: true, preload: "metadata", "aria-label": `Écouter ${titre}` }));
    return el("article", { class: "vue vue-galerie" }, this.chemin(titre), tete,
      el("div", { class: "gal-fiche gal-fiche-son" }, el("div", { class: "gal-apercu" }, lecteur),
        el("div", {}, this.reglagesSon(f), this.utilisations(f), this.bloc("Supprimer", zoneSup))));
  }

  // Le nom et le genre d'un son : lus, puis retouchés dans la page (Enregistrer / Annuler).
  reglagesSon(f) {
    const nom = f.son?.nom || titreDe(f);
    const genre = f.son?.genre || "bruitage";
    const exemple = genre === "musique" ? `« prends ma musique ${nom} »` : `« mets ${nom} sur la coupe du hook »`;
    const dl = el("dl", { class: "gal-desc" },
      el("dt", {}, "Nom"), el("dd", {}, nom),
      el("dt", {}, "Genre"), el("dd", {}, genre === "musique" ? "Musique : elle passe sous ta voix, du début à la fin." : "Bruitage : un son court, posé à un moment précis."),
      el("dt", {}, "Fichier"), el("dd", {}, f.nom_origine || "inconnu"));
    const note = el("p", { class: "gal-plan-note" }, `Pour t'en servir, demande-le par son nom dans le chat Montage d'une vidéo : ${exemple}.`);
    const retoucher = el("button", { class: "bouton bouton-discret bouton-petit bouton-modifier", type: "button", html: `${icone("crayon")}<span>Renommer</span>` });
    const aide = f.son?.par === "toi" ? "retouché par toi" : "nom tiré du fichier";
    const sec = this.bloc("Le son", el("div", {}, dl, note), { aide, outils: [retoucher] });
    retoucher.addEventListener("click", () => {
      this.vue.edition = "galerie";
      const champNom = el("input", { class: "champ", type: "text", value: nom, maxlength: "80", "aria-label": "Nom" });
      const champGenre = el("select", { class: "champ", "aria-label": "Genre" },
        ...Object.entries(GENRES_SON).map(([v, t]) => el("option", { value: v, selected: v === genre || null }, t)));
      const ok = el("button", { class: "bouton bouton-plein bouton-petit", type: "button", html: `${icone("coche")}<span>Enregistrer</span>` });
      const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Annuler");
      const fin = () => { this.vue.edition = null; this.vue.afficher(); };
      non.addEventListener("click", fin);
      ok.addEventListener("click", async () => {
        ok.disabled = true;
        try { await this.api.reglerSon(f.id, { nom: champNom.value, genre: champGenre.value }); annoncer("C'est enregistré."); fin(); }
        catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; }
      });
      const ligne = (t, x, aide2) => el("label", { class: "gal-champ" }, el("span", {}, t), x, aide2 ? el("span", { class: "note" }, aide2) : null);
      const form = el("div", { class: "gal-form" },
        ligne("Nom", champNom, "Le nom que tu diras pour le demander au montage"),
        ligne("Genre", champGenre, "Bruitage : un son court posé à un moment. Musique : sous ta voix, tout du long."),
        el("div", { class: "bloc-pied" }, ok, non));
      form.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(); }
        if (e.key === "Enter" && e.target === champNom) { e.preventDefault(); ok.click(); }
      });
      dl.replaceWith(form);
      note.hidden = true;
      retoucher.hidden = true;
      champNom.focus();
      champNom.select();
    });
    return sec;
  }

  bloc(titre, contenu, { aide = null, outils = null } = {}) {
    return el("section", { class: "bloc" }, el("header", { class: "bloc-tete" }, el("h3", {}, titre, aide ? el("span", { class: "aide" }, aide) : null),
      outils ? el("div", { class: "bloc-outils" }, ...outils) : null), contenu);
  }

  apercu(f) {
    const photo = f.type === "photo";
    const cadre = el("div", { class: `gal-apercu-cadre${photo ? " photo" : ""}` },
      f.vignette_url ? el("img", { src: photo ? f.url : f.vignette_url, alt: "" }) : el("span", { class: "gal-media-vide", html: icone(photo ? "photo" : "film") }));
    // Une photo HEIC ne s'affiche pas dans le navigateur : on garde son image réduite.
    const img = cadre.querySelector("img");
    if (photo && img) img.addEventListener("error", () => { if (f.vignette_url && img.src !== location.origin + f.vignette_url) img.src = f.vignette_url; }, { once: true });
    const r = el("div", { class: "gal-apercu" }, cadre);
    if (!photo) {
      const lire = el("button", { class: "gal-lire", type: "button", "aria-label": "Lire", html: icone("lecture") });
      lire.addEventListener("click", () => cadre.replaceChildren(el("video", { src: f.url, controls: true, autoplay: true, playsinline: true, poster: f.vignette_url || null })));
      cadre.append(lire);
      const p = f.description_detail?.passages || [];
      if (f.duree_s && p.length) {
        const L = f.duree_s;
        r.append(el("div", { class: "gal-frise", "aria-label": "Passages utilisables" },
          el("div", { class: "gal-frise-barre" }, ...p.map((x) => el("i", { style: `left:${(100 * x.debut / L).toFixed(1)}%;width:${(100 * (x.fin - x.debut) / L).toFixed(1)}%` }))),
          el("div", { class: "gal-frise-legende" }, el("span", {}, "0:00"), el("span", {}, minutes(L))),
          el("p", { class: "gal-frise-note" }, "Passages utilisables")));
      }
    }
    return r;
  }

  description(f) {
    const d = f.description_detail;
    const photo = f.type === "photo";
    const origine = el("p", { class: "gal-origine" }, el("span", { html: icone(f.origine.genre === "ajout" ? "telecharger" : "camera") }),
      el("span", {}, f.origine.genre === "tournage"
        ? point(`Vient de ton tournage${f.origine.tournage?.cree_le ? ` du ${jour(f.origine.tournage.cree_le)}` : ""}${f.origine.ligne ? `, plan demandé : « ${f.origine.ligne} »` : ""}`)
        : f.origine.genre === "arrivee" && this.gda ? point(f.origine.tournage?.cree_le ? `${photo ? "Arrivée" : "Arrivé"} de ton tournage du ${jour(f.origine.tournage.cree_le)}` : `${photo ? "Arrivée" : "Arrivé"} le ${jour(f.ajoute_le)}`)
        : f.origine.genre === "arrivee" ? `${photo ? "Arrivée" : "Arrivé"} de ton tournage${f.origine.tournage?.cree_le ? ` du ${jour(f.origine.tournage.cree_le)}` : ""}, sans contenu prévu.`
          : point(`${photo ? "Ajoutée" : "Ajouté"} par toi le ${jour(f.ajoute_le)}`)));
    if (!d) {
      let corps;
      if (f.description === "erreur") {
        const re = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("synchro")}<span>Réessayer</span>` });
        re.addEventListener("click", async () => { re.disabled = true; try { await this.api.redecrireGalerie(f.id); annoncer("Je le décris de nouveau."); this.vue.afficher(); } catch (e) { annoncer(e.message, "erreur"); re.disabled = false; } });
        corps = el("div", {}, el("p", { class: "vide-doux" }, f.description_erreur || "Je n'ai pas réussi à le décrire."), el("div", { class: "gal-boutons" }, re));
      } else {
        corps = el("p", { class: "recap-charge" }, el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i")),
          f.description === "en_cours" ? "Je le décris en ce moment : sa description arrive ici." : "Il attend sa description : je les fais une par une.");
      }
      return this.bloc("Description", el("div", {}, corps, origine));
    }
    const passages = (d.passages || []).map((p, i) => `${i ? "de" : "De"} ${minutes(p.debut)} à ${minutes(p.fin)}${p.note ? ` (${p.note})` : ""}`).join(" et ");
    const dl = el("dl", { class: "gal-desc" },
      el("dt", {}, "Ce qu'on voit"), el("dd", {}, d.ce_qu_on_voit),
      el("dt", {}, "Action"), el("dd", {}, d.action),
      el("dt", {}, "Lieu"), el("dd", {}, d.lieu),
      el("dt", {}, "Cadrage"), el("dd", {}, d.cadrage),
      el("dt", {}, "Toi à l'image"), el("dd", {}, d.personne_a_l_image ? "Oui." : "Non."),
      ...(photo ? [] : [el("dt", {}, "Passages utilisables"), el("dd", {}, passages ? `${passages}.` : "Aucun.")]));
    const retoucher = el("button", { class: "bouton bouton-discret bouton-petit bouton-modifier", type: "button", html: `${icone("crayon")}<span>Retoucher</span>` });
    const sec = this.bloc("Description", el("div", {}, dl, origine), { aide: d.par === "toi" ? "retouchée par toi" : "écrite à son arrivée, corrige-la si besoin", outils: [retoucher] });
    retoucher.addEventListener("click", () => this.retoucher(f, sec, dl, retoucher));
    return sec;
  }

  // La description se retouche ligne par ligne ; le serveur la valide (même schéma que la session qui l'a écrite).
  retoucher(f, sec, dl, bouton) {
    const d = f.description_detail;
    const photo = f.type === "photo";
    this.vue.edition = "galerie";
    const champ = (v, label, lignes = 2) => { const t = el("textarea", { class: "champ", rows: String(lignes), "aria-label": label }); t.value = v || ""; return t; };
    const c = {
      titre: el("input", { class: "champ", type: "text", value: d.titre, "aria-label": "Titre" }),
      ce_qu_on_voit: champ(d.ce_qu_on_voit, "Ce qu'on voit", 3), action: champ(d.action, "Action"), lieu: champ(d.lieu, "Lieu", 1),
      cadrage: champ(d.cadrage, "Cadrage"), toi: el("select", { class: "champ", "aria-label": "Toi à l'image" },
        el("option", { value: "non", selected: !d.personne_a_l_image || null }, "Non"), el("option", { value: "oui", selected: d.personne_a_l_image || null }, "Oui")),
      passages: el("input", { class: "champ", type: "text", value: (d.passages || []).map((p) => `${minutes(p.debut)} à ${minutes(p.fin)}`).join(" ; "), "aria-label": "Passages utilisables" }),
      mots: el("input", { class: "champ", type: "text", value: (d.mots_cles || []).join(", "), "aria-label": "Mots pour la recherche" }),
    };
    const ligne = (t, x, aide) => el("label", { class: "gal-champ" }, el("span", {}, t), x, aide ? el("span", { class: "note" }, aide) : null);
    const ok = el("button", { class: "bouton bouton-plein bouton-petit", type: "button", html: `${icone("coche")}<span>Enregistrer</span>` });
    const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Annuler");
    const fin = () => { this.vue.edition = null; this.vue.afficher(); };
    non.addEventListener("click", fin);
    ok.addEventListener("click", async () => {
      const sec2s = (t) => { const m = /^(\d+):(\d{1,2})$/.exec(t.trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : Number(t.replace(",", ".")); };
      const passages = photo ? [] : c.passages.value.split(/[;,]/).map((x) => x.split(/\s*(?:à|-)\s*/)).filter((x) => x.length === 2)
        .map(([a, b], i) => ({ debut: sec2s(a), fin: sec2s(b), ...(d.passages?.[i]?.note ? { note: d.passages[i].note } : {}) }));
      const corps = { titre: c.titre.value, ce_qu_on_voit: c.ce_qu_on_voit.value, action: c.action.value, lieu: c.lieu.value, cadrage: c.cadrage.value,
        personne_a_l_image: c.toi.value === "oui", passages, mots_cles: c.mots.value.split(",").map((x) => x.trim()).filter(Boolean) };
      ok.disabled = true;
      try { await this.api.decrireGalerie(f.id, corps); annoncer("C'est enregistré."); fin(); }
      catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; }
    });
    const form = el("div", { class: "gal-form" }, ligne("Titre", c.titre), ligne("Ce qu'on voit", c.ce_qu_on_voit), ligne("Action", c.action), ligne("Lieu", c.lieu),
      ligne("Cadrage", c.cadrage), ligne("Toi à l'image", c.toi),
      photo ? null : ligne("Passages utilisables", c.passages, "Par exemple : 0:02 à 0:06 ; 0:09 à 0:13"),
      ligne("Mots pour la recherche", c.mots, "Séparés par des virgules"),
      el("div", { class: "bloc-pied" }, ok, non));
    form.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(); } });
    dl.replaceWith(form);
    bouton.hidden = true;
    c.titre.focus();
  }

  utilisations(f) {
    const s = this.studio;
    const lignes = f.utilisations.map((u) => {
      const meta = u.poste_le ? `posté le ${jour(u.poste_le)}` : !u.existe ? "ce contenu n'existe plus"
        : u.stade === "abandonne" ? "mis de côté" : u.prevu ? "prévu par son brief, pas encore posté" : `pas encore posté${u.libelle ? `, ${u.libelle}` : ""}`;
      const b = el("button", { class: "accueil-ligne", type: "button" },
        el("span", { class: `pastille pastille-${u.format || "reel"}`, "aria-hidden": "true" }),
        el("span", { class: "ligne-corps" }, el("span", { class: "ligne-titre" }, u.titre),
          el("span", { class: "ligne-meta" }, `${meta}${u.slides?.length ? ` · slide ${u.slides.join(", ")}` : ""}`)),
        el("span", { html: icone("fleche") }));
      if (u.existe) b.addEventListener("click", () => s.selectionner({ genre: "dossier", cle: u.slug, fichier: u.format === "carrousel" ? "brief" : "montage" }));
      else b.disabled = true;
      return b;
    });
    const ecart = f.type === "b-roll" ? phraseEcart(f.ecart) : null;
    return this.bloc("Utilisé dans", el("div", {},
      lignes.length ? el("div", { class: "accueil-liste" }, ...lignes) : el("p", { class: "vide-doux" }, "Pas encore utilisé."),
      ecart ? el("p", { class: "gal-plan-note" }, ecart) : null),
    { aide: lignes.length ? pluriel(lignes.length, "contenu", "contenus") : null });
  }

  // Supprimer : confirmation dans la page (jamais la fenêtre du navigateur). Refusé tant qu'un contenu pas encore posté
  // s'en sert : on dit lequel et on propose de l'ouvrir.
  supprimer(f) {
    const s = this.studio;
    const photo = f.type === "photo";
    const son = f.type === "son";
    const le = photo ? "la" : "le";
    const zone = el("div", { class: "gal-sup" });
    if (!f.supprimable.ok) {
      const b = f.supprimable;
      const genre = b.format === "carrousel" ? "carrousel" : b.format === "youtube" ? "contenu" : "reel";
      const ouvrir = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("fleche")}<span>Ouvrir le ${genre}</span>` });
      ouvrir.addEventListener("click", () => s.selectionner({ genre: "dossier", cle: b.slug }));
      zone.append(el("div", { class: "gal-refus", role: "status" },
        el("p", { class: "titre", html: `${icone("attention")}<span>Tu ne peux pas ${le} supprimer pour l'instant</span>` }),
        el("p", {}, `${photo ? "Elle" : "Il"} sert au ${genre} « ${b.titre} », pas encore posté. Une fois qu'il est posté, tu pourras ${le} supprimer d'ici.`),
        el("div", { class: "gal-boutons" }, ouvrir)));
      return zone;
    }
    const postes = f.utilisations.filter((u) => u.poste_le).length;
    // Galerie en ligne : un fichier confirmé en ligne part dans la Corbeille en ligne (récupérable 30 jours).
    const corbEnLigne = this.gda && enLigne(this.studio?.config) && f.en_ligne === true;
    const depart = () => {
      const bt = el("button", { class: "bouton gal-sup-depart", type: "button", html: `${icone("corbeille")}<span>Supprimer</span>` });
      bt.addEventListener("click", confirmer);
      zone.replaceChildren(el("p", { class: "vide-doux" }, corbEnLigne ? `${photo ? "Elle part" : "Il part"} dans la Corbeille, gardée 30 jours en ligne (${poids(f.taille)}).` : this.gda ? `${photo ? "Elle part" : "Il part"} dans la Corbeille de ton Mac (${poids(f.taille)}).` : `${photo ? "Elle" : "Il"} libère ${poids(f.taille)} sur ton disque.`), el("div", { class: "gal-boutons" }, bt));
      return bt;
    };
    const confirmer = () => {
      const oui = el("button", { class: "bouton bouton-danger", type: "button", html: `${icone("corbeille")}<span>Oui, supprimer</span>` });
      const non = el("button", { class: "bouton", type: "button" }, el("span", {}, "Garder"));
      non.addEventListener("click", () => depart().focus());
      oui.addEventListener("click", async () => {
        oui.disabled = true; non.disabled = true;
        try {
          await this.api.supprimerGalerie(f.id);
          annoncer(corbEnLigne ? "C'est dans la Corbeille : tu peux encore le récupérer pendant 30 jours." : this.gda ? `C'est dans la Corbeille de ton Mac : ${poids(f.taille)} de libérés quand tu la vides.` : `C'est supprimé : ${poids(f.taille)} de libérés.`);
          s.selectionner({ genre: "transverse", quoi: "galerie" });
        } catch (e) { annoncer(e.message, "erreur"); this.vue.afficher(); }
      });
      const reste = postes
        ? `${postes > 1 ? `Les ${postes === 2 ? "deux" : postes} ${photo ? "contenus" : "vidéos"} déjà ${photo ? "postés" : "postées"} ne bougent pas` : `${photo ? "Le contenu déjà posté ne bouge" : "La vidéo déjà postée ne bouge"} pas`}, mais je ne pourrai plus ${le} reprendre dans un prochain ${photo ? "carrousel" : "montage"}.`
        : `Je ne pourrai plus ${le} reprendre dans un prochain ${photo ? "carrousel" : "montage"}.`;
      const ce = photo ? "cette photo" : son ? "ce son" : "ce b-roll";
      const boite = el("div", { class: "res-confirmer", role: "group", "aria-label": `Supprimer ${ce}` },
        el("p", {}, el("strong", { class: "gal-sup-titre" }, this.gda ? `Supprimer ${ce} ?` : `Supprimer ${ce} pour de bon ?`)),
        el("p", {}, corbEnLigne
          ? `${photo ? "Elle quitte" : "Il quitte"} ta Galerie et part dans la Corbeille, gardée 30 jours en ligne : passé ce délai, il n'existe plus nulle part. ${reste}`
          : this.gda
          ? `${photo ? "Elle quitte" : "Il quitte"} ta Galerie et part dans la Corbeille de ton Mac : tu peux encore l'en sortir, tant que tu ne la vides pas. ${reste}`
          : `${photo ? "Elle disparaît" : "Il disparaît"} de ta Galerie et libère ${poids(f.taille)}. ${reste}`),
        el("div", { class: "gal-boutons" }, oui, non));
      boite.addEventListener("keydown", (e) => { if (e.key === "Escape" && !oui.disabled) { e.preventDefault(); e.stopPropagation(); depart().focus(); } });
      zone.replaceChildren(boite);
      non.focus();
    };
    depart();
    return zone;
  }
}
