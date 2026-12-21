// La page « Paramètres » (04/12/2026) : pour l'instant, les comptes Instagram que la veille suit, avec ajouter et
// retirer. Tout ce qu'elle montre vient des fichiers, relus par l'outil du head of content à chaque ouverture
// (contrat, section 19) ; rien n'est gardé de mémoire ici, sauf ce que la personne est en train de taper.
// Classes préfixées « param- » : aucune n'est partagée avec le reste de l'interface.
import { el, icone, annoncer, pluriel, copier } from "./outils.js";
import { enLigne, phraseCout, phraseMac } from "./nuage.js";

const fNombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const espace = (t) => t.replace(/[  ]/g, " ");

export function abonnesLisible(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  if (n >= 1e6) return `${espace(fNombre.format(Math.floor(n / 1e5) / 10))} M abonnés`;
  if (n >= 1e4) return `${espace(fNombre.format(Math.floor(n / 100) / 10))} k abonnés`;
  return `${espace(new Intl.NumberFormat("fr-FR").format(n))} ${n > 1 ? "abonnés" : "abonné"}`;
}

export function depuisLisible(jour, maintenant = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(jour || ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const memeAnnee = d.getFullYear() === maintenant.getFullYear();
  const t = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", ...(memeAnnee ? {} : { year: "numeric" }) }).format(d);
  return `suivi depuis le ${t.replace(/^1 /, "1er ")}`;
}

// Ce que la dernière veille a dit d'un compte qu'elle n'a pas pu lire, en mots simples.
function probleme(t) {
  const x = String(t || "");
  if (!x) return null;
  if (/priv/i.test(x)) return "Ce compte est passé en privé : la veille ne voit plus ses vidéos.";
  if (/introuvable|not found|404/i.test(x)) return "La dernière veille ne l'a pas trouvé : son pseudo a peut-être changé.";
  return "La dernière veille n'a pas réussi à le lire. Elle réessaie demain.";
}

// L'ordre de la liste : les derniers ajoutés d'abord, puis par ordre alphabétique.
// « 412 Go », « 1,2 To ».
export function poidsGo(o) {
  const n = Number(o) || 0;
  // Sous 1 Go : en Mo (« 14 Mo » plutôt que « 0 Go »).
  if (n > 0 && n < 1e9) return `${Math.max(1, Math.round(n / 1e6))} Mo`;
  if (n >= 1e12) return `${espace(fNombre.format(Math.round(n / 1e11) / 10))} To`;
  return `${espace(new Intl.NumberFormat("fr-FR", { maximumFractionDigits: n < 1e10 ? 1 : 0 }).format(n / 1e9))} Go`;
}

export function trierComptes(liste) {
  return [...liste].sort((a, b) => String(b.depuis || "").localeCompare(String(a.depuis || "")) || a.handle.localeCompare(b.handle, "fr"));
}

export class PageParametres {
  constructor(vue) {
    this.vue = vue; this.api = vue.api;
    this.saisie = ""; this.filtre = ""; this.confirme = null; this.occupe = false;
  }

  async rendre(jeton) {
    let v;
    // Galerie en ligne (réglage « stockage ») : sa place et son coût viennent de la lecture de la Galerie.
    const nuage = enLigne(this.vue.studio.config) ? this.api.galerie().then((d) => d.stockage || null, () => ({ erreur: true })) : null;
    try { v = await this.api.comptesVeille(); }
    catch (e) {
      this.stockage = nuage ? await nuage : undefined;
      if (nuage && jeton !== this.vue.jeton) return null;
      return el("article", { class: "vue param-vue" }, ...this.vue.entete("Paramètres"), ...[this.stockage !== undefined ? this.blocStockage(this.stockage) : null].filter(Boolean), el("p", { class: "recap-erreur" }, e.message));
    }
    this.stockage = nuage ? await nuage : undefined;
    if (jeton !== this.vue.jeton) return null;
    this.v = v;
    return this.page(v);
  }

  page(v) { return el("article", { class: "vue param-vue" }, ...this.vue.entete("Paramètres"), ...[this.stockage !== undefined ? this.blocStockage(this.stockage) : null].filter(Boolean), this.blocComptes(v)); }

  // La Galerie en ligne : la place prise en ligne et son coût du mois, la place sur le Mac, le raccourci de l'iPhone et son
  // code (copié dans le presse-papiers, jamais affiché).
  blocStockage(st) {
    const lignes = st?.erreur ? [el("p", { class: "param-etat" }, "Je n'arrive pas à lire ta Galerie pour l'instant. Réessaie dans un moment.")]
      : st ? [
        st.injoignable ? el("p", { class: "param-souci" }, el("span", { html: icone("attention") }), "Ton stockage en ligne ne répond pas. Ce qui est sur ton Mac reste là ; je réessaie tout seul.") : null,
        el("div", { class: "param-chiffres" },
          el("p", { class: "param-chiffre" }, el("strong", {}, "Ton stockage en ligne : "), [poidsGo(st.en_ligne_octets), phraseCout(st.cout_mois_eur)].filter(Boolean).join(", ")),
          el("p", { class: "param-chiffre" }, el("strong", {}, "Sur ton Mac : "), phraseMac(st.sur_mac_octets, st.cache_max_octets ?? st.cache_octets))),
        el("p", { class: "param-aide" }, "Tes vidéos restent toutes en ligne. Sur ton Mac, je garde les plus récentes et celles de tes vidéos pas encore postées ; les autres reviennent quand tu t'en sers."),
      ] : [];
    const copie = el("button", { class: "bouton bouton-petit param-code", type: "button", html: `${icone("copier")}<span>Copier ton code d'envoi</span>` });
    copie.addEventListener("click", async () => {
      copie.disabled = true;
      try {
        const { code } = await this.api.codeEnvoi();
        if (!code || !(await copier(code))) throw new Error("Je n'ai pas réussi à le copier. Réessaie.");
        annoncer("Ton code d'envoi est copié : colle-le dans le raccourci « Envoyer au studio », sur ton iPhone.");
      } catch (e) { annoncer(e.message, "erreur"); }
      copie.disabled = false;
    });
    return el("section", { class: "param-bloc param-stockage", "aria-labelledby": "param-stockage-titre" },
      el("h2", { class: "param-titre", id: "param-stockage-titre" }, "Ta Galerie en ligne"),
      ...lignes.filter(Boolean),
      el("h3", { class: "param-sous-titre" }, "Envoyer de ton iPhone"),
      el("p", { class: "param-intro" }, "Sur ton iPhone, touche «\u00a0Envoyer au studio\u00a0» (sur ton écran d'accueil) et choisis tes vidéos. Jamais par Partager dans Photos : Photos les réduit. Elles arrivent dans ta Galerie, même si ton Mac est éteint. Garde l'écran allumé pendant l'envoi."),
      el("div", { class: "param-code-ligne" }, copie, el("p", { class: "param-aide" }, "La première fois, le raccourci te demande ce code : colle-le. Il ne s'affiche jamais ici.")));
  }

  // Relit les fichiers (après une action, ou quand le serveur dit qu'une vérification est revenue).
  relire() { if (this.vue.studio.sel.quoi === "parametres") this.vue.afficher(); }
  // Redessine sans relire (ouvrir ou fermer une confirmation).
  redessiner() {
    if (this.vue.studio.sel.quoi !== "parametres" || !this.v) return;
    const haut = this.vue.racine.scrollTop;
    this.vue.poser(this.page(this.v));
    this.vue.racine.scrollTop = haut;
  }

  async faire(action, message) {
    if (this.occupe) return;
    this.occupe = true;
    try { await action(); if (message) annoncer(message); }
    catch (e) { annoncer(e.message, "erreur"); }
    finally { this.occupe = false; this.relire(); }
  }

  blocComptes(v) {
    const comptes = trierComptes(v.comptes || []);
    const attente = v.en_verification || [];
    const refus = v.refus || [];

    const champ = el("input", { class: "champ param-champ", type: "text", id: "param-ajout", name: "compte", autocomplete: "off", spellcheck: "false",
      placeholder: "Pseudo ou lien du profil Instagram", "aria-describedby": "param-ajout-aide" });
    champ.value = this.saisie;
    champ.addEventListener("input", () => { this.saisie = champ.value; });
    const ajouter = el("button", { class: "bouton bouton-plein", type: "submit", html: `${icone("plus")}<span>Ajouter</span>` });
    const form = el("form", { class: "param-ajout" },
      el("label", { class: "param-label", for: "param-ajout" }, "Ajouter un compte"),
      el("div", { class: "param-ajout-ligne" }, champ, ajouter),
      el("p", { class: "param-aide", id: "param-ajout-aide" }, "Je vérifie d'abord que le compte existe et qu'il est public. Ça prend une à deux minutes."));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const brut = champ.value.trim();
      if (!brut) { annoncer("Tape le pseudo du compte, ou colle le lien de son profil.", "erreur"); champ.focus(); return; }
      ajouter.disabled = true;
      this.faire(async () => { const r = await this.api.ajouterCompteVeille(brut); this.saisie = ""; this.dernier = r.compte; },
        "C'est noté : je vérifie le compte, puis il sera pris en compte à la prochaine veille.");
    });

    const lignesAttente = attente.map((x) => el("li", { class: "param-ligne param-attente" },
      el("span", { class: "param-signe", "aria-hidden": "true" }),
      el("div", { class: "param-texte" },
        el("p", { class: "param-pseudo" }, `@${x.handle}`),
        el("p", { class: "param-etat" }, x.verifie ? "Compte vérifié : je l'ajoute à ta liste."
          : x.en_retard ? "La vérification prend plus de temps que prévu. Je réessaie tout seul." : "Je vérifie que ce compte existe et qu'il est public…")),
      x.verifie ? null : el("button", { class: "bouton bouton-discret bouton-petit", type: "button",
        onclick: () => this.faire(() => this.api.oublierVerification(x.id), `@${x.handle} n'est pas ajouté.`) }, "Annuler")));
    const lignesRefus = refus.map((x) => el("li", { class: "param-ligne param-refus", role: "status" },
      el("span", { class: "param-ico-refus", html: icone("attention") }),
      el("div", { class: "param-texte" }, el("p", { class: "param-pseudo" }, `@${x.handle} n'est pas ajouté`), el("p", { class: "param-etat" }, x.message)),
      el("button", { class: "bouton bouton-discret bouton-petit", type: "button",
        onclick: () => this.faire(() => this.api.oublierVerification(x.id)) }, "Compris")));

    const liste = el("ul", { class: "param-liste", "aria-label": "Les comptes suivis" });
    const dessinerListe = () => {
      const f = this.filtre.trim().replace(/^@/, "").toLowerCase();
      const vus = f ? comptes.filter((x) => x.handle.includes(f) || String(x.nom || "").toLowerCase().includes(f)) : comptes;
      liste.replaceChildren(...(vus.length ? vus.map((x) => this.ligneCompte(x)) : [el("li", { class: "param-vide" }, f ? "Aucun compte ne correspond." : "Ta veille ne suit encore aucun compte.")]));
    };
    dessinerListe();
    const filtre = comptes.length > 8 ? el("input", { class: "champ param-filtre", type: "search", placeholder: "Chercher dans la liste", "aria-label": "Chercher dans la liste" }) : null;
    if (filtre) { filtre.value = this.filtre; filtre.addEventListener("input", () => { this.filtre = filtre.value; dessinerListe(); }); }

    return el("section", { class: "param-bloc", "aria-labelledby": "param-comptes-titre" },
      el("h2", { class: "param-titre", id: "param-comptes-titre" }, "Les comptes que ta veille suit"),
      el("p", { class: "param-intro" }, "Chaque matin, ta veille regarde les nouvelles vidéos de ces comptes et te remonte celles qui marchent nettement mieux que d'habitude. Ce que tu changes ici est pris en compte à la prochaine veille."),
      form,
      attente.length || refus.length ? el("ul", { class: "param-suivi", "aria-live": "polite" }, ...lignesRefus, ...lignesAttente) : null,
      el("div", { class: "param-liste-tete" }, el("p", { class: "param-nombre" }, pluriel(comptes.length, "compte suivi", "comptes suivis")), filtre),
      liste);
  }

  ligneCompte(x) {
    const meta = [abonnesLisible(x.abonnes), depuisLisible(x.depuis)].filter(Boolean);
    const souci = probleme(x.probleme);
    const ligne = el("li", { class: `param-ligne param-compte${this.dernier === x.handle ? " param-neuf" : ""}`, dataset: { compte: x.handle } });
    const texte = el("div", { class: "param-texte" },
      el("p", { class: "param-qui" },
        el("a", { class: "param-pseudo", href: `https://www.instagram.com/${encodeURIComponent(x.handle)}/` }, `@${x.handle}`),
        x.nom ? el("span", { class: "param-nom" }, x.nom) : null),
      meta.length ? el("p", { class: "param-meta" }, meta.join(" · ")) : null,
      souci ? el("p", { class: "param-souci" }, el("span", { html: icone("attention") }), souci) : null);
    if (this.confirme === x.handle) {
      const oui = el("button", { class: "bouton bouton-petit param-oui", type: "button" }, "Oui, ne plus le suivre");
      const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Annuler");
      oui.addEventListener("click", () => { oui.disabled = non.disabled = true; oui.textContent = "Je le retire…";
        this.faire(async () => { await this.api.retirerCompteVeille(x.handle); this.confirme = null; }, `@${x.handle} ne sera plus suivi à partir de la prochaine veille.`); });
      non.addEventListener("click", () => { this.confirme = null; this.redessiner(); this.vue.racine.querySelector(`[data-compte="${x.handle}"] .param-retirer`)?.focus(); });
      ligne.classList.add("param-confirme");
      ligne.append(texte, el("div", { class: "param-confirmation", role: "group", "aria-label": `Retirer @${x.handle}` },
        el("p", {}, `Ne plus suivre @${x.handle} ? Les vidéos déjà trouvées chez lui restent.`), el("div", { class: "param-boutons" }, oui, non)));
      setTimeout(() => non.focus(), 0);
      return ligne;
    }
    ligne.append(texte, el("button", { class: "bouton bouton-discret bouton-petit param-retirer", type: "button", "aria-label": `Retirer @${x.handle}`,
      onclick: () => { this.confirme = x.handle; this.redessiner(); } }, "Retirer"));
    return ligne;
  }
}
