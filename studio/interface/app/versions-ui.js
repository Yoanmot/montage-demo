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

function plagesDe(v, sel) {
  const a = v.accroches.find((x) => x.numero === sel.accroche && x.images);
  const f = v.fins.find((x) => x.id === `fin-${sel.fin}` && x.images);
  if (!a || !v.corps?.images || !f) return null;
  return [{ partie: a.partie, debut: a.images[0], fin: a.images[1] },
    { partie: "corps", debut: v.corps.images[0], fin: v.corps.images[1] },
    { partie: f.id, debut: f.images[0], fin: f.images[1] }];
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

// Aperçu du montage : pose les sélecteurs (accroche, fin) sur le lecteur `apercu` (instance d'Apercu) et règle la
// lecture des plages de la sélection (d.versions).
export function selecteursApercu(apercu, d) {
  const v = d.versions;
  if (!apercu || !v) return;
  const montees = v.accroches.filter((x) => x.images);
  if (!montees.length || !v.corps?.images) return;
  let ui = apercu.versionsUi;
  if (!ui) {
    ui = apercu.versionsUi = { sel: { accroche: montees[0].numero, fin: "essai" }, racine: el("div", { class: "vs-barre", role: "group", "aria-label": "Version à regarder" }) };
    apercu.racine.prepend(ui.racine);
  }
  if (!montees.some((x) => x.numero === ui.sel.accroche)) ui.sel.accroche = montees[0].numero;
  const slug = d.slug;
  const appliquer = (relancer) => {
    const plages = plagesDe(v, ui.sel);
    apercu.definirPlages(plages, {
      relancer, selection: { accroche: ui.sel.accroche, fin: ui.sel.fin },
      surVue: (partie, de, a) => { api()?.versionsVue(slug, { partie, de, a }).catch(() => {}); },
    });
  };
  const choisir = (cle, valeur) => { ui.sel[cle] = valeur; dessiner(); appliquer(true); };
  const dessiner = () => {
    const bouton = (libelle, vue, choisi, desactive, surClic, titre) => {
      const b = el("button", { class: `vs-choix${choisi ? " choisi" : ""}${vue ? " vs-deja-vue" : ""}`, type: "button", "aria-pressed": String(choisi),
        disabled: desactive ? true : null, title: titre || null }, el("span", {}, libelle), vue ? el("span", { class: "vs-vue" }, " · vue") : null);
      if (!desactive) b.addEventListener("click", surClic);
      return b;
    };
    const accroches = v.accroches.map((x) => bouton(x.libelle, x.vue, x.numero === ui.sel.accroche, !x.images,
      () => choisir("accroche", x.numero), x.images ? (x.texte ? cite(x.texte) : null) : "Pas dans ce montage"));
    const fins = v.fins.map((x) => bouton(x.libelle, x.vue, x.id === `fin-${ui.sel.fin}`, !x.images,
      () => choisir("fin", x.id === "fin-essai" ? "essai" : "normale"), x.texte ? cite(x.texte) : null));
    const vues = v.accroches.filter((x) => x.images && x.vue).length;
    ui.racine.replaceChildren(
      el("div", { class: "vs-tete" }, el("span", { class: "vs-titre" }, "Quelle version regarder"),
        el("span", { class: `vs-corps${v.corps.vue ? " vu" : ""}` }, `corps commun : ${v.corps.vue ? "vu" : "pas encore vu en entier"}`),
        el("span", { class: "vs-compte" }, `${vues} accroche${vues > 1 ? "s" : ""} vue${vues > 1 ? "s" : ""} sur ${montees.length}`)),
      el("div", { class: "vs-groupe", role: "group", "aria-label": "Accroche" }, ...accroches),
      el("div", { class: "vs-groupe", role: "group", "aria-label": "Fin" }, ...fins),
      el("p", { class: "vs-aide" }, "Regarde une fois la version complète, puis chaque accroche jusqu'au bout. Une note dans une accroche ne change que celle-là ; une note dans le corps vaut pour toutes."));
  };
  dessiner();
  appliquer(false);
  // « Revoir cette image » d'une note : la version qui contient sa partie.
  apercu.avantRevoir = (note) => {
    const p = String(note?.partie || "");
    if (/^a\d$/.test(p) && montees.some((x) => x.partie === p)) ui.sel.accroche = Number(p.slice(1));
    else if (p === "fin-essai" || p === "fin-normale") ui.sel.fin = p.slice(4);
    else return;
    dessiner(); appliquer(false);
  };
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
