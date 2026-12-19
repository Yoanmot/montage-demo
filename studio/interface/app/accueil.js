// Interface « braise » (studio de Yoan, 19/12/2026) : la vue d'ensemble. Où tu en es (avance, abonnés), ta semaine, tes
// chiffres (avec leur mise à jour à la main et les états « je lis tes chiffres », « je n'y arrive pas »), ce qui a marché.
import { el, icone, pluriel, annoncer } from "./outils.js";
import { cle } from "./commun.js";
import { estProgrammable } from "./calendrier.js";
import { lireQuand } from "./programmes.js";
import { infoFormat, svgFormat, plateformeDe } from "./formats.js";
import { PERIODES, periode, resumer, plageSemaine, dateSemaine } from "./tableau.js";

const MOIS = ["janv.", "févr.", "mars", "avril", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const nb = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, "\u00a0") : "");
const virg = (n) => (n < 10 ? String(Math.round(n * 10) / 10).replace(".", ",") : nb(n));
const heure = (h) => String(h || "").replace(":", "h");

export const marqueFormat = (c) => el("span", { class: `ligne-format p-${plateformeDe(c)}`, "aria-hidden": "true", html: svgFormat(c.format) });
export function image(c, classe = "") {
  const vide = () => el("span", { class: `vig vig-vide ${classe}`, "aria-hidden": "true", html: svgFormat(c?.format || "reel", 26) });
  if (!c?.vignette) return vide();
  const i = el("img", { class: `vig ${classe}`, src: c.vignette, alt: "", loading: "lazy" });
  i.addEventListener("error", () => i.replaceWith(vide()), { once: true });
  return i;
}

function hero(s, cs) {
  const auj = new Date(); const ja = iso(auj); const hm = `${String(auj.getHours()).padStart(2, "0")}:${String(auj.getMinutes()).padStart(2, "0")}`;
  const avance = cs.filter((c) => c.stade === "programme" && lireQuand(c.publication_quand)).map((c) => ({ c, ...lireQuand(c.publication_quand) }))
    .filter((x) => `${x.jour} ${x.heure}` >= `${ja} ${hm}`).sort((a, b) => `${a.jour}${a.heure}`.localeCompare(`${b.jour}${b.heure}`));
  const dernier = avance.at(-1)?.jour;
  const reste = dernier ? Math.round((new Date(`${dernier}T12:00`) - new Date(`${ja}T12:00`)) / 864e5) : 0;
  const prets = cs.filter((c) => estProgrammable(c)).length;
  const fin = dernier && new Date(`${dernier}T12:00`);
  const jours = Array.from({ length: 14 }, (_, k) => { const d = plus(auj, k); const n = avance.filter((x) => x.jour === iso(d)).length;
    return el("span", { class: `piste-j${n ? " plein" : ""}${k > reste ? " apres" : ""}`, title: `${JOURS[d.getDay()]} ${d.getDate()} : ${n ? pluriel(n, "post", "posts") : "rien"}` },
      el("i", {}, n > 1 ? String(n) : ""), el("small", {}, String(d.getDate()))); });
  return el("section", { class: "b-carte b-hero", "aria-label": "Ton avance" },
    el("div", { class: "b-hero-haut" },
      el("div", {}, el("p", { class: "b-mono" }, JOURS[auj.getDay()]), el("h1", { class: "b-date" }, el("span", {}, String(auj.getDate())), ` ${MOIS[auj.getMonth()]}`), el("p", { class: "b-salut" }, `Salut ${s.config.prenom}.`)),
      el("div", { class: "b-avance" }, el("strong", {}, String(avance.length)), el("span", {}, avance.length > 1 ? "posts d'avance" : "post d'avance"))),
    el("div", { class: "piste", role: "img", "aria-label": `Posts programmés sur 14 jours, dernier ${dernier || "aucun"}` }, ...jours),
    el("div", { class: "b-hero-bas" },
      el("p", {}, dernier ? el("strong", {}, reste === 0 ? "Plus rien après aujourd'hui." : `À court dans ${pluriel(reste, "jour", "jours")}.`) : el("strong", {}, "Rien de programmé."),
        dernier && reste ? ` Ton dernier post part ${JOURS[fin.getDay()]} ${fin.getDate()}.` : "", prets ? ` ${pluriel(prets, "autre est prêt", "autres sont prêts")} à programmer.` : ""),
      el("button", { class: "b-bouton", type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "publier" }) }, prets ? "Programmer" : "Calendrier")));
}

function abonnes(s) {
  const st = s.stats; const h = (st?.historique || []).filter((x) => Number.isFinite(x.abonnes));
  if (!h.length) return el("section", { class: "b-carte b-abo" }, el("h2", { class: "titre-carte" }, "Abonnés"), el("p", { class: "vide-doux" }, "Pas encore de chiffre."));
  const L = 400, H = 110; const min = Math.min(...h.map((x) => x.abonnes)), max = Math.max(...h.map((x) => x.abonnes)); const e = Math.max(1, max - min);
  const pt = h.map((x, i) => [h.length > 1 ? (i / (h.length - 1)) * L : L, H - 8 - ((x.abonnes - min) / e) * (H - 22)]);
  const ligne = pt.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  const v = st.variation_abonnes?.valeur; const total = el("strong", {}, nb(st.abonnes)); const quand = el("span", { class: "abo-quand" }, "abonnés");
  const point = el("i", { class: "abo-point", style: `left:100%;top:${(pt.at(-1)[1] / H) * 100}%` });
  const g = el("div", { class: "abo-courbe" }, el("div", { html: `<svg viewBox="0 0 ${L} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="abo-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFA31A" stop-opacity=".45"/><stop offset="1" stop-color="#FFA31A" stop-opacity="0"/></linearGradient></defs><path d="${ligne}L${L} ${H}L0 ${H}Z" fill="url(#abo-f)"/><path d="${ligne}" fill="none" stroke="#FFB84D" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>` }), point);
  const dire = (i) => { const x = h[i]; total.textContent = nb(x.abonnes); const d = new Date(`${x.jour}T12:00`); quand.textContent = i === h.length - 1 ? "abonnés" : `le ${d.getDate()} ${MOIS[d.getMonth()]}`; point.style.left = `${(pt[i][0] / L) * 100}%`; point.style.top = `${(pt[i][1] / H) * 100}%`; };
  g.addEventListener("pointermove", (ev) => { const r = g.getBoundingClientRect(); dire(Math.max(0, Math.min(h.length - 1, Math.round(((ev.clientX - r.left) / r.width) * (h.length - 1))))); });
  g.addEventListener("pointerleave", () => dire(h.length - 1));
  return el("section", { class: "b-carte b-abo", "aria-label": `${st.abonnes} abonnés` }, el("div", { class: "abo-haut" }, el("div", { class: "abo-n" }, total, quand),
    Number.isFinite(v) ? el("div", { class: "abo-v" }, el("b", {}, `${v >= 0 ? "+" : ""}${nb(v)}`), el("small", {}, "en 30 jours")) : null), g);
}

function septJours(s, cs) {
  const auj = new Date();
  return el("section", { class: "b-sept7", "aria-label": "Tes sept prochains jours" }, ...Array.from({ length: 7 }, (_, k) => {
    const d = plus(auj, k); const j = iso(d);
    const posts = cs.filter((c) => ["programme", "publie"].includes(c.stade) && lireQuand(c.publication_quand)?.jour === j).sort((a, b) => a.publication_quand.localeCompare(b.publication_quand));
    return el("div", { class: `j7${k ? "" : " auj"}${posts.length > 2 ? " serre" : ""}`, style: `--n:${posts.length ? Math.max(2, posts.length) : 1}` }, el("header", {}, el("span", {}, k === 0 ? "auj." : k === 1 ? "demain" : JOURS[d.getDay()].slice(0, 3)), el("strong", {}, String(d.getDate()))),
      ...posts.map((c) => el("button", { class: "j7-post", type: "button", "data-slug": c.slug, title: c.titre, onclick: () => s.selectionner({ genre: "dossier", cle: cle(c) }) }, image(c), el("b", {}, heure(lireQuand(c.publication_quand).heure)), el("span", {}, c.titre))),
      posts.length > 1 ? null : el("button", { class: "j7-vide", type: "button", "aria-label": `${JOURS[d.getDay()]} ${d.getDate()} : libre`, onclick: () => s.selectionner({ genre: "transverse", quoi: "publier" }), html: icone("plus") }));
  }));
}

// La période retenue par ce Mac (même réglage que la page d'avant) ; sans stockage possible, la valeur par défaut.
const lireReglage = (k) => { try { return localStorage.getItem(`studio:${k}`); } catch { return null; } };
const ecrireReglage = (k, v) => { try { localStorage.setItem(`studio:${k}`, v); } catch { /* rien */ } };
const points = () => el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i"));
function boutonMaj(vue, s) {
  const st = s.stats;
  const b = el("button", { class: "bouton-icone ch-maj", type: "button", disabled: st?.en_cours || !st?.source || null, title: "Mettre à jour", "aria-label": "Mettre à jour tes chiffres", html: icone("synchro") });
  b.addEventListener("click", async () => {
    b.disabled = true; b.classList.add("tourne");
    try { s.stats = await s.api.actualiserStats(); vue.afficher(); annoncer(s.stats?.erreur ? s.stats.erreur : "Tes chiffres sont à jour.", s.stats?.erreur ? "erreur" : undefined); }
    catch (e) { annoncer(e.message, "erreur"); b.disabled = false; b.classList.remove("tourne"); }
  });
  return b;
}
const MESURES = [["vues", "Vues", "vue", "vues", true], ["portee", "Comptes touchés", "compte", "comptes", false], ["likes", "Likes", "like", "likes", true], ["visites_profil", "Visites du profil", "visite", "visites", true], ["publications", "Posts", "post", "posts", true], ["visites_ressources", "Ressources", "visite", "visites", true]];
function chiffres(vue, s) {
  const st = s.stats;
  if (!st?.disponible) {
    // Pas encore de chiffres : je les lis (points qui bougent), ou la vraie raison.
    const lit = !st || st.en_cours || (st.source && !st.erreur);
    return el("section", { class: "b-carte ch", "aria-label": "Tes chiffres" }, el("header", { class: "ch-tete" }, el("h2", { class: "titre-carte" }, "Tes chiffres"), st?.source ? boutonMaj(vue, s) : null),
      st?.erreur ? el("p", { class: "graph-erreur" }, st.erreur) : el("p", { class: "recap-charge" }, lit ? points() : null, lit ? "Je lis tes chiffres" : "Tes chiffres arrivent ici dès que je les ai lus."));
  }
  const id = periode(s.periodeStats || lireReglage("periode-stats")).id; const choisie = MESURES.find((m) => m[0] === s.mesure) || MESURES[0];
  const redessiner = (sel) => { vue.afficher(); setTimeout(() => document.querySelector(sel)?.focus({ preventScroll: true }), 0); };
  const lire = (m) => { const r = resumer(st.semaines, id, m[0]); return { r, v: m[4] ? r.total : r.moyenne }; };
  const tuiles = MESURES.map((m) => { const { r, v } = lire(m); const p = r.ecart?.pourcent;
    return el("button", { class: "ch-tuile", type: "button", "data-m": m[0], "aria-pressed": String(m === choisie), onclick: () => { s.mesure = m[0]; redessiner(`[data-m="${m[0]}"]`); } },
      el("span", {}, m[1]), el("strong", {}, v === null ? "0" : virg(v)), el("small", { class: p > 0 ? "hausse" : "" }, p == null ? (m[4] ? "" : "par semaine") : `${p > 0 ? "+" : ""}${p} %`)); });
  const { r } = lire(choisie); const bs = r.barres; const max = Math.max(1, ...bs.map((b) => b.valeur || 0)); const an = new Date().getFullYear(); const serre = bs.length > 14;
  const barres = el("div", { class: `ch-barres${serre ? " serre" : ""}` }, ...bs.map((b, i) => el("div", { class: `ch-b${b.en_cours ? " encours" : ""}${b.valeur === max ? " pic" : ""}`, tabindex: "0", "aria-label": `Semaine ${plageSemaine(b.debut, b.fin, an)} : ${b.valeur === null ? "pas de chiffre" : nb(b.valeur)}` },
    el("em", {}, b.valeur === null ? "" : nb(b.valeur)), el("i", { style: `height:${b.valeur ? Math.max(3, (b.valeur / max) * 172) : 2}px` }), el("small", {}, b.en_cours ? "en cours" : !serre || i % Math.ceil(bs.length / 7) === 0 ? dateSemaine(b.debut, an) : ""), el("span", { class: "ch-bulle" }, el("b", {}, `${b.valeur === null ? "?" : nb(b.valeur)} ${choisie[3]}`), plageSemaine(b.debut, b.fin, an)))));
  return el("section", { class: "b-carte ch", "aria-label": "Tes chiffres" },
    el("header", { class: "ch-tete" }, el("h2", { class: "titre-carte" }, "Tes chiffres"), el("div", { class: "tb-periodes", role: "group", "aria-label": "Période" }, ...PERIODES.map((p) => el("button", { type: "button", class: "tb-periode", "data-p": p.id, "aria-pressed": String(p.id === id), onclick: () => { s.periodeStats = p.id; ecrireReglage("periode-stats", p.id); redessiner(`[data-p="${p.id}"]`); } }, p.nom))), boutonMaj(vue, s)),
    st.en_cours || st.erreur ? el("p", { class: st.erreur ? "graph-erreur" : "recap-charge" }, st.erreur ? null : points(), st.erreur || "Je mets tes chiffres à jour") : null,
    el("div", { class: "ch-tuiles" }, ...tuiles), barres);
}

function marche(s) {
  const st = s.stats; const ps = (st?.publications || []).filter((p) => Number.isFinite(p.vues)).sort((a, b) => b.vues - a.vues).slice(0, 4);
  if (ps.length < 2) return null;
  return el("section", { class: "top" }, el("header", { class: "ch-tete" }, el("h2", { class: "titre-carte" }, "Ce qui a le mieux marché")),
    el("div", { class: "top-liste" }, ...ps.map((p, i) => {
      const c = s.cartes.get(p.slug); const n = st.normale_vues?.[p.type]; const x = p.x_vues ?? (n ? p.vues / n : null);
      return el("article", { class: "top-c" }, el("button", { class: "top-img", type: "button", "data-slug": p.slug, disabled: c ? null : true, "aria-label": `Ouvrir « ${p.titre} »`, onclick: () => c && s.selectionner({ genre: "dossier", cle: cle(c) }) }, image(c || { format: p.type }),
        el("span", { class: "top-v" }, el("strong", {}, nb(p.vues)), " vues")),
      el("p", { class: "top-t" }, p.titre), el("p", { class: "top-x" }, [x >= 1.15 ? `${virg(x)}× ta normale` : null, p.enregistrements ? pluriel(p.enregistrements, "enregistrement", "enregistrements") : null].filter(Boolean).join(" · ") || pluriel(p.likes || 0, "like", "likes")),
      el("button", { class: "top-refaire", type: "button", onclick: () => { const z = document.querySelector(".chat-champ"); if (!z) return; z.value = `Propose-moi 3 idées dans la lignée de « ${p.titre} »`; z.dispatchEvent(new Event("input", { bubbles: true })); z.focus(); } }, "Trouver des idées proches"));
    })));
}

export function accueil(vue) {
  const s = vue.studio; const cs = [...s.cartes.values()];
  return el("article", { class: "vue vue-accueil" }, el("div", { class: "b-grille" }, hero(s, cs), abonnes(s)), septJours(s, cs), chiffres(vue, s), marche(s));
}
