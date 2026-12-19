// Interface « braise » (studio de Yoan, 19/12/2026) : Poster, le calendrier seul, un bouton qui ouvre la fenêtre de
// préparation, et l'envol des posts vers leurs jours. Tout le reste (récapitulatif, réglages, test d'accroches, déplacer un
// post programmé) vient de la page d'avant (PagePoster).
import { PagePoster } from "./poster.js";
import { el, icone, annoncer, pluriel } from "./outils.js";
import { recapDans } from "./programmer.js";
import { semaines, textePeriode, nomSemaine, avertissementJour, lundiDe, PERIODES, elementsCalendrier, apercuDeplacement, estProgrammable } from "./calendrier.js";
import { lireQuand } from "./programmes.js";
import { image, marqueFormat } from "./accueil.js";
const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const nb = (n) => Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, "\u00a0");

export class Calendrier extends PagePoster {
  rendre({ meme = true } = {}) {
    const s = this.studio;
    if (!meme) { this.deplacement = null; this.enVol = null; }
    // Depuis un dossier (« Ouvrir Poster ») ; depuis un test d'accroches, pré-rempli à l'heure de la gagnante.
    if (s.sel.vers) { const k = s.sel.vers, q = s.sel.vers_quand; delete s.sel.vers; delete s.sel.vers_quand; const c = s.cartes.get(k); if (c && estProgrammable(c)) { if (q) this.programmerGagnante(k, q); else this.ouvrir([k]); } }
    const ouvert = Boolean(this.panneau);
    this.vue.edition = ouvert ? "poster" : this.deplacement && !this.deplacement.resultat ? "deplacer" : null;
    this.zoneGrille = el("div", { class: "pc-grille-zone" }); this.zoneDeplacer = el("div", { class: "pc-dep-zone" });
    this.dessinerGrille(); this.dessinerDeplacer();
    return el("article", { class: "vue pc-vue cal" }, this.tete(), this.bandeTests(), this.zoneDeplacer, this.zoneGrille, ouvert ? el("div", { class: "boite-fond" }, this.dessinerPanneau()) : null);
  }
  majGrille() { if (this.zoneGrille?.isConnected) this.dessinerGrille(); }
  tete() {
    const n = this.prets().filter(estProgrammable).length; const periode = this.barrePeriode();
    const f = el("button", { class: "bouton pc-filtres-bouton", type: "button", "aria-haspopup": "dialog", "aria-expanded": String(this.fenetreFiltres), html: `${icone("filtres")}<span>Filtres</span>` });
    f.addEventListener("click", (e) => { e.stopPropagation(); this.basculerFiltres(); });
    const b = el("button", { class: "bouton bouton-plein bouton-grand pc-poster", type: "button", onclick: () => this.ouvrir([]), html: `${icone("envoi")}<span>Poster</span>${n ? `<span class="pc-nb">${n}</span>` : ""}` });
    return el("header", { class: "page-tete" }, el("h1", { class: "vue-titre" }, "Calendrier"), periode, el("div", { class: "pc-filtres-ancre" }, f, this.fenetreFiltres ? this.fenetre() : null), b);
  }
  donnees(p) {
    const deplaces = !this.panneau && this.deplacement && !this.deplacement.resultat ? apercuDeplacement(this.proposition()) : new Map();
    return elementsCalendrier({ cartes: this.cartes(), stats: this.studio.stats, nouveaux: new Map(), deplaces, filtres: this.lesFiltres(), debut: p.debut, fin: p.fin });
  }
  dessinerGrille() {
    const f = this.lesFiltres(); const auj = this.auj(); const p = semaines(auj, f.periode, this.decalage); const { jours, parSemaine } = this.donnees(p);
    const habituels = this.config().jours_par_defaut || []; const heures = this.config().heures_par_defaut || {};
    this.zoneGrille.replaceChildren(el("div", { class: "cal-g", role: "grid", "aria-label": `Calendrier, ${textePeriode(p.debut, p.fin, auj)}` },
      el("div", { class: "cal-noms", role: "row" }, ...JOURS.map((j) => el("div", { role: "columnheader" }, j))),
      ...p.semaines.map((sem) => { const t = parSemaine.get(sem.lundi); const ici = sem.lundi === lundiDe(auj);
        const bilan = [t?.vues != null ? `${nb(t.vues)} vues` : null, t?.programmes ? pluriel(t.programmes, "programmé", "programmés") : null, t?.tests ? pluriel(t.tests, "test d'accroches", "tests d'accroches") : null].filter(Boolean).join(" · ");
        return el("section", { class: `cal-s${ici ? " ici" : ""}${sem.lundi < lundiDe(auj) ? " avant" : ""}`, role: "row" }, el("header", { role: "rowheader" }, el("b", {}, nomSemaine(sem.lundi, auj)), el("span", {}, bilan)),
          el("div", { class: "cal-l" }, ...sem.jours.map((j) => this.caseJour(j, jours.get(j) || [], { auj, habituels, heures, moisRef: null })))); })));
    this.suivreTitres();
  }
  evenement(e, fond) {
    const n = super.evenement(e, fond); const b = n.matches(".pc-ev") ? n : n.querySelector(".pc-ev"); const c = this.studio.cartes.get(e.slug);
    if (b) { b.prepend(image(c || { format: e.format })); if (this.enVol?.has(e.slug)) b.classList.add("en-vol"); }
    return n;
  }
  choix() {
    const p = this.panneau; const prets = this.prets(); const go = el("button", { class: "bouton bouton-plein bouton-grand pc-regler", type: "button" });
    const maj = () => { go.disabled = !p.coches.size; go.textContent = p.coches.size ? `Continuer (${p.coches.size})` : "Continuer"; };
    go.addEventListener("click", () => { p.liste = prets.filter((c) => p.coches.has(c.slug)).map((c) => c.slug); p.etape = "regler"; this.completerQuands(); this.vue.afficher(); });
    maj();
    if (!prets.length) return el("div", { class: "boite-vide" }, el("p", {}, "Rien de prêt à poster pour l'instant."));
    return el("div", {}, el("div", { class: "po-liste" }, ...prets.map((c) => { const ok = estProgrammable(c);
      const b = el("button", { class: "po-t", type: "button", "aria-pressed": String(p.coches.has(c.slug)), disabled: ok ? null : true }, image(c), el("span", { class: "po-c", html: icone("coche") }), el("span", { class: "po-b" }, marqueFormat(c), el("strong", {}, c.titre)));
      b.addEventListener("click", () => { if (p.coches.has(c.slug)) p.coches.delete(c.slug); else p.coches.add(c.slug); b.setAttribute("aria-pressed", String(p.coches.has(c.slug))); maj(); }); return b; })),
    el("footer", { class: "boite-pied" }, go));
  }
  dessinerPanneau() {
    const p = this.panneau; const corps = el("div", { class: "pc-panneau-corps" });
    const tete = el("header", {}, el("h2", { tabindex: "-1" }, p.etape === "choix" ? "Tu postes quoi ?" : "Quand et comment ?"), el("button", { class: "bouton-icone pc-fermer", type: "button", "aria-label": "Fermer sans poster", html: icone("fermer"), onclick: () => this.fermerPanneau() }));
    const boite = el("section", { class: `boite pc-panneau pc-boite${p.etape === "choix" ? "" : " large"}`, role: "dialog", "aria-modal": "true", "aria-label": "Poster" }, tete, corps);
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } });
    if (p.etape === "choix") { corps.append(this.choix()); return boite; }
    const zone = el("div", { class: "pc-recap-zone" }); corps.append(zone); const slugs = [...p.liste];
    const opts = { quands: new Map(slugs.map((s) => [s, p.quands.get(s)])), fermer: () => this.fermerPanneau(),
      apres: () => setTimeout(() => { const ok = slugs.filter((x) => ["programme", "publie"].includes(this.studio.cartes.get(x)?.stade)); if (ok.length) { this.panneau = null; this.envoler(ok); } }, 80),
      panneau: { auQuand: (slug, q) => { if (q !== "maintenant") p.quands.set(slug, q); }, avertir: (j) => avertissementJour(j, this.cartes()), mode: p.mode, heures: this.config().heures_par_defaut, joursHabituels: this.config().jours_par_defaut, auj: this.auj(), pris: this.joursPris() } };
    p.poser = (slug, q) => opts.panneau.poser?.(slug, q);
    recapDans(this.studio, zone, (els) => this.api.recap(els || slugs.map((s) => ({ slug: s, quand: "maintenant" }))), opts);
    return boite;
  }

  // Les posts se posent au centre, puis chacun file droit sur son jour.
  async envoler(slugs) {
    const cs = slugs.map((k) => this.studio.cartes.get(k)).sort((a, b) => String(a.publication_quand).localeCompare(String(b.publication_quand)));
    const j1 = lireQuand(cs[0].publication_quand).jour; const f = this.lesFiltres();
    this.decalage = 0; for (let k = 0; k < 8; k++) { const p = semaines(this.auj(), f.periode, k); if (j1 >= p.debut && j1 <= p.fin) { this.decalage = k; break; } }
    this.vue.edition = null;
    const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.enVol = calme ? null : new Set(slugs); this.vue.afficher();
    const dire = () => annoncer(`${pluriel(cs.length, "post programmé", "posts programmés")}.`);
    if (calme) { dire(); return; }
    const image2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await image2();
    const cible = (c) => document.querySelector(`.cal .pc-ev[data-slug="${CSS.escape(c.slug)}"]`);
    cible(cs[0])?.closest(".cal-s")?.scrollIntoView({ block: "center" }); await image2();
    const W = innerWidth, H = innerHeight, L = 168, T = 236; const ciel = el("div", { class: "ciel", "aria-hidden": "true" }); document.body.append(ciel);
    const n = cs.length; const ecart = Math.min(190, (W - 320) / n);
    await Promise.all(cs.map(async (c, i) => {
      const x0 = W / 2 + (i - (n - 1) / 2) * ecart, y0 = H / 2; const q = lireQuand(c.publication_quand);
      const v = el("div", { class: "ciel-c" }, image(c), el("span", {}, el("b", {}, `${Number(q.jour.slice(8))}/${q.jour.slice(5, 7)} · ${q.heure}`), c.titre)); ciel.append(v);
      const tr = (x, y, r, s) => `translate(${x - L / 2}px, ${y - T / 2}px) rotate(${r}deg) scale(${s})`; const r0 = (i - (n - 1) / 2) * 5;
      await v.animate([{ transform: tr(x0, H + T, r0 * 3, .8), opacity: 0 }, { transform: tr(x0, y0, r0, 1), opacity: 1 }], { duration: 620, delay: i * 90, easing: "cubic-bezier(.16,1,.3,1)", fill: "both" }).finished;
      await new Promise((r) => setTimeout(r, 180 + i * 130));
      const but = cible(c); if (!but) { await v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).finished; return; }
      const b = but.getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2; const fin = Math.max(.28, b.height / T);
      await v.animate([{ transform: tr(x0, y0, r0, 1) }, { transform: tr(cx, cy, 0, fin) }], { duration: 620, fill: "forwards", easing: "cubic-bezier(.6,0,.2,1)" }).finished;
      this.enVol?.delete(c.slug); const la = cible(c); la?.classList.remove("en-vol"); la?.classList.add("atterri");
      await v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished;
    })).catch(() => {});
    this.enVol = null; ciel.remove(); document.querySelectorAll(".en-vol").forEach((x) => x.classList.remove("en-vol")); dire();
  }
}
