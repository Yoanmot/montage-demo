// Le test d'accroches dans l'interface (studio de Yoan, 19/12/2026) : les vidéos d'essai finales à regarder, le test
// programmé, ses relevés et son verdict (onglet du contenu), le bloc du test dans la page « Poster » et le choix
// « Tester les N accroches » / « Reel normal » du récapitulatif.
// Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (lot D). Styles dans poster.css (« ta- »).
// Tout ce qui est montré se déduit de ce que le serveur lit dans les fichiers (CarteDetail.test_accroches, ou le
// résumé de la carte) : rien n'est retenu ici.
import { el, icone, pluriel, annoncer } from "./outils.js";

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

// « 5 essais lundi 21 décembre, 9 h à 17 h »
export function resumeEssais(t) {
  const hs = t.horaires || t.reglage?.horaires || [];
  const n = t.n || t.versions?.length || hs.length;
  return `${pluriel(n, "essai", "essais")}${t.jour ? ` ${jourLisible(t.jour)}` : ""}${hs.length ? `, ${heure(hs[0])} à ${heure(hs[hs.length - 1])}` : ""}`;
}

// Le texte du bloc calendrier : « 5 essais, 9 h à 17 h ».
export function texteBlocCalendrier(t) {
  const hs = t.horaires || [];
  return `${pluriel(t.n || hs.length, "essai", "essais")}${hs.length ? `, ${heure(hs[0])} à ${heure(hs[hs.length - 1])}` : ""}`;
}

function etapes(etape) {
  const i = ETAPES.findIndex(([k]) => k === etape);
  return el("ol", { class: "ta-etapes", "aria-label": "Où en est le test" },
    ...ETAPES.map(([k, nom], j) => el("li", { class: j < i ? "ta-fait" : j === i ? "ta-ici" : "", "aria-current": j === i ? "step" : null }, nom)));
}

// Une rangée par version : son accroche, sa barre (part qui reste), ou son état tant qu'il n'y a pas de chiffre.
function rangees(t) {
  const max = Math.max(1, ...t.versions.map((v) => (typeof v.reste === "number" ? v.reste : 0)));
  const g = t.verdict?.gagnante;
  return el("ul", { class: "ta-rangees" }, ...t.versions.map((v) => {
    const gagne = g === v.id;
    const etat = typeof v.reste === "number" ? `${pc(v.reste)} restent`
      : v.statut === "publié" ? "parti, chiffres à 24 h"
        : v.statut === "programmé" ? `part à ${heure(String(v.quand || "").slice(11))}`
          : v.statut === "failed" ? "pas parti" : v.statut === "annulé" ? "annulé" : "";
    return el("li", { class: `ta-rangee${gagne ? " ta-gagne" : ""}` },
      el("span", { class: "ta-v" }, V(v.id)),
      el("span", { class: "ta-texte" }, gagne ? el("strong", { class: "ta-marque" }, t.verdict.net ? "gagne" : "en tête") : null, `« ${v.texte || ""} »`),
      el("span", { class: "ta-barre", "aria-hidden": "true" }, typeof v.reste === "number" ? el("i", { style: `width:${Math.max(3, (v.reste / max) * 100)}%` }) : null),
      el("span", { class: "ta-chiffre" }, etat));
  }));
}

// Ce qui dit l'étape en une phrase, sous le titre.
function sousTitre(t) {
  if (t.etape === "programme") return `${resumeEssais(t)}. Verdict ${jourLisible(plus1(t.jour))} à ${heure(t.reglage?.verdict || String(t.verdict_prevu || "").slice(11) || "17:30")}.`;
  if (t.etape === "en_test") return `En test, ${t.partis} sur ${t.vivants || t.versions.length} ${t.partis > 1 ? "parties" : "partie"}. Verdict ${jourLisible(plus1(t.jour))} à ${heure(String(t.verdict_prevu || "").slice(11) || "17:30")}.`;
  if (t.etape === "resultat") return `Test du ${jourLisible(t.jour)} : le résultat est prêt.`;
  if (t.etape === "gagnante_postee") return `Test du ${jourLisible(t.jour)} : la ${V(t.verdict?.gagnante || "v1")} est repartie en reel normal.`;
  return "";
}

// Le bouton « Programmer la V3 en reel normal » : allumé quand sa vidéo est faite, à jour et ouverte.
function boutonGagnante(t, programmer) {
  if (t.etape !== "resultat" || !t.verdict) return null;
  const b = el("button", { class: "bouton bouton-accent", type: "button", disabled: t.gagnante_prete ? null : true },
    el("span", { html: icone("envoi") }), `Programmer la ${V(t.verdict.gagnante)} en reel normal`);
  if (programmer) b.addEventListener("click", () => programmer());
  const raison = t.gagnante_prete ? null : t.normale?.a_jour
    ? `Ouvre d'abord la vidéo de la ${V(t.verdict.gagnante)} en reel normal dans le dossier du contenu : c'est elle qui partira.`
    : `La vidéo de la ${V(t.verdict.gagnante)} en reel normal se fabrique : le bouton s'allume dès qu'elle est prête et que tu l'as ouverte.`;
  return el("div", { class: "ta-actions" }, b, raison ? el("p", { class: "ta-raison doux" }, raison) : null);
}

function boutonAnnuler(t, annuler) {
  if (!t.peut_annuler || !annuler) return null;
  const b = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Annuler le test");
  b.addEventListener("click", async () => {
    b.disabled = true; b.textContent = "J'annule";
    try { await annuler(); } catch { b.disabled = false; b.textContent = "Annuler le test"; }
  });
  return b;
}

// Sur quel chiffre le verdict s'appuie (contrat, section 1).
const CRITERES = { reste: "la part des gens qui restent après les 3 premières secondes", temps: "le temps de visionnage moyen",
  ps: "les partages et enregistrements pour 1000 vues", vues: "faute de mieux, le nombre de vues" };

// Le corps commun d'un test (Poster et dossier du contenu).
function corpsTest(t, { titre, programmer, annuler, ouvrir } = {}) {
  const ouvrirB = ouvrir ? el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Ouvrir le dossier") : null;
  ouvrirB?.addEventListener("click", () => ouvrir());
  return [
    el("header", { class: "ta-tete" },
      el("div", {}, titre ? el("h3", { class: "ta-titre" }, "Test d'accroches · ", el("span", {}, `« ${titre} »`)) : null,
        el("p", { class: "ta-sous" }, sousTitre(t))),
      el("div", { class: "ta-tete-boutons" }, boutonAnnuler(t, annuler), ouvrirB)),
    etapes(t.etape),
    rangees(t),
    t.verdict ? el("p", { class: `ta-phrase${t.verdict.net ? "" : " ta-faible"}` }, t.verdict.phrase) : null,
    t.verdict ? el("p", { class: "ta-note doux" }, `${t.verdict.net ? "" : "C'est une indication, pas une preuve : tu choisis. "}Chiffre utilisé : ${CRITERES[t.verdict.critere] || CRITERES.reste}, relevé${t.versions.length > 1 ? "s" : ""} vers 24 h après chaque essai.`) : null,
    boutonGagnante(t, programmer),
  ];
}

// Page « Poster » : le bloc d'un test d'accroches (carte « Test d'accroches · <titre> »), ou null.
// e : la carte (résumé test_accroches) ; actions : { programmer(slug, quand), annuler(slug), ouvrir(slug) }.
export function blocTestPoster(e, actions = {}) {
  const t = e?.test_accroches;
  if (!t || !["programme", "en_test", "resultat", "gagnante_postee"].includes(t.etape)) return null;
  const corps = corpsTest(t, { titre: e.titre,
    programmer: actions.programmer ? () => actions.programmer(e.slug, t.gagnante_quand) : null,
    annuler: actions.annuler ? () => actions.annuler(e.slug) : null,
    ouvrir: actions.ouvrir ? () => actions.ouvrir(e.slug) : null });
  if (t.etape === "gagnante_postee") {
    // Rangée sous son reel normal : le détail replié.
    return el("details", { class: "ta-carte ta-repliee", dataset: { slug: e.slug } },
      el("summary", {}, `Test d'accroches · « ${e.titre} » : la ${V(t.verdict?.gagnante || "v1")} a gagné, repartie en reel normal`), ...corps);
  }
  return el("section", { class: `ta-carte ta-${t.etape}`, "aria-label": `Test d'accroches, ${e.titre}`, dataset: { slug: e.slug } }, ...corps);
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
  if (t.etape === "a_regarder" || t.etape === "pret") {
    const ouvertes = t.versions.filter((v) => v.ouverte).length;
    const b = el("button", { class: "bouton bouton-accent", type: "button", disabled: t.etape === "pret" ? null : true },
      el("span", { html: icone("envoi") }), "Programmer le test");
    b.addEventListener("click", versPoster);
    zone.replaceChildren(el("section", { class: "ta-zone" },
      el("h3", { class: "ta-titre" }, "Tes vidéos d'essai, telles qu'elles partiront"),
      el("p", { class: "ta-sous" }, `Ouvre chacune, en entier ou en survolant : « Programmer le test » s'allume quand les ${t.versions.length} sont vues. ${ouvertes} sur ${t.versions.length} vues.`),
      el("div", { class: "ta-videos" }, ...t.versions.map((v) => lecteur(v, studio, d.slug, V(v.id)))),
      el("div", { class: "ta-actions" }, b,
        t.etape === "pret" ? null : el("p", { class: "ta-raison doux" }, `Encore ${pluriel(t.versions.length - ouvertes, "vidéo", "vidéos")} à ouvrir.`))));
    return;
  }
  if (!["programme", "en_test", "resultat", "gagnante_postee"].includes(t.etape)) return;
  const annuler = async () => { const r = await studio.api.essaisAnnuler(d.slug); annoncer(r.message); };
  // « Programmer la V3 en reel normal » : le récapitulatif pré-rempli à l'heure de la gagnante (TJ du 19/12/2026 : depuis
  // le dossier, il s'ouvrait à l'heure habituelle).
  const corps = corpsTest(t, { programmer: () => studio.selectionner({ genre: "transverse", quoi: "publier", vers: d.slug, vers_quand: t.gagnante_quand }), annuler });
  // Résultat : la vidéo de la gagnante en reel normal, à ouvrir avant de la programmer.
  if (t.etape === "resultat" && t.normale?.video_url) {
    corps.splice(corps.length - 1, 0, el("div", { class: "ta-videos ta-videos-une" },
      lecteur({ ...t.normale, id: t.normale.version, texte: t.versions.find((v) => v.id === t.verdict?.gagnante)?.texte }, studio, d.slug,
        `${V(t.verdict.gagnante)} en reel normal`)));
  }
  zone.replaceChildren(t.etape === "gagnante_postee"
    ? el("details", { class: "ta-zone ta-repliee" }, el("summary", {}, `Test d'accroches : la ${V(t.verdict?.gagnante || "v1")} a gagné`), ...corps)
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
  if (!x) return "Chaque essai a besoin de sa légende.";
  if (x.includes(String.fromCharCode(0x2014))) return "Enlève le tiret long.";
  if (Array.from(x).length > 2200) return "Trop longue : 2200 caractères au plus.";
  if (COMMENTE.test(x) || LIEN.test(x)) return "Un essai ne montre ni mot en commentaire ni lien : il ne touche que des gens qui ne te suivent pas.";
  return null;
}

let numero = 0;
export function blocTestRecap(e, ctx, auChangement) {
  const t = e.test;
  const id = `ta-${++numero}`;
  const etat = ctx.testsEtat?.get(e.slug) || { choix: t.possible ? t.choix || "test" : "normal", jour: t.jour, legendes: {} };
  ctx.testsEtat?.set(e.slug, etat);
  const radio = (v, texte, aide, off) => {
    const r = el("input", { type: "radio", name: id, value: v, id: `${id}-${v}`, checked: etat.choix === v ? true : null, disabled: off ? true : null });
    r.addEventListener("change", () => { if (r.checked) { etat.choix = v; maj(); auChangement?.(); } });
    return el("label", { class: `ta-choix${off ? " ta-choix-grise" : ""}`, for: r.id }, r, el("span", {}, el("strong", {}, texte), el("span", { class: "doux" }, aide)));
  };
  const n = t.versions?.length || 0;
  const jour = el("input", { type: "date", class: "champ champ-date", value: etat.jour, "aria-label": "Jour du test" });
  jour.addEventListener("change", () => { etat.jour = jour.value; maj(); auChangement?.(); });
  const lignes = (t.versions || []).map((v, i) => {
    const err = el("p", { class: "recap-champ-erreur", role: "alert", hidden: true });
    const z = el("textarea", { class: "champ recap-texte ta-legende", rows: "3", "aria-label": `Légende de la ${V(v.id)}` });
    z.value = etat.legendes[v.id] ?? v.legende ?? "";
    const q = el("span", { class: "ta-q" });
    const verif = () => {
      const x = etat.choix === "test" ? erreurLegende(z.value) : null;
      err.textContent = x || ""; err.hidden = !x;
      if (x) ctx.erreurs.set(`${e.slug}:essai-${v.id}`, x); else ctx.erreurs.delete(`${e.slug}:essai-${v.id}`);
    };
    z.addEventListener("input", () => { if (z.value.trim() !== String(v.legende || "").trim()) etat.legendes[v.id] = z.value; else delete etat.legendes[v.id]; verif(); ctx.maj?.(); });
    return { v, i, verif, q, noeud: el("li", { class: "ta-recap-v" },
      v.video_url ? el("video", { class: "ta-recap-video", src: v.video_url, controls: true, preload: "metadata", width: "72", height: "128" }) : null,
      el("div", { class: "ta-recap-infos" },
        el("p", { class: "ta-recap-tete" }, el("strong", {}, V(v.id)), q, el("span", { class: "ta-recap-acc" }, `« ${v.accroche_texte || ""} »`)),
        el("label", { class: "visuel-cache", for: `${id}-l-${v.id}` }, `Légende de la ${V(v.id)}`), z, err)) };
  });
  const listeV = el("ol", { class: "ta-recap-liste" }, ...lignes.map((l) => l.noeud));
  const resume = el("p", { class: "ta-recap-resume" });
  const detail = el("div", { class: "ta-recap-detail" },
    el("div", { class: "ta-recap-jour" }, el("label", {}, "Jour du test "), jour, el("span", { class: "doux" }, ` un essai toutes les deux heures, ${heure(t.horaires?.[0])} à ${heure(t.horaires?.[n - 1])}`)),
    resume,
    el("p", { class: "ta-recap-note doux" }, "Reels d'essai montrés seulement aux gens qui ne te suivent pas, sans mot en commentaire. Instagram ne les passe jamais en reel normal tout seul : la gagnante repart en reel normal quand tu le décides."),
    listeV);
  function maj() {
    for (const l of lignes) { l.q.textContent = `${heure(t.horaires?.[l.i])}`; l.verif(); }
    resume.textContent = etat.jour ? `Les ${n} essais partent ${jourLisible(etat.jour)} ; verdict ${jourLisible(plus1(etat.jour))} à ${heure(t.verdict)}.` : "Choisis le jour du test.";
    detail.hidden = etat.choix !== "test";
    // Page « Poster » : la grille montre ce contenu le jour du test, au premier essai (ou à son heure habituelle).
    if (ctx.panneau?.auQuand) ctx.panneau.auQuand(e.slug, etat.choix === "test" && etat.jour ? `${etat.jour} ${t.horaires?.[0] || "09:00"}` : ctx.quands.get(e.slug));
    ctx.majTest?.get(e.slug)?.();
  }
  const noeud = el("fieldset", { class: "ta-recap" },
    el("legend", { class: "rp-bloc-titre" }, "Test d'accroches"),
    radio("test", `Tester les ${n} accroches`, ` · ${n} reels d'essai le même jour, verdict le lendemain`, !t.possible),
    t.possible ? null : el("p", { class: "ta-raison doux" }, t.raison),
    radio("normal", "Reel normal", " · la V1 avec ta fin habituelle, comme d'habitude", false),
    detail);
  maj();
  return { noeud, mode: () => etat.choix, valeur: () => ({ choix: etat.choix, jour: etat.jour, legendes: { ...etat.legendes } }), maj };
}

// Résultats du clic : ce qui partirait, essai par essai (simulation).
export function envoiEssais(r) {
  if (!Array.isArray(r.essais_envoi) || !r.essais_envoi.length) return null;
  return el("dl", { class: "recap-envoi ta-envoi" }, ...r.essais_envoi.flatMap((x) => [
    el("dt", {}, `${V(x.id)}, ${jourCourt(x.quand.slice(0, 10))} à ${heure(x.quand.slice(11))}`),
    el("dd", {}, x.legende, el("span", { class: "doux" }, x.essai === "MANUAL" ? " (reel d'essai, aucun mot en commentaire)" : "")),
  ]));
}
