// La Galerie épurée : tout, du plus récent au plus ancien ; une ligne pour chercher, choisir un type et trier.
// La même grille sert dans l'onglet Montage, pour choisir les fichiers d'une vidéo.
import { VueGalerie, ChoixGalerie, Selecteur, unites, titreDe, nomType, vu, minutes, correspond, enAnalyse, raisonPasPris, mentionAussi } from "./galerie.js";
import { el, icone, annoncer, pluriel } from "./outils.js";
import { enLigne, signe, lu, lignesEtat, ligneRapatriement, suiviDe, aRecuperer, horsLigne, HORS_LIGNE, connaitre } from "./nuage.js";
const MOIS = ["janv.", "févr.", "mars", "avril", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const TYPES = [["tous", "Tout"], ["face", "Face cam"], ["ecran", "Écran"], ["b-roll", "B-roll"], ["photo", "Photo"], ["son", "Son"]];
const ICO = { face: "camera", ecran: "video", "b-roll": "film", photo: "photo", son: "son" };
const TRIS = { recents: ["Plus récents", (a, b) => String(b.ajoute_le).localeCompare(String(a.ajoute_le))], anciens: ["Plus anciens", (a, b) => String(a.ajoute_le).localeCompare(String(b.ajoute_le))], lourds: ["Plus lourds", (a, b) => (b.taille || 0) - (a.taille || 0)] };
const depart = () => ({ types: new Set(), q: "", tri: "recents" });

function filtrer(fichiers, f) {
  return unites(fichiers).filter((u) => (!f.types.size || u.membres.some((x) => f.types.has(vu(x)))) && u.membres.some((x) => correspond(x, f.q))).sort(TRIS[f.tri][1]);
}
// Un fichier filmé pendant un tournage le dit sur sa carte ; les autres ne disent rien.
function tournageDe(u) {
  const p = u.membres.find((x) => x.tournage_plan)?.tournage_plan; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p || "");
  return m ? `Tournage du ${Number(m[3])} ${MOIS[Number(m[2]) - 1]}` : null;
}
// nuage : la Galerie en ligne (réglage « stockage ») ; son petit signe se met à droite, avant la durée.
function visuel(u, nuage = false) {
  const f = u.paire ? u.cam : u.f; const son = f.type === "son";
  const onde = () => { let g = [...f.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); return el("span", { class: "gv-onde", "aria-hidden": "true" }, ...Array.from({ length: 26 }, () => { g = (g * 1103515245 + 12345) >>> 0; return el("i", { style: `height:${16 + (g >>> 16) % 78}%` }); })); };
  const type = u.paire ? "Écran partagé" : nomType(f); const t = tournageDe(u);
  return [son ? onde() : f.vignette_url ? el("img", { src: f.vignette_url, alt: "", loading: "lazy", draggable: "false" }) : el("span", { class: "gv-vide", html: icone(ICO[vu(f)] || "film") }),
    u.paire && u.ecran.vignette_url ? el("img", { class: "gv-mini", src: u.ecran.vignette_url, alt: "", loading: "lazy" }) : null,
    nuage && signe(f) ? el("span", { class: "gv-haut" }, el("span", { class: "gv-type", title: type, html: icone(ICO[vu(f)] || "film") }), el("span", { class: "gv-droite" }, signe(f), f.duree_s ? el("span", { class: "gv-duree" }, minutes(f.duree_s)) : null))
      : el("span", { class: "gv-haut" }, el("span", { class: "gv-type", title: type, html: icone(ICO[vu(f)] || "film") }), f.duree_s ? el("span", { class: "gv-duree" }, minutes(f.duree_s)) : null),
    el("span", { class: "gv-bas" }, t ? el("em", {}, t) : null, el("strong", {}, u.membres.some(enAnalyse) ? "J'arrive, une seconde" : titreDe(f)))];
}

// Une seule ligne : chercher, le type, l'ordre. `maj` redessine la grille seule, la barre garde le focus.
function barreOutils(f, maj, types = TYPES) {
  const q = el("input", { class: "champ", type: "search", placeholder: "Chercher", "aria-label": "Chercher dans la Galerie", value: f.q }); q.addEventListener("input", () => { f.q = q.value; maj(); });
  // Plusieurs types à la fois ; « Tout » les enlève tous, et revient seul quand ils sont tous choisis.
  const seg = el("div", { class: "segment", role: "group", "aria-label": "Types" }, ...types.map(([v, t]) => el("button", { type: "button", "data-t": v, onclick: () => { if (v === "tous") f.types.clear(); else if (!f.types.delete(v)) f.types.add(v); if (f.types.size === types.length - 1) f.types.clear(); montrer(); maj(); } }, t)));
  const montrer = () => seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.t === "tous" ? !f.types.size : f.types.has(x.dataset.t)))); montrer();
  const tri = el("select", { class: "champ", "aria-label": "Trier" }, ...Object.entries(TRIS).map(([k, v]) => el("option", { value: k, selected: f.tri === k || null }, v[0]))); tri.addEventListener("change", () => { f.tri = tri.value; maj(); });
  return el("div", { class: "gv-outils" }, el("label", { class: "gv-q" }, el("span", { html: icone("chercher") }), q), seg, tri);
}

export class Galerie extends VueGalerie {
  constructor(vue) { super(vue); this.f = depart(); }
  async page(jeton) {
    let d; try { d = await this.api.galerie(); } catch (e) { return el("article", { class: "vue" }, el("h1", { class: "vue-titre" }, "Galerie"), el("p", { class: "recap-erreur" }, e.message)); }
    if (jeton !== this.vue.jeton) return null;
    this.donnees = d; this.arreterEcoute();
    const ajouter = el("button", { class: "bouton bouton-plein bouton-petit", type: "button", onclick: () => this.ajout.choisir(), html: `${icone("plus")}<span>Ajouter</span>` });
    // Galerie en ligne : ce qui arrive de l'iPhone, la mise en ligne, ce qu'on récupère, le ménage proposé.
    const nuage = enLigne(this.studio.config) ? [...lignesEtat(this, d), this.reception(d)].filter(Boolean) : [];
    const art = el("article", { class: "vue vue-gv" }, el("header", { class: "page-tete" }, el("h1", { class: "vue-titre" }, "Galerie"), ajouter), ...nuage, barreOutils(this.f, () => this.majGrille()), this.ajout.racine, this.grille());
    this.ajout.brancher(art); return art;
  }
  majGrille() {
    if (!this._grille) return; const l = filtrer(this.donnees?.fichiers || [], this.f); const nuage = enLigne(this.studio.config);
    this._grille.replaceChildren(l.length ? el("ul", { class: "gv" }, ...l.map((u) => { const f = u.paire ? u.cam : u.f; const son = f.type === "son";
      return el("li", { class: `gv-c${son ? " gal-carte-son son" : ""}`, dataset: { id: f.id } }, el("button", { class: "gv-b", type: "button", "aria-label": `${titreDe(f)}, ${nomType(f)}${nuage ? lu(f) : ""}`, onclick: (e) => this.voir(u, e.currentTarget) }, ...visuel(u, nuage)), son ? this.boutonEcoute(f) : null); }))
      : el("p", { class: "vide-doux" }, this.donnees?.total ? "Rien ne correspond." : "Ta Galerie est vide."));
  }
}

export class Choix extends ChoixGalerie {
  constructor(o) { super({ ...o, tousLesTournages: true }); }
  dessiner() {
    this.f2 ||= depart();
    const types = TYPES.filter(([v]) => v !== "son" && (v === "tous" || !this.types || this.types.includes(v)));
    this._zone = el("div", {}); this._pied = el("footer", { class: "gv-pied" });
    this._nuage = el("div", { class: "gv-nuage" });
    this.racine.replaceChildren(barreOutils(this.f2, () => this.majZone(), types), this._zone, this.avant || "", ...(enLigne(this.studio?.config) ? [this._nuage] : []), this._pied);
    if (enLigne(this.studio?.config)) connaitre(this.donnees.fichiers);
    this.majZone();
  }
  majZone() {
    const l = filtrer(this.donnees.fichiers, this.f2);
    const nuage = enLigne(this.studio?.config);
    this._zone.replaceChildren(l.length ? el("ul", { class: "gv gv-choisir" }, ...l.map((u) => {
      const tete = u.paire ? u.cam : u.f; const deja = u.membres.every((x) => x.dans_ce_contenu); const pris = () => u.ids.every((x) => this.choix.has(x)); const li = el("li", { class: "gv-c", dataset: { ids: u.ids.join(",") } });
      const b = el("button", { class: "gv-b", type: "button", "aria-pressed": String(pris()), disabled: deja || null, "aria-label": `${titreDe(tete)}${nuage ? lu(tete) : ""}${deja ? ", déjà dans cette vidéo" : ""}` }, ...visuel(u, nuage), el("span", { class: "gv-coche", html: icone("coche") }));
      b.addEventListener("click", () => { const p = pris(); u.ids.forEach((x) => (p ? this.choix.delete(x) : this.choix.add(x))); b.setAttribute("aria-pressed", String(!p)); this.majPied(); });
      const video = u.membres.find((x) => x.url && x.type !== "photo"); const voir = video ? el("button", { class: "gal-voir gv-voir", type: "button", "aria-label": `Regarder ${titreDe(tete)}`, html: icone("lecture") }) : null;
      voir?.addEventListener("click", () => this.regarder(u, voir)); li.append(b, ...(voir ? [voir] : [])); return li;
    })) : el("p", { class: "vide-doux" }, "Rien ne correspond."));
    this.majPied();
  }
  majPied() {
    const n = this.choix.size;
    const ok = el("button", { class: "bouton bouton-plein", type: "button", disabled: !n || this.envoi || null }, this.libelle ? this.libelle(n) : n ? `Ajouter à la vidéo (${n})` : "Ajouter à la vidéo");
    const nuage = enLigne(this.studio?.config);
    ok.addEventListener("click", async () => { this.envoi = true; ok.disabled = true;
      // Galerie en ligne : ce qui n'est pas sur le Mac se récupère d'abord (le serveur attend la fin pour répondre).
      if (nuage) { this.horsLigne = null; this.rapat = aRecuperer(this.donnees.fichiers, [...this.choix]); this.majNuage(); }
      try { if (this.envoyer) await this.envoyer([...this.choix]); else await this.api.choisirGalerie(this.pour, [...this.choix]); this.choix.clear(); this.envoi = false; this.rapat = null; this.apres?.(); return; }
      catch (e) {
        // Hors ligne : rien de cassé, la vidéo se pose au retour de la connexion (le serveur la garde).
        if (nuage && horsLigne(e)) { this.horsLigne = e.message || HORS_LIGNE; this.choix.clear(); annoncer(this.horsLigne); this.envoi = false; this.rapat = null; this.majZone(); return; }
        annoncer(e.message, "erreur");
      }
      this.envoi = false; this.rapat = null; this.majPied(); });
    this._pied.replaceChildren(el("button", { class: "bouton bouton-discret", type: "button", onclick: () => this.fermer?.() }, "Fermer"), ok);
    if (nuage) this.majNuage();
  }
  // Galerie en ligne : pendant l'envoi du choix, les fichiers qu'on récupère ; ou la phrase « hors ligne ». Sinon rien.
  majNuage() {
    if (!this._nuage) return;
    const r = this.envoi ? suiviDe(this.rapat) : null;
    this._nuage.replaceChildren(...[r?.ids?.length ? ligneRapatriement(r)
      : this.horsLigne ? el("p", { class: "nuage-ligne nuage-attente", role: "status" }, el("span", { html: icone("horsligne") }), el("span", {}, this.horsLigne)) : null].filter(Boolean));
  }
}

// Le choix d'un seul fichier (un plan du brief, une photo de slide, un plan au montage) avec les cartes de la Galerie
// (30/12/2026, Yoan : « une preview comme dans la galerie ») : l'image en hauteur, le type, la durée, le titre. Un clic
// choisit la carte ; le bouton de lecture l'ouvre en grand (« Prendre celui-ci » dedans). Ce qui ne peut pas être pris
// reste visible, grisé, avec sa raison en dessous.
export class SelecteurPlan extends Selecteur {
  grilleDe(visibles) {
    const nuage = enLigne(this.studio?.config);
    return el("ul", { class: "gv gv-choisir gv-un" }, ...visibles.map((f) => {
      const pas = raisonPasPris(f); const aussi = pas ? null : mentionAussi(f);
      const b = el("button", { class: "gv-b", type: "button", "aria-pressed": String(f.id === this.choix), disabled: pas ? true : null,
        "aria-label": `${titreDe(f)}${pas ? ` : ${pas}` : aussi ? ` : ${aussi}` : ""}` }, ...visuel({ f, membres: [f] }, nuage), el("span", { class: "gv-coche", html: icone("coche") }));
      b.addEventListener("click", () => this.choisir(f));
      return el("li", { class: `gv-c${f.id === this.choix ? " choisie" : ""}`, dataset: { id: f.id } }, b, this.boutonVoir(f, "gal-voir gv-voir"), pas ? el("span", { class: "gv-raison" }, pas) : null);
    }));
  }
}
