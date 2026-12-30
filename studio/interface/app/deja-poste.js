// Posté depuis l'appli Instagram (29/12/2026, contrat section 12.7) : les mêmes boutons dans les deux interfaces, partout
// où le studio propose de poster un contenu prêt (son dossier, « Prêts à poster » de Poster, le choix « Tu postes quoi ? »).
//   boutonDejaPoste(vue, c)   « Je l'ai déjà posté », confirmé en un second clic (rien ne part, il compte comme publié)
//   questionAppli(vue, d)     « C'est lequel ? » : un post de l'appli ressemble à ce contenu et à un autre
//   annulerAppli(vue, d)      « Pas encore posté » : tant qu'aucun lien n'est rattaché
// Pendant une confirmation, la vue ne se redessine pas (vue.edition), et rien ne bouge sous le doigt.
// Classes préfixées « dp- » : aucune n'est partagée avec le reste de l'interface.
import { el, annoncer, dateCourte } from "./outils.js";

const TYPES = ["reel", "carrousel"];
export const peutDejaPoste = (c) => Boolean(c?.slug) && TYPES.includes(c.format) && ["monte", "mis_en_page"].includes(c.stade) && c.envoi?.etat !== "en_cours";

// La vue reprend son état d'avant la confirmation (« poster » quand la fenêtre de Poster est ouverte), puis se redessine.
function fin(vue, avant = null) {
  if (vue.edition === "deja_poste") vue.edition = avant;
  vue.aRecharger = false;
  vue.afficher?.();
}

async function agir(vue, b, enCours, appel, avant = null) {
  const t = b.textContent;
  b.disabled = true; b.textContent = enCours;
  try {
    const r = await appel();
    annoncer(r.message);
    fin(vue, avant);
  } catch (e) {
    annoncer(e.message, "erreur");
    b.disabled = false; b.textContent = t;
  }
}

// Le bouton et sa confirmation. options.petit : la forme courte (une carte de Poster).
export function boutonDejaPoste(vue, c, { petit = false } = {}) {
  const zone = el("div", { class: `dp-zone${petit ? " dp-petit" : ""}`, dataset: { slug: c.slug } });
  const b = el("button", { class: `bouton bouton-discret${petit ? " bouton-petit" : ""} dp-bouton`, type: "button" }, "Je l'ai déjà posté");
  let avant = null;
  const fermer = () => {
    if (vue.edition === "deja_poste") vue.edition = avant;
    zone.replaceChildren(b);
    if (vue.aRecharger) { vue.aRecharger = false; vue.afficher?.(); }
  };
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    avant = vue.edition === "deja_poste" ? avant : vue.edition || null;
    vue.edition = "deja_poste";
    const oui = el("button", { class: "bouton bouton-plein bouton-petit dp-oui", type: "button" }, "Oui, je l'ai posté");
    const non = el("button", { class: "bouton bouton-discret bouton-petit dp-non", type: "button" }, "Annuler");
    oui.addEventListener("click", (ev) => { ev.stopPropagation(); agir(vue, oui, "Je le note…", () => vue.api.dejaPoste(c.slug), avant); });
    non.addEventListener("click", (ev) => { ev.stopPropagation(); fermer(); b.focus(); });
    zone.replaceChildren(el("p", { class: "dp-phrase" }, `Tu l'as posté toi-même sur Instagram ? Il compte alors comme publié, et je retrouve son lien tout seul.`),
      el("div", { class: "dp-boutons" }, oui, non));
    // Le focus ne fait pas défiler la colonne (WebKit la sautait de 440 px à 500 px de large) : la confirmation se montre au
    // plus près, seulement si elle dépasse de l'écran.
    oui.focus({ preventScroll: true });
    zone.scrollIntoView?.({ block: "nearest" });
  });
  zone.append(b);
  return zone;
}

// « C'est lequel ? » : un post fait depuis l'appli ressemble à ce contenu et à un autre ; le client choisit.
export function questionAppli(vue, d) {
  const q = d.deja_poste_question || [];
  if (!q.length) return null;
  const titre = (slug) => vue.studio?.cartes?.get(slug)?.titre || "un autre contenu";
  return el("div", { class: "dp-questions" }, ...q.map((x) => {
    const oui = el("button", { class: "bouton bouton-plein bouton-petit dp-oui", type: "button" }, "C'est celui-ci");
    oui.addEventListener("click", () => agir(vue, oui, "Je le note…", () => vue.api.dejaPoste(d.slug, x.post)));
    const voir = x.lien ? el("a", { class: "bouton bouton-petit", href: x.lien, target: "_blank", rel: "noopener" }, "Voir le post") : null;
    const jour = x.le ? dateCourte(String(x.le).slice(0, 10)) : "";
    return el("div", { class: "dp-question" },
      el("p", {}, el("strong", {}, "C'est lequel ?"), ` Ton post Instagram${jour ? ` du ${jour}` : ""} ressemble à ce contenu et à « ${x.autres.map(titre).join(" », « ")} ».`),
      x.extrait ? el("p", { class: "dp-extrait" }, `« ${x.extrait} »`) : null,
      el("div", { class: "dp-boutons" }, oui, voir));
  }));
}

// « Pas encore posté » : retour à « prêt à poster », tant que son lien n'est pas rattaché.
export function annulerAppli(vue, d) {
  if (!d.publication?.annulable) return null;
  const b = el("button", { class: "bouton bouton-discret bouton-petit dp-annuler", type: "button" }, "Pas encore posté");
  b.addEventListener("click", () => agir(vue, b, "Je le remets…", () => vue.api.annulerDejaPoste(d.slug)));
  return b;
}
