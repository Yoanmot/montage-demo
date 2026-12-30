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
// - Un post déjà programmé se glisse sur un autre jour (ou « Déplacer » sur sa carte, au clavier) : le studio montre où il
//   irait et propose (même heure par défaut, modifiable ; jour déjà pris : inverser les deux ou les garder le même jour) ;
//   seul le clic de confirmation change la programmation, par le chemin de « Changer la programmation » (05/12/2026,
//   réglage `changer_programmation`).
// Classes préfixées « pc- » : aucune n'est partagée avec le reste de l'interface.
import { el, icone, annoncer, pluriel } from "./outils.js";
import { recapDans } from "./programmer.js";
import { ligneReelEssai, deplierLigne, miniBarres } from "./essais.js";
import { pastillesBientot } from "./bientot.js";
import { boutonDejaPoste, peutDejaPoste } from "./deja-poste.js";
import { svgFormat, formatsActifs, infoFormat } from "./formats.js";
import {
  semaines, textePeriode, nomSemaine, elementsCalendrier, normaliserFiltres, filtresParDefaut, ecartsAuDefaut,
  PERIODES, STATUTS, PLATEFORMES, estPret, estProgrammable, RAISON_YOUTUBE, quandDepose, appliquerLot, avertissementJour,
  heureHabituelle, jourDe, lireQuand, lundiDe, estDeplacable, propositionDeplacement, apercuDeplacement, quandCourt, PHRASE_TROP_TOT,
} from "./calendrier.js";

// Test d'accroches (19/12/2026), « reel d'essai » pour Yoan (22/12/2026) : chacun a sa ligne repliée au-dessus de la grille
// (une par contenu, jamais une par version), dépliable ; au calendrier, un bloc par contenu et par jour (ses versions
// regroupées), qui ouvre sa ligne.
const TESTS_EN_BANDE = ["programme", "en_test", "resultat"];

const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const NOMS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const fNombre = new Intl.NumberFormat("fr-FR");
// Espace insécable ordinaire entre les milliers : visible dans chaque police, et « 16 110 » ne se coupe jamais en fin de ligne.
const nombre = (n) => fNombre.format(n).replace(/[\u00a0\u202f]/g, "\u00a0");
// « 9 h », « 17 h 30 » (le bloc d'un reel d'essai au calendrier).
const heureLisible = (h) => { const [a, b] = String(h || "").split(":"); return a ? `${Number(a)} h${b && b !== "00" ? ` ${b}` : ""}` : ""; };
const nomFormatCourt = (f) => (f === "carrousel" ? "Carrousel" : f === "youtube" ? "YouTube" : "Reel");

// Un titre qui ne tient pas dans sa case : autant de mots entiers que possible, puis « … ». Un seul mot plus large que la
// case (rare) se coupe en dernier recours. Le texte entier reste dans le nom du bouton et au survol.
export function ajusterTitres(zone) {
  if (!zone?.isConnected) return;
  for (const t of zone.querySelectorAll(".pc-ev-titre[data-titre]")) {
    // « 10 000 » ne se coupe pas entre ses chiffres.
    const plein = t.dataset.titre.replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0");
    t.textContent = plein; t.classList.remove("pc-titre-coupe"); t.removeAttribute("title");
    if (!t.offsetParent) continue;
    const deborde = () => t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1;
    if (!deborde()) continue;
    const mots = plein.split(/ +/);
    let ok = false;
    for (let k = mots.length - 1; k >= 1 && !ok; k--) {
      t.textContent = `${mots.slice(0, k).join(" ").replace(/[\s,;:.!?«»-]+$/u, "")}…`;
      ok = !deborde();
    }
    if (!ok) { t.textContent = plein; t.classList.add("pc-titre-coupe"); }
    t.title = plein;
  }
}

export class PagePoster {
  constructor(vue) {
    this.vue = vue; this.studio = vue.studio; this.api = vue.api;
    this.decalage = 0;
    this.filtres = null;           // lus dans l'état du studio (poster_filtres), écrits par le serveur
    this.panneau = null;           // { etape: "choix" | "regler", liste: [slug], quands: Map, mode, coches: Set }
    this.fenetreFiltres = false;
    this.glisse = null;            // slug du contenu glissé
    this.deplacement = null;       // { slug, jour, heure, choix, envoi, resultat } : un programmé qu'on déplace, avant le clic
    this.testOuvert = null;        // slug du reel d'essai déplié dans le bandeau (gardé aux redessins de la page)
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
  // Les jours déjà pris par un post programmé (le bloc « pour les N » ne met jamais deux posts le même jour). Un jour
  // d'essais d'un test d'accroches n'est pas pris (22/12/2026, Yoan veut poster un reel normal à côté) : les essais ne
  // sont montrés qu'aux gens qui ne le suivent pas, ils ne prennent pas la place d'un post.
  joursPris() {
    return new Set(this.cartes().filter((c) => c.stade === "programme").map((c) => lireQuand(c.publication_quand)?.jour).filter(Boolean));
  }
  config() { return this.studio.config || {}; }

  // ---------------------------------------------------------------- page
  rendre({ meme = true } = {}) {
    const s = this.studio;
    // Revenu sur la page depuis ailleurs : une proposition de déplacement pas confirmée est oubliée (rien n'a changé), les
    // reels d'essai sont repliés.
    if (!meme) { this.deplacement = null; this.testOuvert = null; }
    // Arrivé depuis « Vidéo montée » ou « Images » (bouton « Ouvrir Poster ») : ce contenu s'ouvre dans le panneau.
    // Depuis le dossier d'un test d'accroches (« Programmer la V3 en reel normal ») : pré-rempli à l'heure de la gagnante.
    if (s.sel.vers) {
      const k = s.sel.vers, q = s.sel.vers_quand; delete s.sel.vers; delete s.sel.vers_quand;
      const c = s.cartes.get(k);
      if (c && estProgrammable(c)) { if (q) this.programmerGagnante(k, q); else this.ouvrir([k]); }
    }
    const ouvert = Boolean(this.panneau);
    // Pendant une proposition de déplacement, la page ne se redessine pas sous les doigts de Yoan.
    this.vue.edition = ouvert ? "poster" : this.deplacement && !this.deplacement.resultat ? "deplacer" : null;
    const article = el("article", { class: `vue pc-vue${ouvert ? " pc-avec-panneau" : ""}` });
    if (ouvert) {
      this.zoneGrille = el("div", { class: "pc-fond" });
      this.dessinerFond();
      article.append(el("div", { class: "pc-scene" }, this.zoneGrille, this.dessinerPanneau()));
    } else {
      this.zoneGrille = el("div", { class: "pc-grille-zone" });
      this.zoneDeplacer = el("div", { class: "pc-dep-zone" });
      this.dessinerGrille();
      this.dessinerDeplacer();
      // Un morceau absent (pas de reel d'essai, filtre « à poster » retiré) ne s'écrit jamais « null » (append du DOM).
      article.append(...[this.tete(), this.tiroir(), this.bandeTests(), this.barrePeriode(), this.zoneDeplacer, this.zoneGrille].filter(Boolean));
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
    const cases = (titre, groupe, liste, apres = []) => el("fieldset", { class: "pc-filtres-groupe" }, el("legend", {}, titre),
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
      }), ...apres));
    const formats = formatsActifs().map((x) => ({ id: x.id, nom: x.nom, marque: el("span", { class: `pc-f p-${x.plateforme}`, "aria-hidden": "true", html: svgFormat(x.id, 11) }) }));
    const statuts = STATUTS.map((x) => ({ ...x, marque: el("span", { class: `pc-ech pc-ech-${x.id}`, "aria-hidden": "true" }) }));
    const plateformes = PLATEFORMES.filter((p) => p.id !== "youtube" || formats.some((x) => x.id === "youtube"));
    const depart = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", disabled: ecartsAuDefaut(f) ? null : true, "data-cle": "depart" }, "Revenir au départ");
    depart.addEventListener("click", () => { dernier = "depart"; changer(filtresParDefaut()); });
    const ok = el("button", { class: "bouton bouton-petit", type: "button" }, "Fermer");
    ok.addEventListener("click", fermer);
    const boite = el("div", { class: "pop pc-filtres-pop", id: "pc-filtres", role: "dialog", "aria-label": "Filtres du calendrier" },
      periode, cases("Statut", "statuts", statuts), cases("Format", "formats", formats), cases("Où", "plateformes", plateformes, pastillesBientot(this.config())),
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
    // Posté depuis l'appli (29/12/2026) : « Je l'ai déjà posté » sous chaque carte qui peut l'être.
    const corps = prets.length ? prets.map((c) => (peutDejaPoste(c) ? el("div", { class: "pc-pret-bloc" }, this.carteprete(c), boutonDejaPoste(this.vue, c, { petit: true })) : this.carteprete(c)))
      : [el("p", { class: "vide-doux pc-tiroir-vide" }, "Rien de prêt pour l'instant : une vidéo montée ou un carrousel mis en page arrive ici.")];
    const n = prets.filter(estProgrammable).length;
    return el("section", { class: "pc-tiroir", "aria-label": "Prêts à poster" },
      el("div", { class: "pc-tiroir-tete" }, el("h2", {}, "Prêts à poster"),
        el("span", {}, n ? `${pluriel(n, "contenu", "contenus")}. Glisse-${n > 1 ? "les" : "le"} sur un jour, ou clique pour ${n > 1 ? "les" : "le"} préparer.` : "Rien à programmer pour l'instant.")),
      el("div", { class: "pc-tiroir-liste" }, ...corps));
  }

  // Les reels d'essai en cours ou au résultat : une ligne repliée chacun (22/12/2026), une seule dépliée à la fois. Le
  // dépliage ne redessine rien (le détail est déjà dans la page, caché) ; il est gardé dans this.testOuvert, et un
  // redessin de la page (retour du serveur) le remet tel quel.
  bandeTests() {
    // Gagnante postée : la ligne quitte la bande dès que son reel normal est programmé (25/12/2026, Yoan) ; il est dans
    // le calendrier, et le résumé reste dans le dossier du contenu.
    const tests = this.cartes().filter((c) => TESTS_EN_BANDE.includes(c.test_accroches?.etape))
      .sort((a, b) => String(a.test_accroches.jour).localeCompare(String(b.test_accroches.jour)));
    if (!tests.length) return null;
    const actions = {
      programmer: (slug, quand) => this.programmerGagnante(slug, quand),
      annuler: async (slug) => {
        const r = await this.api.essaisAnnuler(slug);
        annoncer(r.message);
      },
      resultats: (slug) => this.api.essaisResultats(slug),
      brancher: (slug, r) => this.api.relierPosts(slug, r),
      ouvrir: (slug) => this.studio.selectionner({ genre: "dossier", cle: slug }),
    };
    if (this.testOuvert && !tests.some((c) => c.slug === this.testOuvert)) this.testOuvert = null;
    const basculer = (slug, ouvrir) => { this.testOuvert = ouvrir ? slug : null; deplierLigne(this.zoneTests, this.testOuvert); };
    this.zoneTests = el("section", { class: "ta-bande", "aria-label": "Reels d'essai" },
      el("h2", { class: "ta-bande-titre" }, `Reels d'essai (${tests.length})`),
      el("div", { class: "ta-lignes" }, ...tests.map((c) => ligneReelEssai(c, actions, { ouvert: c.slug === this.testOuvert, basculer }))));
    return this.zoneTests;
  }

  // Le bloc d'un reel d'essai au calendrier : sa ligne du bandeau s'ouvre et se montre (les autres se replient).
  ouvrirTest(slug) {
    const ligne = this.zoneTests?.isConnected ? this.zoneTests.querySelector(`.ta-ligne[data-slug="${CSS.escape(slug)}"]`) : null;
    if (!ligne) { this.studio.selectionner({ genre: "dossier", cle: slug }); return; }
    this.testOuvert = slug;
    deplierLigne(this.zoneTests, slug);
    const tete = ligne.querySelector(".ta-ligne-tete");
    ligne.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    tete?.focus({ preventScroll: true });
  }

  // « Programmer la V3 en reel normal » : le récapitulatif habituel, pré-rempli à l'heure de la gagnante (ou au prochain
  // créneau libre si elle est passée ou à moins de 30 minutes) ; « Poster la V3 en reel normal » : tout de suite.
  programmerGagnante(slug, quand) {
    // Verdict demandé avant l'heure prévue (24/12/2026) : le récapitulatif réglé sur « tout de suite ».
    if (quand === "maintenant") { this.ouvrir([slug], new Map([[slug, "maintenant"]])); return; }
    const q = lireQuand(quand);
    const d = q ? new Date(`${q.jour}T${q.heure}:00`) : null;
    const libre = q && d && !Number.isNaN(d.getTime()) && d.getTime() > Date.now() + 30 * 60 * 1000 && !this.joursPris().has(q.jour);
    this.ouvrir([slug], libre ? new Map([[slug, `${q.jour} ${q.heure}`]]) : new Map());
  }

  carteprete(c) {
    const ok = estProgrammable(c);
    const plateforme = infoFormat(c.format).plateforme;
    const image = c.vignette ? el("img", { class: `pc-vig pc-vig-${c.format}`, src: c.vignette, alt: "", loading: "lazy" }) : el("span", { class: `pc-vig pc-vig-${c.format} pc-vig-vide`, "aria-hidden": "true" });
    image.addEventListener?.("error", () => image.replaceWith(el("span", { class: `pc-vig pc-vig-${c.format} pc-vig-vide`, "aria-hidden": "true" })), { once: true });
    const sous = c.format === "youtube" ? (ok ? "Vidéo YouTube montée" : RAISON_YOUTUBE) : c.format === "carrousel" ? "Carrousel mis en page" : "Reel monté";
    const b = el("button", { class: `pc-pret p-${plateforme}${ok ? "" : " pc-pret-grise"}`, type: "button", draggable: ok ? "true" : null,
      "aria-disabled": ok ? null : "true", dataset: { slug: c.slug },
      "aria-label": ok ? `${c.titre}, ${c.format === "youtube" ? "vidéo YouTube prête" : `${nomFormatCourt(c.format).toLowerCase()} prêt`} : préparer pour ${c.format === "youtube" ? "la" : "le"} poster` : `${c.titre}, vidéo YouTube : ${RAISON_YOUTUBE}` },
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
      b.addEventListener("click", () => annoncer(`${RAISON_YOUTUBE} En attendant, tu la mets toi-même sur ta chaîne, depuis sa vidéo montée.`));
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
    const deplaces = !this.panneau && this.deplacement && !this.deplacement.resultat ? apercuDeplacement(this.proposition()) : new Map();
    return elementsCalendrier({ cartes: this.cartes(), stats: this.studio.stats, nouveaux, deplaces, filtres: this.lesFiltres(), debut: p.debut, fin: p.fin });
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
        if (t?.tests) bilan.push(el("span", {}, pluriel(t.tests, "reel d'essai", "reels d'essai")));
        if (t?.declinaisons) bilan.push(el("span", {}, pluriel(t.declinaisons, "déclinaison prévue", "déclinaisons prévues")));
        if (!bilan.length) bilan.push(el("span", {}, sem.lundi > lundiDe(auj) || sem.lundi === lundiDe(auj) ? "rien de prévu" : "rien de publié"));
        return el("div", { class: "pc-ligne", role: "row" },
          el("div", { class: "pc-sem", role: "rowheader" }, el("b", {}, nomSemaine(sem.lundi, auj)), ...bilan),
          ...sem.jours.map((j) => this.caseJour(j, jours.get(j) || [], { auj, habituels, heures, moisRef: p.periode === "mois" ? semaines(auj, "mois", this.decalage).semaines[1]?.jours[0]?.slice(0, 7) : null })));
      }));
    this.zoneGrille.replaceChildren(grille);
    this.suivreTitres();
  }

  // Les titres des cases se coupent au mot, avec « … » (05/12/2026 : « protéine s », « rentren… » se lisaient coupés en plein
  // mot dans les cases étroites). Recalculé quand la grille change de largeur (fenêtre, chat, panneau) ; titre entier au survol.
  suivreTitres() {
    const zone = this.zoneGrille;
    if (this._titresZone !== zone) {
      this._titresObs?.disconnect();
      this._titresZone = zone;
      let largeur = 0;
      this._titresObs = typeof ResizeObserver === "function" ? new ResizeObserver(([x]) => {
        const l = Math.round(x.contentRect.width);
        if (l && l !== largeur) { largeur = l; ajusterTitres(zone); }
      }) : null;
      this._titresObs?.observe(zone);
    }
    requestAnimationFrame(() => ajusterTitres(zone));
    document.fonts?.ready?.then(() => requestAnimationFrame(() => ajusterTitres(zone)));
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
    this.suivreTitres();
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
    if (!fond && !passe && habituels.includes(nomJ) && !liste.some((e) => ["programme", "nouveau", "parti"].includes(e.genre))) {
      n.append(el("span", { class: "pc-creneau", "aria-hidden": "true" }, el("span", { html: icone("plus") }), "habituel, ", el("span", { class: "pc-mono" }, heureHabituelle("reel", heures))));
    }
    this.cible(n, jour, passe);
    return n;
  }

  // Un jour qui accepte un contenu lâché : à l'heure habituelle de son format. Dans le panneau, un « nouveau » déplacé
  // change son jour (son heure reste). Un programmé lâché ici : proposé à ce jour, à sa propre heure ; un jour passé ou
  // trop proche le refuse, avec la phrase du serveur.
  cible(n, jour, passe = false) {
    const etiquette = (texte, non = false) => {
      n.querySelector(".pc-lache")?.remove();
      n.append(el("span", { class: `pc-lache${non ? " pc-lache-non" : ""}`, "aria-hidden": "true" }, ...texte));
    };
    n.addEventListener("dragover", (e) => {
      if (!this.glisse) return;
      const c = this.studio.cartes.get(this.glisse);
      if (c?.stade === "programme") {
        const p = this.panneau ? null : propositionDeplacement({ carte: c, jour, cartes: this.cartes() });
        if (!p) return;
        const non = Boolean(p.refus) || p.inchange;
        if (!n.classList.contains("pc-vise")) {
          n.classList.add("pc-vise");
          if (non) etiquette([p.inchange ? "Il est déjà ce jour-là." : p.refus], true);
          else etiquette([`Déplacer ici : ${NOMS_JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()]} ${Number(jour.slice(8, 10))} à `, el("span", { class: "pc-mono" }, p.a.slice(11)),
            p.occupes.length ? `. « ${p.occupes[0].titre} » y est déjà : tu choisiras.` : ""]);
        }
        if (non) { e.dataTransfer.dropEffect = "none"; return; }
        e.preventDefault(); e.dataTransfer.dropEffect = "move";
        return;
      }
      if (passe) return;
      e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      if (!n.classList.contains("pc-vise")) {
        n.classList.add("pc-vise");
        const q = c && quandDepose(c, jour, { heures: this.config().heures_par_defaut, auj: this.auj() });
        n.querySelector(".pc-lache")?.remove();
        if (q && !this.panneau) etiquette([`Lâche ici : ${NOMS_JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()]} ${Number(jour.slice(8, 10))} à `, el("span", { class: "pc-mono" }, q.slice(11))]);
      }
    });
    // Safari (l'appli) ne donne pas relatedTarget sur dragleave : passer sur un enfant de la case (son étiquette en bas,
    // un post) ressemblait à une sortie et la case clignotait. On ne sort que si le pointeur a vraiment quitté la case.
    n.addEventListener("dragleave", (e) => {
      if (e.relatedTarget && n.contains(e.relatedTarget)) return;
      const r = n.getBoundingClientRect();
      if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) return;
      n.classList.remove("pc-vise"); n.querySelector(".pc-lache")?.remove();
    });
    n.addEventListener("drop", (e) => {
      e.preventDefault();
      n.classList.remove("pc-vise"); n.querySelector(".pc-lache")?.remove();
      const slug = this.glisse || e.dataTransfer.getData("text/plain");
      this.glisse = null;
      if (slug) this.deposer(slug, jour);
    });
  }

  // Fin d'un glisser (lâché ou abandonné) : plus aucune case visée.
  finGlisser() {
    this.glisse = null;
    this.zoneGrille?.classList.remove("pc-en-glisse");
    this.zoneGrille?.querySelectorAll(".pc-vise").forEach((x) => x.classList.remove("pc-vise"));
    this.zoneGrille?.querySelectorAll(".pc-lache").forEach((x) => x.remove());
  }

  // Lâcher sur un jour : hors panneau, le panneau s'ouvre avec ce contenu à ce jour ; dans le panneau, le contenu
  // (déjà dedans) change de jour, comme si tu l'avais changé dans son champ.
  deposer(slug, jour) {
    const c = this.studio.cartes.get(slug);
    if (!c) return;
    if (c.stade === "programme") { if (!this.panneau) this.proposerDeplacement(slug, jour); return; }
    if (this.panneau?.etape === "regler" && this.panneau.liste.includes(slug)) {
      const avant = this.panneau.quands.get(slug);
      const h = lireQuand(avant)?.heure || heureHabituelle(c.format, this.config().heures_par_defaut);
      if (jour < this.auj()) return;
      this.panneau.poser?.(slug, `${jour} ${h}`);
      return;
    }
    const q = quandDepose(c, jour, { heures: this.config().heures_par_defaut, auj: this.auj() });
    if (!q) { annoncer(c.format === "youtube" && !estProgrammable(c) ? RAISON_YOUTUBE : "Ce jour est déjà passé : choisis-en un autre.", "erreur"); return; }
    this.ouvrir([slug], new Map([[slug, q]]));
  }

  evenement(e, fond) {
    const plateforme = e.format === "youtube" ? "youtube" : "instagram";
    let apres = null;
    const marque = el("span", { class: `pc-f p-${plateforme}`, "aria-hidden": "true", html: svgFormat(e.format, 11) });
    const pls = (e.plateformes || []).map((p) => PLATEFORMES.find((x) => x.id === p)?.court).filter(Boolean);
    let ligne = null, etiquette;
    if (e.genre === "publie") {
      // Les vues viennent des chiffres d'Instagram (30 derniers jours) : plus vieux ou pas encore lus, juste « publié ».
      ligne = el("span", { class: "pc-ev-ligne" }, e.vues != null ? el("span", { html: icone("oeil") }) : null,
        e.vues != null ? [el("span", { class: "pc-ev-vues" }, nombre(e.vues)), el("span", {}, "vues")] : el("span", {}, "publié"));
      etiquette = `publié${e.vues != null ? `, ${nombre(e.vues)} vues` : ""}`;
    } else if (e.genre === "parti") {
      // La place qu'il quitte, pendant la proposition (rien n'a encore bougé).
      return el("div", { class: `pc-ev pc-ev-parti p-${plateforme}`, role: "note", "aria-label": `${e.titre}, programmé à ${e.heure || ""} : partirait d'ici` },
        el("span", { class: "pc-ev-titre", dataset: { titre: e.titre } }, e.titre), el("span", { class: "pc-ev-ligne" }, el("span", { class: "pc-mono" }, e.heure || ""), el("span", {}, "part d'ici")));
    } else if (e.genre === "programme") {
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", { html: icone("horloge") }), el("span", { class: "pc-mono" }, e.heure || ""),
        pls.length ? el("span", { class: "pc-ev-plat" }, ...pls.map((x) => el("i", {}, x))) : null);
      etiquette = `programmé à ${e.heure || ""}${e.plateformes?.length ? `, ${e.plateformes.map((p) => PLATEFORMES.find((x) => x.id === p)?.nom).join(" et ")}` : ""}${e.souci ? `, ${e.souci}` : ""}${e.deplace ? ", irait ici si tu confirmes" : ""}`;
    } else if (e.genre === "test" && e.membres) {
      // Les versions d'un reel d'essai le même jour : un seul bloc (22/12/2026), « 9 h → 17 h », « 5 versions » et ses
      // mini-barres. Un clic ouvre sa ligne dans le bandeau.
      const n = e.membres.length;
      // Insécables dans chaque heure : une case étroite coupe la plage entre ses deux heures, jamais dans « 17 h ».
      const hl = (h) => heureLisible(h).replace(/ /g, "\u00a0");
      const plage = e.heure && e.heure_fin && e.heure_fin !== e.heure ? `${hl(e.heure)} → ${hl(e.heure_fin)}` : hl(e.heure);
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", { html: icone("horloge") }), el("span", { class: "pc-mono" }, plage));
      const t = this.studio.cartes.get(e.slug)?.test_accroches;
      apres = el("span", { class: "pc-ev-versions" }, el("span", {}, pluriel(n, "version", "versions")),
        t?.versions ? miniBarres(t, e.membres.map((m) => m.essai)) : null);
      etiquette = `reel d'essai, ${pluriel(n, "version", "versions")} ${e.heure_fin && e.heure_fin !== e.heure ? `de ${heureLisible(e.heure)} à ${heureLisible(e.heure_fin)}` : `à ${heureLisible(e.heure)}`}${e.partis ? `, ${e.parti ? (n > 1 ? "toutes parties" : "partie") : `${e.partis} ${e.partis > 1 ? "parties" : "partie"}`}` : ""}`;
    } else if (e.genre === "test") {
      // Le bloc unique d'un test d'avant (sans heure par essai).
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", { html: icone("horloge") }), el("span", {}, e.texte));
      etiquette = `reel d'essai, ${e.texte}`;
    } else if (e.genre === "declinaison") {
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", {}, `à poster vers le ${Number(e.jour.slice(8, 10))}`));
      etiquette = `déclinaison prévue, à poster vers le ${Number(e.jour.slice(8, 10))}`;
    } else {
      ligne = el("span", { class: "pc-ev-ligne" }, el("span", { class: "pc-mono" }, e.heure || ""));
      etiquette = `nouveau, à ${e.heure || ""}, pas encore programmé`;
    }
    // Envoi en arrière-plan (22/12/2026) : déjà à sa place, l'état discret « envoi en cours » jusqu'à la fin de l'envoi.
    if (e.envoi) etiquette += ", envoi en cours";
    const b = el("button", { class: `pc-ev pc-ev-${e.genre} p-${plateforme}${e.deplace ? " pc-ev-va" : ""}${e.envoi ? " pc-ev-envoi" : ""}`, type: "button", "aria-label": `${e.titre}, ${etiquette}`,
      dataset: e.slug ? { slug: e.slug, cle: e.cle, ...(e.cles ? { cles: e.cles.join(" ") } : {}) } : {} },
      e.genre === "nouveau" ? el("span", { class: "pc-ev-mark" }, "nouveau") : e.deplace ? el("span", { class: "pc-ev-mark" }, "va ici") : null,
      e.genre === "test" ? el("span", { class: "pc-ev-mark" }, "Reel d'essai") : null,
      fond ? null : marque, el("span", { class: "pc-ev-titre", dataset: { titre: e.titre } }, e.titre), ligne, apres,
      e.gagnante ? el("span", { class: "pc-ev-gagnante" }, `version gagnante (V${String(e.gagnante).slice(1)})`) : null,
      e.souci && !fond ? el("span", { class: "pc-ev-souci" }, e.souci) : null,
      e.envoi ? el("span", { class: "pc-ev-envoi-etat", "aria-hidden": "true" }, el("i"), el("span", {}, "envoi en cours")) : null);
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
    } else if (e.genre === "test" && e.slug) {
      b.addEventListener("click", () => { if (!this.panneau) this.ouvrirTest(e.slug); });
    } else if (e.slug || e.proposition_id) {
      b.addEventListener("click", () => {
        if (this.panneau) return;
        this.studio.selectionner({ genre: "dossier", cle: e.slug || `p:${e.proposition_id}` });
      });
      // Un programmé qu'on peut encore déplacer : glissable sur un autre jour, et « Déplacer » pour le clavier.
      const c = e.genre === "programme" && !fond ? this.studio.cartes.get(e.slug) : null;
      if (c && this.peutDeplacer() && estDeplacable(c)) {
        b.draggable = true;
        b.addEventListener("dragstart", (ev) => {
          this.glisse = e.slug;
          ev.dataTransfer.effectAllowed = "move";
          ev.dataTransfer.setData("text/plain", e.slug);
          b.classList.add("pc-tire");
          this.zoneGrille?.classList.add("pc-en-glisse");
        });
        b.addEventListener("dragend", () => { b.classList.remove("pc-tire"); this.finGlisser(); });
        const dep = el("button", { class: "pc-ev-deplacer", type: "button", "aria-label": `Déplacer « ${e.titre} » sur un autre jour`, dataset: { slug: e.slug } }, "Déplacer");
        dep.addEventListener("click", (ev) => { ev.stopPropagation(); this.proposerDeplacement(e.slug, null, { clavier: true }); });
        return el("div", { class: "pc-ev-groupe" }, b, dep);
      }
    } else if (e.lien) {
      b.addEventListener("click", () => this.api.ouvrirLien(e.lien).then(() => annoncer("C'est ouvert dans ton navigateur."), (err) => annoncer(err.message, "erreur")));
    } else {
      b.setAttribute("aria-disabled", "true");
    }
    return b;
  }

  // ---------------------------------------------------------------- déplacer un programmé (05/12/2026)
  peutDeplacer() { return Boolean(this.config().changer_programmation) && !this.panneau; }

  // La proposition en cours, recalculée à chaque fois (l'heure qu'il est et la programmation peuvent changer).
  proposition() {
    const d = this.deplacement;
    const c = d && this.studio.cartes.get(d.slug);
    if (!c) return null;
    return propositionDeplacement({ carte: c, jour: d.jour, heure: d.heure, choix: d.choix, cartes: this.cartes() });
  }

  // Ouvre la proposition : jour lâché (ou, au clavier, son jour actuel à changer dans le champ), son heure par défaut.
  proposerDeplacement(slug, jour, { clavier = false } = {}) {
    const c = this.studio.cartes.get(slug);
    if (!c || !this.peutDeplacer()) return;
    const q = lireQuand(c.publication_quand);
    this.deplacement = { slug, jour: jour || q?.jour || null, heure: q?.heure || null, choix: null, clavier };
    this.fenetreFiltres = false;
    this.vue.afficher();
    setTimeout(() => {
      const z = document.querySelector(".pc-dep");
      z?.scrollIntoView({ block: "nearest" });
      (clavier ? z?.querySelector("input[type=date]") : z?.querySelector("h2"))?.focus();
    }, 40);
  }

  annulerDeplacement() {
    const slug = this.deplacement?.slug;
    const clavier = this.deplacement?.clavier;
    this.deplacement = null;
    this.vue.afficher();
    setTimeout(() => document.querySelector(clavier ? `.pc-ev-deplacer[data-slug="${CSS.escape(slug || "")}"]` : `.pc-ev[data-slug="${CSS.escape(slug || "")}"]`)?.focus(), 40);
  }

  dessinerDeplacer() {
    const z = this.zoneDeplacer;
    const d = this.deplacement;
    if (!z) return;
    if (!d || this.panneau) { z.replaceChildren(); return; }
    const c = this.studio.cartes.get(d.slug);
    if (d.resultat) {
      const fermer = el("button", { class: "bouton bouton-petit", type: "button" }, "Fermer");
      fermer.addEventListener("click", () => { this.deplacement = null; this.vue.afficher(); });
      const boite = el("section", { class: `pc-dep pc-dep-fini${d.resultat.ok ? "" : " pc-dep-rate"}`, "aria-label": "Déplacement" },
        el("p", { class: "pc-dep-message", role: "status" }, d.resultat.message), el("div", { class: "pc-dep-pied" }, fermer));
      boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.deplacement = null; this.vue.afficher(); } });
      z.replaceChildren(boite);
      return;
    }
    if (!c) { this.deplacement = null; z.replaceChildren(); return; }
    const titre = el("h2", { tabindex: "-1", id: "pc-dep-titre" }, `Déplacer « ${c.titre} »`);
    const jourC = el("input", { type: "date", class: "champ champ-date", value: d.jour || "", min: this.auj(), "aria-label": "Nouveau jour" });
    const heureC = el("input", { type: "time", class: "champ champ-heure", value: d.heure || "18:30", step: "300", "aria-label": "Heure" });
    const dyn = el("div", { class: "pc-dep-dyn" });
    const ok = el("button", { class: "bouton bouton-plein bouton-petit pc-dep-ok", type: "button" });
    const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Annuler");
    non.addEventListener("click", () => this.annulerDeplacement());
    const majBoite = () => {
      const p = this.proposition();
      if (!p) return;
      const focus = document.activeElement?.matches?.(".pc-dep input[type=radio]") ? document.activeElement.value : null;
      const morceaux = [];
      if (p.occupes.length && !p.refus && !p.inchange) {
        const nom = p.occupes.length > 1 ? `${p.occupes.map((o) => `« ${o.titre} »`).join(" et ")} y sont déjà programmés` : `« ${p.occupes[0].titre} » y est déjà programmé à ${lireQuand(p.occupes[0].quand)?.heure}`;
        const radio = (valeur, texte, off = null) => {
          const r = el("input", { type: "radio", name: "pc-dep-choix", value: valeur, checked: d.choix === valeur ? true : null, disabled: off ? true : null });
          r.addEventListener("change", () => { d.choix = valeur; majBoite(); this.majGrille(); });
          return el("label", { class: `pc-dep-option${off ? " pc-dep-option-off" : ""}` }, r, el("span", {}, texte, off ? el("small", {}, off) : null));
        };
        morceaux.push(el("fieldset", { class: "pc-dep-choix" }, el("legend", {}, `Ce jour-là, ${nom}. Que veux-tu faire ?`),
          ...p.occupes.map((o) => radio(o.slug, `Inverser avec « ${o.titre} » : il prend l'ancienne place, ${quandCourt(p.de)}.`, o.inversable ? null : ` ${PHRASE_PART_BIENTOT}`)),
          radio("meme_jour", p.occupes.length > 1 ? "Les garder tous ce jour-là." : "Garder les deux ce jour-là.")));
      }
      if (p.avertissement) morceaux.push(el("p", { class: "pc-avertir" }, p.avertissement));
      if (p.memeHeure.length) morceaux.push(el("p", { class: "pc-avertir" }, `À la même heure que ${p.memeHeure.map((t) => `« ${t} »`).join(" et ")} : ils partiraient ensemble. Tu peux changer l'heure.`));
      if (p.refus) morceaux.push(el("p", { class: "pc-dep-refus", role: "alert" }, p.refus));
      else if (p.inchange) morceaux.push(el("p", { class: "pc-dep-note" }, "C'est sa date actuelle : choisis un autre jour ou une autre heure."));
      else if (p.choixManquant) morceaux.push(el("p", { class: "pc-dep-note" }, "Choisis d'abord ce que tu fais de l'autre post."));
      else morceaux.push(el("ul", { class: "pc-dep-resume" }, ...p.phrases.map((x) => el("li", {}, x))));
      if (d.erreur) morceaux.push(el("p", { class: "pc-dep-refus", role: "alert" }, d.erreur));
      dyn.replaceChildren(...morceaux);
      const inverse = p.changements.length > 1;
      ok.textContent = d.envoi ? (inverse ? "J'inverse…" : "Je déplace…") : inverse ? "Confirmer l'inversion" : "Confirmer le déplacement";
      ok.disabled = !p.changements.length || Boolean(d.envoi);
      if (focus) dyn.querySelector(`input[type=radio][value="${CSS.escape(focus)}"]`)?.focus();
    };
    jourC.addEventListener("change", () => { d.jour = jourC.value || null; d.choix = null; d.erreur = null; majBoite(); this.majGrille(); });
    heureC.addEventListener("change", () => { d.heure = heureC.value || null; d.erreur = null; majBoite(); this.majGrille(); });
    ok.addEventListener("click", async () => {
      const p = this.proposition();
      if (!p?.changements.length || d.envoi) return;
      d.envoi = true; d.erreur = null; majBoite();
      try {
        const r = await this.api.changerProgrammation(p.changements);
        // Le résultat reste dans l'encadré (lu par les lecteurs d'écran) jusqu'à « Fermer » : pas d'annonce en double.
        this.deplacement = { slug: d.slug, resultat: { message: r.message, ok: r.complet !== false } };
        this.vue.afficher();
        setTimeout(() => document.querySelector(".pc-dep-fini button")?.focus(), 40);
      } catch (e) {
        d.envoi = false; d.erreur = e.message; majBoite();
      }
    });
    const boite = el("section", { class: "pc-dep", "aria-labelledby": "pc-dep-titre" },
      el("div", { class: "pc-dep-tete" }, titre,
        el("p", { class: "pc-dep-sous" }, `Programmé ${quandCourt(c.publication_quand)}. La grille montre où il irait : rien ne change avant ton clic.`)),
      el("div", { class: "pc-dep-champs" }, el("label", {}, el("span", {}, "Nouveau jour"), jourC), el("label", {}, el("span", {}, "Heure"), heureC)),
      dyn, el("div", { class: "pc-dep-pied" }, ok, non));
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.annulerDeplacement(); } });
    z.replaceChildren(boite);
    majBoite();
  }

  // ---------------------------------------------------------------- le panneau « Poster des contenus »
  // liste : les contenus déjà choisis (vide : on commence par les choisir) ; deposes : Map slug -> quand (lâchés).
  // reprise : ce qui avait été réglé au dernier clic (« Réessayer » après un envoi qui n'est pas parti, 22/12/2026).
  ouvrir(liste, deposes = new Map(), reprise = null) {
    this.deplacement = null;
    const programmables = new Set(this.prets().filter(estProgrammable).map((c) => c.slug));
    const ok = liste.filter((s) => programmables.has(s));
    if (this.panneau?.etape === "regler") {
      // Déjà ouvert : on ajoute.
      for (const s of ok) if (!this.panneau.liste.includes(s)) this.panneau.liste.push(s);
      for (const [s, q] of deposes) this.panneau.quands.set(s, q);
      this.completerQuands();
    } else {
      this.panneau = { etape: ok.length ? "regler" : "choix", liste: ok, quands: new Map(deposes), mode: deposes.size ? "garder" : "habituels", coches: new Set(ok), ...(reprise ? { reprise } : {}) };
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
      ...autres.map((c) => el("option", { value: c.slug, disabled: estProgrammable(c) ? null : true }, estProgrammable(c) ? c.titre : `${c.titre} (YouTube : chaîne pas reliée)`)));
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
            el("small", { id: `${id}-raison` }, ok ? (c.format === "carrousel" ? "Carrousel mis en page" : c.format === "youtube" ? "Vidéo YouTube montée" : "Reel monté") : `Vidéo YouTube : ${RAISON_YOUTUBE.charAt(0).toLowerCase()}${RAISON_YOUTUBE.slice(1)}`))));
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
