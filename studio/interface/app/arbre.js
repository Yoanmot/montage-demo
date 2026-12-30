// L'arborescence de gauche : en haut les entrées transverses, puis un dossier par idée (fond teinté
// selon le format, étiquette courte du stade dans « En cours » seulement), et dans chaque dossier ses
// fichiers, qui apparaissent au fil des étapes (contrat, section 14, lot 10).

import { el, icone, jourCourt } from "./outils.js";
import { cle, NOMS_FICHIERS, ICONES_FICHIERS, fichierParDefaut, BRAISE } from "./commun.js";
import { position } from "./etapes.js";
import { groupesArbre, lireQuand } from "./programmes.js";
import { infoFormat, plateformeDe, svgFormat } from "./formats.js";
import { estProgrammable } from "./calendrier.js";
import { visibleParEtiquette } from "./etiquettes.js";

// L'étiquette d'une carte, chez un client qui en a (réglage « etiquettes ») ; sinon rien.
const etiquetteDe = (s, c) => (s.config?.etiquettes && c.etiquette) || null;

// Du moins avancé au plus avancé (libellés : serveur/stades.mjs, LIBELLES).
const AVANCEMENT = ["gardee", "script_ecrit", "valide", "tournage_prevu", "rushs_recus", "planche", "monte", "mis_en_page", "programme"];

// Les étapes d'un dossier, de la première à « prêt à poster » (lot 12, borne du 2026-12-03 ; définies dans
// etapes.js, lot 10, avec la vue d'ensemble) : un segment par étape, rempli pour celles qui sont franchies ;
// pleine dès que le contenu est prêt à poster, et après (programmé, publié).
function progression(c) {
  const { i, n } = position(c);
  if (i < 0) return null;
  // Une vidéo YouTube se poste sur YouTube depuis Poster (11/12/2026) : « prête à poster », comme un reel.
  const fin = c.format === "youtube" ? "prête à poster" : "prêt à poster";
  return el("span", { class: "progression", role: "img", "aria-label": i === n - 1 ? fin : `étape ${i + 1} sur ${n} avant d'être ${fin}` },
    ...Array.from({ length: n }, (_, k) => el("i", { class: k <= i ? "fait" : null })));
}

// Le monteur travaille et le studio sait où il en est (06/12/2026) : une barre continue à la place des étapes.
function avancementConnu(c) {
  return c.activite === "en_cours" && Number.isFinite(c.avancement?.pourcentage) ? c.avancement : null;
}
function barreMontage(a) {
  const nom = a.detail ? `${a.libelle}, ${a.detail}` : a.libelle;
  return el("span", { class: "barre-montage", role: "img", "aria-label": `Montage : ${nom}, ${a.pourcentage} %` },
    el("i", { style: `width: ${a.pourcentage}%` }));
}

// Ce que dit un fichier à côté de son nom, selon le stade du dossier.
export function etatFichier(c, f, etatsRessources = null) {
  const s = c.stade;
  if (f === "idee" && s === "proposee") return ["à garder ?", true];
  if (f === "idee" && s === "de_cote") return ["en réserve", false];
  if (f === "brief") {
    if (s === "script_ecrit") return ["à relire", true];
    // Un fichier qui n'a que sa légende, ou son titre et sa description (13/12/2026) : rien à valider.
    if (c.sans_brief) return ["sans brief", false];
    if (s === "gardee" && c.activite) return ["en cours", false];
    if (["valide", "tournage_prevu", "rushs_recus", "planche", "monte", "mis_en_page", "programme", "publie"].includes(s)) return ["validé", false];
  }
  if (f === "montage") {
    if (s === "rushs_recus") return c.activite === "en_cours" ? ["en cours", false] : c.activite === "en_file" ? ["en attente", false] : ["à vérifier", true];
    if (s === "planche") return c.activite === "en_cours" ? ["en cours", false] : ["aperçu à valider", true];
  }
  // La miniature d'une vidéo YouTube (11/12/2026) : rien tant qu'elle n'existe pas.
  if (f === "miniature") {
    if (c.miniature === "en_cours") return ["en fabrication", false];
    if (c.miniature === "a_mettre_a_jour") return ["se refait", false];
    if (c.miniature === "erreur") return ["à mettre à jour", true];
    if (c.miniature === "prete") return ["prête", false];
    return null;
  }
  if (f === "ressource") {
    if (c.ressource === "aucune") return ["aucune", false];
    if (c.ressource === "en_ligne") {
      // Dans le site, mais lue à son adresse ? L'état réel s'il est connu (liste des ressources déjà lue).
      // La ressource reliée peut vivre ailleurs (22/11/2026) : son état se lit sous son nom à elle.
      const reel = etatsRessources?.get(c.ressource_slug || c.slug);
      if (reel === "mise_a_jour") return ["mise en ligne", false];
      if (reel === "erreur") return ["en erreur", true];
      return ["en ligne", false];
    }
    if (c.ressource === "brouillon") return ["en préparation", false];
    return ["en préparation", false];
  }
  if (f === "video" || f === "slides") {
    if (s === "programme") return ["programmée", false];
    if (s === "publie") return ["publiée", false];
    // Une vidéo YouTube sans chaîne reliée ne part pas d'ici : « prête » seulement.
    if (s === "monte" && c.format === "youtube" && !estProgrammable(c)) return ["prête", false];
    if (s === "monte" || s === "mis_en_page") return ["à poster", false];
  }
  return null;
}

export class Arbre {
  constructor(studio, racine) {
    this.studio = studio;
    this.racine = racine;
    this.groupesFermes = new Set(groupesArbre(true, true).filter((g) => g.ferme).map((g) => g.id));
    this.connus = null; // clés déjà vues : une nouvelle idée s'allume en arrivant
    this.fichiersConnus = new Map();
    // Les dossiers arrivés pendant que le studio est ouvert (créés par le chat, par exemple) : le thème peut les marquer
    // (classe « recent ») jusqu'à ce qu'on les ouvre, dix minutes au plus.
    this.arrivees = new Map();
    racine.addEventListener("keydown", (e) => this.clavier(e));
  }

  visible(c) {
    const f = this.studio.filtres.formats;
    // Les deux filtres se combinent : le format ET l'étiquette (studio de Yoan, 13/12/2026).
    return (!f?.size || f.has(c.format)) && (!this.studio.config?.etiquettes || visibleParEtiquette(c, this.studio.filtres.etiquettes));
  }

  dessiner() {
    const s = this.studio;
    s.dessinerFiltreEtiquettes?.();
    const focus = document.activeElement?.closest?.("[data-nav]")?.dataset.nav;
    const premier = this.connus === null;
    this.connus ||= new Set();
    const enfants = [this.dessinerEntrees()];
    const toutes = [...s.cartes.values()].filter((c) => this.visible(c));
    // En cours, le plus avancé en haut (Yoan, 22/11/2026) ; à stade égal, ce qui attend une réponse, puis le jour prévu.
    const rang = (c) => { const i = AVANCEMENT.indexOf(c.stade); return i < 0 ? -1 : i; };
    const ordre = (a, b) => (rang(b) - rang(a)) || (b.a_toi - a.a_toi)
      || String(a.jour_prevu || "9999").localeCompare(String(b.jour_prevu || "9999")) || a.titre.localeCompare(b.titre, "fr");
    // « Programmé » à part, entre « En cours » et « Publiés », chez un client qui le demande (Yoan, 30/11/2026).
    for (const g of groupesArbre(Boolean(s.config?.planning_programmes), Boolean(s.config?.declinaisons))) {
      const cs = toutes.filter(g.ok);
      if (g.id === "proposees") cs.sort((a, b) => String(b.maj || "").localeCompare(String(a.maj || "")) || a.titre.localeCompare(b.titre, "fr"));
      else if (g.quand) cs.sort((a, b) => String(a.publication_quand || "~").localeCompare(String(b.publication_quand || "~")) || a.titre.localeCompare(b.titre, "fr"));
      else cs.sort(ordre);
      if (!cs.length && g.id !== "proposees" && g.id !== "en-cours" && !g.toujours) continue;
      const ferme = this.groupesFermes.has(g.id);
      // Les déclinaisons pas encore vues (studio de Yoan, 04/12) : une pastille à côté du titre, éteinte quand il déroule
      // le dossier (état « vu » écrit par le serveur, jamais retenu par la page).
      const nouvelles = g.nouvelles ? cs.filter((c) => c.declinaison?.nouvelle) : [];
      const pastille = nouvelles.length ? `<span class="groupe-nb" aria-label="${nouvelles.length} ${nouvelles.length > 1 ? "nouvelles" : "nouvelle"}">${nouvelles.length}</span>` : "";
      const tete = el("button", { class: "groupe-tete", type: "button", "aria-expanded": String(!ferme), html: `${icone("bas")}<span>${g.titre}</span>${pastille}<span class="compte">${cs.length}</span>` });
      tete.addEventListener("click", () => {
        if (ferme) this.groupesFermes.delete(g.id); else this.groupesFermes.add(g.id);
        if (ferme && nouvelles.length) this.studio.api.declinaisonsVues(nouvelles.map((c) => c.proposition_id)).catch(() => {});
        this.dessiner();
      });
      const corps = el("div", { role: "group" });
      if (!ferme) {
        if (!cs.length) corps.append(el("p", { class: "groupe-vide" }, g.vide || "Rien pour l'instant."));
        for (const c of cs) corps.append(...this.dessinerDossier(c, premier, g.tags, g.quand));
      }
      enfants.push(el("section", { class: `groupe groupe-${g.id}` }, tete, corps));
    }
    this.racine.replaceChildren(...enfants);
    for (const c of s.cartes.values()) this.connus.add(cle(c));
    if (focus) this.racine.querySelector(`[data-nav="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    const choisi = this.racine.querySelector('[aria-selected="true"]');
    if (choisi && !this._defile) { choisi.scrollIntoView({ block: "nearest" }); }
  }

  // ---------- Entrées transverses ----------
  // Vue d'ensemble (les chiffres), juste dessous la publication sur Instagram, puis les tournages et
  // « À ranger » (le seul compteur orange : il attend Romain).
  dessinerEntrees() {
    const s = this.studio;
    const ent = [];
    const entree = (quoi, libelle, ico, nb, urgente) => {
      const choisi = s.sel.genre === (quoi === "accueil" ? "accueil" : "transverse") && (quoi === "accueil" || s.sel.quoi === quoi);
      // Interface « braise » : les entrées sont des boutons de la barre du haut, plus des lignes de l'arborescence.
      const n = BRAISE ? el("button", { class: `entree${urgente ? " urgente" : ""}`, type: "button", "aria-selected": String(choisi), "aria-current": choisi ? "page" : null, dataset: { nav: `t:${quoi}` } },
        el("span", { html: icone(ico) }), el("span", {}, libelle), nb ? el("span", { class: "entree-nb" }, String(nb)) : null)
        : el("div", { class: `entree${urgente ? " urgente" : ""}`, role: "treeitem", tabindex: "0", "aria-selected": String(choisi), dataset: { nav: `t:${quoi}` } },
        el("span", { html: icone(ico) }), el("span", {}, libelle), nb ? el("span", { class: "entree-nb" }, String(nb)) : null);
      n.addEventListener("click", () => s.selectionner(quoi === "accueil" ? { genre: "accueil" } : { genre: "transverse", quoi }));
      ent.push(n);
    };
    const cs = [...s.cartes.values()];
    entree("accueil", "Vue d'ensemble", "maison");
    entree("publier", "Poster", "envoi", cs.filter((c) => estProgrammable(c)).length || null);
    entree("tournage", "Tournages", "camera", s.tournages.filter((t) => t.en_cours || t.a_finir).length || null);
    // Seulement pour un client qui a un site de ressources gratuites (studio de Yoan).
    if (s.config.ressources) entree("ressources", BRAISE ? "Ressources" : "Ressources gratuites", "cadeau");
    // La Galerie (lot 15) remplace « À ranger » : toujours là. Compteur orange seulement pour une vidéo à placer (une
    // face caméra pas reconnue, ou une vidéo arrivée après la fin d'un tournage) : les photos et les b-rolls entrent
    // seuls dans la Galerie, ils n'attendent rien de lui.
    const aPlacer = s.a_ranger.filter((f) => f.type !== "photo" && f.type !== "b-roll" && f.libelle !== "ta photo").length;
    entree("galerie", "Galerie", "galerie", aPlacer || null, aPlacer > 0);
    const nav = BRAISE && document.querySelector(".nav-braise");
    if (nav) { nav.replaceChildren(...ent); return ""; }
    return el("div", { class: "entrees", role: "group", "aria-label": "Vues d'ensemble" }, ...ent);
  }

  // ---------- Un dossier et ses fichiers ----------
  dessinerDossier(c, premier, avecTags = false, avecQuand = false) {
    const s = this.studio;
    const k = cle(c);
    const ouvert = s.ouverts.has(k);
    const choisiDossier = s.sel.genre === "dossier" && s.sel.cle === k;
    const nouveau = !premier && !this.connus.has(k);
    if (nouveau) this.arrivees.set(k, Date.now());
    if (choisiDossier) this.arrivees.delete(k);
    const recent = this.arrivees.has(k) && Date.now() - this.arrivees.get(k) < 10 * 60 * 1000;
    const fmt = infoFormat(c.format);
    const ligne = el("div", {
      class: `ligne dossier f-${c.format} p-${plateformeDe(c)}${nouveau ? " nouveau" : ""}${recent ? " recent" : ""}${BRAISE && choisiDossier ? " choisi" : ""}`, role: "treeitem", tabindex: "0",
      "aria-expanded": String(ouvert), "aria-selected": String(choisiDossier && !ouvert), dataset: { nav: `d:${k}` },
      "aria-label": `${c.titre}, ${fmt.un}, ${etiquetteDe(s, c) ? `étiquette ${c.etiquette}, ` : ""}${c.a_toi ? "attend ta réponse" : avancementConnu(c) ? `${avancementConnu(c).etape === "essais" ? "essais" : "montage"} en cours, ${avancementConnu(c).pourcentage} %` : c.libelle}`,
    });
    const chevron = el("button", { class: "chevron", type: "button", tabindex: "-1", "aria-label": ouvert ? "Fermer le dossier" : "Ouvrir le dossier", html: icone("fleche") });
    chevron.addEventListener("click", (e) => { e.stopPropagation(); this.basculer(k); });
    // Pas de case à cocher (lot 11) : les actions en lot se choisissent dans la vue qui les concerne
    // (Tournages, Poster, ou le fichier où vit le bouton de l'action).
    // L'icône du format à côté du titre (le thème décide de la montrer).
    const parts = [chevron, el("span", { class: `ligne-format p-${plateformeDe(c)}`, "aria-hidden": "true", html: svgFormat(c.format) })];
    const tags = this.etiquettes(c, avecTags, avecQuand);
    // L'étiquette choisie par le client (studio de Yoan, 13/12/2026) : en tête, avant ce qui se passe.
    if (etiquetteDe(s, c)) tags.unshift(el("span", { class: "tag tag-etiquette", title: `Étiquette : ${c.etiquette}` }, c.etiquette));
    parts.push(el("span", { class: "ligne-corps" }, el("span", { class: "ligne-titre" }, c.titre),
      tags.length ? el("span", { class: "ligne-meta" }, ...tags) : null,
      avancementConnu(c) ? barreMontage(avancementConnu(c)) : avecTags ? progression(c) : null));
    ligne.append(...parts);
    ligne.addEventListener("click", () => {
      if (choisiDossier && ouvert && s.sel.fichier === fichierParDefaut(c)) { this.basculer(k); return; }
      s.selectionner({ genre: "dossier", cle: k });
    });
    if (c.slug && !["publie", "abandonne"].includes(c.stade)) s.rangement.cible(ligne, c);
    const r = [ligne];
    if (ouvert) {
      const avant = this.fichiersConnus.get(k);
      const liste = el("ul", { class: "fichiers", role: "group" });
      for (const f of c.fichiers || ["idee"]) {
        const choisi = choisiDossier && s.sel.fichier === f;
        const etat = etatFichier(c, f, s.etatsRessources);
        const n = el("li", { class: `fichier${avant && !avant.includes(f) ? " nouveau" : ""}`, role: "treeitem", tabindex: "0", "aria-selected": String(choisi), dataset: { nav: `f:${k}:${f}` } },
          el("span", { html: icone(ICONES_FICHIERS[f]) }), el("span", {}, NOMS_FICHIERS[f]),
          etat ? el("span", { class: `fichier-etat${etat[1] ? " a-toi" : ""}` }, etat[0]) : null);
        n.addEventListener("click", () => s.selectionner({ genre: "dossier", cle: k, fichier: f }));
        liste.append(n);
      }
      r.push(liste);
    }
    this.fichiersConnus.set(k, [...(c.fichiers || ["idee"])]);
    return r;
  }

  // Ce qui se fait en ce moment (attend ta réponse, en cours...) partout ; le stade seulement dans
  // « En cours » (les autres sections le disent déjà par leur titre).
  etiquettes(c, avecStade = false, avecQuand = false) {
    const r = [];
    if (c.a_toi) r.push(el("span", { class: "tag tag-a-toi" }, el("span", { class: "rond", "aria-hidden": "true" }), "attend ta réponse"));
    else if (c.activite === "en_cours") {
      // Pendant un montage : son pourcentage (l'étape est dans la barre et dans le chat du monteur).
      const a = avancementConnu(c);
      r.push(el("span", { class: "tag tag-cours", ...(a ? { title: a.detail ? `${a.libelle}, ${a.detail}` : a.libelle } : {}) }, a ? (a.etape === "finitions" ? "finitions" : `${a.etape === "essais" ? "essais" : "montage"} ${a.pourcentage} %`) : "en cours"));
    }
    else if (c.activite === "en_file") r.push(el("span", { class: "tag tag-file" }, "en attente"));
    else if (c.activite === "erreur") r.push(el("span", { class: "tag tag-erreur", title: c.erreur_message || "" }, "souci"));
    if (avecStade) r.push(el("span", { class: "tag tag-stade" }, c.libelle));
    // Dans « Programmé » : quand il part (le titre de la section dit déjà « programmé »), et ce qui cloche s'il y a lieu.
    if (avecQuand) {
      const q = lireQuand(c.publication_quand);
      const souci = !/^programmé( |$)/.test(c.libelle || "");
      if (q) r.push(el("span", { class: "tag tag-stade" }, `${jourCourt(q.jour)}${q.heure ? `, ${q.heure}` : ""}`));
      if (souci || !q) r.push(el("span", { class: "tag tag-stade" }, c.libelle));
    }
    return r;
  }

  basculer(k) {
    const s = this.studio;
    if (s.ouverts.has(k)) s.ouverts.delete(k); else s.ouverts.add(k);
    this.dessiner();
  }

  // Flèches haut et bas pour passer d'une ligne à l'autre, droite et gauche pour ouvrir et fermer.
  clavier(e) {
    const items = [...this.racine.querySelectorAll("[data-nav]")];
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    const n = items[i];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault(); n.click();
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && n.dataset.nav.startsWith("d:")) {
      const k = n.dataset.nav.slice(2);
      const ouvert = this.studio.ouverts.has(k);
      if ((e.key === "ArrowRight") !== ouvert) { e.preventDefault(); this.basculer(k); }
    }
  }
}
