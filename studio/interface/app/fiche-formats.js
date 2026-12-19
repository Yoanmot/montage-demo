// Interface « braise » (studio de Yoan, 19/12/2026) : les briefs de carrousel (chaque slide est une carte) et de vidéo
// YouTube (la vidéo telle qu'on la verra, puis son script).
import { el, icone, annoncer, markdown, pluriel } from "./outils.js";
import { section, script, plans, legende, barre, verifier, validerBrief } from "./fiche.js";
import { fenetre } from "./menu.js";
import { AjoutGalerie } from "./galerie.js";
import { image } from "./accueil.js";

const enCours = (d) => ["en_cours", "en_file"].includes(d.activite);
const riche = (t) => markdown(String(t || "").replace(/__(.+?)__/g, "**$1**"));
// Une ligne seule : « 1. Parler » reste un titre, jamais une liste numérotée.
const ligne = (t) => riche(`\u200b${t}`).replace(/^<p>\u200b|<\/p>$/g, "");
const bloc = (t, cl = "") => (t ? el("div", { class: cl, html: riche(t) }) : null);
const CHAMPS = [["surtitre", "Ligne du haut"], ["titre", "Titre"], ["bandeau", "Bandeau"], ["texte", "Texte"], ["etapes", "Étapes, une par ligne"], ["liste", "Liste, une par ligne"], ["punch", "Phrase courte"], ["closer", "Phrase de fin"], ["chute", "Phrase de fin"], ["action", "Appel à l'action"]];

function choisirPhoto(vue, d, s) {
  const ps = d.photos_slides || {}; const choisie = ps.choisies?.[s.n]?.[0]?.id; const props = (ps.propositions?.[s.n]?.propositions || []).map((x) => x.id);
  const grille = el("div", { class: "po-liste cs-photos" }, el("p", { class: "vide-doux" }, "J'ouvre ta Galerie")); let fermer;
  const ajout = new AjoutGalerie({ api: vue.api, slug: d.slug, slide: s.n, photosSeulement: true, apres: () => { fermer(); vue.afficher(); } });
  const plus = el("button", { class: "bouton", type: "button", onclick: () => ajout.choisir(), html: `${icone("plus")}<span>Depuis ton Mac</span>` });
  fermer = fenetre(`Photo de la slide ${s.n}`, el("div", { class: "cs-choix" }, el("p", { class: "eq-pour" }, s.photo), grille, ajout.racine, el("footer", { class: "boite-pied" }, plus)));
  vue.api.galerie(d.slug).then((g) => { const l = g.fichiers.filter((f) => f.type === "photo").sort((a, b) => props.includes(b.id) - props.includes(a.id) || String(b.ajoute_le).localeCompare(String(a.ajoute_le)));
    grille.replaceChildren(...(l.length ? l.map((f) => el("button", { class: "po-t", type: "button", "aria-pressed": String(f.id === choisie), onclick: async () => { fermer(); await vue.poserPhoto(d, s.n, f.id); } }, f.vignette_url ? el("img", { class: "vig", src: f.vignette_url, alt: "" }) : null, el("span", { class: "po-c", html: icone("coche") }), el("span", { class: "po-b" }, el("strong", {}, f.titre || "Photo")))) : [el("p", { class: "vide-doux" }, "Pas encore de photo dans ta Galerie.")])); })
    .catch((e) => grille.replaceChildren(el("p", { class: "recap-erreur" }, e.message)));
}

function slide(vue, d, s) {
  const b = d.brief; const libre = !enCours(d) && !["programme", "publie", "abandonne"].includes(d.stade); const carte = el("li", { class: `cs-s${s.n === 1 ? " une" : ""}` });
  const voulue = s.photo && !/^aucune\b/i.test(s.photo) ? s.photo : null; const posee = d.photos_slides?.choisies?.[s.n]?.[0];
  // Ce que l'agent dit de la photo proposée ou posée (sa raison, sa note), comme avant.
  const prop = d.photos_slides?.propositions?.[s.n] || { propositions: [], note: null };
  const raison = (posee && prop.propositions.find((x) => x.id === posee.id)?.raison) || (!posee && prop.propositions[0]?.raison) || null;
  const note = [raison, posee?.utilise > 1 ? `Déjà utilisée dans ${pluriel(posee.utilise, "contenu", "contenus")}.` : null, prop.note].filter(Boolean).join(" ");
  const lire = () => {
    carte.classList.remove("edite");
    const liste = (l, cl) => (l?.length ? el("ul", { class: cl }, ...l.map((x) => el("li", { html: ligne(x) }))) : null);
    carte.replaceChildren(...[el("header", {}, el("b", {}, String(s.n)), libre ? el("button", { class: "bouton-icone", type: "button", "aria-label": `Retoucher la slide ${s.n}`, html: icone("crayon"), onclick: editer }) : null),
      bloc(s.surtitre, "cs-petit"), s.titre ? el("h3", { html: ligne(s.titre) }) : null, bloc(s.bandeau, "cs-petit"), bloc(s.texte, "cs-t"), liste(s.etapes, "cs-e"), liste(s.liste, "cs-e"), bloc(s.punch, "cs-fort"), bloc(s.closer, "cs-fort"), bloc(s.chute, "cs-fort"), bloc(s.action, "cs-action"),
      voulue ? el("button", { class: "cs-photo", type: "button", disabled: libre ? null : true, title: voulue, onclick: () => choisirPhoto(vue, d, s) }, posee?.vignette_url ? el("img", { src: posee.vignette_url, alt: "" }) : el("span", { html: icone("photo") }), el("span", {}, posee ? posee.titre || "Photo choisie" : libre ? "Choisir la photo" : "Sans photo")) : null,
      voulue && note ? el("p", { class: "cs-note" }, note) : null].filter(Boolean));
  };
  const editer = () => {
    vue.edition = "slides"; carte.classList.add("edite");
    // Seulement ce que la slide a déjà ; des cartes à deux textes (liste pas simple) se changent dans le chat.
    const zs = CHAMPS.filter(([k]) => ["titre", "texte"].includes(k) || (b.complements && s[k]?.length && (k !== "liste" || s.liste_simple))).map(([k, nom]) => { const v = Array.isArray(s[k]) ? s[k].join("\n") : s[k] || ""; const z = el("textarea", { class: "champ", rows: k === "titre" ? "2" : String(Math.min(8, Math.max(2, v.split("\n").length + Math.floor(v.length / 42)))), "aria-label": `${nom}, slide ${s.n}` }); z.value = v; return { k, v, z, nom }; });
    const fin = () => { vue.edition = null; if (vue.aRecharger) vue.afficher(); else lire(); };
    const ok = el("button", { class: "bouton bouton-plein bouton-petit", type: "button", onclick: async () => {
      const ch = zs.filter((x) => x.z.value !== x.v); if (!ch.length) { fin(); return; } ok.disabled = true;
      const val = (k) => { const x = zs.find((y) => y.k === k); return ["etapes", "liste"].includes(k) ? x.z.value.split("\n").map((l) => l.trim()).filter(Boolean) : x.z.value; };
      try { await vue.api.brief(d.slug, { empreinte: b.empreinte, slides: [{ n: s.n, titre: val("titre"), texte: val("texte"), ...Object.fromEntries(ch.filter((x) => !["titre", "texte"].includes(x.k)).map((x) => [x.k, val(x.k)])) }] }); vue.edition = null; vue.afficher(); } catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; if (e.code === "CHANGE") { vue.edition = null; vue.afficher(); } }
    } }, "Enregistrer");
    carte.replaceChildren(el("header", {}, el("b", {}, String(s.n))), ...zs.map((x) => el("label", {}, x.nom, x.z)), el("div", { class: "bloc-pied" }, ok, el("button", { class: "bouton bouton-discret bouton-petit", type: "button", onclick: fin }, "Annuler")));
    carte.onkeydown = (e) => { if (e.key === "Escape" && vue.edition === "slides") { e.preventDefault(); e.stopPropagation(); fin(); } }; zs[0].z.focus();
  };
  lire(); return carte;
}

export function pageCarrousel(vue, d) {
  const b = d.brief;
  return el("div", {}, d.stade === "script_ecrit" ? validerBrief(vue, d) : d.stade === "valide" ? barre("Prêt à mettre en page", vue.boutonAction("mise_en_page", "Mettre en page", "mise", d)) : null,
    d.stade === "valide" ? vue.enLot(d, "mise_en_page") : null, enCours(d) ? vue.etape("<strong>Je travaille sur ce texte</strong>", null, { cours: true }) : null, verifier(b),
    el("div", { class: "br" }, el("ol", { class: "cs", "aria-label": "Les slides, dans l'ordre" }, ...b.slides.map((s) => slide(vue, d, s))), el("div", { class: "br-d cs-d" }, legende(vue, d))));
}

export function pageYoutube(vue, d) {
  const b = d.brief; const s = vue.studio; const v = d.miniature?.versions?.find((x) => x.courante) || d.miniature?.versions?.at(-1); const compte = s.config.compte || s.config.prenom;
  const titre = section(vue, d, "titre_youtube", "Titre", b.titre_youtube, el("h2", { class: `yt-titre${b.titre_youtube ? "" : " vide"}` }, b.titre_youtube || "Pas encore de titre"), { lignes: 2, classe: "yt-s" });
  const desc = section(vue, d, "description_youtube", "Description", b.description_youtube, el("div", { class: "yt-desc", html: b.description_youtube ? markdown(b.description_youtube) : "<p>Pas encore de description</p>" }), { lignes: 9, classe: "yt-s" });
  return el("div", {}, d.stade === "script_ecrit" ? validerBrief(vue, d) : null, verifier(b),
    el("div", { class: "yt" }, el("div", {}, el("button", { class: "yt-mini", type: "button", disabled: (d.fichiers || []).includes("miniature") ? null : true, "aria-label": "Ouvrir la miniature", onclick: () => s.selectionner({ genre: "dossier", cle: d.slug, fichier: "miniature" }) }, v?.url ? el("img", { src: v.url, alt: "" }) : image(d)), el("p", { class: "lg-c" }, el("i", {}, (s.config.prenom || "Y")[0]), compte)), el("div", {}, titre, desc)),
    b.sans_brief || !b.texte ? null : script(vue, d), plans(vue, d));
}
