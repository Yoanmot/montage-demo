// Les versions d'essai d'un reel dans l'interface (test d'accroches, studio de Yoan, 19/12/2026) : le tableau des versions
// dans l'onglet Brief, les accroches et les deux fins dans le plan de tournage, les sélecteurs au-dessus de l'aperçu.
// Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (lot C). Styles dans versions.css.
//
// vue.js n'appelle ces fonctions que quand les données existent (`d.brief.versions`, `prise.essais`, `d.versions`) : rien
// ne change ailleurs. Tout ce qui s'affiche vient des fichiers (lecture du brief, versions.json, vues), jamais d'un
// souvenir de la page.
import { el, annoncer } from "./outils.js";

const LEVIERS = {
  "accroche-dite": "la phrase que tu dis au début, et le cadrage",
  "plan-seul": "le plan d'ouverture seul, le texte reste le même",
  "plan-texte": "le plan d'ouverture et le premier texte à l'écran",
  tout: "tout le texte à l'écran et le plan d'ouverture",
};
const majuscule = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const api = () => globalThis.studio?.api;
// Guillemets français avec espaces insécables (le « » ne part jamais seul à la ligne).
const cite = (t) => `\u00ab\u00a0${t}\u00a0\u00bb`;

function bloc(titre, aide, ...contenu) {
  return el("section", { class: "bloc" },
    el("header", { class: "bloc-tete" }, el("h3", {}, titre, aide ? el("span", { class: "aide" }, aide) : null)), ...contenu);
}

// ---------------------------------------------------------------- onglet Brief

// Ce qu'on voit au tout début d'une version : le cadrage d'une face caméra, ou le plan d'ouverture (vignette de la
// Galerie s'il est déjà en stock, sinon « à tourner »).
function debutVu(x, d) {
  const debut = x.debut || {};
  if (debut.genre === "face") return el("span", { class: "vb-debut" }, majuscule(`face caméra, ${debut.cadrage || "cadrage à choisir"}`));
  if (debut.genre === "plan") {
    const plan = (d.stock || []).find((p) => p.n === debut.plan) || null;
    const brief = (d.brief.plans_liste || []).find((p) => p.n === debut.plan) || null;
    const quoi = brief?.texte || plan?.texte || `plan ${debut.plan}`;
    const vignette = plan?.etat === "stock" && plan.fichier?.vignette_url ? plan.fichier.vignette_url : null;
    return el("span", { class: "vb-debut vb-plan" },
      vignette ? el("img", { class: "vb-vignette", src: vignette, alt: "", loading: "lazy" }) : el("span", { class: "vb-vignette vb-a-tourner", "aria-hidden": "true" }),
      el("span", { class: "vb-plan-texte" }, el("span", { class: "vb-plan-quoi" }, quoi),
        el("span", { class: `vb-plan-etat${vignette ? "" : " a-tourner"}` }, vignette ? "déjà dans ta Galerie" : "à tourner")));
  }
  return el("span", { class: "vb-debut" }, "à préciser");
}

function entenduOuLu(x) {
  if (x.texte_ecran) return el("div", { class: "vb-texte" }, ...String(x.texte_ecran).split("\n").filter(Boolean).map((l) => el("p", {}, l)));
  return el("div", { class: "vb-texte" }, el("p", {}, x.texte ? cite(x.texte) : "à écrire"));
}

// Onglet Brief : remplit `zone` (un div vide posé à la place du choix d'accroche) avec les versions du brief (d.brief.versions).
export function monterBriefVersions(zone, d) {
  const v = d.brief?.versions;
  if (!v?.liste?.length) return;
  const n = v.liste.length;
  const tete = el("div", { class: "vb-ligne vb-tete", "aria-hidden": "true" },
    el("span", {}, "Version"), el("span", {}, "Famille d'accroche"), el("span", {}, "Ce qu'on voit au début"), el("span", {}, "Ce qu'on entend ou lit"));
  const lignes = v.liste.map((x) => el("li", { class: "vb-ligne" },
    el("span", { class: "vb-version" }, String(x.id || "").toUpperCase()),
    el("span", { class: "vb-famille" }, majuscule(x.famille || "")),
    debutVu(x, d),
    el("div", { class: "vb-droite" }, entenduOuLu(x), x.legende ? el("p", { class: "vb-legende" }, el("span", { class: "vb-legende-titre" }, "Légende : "), x.legende) : null)));
  const levier = el("div", { class: "vb-levier" },
    el("p", {}, el("strong", {}, "Ce qui change d'une version à l'autre : "), LEVIERS[v.levier] || "le début de la vidéo", "."),
    v.pourquoi ? el("p", { class: "vb-pourquoi" }, majuscule(v.pourquoi)) : null,
    el("p", { class: "vb-pourquoi" }, "Le reste de la vidéo est le même pour toutes : c'est ce qui permet de savoir que c'est l'accroche qui fait la différence."));
  const fins = el("div", { class: "vb-fins" },
    el("div", { class: "vb-fin" }, el("span", { class: "vb-fin-titre" }, "Fin des essais"), el("p", {}, v.fin_essai || "à écrire"),
      el("span", { class: "vb-fin-aide" }, "vue par des gens qui ne te suivent pas encore")),
    el("div", { class: "vb-fin" }, el("span", { class: "vb-fin-titre" }, "Fin du reel normal"), el("p", {}, v.fin_normale || "à écrire"),
      el("span", { class: "vb-fin-aide" }, "celle de la gagnante, quand elle repart pour tes abonnés")));
  zone.replaceChildren(bloc("Versions d'essai", `${n} versions testées le même jour, la meilleure repart en reel normal`,
    levier, el("ol", { class: "vb-tableau", "aria-label": "Les versions d'essai" }, tete, ...lignes), fins));
}

// ---------------------------------------------------------------- plan de tournage

// Plan de tournage : remplit `zone` (un div vide posé sous le texte de la face) avec les accroches à dire à la suite et
// les deux fins (prise.essais, contrat 2.3).
export function monterTournageVersions(zone, prise) {
  const e = prise?.essais;
  if (!e || (!e.accroches?.length && !e.fins?.length)) return;
  const r = [];
  if (e.cadrage_v1) r.push(el("p", { class: "tv-aide" }, `Ton texte ci-dessus se dit en ${e.cadrage_v1}.`));
  if (e.accroches?.length) {
    r.push(el("p", { class: "tv-titre" }, "Juste après, sans couper : dis ces accroches à la suite"));
    r.push(el("ol", { class: "tv-liste" }, ...e.accroches.map((a) => el("li", { class: "tv-item" },
      el("span", { class: "tv-version" }, String(a.version || "").toUpperCase()),
      el("div", { class: "tv-corps" }, a.cadrage ? el("span", { class: "tv-cadrage" }, a.cadrage) : null, el("p", { class: "tv-texte" }, a.texte))))));
  }
  if (e.fins?.length) {
    r.push(el("p", { class: "tv-titre" }, "Puis tes deux fins"));
    r.push(el("ol", { class: "tv-liste" }, ...e.fins.map((f) => el("li", { class: "tv-item" },
      el("span", { class: "tv-version tv-fin" }, f.id === "fin-essai" ? "Essai" : "Normale"),
      el("div", { class: "tv-corps" }, el("span", { class: "tv-cadrage" }, f.id === "fin-essai" ? "fin des essais" : "fin du reel normal"),
        el("p", { class: "tv-texte" }, f.texte))))));
  }
  r.push(el("p", { class: "tv-aide" }, "Le corps ne se dit qu'une fois. Une accroche ratée ? Redis-la juste après : c'est la dernière complète qui compte."));
  zone.replaceChildren(...r);
}

// ---------------------------------------------------------------- aperçu à sélecteurs
// Un aperçu par version (22/12/2026) : les sélecteurs (accroche, fin) choisissent une version qui existe (v.apercus, lu dans
// versions.json par le serveur), et le lecteur joue son aperçu à elle, d'un bout à l'autre. Avant, un seul aperçu (le
// maître, toutes les parties à la suite) sautait d'une partie à l'autre en pleine lecture.

const PHRASES_ATTENTE = {
  en_preparation: "Je prépare l'aperçu de cette version, c'est l'affaire de quelques secondes.",
  monteur: "Ton monteur prépare cette version : son aperçu arrive dès qu'il a fini.",
  sans_apercu: "Ton monteur prépare l'aperçu.",
  erreur: "L'aperçu de cette version n'a pas pu se préparer. Demande à ton monteur de le refaire.",
};

// Les parties d'une version, en images de la version : [{ partie, debut, fin, maitre }] (accroche, corps, fin, à la suite).
function partiesDe(v, x) {
  const a = v.accroches.find((y) => y.numero === x.accroche);
  const f = v.fins.find((y) => y.id === `fin-${x.fin}`);
  const r = [];
  let o = 0;
  for (const [partie, images] of [[a?.partie, a?.images], ["corps", v.corps?.images], [f?.id, f?.images]]) {
    if (!partie || !images) continue;
    r.push({ partie, debut: o, fin: o + images[1] - images[0], maitre: images[0] });
    o += images[1] - images[0];
  }
  return r;
}

function etatFabrication(v, occupe) {
  const f = v.fabrication;
  if (f?.en_cours) return { actif: false, etat: `Essais en fabrication, ${f.faites} sur ${f.total}.` };
  if (occupe) return { actif: false, etat: "Ton monteur travaille : attends qu'il ait fini pour fabriquer les essais." };
  if (!v.tout_vu) return { actif: false, etat: v.a_voir?.length ? `Regarde encore jusqu'au bout : ${v.a_voir.join(", ")}.` : "" };
  if (v.videos?.some((x) => x.erreur)) return { actif: true, etat: "Une vidéo n'a pas pu se fabriquer : relance." };
  if (v.etape === "a_regarder" || v.etape === "pret") return { actif: false, etat: "Tes vidéos d'essai sont prêtes." };
  return { actif: Boolean(v.peut_fabriquer), etat: "" };
}

// Aperçu du montage : pose les sélecteurs (accroche, fin) sur le lecteur `apercu` (instance d'Apercu) et lui fait jouer
// l'aperçu de la version choisie (d.versions).
export function selecteursApercu(apercu, d) {
  const v = d.versions;
  if (!apercu || !v) return;
  const lecture = (v.apercus || []).filter((x) => Number.isInteger(x.accroche) && ["essai", "normale"].includes(x.fin));
  // Parties pas encore repérées dans le montage : un montage ordinaire, l'aperçu du maître tel quel.
  if (!lecture.length && !v.accroches.some((x) => x.images)) return;
  const existe = (sel) => lecture.find((x) => x.accroche === sel.accroche && x.fin === sel.fin) || null;
  const premiere = () => ({ accroche: (lecture.find((x) => x.fin === "essai") || lecture[0])?.accroche ?? 1,
    fin: lecture.some((x) => x.fin === "essai") || !lecture.length ? "essai" : "normale" });
  let ui = apercu.versionsUi;
  if (!ui) {
    ui = apercu.versionsUi = { sel: premiere(), racine: el("div", { class: "vs-barre", role: "group", "aria-label": "Version à regarder" }) };
    apercu.racine.prepend(ui.racine);
  }
  if (lecture.length && !existe(ui.sel)) ui.sel = premiere();
  const slug = d.slug;
  const appliquer = (relancer) => {
    const x = existe(ui.sel);
    return apercu.choisirVersion({
      id: x?.id || null, url: x?.url || null, relancer,
      attente: PHRASES_ATTENTE[v.apercus_etat] || PHRASES_ATTENTE[lecture.length ? "en_preparation" : "sans_apercu"],
      selection: { accroche: ui.sel.accroche, fin: ui.sel.fin, ...(x ? { version: x.id } : {}) },
      surVue: (partie, de, a) => { api()?.versionsVue(slug, { partie, de, a }).catch(() => {}); },
    });
  };
  // Une accroche sans version pour la fin choisie (le reel normal n'existe qu'avec l'accroche 1 tant que le test n'a pas
  // désigné de gagnante) : la fin passe à celle qui existe.
  const choisir = (cle, valeur) => {
    ui.sel = { ...ui.sel, [cle]: valeur };
    if (cle === "accroche" && !existe(ui.sel)) ui.sel.fin = ui.sel.fin === "essai" ? "normale" : "essai";
    dessiner(); appliquer(true);
  };
  const dessiner = () => {
    const bouton = (libelle, vue, choisi, desactive, surClic, titre) => {
      const b = el("button", { class: `vs-choix${choisi ? " choisi" : ""}${vue ? " vs-deja-vue" : ""}`, type: "button", "aria-pressed": String(choisi),
        disabled: desactive ? true : null, title: titre || null }, el("span", {}, libelle), vue ? el("span", { class: "vs-vue" }, " · vue") : null);
      if (!desactive) b.addEventListener("click", surClic);
      return b;
    };
    const accroches = v.accroches.map((x) => {
      const a = lecture.some((y) => y.accroche === x.numero);
      return bouton(x.libelle, x.vue, x.numero === ui.sel.accroche, !a, () => choisir("accroche", x.numero),
        a ? (x.texte ? cite(x.texte) : null) : "Pas dans ce montage");
    });
    const fins = v.fins.map((x) => {
      const fin = x.id === "fin-essai" ? "essai" : "normale";
      const a = Boolean(existe({ accroche: ui.sel.accroche, fin }));
      return bouton(x.libelle, x.vue, fin === ui.sel.fin, !a, () => choisir("fin", fin),
        a ? (x.texte ? cite(x.texte) : null) : x.images ? "Pas avec cette accroche : le reel normal se regarde avec l'accroche 1" : "Pas dans ce montage");
    });
    const montees = v.accroches.filter((x) => lecture.some((y) => y.accroche === x.numero));
    const vues = montees.filter((x) => x.vue).length;
    ui.racine.replaceChildren(
      el("div", { class: "vs-tete" }, el("span", { class: "vs-titre" }, "Quelle version regarder"),
        v.corps?.vide ? null : el("span", { class: `vs-corps${v.corps?.vue ? " vu" : ""}` }, `corps commun : ${v.corps?.vue ? "vu" : "pas encore vu en entier"}`),
        el("span", { class: "vs-compte" }, `${vues} accroche${vues > 1 ? "s" : ""} vue${vues > 1 ? "s" : ""} sur ${montees.length}`)),
      el("div", { class: "vs-groupe", role: "group", "aria-label": "Accroche" }, ...accroches),
      el("div", { class: "vs-groupe", role: "group", "aria-label": "Fin" }, ...fins),
      el("p", { class: "vs-aide" }, v.corps?.vide
        ? "Chaque version se joue d'un bout à l'autre : regarde chaque accroche jusqu'au bout. Une note ne change que la version où tu l'écris."
        : "Chaque version se joue d'un bout à l'autre : regarde chaque accroche jusqu'au bout. Une note dans une accroche ne change que celle-là ; une note dans le corps vaut pour toutes."));
  };
  dessiner();
  appliquer(false);
  // Une note (image du maître, sa partie) se revoit dans la version qui contient sa partie : celle qu'on regarde si elle la
  // contient, sinon la première qui la contient ; à son image dans cette version.
  apercu.noteEnVersion = (note) => {
    const p = String(note?.partie || "");
    const cands = [ui.sel, ...lecture.map((x) => ({ accroche: x.accroche, fin: x.fin }))].filter(existe);
    for (const sel of cands) {
      const x = partiesDe(v, sel).find((q) => (p ? q.partie === p : note.image >= q.maitre && note.image < q.maitre + q.fin - q.debut));
      if (x && note.image >= x.maitre && note.image < x.maitre + x.fin - x.debut) return { sel, n: x.debut + note.image - x.maitre };
    }
    return null;
  };
  apercu.avantRevoir = (sel) => {
    if (sel.accroche === ui.sel.accroche && sel.fin === ui.sel.fin) return Promise.resolve();
    ui.sel = { ...sel }; dessiner();
    return appliquer(false);
  };
  apercu.dessinerNotes();
  const f = etatFabrication(v, Boolean(apercu.occupe));
  apercu.reglerFabrication({
    libelle: "Fabrique les essais",
    aide: `Tout est bon ? Ton studio fabrique les ${v.accroches.filter((x) => x.images).length} vidéos d'essai entières, une par une, puis ton reel normal.`,
    actif: f.actif, etat: f.etat,
    action: async () => {
      await api().versionsFabriquer(slug);
      annoncer("C'est parti : tes vidéos d'essai se fabriquent, une par une.");
    },
  });
}
