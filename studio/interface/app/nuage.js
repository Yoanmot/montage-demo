// La Galerie en ligne (studio de Yoan, réglage « stockage » de son fichier, CONTRAT-STUDIO.md 18.2 ter, 19/12/2026) : ce que
// l'interface en montre. Rien d'ici n'est appelé sans `config.stockage` (Romain, témoins, maquette) : leurs pages restent
// celles d'avant. Tout vient du serveur (`GET /api/galerie` : `local`, `en_ligne`, `envoi` par fichier et le bloc
// `stockage` ; l'événement `galerie` pour la progression d'un rapatriement), jamais d'une mémoire.
import { el, icone, annoncer, pluriel } from "./outils.js";
import { poids, titreDe } from "./galerie.js";

export const enLigne = (config) => Boolean(config?.stockage);
// Comment envoyer ses vidéos de l'iPhone : le raccourci « Envoyer au studio » se lance depuis son icône et ouvre le
// sélecteur de Raccourcis. Jamais par Partager dans Photos : Photos y convertit les vidéos (H.264, deux fois moins de
// débit, 21/12/2026).
export const ENVOI_IPHONE = "Sur ton iPhone, touche Envoyer au studio et choisis tes vidéos";
export const HORS_LIGNE = "Pas de connexion : je la récupère dès que tu es connecté.";

// ---------- Un fichier : sur le Mac ou seulement en ligne ----------
// `local` absent (réponse d'avant) : rien à dire. Un fichier pas encore parti n'a rien d'alarmant : « Sur ton Mac », et
// « envoi en cours » seulement au survol et dans sa fiche.
export function etatFichier(f) {
  if (!f || typeof f.local !== "boolean") return null;
  const la = f.type === "photo" ? "la" : "le";
  if (!f.local) return { ico: "nuage", court: "En ligne", long: "En ligne", detail: `En ligne : je ${la} récupère sur ton Mac quand tu t'en sers.` };
  if (f.en_ligne) return { ico: "ordi", court: "Sur ton Mac", long: "Sur ton Mac et en ligne", detail: "Sur ton Mac, et en ligne." };
  if (f.envoi === "erreur") return { ico: "ordi", court: "Sur ton Mac", long: "Sur ton Mac", detail: `Sur ton Mac. Je ${la} mets en ligne dès que possible.` };
  return { ico: "ordi", court: "Sur ton Mac", long: "Sur ton Mac, envoi en cours", detail: "Sur ton Mac. Envoi en cours." };
}
// Le petit signe d'une carte (une icône, son sens au survol et pour le lecteur d'écran).
export function signe(f) {
  const e = etatFichier(f);
  return e ? el("span", { class: `nuage-signe nuage-${e.ico}`, title: e.detail, dataset: { nuage: e.ico }, html: icone(e.ico) }) : null;
}
// La même chose, pour le nom lu d'une carte : « , en ligne ».
export const lu = (f) => { const e = etatFichier(f); return e ? `, ${e.court.toLowerCase()}` : ""; };
// L'étiquette de la fiche d'un fichier.
export function etiquette(f) {
  const e = etatFichier(f);
  return e ? el("span", { class: "tag nuage-tag", title: e.detail, html: `${icone(e.ico)}<span>${e.long}</span>` }) : null;
}

// ---------- Récupérer des fichiers sur le Mac ----------
// Les tailles connues (dernière lecture de la Galerie) : pour dire combien sont déjà là quand le serveur ne donne que les
// octets. Le dernier état reçu par l'événement `galerie` sert aux vues redessinées pendant l'attente.
const tailles = new Map();
let courant = null;
export function connaitre(fichiers = []) { for (const f of fichiers) tailles.set(f.id, f.taille || 0); }
// Pendant l'envoi d'un choix : le dernier état reçu s'il porte sur ces fichiers, sinon celui calculé au clic.
export const suiviDe = (rapat) => (rapat && courant?.ids?.some((id) => rapat.ids.includes(id)) ? courant : rapat);

// « Je récupère tes vidéos : 2 sur 3, 640 Mo ». `faits` s'il est donné, sinon déduit des octets reçus (les fichiers
// arrivent l'un après l'autre, dans l'ordre de `ids`). Le poids est celui de tout le lot.
export function phraseRapatriement(r) {
  const ids = r?.ids || [];
  let faits = Number.isFinite(r?.faits) ? r.faits : 0;
  if (!Number.isFinite(r?.faits)) {
    let cumul = 0;
    for (const id of ids) { cumul += tailles.get(id) || 0; if (cumul > 0 && cumul <= (r.octets_faits || 0)) faits++; else break; }
  }
  const total = r?.octets_total || ids.reduce((n, id) => n + (tailles.get(id) || 0), 0);
  const quoi = ids.length > 1 ? "tes vidéos" : "ta vidéo";
  return `Je récupère ${quoi} : ${Math.min(faits, ids.length)} sur ${ids.length}${total ? `, ${poids(total)}` : ""}`;
}
export function ligneRapatriement(r) {
  const p = el("p", { class: "nuage-ligne nuage-rapatriement", role: "status", dataset: { nuage: "rapatriement" } },
    el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i")), el("span", { class: "nuage-texte" }, phraseRapatriement(r)));
  return p;
}
// L'événement `galerie` du serveur : la progression se met à jour sur place (pas de vue redessinée à chaque morceau).
// Rend vrai si une ligne l'a montrée.
export function majRapatriement(r) {
  courant = r || null;
  const lignes = [...document.querySelectorAll('[data-nuage="rapatriement"]')];
  if (r) for (const p of lignes) { const t = p.querySelector(".nuage-texte"); if (t) t.textContent = phraseRapatriement(r); }
  return lignes.length > 0;
}
// Ce qu'il faut récupérer avant de poser un choix : les fichiers choisis qui ne sont pas sur le Mac.
export function aRecuperer(fichiers, ids) {
  const parId = new Map((fichiers || []).map((f) => [f.id, f]));
  const loin = ids.filter((id) => parId.get(id)?.local === false);
  return loin.length ? { ids: loin, octets_total: loin.reduce((n, id) => n + (parId.get(id)?.taille || 0), 0), octets_faits: 0 } : null;
}
// Une erreur « hors ligne » au moment de poser un choix : pas une erreur, une attente.
export const horsLigne = (e) => e?.code === "HORS_LIGNE" || e?.statut === 503;

// ---------- L'état de la Galerie en ligne, en tête de la Galerie ----------
// « environ 25 min », « environ 1 h 30 ».
export function duree(min) {
  if (!Number.isFinite(min)) return null;
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `environ ${m} min`;
  const h = Math.floor(m / 60); const r = Math.round((m % 60) / 5) * 5;
  return `environ ${h} h${r ? ` ${String(r).padStart(2, "0")}` : ""}`;
}
export function phraseMigration(m) {
  if (!m || !m.total) return null;
  const reste = duree(m.reste_min);
  return `Je mets ta Galerie en ligne : ${m.faits || 0} sur ${m.total}${reste ? `, ${reste}` : ""}`;
}
// Le ménage proposé : « 12 vidéos jamais utilisées depuis 6 mois : 9 Go en ligne. Les effacer ? ».
export function phraseMenage(menage, fichiers = []) {
  const n = menage?.ids?.length || 0;
  if (!n) return null;
  const parId = new Map(fichiers.map((f) => [f.id, f]));
  const connus = menage.ids.map((id) => parId.get(id)).filter(Boolean);
  const photos = connus.length === n && connus.every((f) => f.type === "photo");
  const videos = connus.length === n && connus.every((f) => f.type !== "photo" && f.type !== "son");
  const [un, pl, accord] = photos ? ["photo", "photos", "e"] : videos ? ["vidéo", "vidéos", "e"] : ["fichier", "fichiers", ""];
  const mois = menage.mois || 6;
  return `${pluriel(n, un, pl)} jamais utilisé${accord}${n > 1 ? "s" : ""} depuis ${mois} mois : ${poids(menage.octets)} en ligne. Les effacer ?`;
}

// Les lignes en tête de la Galerie (dans cet ordre) : stockage qui ne répond pas, mise en ligne de la Galerie, fichiers en
// cours de récupération, ménage proposé. `vue` : la vue de la Galerie (son état de ménage ouvert ou fermé, son api).
export function lignesEtat(vue, d) {
  const st = d?.stockage;
  if (!st) return [];
  connaitre(d.fichiers);
  const r = [];
  if (st.injoignable) r.push(el("p", { class: "nuage-ligne nuage-alerte", role: "status" }, el("span", { html: icone("horsligne") }),
    el("span", {}, "Ton stockage en ligne ne répond pas. Ce qui est sur ton Mac reste là ; je réessaie tout seul.")));
  const m = st.migration;
  if (m && m.total && (m.faits || 0) < m.total) {
    r.push(el("div", { class: "nuage-ligne nuage-migration", role: "status" }, el("span", { html: icone("nuage") }),
      el("span", { class: "nuage-texte" }, phraseMigration(m)),
      el("progress", { max: String(m.octets_total || m.total), value: String(m.octets_total ? m.octets_faits || 0 : m.faits || 0), "aria-hidden": "true" })));
  }
  // La lecture de la Galerie fait foi : sans rapatriement en cours, un vieil état reçu par l'événement est oublié.
  if (!st.rapatriement) courant = null;
  const rap = st.rapatriement ? courant || st.rapatriement : null;
  if (rap?.ids?.length) r.push(ligneRapatriement(rap));
  if (st.menage?.ids?.length) r.push(blocMenage(vue, st.menage, d.fichiers || []));
  return r;
}

// Le ménage : la ligne, puis (au clic) la liste et la confirmation dans la page. Rien ne part sans « Oui, effacer » ;
// « Annuler » ne touche à rien. Un seul envoi, avec les fichiers listés.
function blocMenage(vue, menage, fichiers) {
  const n = menage.ids.length;
  const zone = el("section", { class: "nuage-menage", "aria-label": "Ménage proposé" });
  const parId = new Map(fichiers.map((f) => [f.id, f]));
  const connus = menage.ids.map((id) => parId.get(id));
  // Vidéos ou photos : au féminin ; des fichiers mêlés ou inconnus : au masculin (comme la phrase de la ligne).
  const feminin = connus.every((f) => f && f.type !== "son") && (connus.every((f) => f.type === "photo") || connus.every((f) => f.type !== "photo"));
  const ferme = () => {
    const voir = el("button", { class: "bouton bouton-petit", type: "button", "aria-expanded": "false" }, "Voir la liste");
    voir.addEventListener("click", () => { vue.menageOuvert = true; vue.vue.edition = "menage"; ouvert(); zone.querySelector(".nuage-menage-non")?.focus(); });
    zone.replaceChildren(el("div", { class: "nuage-menage-ligne" }, el("span", { html: icone("corbeille") }), el("p", {}, phraseMenage(menage, fichiers)), voir));
    return voir;
  };
  const ouvert = () => {
    const oui = el("button", { class: "bouton bouton-danger bouton-petit nuage-menage-oui", type: "button" }, n > 1 ? `Oui, effacer les ${n}` : "Oui, l'effacer");
    const non = el("button", { class: "bouton bouton-petit nuage-menage-non", type: "button" }, "Annuler");
    non.addEventListener("click", () => { vue.menageOuvert = false; vue.vue.edition = null; ferme().focus(); });
    oui.addEventListener("click", async () => {
      oui.disabled = true; non.disabled = true;
      try {
        const rep = await vue.api.menageGalerie([...menage.ids]);
        const k = rep?.effaces ?? n;
        annoncer(`C'est fait : ${pluriel(k, "fichier effacé", "fichiers effacés")}, ${poids(rep?.octets ?? menage.octets)} de moins en ligne.`);
      } catch (e) { annoncer(e.message, "erreur"); }
      vue.menageOuvert = false; vue.vue.edition = null; vue.vue.afficher();
    });
    const liste = el("ul", { class: "nuage-menage-liste" }, ...menage.ids.map((id) => {
      const f = parId.get(id);
      return el("li", {}, el("span", { class: "nuage-menage-nom" }, f ? titreDe(f) : "Un fichier de ta Galerie"), f?.taille ? el("span", { class: "nuage-menage-poids" }, poids(f.taille)) : null);
    }));
    const boite = el("div", { class: "nuage-menage-confirmer", role: "group", "aria-label": "Effacer ces fichiers" },
      el("p", {}, el("strong", {}, phraseMenage(menage, fichiers))),
      liste,
      el("p", { class: "nuage-menage-note" }, n > 1
        ? `${feminin ? "Elles partent" : "Ils partent"} dans la Corbeille en ligne, gardée ${menage.corbeille_jours || 30} jours. ${feminin ? "Aucune" : "Aucun"} ne sert à un contenu.`
        : `${feminin ? "Elle part" : "Il part"} dans la Corbeille en ligne, gardée ${menage.corbeille_jours || 30} jours. ${feminin ? "Elle" : "Il"} ne sert à aucun contenu.`),
      el("div", { class: "gal-boutons" }, oui, non));
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape" && !oui.disabled) { e.preventDefault(); e.stopPropagation(); non.click(); } });
    zone.replaceChildren(boite);
  };
  if (vue.menageOuvert) ouvert(); else ferme();
  return zone;
}

// ---------- Paramètres ----------
// « environ 6 € ce mois-ci » (moins de 1 € : « moins de 1 € »).
export function phraseCout(eur) {
  if (!Number.isFinite(eur)) return null;
  return eur < 1 ? "moins de 1 € ce mois-ci" : `environ ${Math.round(eur)} € ce mois-ci`;
}
// « 38 Go sur 40 » : ce qui est sur le Mac, et la place qu'on lui laisse.
export function phraseMac(sur, borne) {
  const go = (o) => (o / 1e9).toLocaleString("fr-CH", { maximumFractionDigits: o >= 1e10 ? 0 : 1 });
  return borne && borne >= 1e9 && (sur || 0) >= 1e8 ? `${go(sur || 0)} Go sur ${go(borne)}` : borne ? `${poids(sur || 0)} sur ${poids(borne)}` : poids(sur || 0);
}
