// Interface « braise » (studio de Yoan, 19/12/2026) : les ressources gratuites. Le titre et le mot à commenter sur la
// carte, la page elle-même seulement quand on ouvre la carte ; la fiche garde tout ce que faisait la page d'avant
// (l'erreur et sa relance, le mot et le message, les contenus et posts reliés, relier, supprimer).
import { el, icone, annoncer, pluriel } from "./outils.js";
import { image, marqueFormat } from "./accueil.js";
const etat = (r) => (r.etat === "en_ligne" ? null : r.etat === "mise_a_jour" ? "mise en ligne" : ["erreur", "injoignable"].includes(r.etat) ? "en erreur" : "en préparation");
const mot = (r) => el("span", { class: `rs-mot${r.mot ? "" : " vide"}` }, r.mot || "sans mot");

export async function vueRessources(vue, jeton, id) {
  const s = vue.studio; let l; try { l = vue.noterEtatsRessources((await vue.api.ressources()).ressources || []); } catch (e) { return el("article", { class: "vue" }, el("h1", { class: "vue-titre" }, "Ressources"), el("p", { class: "recap-erreur" }, e.message)); }
  if (jeton !== vue.jeton) return null;
  const r = id && l.find((x) => x.slug === id); if (r) return fiche(vue, r, jeton, l);
  if (id) return el("article", { class: "vue" }, el("header", { class: "page-tete" }, el("h1", { class: "vue-titre" }, "Ressources")), el("p", { class: "vide-doux" }, "Je ne trouve plus cette ressource."));
  if (l.some((x) => x.etat === "mise_a_jour")) vue.relireRessources(jeton);
  const rang = (x) => (x.etat === "en_ligne" ? 0 : 1);
  return el("article", { class: "vue" }, el("header", { class: "page-tete" }, el("h1", { class: "vue-titre" }, "Ressources")),
    l.length ? el("div", { class: "rs" }, ...[...l].sort((a, b) => rang(a) - rang(b)).map((x) => { const n = (x.posts || []).length; const e = etat(x);
      return el("button", { class: `rs-c${e ? " attente" : ""}`, type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "ressources", id: x.slug }) }, el("strong", {}, x.titre), el("span", { class: "rs-bas" }, mot(x), el("span", {}, e || (n ? pluriel(n, "post", "posts") : "")))); }))
      : el("p", { class: "vide-doux" }, "Pas encore de ressource."));
}

function fiche(vue, r, jeton, liste) {
  const s = vue.studio;
  const copier = el("button", { class: "bouton", type: "button", onclick: async () => { await navigator.clipboard?.writeText(r.lien).catch(() => {}); annoncer("Lien copié."); }, html: `${icone("copier")}<span>Copier le lien</span>` });
  const ouvrir = el("button", { class: "bouton bouton-plein", type: "button", onclick: () => vue.api.ouvrirLien(r.lien).then(() => annoncer("C'est ouvert dans ton navigateur."), (x) => annoncer(x.message, "erreur")), html: `${icone("lien")}<span>Ouvrir la page</span>` });
  const e = etat(r); const enLigne = ["en_ligne", "mise_a_jour", "erreur", "injoignable"].includes(r.etat) && r.lien;
  // Le reste de la page d'avant, sauf le lien déjà en tête quand la page répond : l'erreur et son détail restent.
  const blocs = vue.corpsRessource(r, jeton, liste).filter((b, i) => !(i === 0 && b.classList?.contains("res-tete") && r.etat === "en_ligne"));
  if (r.etat === "mise_a_jour") vue.relireRessources(jeton);
  return el("article", { class: "vue rsf" }, el("button", { class: "bouton bouton-discret bouton-petit rsf-retour", type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "ressources" }), html: `${icone("gauche")}<span>Ressources</span>` }),
    el("div", { class: "rsf-g" }, el("div", { class: "rsf-page" }, r.vignette_url ? el("img", { src: r.vignette_url, alt: `La page « ${r.titre} »` }) : el("span", { class: "vig-vide", html: icone("cadeau") })),
      el("div", { class: "rsf-col" }, el("h1", { class: "vue-titre" }, r.titre), el("div", { class: "rsf-l" }, mot(r), e ? el("span", { class: "rsf-e" }, e) : null), enLigne ? el("div", { class: "rsf-l" }, ouvrir, copier) : null,
        ...blocs)));
}
