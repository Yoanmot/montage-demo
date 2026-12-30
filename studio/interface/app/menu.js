// Le clic droit sur un contenu (à gauche, sur l'accueil, dans le calendrier), l'étiquette en fenêtre, et la vidéo de
// référence qui s'ouvre par-dessus le studio au lieu de partir dans le navigateur.
import { el, icone, annoncer } from "./outils.js";
import { cle } from "./commun.js";

export function fenetre(nom, contenu, classe = "") {
  document.querySelector("body > .boite-fond")?.remove(); const retour = document.activeElement;
  const fond = el("div", { class: "boite-fond" }); const fermer = () => { document.removeEventListener("keydown", touche, true); fond.remove(); retour?.isConnected && retour.focus?.({ preventScroll: true }); };
  const boite = el("section", { class: `boite ${classe}`, role: "dialog", "aria-modal": "true", "aria-label": nom }, el("header", {}, el("h2", {}, nom), el("button", { class: "bouton-icone", type: "button", "aria-label": "Fermer", html: icone("fermer"), onclick: () => fermer() })), contenu);
  const touche = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermer(); }
    if (e.key === "Tab") { const f = [...boite.querySelectorAll("button:not(:disabled), input, a[href], iframe")]; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0)?.focus(); } }
  };
  fond.addEventListener("pointerdown", (e) => { if (e.target === fond) fermer(); });
  document.addEventListener("keydown", touche, true); fond.append(boite); document.body.append(fond); return fermer;
}

export function ouvrirEtiquette(s, c) {
  const k = cle(c); const actuelle = () => s.cartes.get(k)?.etiquette || null; let fermer;
  const poser = async (t) => { try { const r = await s.api.etiquette(k, t); s.etiquettes = r.etiquettes || s.etiquettes; const x = s.cartes.get(k); if (r.etiquette) x.etiquette = r.etiquette; else delete x.etiquette; fermer(); s.arbre.dessiner(); if (s.sel.genre === "dossier" && s.sel.cle === k) s.vue.afficher(); } catch (e) { annoncer(e.message, "erreur"); } };
  const champ = el("input", { class: "champ", type: "text", maxlength: "24", placeholder: "Nouvelle étiquette", "aria-label": "Nouvelle étiquette", autocomplete: "off" });
  const creer = el("button", { class: "bouton bouton-plein", type: "submit", disabled: true }, "Créer"); champ.addEventListener("input", () => { creer.disabled = !champ.value.trim(); });
  const f = el("form", { class: "eq-creer" }, champ, creer); f.addEventListener("submit", (e) => { e.preventDefault(); if (champ.value.trim()) poser(champ.value.trim()); });
  fermer = fenetre("Étiquette", el("div", { class: "eq" }, el("p", { class: "eq-pour" }, c.titre), el("div", { class: "eq-liste" }, ...s.etiquettesConnues().map((t) => el("button", { type: "button", "aria-pressed": String(t === actuelle()), onclick: () => poser(t === actuelle() ? "" : t) }, t))), f), "petite");
  champ.focus();
}

function actions(s, c) {
  const a = s.api; const faire = (fn, dit) => async () => { try { await fn(); annoncer(dit); } catch (e) { annoncer(e.message, "erreur"); } }; const id = c.proposition_id;
  const etq = ["crayon", c.etiquette ? "Changer l'étiquette" : "Ajouter une étiquette", () => ouvrirEtiquette(s, c)];
  if (c.stade === "proposee") return [["coche", "Garder l'idée", faire(() => a.garder(id, null), "Idée gardée.")], etq, null, ["ranger", "Mettre de côté", faire(() => a.mettreDeCote(id), "Mise de côté.")], ["corbeille", "Supprimer", faire(() => a.supprimer(id, null), "Supprimée."), true]];
  if (c.stade === "de_cote") return [["fleche", "Remettre dans les idées", faire(() => a.reprendre(id), "De retour dans tes idées.")], ["coche", "Garder l'idée", faire(() => a.garder(id, null), "Idée gardée.")], null, ["corbeille", "Supprimer", faire(() => a.supprimer(id, null), "Supprimée."), true]];
  if (c.stade === "abandonne") return [["fleche", "Remettre en cours", faire(() => a.reprendreContenu(c.slug), "De retour dans En cours.")], etq];
  if (["programme", "publie"].includes(c.stade)) return [["calendrier", "Voir dans le calendrier", () => s.selectionner({ genre: "transverse", quoi: "publier" })], etq];
  return [etq, null, ["ranger", "Mettre de côté", faire(() => a.abandonner(c.slug, null), "Mis de côté.")]];
}

function ouvrirMenu(s, c, x, y, source) {
  document.querySelector(".menu-c")?.remove(); let m;
  const fermer = (focus) => { m.remove(); document.removeEventListener("pointerdown", dehors, true); window.removeEventListener("blur", fermer); if (focus === true) source?.focus?.(); };
  const dehors = (e) => { if (!m.contains(e.target)) fermer(); };
  const ouvrir = ["dossier", "Ouvrir", () => s.selectionner({ genre: "dossier", cle: cle(c) })];
  m = el("div", { class: "menu-c", role: "menu", "aria-label": c.titre }, ...[ouvrir, ...actions(s, c)].map((l) => (l ? el("button", { type: "button", role: "menuitem", class: l[3] ? "danger" : "", onclick: () => { fermer(); l[2](); }, html: `${icone(l[0])}<span>${l[1]}</span>` }) : el("hr"))));
  m.addEventListener("keydown", (e) => { const b = [...m.querySelectorAll("button")]; const i = b.indexOf(document.activeElement); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); b[(i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus(); } if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); fermer(true); } });
  document.body.append(m); const r = m.getBoundingClientRect(); m.style.left = `${Math.min(x, innerWidth - r.width - 10)}px`; m.style.top = `${Math.min(y, innerHeight - r.height - 10)}px`;
  m.querySelector("button").focus(); document.addEventListener("pointerdown", dehors, true); window.addEventListener("blur", fermer);
}

// ---------- La vidéo de référence ----------
export function integrable(url) {
  let m;
  if ((m = /instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]{6,})/.exec(url)) && m[2] !== "audio") return { src: `https://www.instagram.com/${m[1] === "p" ? "p" : "reel"}/${m[2]}/embed/`, classe: "insta", nom: "Instagram" };
  if ((m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url))) return { src: `https://www.youtube-nocookie.com/embed/${m[1]}`, classe: /shorts/.test(url) ? "insta" : "large", nom: "YouTube" };
  if ((m = /tiktok\.com\/.*\/video\/(\d+)/.exec(url))) return { src: `https://www.tiktok.com/player/v1/${m[1]}`, classe: "insta", nom: "TikTok" };
  return null;
}
export function ouvrirVideo(url, titre = "Vidéo de référence") {
  const v = integrable(url); if (!v) return false;
  const cadre = el("iframe", { src: v.src, title: `${titre}, ${v.nom}`, allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
  fenetre(titre, el("div", { class: "ref-v" }, el("div", { class: "ref-attente" }, el("span", { class: "points" }, el("i"), el("i"), el("i"))), cadre, el("a", { class: "ref-lien", href: url, "data-dehors": "1", target: "_blank", rel: "noopener" }, `Ouvrir sur ${v.nom}`)), `ref ${v.classe}`);
  return true;
}
// Le premier lien vidéo cité dans les textes d'un contenu : la vidéo dont il s'inspire.
export function reference(d) {
  for (const t of [d.source?.lien, d.textes?.idee, d.textes?.script]) for (const m of String(t || "").matchAll(/https?:\/\/[^\s)>\]»]+/g)) if (integrable(m[0])) {
    const compte = d.source?.compte || /@[\w.]{3,}/.exec(String(t).slice(Math.max(0, m.index - 160), m.index + 200))?.[0]; return { url: m[0], compte: compte?.replace(/\.$/, "") };
  }
  return null;
}
export function boutonReference(d) {
  const r = reference(d); if (!r) return null;
  return el("button", { class: "ref-b", type: "button", onclick: () => ouvrirVideo(r.url, r.compte || "Vidéo de référence") }, el("span", { html: icone("lecture") }), r.compte ? `La vidéo de ${r.compte}` : "La vidéo de référence");
}

export function brancherMenus(s) {
  document.addEventListener("contextmenu", (e) => {
    if (e.target.closest("input, textarea, [contenteditable]") || String(getSelection()).trim()) return; // le menu du Mac garde copier et coller
    const n = e.target.closest("[data-nav^='d:'], [data-slug], [data-cle-c]"); const k = n?.dataset.nav?.slice(2) || n?.dataset.slug || n?.dataset.cleC; const c = k && s.cartes.get(k);
    e.preventDefault(); if (!c) { document.querySelector(".menu-c")?.remove(); return; }
    const r = n.getBoundingClientRect(); ouvrirMenu(s, c, e.clientX || r.left + 20, e.clientY || r.top + 20, n);
  });
  document.addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (!a || a.dataset.dehors || !a.closest(".col-vue, .col-chat")) return; if (a.closest(".rp-liens")) return; if (ouvrirVideo(a.href)) { e.preventDefault(); e.stopPropagation(); } }, true);
}
