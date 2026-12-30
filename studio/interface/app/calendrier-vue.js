// Interface « braise » (studio de Yoan, 19/12/2026) : Poster, le calendrier seul, un bouton qui ouvre la fenêtre de
// préparation, et l'envol des posts vers leurs jours. Tout le reste (récapitulatif, réglages, test d'accroches, déplacer un
// post programmé) vient de la page d'avant (PagePoster).
// Programmation en arrière-plan (Yoan, 22/12/2026 : « l'animation dès qu'on programme, la programmation en fond, une
// alerte s'il y a une erreur ») : au clic, la fenêtre se ferme, chaque post (chaque essai d'un test) s'envole à sa place
// avec l'état « envoi en cours », le serveur programme en fond. Fini : l'état disparaît. Pas parti : la carte revient dans
// les prêts, une alerte le dit, avec « Réessayer » (le même réglage) et « Fermer ». L'état vient des cartes du serveur (la
// file des actions, relue au redémarrage) ; ce qui est gardé ici ne sert qu'entre le clic et la réponse du serveur.
import { PagePoster } from "./poster.js";
import { el, icone, annoncer, pluriel } from "./outils.js";
import { recapDans, itemResultat } from "./programmer.js";
import { semaines, textePeriode, nomSemaine, avertissementJour, lundiDe, PERIODES, elementsCalendrier, apercuDeplacement, estProgrammable, jourDe } from "./calendrier.js";
import { lireQuand } from "./programmes.js";
import { image, marqueFormat } from "./accueil.js";
import { boutonDejaPoste, peutDejaPoste } from "./deja-poste.js";
const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const nb = (n) => Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, "\u00a0");
// L'heure qu'il est à Zurich (« tout de suite » se place à cette heure dans la grille).
function maintenantZurich() {
  const x = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  return `${jourDe()} ${x.find((k) => k.type === "hour").value}:${x.find((k) => k.type === "minute").value}`;
}
const placeDe = (p) => (p.essais ? { essais: p.essais } : { quand: p.quand === "maintenant" ? maintenantZurich() : p.quand });
// Les cartes d'une place : un post, ou chaque version d'un reel d'essai (mêmes clés que dans la grille ; les versions d'un
// même jour visent le même bloc, data-cles).
const vols = (p) => (p.essais ? p.essais.map((v, i) => ({ cle: `t:${p.slug}:${v.id}`, quand: v.quand, nom: `Version ${Number(String(v.id).slice(1)) || i + 1}` }))
  : [{ cle: p.slug, quand: p.quand === "maintenant" ? maintenantZurich() : p.quand, nom: null }]);

export class Calendrier extends PagePoster {
  rendre({ meme = true } = {}) {
    const s = this.studio;
    if (!meme) { this.deplacement = null; this.enVol = null; this.testOuvert = null; }
    // Depuis un dossier (« Ouvrir Poster ») ; depuis un test d'accroches, pré-rempli à l'heure de la gagnante.
    if (s.sel.vers) { const k = s.sel.vers, q = s.sel.vers_quand; delete s.sel.vers; delete s.sel.vers_quand; const c = s.cartes.get(k); if (c && estProgrammable(c)) { if (q) this.programmerGagnante(k, q); else this.ouvrir([k]); } }
    const ouvert = Boolean(this.panneau);
    this.vue.edition = ouvert ? "poster" : this.deplacement && !this.deplacement.resultat ? "deplacer" : null;
    this.zoneGrille = el("div", { class: "pc-grille-zone" }); this.zoneDeplacer = el("div", { class: "pc-dep-zone" });
    this.dessinerGrille(); this.dessinerDeplacer();
    return el("article", { class: "vue pc-vue cal" }, this.tete(), this.alertesEnvoi(), this.bandeTests(), this.zoneDeplacer, this.zoneGrille, ouvert ? el("div", { class: "boite-fond" }, this.dessinerPanneau()) : null);
  }

  // ---------------------------------------------------------------- envoi en arrière-plan
  locaux() { return (this._locaux ||= new Map()); }      // slug -> { slug, titre, format, quand | essais, reprise, id? }
  ratesLocaux() { return (this._rates ||= new Map()); }  // slug -> { titre, message, place, reprise } : refusé avant de partir
  reprises() { return (this._reprises ||= new Map()); }  // slug -> ce qui était réglé au clic (« Réessayer » le remet)

  // Ce qui part en ce moment : les cartes du serveur (envoi en cours), et, entre le clic et la réponse, ce qui vient d'être
  // cliqué. Un envoi local s'efface dès que la carte du serveur le connaît (même identifiant) ou que le contenu est à sa
  // place ; un envoi fini sans rien à dire est annoncé.
  envoisEnCours() {
    const m = new Map();
    for (const [k, l] of this.locaux()) {
      const c = this.studio.cartes.get(k);
      if (!c) { this.locaux().delete(k); continue; }
      if (l.id && (c.envoi?.id === l.id || (!c.envoi && Date.now() - l.repondu > 4000))) { this.locaux().delete(k); continue; }
      m.set(k, placeDe(l));
    }
    const enCours = new Set();
    for (const c of this.cartes()) {
      if (c.envoi?.etat !== "en_cours") continue;
      enCours.add(c.slug);
      if (!m.has(c.slug)) m.set(c.slug, placeDe(c.envoi));
    }
    // Annonce de fin : un envoi suivi qui n'est plus en cours, contenu programmé, rien à dire.
    for (const k of this._suivis || []) {
      const c = this.studio.cartes.get(k);
      if (!enCours.has(k) && !this.locaux().has(k) && c && !c.envoi && ["programme", "publie"].includes(c.stade)) annoncer(c.test_accroches ? `« ${c.titre} » : son reel d'essai est programmé.` : `« ${c.titre} » est programmé.`);
    }
    this._suivis = new Set([...enCours, ...this.locaux().keys()]);
    return m;
  }

  // Au clic sur « Programmer » : la fenêtre se ferme, les cartes s'envolent, l'envoi part. Une erreur avant que le serveur
  // l'ait pris (récapitulatif trop vieux, plus de connexion) : rien n'est parti, la carte revient avec l'alerte.
  envoyerEnFond({ places, reprise, envoyer }) {
    this.panneau = null; this.vue.edition = null;
    for (const p of places) {
      this.locaux().set(p.slug, { ...p });
      this.ratesLocaux().delete(p.slug);
      if (reprise) this.reprises().set(p.slug, reprise);
    }
    this.envoler(places);
    envoyer().then((r) => {
      for (const p of places) { const l = this.locaux().get(p.slug); if (l) { l.id = r.envoi; l.repondu = Date.now(); } }
      if (this.vue.edition !== "envol") this.majGrille();
    }, (e) => {
      for (const p of places) {
        this.locaux().delete(p.slug);
        this.ratesLocaux().set(p.slug, { titre: p.titre, message: e.message, place: p });
      }
      this.vue.afficher();
    });
  }

  // Les alertes : ce qui n'est pas parti (« Réessayer », « Fermer »), et ce qui est parti avec quelque chose à lire
  // (simulation, une plateforme refusée, le mot pas branché) avec ses boutons habituels et « Fermer ».
  alertesEnvoi() {
    const items = [];
    // « Réessayer » seulement quand on sait que rien n'est parti : refusé avant l'envoi (bloqué, pas envoyé), refusé avant
    // que le serveur prenne l'envoi, ou coupé par un redémarrage (même réglage, même clé d'envoi : jamais en double). Une
    // erreur pendant l'envoi (« je ne sais pas si c'est parti, ne relance pas ») n'a que « Fermer ».
    for (const [k, x] of this.ratesLocaux()) items.push({ slug: k, titre: x.titre, etat: "echec", reessayer: true, resultat: { slug: k, statut: "erreur", message: x.message }, place: x.place });
    for (const c of this.cartes()) {
      if (!c.envoi || !["echec", "a_voir"].includes(c.envoi.etat) || this.ratesLocaux().has(c.slug)) continue;
      items.push({ slug: c.slug, titre: c.titre, etat: c.envoi.etat, id: c.envoi.id, resultat: c.envoi.resultat, place: { slug: c.slug, ...c.envoi },
        reessayer: c.envoi.etat === "echec" && (["bloque", "pas_envoye"].includes(c.envoi.resultat?.statut) || c.envoi.resultat?.interrompu === true) });
    }
    if (!items.length) return null;
    const lu = async (x) => {
      this.ratesLocaux().delete(x.slug);
      if (x.id) { try { await this.api.envoiVu(x.id, x.slug); } catch (e) { annoncer(e.message, "erreur"); } }
      this.vue.afficher();
    };
    const rates = items.filter((x) => x.etat === "echec").length;
    return el("section", { class: "pc-alertes", role: "alert", "aria-label": rates ? "Pas programmé" : "Après ta programmation" },
      ...items.map((x) => {
        const quand = x.place?.essais?.[0]?.quand || x.place?.quand || null;
        const li = itemResultat(this.studio, x.resultat || { slug: x.slug, statut: "erreur" }, { quand }, x.titre);
        const fermer = el("button", { class: "bouton bouton-petit", type: "button" }, x.etat === "echec" ? "Fermer" : "Compris");
        fermer.addEventListener("click", () => lu(x));
        const pied = el("div", { class: "pc-alerte-pied" }, fermer);
        if (x.reessayer) {
          const re = el("button", { class: "bouton bouton-plein bouton-petit", type: "button" }, "Réessayer");
          re.addEventListener("click", async () => {
            re.disabled = true;
            await lu(x);
            const c = this.studio.cartes.get(x.slug);
            if (!c || !estProgrammable(c)) { annoncer("Ce contenu ne peut plus se programmer d'ici pour l'instant.", "erreur"); return; }
            const q = x.place?.essais ? null : x.place?.quand && x.place.quand !== "maintenant" ? x.place.quand : null;
            this.ouvrir([x.slug], q ? new Map([[x.slug, q]]) : new Map(), this.reprises().get(x.slug) || null);
          });
          pied.prepend(re);
        }
        // Ce que l'outil a dit (« le message ci-dessous dit ce qui coince ») : sous la phrase, quand rien n'est parti.
        // (sans le code de l'outil en tête : « VALIDATION_REFUSEE : »).
        const dit = String(x.resultat?.detail || "").replace(/^[A-Z][A-Z_]{3,}\s*:\s*/, "").trim();
        const detail = x.etat === "echec" && dit ? el("p", { class: "pc-alerte-detail" }, dit) : null;
        return el("article", { class: `pc-alerte pc-alerte-${x.etat}`, dataset: { slug: x.slug } }, el("ul", { class: "recap-resultats" }, li), detail, pied);
      }));
  }
  // La grille redessinée garde le défilement de la colonne (WebKit la remet en haut quand son contenu est remplacé : pendant
  // l'envol, les cartes partaient vers des cases qui avaient bougé).
  majGrille() {
    if (!this.zoneGrille?.isConnected) return;
    const r = this.vue.racine, garde = r?.scrollTop;
    this.dessinerGrille();
    if (r && garde != null) r.scrollTop = garde;
  }
  // Un contenu qui part en ce moment n'est plus dans les prêts (il est déjà à sa place).
  prets() { const l = this.locaux(); return super.prets().filter((c) => !l.has(c.slug)); }
  tete() {
    const n = this.prets().filter(estProgrammable).length; const periode = this.barrePeriode();
    const f = el("button", { class: "bouton pc-filtres-bouton", type: "button", "aria-haspopup": "dialog", "aria-expanded": String(this.fenetreFiltres), html: `${icone("filtres")}<span>Filtres</span>` });
    f.addEventListener("click", (e) => { e.stopPropagation(); this.basculerFiltres(); });
    const b = el("button", { class: "bouton bouton-plein bouton-grand pc-poster", type: "button", onclick: () => this.ouvrir([]), html: `${icone("envoi")}<span>Poster</span>${n ? `<span class="pc-nb">${n}</span>` : ""}` });
    return el("header", { class: "page-tete" }, el("h1", { class: "vue-titre" }, "Calendrier"), periode, el("div", { class: "pc-filtres-ancre" }, f, this.fenetreFiltres ? this.fenetre() : null), b);
  }
  donnees(p) {
    const deplaces = !this.panneau && this.deplacement && !this.deplacement.resultat ? apercuDeplacement(this.proposition()) : new Map();
    return elementsCalendrier({ cartes: this.cartes(), stats: this.studio.stats, nouveaux: new Map(), deplaces, envois: this.envoisEnCours(), filtres: this.lesFiltres(), debut: p.debut, fin: p.fin });
  }
  dessinerGrille() {
    const f = this.lesFiltres(); const auj = this.auj(); const p = semaines(auj, f.periode, this.decalage); const { jours, parSemaine } = this.donnees(p);
    const habituels = this.config().jours_par_defaut || []; const heures = this.config().heures_par_defaut || {};
    this.zoneGrille.replaceChildren(el("div", { class: "cal-g", role: "grid", "aria-label": `Calendrier, ${textePeriode(p.debut, p.fin, auj)}` },
      el("div", { class: "cal-noms", role: "row" }, ...JOURS.map((j) => el("div", { role: "columnheader" }, j))),
      ...p.semaines.map((sem) => { const t = parSemaine.get(sem.lundi); const ici = sem.lundi === lundiDe(auj);
        const bilan = [t?.vues != null ? `${nb(t.vues)} vues` : null, t?.programmes ? pluriel(t.programmes, "programmé", "programmés") : null, t?.tests ? pluriel(t.tests, "reel d'essai", "reels d'essai") : null].filter(Boolean).join(" · ");
        return el("section", { class: `cal-s${ici ? " ici" : ""}${sem.lundi < lundiDe(auj) ? " avant" : ""}`, role: "row" }, el("header", { role: "rowheader" }, el("b", {}, nomSemaine(sem.lundi, auj)), el("span", {}, bilan)),
          el("div", { class: "cal-l" }, ...sem.jours.map((j) => this.caseJour(j, jours.get(j) || [], { auj, habituels, heures, moisRef: null })))); })));
    this.suivreTitres();
  }
  evenement(e, fond) {
    const n = super.evenement(e, fond); const b = n.matches(".pc-ev") ? n : n.querySelector(".pc-ev"); const c = this.studio.cartes.get(e.slug);
    if (b) { b.prepend(image(c || { format: e.format })); if ((e.cles || [e.cle]).some((k) => this.enVol?.has(k))) b.classList.add("en-vol"); }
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
      b.addEventListener("click", () => { if (p.coches.has(c.slug)) p.coches.delete(c.slug); else p.coches.add(c.slug); b.setAttribute("aria-pressed", String(p.coches.has(c.slug))); maj(); });
      // Posté depuis l'appli (29/12/2026) : « Je l'ai déjà posté » sous la vignette, hors du bouton qui la coche.
      return peutDejaPoste(c) ? el("div", { class: "po-bloc" }, b, boutonDejaPoste(this.vue, c, { petit: true })) : b; })),
    el("footer", { class: "boite-pied" }, go));
  }
  dessinerPanneau() {
    const p = this.panneau; const corps = el("div", { class: "pc-panneau-corps" });
    const tete = el("header", {}, el("h2", { tabindex: "-1" }, p.etape === "choix" ? "Tu postes quoi ?" : "Quand et comment ?"), el("button", { class: "bouton-icone pc-fermer", type: "button", "aria-label": "Fermer sans poster", html: icone("fermer"), onclick: () => this.fermerPanneau() }));
    const boite = el("section", { class: `boite pc-panneau pc-boite${p.etape === "choix" ? "" : " large"}`, role: "dialog", "aria-modal": "true", "aria-label": "Poster" }, tete, corps);
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } });
    if (p.etape === "choix") { corps.append(this.choix()); return boite; }
    const zone = el("div", { class: "pc-recap-zone" }); corps.append(zone); const slugs = [...p.liste];
    const opts = { quands: new Map(slugs.map((s) => [s, p.quands.get(s)])), fermer: () => this.fermerPanneau(), reprise: p.reprise || null,
      fond: (x) => this.envoyerEnFond(x),
      panneau: { auQuand: (slug, q) => { if (q !== "maintenant") p.quands.set(slug, q); }, avertir: (j) => avertissementJour(j, this.cartes()), mode: p.mode, heures: this.config().heures_par_defaut, joursHabituels: this.config().jours_par_defaut, auj: this.auj(), pris: this.joursPris() } };
    p.poser = (slug, q) => opts.panneau.poser?.(slug, q);
    recapDans(this.studio, zone, (els) => this.api.recap(els || slugs.map((s) => ({ slug: s, quand: "maintenant" }))), opts);
    return boite;
  }

  // Les posts se posent au centre, puis chacun file droit sur sa place (chaque essai d'un test sur la sienne). places :
  // [{ slug, titre, quand | essais }], celles du clic.
  async envoler(places) {
    const vs = places.flatMap((p) => vols(p).map((v) => ({ ...v, c: this.studio.cartes.get(p.slug) || { slug: p.slug, titre: p.titre, format: p.format } })))
      .filter((v) => lireQuand(v.quand)).sort((a, b) => a.quand.localeCompare(b.quand));
    if (!vs.length) return;
    const j1 = lireQuand(vs[0].quand).jour; const f = this.lesFiltres();
    this.decalage = 0; for (let k = 0; k < 8; k++) { const p = semaines(this.auj(), f.periode, k); if (j1 >= p.debut && j1 <= p.fin) { this.decalage = k; break; } }
    this.vue.edition = null;
    const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.enVol = calme ? null : new Set(vs.map((v) => v.cle)); this.vue.afficher();
    const n = places.length;
    const dire = () => annoncer(places.some((p) => p.essais) && n === 1 ? `Reel d'essai en cours d'envoi : ${places[0].essais.length} versions.` : `${pluriel(n, "post en cours d'envoi", "posts en cours d'envoi")}.`);
    if (calme) { dire(); return; }
    // Pendant le vol, la page ne se redessine pas sous les cartes (la carte du test qui arrive au-dessus décalait la grille,
    // les cartes se posaient à côté) : redessinée une fois tout posé.
    this.vue.edition = "envol";
    const image2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await image2();
    const cible = (v) => document.querySelector(`.cal .pc-ev[data-cle="${CSS.escape(v.cle)}"], .cal .pc-ev[data-cles~="${CSS.escape(v.cle)}"]`);
    cible(vs[0])?.closest(".cal-s")?.scrollIntoView({ block: "center" }); await image2();
    const W = innerWidth, H = innerHeight, L = 168, T = 236; const ciel = el("div", { class: "ciel", "aria-hidden": "true" }); document.body.append(ciel);
    const m = vs.length; const ecart = Math.min(190, (W - 320) / m);
    await Promise.all(vs.map(async (x, i) => {
      const x0 = W / 2 + (i - (m - 1) / 2) * ecart, y0 = H / 2; const q = lireQuand(x.quand);
      const v = el("div", { class: "ciel-c" }, image(x.c), el("span", {}, el("b", {}, `${x.nom ? `${x.nom} · ` : ""}${Number(q.jour.slice(8))}/${q.jour.slice(5, 7)} · ${q.heure}`), x.c.titre)); ciel.append(v);
      const tr = (a, b, r, s) => `translate(${a - L / 2}px, ${b - T / 2}px) rotate(${r}deg) scale(${s})`; const r0 = (i - (m - 1) / 2) * 5;
      await v.animate([{ transform: tr(x0, H + T, r0 * 3, .8), opacity: 0 }, { transform: tr(x0, y0, r0, 1), opacity: 1 }], { duration: 620, delay: i * 90, easing: "cubic-bezier(.16,1,.3,1)", fill: "both" }).finished;
      await new Promise((r) => setTimeout(r, 180 + i * 130));
      const but = cible(x); if (!but) { await v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).finished; return; }
      const b = but.getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2; const fin = Math.max(.28, b.height / T);
      await v.animate([{ transform: tr(x0, y0, r0, 1) }, { transform: tr(cx, cy, 0, fin) }], { duration: 620, fill: "forwards", easing: "cubic-bezier(.6,0,.2,1)" }).finished;
      // Le bloc de plusieurs versions se montre quand la dernière y est posée.
      this.enVol?.delete(x.cle); const la = cible(x); if (la && !(la.dataset.cles || "").split(" ").some((k) => this.enVol?.has(k))) { la.classList.remove("en-vol"); la.classList.add("atterri"); }
      await v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished;
    })).catch(() => {});
    this.enVol = null; ciel.remove(); document.querySelectorAll(".en-vol").forEach((x) => x.classList.remove("en-vol")); dire();
    if (this.vue.edition === "envol") { this.vue.edition = null; this.vue.afficher(); }
  }
}
