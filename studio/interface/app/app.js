// Le studio (lot 9) : trois colonnes, comme un explorateur de fichiers.
// À gauche l'arborescence (un dossier par idée), au milieu le fichier ouvert, à droite le chat,
// dont la portée suit ce qui est sélectionné (contrat, section 14).

import { creerApiServeur } from "./api.js";
import { el, icone, annoncer, ilYa, pluriel, CONTACT, CONTACT_SOI } from "./outils.js";
import { Chat } from "./chat.js";
import { Arbre } from "./arbre.js";
import { Vue } from "./vue.js";
import { Rangement } from "./rangement.js";
import { NOMS_ACTION, cle, fichierParDefaut, ETROIT, ouArbre, BRAISE } from "./commun.js";
import { formatsActifs, svgFormat, basculerFormat } from "./formats.js";
import { etiquettesDuFiltre, basculerEtiquette, filtreAJour } from "./etiquettes.js";
import { relierYoutube } from "./calendrier.js";
import { monterBraise } from "./braise.js";
import { brancherListes } from "./liste.js";
import { brancherMenus } from "./menu.js";

const params = new URLSearchParams(location.search);
const MAQUETTE = params.get("maquette") === "1";
// L'interface « braise » est sombre tout le temps : ?theme= n'y change rien.
if (!BRAISE && ["light", "dark"].includes(params.get("theme"))) document.documentElement.dataset.theme = params.get("theme");

// Lot 12 : hors ligne, le bandeau ne promet plus que les changements partiront au retour (les boutons qui
// enregistrent échouent sans internet, et le chat aussi). Il dit ce qui attend la connexion.
const HORS_LIGNE = "Pas d'internet : le chat et l'enregistrement de tes textes attendent la connexion";
const syncHonnete = (s) => (s && s.etat === "hors_ligne" ? { ...s, message: HORS_LIGNE } : s || null);

class Studio {
  constructor(api) {
    this.api = api;
    this.cartes = new Map();
    this.a_ranger = []; this.file = []; this.sync = null; this.tournages = []; this.changements = null; this.stats = null;
    this.config = { prenom: document.documentElement.dataset.prenom || "", jours_par_defaut: [], heures_par_defaut: { reel: "18:30", carrousel: "12:15" } };
    // Les formats montrés dans l'arborescence : vide = tous (choix multiple, 03/12/2026).
    // Les étiquettes montrées (studio de Yoan, 13/12/2026) : vide = toutes ; se combine avec les formats.
    this.filtres = { formats: new Set(), etiquettes: new Set() };
    this.etiquettes = [];
    this.ouverts = new Set();
    this.sel = { genre: "accueil" };
    this.chats = new Map();
    this.connexion = "ok";
  }

  q(s) { return document.querySelector(s); }

  // ---------- Démarrage ----------
  async demarrer() {
    window.addEventListener("studio-deconnecte", () => { this.q(".app").classList.add("non-connecte"); document.querySelector(".annonces")?.replaceChildren(); });
    this.rangement = new Rangement(this);
    this.arbre = new Arbre(this, this.q(".arbre"));
    this.vue = new Vue(this, this.q(".col-vue"));
    this.monterBarre();
    // Lot 12 : un lien vers l'extérieur (la vidéo d'un outlier, une publication) s'ouvre dans le
    // navigateur habituel de Romain, jamais dans une fenêtre du studio sans onglets.
    const lienExterne = (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a || !/^https?:\/\//i.test(a.getAttribute("href") || "")) return;
      if (e.type === "auxclick" && e.button !== 1) return;
      e.preventDefault();
      this.api.ouvrirLien(a.href).then(() => annoncer("C'est ouvert dans ton navigateur."), (err) => annoncer(err.message, "erreur"));
    };
    document.addEventListener("click", lienExterne);
    document.addEventListener("auxclick", lienExterne);
    this.lireAdresse();
    await this.recharger();
    this.chargerStats();
    // Sous 860 px les colonnes s'empilent : les phrases « à droite » deviennent « juste en dessous ».
    ETROIT.addEventListener("change", () => { if (!this.vue.edition) this.vue.afficher(); this.majChat(); });
    this.api.ecouter({
      onEvenement: (t, d) => this.evenement(t, d),
      onConnexion: (e) => {
        const avant = this.connexion; this.connexion = e; this.dessinerSync();
        if (e === "ok" && avant === "coupe") { this.recharger(); this.chargerStats(); for (const c of this.chats.values()) c.charger(); }
      },
    });
    setInterval(() => { this.dessinerSync(); this.dessinerConso(); }, 30000);
    window.addEventListener("hashchange", () => { if (this.lireAdresse()) this.toutDessiner(); });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.activeElement?.closest("textarea, input")) return;
      this.selectionner({ genre: "accueil" });
    });
    if (MAQUETTE) this.scenarioMaquette();
  }

  monterBarre() {
    // Interface « braise » : le logo, la navigation en haut, le clic droit sur un contenu, les listes déroulantes du studio.
    if (BRAISE) { monterBraise(); brancherMenus(this); brancherListes(); }
    this.q(".marque").addEventListener("click", () => this.selectionner({ genre: "accueil" }));
    // Paramètres (04/12/2026) : un bouton discret en haut à droite, montré seulement si le client a quelque chose à régler.
    this.q(".param-bouton")?.addEventListener("click", () => this.selectionner({ genre: "transverse", quoi: "parametres" }));
    // Un onglet par format actif (formats.js) : la pastille de couleur du thème, et l'icône du format (que le thème montre
    // ou non). Choix multiple : « Tout » est allumé quand aucun format n'est isolé.
    const barre = this.q(".filtre-format");
    barre.replaceChildren(el("button", { type: "button", "data-format": "tous", "aria-pressed": "true" }, "Tout"),
      ...formatsActifs().map((f) => el("button", { type: "button", "data-format": f.id, "aria-pressed": "false" },
        el("span", { class: `pastille pastille-${f.id}`, "aria-hidden": "true" }),
        el("span", { class: `format-ico p-${f.plateforme}`, "aria-hidden": "true", html: svgFormat(f.id) }), f.nom)));
    barre.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-format]"); if (!b) return;
      this.filtres.formats = basculerFormat(this.filtres.formats, b.dataset.format);
      const choisis = this.filtres.formats;
      barre.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.format === "tous" ? !choisis.size : choisis.has(x.dataset.format))));
      barre.classList.toggle("filtre-tout", !choisis.size);
      this.arbre.dessiner();
    });
    barre.classList.add("filtre-tout");
    // Le filtre des étiquettes, sous celui des formats : mêmes clics ; dessiné avec l'arborescence (dessinerFiltreEtiquettes).
    this.q(".filtre-etiquette")?.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-etiquette]"); if (!b) return;
      const tout = b.dataset.etiquette === "";
      this.filtres.etiquettes = basculerEtiquette(this.filtres.etiquettes, tout ? null : b.dataset.etiquette, etiquettesDuFiltre(this.cartes.values()));
      this.arbre.dessiner();
    });
    // Chat général (lot 12) : repartir d'une conversation neuve. L'ancienne est gardée de côté, pas montrée.
    this.q(".chat-nouvelle").addEventListener("click", async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await this.api.nouvelleConversation("general"); await this.chats.get("general")?.charger(); this.chats.get("general")?.focus(); }
      catch (err) { annoncer(err.message, "erreur"); }
      finally { b.disabled = false; this.majNouvelle(); }
    });
    const bFile = this.q("#file-bouton");
    bFile.addEventListener("click", () => { const p = this.q("#file-liste"); p.hidden = !p.hidden; bFile.setAttribute("aria-expanded", String(!p.hidden)); this.dessinerFile(); });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#file-bouton, #file-liste")) { this.q("#file-liste").hidden = true; bFile.setAttribute("aria-expanded", "false"); }
    });
  }

  async recharger() {
    try {
      const e = await this.api.etat();
      this.cartes.clear();
      for (const c of e.cartes || []) this.cartes.set(cle(c), c);
      this.etiquettes = e.etiquettes || [];
      this.a_ranger = e.a_ranger || []; this.file = e.file || []; this.sync = syncHonnete(e.sync); this.tournages = e.tournages || []; this.changements = e.changements || null;
      this.filePause = e.file_pause || null; this.alertes = e.alertes || []; this.conso = e.conso || null;
      if (e.config) this.config = { ...this.config, ...e.config };
      // La chaîne YouTube reliée (11/12/2026) : une vidéo YouTube montée se programme depuis Poster.
      relierYoutube(this.config.youtube);
      if (e.poster_filtres) this.posterFiltres = e.poster_filtres;
      // Le code du studio a changé (mise à jour, retour arrière) : la page se recharge pour parler au bon serveur.
      if (this.version && e.version && e.version !== this.version) { this.rechargerQuandLibre(); return; }
      if (e.version) this.version = e.version;
      if (this.q(".prenom")) this.q(".prenom").textContent = this.config.prenom || "";
      this.q(".app").classList.remove("non-connecte");
      this.toutDessiner();
    } catch (err) {
      if (err.statut === 401) { this.q(".app").classList.add("non-connecte"); return; }
      annoncer(err.message, "erreur");
      this.connexion = "coupe"; this.dessinerSync();
    }
  }

  // Les chiffres Instagram : le serveur répond tout de suite avec ce qu'il a, et envoie « stats »
  // quand une relecture finit.
  async chargerStats() {
    try { this.stats = await this.api.stats(); } catch { return; }
    if (this.sel.genre === "accueil") this.vue.transverseChangee();
    else if (this.sel.genre === "transverse" && this.sel.quoi === "publier") this.vue.poster?.majGrille();
  }

  // Recharge la page, mais jamais pendant que la personne écrit (un message, un brief en cours de retouche) : on
  // attend qu'elle ait envoyé ou vidé son texte.
  rechargerQuandLibre() {
    const occupe = () => Boolean(this.vue?.edition) || [...document.querySelectorAll("textarea, input[type=text]")].some((x) => x.value.trim());
    if (!occupe()) { location.reload(); return; }
    clearInterval(this._rechargement);
    this._rechargement = setInterval(() => { if (!occupe()) location.reload(); }, 3000);
  }

  dessinerBoutonParametres() {
    const b = this.q(".param-bouton"); if (!b) return;
    b.hidden = !this.config.parametres;
    const ici = this.sel.genre === "transverse" && this.sel.quoi === "parametres";
    if (ici) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }

  // Les étiquettes déjà utilisées (pour les proposer en un clic) : celles de l'état, plus celles arrivées depuis sur une carte.
  etiquettesConnues() {
    const r = [...this.etiquettes];
    for (const c of this.cartes.values()) if (c.etiquette && !r.includes(c.etiquette)) r.push(c.etiquette);
    return r.sort((a, b) => a.localeCompare(b, "fr"));
  }

  // La rangée des étiquettes : « Tout » et une entrée par étiquette d'un contenu en cours ; cachée s'il n'y en a aucune.
  // Une étiquette choisie qui disparaît sort du filtre d'elle-même.
  dessinerFiltreEtiquettes() {
    const barre = this.q(".filtre-etiquette");
    if (!barre) return;
    const toutes = this.config.etiquettes ? etiquettesDuFiltre(this.cartes.values()) : [];
    this.filtres.etiquettes = filtreAJour(this.filtres.etiquettes, toutes);
    const choisis = this.filtres.etiquettes;
    barre.hidden = !toutes.length;
    barre.classList.toggle("filtre-tout", !choisis.size);
    const cle = JSON.stringify([toutes, [...choisis]]);
    if (barre.dataset.dessine === cle) return;
    barre.dataset.dessine = cle;
    const focus = barre.contains(document.activeElement) ? document.activeElement.dataset.etiquette : null;
    barre.replaceChildren(el("button", { type: "button", "data-etiquette": "", "aria-pressed": String(!choisis.size) }, "Tout"),
      ...toutes.map((t) => el("button", { type: "button", "data-etiquette": t, "aria-pressed": String(choisis.has(t)), title: t }, el("span", {}, t))));
    if (focus != null) [...barre.querySelectorAll("button")].find((b) => b.dataset.etiquette === focus)?.focus();
  }

  toutDessiner() { this.dessinerBoutonParametres(); this.arbre.dessiner(); this.vue.afficher(); this.majChat(); this.dessinerFile(); this.dessinerSync(); this.dessinerAlertes(); this.dessinerConso(); }

  // ---------- Consommation de l'abonnement Claude : une ligne discrète, ambre quand la limite approche ----------
  dessinerConso() {
    const z = this.q(".conso");
    const c = this.conso;
    // Effacée d'elle-même après l'heure de remise à zéro, même sans nouvelle du serveur.
    const passee = c?.jusqua && Date.parse(c.jusqua) <= Date.now();
    z.hidden = !c || passee;
    z.className = `conso conso-${c?.niveau || "large"}`;
    const phrase = c && !passee ? c.phrase : "";
    // Le pourcentage de la limite, quand la phrase en donne un : une petite jauge devant, le chiffre détaché (le thème
    // décide de les montrer ; le texte lu reste la phrase entière).
    const m = /^(.*?)(\d+(?:[.,]\d+)?) ?%(.*)$/.exec(phrase);
    if (!m) { z.textContent = phrase; return; }
    const pct = Math.max(0, Math.min(100, Number(m[2].replace(",", "."))));
    z.replaceChildren(el("span", { class: "conso-jauge", "aria-hidden": "true", style: `--pct:${pct}%` }),
      m[1], el("strong", { class: "conso-pct" }, `${m[2]} %`), m[3]);
  }

  // « Nouvelle conversation » : seulement dans le chat général, quand il a un fil et qu'il ne travaille pas.
  majNouvelle(id = this.porteeChat().id) {
    const b = this.q(".chat-nouvelle");
    const ch = this.chats.get("general");
    b.hidden = !(id === "general" && ch && ch.messages.size > 0 && ch.etat !== "en_cours");
  }

  // ---------- Alertes (lot 12) : place libre, connexion au compte Claude ----------
  dessinerAlertes() {
    const z = this.q(".alertes-studio");
    const liste = this.alertes || [];
    z.hidden = !liste.length;
    z.replaceChildren(...liste.map((a) => {
      const action = a.action === "archiver" ? el("button", { class: "bouton bouton-petit", type: "button" }, "Faire de la place") : null;
      action?.addEventListener("click", async () => {
        action.disabled = true; action.textContent = "Je fais de la place…";
        try {
          const r = await this.api.archiver();
          annoncer(r.disque_absent ? "Ton disque externe n'est pas branché : branche-le, puis réessaie."
            : r.archives ? `C'est fait : ${pluriel(r.archives, "vidéo rangée", "vidéos rangées")} sur ton disque externe.`
              : "Rien à ranger pour l'instant : aucun contenu publié n'a encore ses vidéos de tournage sur ton Mac.");
        } catch (e) { annoncer(e.message, "erreur"); }
        finally { action.disabled = false; action.textContent = "Faire de la place"; }
      });
      return el("div", { class: `bandeau-alerte bandeau-${a.genre}`, role: a.genre === "critique" ? "alert" : "status" },
        el("span", { html: icone("attention") }), el("p", {}, a.texte), action);
    }));
  }

  evenement(type, d) {
    if (type === "carte") {
      this.cartes.set(cle(d), d);
      this.arbre.dessiner(); this.vue.carteChangee(d);
      if (this.sel.genre === "dossier" && this.sel.cle === cle(d)) this.majChat();
      if (this.sel.genre !== "dossier") this.vue.transverseChangee();
      // Page « Poster » en calendrier, panneau ouvert : la grille montre tout de suite ce qui vient d'être programmé.
      if (this.vue.edition === "poster" && this.sel.genre === "transverse" && this.sel.quoi === "publier") this.vue.poster?.majGrille();
    } else if (type === "carte_retiree") {
      const k = d.slug || `p:${d.proposition_id}`;
      this.cartes.delete(k);
      if (this.sel.genre === "dossier" && this.sel.cle === k && !this.sel.attendGarde) this.selectionner({ genre: "accueil" });
      else { this.arbre.dessiner(); this.vue.transverseChangee(); }
    } else if (type === "chat") {
      this.chats.get(d.chat_id)?.recevoir(d.message, d.partiel);
      if (d.chat_id === "general") this.majNouvelle();
    } else if (type === "chat_reinitialise") { this.chats.get(d.chat_id)?.charger(); }
    else if (type === "alertes") { this.alertes = d.alertes || []; this.dessinerAlertes(); }
    else if (type === "conso") { this.conso = d.conso || null; this.dessinerConso(); }
    else if (type === "file") { this.file = d.actions || []; this.filePause = d.pause || null; this.dessinerFile(); }
    else if (type === "a_ranger") { this.a_ranger = d.fichiers || []; this.arbre.dessiner(); this.vue.transverseChangee(); }
    else if (type === "sync") { this.sync = syncHonnete(d); this.dessinerSync(); }
    else if (type === "tournages") { this.tournages = d.tournages || []; this.arbre.dessiner(); this.vue.transverseChangee(); }
    else if (type === "changements") { this.changements = d.changements || null; this.majChat(); if (this.sel.genre === "transverse" && this.sel.quoi === "publier") this.vue.transverseChangee(); }
    else if (type === "galerie") { this.vue.galerieChangee(d); }
    // Le test d'accroches (19/12) : { slug } ; la carte ouverte se relit, et la grille de « Poster ».
    else if (type === "versions" || type === "test_accroches") {
      if (this.sel.genre === "dossier" && this.sel.cle === d.slug) this.vue.carteChangee(this.cartes.get(d.slug) || { slug: d.slug });
      else if (this.sel.genre === "transverse" && this.sel.quoi === "publier") this.vue.poster?.majGrille();
    }
    else if (type === "comptes") { if (this.sel.genre === "transverse" && this.sel.quoi === "parametres") this.vue.parametres.relire(); }
    else if (type === "stats") {
      this.stats = d;
      if (this.sel.genre === "accueil") this.vue.transverseChangee();
      // Les vues de la grille de « Poster » (calendrier) se relisent sans toucher au panneau ouvert.
      else if (this.sel.genre === "transverse" && this.sel.quoi === "publier") this.vue.poster?.majGrille();
    }
  }

  // ---------- Sélection (et adresse de la page, pour retrouver où on était) ----------
  selectionner(sel, { ouvrir = true } = {}) {
    if (BRAISE) this.q(".col-vue").scrollTop = 0;
    if (sel.genre === "dossier") {
      const c = this.cartes.get(sel.cle);
      if (!c && !sel.attendGarde) sel = { genre: "accueil" };
      else if (c) {
        if (!sel.fichier || !(c.fichiers || ["idee"]).includes(sel.fichier)) sel.fichier = fichierParDefaut(c);
        if (ouvrir) this.ouverts.add(sel.cle);
      }
    }
    this.sel = sel;
    const h = sel.genre === "dossier" ? `#/d/${encodeURIComponent(sel.cle)}/${sel.fichier || ""}` : sel.genre === "transverse" ? `#/t/${sel.quoi}${sel.id ? `/${encodeURIComponent(sel.id)}` : ""}` : "#/";
    if (location.hash !== h) history.replaceState(null, "", h);
    this.dessinerBoutonParametres(); this.arbre.dessiner(); this.vue.afficher(); this.majChat();
  }

  lireAdresse() {
    const m = /^#\/(d|t)\/([^/]+)(?:\/([^/]*))?$/.exec(location.hash);
    let sel = { genre: "accueil" };
    if (m && m[1] === "d") sel = { genre: "dossier", cle: decodeURIComponent(m[2]), fichier: m[3] || null };
    if (m && m[1] === "t") sel = { genre: "transverse", quoi: m[2] === "ranger" ? "galerie" : m[2], id: m[3] ? decodeURIComponent(m[3]) : null };
    const avant = JSON.stringify(this.sel);
    this.sel = sel;
    if (sel.genre === "dossier") this.ouverts.add(sel.cle);
    return avant !== JSON.stringify(sel);
  }

  carteSel() { return this.sel.genre === "dossier" ? this.cartes.get(this.sel.cle) || null : null; }

  // ---------- Le chat de droite : sa portée suit la sélection ----------
  porteeChat() {
    const c = this.carteSel();
    if (!c || !c.slug) {
      return { id: "general", portee: "Chat général", ico: "bulle", titre: "Ton studio",
        sous: "Demande des idées, pose une question sur tout, raconte ta semaine.",
        invite: "Par exemple : fais-moi 10 idées", vide: `Ce que tu demandes ici arrive dans tes dossiers ${ouArbre()}.`,
        note: c ? "Cette idée n'a pas encore de dossier à elle : garde-la pour en parler seule. Ici, tu parles à tout ton studio." : null };
    }
    // La vidéo montée parle au monteur, comme Montage (Yoan, 13/12/2026) : c'est là qu'on regarde le rendu et qu'on
    // demande de le refaire ; le head of content n'y pouvait rien.
    if (this.sel.fichier === "montage" || this.sel.fichier === "video") {
      return { id: `${c.slug}:monteur`, portee: "Ton monteur", ico: "ciseaux", titre: c.titre, monteur: true,
        sous: "Ce qui va ou pas dans le montage de cette vidéo.", invite: "Par exemple : la 4 plus courte",
        vide: BRAISE ? "Dis-moi ce que tu veux pour le montage." : "Je monte ta vidéo quand tu cliques « Envoyer au montage ». Tu peux aussi me dire ici ce que tu veux avant." };
    }
    return { id: `${c.slug}:hoc`, portee: "Chat de ce contenu", ico: "dossier", titre: c.titre,
      sous: "Ton texte, ta légende, tes questions sur ce contenu seulement.",
      invite: "Écris ou dicte ici", vide: "Demande le brief, une autre accroche, une légende plus courte..." };
  }

  // Un changement de programmation proposé par le head of content : rien ne bouge avant ce clic (01/12).
  carteChangements() {
    const c = this.changements;
    const oui = el("button", { class: "bouton bouton-plein bouton-petit", type: "button" }, "Confirmer");
    const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Non, ne change rien");
    const faire = async (b, texte, action) => {
      oui.disabled = non.disabled = true; b.textContent = texte;
      this.changementsEnCours = true;
      try { const r = await action(); annoncer(r.message, r.complet === false ? "erreur" : undefined); }
      catch (e) { annoncer(e.message, "erreur"); }
      this.changementsEnCours = false; this.changements = null; this.majChat(); this.vue.transverseChangee();
    };
    if (this.changementsEnCours) oui.disabled = non.disabled = true;
    oui.addEventListener("click", () => faire(oui, "Je change…", () => this.api.confirmerChangements(c.id)));
    non.addEventListener("click", () => faire(non, "…", () => this.api.refuserChangements(c.id)));
    return el("div", { class: "chat-planche chat-changements", role: "status" },
      el("div", {}, el("strong", {}, "À confirmer : changer ta programmation"), el("ul", {}, ...c.phrases.map((x) => el("li", {}, x))),
        el("div", { class: "chat-changements-boutons" }, oui, non)));
  }

  majChat() {
    const p = this.porteeChat();
    const portee = this.q(".chat-portee");
    portee.className = `chat-portee${p.monteur ? " monteur" : ""}`;
    portee.innerHTML = `${icone(p.ico)}<span></span>`;
    portee.querySelector("span").textContent = p.portee;
    this.q("#chat-titre").textContent = p.titre;
    this.q(".chat-sous").textContent = p.sous;
    let ch = this.chats.get(p.id);
    if (!ch) {
      ch = new Chat({ api: this.api, chatId: p.id, vide: p.vide, invite: p.invite, onEtat: () => this.majNouvelle(), studio: this });
      this.chats.set(p.id, ch);
      ch.charger();
    }
    this.majNouvelle(p.id);
    // Le monteur travaille : la barre d'avancement de sa carte (le studio la déduit des fichiers du montage).
    if (p.monteur) ch.poserAvancement(this.carteSel()?.avancement || null);
    // Ajouter un plan de sa Galerie depuis ce chat : seulement une fois le montage commencé (Galerie d'abord).
    if (p.monteur) {
      const c = this.carteSel();
      ch.poserAjoutGalerie(Boolean(this.config?.galerie_d_abord) && Boolean(c)
        && (["en_cours", "en_file"].includes(c.activite) || ["planche", "monte", "programme", "publie"].includes(c.stade)));
    }
    const zone = this.q(".chat-zone");
    const extra = [];
    if (p.note) extra.push(el("p", { class: "chat-note" }, p.note));
    if (this.changements && !p.monteur) extra.push(this.carteChangements());
    const d = this.vue.detail;
    if (p.monteur && d && d.slug === this.carteSel()?.slug && (d.stade === "planche" || d.medias?.apercu?.retouche) && d.medias?.apercu) {
      extra.push(el("div", { class: "chat-planche" },
        el("span", {}, el("strong", {}, ETROIT.matches ? "Ton aperçu est plus haut. " : "Ton aperçu est à gauche. "), "Les notes que tu y écris arrivent ici, et ton monteur te répond ici.")));
    }
    // Le chat ne bouge pas de la page quand seuls les à-côtés changent (une carte qui avance, un
    // message qui part) : le déplacer le renvoyait tout en haut et faisait perdre la saisie en cours.
    let pile = zone.firstElementChild;
    if (!pile?.classList.contains("chat-pile") || pile.lastElementChild !== ch.racine) {
      pile = el("div", { class: "chat-pile" }, ch.racine);
      zone.replaceChildren(pile);
      ch.rattache();
    }
    while (pile.firstChild && pile.firstChild !== ch.racine) pile.firstChild.remove();
    for (const x of extra) pile.insertBefore(x, ch.racine);
    this.chatActif = ch;
    this.majRail();
  }

  // ---------- Le chat replié en rail, sur la page « Poster » en calendrier seulement (studio de Yoan, 04/12/2026) ----------
  // Un point orange et « attend ta réponse » quand une action attend ta réponse ; un clic le déplie (jusqu'à ce que tu
  // quittes la page, ou que tu le replies). Sous 860 px les colonnes s'empilent : rien n'est replié.
  majRail() {
    const surPoster = Boolean(this.config.poster_calendrier) && this.sel.genre === "transverse" && this.sel.quoi === "publier";
    if (!surPoster) this.chatDeplie = false;
    const replie = surPoster && !this.chatDeplie && !ETROIT.matches;
    const col = this.q(".col-chat");
    let rail = col.querySelector(".pc-rail");
    if (!rail && surPoster) {
      const ouvrir = el("button", { class: "pc-rail-bouton", type: "button", "aria-label": "Ouvrir le chat", html: icone("replier") });
      const chat = el("button", { class: "pc-rail-chat", type: "button", "aria-label": "Ouvrir le chat" }, el("span", { html: icone("bulle") }), el("span", { class: "pc-rail-point", hidden: true }));
      const mot = el("span", { class: "pc-rail-mot", "aria-hidden": "true" }, "Chat");
      const atoi = el("span", { class: "pc-rail-a-toi", hidden: true }, "attend ta réponse");
      rail = el("div", { class: "pc-rail" }, ouvrir, chat, mot, atoi);
      for (const b of [ouvrir, chat]) b.addEventListener("click", () => { this.chatDeplie = true; this.majRail(); this.chatActif?.focus?.(); });
      col.prepend(rail);
    }
    let replier = col.querySelector(".pc-replier");
    if (!replier && surPoster) {
      replier = el("button", { class: "bouton bouton-discret bouton-petit pc-replier", type: "button", "aria-label": "Replier le chat", title: "Replier le chat", html: icone("fleche") });
      replier.addEventListener("click", () => { this.chatDeplie = false; this.majRail(); col.querySelector(".pc-rail-bouton")?.focus(); });
      col.querySelector(".chat-tete-ligne")?.append(replier);
    }
    if (replier) replier.hidden = !surPoster || replie || ETROIT.matches;
    this.q(".colonnes").classList.toggle("pc-chat-replie", replie);
    if (!rail) return;
    const atoi = this.file.some((a) => a.statut === "a_toi");
    rail.querySelector(".pc-rail-point").hidden = !atoi;
    rail.querySelector(".pc-rail-a-toi").hidden = !atoi;
    rail.querySelector(".pc-rail-chat").setAttribute("aria-label", atoi ? "Ouvrir le chat : une réponse t'attend" : "Ouvrir le chat");
  }

  // ---------- Lancer une action (un dossier, ou plusieurs choisis dans la vue concernée) ----------
  async lancer(type, slugs) {
    try {
      await this.api.lancer(type, slugs);
      annoncer(type === "tournage" ? "Je fais ton plan de tournage : il arrive dans « Tournages » dans quelques minutes." : slugs.length > 1
        ? `C'est lancé : ${pluriel(slugs.length, NOMS_ACTION[type][0], NOMS_ACTION[type][1])}, l'un après l'autre.` : "C'est lancé.");
    } catch (e) { annoncer(e.message, "erreur"); throw e; }
  }

  // ---------- File des actions ----------
  dessinerFile() {
    const b = this.q("#file-bouton"); const texte = b.querySelector(".file-texte");
    const actives = this.file.filter((a) => ["en_cours", "en_file", "a_toi", "erreur"].includes(a.statut));
    const pause = this.filePause;
    b.hidden = !actives.length && !pause;
    this.majRail();
    if (!actives.length) { this.q("#file-liste").hidden = true; return; }
    const cours = actives.filter((a) => a.statut === "en_cours");
    const parType = {};
    for (const a of cours) parType[a.type] = (parType[a.type] || 0) + 1;
    // Les descriptions de la Galerie (lot 15) se comptent à part : « 2 fichiers à décrire » (en cours ou en attente).
    delete parType.description;
    const morceaux = Object.entries(parType).map(([t, n]) => `${pluriel(n, NOMS_ACTION[t]?.[0] || "action", NOMS_ACTION[t]?.[1] || "actions")} en cours`);
    const aDecrire = actives.filter((a) => a.type === "description" && ["en_cours", "en_file"].includes(a.statut)).length;
    if (aDecrire) morceaux.push(pluriel(aDecrire, "fichier à décrire", "fichiers à décrire"));
    const attente = actives.filter((a) => a.statut === "en_file" && a.type !== "description").length;
    if (attente) morceaux.push(`${attente} en attente`);
    const atoi = actives.filter((a) => a.statut === "a_toi").length;
    if (atoi) morceaux.push([el("b", { class: "file-n" }, String(atoi)), ` attend${atoi > 1 ? "ent" : ""} ta réponse`]);
    const err = actives.filter((a) => a.statut === "erreur").length;
    if (err) morceaux.push(`${err} en souci`);
    // En pause (limite de l'abonnement, compte déconnecté) : c'est la première chose à dire.
    if (pause) morceaux.unshift(pause.motif === "limite" ? "En pause jusqu'à la reprise de ton abonnement" : "En pause : compte Claude déconnecté");
    texte.replaceChildren(...morceaux.flatMap((x, k) => [k ? ", " : null, ...[x].flat()]).filter(Boolean));
    b.classList.toggle("a-toi", atoi > 0);
    b.classList.toggle("en-pause", Boolean(pause));
    b.classList.toggle("travaille", cours.length > 0);
    const liste = this.q("#file-liste");
    if (liste.hidden) return;
    const SANS_CONTENU = { rangement: "tes vidéos", archivage: "ton disque externe", publication: "ta publication", description: "un fichier de ta Galerie" };
    const titre = (a) => (a.slugs || [a.slug]).filter(Boolean).map((s) => this.cartes.get(s)?.titre || "un contenu").join(", ") || SANS_CONTENU[a.type] || "le chat";
    const STATUT = { en_cours: "en cours", en_file: "en attente", a_toi: "attend ta réponse", erreur: "souci" };
    const bouton = (texteB, faire) => {
      const x = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, texteB);
      x.addEventListener("click", async (e) => { e.stopPropagation(); x.disabled = true; try { await faire(); } catch (err) { annoncer(err.message, "erreur"); x.disabled = false; } });
      return x;
    };
    // Relancer : seulement un travail fait par Claude (script, plan de tournage, montage, mise en page) ; les autres
    // se relancent depuis leur bouton, dans le dossier du contenu.
    const RELANCABLES = new Set(["script", "tournage", "montage", "mise_en_page", "description", "declinaisons"]);
    liste.replaceChildren(el("p", { class: "file-tete" }, "Ce qui tourne"),
      ...(pause ? [el("p", { class: "file-pause" }, pause.phrase)] : []),
      ...actives.map((a) => {
        let boutons = null;
        if (["en_cours", "en_file"].includes(a.statut)) boutons = bouton(a.statut === "en_file" ? "Retirer" : "Arrêter", () => this.api.arreterAction(a.id));
        else if (a.statut === "erreur") {
          boutons = el("div", { class: "file-boutons" },
            RELANCABLES.has(a.type) ? bouton("Relancer", () => this.api.relancerAction(a.id)) : null,
            bouton("Effacer", () => this.api.effacerAction(a.id)));
        }
        // Sa place dans la file : combien de travaux passent avant lui (le serveur les compte).
        const place = !a.avant ? (a.attend_montage ? "en attente, un autre montage se termine d'abord" : "en attente, c'est le prochain")
          : `en attente, ${a.avant} avant lui`;
        const statut = a.statut === "erreur" && a.erreur ? a.erreur
          : a.statut === "en_file" && pause?.motif === "limite" ? "en pause, reprend tout seul"
            : a.statut === "en_file" && pause ? "en pause, en attente de la connexion"
              : a.statut === "en_file" && typeof a.avant === "number" ? place : STATUT[a.statut];
        return el("div", { class: `file-ligne file-${a.statut}` },
          el("div", {}, el("p", { class: "file-quoi" }, `${(NOMS_ACTION[a.type]?.[0] || "action").replace(/^./, (x) => x.toUpperCase())} : ${titre(a)}`),
            el("p", { class: "file-statut" }, statut)),
          boutons);
      }));
  }

  // ---------- Synchro ----------
  dessinerSync() {
    const z = this.q(".sync");
    let ico = "synchro", texte, genre = "ok";
    if (this.connexion === "coupe") { texte = "reconnexion…"; genre = "reconnexion"; }
    else if (!this.sync) { texte = ""; }
    else if (this.sync.etat === "en_cours") { texte = "Mise à jour"; genre = "cours"; }
    else if (this.sync.etat === "hors_ligne") { texte = this.sync.message || "Pas d'internet : tes changements partiront au retour"; genre = "coupe"; ico = "horsligne"; }
    else if (this.sync.etat === "conflit" || this.sync.etat === "souci") { texte = this.sync.message || `Un changement fait ailleurs coince. ${CONTACT_SOI ? "Il faut le raccorder à la main." : `Préviens ${CONTACT}.`}`; genre = "conflit"; ico = "attention"; }
    else texte = `À jour, ${ilYa(this.sync.derniere)}`;
    z.className = `sync sync-${genre}`;
    z.innerHTML = texte ? `${icone(ico)}<span>${texte}</span>` : "";
  }

  // ---------- Maquette : mises en scène pour les captures (?maquette=1&demo=...) ----------
  scenarioMaquette() {
    const demo = params.get("demo");
    if (demo === "stream" && this.sel.genre === "dossier") setTimeout(() => this.api._demoRepondre(this.porteeChat().id, "plus court, et je le fais au salon"), 400);
    if (demo === "edition") setTimeout(() => document.querySelector(".bloc-texte .bouton-modifier")?.click(), 500);
    if (demo === "recap") setTimeout(() => { for (const x of document.querySelectorAll(".pub-choix input")) x.click(); document.querySelector(".pub-groupe")?.click(); }, 500);
    if (demo === "envoi") setTimeout(() => document.querySelector(".prise-envoi input")?.click(), 700);
    if (demo === "supprimer") setTimeout(() => [...document.querySelectorAll(".choix-idee button")].find((b) => /Supprimer/.test(b.textContent))?.click(), 600);
    if (demo === "nouvelles") setTimeout(() => this.api._demoNouvellesIdees(), 600);
    if (demo === "tournage") setTimeout(() => this.selectionner({ genre: "transverse", quoi: "tournage", slugs: ["pompes-sur-les-genoux", "squat-ou-vont-tes-genoux"] }), 300);
  }
}

// ---------- Lancement ----------
async function lancer() {
  const api = MAQUETTE ? (await import("./maquette.js")).creerApiMaquette() : creerApiServeur();
  if (MAQUETTE) document.documentElement.classList.add("maquette");
  const studio = new Studio(api);
  window.studio = studio;
  studio.demarrer();
}
lancer();
