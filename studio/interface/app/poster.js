// La page « Poster » en calendrier (direction A validée par Yoan le 04/12/2026 ; réglage `poster_calendrier` du fichier
// du client, faux chez Romain : chez lui, l'ancienne page reste, vue.js vuePublier).
//
// - Une grille de semaines (lundi à dimanche) : ce qui est publié avec ses vues, ce qui est programmé (heure,
//   plateformes), les déclinaisons prévues en pointillé, et, pendant le réglage, les contenus « nouveau » à leur place.
// - Les filtres (période, statut, format, plateforme) vivent dans une petite fenêtre ouverte par « Filtres » ; ce qui
//   est choisi s'écrit côté serveur et redevient le défaut à chaque ouverture.
// - « Prêts à poster » au-dessus de la grille : un contenu se glisse sur un jour (à l'heure habituelle de son format),
//   ou s'ouvre d'un clic ou au clavier (le glisser n'est jamais le seul moyen). Une vidéo YouTube y est, grisée.
// - « Poster des contenus » ouvre le panneau de droite : le choix des contenus, puis le récapitulatif de toujours
//   (programmer.js, mêmes contrôles, même route, même clic) rangé en « pour les N » et en contenus dépliables.
//   Rien ne part sans le clic sur « Programmer ».
// Classes préfixées « pc- » : aucune n'est partagée avec le reste de l'interface.
import { el, icone, annoncer, pluriel } from "./outils.js";
import { recapDans } from "./programmer.js";
import { svgFormat, formatsActifs, infoFormat } from "./formats.js";
import {
  semaines, textePeriode, nomSemaine, elementsCalendrier, normaliserFiltres, filtresParDefaut, ecartsAuDefaut,
  PERIODES, STATUTS, PLATEFORMES, estPret, estProgrammable, RAISON_YOUTUBE, quandDepose, appliquerLot, avertissementJour,
  heureHabituelle, jourDe, lireQuand, lundiDe,
} from "./calendrier.js";

const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const NOMS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const fNombre = new Intl.NumberFormat("fr-FR");
const nombre = (n) => fNombre.format(n).replace(/[  ]/g, " ");
const nomFormatCourt = (f) => (f === "carrousel" ? "Carrousel" : f === "youtube" ? "YouTube" : "Reel");

export class PagePoster {
  constructor(vue) {
    this.vue = vue; this.studio = vue.studio; this.api = vue.api;
    this.decalage = 0;
    this.filtres = null;           // lus dans l'état du studio (poster_filtres), écrits par le serveur
    this.panneau = null;           // { etape: "choix" | "regler", liste: [slug], quands: Map, mode, coches: Set }
    this.fenetreFiltres = false;
    this.glisse = null;            // slug du contenu glissé
  }

  // ---------------------------------------------------------------- données
  cartes() { return [...this.studio.cartes.values()]; }
  prets() {
    const ordre = { reel: 0, carrousel: 1, youtube: 2 };
    return this.cartes().filter(estPret).sort((a, b) => (ordre[a.format] ?? 3) - (ordre[b.format] ?? 3) || a.titre.localeCompare(b.titre, "fr"));
  }
  lesFiltres() {
    if (!this.filtres) this.filtres = normaliserFiltres(this.studio.posterFiltres || null, { formats: formatsActifs().map((f) => f.id) });
    return this.filtres;
  }
  auj() { return jourDe(); }
  // Les jours déjà pris par un post programmé (le bloc « pour les N » ne met jamais deux posts le même jour).
  joursPris() {
    return new Set(this.cartes().filter((c) => c.stade === "programme").map((c) => lireQuand(c.publication_quand)?.jour).filter(Boolean));
  }
  config() { return this.studio.config || {}; }

  // ---------------------------------------------------------------- page
  rendre() {
    const s = this.studio;
    // Arrivé depuis « Vidéo montée » ou « Images » (bouton « Ouvrir Poster ») : ce contenu s'ouvre dans le panneau.
    if (s.sel.vers) {
      const k = s.sel.vers; delete s.sel.vers;
      const c = s.cartes.get(k);
      if (c && estProgrammable(c)) this.ouvrir([k]);
    }
    const ouvert = Boolean(this.panneau);
    this.vue.edition = ouvert ? "poster" : null;
    const article = el("article", { class: `vue pc-vue${ouvert ? " pc-avec-panneau" : ""}` });
    if (ouvert) {
      this.zoneGrille = el("div", { class: "pc-fond" });
      this.dessinerFond();
      article.append(el("div", { class: "pc-scene" }, this.zoneGrille, this.dessinerPanneau()));
    } else {
      this.zoneGrille = el("div", { class: "pc-grille-zone" });
      this.dessinerGrille();
      article.append(this.tete(), this.tiroir(), this.barrePeriode(), this.zoneGrille);
    }
    return article;
  }

  // Redessine seulement la grille (un quand qui change pendant le réglage, un filtre).
  majGrille() {
    if (!this.zoneGrille?.isConnected) return;
    if (this.panneau) this.dessinerFond(); else this.dessinerGrille();
  }

  tete() {
    const f = this.lesFiltres();
    const n = ecartsAuDefaut(f);
    const programmables = this.prets().filter(estProgrammable).length;
    const bFiltres = el("button", { class: `bouton pc-filtres-bouton${n ? " pc-filtres-change" : ""}`, type: "button", "aria-haspopup": "dialog",
      "aria-expanded": String(this.fenetreFiltres), "aria-controls": "pc-filtres", "aria-label": n ? `Filtres, ${pluriel(n, "réglage changé", "réglages changés")}` : "Filtres",
      html: `${icone("filtres")}<span>Filtres</span>${n ? '<span class="pc-point" aria-hidden="true"></span>' : ""}` });
    bFiltres.addEventListener("click", (e) => { e.stopPropagation(); this.basculerFiltres(bFiltres); });
    const bPoster = el("button", { class: "bouton bouton-plein pc-poster", type: "button", disabled: programmables ? null : true,
      html: `${icone("envoi")}<span>Poster des contenus</span>${programmables ? `<span class="pc-nb">${programmables}</span>` : ""}` });
    bPoster.addEventListener("click", () => this.ouvrir([]));
    const zone = el("div", { class: "pc-tete-boutons" }, el("div", { class: "pc-filtres-ancre" }, bFiltres, this.fenetreFiltres ? this.fenetre(bFiltres) : null), bPoster);
    return el("div", {}, ...this.vue.entete("Poster").slice(0, 1),
      el("header", { class: "vue-tete pc-tete" },
        el("div", {}, el("h1", { class: "vue-titre" }, "Poster"),
          el("p", { class: "pc-sous" }, "Tes semaines d'un coup d'œil. Glisse un contenu prêt sur un jour, ou prépares-en plusieurs ensemble. Rien ne part sans ton clic.")),
        zone));
  }

  // ---------------------------------------------------------------- filtres (petite fenêtre)
  basculerFiltres() {
    this.fenetreFiltres = !this.fenetreFiltres;
    if (!this.fenetreFiltres) this.oublierDehors();
    this.vue.afficher();
    if (this.fenetreFiltres) setTimeout(() => document.querySelector("#pc-filtres input:checked, #pc-filtres input")?.focus(), 30);
    else setTimeout(() => document.querySelector(".pc-filtres-bouton")?.focus(), 30);
  }

  fenetre() {
    const f = this.lesFiltres();
    const fermer = () => { this.fenetreFiltres = false; this.oublierDehors(); this.vue.afficher(); setTimeout(() => document.querySelector(".pc-filtres-bouton")?.focus(), 30); };
    // Un clic ailleurs referme la fenêtre (un seul écouteur à la fois, même quand la page se redessine).
    this.oublierDehors();
    const dehors = (e) => { if (!e.target.closest?.("#pc-filtres, .pc-filtres-bouton")) fermer(); };
    this._dehors = dehors;
    setTimeout(() => { if (this._dehors === dehors) document.addEventListener("click", dehors, true); }, 0);
    const changer = async (nouveau) => {
      this.filtres = normaliserFiltres(nouveau, { formats: formatsActifs().map((x) => x.id) });
      this.studio.posterFiltres = this.filtres;
      if (nouveau.periode !== f.periode) this.decalage = 0;
      this.vue.afficher();
      setTimeout(() => document.querySelector(`#pc-filtres [data-cle="${CSS.escape(dernier)}"]`)?.focus(), 30);
      try { const r = await this.api.posterFiltres(this.filtres); this.filtres = r.filtres; this.studio.posterFiltres = r.filtres; }
      catch (e) { annoncer(e.message, "erreur"); }
    };
    let dernier = "";
    const periode = el("fieldset", { class: "pc-filtres-groupe" }, el("legend", {}, "Période"),
      el("div", { class: "pc-segment" }, ...PERIODES.map((p) => {
        const r = el("input", { type: "radio", name: "pc-periode", value: p.id, checked: f.periode === p.id ? true : null, "data-cle": `periode:${p.id}` });
        r.addEventListener("change", () => { dernier = `periode:${p.id}`; changer({ ...f, periode: p.id }); });
        return el("label", { class: "pc-seg" }, r, el("span", {}, p.nom));
      })));
    const cases = (titre, groupe, liste) => el("fieldset", { class: "pc-filtres-groupe" }, el("legend", {}, titre),
      el("div", { class: "pc-cases" }, ...liste.map((x) => {
        const k = `${groupe}:${x.id}`;
        const c = el("input", { type: "checkbox", checked: f.sans[groupe].includes(x.id) ? null : true, "data-cle": k });
        c.addEventListener("change", () => {
          dernier = k;
          const sans = new Set(f.sans[groupe]);
          if (c.checked) sans.delete(x.id); else sans.add(x.id);
          changer({ ...f, sans: { ...f.sans, [groupe]: [...sans] } });
        });
        return el("label", { class: "pc-fcase" }, c, x.marque || null, el("span", {}, x.nom));
      })));
    const formats = formatsActifs().map((x) => ({ id: x.id, nom: x.nom, marque: el("span", { class: `pc-f p-${x.plateforme}`, "aria-hidden": "true", html: svgFormat(x.id, 11) }) }));
    const statuts = STATUTS.map((x) => ({ ...x, marque: el("span", { class: `pc-ech pc-ech-${x.id}`, "aria-hidden": "true" }) }));
    const plateformes = PLATEFORMES.filter((p) => p.id !== "youtube" || formats.some((x) => x.id === "youtube"));
    const depart = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", disabled: ecartsAuDefaut(f) ? null : true, "data-cle": "depart" }, "Revenir au départ");
    depart.addEventListener("click", () => { dernier = "depart"; changer(filtresParDefaut()); });
    const ok = el("button", { class: "bouton bouton-petit", type: "button" }, "Fermer");
    ok.addEventListener("click", fermer);
    const boite = el("div", { class: "pop pc-filtres-pop", id: "pc-filtres", role: "dialog", "aria-label": "Filtres du calendrier" },
      periode, cases("Statut", "statuts", statuts), cases("Format", "formats", formats), cases("Où", "plateformes", plateformes),
      el("p", { class: "pc-filtres-note doux" }, "Ce que tu choisis ici est gardé : tu retrouves le calendrier comme ça la prochaine fois."),
      el("div", { class: "pc-filtres-pied" }, depart, ok));
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermer(); } });
    return boite;
  }

  oublierDehors() { if (this._dehors) document.removeEventListener("click", this._dehors, true); this._dehors = null; }

  // ---------------------------------------------------------------- tiroir des prêts
  tiroir() {
    const f = this.lesFiltres();
    const prets = this.prets();
    if (f.sans.statuts.includes("a_poster")) return null;
    const corps = prets.length ? prets.map((c) => this.carteprete(c))
      : [el("p", { class: "vide-doux pc-tiroir-vide" }, "Rien de prêt pour l'instant : une vidéo montée ou un carrousel mis en page arrive ici.")];
    const n = prets.filter(estProgrammable).length;
    return el("section", { class: "pc-tiroir", "aria-label": "Prêts à poster" },
      el("div", { class: "pc-tiroir-tete" }, el("h2", {}, "Prêts à poster"),
        el("span", {}, n ? `${pluriel(n, "contenu", "contenus")}. Glisse-${n > 1 ? "les" : "le"} sur un jour, ou clique pour ${n > 1 ? "les" : "le"} préparer.` : "Rien à programmer pour l'instant.")),
      el("div", { class: "pc-tiroir-liste" }, ...corps));
  }

  carteprete(c) {
    const ok = estProgrammable(c);
    const plateforme = infoFormat(c.format).plateforme;
    const image = c.vignette ? el("img", { class: `pc-vig pc-vig-${c.format}`, src: c.vignette, alt: "", loading: "lazy" }) : el("span", { class: `pc-vig pc-vig-${c.format} pc-vig-vide`, "aria-hidden": "true" });
    image.addEventListener?.("error", () => image.replaceWith(el("span", { class: `pc-vig pc-vig-${c.format} pc-vig-vide`, "aria-hidden": "true" })), { once: true });
    const sous = c.format === "youtube" ? RAISON_YOUTUBE : c.format === "carrousel" ? "Carrousel mis en page" : "Reel monté";
    const b = el("button", { class: `pc-pret p-${plateforme}${ok ? "" : " pc-pret-grise"}`, type: "button", draggable: ok ? "true" : null,
      "aria-disabled": ok ? null : "true", dataset: { slug: c.slug },
      "aria-label": ok ? `${c.titre}, ${nomFormatCourt(c.format).toLowerCase()} prêt : préparer pour le poster` : `${c.titre}, vidéo YouTube : ${RAISON_YOUTUBE}` },
    image, el("span", { class: "pc-pret-txt" }, el("b", {}, c.titre), el("small", {}, sous)),
    ok ? el("span", { class: "pc-poignee", "aria-hidden": "true", html: icone("poignee") }) : null);
    if (ok) {
      b.addEventListener("click", () => this.ouvrir([c.slug]));
      b.addEventListener("dragstart", (e) => {
        this.glisse = c.slug;
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData("text/plain", c.slug);
        b.classList.add("pc-tire");
        this.zoneGrille?.classList.add("pc-en-glisse");
      });
      b.addEventListener("dragend", () => { this.glisse = null; b.classList.remove("pc-tire"); this.zoneGrille?.classList.remove("pc-en-glisse"); });
    } else {
      b.addEventListener("click", () => annoncer(`Une vidéo YouTube ${RAISON_YOUTUBE.charAt(0).toLowerCase()}${RAISON_YOUTUBE.slice(1)} Tu la mets toi-même sur ta chaîne, depuis sa vidéo montée.`));
    }
    return b;
  }

  barrePeriode() {
    const f = this.lesFiltres();
    const p = semaines(this.auj(), f.periode, this.decalage);
    const unite = PERIODES.find((x) => x.id === p.periode)?.unite === "mois" ? "mois" : "semaine";
    const avant = el("button", { class: "bouton-icone pc-nav", type: "button", "aria-label": unite === "mois" ? "Mois d'avant" : "Semaine d'avant", html: icone("gauche") });
    const apres = el("button", { class: "bouton-icone pc-nav", type: "button", "aria-label": unite === "mois" ? "Mois d'après" : "Semaine d'après", html: icone("fleche") });
    avant.addEventListener("click", () => { this.decalage -= 1; this.majPeriode(); });
    apres.addEventListener("click", () => { this.decalage += 1; this.majPeriode(); });
    const ici = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", hidden: this.decalage ? null : true }, "Revenir à aujourd'hui");
    ici.addEventListener("click", () => { this.decalage = 0; this.majPeriode(); });
    this.textePeriode = el("span", { class: "pc-periode-texte", "aria-live": "polite" }, textePeriode(p.debut, p.fin, this.auj()));
    this.boutonIci = ici;
    return el("div", { class: "pc-periode" },
      el("span", { class: "pc-periode-nom" }, PERIODES.find((x) => x.id === p.periode)?.nom),
      el("div", { class: "pc-periode-droite" }, ici, el("div", { class: "pc-navs" }, avant, apres), this.textePeriode));
  }
  majPeriode() {
    const f = this.lesFiltres();
    const p = semaines(this.auj(), f.periode, this.decalage);
    if (this.textePeriode) this.textePeriode.textContent = textePeriode(p.debut, p.fin, this.auj());
    if (this.boutonIci) this.boutonIci.hidden = !this.decalage;
    this.majGrille();
  }

  // ---------------------------------------------------------------- la grille
  donnees(p) {
    const nouveaux = this.panneau?.etape === "regler" ? this.panneau.quands : new Map();
    return elementsCalendrier({ cartes: this.cartes(), stats: this.studio.stats, nouveaux, filtres: this.lesFiltres(), debut: p.debut, fin: p.fin });
  }

  dessinerGrille() {
    const f = this.lesFiltres();
    const auj = this.auj();
    const p = semaines(auj, f.periode, this.decalage);
    const { jours, parSemaine } = this.donnees(p);
    const habituels = this.config().jours_par_defaut || [];
    const heures = this.config().heures_par_defaut || {};
    const grille = el("div", { class: "pc-grille", role: "grid", "aria-label": `Calendrier, ${textePeriode(p.debut, p.fin, auj)}` },
      el("div", { class: "pc-ligne pc-ligne-tete", role: "row" }, el("div", { class: "pc-jour-nom", role: "columnheader" }, el("span", { class: "visuel-cache" }, "Semaine")),
        ...JOURS.map((j) => el("div", { class: "pc-jour-nom", role: "columnheader" }, j))),
      ...p.semaines.map((sem) => {
        const t = parSemaine.get(sem.lundi);
        const bilan = [];
        if (t?.vues != null) bilan.push(el("span", { class: "pc-mono" }, `${nombre(t.vues)} vues`));
        else if (t?.publies) bilan.push(el("span", {}, pluriel(t.publies, "publié", "publiés")));
        if (t?.programmes) bilan.push(el("span", {}, pluriel(t.programmes, "programmé", "programmés")));
        if (t?.declinaisons) bilan.push(el("span", {}, pluriel(t.declinaisons, "déclinaison prévue", "déclinaisons prévues")));
        if (!bilan.length) bilan.push(el("span", {}, sem.lundi > lundiDe(auj) || sem.lundi === lundiDe(auj) ? "rien de prévu" : "rien de publié"));
        return el("div", { class: "pc-ligne", role: "row" },
          el("div", { class: "pc-sem", role: "rowheader" }, el("b", {}, nomSemaine(sem.lundi, auj)), ...bilan),
          ...sem.jours.map((j) => this.caseJour(j, jours.get(j) || [], { auj, habituels, heures, moisRef: p.periode === "mois" ? semaines(auj, "mois", this.decalage).semaines[1]?.jours[0]?.slice(0, 7) : null })));
      }));
    this.zoneGrille.replaceChildren(grille);
  }

  // Pendant le réglage : la grille seule, sans la colonne des semaines, les contenus « nouveau » à leur place.
  dessinerFond() {
    const f = this.lesFiltres();
    const auj = this.auj();
    const p = semaines(auj, f.periode === "4s" || f.periode === "2s" ? f.periode : "4s", this.decalage);
    const { jours } = this.donnees(p);
    const n = this.panneau?.etape === "regler" ? this.panneau.liste.length : 0;
    this.zoneGrille.replaceChildren(
      el("div", { class: "pc-fond-tete" }, el("h2", {}, "Poster"),
        el("p", {}, this.panneau?.programme ? "Ce que tu viens de poster est à sa place."
          : n ? `${n > 1 ? `Les ${n} nouveaux apparaissent` : "Le nouveau apparaît"} à ${n > 1 ? "leur" : "sa"} place pendant que tu règles.` : "Choisis ce que tu postes : chacun apparaît à sa place ici.")),
      el("div", { class: "pc-grille pc-grille-fond", role: "grid", "aria-label": `Calendrier, ${textePeriode(p.debut, p.fin, auj)}` },
        el("div", { class: "pc-ligne pc-ligne-tete", role: "row" }, ...JOURS.map((j) => el("div", { class: "pc-jour-nom", role: "columnheader" }, j))),
        ...p.semaines.map((sem) => el("div", { class: "pc-ligne", role: "row" },
          ...sem.jours.map((j) => this.caseJour(j, jours.get(j) || [], { auj, fond: true }))))));
  }

  caseJour(jour, liste, { auj, habituels = [], heures = {}, fond = false, moisRef = null }) {
    const passe = jour < auj;
    const ici = jour === auj;
    const d = Number(jour.slice(8, 10));
    const num = d === 1 ? `1er ${MOIS[Number(jour.slice(5, 7)) - 1]}` : String(d);
    const nomLong = `${NOMS_JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()]} ${d === 1 ? "1er" : d} ${MOIS[Number(jour.slice(5, 7)) - 1]}`;
    const n = el("div", { class: `pc-case${passe ? " pc-passe" : ""}${ici ? " pc-auj" : ""}${moisRef && jour.slice(0, 7) !== moisRef ? " pc-hors-mois" : ""}`, role: "gridcell",
      "aria-label": `${nomLong}${ici ? ", aujourd'hui" : ""}${liste.length ? `, ${pluriel(liste.length, "contenu", "contenus")}` : ""}`, dataset: { jour } },
    el("span", { class: "pc-case-num" }, el("b", {}, num), ici ? el("span", {}, "aujourd'hui") : null),
    ...liste.map((e) => this.evenement(e, fond)));
    // Un jour habituel encore libre, à venir : l'heure habituelle s'y lit (on peut y lâcher un contenu).
    const nomJ = NOMS_JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()];
    if (!fond && !passe && habituels.includes(nomJ) && !liste.some((e) => ["programme", "nouveau"].includes(e.genre))) {
      n.append(el("span", { class: "pc-creneau", "aria-hidden": "true" }, el("span", { html: icone("plus") }), "habituel, ", el("span", { class: "pc-mono" }, heureHabituelle("reel", heures))));
    }
    if (!passe) this.cible(n, jour);
    return n;
  }

  // Un jour qui accepte un contenu lâché : à l'heure habituelle de son format. Dans le panneau, un « nouveau » déplacé
  // change son jour (son heure reste).
  cible(n, jour) {
    n.addEventListener("dragover", (e) => {
      if (!this.glisse) return;
      e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      if (!n.classList.contains("pc-vise")) {
        n.classList.add("pc-vise");
        const c = this.studio.cartes.get(this.glisse);
        const q = c && quandDepose(c, jour, { heures: this.config().heures_par_defaut, auj: this.auj() });
        n.querySelector(".pc-lache")?.remove();
        if (q && !this.panneau) n.append(el("span", { class: "pc-lache", "aria-hidden": "true" }, `Lâche ici : ${NOMS_JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()]} ${Number(jour.slice(8, 10))} à `, el("span", { class: "pc-mono" }, q.slice(11))));
      }
    });
    n.addEventListener("dragleave", (e) => { if (!n.contains(e.relatedTarget)) { n.classList.remove("pc-vise"); n.querySelector(".pc-lache")?.remove(); } });
    n.addEventListener("drop", (e) => {
      e.preventDefault();
      n.classList.remove("pc-vise"); n.querySelector(".pc-lache")?.remove();
      const slug = this.glisse || e.dataTransfer.getData("text/plain");
      this.glisse = null;
      if (slug) this.deposer(slug, jour);
    });
  }

  // Lâcher sur un jour : hors panneau, le panneau s'ouvre avec ce contenu à ce jour ; dans le panneau, le contenu
  // (déjà dedans) change de jour, comme si tu l'avais changé dans son champ.
  deposer(slug, jour) {
    const c = this.studio.cartes.get(slug);
    if (!c) return;
    if (this.panneau?.etape === "regler" && this.panneau.liste.includes(slug)) {
      const avant = this.panneau.quands.get(slug);
      const h = lireQuand(avant)?.heure || heureHabituelle(c.format, this.config().heures_par_defaut);
      if (jour < this.auj()) return;
      this.panneau.poser?.(slug, `${jour} ${h}`);
      return;
    }
    const q = quandDepose(c, jour, { heures: this.config().heures_par_defaut, auj: this.auj() });
    if (!q) { annoncer(c.format === "youtube" ? `Une vidéo YouTube ${RAISON_YOUTUBE.charAt(0).toLowerCase()}${RAISON_YOUTUBE.slice(1)}` : "Ce jour est déjà passé : choisis-en un autre.", "erreur"); return; }
    this.ouvrir([slug], new Map([[slug, q]]));
  }

  evenement(e, fond) {
    const plateforme = e.format === "youtube" ? "youtube" : "instagram";
    const marque = el("span", { class: `pc-f p-${plateforme}`, "aria-hidden": "true", html: svgFormat(e.format, 11) });
    const pls = (e.plateformes || []).map((p) => PLATEFORMES.find((x) => x.id === p)?.court).filter(Boolean);
    let ligne = null, etiquette;
    if (e.genre === "publie") {
      // Les vues viennent des chiffres d'Instagram (30 derniers jours) : plus vieux ou pas encore lus, juste « publié ».
      ligne = el("span", { class: "pc-ev-ligne" }, e.vues != null ? el("span", { html: icone("oeil") }) : null,
        e.vues != null ? [el("span", { class: "pc-ev-vues" }, nombre(e.vues)), el("span", {}, "vues")] : el("span", {}, "publié"));
      etiquette = `publié${e.vues != null ? `, ${nombre(e.vues)} vues` : ""}`;
    } else if (e.genre === "programme") {
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", { html: icone("horloge") }), el("span", { class: "pc-mono" }, e.heure || ""),
        pls.length ? el("span", { class: "pc-ev-plat" }, ...pls.map((x) => el("i", {}, x))) : null);
      etiquette = `programmé à ${e.heure || ""}${e.plateformes?.length ? `, ${e.plateformes.map((p) => PLATEFORMES.find((x) => x.id === p)?.nom).join(" et ")}` : ""}${e.souci ? `, ${e.souci}` : ""}`;
    } else if (e.genre === "declinaison") {
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", {}, `à poster vers le ${Number(e.jour.slice(8, 10))}`));
      etiquette = `déclinaison prévue, à poster vers le ${Number(e.jour.slice(8, 10))}`;
    } else {
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", { class: "pc-mono" }, e.heure || ""));
      etiquette = `nouveau, à ${e.heure || ""}, pas encore programmé`;
    }
    const b = el("button", { class: `pc-ev pc-ev-${e.genre} p-${plateforme}`, type: "button", "aria-label": `${e.titre}, ${etiquette}` },
      e.genre === "nouveau" ? el("span", { class: "pc-ev-mark" }, "nouveau") : null,
      fond ? null : marque, el("span", { class: "pc-ev-titre" }, e.titre), ligne,
      e.souci && !fond ? el("span", { class: "pc-ev-souci" }, e.souci) : null);
    if (e.genre === "nouveau") {
      // Dans le panneau : un clic déplie son réglage ; on peut aussi le glisser sur un autre jour.
      b.draggable = true;
      b.addEventListener("dragstart", (ev) => { this.glisse = e.slug; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", e.slug); });
      b.addEventListener("dragend", () => { this.glisse = null; });
      b.addEventListener("click", () => {
        const t = document.querySelector(`#pc-corps-${CSS.escape(e.slug)}`)?.previousElementSibling;
        if (t && t.getAttribute("aria-expanded") === "false") t.click();
        t?.scrollIntoView({ block: "nearest" }); t?.focus();
      });
    } else if (e.slug || e.proposition_id) {
      b.addEventListener("click", () => {
        if (this.panneau) return;
        this.studio.selectionner({ genre: "dossier", cle: e.slug || `p:${e.proposition_id}` });
      });
    } else if (e.lien) {
      b.addEventListener("click", () => this.api.ouvrirLien(e.lien).then(() => annoncer("C'est ouvert dans ton navigateur."), (err) => annoncer(err.message, "erreur")));
    } else {
      b.setAttribute("aria-disabled", "true");
    }
    return b;
  }

  // ---------------------------------------------------------------- le panneau « Poster des contenus »
  // liste : les contenus déjà choisis (vide : on commence par les choisir) ; deposes : Map slug -> quand (lâchés).
  ouvrir(liste, deposes = new Map()) {
    const programmables = new Set(this.prets().filter(estProgrammable).map((c) => c.slug));
    const ok = liste.filter((s) => programmables.has(s));
    if (this.panneau?.etape === "regler") {
      // Déjà ouvert : on ajoute.
      for (const s of ok) if (!this.panneau.liste.includes(s)) this.panneau.liste.push(s);
      for (const [s, q] of deposes) this.panneau.quands.set(s, q);
      this.completerQuands();
    } else {
      this.panneau = { etape: ok.length ? "regler" : "choix", liste: ok, quands: new Map(deposes), mode: deposes.size ? "garder" : "habituels", coches: new Set(ok) };
      if (ok.length) this.completerQuands();
    }
    this.fenetreFiltres = false;
    this.vue.afficher();
    setTimeout(() => document.querySelector(".pc-panneau h2")?.focus(), 60);
  }

  // Les contenus sans quand reçoivent le prochain jour habituel libre, à l'heure de leur format.
  completerQuands() {
    const p = this.panneau;
    const manquants = p.liste.filter((s) => !p.quands.has(s));
    if (!manquants.length) return;
    const pris = new Set([...this.joursPris(), ...[...p.quands.values()].map((q) => lireQuand(q)?.jour).filter(Boolean)]);
    const r = appliquerLot(manquants.map((s) => ({ slug: s, format: this.studio.cartes.get(s)?.format || "reel" })),
      { mode: "habituels", heures: this.config().heures_par_defaut, joursHabituels: this.config().jours_par_defaut, auj: this.auj(), pris });
    for (const [s, q] of r) p.quands.set(s, q);
  }

  fermerPanneau() {
    this.panneau = null;
    this.vue.edition = null;
    this.vue.afficher();
    setTimeout(() => document.querySelector(".pc-poster")?.focus(), 60);
  }

  dessinerPanneau() {
    const p = this.panneau;
    const fermer = el("button", { class: "bouton-icone pc-fermer", type: "button", "aria-label": "Fermer sans poster", html: icone("fermer") });
    fermer.addEventListener("click", () => this.fermerPanneau());
    const titre = el("h2", { tabindex: "-1" }, "Poster des contenus");
    const tete = el("div", { class: "pc-panneau-tete" }, el("div", { class: "pc-panneau-ligne" }, titre, fermer));
    const corps = el("div", { class: "pc-panneau-corps" });
    const panneau = el("aside", { class: "pc-panneau", "aria-label": "Poster des contenus" }, tete, corps);
    // Échap dans le panneau ne ramène pas à l'accueil (tout ce que tu règles serait perdu) : seule la croix ferme.
    panneau.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } });
    if (p.etape === "choix") { corps.append(this.choix()); return panneau; }
    tete.append(this.pastilles());
    const zone = el("div", { class: "pc-recap-zone" });
    corps.append(zone);
    const slugs = [...p.liste];
    const opts = {
      quands: new Map(slugs.map((s) => [s, p.quands.get(s)])),
      // Après le clic : les résultats remplacent le réglage ; les pastilles des contenus n'ont plus lieu d'être.
      apres: () => { p.programme = true; p.quands = new Map(); tete.querySelector(".pc-choisis")?.remove(); this.majGrille(); },
      fermer: () => this.fermerPanneau(),
      panneau: {
        auQuand: (slug, q) => { if (p.programme) return; p.quands.set(slug, q === "maintenant" ? `${this.auj()} ${heureMaintenant()}` : q); this.majGrille(); },
        avertir: (jour) => avertissementJour(jour, this.cartes()),
        mode: p.mode, heures: this.config().heures_par_defaut, joursHabituels: this.config().jours_par_defaut, auj: this.auj(), pris: this.joursPris(),
      },
    };
    p.poser = (slug, q) => opts.panneau.poser?.(slug, q);
    recapDans(this.studio, zone, (elements) => this.api.recap(elements || slugs.map((s) => ({ slug: s, quand: "maintenant" }))), opts);
    return panneau;
  }

  // Les contenus choisis, en pastilles (la croix retire) ; « Ajouter » pour en prendre un autre parmi les prêts.
  pastilles() {
    const p = this.panneau;
    const autres = this.prets().filter((c) => !p.liste.includes(c.slug));
    const ajouter = el("select", { class: "pc-ajouter", "aria-label": "Ajouter un contenu" },
      el("option", { value: "" }, "+ Ajouter un contenu"),
      ...autres.map((c) => el("option", { value: c.slug, disabled: estProgrammable(c) ? null : true }, estProgrammable(c) ? c.titre : `${c.titre} (YouTube : ne part pas d'ici)`)));
    ajouter.addEventListener("change", () => { if (ajouter.value) this.ouvrir([ajouter.value]); });
    return el("ul", { class: "pc-choisis", "aria-label": "Les contenus que tu postes" },
      ...p.liste.map((s) => {
        const c = this.studio.cartes.get(s);
        const x = el("button", { class: "pc-retirer", type: "button", "aria-label": `Retirer « ${c?.titre || s} »`, html: icone("croix") });
        x.addEventListener("click", () => {
          p.liste = p.liste.filter((k) => k !== s); p.quands.delete(s);
          if (!p.liste.length) { p.etape = "choix"; p.coches = new Set(); }
          this.vue.afficher();
        });
        return el("li", { class: "pc-choisi" }, el("span", { class: `pc-f p-${infoFormat(c?.format).plateforme}`, "aria-hidden": "true", html: svgFormat(c?.format || "reel", 11) }),
          el("span", { class: "pc-choisi-titre" }, c?.titre || s), x);
      }),
      autres.length ? el("li", {}, ajouter) : null);
  }

  // Première étape quand on ouvre par le bouton : cocher un ou plusieurs contenus prêts.
  choix() {
    const p = this.panneau;
    const prets = this.prets();
    const go = el("button", { class: "bouton bouton-accent pc-regler", type: "button" });
    const maj = () => {
      const n = p.coches.size;
      go.disabled = !n;
      go.innerHTML = `${icone("envoi")}<span>${n > 1 ? `Régler les ${n}` : n ? "Régler ce contenu" : "Choisis au moins un contenu"}</span>`;
    };
    go.addEventListener("click", () => { p.liste = prets.filter((c) => p.coches.has(c.slug)).map((c) => c.slug); p.etape = "regler"; this.completerQuands(); this.vue.afficher(); });
    const liste = el("ul", { class: "pc-choix-liste" }, ...prets.map((c) => {
      const ok = estProgrammable(c);
      const id = `pc-choix-${c.slug}`;
      const x = el("input", { type: "checkbox", id, checked: p.coches.has(c.slug) ? true : null, disabled: ok ? null : true, "aria-describedby": ok ? null : `${id}-raison` });
      x.addEventListener("change", () => { if (x.checked) p.coches.add(c.slug); else p.coches.delete(c.slug); maj(); });
      return el("li", { class: `pc-choix p-${infoFormat(c.format).plateforme}${ok ? "" : " pc-choix-grise"}` },
        el("label", { for: id }, x, el("span", { class: `pc-f p-${infoFormat(c.format).plateforme}`, "aria-hidden": "true", html: svgFormat(c.format, 11) }),
          el("span", { class: "pc-choix-txt" }, el("b", {}, c.titre),
            el("small", { id: `${id}-raison` }, ok ? (c.format === "carrousel" ? "Carrousel mis en page" : "Reel monté") : `Vidéo YouTube : ${RAISON_YOUTUBE.charAt(0).toLowerCase()}${RAISON_YOUTUBE.slice(1)}`))));
    }));
    maj();
    return el("div", { class: "pc-choix-zone" },
      el("p", { class: "pc-choix-aide" }, prets.length ? "Coche ce que tu veux poster. Tu règles ensuite tout le lot d'un coup, puis chacun s'il le faut." : "Rien de prêt pour l'instant : une vidéo montée ou un carrousel mis en page arrive ici."),
      liste, el("div", { class: "pc-choix-pied" }, go));
  }
}

// L'heure qu'il est (Zurich), pour placer « tout de suite » dans la grille.
function heureMaintenant() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  return `${parts.find((x) => x.type === "hour").value}:${parts.find((x) => x.type === "minute").value}`;
}
