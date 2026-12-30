// Un fichier de la Galerie en grand, dans une fenêtre par-dessus la page (30/12/2026, Yoan : « un pop-up serait mieux
// pour ne pas perdre le défilement où on en est »). Le même lecteur partout où une vidéo ou une photo de la Galerie
// s'ouvre : la Galerie, le choix d'un plan du brief (« Prends plutôt celui-là »), le plan pris dans la Galerie, le choix
// des fichiers d'une vidéo, les fichiers arrivés d'un tournage. Fermer : la croix, Échap, ou un clic à côté. Rien n'est
// chargé avant l'ouverture ; à la fermeture la vidéo est déchargée, le focus revient d'où on venait et la page est
// exactement au même défilement (WebKit remet parfois une colonne en haut quand le focus revient : on la remet).
import { el, icone } from "./outils.js";

let ouvert = null;

// Les zones qui défilent autour de l'élément d'où l'on vient, et la page.
function zonesDefilement(depuis) {
  const z = new Set([document.scrollingElement, document.querySelector(".col-vue")].filter(Boolean));
  for (let n = depuis?.parentElement; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1) z.add(n);
  return [...z].map((n) => [n, n.scrollTop]);
}

// sources : [{ url, type, vignette_url, libelle }] (plusieurs : un enregistrement caméra + écran, au même moment gardé).
// details : petites lignes sous le titre. decrire() : une promesse du texte « ce qu'on voit », montré quand il arrive.
// actions(fermer) : les boutons du pied. retrouver() : l'élément à qui rendre le focus si la page a été redessinée.
export function ouvrirLecteur({ titre, sources, debut = null, fin = null, details = [], decrire = null, actions = null, retour = null, retrouver = null, classe = "" }) {
  ouvert?.close();
  const src = (s) => (s.type === "photo" || debut == null ? s.url : `${s.url}#t=${debut}${fin != null ? `,${fin}` : ""}`);
  const defile = zonesDefilement(retour || document.activeElement);
  let actuelle = sources[0];
  const media = (s) => {
    if (s.type === "photo") {
      const img = el("img", { class: "lecteur-photo", src: s.url, alt: "" });
      // Une photo HEIC ne s'affiche pas dans le navigateur : son image réduite reste.
      img.addEventListener("error", () => { if (s.vignette_url && !img.src.endsWith(s.vignette_url)) img.src = s.vignette_url; }, { once: true });
      return img;
    }
    return el("video", { class: "gal-voir-video lecteur-video", controls: true, autoplay: true, playsinline: true, preload: "metadata", src: src(s), poster: s.vignette_url || null });
  };
  let lecteur = media(actuelle);
  const cadre = el("div", { class: "gal-voir-cadre lecteur-cadre" }, lecteur);
  const nom = el("p", { class: "af-grand-nom", id: "lecteur-nom" }, titre);
  const lignes = details.filter(Boolean).map((t) => el("p", { class: "gal-voir-quand" }, t));
  const voit = el("p", { class: "lecteur-voit", hidden: true });
  const fermer = el("button", { class: "bouton-icone lecteur-fermer", type: "button", "aria-label": "Fermer", title: "Fermer", html: icone("fermer") });
  let bascule = null;
  if (sources.length > 1) {
    bascule = el("div", { class: "segment", role: "group", "aria-label": "Quelle image" }, ...sources.map((s) => {
      const b = el("button", { type: "button", "aria-pressed": String(s === actuelle) }, s.libelle || (s.type === "ecran" ? "Écran" : "Caméra"));
      b.addEventListener("click", () => {
        if (s === actuelle) return;
        const t = lecteur.currentTime || 0, enPause = lecteur.paused;
        actuelle = s;
        lecteur.src = s.url; lecteur.poster = s.vignette_url || "";
        lecteur.addEventListener("loadedmetadata", () => { lecteur.currentTime = Math.min(t, lecteur.duration || t); if (!enPause) lecteur.play().catch(() => {}); }, { once: true });
        bascule.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      });
      return b;
    }));
  }
  const boite = el("dialog", { class: `af-boite gal-voir-boite lecteur ${classe}`.trim(), "aria-labelledby": "lecteur-nom" });
  const close = () => { if (boite.open) boite.close(); };
  const boutons = (actions ? actions(close) : []).filter(Boolean);
  boite.append(
    el("div", { class: "af-boite-tete" }, el("div", { class: "gal-voir-titre" }, nom, ...lignes), fermer),
    cadre,
    bascule || boutons.length || decrire ? el("div", { class: "af-boite-pied lecteur-pied" }, el("div", { class: "lecteur-gauche" }, bascule, voit), boutons.length ? el("div", { class: "lecteur-actions" }, ...boutons) : null) : null);
  fermer.addEventListener("click", close);
  boite.addEventListener("click", (e) => { if (e.target === boite) close(); });
  // Échap ferme la fenêtre seulement : sans ça, le studio reviendrait aussi à l'accueil.
  boite.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } });
  boite.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  boite.addEventListener("close", () => {
    if (ouvert === api) ouvert = null;
    if (lecteur.tagName === "VIDEO") { lecteur.pause(); lecteur.removeAttribute("src"); lecteur.load(); }
    boite.remove();
    const cible = (retour?.isConnected ? retour : retrouver?.()) || null;
    cible?.focus?.({ preventScroll: true });
    for (const [z, t] of defile) if (z.isConnected !== false && Math.abs(z.scrollTop - t) > 0) z.scrollTop = t;
    // WebKit peut encore bouger la colonne à l'image suivante (focus rendu) : on la remet une fois de plus.
    requestAnimationFrame(() => { for (const [z, t] of defile) if (z.isConnected !== false && z.scrollTop !== t) z.scrollTop = t; });
    api.onclose?.();
  });
  if (decrire) decrire().then((t) => { if (t && boite.isConnected) { voit.textContent = t; voit.hidden = false; } }).catch(() => {});
  document.body.append(boite);
  boite.showModal();
  fermer.focus({ preventScroll: true });
  const api = { boite, close, get ouvert() { return boite.open; }, onclose: null };
  ouvert = api;
  return api;
}

// Un lecteur est ouvert : la page attend qu'il se ferme avant de se redessiner (sinon la page bouge derrière lui).
export const lecteurOuvert = () => (ouvert?.ouvert ? ouvert : null);

// Les sources d'une carte de la Galerie : la vidéo, ou la caméra et l'écran d'un enregistrement double, ou la photo.
export function sourcesDe(membres) {
  return membres.filter((x) => x.url && x.type !== "son").map((x) => ({ url: x.url, type: x.type === "photo" ? "photo" : x.type, vignette_url: x.vignette_url || null }));
}
