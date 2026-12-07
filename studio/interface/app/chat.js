// Un fil de discussion (chat général ou chat d'une carte), relayé au fil de l'eau.

import { el, markdown, icone, annoncer, heure, previens } from "./outils.js";
import { ChoixGalerie } from "./galerie.js";

// Fichiers joints (22/11/2026) : le trombone ou un glisser-déposer sur le chat. Chaque fichier part au studio dès qu'il
// est choisi (pastille avec sa progression), puis le message emporte leurs identifiants. Les mêmes refus que le studio,
// dits avant d'envoyer quoi que ce soit.
const JOINT_MAX = 20 * 1024 ** 2;
const JOINTS_MAX = 10;
const VIDEOS = [".mov", ".mp4", ".m4v", ".hevc", ".avi", ".mkv", ".webm", ".mts", ".m2ts", ".3gp", ".mpg", ".mpeg", ".wmv", ".flv"];
const IMAGES_VUES = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"];
const extDe = (nom) => { const i = nom.lastIndexOf("."); return i > 0 ? nom.slice(i).toLowerCase() : ""; };
const poids = (o) => (o >= 1e6 ? `${(o / 1e6).toLocaleString("fr-CH", { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(o / 1e3))} Ko`);

// Espaces insécables du français (lot 13) : « Idées proposées » ne se coupe plus avant le guillemet,
// ni avant : ? ! ;, dans une colonne étroite.
const insecables = (t) => String(t ?? "").replace(/« /g, "«\u00a0").replace(/ ([»:;?!])/g, "\u00a0$1");

// La ligne d'état sous le dernier message. Une erreur porte sa propre phrase (m.texte, écrite par le serveur : limite
// de l'abonnement avec l'heure de reprise, Claude surchargé, pas d'internet, compte déconnecté) ; la phrase fixe
// ne sert que de repli (lot 12 : avant, la phrase du serveur n'était jamais affichée).
const LIGNES_ETAT = {
  fini: "C'est fait.",
  arrete: "Tu as arrêté. Écris quand tu veux reprendre.",
  coupe: "Le studio a redémarré pendant que je travaillais. Écris « continue » pour que je reprenne.",
  erreur: `Ça a coincé. Réessaie, et si ça recommence, ${previens()}.`,
};

export class Chat {
  constructor({ api, chatId, vide, invite, onEtat, studio = null }) {
    this.api = api; this.chatId = chatId; this.onEtat = onEtat; this.studio = studio;
    // Le chat du monteur (06/12/2026) : pas de lignes d'activité, une barre d'avancement du montage pendant qu'il travaille.
    this.monteur = /:monteur$/.test(chatId);
    this.avancement = null;
    this.messages = new Map(); // n -> { message, noeud }
    this.etat = null;
    this.racine = el("section", { class: "chat", "aria-label": "Discussion" });
    this.fil = el("div", { class: "chat-fil", role: "log", "aria-live": "polite" });
    this.videNoeud = el("div", { class: "chat-vide" }, vide || "Écris ce que tu veux, comme à quelqu'un de ton équipe.");
    this.fil.append(this.videNoeud);
    this.ecrit = el("div", { class: "chat-ecrit", hidden: true }, el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i")), el("span", { texte: "en train de travailler" }));
    this.barre = el("div", { class: "chat-avancement", hidden: true, role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100" },
      el("div", { class: "av-tete" }, el("span", { class: "av-etape" }), el("span", { class: "av-pct" })),
      el("div", { class: "av-piste", "aria-hidden": "true" }, el("i")));
    this.bandeau = el("div", { class: "chat-a-toi", hidden: true, role: "status" }, el("strong", { texte: "À toi de répondre." }), el("span", { texte: " Écris ou dicte ta réponse juste en dessous." }));
    this.champ = el("textarea", { class: "chat-champ", rows: "1", placeholder: invite || "Écris ou dicte ici", "aria-label": "Ton message" });
    this.bouton = el("button", { class: "bouton bouton-plein chat-envoyer", type: "button", html: `${icone("envoyer")}<span>Envoyer</span>` });
    this.stop = el("button", { class: "bouton chat-stop", type: "button", hidden: true, html: `${icone("arreter")}<span>Arrêter</span>` });
    const aide = el("p", { class: "chat-aide" }, "Entrée envoie, Maj + Entrée va à la ligne. Pour dicter, appuie deux fois sur la touche fn.");
    this.joints = []; // { f, apercu, etat: "envoi"|"pret"|"erreur", n, id, message, tache }
    this.entreeJoints = el("input", { type: "file", multiple: true, class: "visuel-cache", tabindex: "-1", "aria-hidden": "true" });
    this.entreeJoints.addEventListener("change", () => { this.joindre([...this.entreeJoints.files]); this.entreeJoints.value = ""; });
    this.trombone = el("button", { class: "bouton-icone chat-joindre", type: "button", title: "Joindre un fichier", "aria-label": "Joindre un fichier", html: icone("trombone") });
    this.trombone.addEventListener("click", () => this.entreeJoints.click());
    // Chat du monteur, une fois le montage commencé (06/12/2026) : ajouter un plan de sa Galerie sans copier son titre.
    this.galerieBt = el("button", { class: "bouton-icone chat-joindre chat-galerie", type: "button", hidden: true,
      title: "Ajouter un plan de ta Galerie", "aria-label": "Ajouter un plan de ta Galerie", html: icone("galerie") });
    this.galerieBt.addEventListener("click", () => this.ouvrirGalerie());
    this.pastilles = el("ul", { class: "pj-pastilles", hidden: true, "aria-label": "Fichiers joints" });
    const zone = el("div", { class: "chat-saisie" }, this.bandeau, this.pastilles,
      el("div", { class: "chat-ligne" }, this.trombone, this.galerieBt, this.entreeJoints, this.champ, this.bouton, this.stop), aide);
    // « Nouveaux messages » : seulement quand on est remonté lire plus haut et que quelque chose arrive.
    this.nouveaux = el("button", { class: "chat-nouveaux", type: "button", hidden: true, html: `<span>Nouveaux messages</span>${icone("bas")}` });
    this.nouveaux.addEventListener("click", () => { this._collé = true; this.basDeFil(true, true); });
    const cadre = el("div", { class: "chat-cadre" }, this.fil, this.nouveaux);
    this.racine.append(cadre, this.ecrit, this.barre, zone);

    // Défilement comme une messagerie : collé en bas tant qu'on y est (on y est au départ), libre dès
    // qu'on remonte. Seul un défilement fait par la personne change ce choix ; tout ce qui fait grandir
    // le fil (message, réponse en cours, étape, bandeau, zone de saisie) le recolle en bas s'il l'était.
    this._collé = true; this._pos = 0;
    this.fil.addEventListener("scroll", () => {
      if (!this.fil.isConnected || !this.fil.clientHeight) return;
      this._collé = this.enBas(); this._pos = this.fil.scrollTop;
      if (this._collé) this.nouveaux.hidden = true;
    }, { passive: true });
    const recoller = () => { if (this._collé && this.fil.isConnected) this.basDeFil(true); };
    this._obs = new MutationObserver(() => {
      if (!this.fil.isConnected) return;
      if (this._collé) this.basDeFil(true);
      else if (this.messages.size && !this.enBas()) this.nouveaux.hidden = false;
    });
    this._obs.observe(this.fil, { childList: true, subtree: true, characterData: true });
    if (typeof ResizeObserver === "function") new ResizeObserver(recoller).observe(this.fil);

    this.champ.addEventListener("input", () => this.ajuster());
    // Quand la largeur du champ change (fenêtre, colonne du chat), sa hauteur suit, texte d'exemple compris (05/12/2026 :
    // « Par exemple : fais-moi 10 idées » passait sur trois lignes dans une colonne étroite et la dernière était coupée).
    if (typeof ResizeObserver === "function") {
      let largeur = 0;
      new ResizeObserver(([x]) => { const l = Math.round(x.contentRect.width); if (l && l !== largeur) { largeur = l; this.ajuster(); } }).observe(this.champ);
    }
    this.champ.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); this.envoyer(); }
    });
    this.bouton.addEventListener("click", () => this.envoyer());
    this.stop.addEventListener("click", () => this.arreter());
    this.marquerVide();

    // Glisser un fichier du Mac n'importe où sur le chat.
    const fichiers = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
    this.racine.addEventListener("dragover", (e) => { if (!fichiers(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; this.racine.classList.add("pj-survol"); });
    this.racine.addEventListener("dragleave", (e) => { if (!this.racine.contains(e.relatedTarget)) this.racine.classList.remove("pj-survol"); });
    this.racine.addEventListener("drop", (e) => {
      this.racine.classList.remove("pj-survol");
      if (!fichiers(e)) return;
      e.preventDefault();
      this.joindre([...e.dataTransfer.files]);
    });
  }

  // ---------- Fichiers joints ----------
  joindre(fichiers) {
    for (const f of fichiers) {
      if (this.joints.length >= JOINTS_MAX) { annoncer(`Tu peux joindre ${JOINTS_MAX} fichiers au plus par message.`, "erreur"); break; }
      const ext = extDe(f.name);
      const refus = VIDEOS.includes(ext)
        ? `Une vidéo ne passe pas par le chat : ajoute-la dans ta Galerie${/:(hoc|monteur)$/.test(this.chatId) ? ", ou dans Montage pour ce contenu" : ""}, puis dis-moi ici ce que tu veux en faire.`
        : f.size > JOINT_MAX ? "Trop lourd pour le chat : 20 Mo au plus." : f.size === 0 ? "Ce fichier est vide." : null;
      const j = { f, apercu: IMAGES_VUES.includes(ext) && !refus ? URL.createObjectURL(f) : null, etat: refus ? "erreur" : "envoi", n: 0, id: null, message: refus };
      this.joints.push(j);
      if (!refus) this.envoyerJoint(j);
    }
    this.dessinerJoints();
  }

  envoyerJoint(j) {
    j.tache = this.api.envoyerJoint(this.chatId, j.f, (n) => {
      j.n = n;
      const li = this.pastilles.children[this.joints.indexOf(j)];
      const p = li?.querySelector("progress");
      if (p) p.value = n;
    });
    j.tache.fin.then((r) => { j.id = r.id; j.etat = "pret"; }, (e) => { j.etat = "erreur"; j.message = e.code === "ARRETE" ? null : e.message; })
      .finally(() => this.dessinerJoints());
  }

  retirerJoint(j) {
    const i = this.joints.indexOf(j);
    if (i < 0) return;
    this.joints.splice(i, 1);
    if (j.etat === "envoi") j.tache?.arreter();
    if (j.id) this.api.retirerJoint(this.chatId, j.id).catch(() => {});
    if (j.apercu) URL.revokeObjectURL(j.apercu);
    this.dessinerJoints();
    this.champ.focus();
  }

  viderJoints() {
    for (const j of this.joints) if (j.apercu) URL.revokeObjectURL(j.apercu);
    this.joints = [];
    this.dessinerJoints();
  }

  dessinerJoints() {
    this.pastilles.hidden = !this.joints.length;
    this.marquerVide();
    this.pastilles.replaceChildren(...this.joints.map((j) => {
      const vignette = j.apercu
        ? el("img", { class: "pj-vignette", src: j.apercu, alt: "", width: "36", height: "36" })
        : el("span", { class: "pj-vignette pj-icone", html: icone("brief") });
      const etat = j.etat === "envoi"
        ? el("progress", { class: "pj-progres", max: "100", value: String(j.n), "aria-label": `Envoi de ${j.f.name}` })
        : j.etat === "erreur" ? el("span", { class: "pj-erreur" }, j.message || "Pas joint.")
          : el("span", { class: "pj-poids" }, poids(j.f.size));
      const croix = el("button", { class: "bouton-icone pj-retirer", type: "button", "aria-label": `Retirer ${j.f.name}`, title: "Retirer", html: icone("croix") });
      croix.addEventListener("click", () => this.retirerJoint(j));
      return el("li", { class: `pj-pastille pj-etat-${j.etat}` }, vignette, el("span", { class: "pj-texte" }, el("span", { class: "pj-nom", title: j.f.name }, j.f.name), etat), croix);
    }));
  }

  // ---------- Un plan de la Galerie pendant le montage ----------
  // Le bouton se montre quand le montage a commencé (avant, « Choisir dans la Galerie » de l'onglet Montage s'en charge).
  poserAjoutGalerie(actif) {
    this.galerieBt.hidden = !(this.monteur && actif && this.studio);
  }

  // Sa Galerie dans une boîte : il coche un ou plusieurs plans, dit s'il veut où les mettre ; le studio les pose dans
  // la vidéo et prévient le monteur (sa bulle apparaît dans le chat). Marche aussi pendant que le monteur travaille :
  // le message attend la fin de son étape.
  ouvrirGalerie() {
    const slug = this.chatId.replace(/:monteur$/, "");
    const note = el("textarea", { class: "champ gal-ou", rows: "2", maxlength: "1000", placeholder: "Par exemple : quand je parle du frigo, à la place du plan de la salle" });
    const champ = el("label", { class: "gal-ou-champ" }, el("span", { class: "gal-ou-titre" }, "Où le mettre ", el("span", { class: "gal-ou-aide" }, "(facultatif)")), note);
    const fermer = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("fermer")}<span>Fermer</span>` });
    const boite = el("dialog", { class: "af-boite gal-boite-montage", "aria-labelledby": "gal-montage-titre" });
    const choix = new ChoixGalerie({ api: this.api, studio: this.studio, pour: slug, types: ["b-roll", "photo"], tousLesTournages: true, avant: champ,
      invite: "Coche le plan à ajouter à ta vidéo. Tu peux en prendre plusieurs.",
      libelle: (n) => (n > 1 ? `Envoyer les ${n} à ton monteur` : "L'envoyer à ton monteur"),
      envoyer: async (ids) => {
        await this.api.ajouterAuMontage(slug, ids, note.value.trim());
        annoncer(ids.length > 1 ? "C'est envoyé : tes plans sont dans ta vidéo et ton monteur les a reçus." : "C'est envoyé : le plan est dans ta vidéo et ton monteur l'a reçu.");
        if (this.etat !== "en_cours") this.poserEtat("en_cours");
        this._collé = true; this.basDeFil(true);
      },
      apres: () => boite.close(), fermer: () => boite.close() });
    boite.append(el("div", { class: "af-boite-tete" }, el("p", { class: "af-grand-nom", id: "gal-montage-titre" }, "Ajouter un plan de ta Galerie"), fermer),
      el("div", { class: "gal-boite-corps" }, choix.racine));
    fermer.addEventListener("click", () => boite.close());
    boite.addEventListener("click", (e) => { if (e.target === boite) boite.close(); });
    // Échap ferme la boîte seulement : sans ça, le studio reviendrait aussi à l'accueil.
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); boite.close(); } });
    boite.addEventListener("close", () => { boite.remove(); this.galerieBt.focus(); });
    document.body.append(boite);
    boite.showModal();
    fermer.focus();
  }

  // Une image jointe en grand (même boîte que « Autres fichiers »).
  agrandirJoint(url, nom, retour) {
    const fermer = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("fermer")}<span>Fermer</span>` });
    const boite = el("dialog", { class: "af-boite", "aria-labelledby": "pj-grand-nom" },
      el("div", { class: "af-boite-tete" }, el("p", { class: "af-grand-nom", id: "pj-grand-nom" }, nom), fermer),
      el("div", { class: "af-boite-image" }, el("img", { class: "af-grande", src: url, alt: nom })));
    fermer.addEventListener("click", () => boite.close());
    boite.addEventListener("click", (e) => { if (e.target === boite) boite.close(); });
    // Échap ferme la boîte seulement : sans ça, le studio reviendrait aussi à l'accueil.
    boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); boite.close(); } });
    boite.addEventListener("close", () => { boite.remove(); retour?.focus(); });
    document.body.append(boite);
    boite.showModal();
    fermer.focus();
  }

  jointsDuMessage(m) {
    if (!m.joints?.length) return null;
    return el("ul", { class: "pj-msg", "aria-label": "Fichiers joints" }, ...m.joints.map((j) => {
      if (j.genre === "image") {
        const url = this.api.urlJoint(this.chatId, j.fichier);
        const b = el("button", { class: "pj-msg-image", type: "button", "aria-label": `Voir ${j.fichier} en grand` },
          el("img", { src: url, alt: "", loading: "lazy", decoding: "async" }));
        b.addEventListener("click", () => this.agrandirJoint(url, j.fichier, b));
        return el("li", {}, b);
      }
      return el("li", { class: "pj-msg-fichier" }, el("span", { class: "pj-msg-ico", html: icone("brief") }), el("span", { class: "pj-msg-nom" }, j.fichier));
    }));
  }

  ajuster() { this.champ.style.height = "auto"; this.champ.style.height = Math.min(this.champ.scrollHeight, 200) + "px"; this.marquerVide(); }

  // Rien à envoyer (champ vide ou seulement des espaces, aucun fichier joint) : le bouton porte data-vide, que le thème
  // peut griser. Le clic garde son effet (le curseur va dans le champ), Entrée aussi.
  marquerVide() { this.bouton.toggleAttribute("data-vide", !this.champ.value.trim() && !this.joints.length); }

  async charger() {
    this.fil.classList.add("charge");
    try {
      const r = await this.api.chat(this.chatId);
      this.fil.querySelectorAll(".msg").forEach((n) => n.remove());
      this.messages.clear();
      for (const m of r.messages || []) this.recevoir(m, false, true);
      this.videNoeud.hidden = this.messages.size > 0;
      this.poserEtat(r.etat ?? null);
      if (this._collé) this.basDeFil(true); else this.fil.scrollTop = this._pos;
      this._obs.takeRecords(); // un rechargement n'est pas un nouveau message
    } catch (e) { annoncer(e.message, "erreur"); }
    finally { this.fil.classList.remove("charge"); }
  }

  enBas() { return this.fil.scrollHeight - this.fil.scrollTop - this.fil.clientHeight < 60; }
  basDeFil(force, doux) {
    if (!force && !this._collé) return;
    this.nouveaux.hidden = true;
    if (doux) { this.fil.scrollTo({ top: this.fil.scrollHeight, behavior: "smooth" }); return; }
    this.fil.scrollTop = this.fil.scrollHeight; this._pos = this.fil.scrollTop;
  }

  // Le fil vient d'être (re)mis dans la page (changement de dossier, chat redessiné) : un élément qui
  // défile revient en haut quand on le déplace ; on remet la position d'avant, ou le bas s'il y était.
  rattache() {
    if (this._collé) this.basDeFil(true); else this.fil.scrollTop = this._pos;
  }

  recevoir(m, partiel, silencieux) {
    if (m.type === "etat") { this.poserEtat(m.etat); if (!LIGNES_ETAT[m.etat]) return; }
    // Chat du monteur : une ligne d'activité ne s'affiche pas (la barre dit où il en est). Un texte intermédiaire déjà
    // montré pendant qu'il s'écrivait, devenu ligne d'activité sous le même numéro, s'en va.
    if (this.monteur && m.type === "activite") {
      const avant = this.messages.get(m.n);
      if (avant && m.n) { avant.noeud.remove(); this.messages.delete(m.n); this.videNoeud.hidden = this.messages.size > 0; }
      return;
    }
    const exist = this.messages.get(m.n);
    const noeud = this.dessiner(m, partiel);
    if (exist) exist.noeud.replaceWith(noeud); else this.fil.append(noeud);
    this.messages.set(m.n, { message: m, noeud });
    this.videNoeud.hidden = this.messages.size > 0;
    if (m.type === "texte" && m.role === "studio" && this.etat !== "en_cours" && partiel) this.poserEtat("en_cours");
    if (!silencieux && this._collé) this.basDeFil(true);
  }

  dessiner(m, partiel) {
    if (m.type === "activite") return el("div", { class: "msg msg-activite" }, el("span", { class: "trait", "aria-hidden": "true" }), m.texte);
    if (m.type === "etat") {
      const texte = m.etat === "erreur" && m.texte ? m.texte : LIGNES_ETAT[m.etat];
      return el("div", { class: `msg msg-etat msg-etat-${m.etat}${m.motif ? ` msg-motif-${m.motif}` : ""}` }, insecables(texte));
    }
    if (m.role === "romain") {
      return el("div", { class: "msg msg-romain" }, m.texte ? el("div", { class: "bulle", texte: insecables(m.texte) }) : null,
        this.jointsDuMessage(m), m.le ? el("time", { texte: heure(m.le) }) : null);
    }
    const n = el("div", { class: `msg msg-studio${partiel ? " partiel" : ""}`, html: markdown(insecables(m.texte)) });
    return n;
  }

  // L'avancement du montage (carte du contenu, déduit des fichiers par le studio) : { libelle, detail, pourcentage }.
  // Sans pourcentage, seulement le nom de l'étape : jamais de chiffre inventé.
  poserAvancement(a) {
    this.avancement = this.monteur && a ? a : null;
    const b = this.barre, x = this.avancement;
    if (x) {
      const nom = x.detail ? `${x.libelle}, ${x.detail}` : x.libelle;
      const connu = Number.isFinite(x.pourcentage);
      b.querySelector(".av-etape").textContent = nom;
      b.querySelector(".av-pct").textContent = connu ? `${x.pourcentage} %` : "";
      b.querySelector(".av-piste i").style.width = connu ? `${x.pourcentage}%` : "";
      b.classList.toggle("inconnu", !connu);
      if (connu) b.setAttribute("aria-valuenow", String(x.pourcentage)); else b.removeAttribute("aria-valuenow");
      b.setAttribute("aria-valuetext", connu ? `${nom} : ${x.pourcentage} %` : nom);
      b.setAttribute("aria-label", "Avancement du montage");
    }
    this.majTravail();
  }

  // Pendant qu'il travaille : la barre du montage si on sait où il en est, sinon « en train de travailler ».
  majTravail() {
    const enCours = this.etat === "en_cours";
    const barre = enCours && Boolean(this.avancement);
    this.barre.hidden = !barre;
    this.ecrit.hidden = !enCours || barre;
  }

  poserEtat(etat) {
    this.etat = etat || null;
    const enCours = this.etat === "en_cours";
    this.majTravail();
    this.bandeau.hidden = this.etat !== "a_toi";
    this.racine.classList.toggle("attend", this.etat === "a_toi");
    this.stop.hidden = !enCours; this.bouton.hidden = enCours;
    this.onEtat?.(this.etat);
  }

  async envoyer() {
    const texte = this.champ.value.trim();
    // Rien d'écrit : le clic sur « Envoyer » met le curseur dans le champ, au lieu de ne rien faire.
    if (!texte && !this.joints.length) { this.champ.focus(); return; }
    if (this.etat === "en_cours" || this.bouton.disabled) return;
    this.bouton.disabled = true;
    try {
      // Un fichier encore en route : on attend la fin de son envoi.
      await Promise.all(this.joints.filter((j) => j.etat === "envoi").map((j) => j.tache.fin.catch(() => {})));
      if (this.joints.some((j) => j.etat === "erreur")) { annoncer("Un fichier n'a pas pu être joint : retire-le, puis envoie ton message.", "erreur"); return; }
      const joints = this.joints.map((j) => j.id);
      this.champ.value = ""; this.ajuster();
      this._collé = true; this.basDeFil(true);
      try {
        await this.api.envoyer(this.chatId, texte, joints);
        this.viderJoints();
        this.poserEtat("en_cours"); this._collé = true; this.basDeFil(true);
      } catch (e) { this.champ.value = texte; this.ajuster(); annoncer(e.message, "erreur"); }
    } finally { this.bouton.disabled = false; }
  }

  async arreter() {
    this.stop.disabled = true;
    try { await this.api.arreterChat(this.chatId); } catch (e) { annoncer(e.message, "erreur"); }
    finally { this.stop.disabled = false; }
  }

  focus() { this.champ.focus(); }
}
