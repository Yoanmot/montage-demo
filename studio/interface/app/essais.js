// Le test d'accroches dans l'interface (studio de Yoan, 19/12/2026) : les vidéos d'essai finales à regarder, le test
// programmé, ses relevés et son verdict (onglet du contenu), la ligne du test dans la page « Poster » et le choix
// « Reel d'essai en N versions » / « Une seule version » du récapitulatif.
// Pour Yoan (22/12/2026), le nom « test d'accroches » disparaît de l'écran : un contenu testé est un « reel d'essai », ses
// V1 à V5 sont ses « versions ». Les noms internes (test_accroches, essais, classes ta-) restent.
// Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (lot D). Styles dans poster.css (« ta- »).
// Tout ce qui est montré se déduit de ce que le serveur lit dans les fichiers (CarteDetail.test_accroches, ou le
// résumé de la carte) : rien n'est retenu ici.
import { el, icone, pluriel, annoncer } from "./outils.js";
import { estQuand, heuresDuTest, erreurQuandEssai, joursDesEssais } from "./essais-heures.js";
import { vignetteVideo } from "./vignette-video.js";

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const ETAPES = [["programme", "Programmé"], ["en_test", "En test"], ["resultat", "Résultat prêt"], ["gagnante_postee", "Gagnante postée"]];

export function jourLisible(j) {
  const d = new Date(`${j}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? "" : `${JOURS[d.getUTCDay()]} ${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}
const jourCourt = (j) => { const d = new Date(`${j}T12:00:00Z`); return Number.isNaN(d.getTime()) ? "" : `${JOURS[d.getUTCDay()]} ${d.getUTCDate()}`; };
export const heure = (h) => { const [a, b] = String(h || "").split(":"); return `${Number(a)} h${b && b !== "00" ? ` ${b}` : ""}`; };
const plus1 = (j) => { const d = new Date(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const V = (id) => `V${String(id).slice(1)}`;
const pc = (x) => `${String(Math.round(x * 10) / 10).replace(".", ",")} %`;

// « 9 h, 11 h et 13 h »
export function heuresListe(hs) {
  const t = hs.map(heure);
  return t.length > 1 ? `${t.slice(0, -1).join(", ")} et ${t[t.length - 1]}` : t[0] || "";
}
// Les jours des essais : « lundi 21 décembre », ou « du lundi 21 au mardi 22 décembre » quand ils s'étalent.
export function joursEssaisTexte(quands) {
  const js = joursDesEssais(quands);
  if (!js.length) return "";
  if (js.length === 1) return jourLisible(js[0]);
  const a = js[0], b = js[js.length - 1];
  return `du ${a.slice(0, 7) === b.slice(0, 7) ? jourCourt(a) : jourLisible(a)} au ${jourLisible(b)}`;
}

// « 5 versions lundi 21 décembre, 9 h, 11 h, 13 h, 15 h et 17 h » ; étalées sur plusieurs jours : « 3 versions du lundi 21
// au mercredi 23 décembre ». Les heures viennent des essais eux-mêmes (22/12/2026), sinon du réglage.
export function resumeEssais(t) {
  const qs = (t.versions || []).map((v) => v.quand).filter(estQuand).sort();
  const hs = t.horaires || t.reglage?.horaires || [];
  const n = t.n || t.versions?.length || hs.length;
  if (qs.length) {
    const js = joursDesEssais(qs);
    return js.length === 1 ? `${pluriel(n, "version", "versions")} ${jourLisible(js[0])}, ${heuresListe(qs.map((q) => q.slice(11)))}` : `${pluriel(n, "version", "versions")} ${joursEssaisTexte(qs)}`;
  }
  return `${pluriel(n, "version", "versions")}${t.jour ? ` ${jourLisible(t.jour)}` : ""}${hs.length ? `, ${heure(hs[0])} à ${heure(hs[hs.length - 1])}` : ""}`;
}
// Le verdict prévu, lisible : « mardi 22 décembre à 17 h 30 ».
const verdictLisible = (t) => {
  const v = String(t.verdict_prevu || "");
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v) ? `${jourLisible(v.slice(0, 10))} à ${heure(v.slice(11))}` : `${jourLisible(plus1(t.jour))} à ${heure(t.reglage?.verdict || "17:30")}`;
};


function etapes(etape) {
  const i = ETAPES.findIndex(([k]) => k === etape);
  return el("ol", { class: "ta-etapes", "aria-label": "Où en est le reel d'essai" },
    ...ETAPES.map(([k, nom], j) => el("li", { class: j < i ? "ta-fait" : j === i ? "ta-ici" : "", "aria-current": j === i ? "step" : null }, nom)));
}

// Les versions d'un reel d'essai, pour les mini-barres et les rangées : « attente » (pas encore partie), « parti » (partie,
// pas encore de chiffre), « chiffre » (la part qui reste est là), « retire » (annulée ou pas partie). `part` : la part qui
// reste rapportée à la meilleure (0 à 1) ; `tete` : la meneuse (la gagnante du verdict, sinon la meilleure part).
export function etatsVersions(t) {
  const vs = t?.versions || [];
  const nums = vs.filter((v) => typeof v.reste === "number");
  const max = Math.max(0, ...nums.map((v) => v.reste));
  const meneuse = t?.verdict?.gagnante || (nums.length && max > 0 ? nums.find((v) => v.reste === max).id : null);
  return vs.map((v) => {
    const etat = typeof v.reste === "number" ? "chiffre" : v.statut === "publié" ? "parti" : ["failed", "annulé"].includes(v.statut) ? "retire" : "attente";
    return { id: v.id, etat, part: etat === "chiffre" ? (max > 0 ? v.reste / max : 0) : null, tete: meneuse === v.id && etat !== "retire" };
  });
}

// Les mini-barres : un petit trait par version (vide : pas encore partie ; plein discret : partie ; avec les chiffres, sa
// hauteur dit la part qui reste, la meneuse en ambre). `ids` : seulement ces versions (le bloc d'un jour au calendrier).
export function miniBarres(t, ids = null) {
  const garder = ids ? new Set(ids) : null;
  return el("span", { class: "ta-mini", "aria-hidden": "true" }, ...etatsVersions(t).filter((x) => !garder || garder.has(x.id)).map((x) =>
    el("i", { class: `ta-mb ta-mb-${x.etat}${x.tete ? " ta-mb-tete" : ""}`, dataset: { version: x.id },
      style: x.etat === "chiffre" ? `--p:${Math.max(0.12, Math.round(x.part * 100) / 100)}` : null })));
}

// L'étiquette d'état courte d'une ligne : « Programmé », « En test, 2 sur 3 », « Résultat prêt », « Gagnante postée ».
export function etatCourt(t) {
  if (t.etape === "en_test") return `En test, ${t.partis || 0} sur ${t.vivants || t.versions?.length || 0}`;
  return ETAPES.find(([k]) => k === t.etape)?.[1] || "";
}
// « Verdict mer. 19 h 30 » tant que le verdict n'est pas tombé ; ensuite, la version gagnante.
const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
export function verdictCourt(t) {
  if (["resultat", "gagnante_postee"].includes(t.etape) && t.verdict?.gagnante) {
    return t.etape === "gagnante_postee" ? `${V(t.verdict.gagnante)} repartie en reel normal` : `${V(t.verdict.gagnante)} ${t.verdict.net ? "gagne" : "en tête"}`;
  }
  const v = String(t.verdict_prevu || "");
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)) return "";
  const d = new Date(`${v.slice(0, 10)}T12:00:00Z`);
  return `Verdict ${JOURS_COURTS[d.getUTCDay()]} ${heure(v.slice(11))}`;
}

// Une rangée par version : son accroche, son état ; sa barre (part qui reste) seulement quand des chiffres sont arrivés
// (22/12/2026 : des barres vides n'apprenaient rien, l'heure de départ suffit).
function rangees(t) {
  const etats = new Map(etatsVersions(t).map((x) => [x.id, x]));
  const chiffres = t.versions.some((v) => typeof v.reste === "number");
  const g = t.verdict?.gagnante;
  const plusieursJours = joursDesEssais(t.versions.map((v) => v.quand)).length > 1;
  return el("ul", { class: `ta-rangees${chiffres ? "" : " ta-sans-chiffres"}` }, ...t.versions.map((v) => {
    const gagne = g === v.id;
    const etat = typeof v.reste === "number" ? `${pc(v.reste)} restent`
      : v.statut === "publié" ? "partie, chiffres à 24 h"
        : v.statut === "programmé" ? `part ${plusieursJours ? `${jourCourt(String(v.quand).slice(0, 10))} ` : ""}à ${heure(String(v.quand || "").slice(11))}`
          : v.statut === "failed" ? "pas partie" : v.statut === "annulé" ? "annulée" : "";
    const x = etats.get(v.id);
    return el("li", { class: `ta-rangee${gagne ? " ta-gagne" : ""}` },
      el("span", { class: "ta-v" }, V(v.id)),
      el("span", { class: "ta-texte" }, gagne ? el("strong", { class: "ta-marque" }, t.verdict.net ? "gagne" : "en tête") : null, `« ${v.texte || ""} »`),
      chiffres ? el("span", { class: "ta-barre", "aria-hidden": "true" }, x?.etat === "chiffre" ? el("i", { style: `width:${Math.max(3, x.part * 100)}%` }) : null) : null,
      el("span", { class: "ta-chiffre" }, etat));
  }));
}

// Ce qui dit l'étape en une phrase, sous le titre.
function sousTitre(t) {
  if (t.etape === "programme") return `${resumeEssais(t)}. Verdict ${verdictLisible(t)}.`;
  if (t.etape === "en_test") return `En test : ${t.partis} ${t.partis > 1 ? "versions parties" : "version partie"} sur ${t.vivants || t.versions.length}. Verdict ${verdictLisible(t)}.`;
  if (t.etape === "resultat") return `Reel d'essai du ${jourLisible(t.jour)} : le résultat est prêt.`;
  if (t.etape === "gagnante_postee") return `Reel d'essai du ${jourLisible(t.jour)} : la ${V(t.verdict?.gagnante || "v1")} est repartie en reel normal.`;
  return "";
}

// Le bouton « Programmer la V3 en reel normal » : allumé quand sa vidéo est faite et à jour (ouverte ou pas). Verdict
// demandé avant l'heure prévue (24/12/2026) : « Poster la V3 en reel normal », le récapitulatif réglé sur tout de suite.
function boutonGagnante(t, programmer) {
  if (t.etape !== "resultat" || !t.verdict) return null;
  const b = el("button", { class: "bouton bouton-accent", type: "button", disabled: t.gagnante_prete ? null : true },
    el("span", { html: icone("envoi") }), `${t.gagnante_maintenant ? "Poster" : "Programmer"} la ${V(t.verdict.gagnante)} en reel normal`);
  if (programmer) b.addEventListener("click", () => programmer());
  const raison = t.gagnante_prete ? null : `La vidéo de la ${V(t.verdict.gagnante)} en reel normal se fabrique encore.`;
  return el("div", { class: "ta-actions" }, b, raison ? el("p", { class: "ta-raison doux" }, raison) : null);
}

// « Voir les résultats maintenant » (24/12/2026, « c'est moi qui gère le timing ») : dès que toutes les versions sont
// parties, sans attendre le verdict automatique, dont l'heure reste dite dessous. Au résultat, « Relire les chiffres »
// tant que la gagnante n'est pas programmée. Pendant la lecture, le bouton le dit ; une erreur s'affiche dessous.
export const TEXTE_RESULTATS = { voir: "Voir les résultats maintenant", relire: "Relire les chiffres", lecture: "Je lis les chiffres sur Instagram" };
function boutonResultats(t, lire) {
  if (!t.resultats_possibles || !lire || !["programme", "en_test", "resultat"].includes(t.etape)) return null;
  const relire = t.etape === "resultat";
  const texte = relire ? TEXTE_RESULTATS.relire : TEXTE_RESULTATS.voir;
  const b = el("button", { class: relire ? "bouton bouton-discret bouton-petit ta-resultats" : "bouton bouton-accent ta-resultats", type: "button" },
    el("span", { html: icone("synchro") }), el("span", { class: "ta-resultats-texte" }, texte));
  const erreur = el("p", { class: "ta-erreur", role: "alert", hidden: true });
  b.addEventListener("click", async () => {
    b.disabled = true; b.setAttribute("aria-busy", "true"); b.classList.add("ta-lit");
    b.querySelector(".ta-resultats-texte").textContent = TEXTE_RESULTATS.lecture;
    erreur.hidden = true;
    try {
      const r = await lire();
      if (r?.message) annoncer(r.message);
    } catch (e) {
      erreur.textContent = e?.message || "Je n'ai pas pu lire les chiffres. Réessaie dans un moment.";
      erreur.hidden = false;
    } finally {
      if (b.isConnected) {
        b.disabled = false; b.removeAttribute("aria-busy"); b.classList.remove("ta-lit");
        b.querySelector(".ta-resultats-texte").textContent = texte;
      }
    }
  });
  const sous = relire ? null : el("p", { class: "ta-raison doux" }, `Toutes tes versions sont parties. Sinon, le verdict tombe tout seul ${verdictLisible(t)}.`);
  return el("div", { class: `ta-actions ta-actions-resultats${relire ? " ta-relire" : ""}` }, b, sous, erreur);
}

function boutonAnnuler(t, annuler) {
  if (!t.peut_annuler || !annuler) return null;
  const b = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Annuler le reel d'essai");
  b.addEventListener("click", async () => {
    b.disabled = true; b.textContent = "J'annule";
    try { await annuler(); } catch { b.disabled = false; b.textContent = "Annuler le reel d'essai"; }
  });
  return b;
}

// Sur quel chiffre le verdict s'appuie (contrat, section 1).
const CRITERES = { reste: "la part des gens qui restent après les 3 premières secondes", temps: "le temps de visionnage moyen",
  ps: "les partages et enregistrements pour 1000 vues", vues: "faute de mieux, le nombre de vues" };

// Le corps commun d'un reel d'essai (ligne dépliée de Poster et dossier du contenu).
// La note sous la phrase du verdict : sur quel chiffre il s'appuie, et quand il a été relevé (vers 24 h, ou à la demande
// de Yoan : l'âge exact est dans la phrase).
function noteVerdict(t) {
  const s = t.versions.length > 1 ? "s" : "";
  const quand = t.verdict.a_la_demande ? `relevé${s} quand tu l'as demandé${t.verdict.tot ? ", avant les 24 h prévues" : ""}` : `relevé${s} vers 24 h après chaque version`;
  return `${t.verdict.net ? "" : "C'est une indication, pas une preuve : tu choisis. "}Chiffre utilisé : ${CRITERES[t.verdict.critere] || CRITERES.reste}, ${quand}.`;
}

// Les versions finissent par « Commente MOT » (26/12/2026) mais le mot n'est pas branché sur toutes : la phrase, et le bouton
// qui le branche sur chaque version déjà programmée (une fois la ressource en ligne).
function blocMot(t, brancher) {
  const m = t.mot;
  if (!m || m.branche) return null;
  const sortie = el("p", { class: "ta-raison doux", role: "status" });
  const b = m.ressource && brancher ? el("button", { class: "bouton bouton-accent bouton-petit", type: "button" }, `Brancher ${m.mot}`) : null;
  b?.addEventListener("click", async () => {
    b.disabled = true; b.textContent = "Je branche le mot";
    // La ligne se redessine dès que le mot est branché (elle n'en parle plus) : la réponse part aussi en annonce.
    try { const r = await brancher(m.ressource); sortie.textContent = r?.message || ""; b.remove(); if (r?.message) annoncer(r.message); }
    catch (e) { sortie.textContent = e?.message || "Je n'ai pas pu brancher le mot. Réessaie dans un moment."; b.disabled = false; b.textContent = `Brancher ${m.mot}`; }
  });
  return el("div", { class: "ta-actions ta-mot" },
    el("p", { class: "ta-mot-texte" }, `Tes versions finissent par « Commente ${m.mot} », mais le mot n'est pas encore branché : ceux qui commentent ne reçoivent rien.`),
    m.ressource && m.message ? el("p", { class: "ta-mot-message" }, el("span", { class: "doux" }, "Ce qu'ils recevront : "), m.message) : null,
    m.ressource && m.a_valider ? el("p", { class: "ta-raison doux" }, "Brancher le mot valide aussi ce message.") : null,
    m.ressource ? b : el("p", { class: "ta-raison doux" }, "Demande la ressource gratuite à ton head of content : dès qu'elle est en ligne, tu la branches ici."),
    sortie);
}

function corpsTest(t, { programmer, annuler, ouvrir, resultats, brancher } = {}) {
  const ouvrirB = ouvrir ? el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Ouvrir le dossier") : null;
  ouvrirB?.addEventListener("click", () => ouvrir());
  return [
    el("header", { class: "ta-tete" },
      el("div", {}, el("p", { class: "ta-sous" }, sousTitre(t))),
      el("div", { class: "ta-tete-boutons" }, boutonAnnuler(t, annuler), ouvrirB)),
    etapes(t.etape),
    blocMot(t, brancher),
    rangees(t),
    t.verdict ? el("p", { class: `ta-phrase${t.verdict.net ? "" : " ta-faible"}` }, t.verdict.phrase) : null,
    t.verdict ? el("p", { class: "ta-note doux" }, noteVerdict(t)) : null,
    t.etape === "resultat" ? null : boutonResultats(t, resultats),
    boutonGagnante(t, programmer),
    t.etape === "resultat" ? boutonResultats(t, resultats) : null,
  ];
}

// Où le récapitulatif de la gagnante s'ouvre : « maintenant » quand le verdict a été demandé avant l'heure prévue
// (24/12/2026), sinon l'heure proposée de la gagnante.
export const quandGagnante = (t) => (t?.gagnante_maintenant ? "maintenant" : t?.gagnante_quand);

// Les étapes qui ont leur ligne dans « Poster ».
export const ETAPES_LIGNE = ["programme", "en_test", "resultat", "gagnante_postee"];

// Page « Poster » (22/12/2026) : un reel d'essai = une ligne repliée (titre, nombre de versions, mini-barres, état court,
// verdict, chevron) ; un clic la déplie avec le détail (étapes, versions, Annuler, Ouvrir le dossier). Le détail est
// toujours dans la page (caché) : déplier ne remplace rien, le défilement ne saute pas. Rend null hors des étapes suivies.
// e : la carte (résumé test_accroches) ; actions : { programmer(slug, quand), annuler(slug), ouvrir(slug), resultats(slug) } ;
// ouvert : déplié au dessin ; basculer(slug, ouvrir) : appelé au clic (la page garde l'état et referme les autres).
export function ligneReelEssai(e, actions = {}, { ouvert = false, basculer } = {}) {
  const t = e?.test_accroches;
  if (!t || !ETAPES_LIGNE.includes(t.etape)) return null;
  const id = `ta-detail-${e.slug}`;
  const n = t.versions?.length || t.n || 0;
  const corps = corpsTest(t, {
    programmer: actions.programmer ? () => actions.programmer(e.slug, quandGagnante(t)) : null,
    annuler: actions.annuler ? () => actions.annuler(e.slug) : null,
    resultats: actions.resultats ? () => actions.resultats(e.slug) : null,
    brancher: actions.brancher ? (r) => actions.brancher(e.slug, r) : null,
    ouvrir: actions.ouvrir ? () => actions.ouvrir(e.slug) : null });
  const verdict = verdictCourt(t);
  const tete = el("button", { class: "ta-ligne-tete", type: "button", "aria-expanded": String(Boolean(ouvert)), "aria-controls": id },
    el("span", { class: "ta-l-titre", title: e.titre }, `« ${e.titre} »`),
    el("span", { class: "ta-l-n" }, pluriel(n, "version", "versions")),
    miniBarres(t),
    el("span", { class: `ta-l-etat ta-l-${t.etape}` }, etatCourt(t)),
    el("span", { class: "ta-l-verdict" }, verdict),
    el("span", { class: "ta-chevron", html: icone("bas") }));
  const detail = el("div", { class: "ta-detail", id, role: "region", "aria-label": `Reel d'essai, ${e.titre}`, hidden: ouvert ? null : true }, ...corps);
  tete.addEventListener("click", () => basculer?.(e.slug, tete.getAttribute("aria-expanded") !== "true"));
  return el("div", { class: `ta-ligne ta-${t.etape}${ouvert ? " ta-ouverte" : ""}`, dataset: { slug: e.slug } }, tete, detail);
}

// Ouvre une ligne (ou les replie toutes, slug null) sans rien redessiner : une seule ouverte à la fois.
export function deplierLigne(zone, slug) {
  for (const l of zone?.querySelectorAll?.(".ta-ligne") || []) {
    const oui = l.dataset.slug === slug;
    l.classList.toggle("ta-ouverte", oui);
    l.querySelector(".ta-ligne-tete")?.setAttribute("aria-expanded", String(oui));
    const d = l.querySelector(".ta-detail");
    if (d) d.hidden = !oui;
  }
}

// Une vidéo finale (essai ou normale) : la lecture qui démarre la coche « vue » (une fois par empreinte, côté serveur).
function lecteur(v, studio, slug, legende) {
  const vid = el("video", { class: "ta-video", src: v.video_url, controls: true, preload: "metadata", playsinline: true });
  const vue = el("span", { class: `ta-vue${v.ouverte ? " ta-vue-oui" : ""}` }, v.ouverte ? [el("span", { html: icone("coche") }), "vue"] : "pas encore vue");
  vid.addEventListener("play", () => {
    if (v.ouverte) return;
    v.ouverte = true;
    vue.className = "ta-vue ta-vue-oui"; vue.replaceChildren(el("span", { html: icone("coche") }), "vue");
    studio?.api?.essaisVue?.(slug, v.id).catch(() => {});
  }, { once: true });
  return el("figure", { class: "ta-fig" }, vid, el("figcaption", {}, el("span", { class: "ta-fig-tete" }, el("strong", {}, legende), vue),
    v.texte ? el("span", { class: "ta-fig-texte" }, `« ${v.texte} »`) : null));
}

// Onglet Montage du contenu : remplit `zone` (un div vide, posé seulement quand d.versions ou d.test_accroches existe).
// studio : l'appli (api, config, selectionner...).
export function monterEssais(zone, d, studio) {
  const t = d?.test_accroches;
  if (!t) return;
  const versPoster = () => studio.selectionner({ genre: "transverse", quoi: "publier", vers: d.slug });
  // Prêt : les vidéos d'essai faites et à jour. « Programmer » est allumé tout de suite, vues ou pas (22/12/2026) ; ce qui
  // est vu reste une information (« vue » sous chaque vidéo, « N sur M vues »).
  if (t.etape === "pret") {
    const ouvertes = t.versions.filter((v) => v.ouverte).length;
    const b = el("button", { class: "bouton bouton-accent", type: "button" },
      el("span", { html: icone("envoi") }), "Programmer le reel d'essai");
    b.addEventListener("click", versPoster);
    zone.replaceChildren(el("section", { class: "ta-zone" },
      el("h3", { class: "ta-titre" }, "Tes vidéos d'essai, telles qu'elles partiront"),
      el("p", { class: "ta-sous" }, `${ouvertes} sur ${t.versions.length} vues.`),
      el("div", { class: "ta-videos" }, ...t.versions.map((v) => lecteur(v, studio, d.slug, V(v.id)))),
      el("div", { class: "ta-actions" }, b)));
    return;
  }
  if (!["programme", "en_test", "resultat", "gagnante_postee"].includes(t.etape)) return;
  const annuler = async () => { const r = await studio.api.essaisAnnuler(d.slug); annoncer(r.message); };
  // « Programmer la V3 en reel normal » : le récapitulatif pré-rempli à l'heure de la gagnante (TJ du 19/12/2026 : depuis
  // le dossier, il s'ouvrait à l'heure habituelle).
  const corps = corpsTest(t, { programmer: () => studio.selectionner({ genre: "transverse", quoi: "publier", vers: d.slug, vers_quand: quandGagnante(t) }), annuler,
    resultats: () => studio.api.essaisResultats(d.slug), brancher: (r) => studio.api.relierPosts(d.slug, r) });
  // Résultat : la vidéo de la gagnante en reel normal, à regarder si Yoan le veut.
  if (t.etape === "resultat" && t.normale?.video_url) {
    corps.splice(corps.length - 1, 0, el("div", { class: "ta-videos ta-videos-une" },
      lecteur({ ...t.normale, id: t.normale.version, texte: t.versions.find((v) => v.id === t.verdict?.gagnante)?.texte }, studio, d.slug,
        `${V(t.verdict.gagnante)} en reel normal`)));
  }
  zone.replaceChildren(t.etape === "gagnante_postee"
    ? el("details", { class: "ta-zone ta-repliee" }, el("summary", {}, `Reel d'essai : la ${V(t.verdict?.gagnante || "v1")} a gagné`), ...corps)
    : el("section", { class: "ta-zone" }, ...corps));
}

// ---------- Le choix du récapitulatif (programmer.js) ----------

// e.test : { possible, raison, choix, jour, horaires, verdict, versions: [ { id, accroche_texte, quand, legende,
// video_url } ] }. Rend { noeud, mode(), valeur(), majVerdict } ; au changement, auChangement(). Les légendes se
// retouchent ici ; une légende fausse bloque le bouton (ctx.erreurs), en mode test seulement.
const LIEN = /(https?:\/\/|www\.)\S+/i;
const COMMENTE = /\b(?:comment(?:e|ez))\s*(?:le mot\s*)?[«"“]?\s*[A-ZÀ-Ý]{2,}/i;
export function erreurLegende(t) {
  const x = String(t ?? "").trim();
  if (!x) return "Chaque version a besoin de sa légende.";
  if (x.includes(String.fromCharCode(0x2014))) return "Enlève le tiret long.";
  if (Array.from(x).length > 2200) return "Trop longue : 2200 caractères au plus.";
  if (COMMENTE.test(x) || LIEN.test(x)) return "Une version d'essai ne montre ni mot en commentaire ni lien : elle ne touche que des gens qui ne te suivent pas.";
  return null;
}

let numero = 0;
// Le premier essai d'un reel en mode test (« AAAA-MM-JJ HH:MM ») : là où la grille de Poster le montre pendant le réglage.
export function premierQuandTest(e, etat) {
  const qs = (e.test?.versions || []).map((v) => etat?.quands?.[v.id] || v.quand).filter(estQuand).sort();
  return qs[0] || `${etat?.jour || e.test?.jour} ${e.test?.horaires?.[0] || "09:00"}`;
}
// Les jours de ses essais, lisibles (« lundi 22 décembre », « du lundi 22 au mardi 23 décembre »).
export function joursTestTexte(e, etat) {
  return joursEssaisTexte((e.test?.versions || []).map((v) => etat?.quands?.[v.id] || v.quand)) || jourLisible(etat?.jour || e.test?.jour);
}

// Chaque essai a son jour et son heure (22/12/2026, demande de Yoan) : proposés aux horaires du réglage, changeables un par
// un ; « Tous les essais le » change le jour de tous d'un coup (chacun garde son heure). Pas dans le passé (10 minutes au
// moins, comme l'outil de publication). Le verdict se recalcule sous les yeux : 24 heures après le dernier essai.
export function blocTestRecap(e, ctx, auChangement) {
  const t = e.test;
  const id = `ta-${++numero}`;
  const etat = ctx.testsEtat?.get(e.slug) || { choix: t.possible ? t.choix || "test" : "normal", jour: t.jour, legendes: {} };
  etat.quands ||= Object.fromEntries((t.versions || []).map((v) => [v.id, v.quand]));
  ctx.testsEtat?.set(e.slug, etat);
  const radio = (v, texte, aide, off) => {
    const r = el("input", { type: "radio", name: id, value: v, id: `${id}-${v}`, checked: etat.choix === v ? true : null, disabled: off ? true : null });
    r.addEventListener("change", () => { if (r.checked) { etat.choix = v; maj(); auChangement?.(); } });
    return el("label", { class: `ta-choix${off ? " ta-choix-grise" : ""}`, for: r.id }, r, el("span", {}, el("strong", {}, texte), el("span", { class: "doux" }, aide)));
  };
  const n = t.versions?.length || 0;
  const tous = el("input", { type: "date", class: "champ champ-date", id: `${id}-tous`, value: etat.jour || "" });
  const lignes = (t.versions || []).map((v, i) => {
    const err = el("p", { class: "recap-champ-erreur", role: "alert", hidden: true });
    const errQ = el("p", { class: "recap-champ-erreur ta-q-erreur", role: "alert", hidden: true });
    const z = el("textarea", { class: "champ recap-texte ta-legende", rows: "3", "aria-label": `Légende de la ${V(v.id)}` });
    z.value = etat.legendes[v.id] ?? v.legende ?? "";
    const k = Number(String(v.id).slice(1)) || i + 1;
    const jourE = el("input", { type: "date", class: "champ champ-date ta-q-jour", "aria-label": `Jour de la version ${k}` });
    const heureE = el("input", { type: "time", class: "champ champ-heure ta-q-heure", step: "60", "aria-label": `Heure de la version ${k}` });
    const poser = () => { const q = String(etat.quands[v.id] || ""); jourE.value = q.slice(0, 10); heureE.value = q.slice(11, 16); };
    const lire = () => {
      etat.quands[v.id] = /^\d{4}-\d{2}-\d{2}$/.test(jourE.value) && /^\d{2}:\d{2}/.test(heureE.value) ? `${jourE.value} ${heureE.value.slice(0, 5)}` : "";
      maj(); auChangement?.();
    };
    jourE.addEventListener("change", lire);
    heureE.addEventListener("change", lire);
    const verif = () => {
      const x = etat.choix === "test" ? erreurLegende(z.value) : null;
      err.textContent = x || ""; err.hidden = !x;
      if (x) ctx.erreurs.set(`${e.slug}:essai-${v.id}`, x); else ctx.erreurs.delete(`${e.slug}:essai-${v.id}`);
      const y = etat.choix === "test" ? erreurQuandEssai(etat.quands[v.id], Date.now()) : null;
      errQ.textContent = y || ""; errQ.hidden = !y;
      jourE.toggleAttribute("aria-invalid", Boolean(y)); heureE.toggleAttribute("aria-invalid", Boolean(y));
      if (y) ctx.erreurs.set(`${e.slug}:essai-quand-${v.id}`, y); else ctx.erreurs.delete(`${e.slug}:essai-quand-${v.id}`);
    };
    z.addEventListener("input", () => { if (z.value.trim() !== String(v.legende || "").trim()) etat.legendes[v.id] = z.value; else delete etat.legendes[v.id]; verif(); ctx.maj?.(); });
    poser();
    return { v, i, verif, poser, noeud: el("li", { class: "ta-recap-v" },
      v.video_url ? vignetteVideo({ src: v.video_url, nom: `la ${V(v.id)}`, classe: "ta-recap-video", width: "72", height: "128" }) : null,
      el("div", { class: "ta-recap-infos" },
        el("p", { class: "ta-recap-tete" }, el("strong", {}, V(v.id)), el("span", { class: "ta-recap-acc" }, `« ${v.accroche_texte || ""} »`)),
        el("div", { class: "ta-recap-quand" }, el("span", { class: "doux" }, "Part le"), jourE, el("span", { class: "doux" }, "à"), heureE),
        errQ,
        el("label", { class: "visuel-cache", for: `${id}-l-${v.id}` }, `Légende de la ${V(v.id)}`), z, err)) };
  });
  tous.addEventListener("change", () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tous.value)) return;
    etat.jour = tous.value;
    for (const l of lignes) {
      const h = String(etat.quands[l.v.id] || "").slice(11, 16) || t.horaires?.[l.i] || "09:00";
      etat.quands[l.v.id] = `${tous.value} ${h}`;
      l.poser();
    }
    maj(); auChangement?.();
  });
  const listeV = el("ol", { class: "ta-recap-liste" }, ...lignes.map((l) => l.noeud));
  const resume = el("p", { class: "ta-recap-resume", role: "status" });
  const detail = el("div", { class: "ta-recap-detail" },
    el("div", { class: "ta-recap-jour" }, el("label", { for: tous.id }, "Toutes les versions le "), tous,
      el("span", { class: "doux" }, " chacune garde son heure ; tu peux aussi changer le jour et l'heure de chaque version plus bas.")),
    resume,
    el("p", { class: "ta-recap-note doux" }, t.mots?.length
      ? `Chaque version est montrée seulement aux gens qui ne te suivent pas. Elles finissent par « Commente ${t.mots[0]} » : la ressource gratuite choisie plus bas part avec chacune. Instagram ne la passe jamais en reel normal toute seule : la gagnante repart en reel normal quand tu le décides.`
      : "Chaque version est montrée seulement aux gens qui ne te suivent pas, sans mot en commentaire. Instagram ne la passe jamais en reel normal toute seule : la gagnante repart en reel normal quand tu le décides."),
    t.mot_requis ? el("p", { class: "recap-champ-erreur ta-mot-requis", role: "alert" }, t.mot_requis) : null,
    listeV);
  function maj() {
    for (const l of lignes) l.verif();
    const qs = lignes.map((l) => etat.quands[l.v.id]);
    const ok = qs.every(estQuand);
    const h = ok ? heuresDuTest(qs, t) : null;
    if (h) etat.jour = h.jour;
    const js = joursDesEssais(qs);
    resume.textContent = !h ? "Choisis le jour et l'heure de chaque version."
      : `Les ${n} versions partent ${js.length === 1 ? `${jourLisible(js[0])} à ${heuresListe([...qs].sort().map((q) => q.slice(11)))}` : joursEssaisTexte(qs)}. Verdict ${jourLisible(h.verdict.slice(0, 10))} à ${heure(h.verdict.slice(11))}, quand la dernière version a ses 24 heures.`;
    detail.hidden = etat.choix !== "test";
    // Page « Poster » : la grille montre ce contenu au premier essai (ou à son heure habituelle).
    if (ctx.panneau?.auQuand) ctx.panneau.auQuand(e.slug, etat.choix === "test" ? premierQuandTest(e, etat) : ctx.quands.get(e.slug));
    ctx.majTest?.get(e.slug)?.();
  }
  const noeud = el("fieldset", { class: "ta-recap" },
    el("legend", { class: "rp-bloc-titre" }, "Comment il part"),
    radio("test", `Reel d'essai en ${n} versions`, " · chaque version part au jour et à l'heure que tu choisis ; verdict 24 heures après la dernière", !t.possible),
    t.possible ? null : el("p", { class: "ta-raison doux" }, t.raison),
    radio("normal", "Une seule version", " · la V1 avec ta fin habituelle, comme d'habitude", false),
    detail);
  maj();
  return { noeud, mode: () => etat.choix,
    valeur: () => ({ choix: etat.choix, jour: etat.jour, quands: { ...etat.quands }, legendes: { ...etat.legendes } }), maj };
}

// Résultats du clic : ce qui partirait, essai par essai (simulation).
export function envoiEssais(r) {
  if (!Array.isArray(r.essais_envoi) || !r.essais_envoi.length) return null;
  return el("dl", { class: "recap-envoi ta-envoi" }, ...r.essais_envoi.flatMap((x) => [
    el("dt", {}, `${V(x.id)}, ${jourCourt(x.quand.slice(0, 10))} à ${heure(x.quand.slice(11))}`),
    el("dd", {}, x.legende, el("span", { class: "doux" }, x.essai === "MANUAL" ? " (reel d'essai, aucun mot en commentaire)" : "")),
  ]));
}

// ---------- La « Vidéo finale » d'un reel à versions (22/12/2026, demande de Yoan) ----------

// Le nom d'une version pour Yoan : « Version 2 » (en reel d'essai), « Reel normal » (ou « Reel normal, accroche 3 » après un verdict).
export function nomVersion(x, normales = 1) {
  if (x.essai) return `Version ${x.numero}`;
  return normales > 1 || x.numero !== 1 ? `Reel normal, accroche ${x.numero}` : "Reel normal";
}

// Chaque version telle qu'elle partira : les essais (avec leur accroche), puis le reel normal, chacun avec son lecteur et
// « Télécharger » (cette version seule). La lecture qui démarre coche la vidéo « vue », comme dans l'onglet Montage : une
// information pour Yoan, jamais une condition pour programmer. d.versions vient du serveur (versionsDe) ; rien n'est retenu ici.
export function videosFinales(d, studio) {
  const vs = d?.versions?.videos || [];
  if (!vs.some((x) => x.essai)) return null;
  const textes = new Map((d.test_accroches?.versions || []).map((v) => [Number(String(v.id).slice(1)), v.texte]).filter(([, t]) => t));
  for (const a of d.versions.accroches || []) if (a.texte) textes.set(a.numero, a.texte);
  const normales = vs.filter((x) => !x.essai).length;
  const fig = (x) => {
    const nom = nomVersion(x, normales);
    const texte = textes.get(x.numero);
    const vue = el("span", { class: `ta-vue${x.ouverte ? " ta-vue-oui" : ""}` }, x.ouverte ? [el("span", { html: icone("coche") }), "vue"] : "pas encore vue");
    let media;
    if (x.url) {
      media = el("video", { class: "ta-video", src: x.url, controls: true, preload: "metadata", playsinline: true, "aria-label": nom });
      media.addEventListener("play", () => {
        if (x.ouverte) return;
        x.ouverte = true;
        vue.className = "ta-vue ta-vue-oui"; vue.replaceChildren(el("span", { html: icone("coche") }), "vue");
        studio?.api?.essaisVue?.(d.slug, x.id).catch(() => {});
      }, { once: true });
    } else {
      media = el("p", { class: "vf-attente" }, x.erreur ? "Pas réussie : refabrique-la depuis l'onglet Montage." : ["en_file", "en_cours"].includes(x.etat) ? "En fabrication." : "Pas encore fabriquée.");
    }
    const b = el("button", { class: "bouton bouton-petit", type: "button", disabled: x.url ? null : true, html: `${icone("telecharger")}<span>Télécharger</span>`,
      "aria-label": `Télécharger ${nom.charAt(0).toLowerCase()}${nom.slice(1)}` });
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { const r = await studio.api.telecharger(d.slug, x.id); annoncer(`« ${r.nom} » est dans tes Téléchargements.`); }
      catch (e) { annoncer(e.message, "erreur"); }
      b.disabled = false;
    });
    return el("figure", { class: "vf-version", dataset: { version: x.id } }, media,
      el("figcaption", {}, el("span", { class: "vf-tete" }, el("strong", {}, nom), x.url ? vue : null),
        texte ? el("span", { class: "vf-texte" }, `« ${texte} »`) : null),
      b);
  };
  return el("section", { class: "vf-zone", "aria-label": "Les versions de ta vidéo" },
    el("p", { class: "ta-sous" }, `${pluriel(vs.filter((x) => x.essai).length, "version", "versions")} en reel d'essai et ${normales > 1 ? "tes reels normaux" : "ton reel normal"}, tels qu'ils partiront. Chaque vidéo se télécharge seule.`),
    el("div", { class: "vf-versions" }, ...vs.map(fig)));
}
