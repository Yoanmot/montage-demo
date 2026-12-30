// Interface « braise » (studio de Yoan, 19/12/2026) : les tournages. Chaque plan est une bande de pellicule (les vidéos
// tournées ensemble), un bouton pour en créer un ; un plan ouvert est un storyboard, une planche par vidéo, une case par
// prise. Toutes les fonctions du plan d'avant restent : coche écrite par le serveur, « je ne la fais pas », « même plan
// que », écran de tournage et mindmap, accroches du test, ce qui arrive dans la Galerie, la vraie fin du tournage.
import { el, icone, pluriel, annoncer } from "./outils.js";
import { image, marqueFormat } from "./accueil.js";
import { estVideo } from "./formats.js";
import { morceauxDuTexte } from "./morceaux.js";
import { monterTournageVersions } from "./versions-ui.js";
const MOIS = ["janv.", "févr.", "mars", "avril", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

// Toujours quatre cases de même largeur : jusqu'à quatre vidéos, les cases libres restent vides ; au-delà, trois vidéos
// et « + N » à la place de la quatrième (Yoan, 20/12/2026).
function pellicule(s, slugs) {
  const plein = slugs.length > 4;
  const vues = slugs.slice(0, plein ? 3 : 4).map((k, i) => el("span", { class: "pel-i" }, image(s.cartes.get(k) || { format: "reel" }), el("b", {}, String(i + 1))));
  const fin = plein ? [el("span", { class: "pel-plus" }, `+ ${slugs.length - 3}`)] : Array.from({ length: 4 - slugs.length }, () => el("span", { class: "pel-vide" }));
  return el("div", { class: "pel", "aria-hidden": "true" }, ...vues, ...fin);
}
function carte(vue, t, grand) {
  const s = vue.studio; const d = new Date(t.cree_le); const titres = t.contenus;
  const av = el("div", { class: "tn-av" }); const compte = el("span", {}, grand ? "À tourner" : "");
  const n = el("button", { class: `tn${grand ? " tn-grand" : ""}`, type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "tournage", id: t.id }), "aria-label": `Tournage du ${d.getDate()} ${MOIS[d.getMonth()]}, ${pluriel(titres.length, "vidéo", "vidéos")}` },
    pellicule(s, t.contenus),
    el("div", { class: "tn-bas" }, el("div", { class: "tn-date" }, el("strong", {}, String(d.getDate())), el("span", {}, MOIS[d.getMonth()])),
      el("div", { class: "tn-txt" }, el("p", { class: "tn-nb" }, compte), grand ? av : null)));
  if (!grand) compte.textContent = t.tournes ? pluriel(t.tournes, "plan tourné", "plans tournés") : t.a_finir ? "à finir de ranger" : "";
  if (grand) vue.api.tournage(t.id).then((p) => { const b = (p.bulles || []).filter((x) => !x.deja && !p.suivi?.sautees?.includes(x.n)); const f = b.filter((x) => p.suivi?.coches?.includes(x.n)).length;
    av.replaceChildren(el("div", { class: "tn-cases" }, ...b.map((x) => el("i", { class: p.suivi?.coches?.includes(x.n) ? "fait" : "" }))), el("small", {}, `${f} sur ${pluriel(b.length, "plan", "plans")}`)); }).catch(() => {});
  return n;
}

export function ouvrirCreation(vue, preselection = []) {
  const s = vue.studio; document.querySelector(".boite-fond")?.remove();
  const ordre = ["valide", "script_ecrit", "tournage_prevu"];
  const cs = [...s.cartes.values()].filter((c) => c.slug && estVideo(c.format) && ordre.includes(c.stade)).sort((a, b) => ordre.indexOf(a.stade) - ordre.indexOf(b.stade));
  const choix = preselection.filter((k) => cs.some((c) => c.slug === k));
  const retour = document.activeElement; const fond = el("div", { class: "boite-fond" });
  const fermer = () => { fond.remove(); document.removeEventListener("keydown", touche, true); retour?.focus?.(); };
  const touche = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermer(); } };
  const go = el("button", { class: "bouton bouton-plein bouton-grand", type: "button" });
  const tuiles = cs.map((c) => { const b = el("button", { class: "cr-t", type: "button" }, el("span", { class: "cr-n" }), marqueFormat(c), el("strong", {}, c.titre), el("small", {}, c.stade === "tournage_prevu" ? "déjà dans un plan" : c.libelle));
    b.addEventListener("click", () => { const i = choix.indexOf(c.slug); if (i < 0) choix.push(c.slug); else choix.splice(i, 1); maj(); }); b.slug = c.slug; return b; });
  const maj = () => { for (const b of tuiles) { const i = choix.indexOf(b.slug); b.setAttribute("aria-pressed", String(i >= 0)); b.firstChild.textContent = i >= 0 ? String(i + 1) : ""; } go.disabled = !choix.length; go.textContent = choix.length ? `Créer le plan (${pluriel(choix.length, "vidéo", "vidéos")})` : "Créer le plan"; };
  go.addEventListener("click", async () => { go.disabled = true; try { await s.lancer("tournage", [...choix]); fermer(); vue.afficher(); } catch (e) { annoncer(e.message, "erreur"); maj(); } });
  const x = el("button", { class: "bouton-icone", type: "button", "aria-label": "Fermer", html: icone("fermer"), onclick: fermer });
  fond.append(el("section", { class: "boite", role: "dialog", "aria-modal": "true", "aria-label": "Créer un plan de tournage" }, el("header", {}, el("h2", {}, "Tu filmes quoi ?"), x),
    cs.length ? el("div", { class: "cr-liste" }, ...tuiles) : el("p", { class: "vide-doux boite-vide" }, "Aucun brief prêt à tourner pour l'instant."), el("footer", {}, go)));
  fond.addEventListener("pointerdown", (e) => { if (e.target === fond) fermer(); });
  document.addEventListener("keydown", touche, true); document.body.append(fond); maj(); (tuiles[0] || x).focus();
}

export function vueTournages(vue) {
  const s = vue.studio;
  if (s.sel.slugs) { const pre = s.sel.slugs; delete s.sel.slugs; setTimeout(() => ouvrirCreation(vue, pre), 60); }
  const prepa = s.file.some((a) => a.type === "tournage" && ["en_cours", "en_file"].includes(a.statut));
  const enCours = s.tournages.filter((t) => t.en_cours || t.a_finir); const faits = s.tournages.filter((t) => !enCours.includes(t));
  return el("article", { class: "vue vue-tn" }, el("header", { class: "page-tete" }, el("h1", { class: "vue-titre" }, "Tournages"),
    el("button", { class: "bouton bouton-plein bouton-grand", type: "button", disabled: prepa || null, onclick: () => ouvrirCreation(vue), html: `${icone("plus")}<span>Créer un plan de tournage</span>` })),
  prepa ? el("div", { class: "tn tn-prepa", role: "status" }, el("span", { class: "points" }, el("i"), el("i"), el("i")), "Ton plan se prépare") : null,
  enCours.length ? el("section", {}, el("h2", { class: "titre-carte" }, "À tourner"), el("div", { class: "tn-liste" }, ...enCours.map((t) => carte(vue, t, true)))) : null,
  faits.length ? el("section", {}, el("h2", { class: "titre-carte" }, "Déjà tournés"), el("div", { class: "tn-grille" }, ...faits.map((t) => carte(vue, t, false)))) : null,
  !s.tournages.length && !prepa ? el("p", { class: "vide-doux" }, "Pas encore de tournage.") : null);
}

// Un plan ouvert : une planche par vidéo, une case par prise. Un clic sur la case : c'est filmé (écrit par le serveur).
export async function vuePlan(vue, jeton) {
  const s = vue.studio; const id = s.sel.id;
  const retour = el("button", { class: "bouton-icone", type: "button", "aria-label": "Tous les tournages", html: icone("gauche"), onclick: () => s.selectionner({ genre: "transverse", quoi: "tournage" }) });
  let t;
  try { t = vue._planPret?.id === id ? vue._planPret : await vue.api.tournage(id); }
  catch (e) { return el("article", { class: "vue sb" }, el("header", { class: "sb-tete" }, retour, el("div", { class: "sb-av" }, el("p", {}, el("strong", {}, "Tournage")))), el("p", { class: "recap-erreur" }, e.message)); }
  vue._planPret = null;
  if (jeton !== vue.jeton) return vue.racine.firstChild || el("div");
  const suivi = t.suivi || { coches: [], sautees: [], envoi: false, verification: null };
  const fini = Boolean(suivi.valide_le); const rangement = suivi.rangement || null;
  const redessiner = (rep) => { if (rep?.bulles) vue._planPret = { ...rep, id }; vue.afficher(); };
  const reception = t.reception || null; const arrive = Boolean(reception?.en_cours?.length);
  const gda = Boolean(s.config?.galerie_d_abord); const g = t.galerie || null;
  vue.suivreReception(id, jeton, { suivi, reception, galerie: gda ? g : null });
  const libre = !fini && !rangement?.en_cours;
  const coches = new Set(suivi.coches || []); const sautees = new Set(suivi.sautees || []);
  const toutes = t.bulles || [];
  const fait = (b) => coches.has(b.n) || b.deja || b.galerie;
  const utiles = toutes.filter((b) => !sautees.has(b.n)); const n = utiles.filter(fait).length;

  // Ce que le studio a à dire (rangement en cours ou raté, plan à finir) : seulement quand il y a quelque chose.
  let etape = null;
  if (rangement?.en_cours) etape = vue.etape("<strong>Je range tes fichiers</strong>", null, { cours: true });
  else if (rangement?.erreur) etape = vue.etape(`<strong>Le rangement n'a pas abouti.</strong> ${rangement.erreur} Relance-le avec le bouton en bas.`, null, { aToi: true });
  else if (suivi.a_finir) etape = vue.etape("<strong>Tournage pas fini de ranger.</strong> Attention : il manque encore des fichiers. Envoie-les, puis « Ranger maintenant ».", null, { aToi: true });

  const ico = (b) => (b.voix ? "son" : b.type === "face" ? (b.ecran_partage ? "video" : "camera") : b.type === "photo" ? "photo" : "film");
  const duree = (x) => (x >= 60 ? `${Math.floor(x / 60)} min ${String(x % 60).padStart(2, "0")}` : `${x} s`);
  const prise = (b) => {
    const faite = fait(b); const saut = sautees.has(b.n); const face = b.type === "face";
    const gestes = b.mouvements || []; const dit = gestes.flatMap((m) => (m.phrases || []).map((x) => x.phrase)).filter(Boolean);
    const tx = gestes.map((m) => m.texte).filter(Boolean).join(", puis ") || b.photo || b.titre || "";
    const titre = face ? (b.voix ? "Ta voix" : b.ecran_partage ? "Face caméra, écran partagé" : "Face caméra") : tx.charAt(0).toUpperCase() + tx.slice(1);
    const cocher = !b.deja && !b.galerie && !saut && libre;
    const cadre = el("button", { class: "sb-cadre", type: "button", disabled: cocher ? null : true, "aria-pressed": String(faite), "data-n": String(b.n),
      "aria-label": `${titre}${b.contenus?.length ? `, ${[...new Set(b.contenus.map((c) => c.titre))].join(", ")}` : ""} : ${faite ? "filmé" : "à filmer"}` },
      el("span", { class: "sb-ico", html: icone(ico(b)) }), el("span", { class: "sb-coche", html: icone("coche") }),
      b.duree_s ? el("b", {}, duree(b.duree_s)) : null,
      saut ? el("em", {}, "passée") : b.galerie ? el("em", {}, "Galerie") : b.deja ? el("em", {}, "déjà filmé") : null);
    cadre.addEventListener("click", async () => { cadre.disabled = true; try { redessiner(await vue.api.cocherPlan(id, b.n, !coches.has(b.n))); } catch (e) { annoncer(e.message, "erreur"); vue.afficher(); } });
    const corps = el("div", { class: "sb-txt" }, el("strong", {}, titre));
    if (b.aussi?.length) corps.append(el("p", { class: "pl-k" }, `Sert aussi pour ${b.aussi.map((x) => `« ${x} »`).join(", ")}`));
    if (face) {
      if (b.voix) corps.append(el("p", { class: "pl-k" }, "Seul le son sert : téléphone posé, au calme, tu peux lire."));
      if (b.ecran_partage) corps.append(vue.blocMindmap(b, id));
      if (b.script) {
        const ms = morceauxDuTexte(b.script, { parLigne: b.decoupage === "morceaux", accroche: b.accroche });
        const l = el("div", { class: "sb-script" }, ...ms.map((m) => el("p", { class: `${m.accroche ? "prise-accroche" : ""}${m.partie ? " prise-partie" : ""}`.trim() || null }, m.texte)));
        const bt = el("button", { class: "sc-changer", type: "button", "aria-expanded": "false" }, "Tout lire");
        bt.addEventListener("click", () => { const o = l.classList.toggle("ouvert"); bt.textContent = o ? "Replier" : "Tout lire"; bt.setAttribute("aria-expanded", String(o)); });
        corps.append(l, bt);
      } else corps.append(el("p", { class: "pl-k" }, "Le texte n'est pas encore écrit."));
      if (b.essais) { const z = el("div", { class: "prise-essais" }); monterTournageVersions(z, b); corps.append(z); }
    } else {
      if (dit.length) corps.append(el("p", { class: "pl-q" }, `« ${dit[0]} »`));
      const k = [b.lieu, b.consigne].filter(Boolean).join(", "); if (k) corps.append(el("p", { class: "pl-k" }, k));
    }
    if (saut) corps.append(vue.priseSautee(b, id, suivi, toutes, libre, redessiner));
    else if (b.ajoutee) corps.append(el("p", { class: "pl-k" }, "Ajouté après coup."));
    if (!b.deja && !b.galerie && libre) {
      const sauter = el("button", { class: "lien-texte prise-sauter", type: "button" }, saut ? "Je la fais finalement" : "Je ne la fais pas");
      sauter.addEventListener("click", async () => { sauter.disabled = true; try { redessiner(await vue.api.sauterPrise(id, b.n, !saut)); } catch (e) { annoncer(e.message, "erreur"); vue.afficher(); } });
      corps.append(sauter);
    }
    return el("div", { class: `sb-p${face ? " face" : ""}${faite ? " fait" : ""}${saut ? " saut" : ""}`, "data-n": String(b.n) }, cadre, corps);
  };

  // Une planche par vidéo : sa face caméra d'abord, puis ses plans ; une prise sans vidéo va dans « Autres prises ».
  const planche = (titre, slug, bs) => {
    const u = bs.filter((b) => !sautees.has(b.n)); const f = u.filter(fait).length; const c = slug && s.cartes.get(slug);
    return el("section", { class: "sb-v", "data-video": slug || "" }, el("header", {},
      el("button", { class: "sb-titre", type: "button", disabled: c ? null : true, onclick: () => c && s.selectionner({ genre: "dossier", cle: slug }) }, el("span", { class: "sb-mini" }, image(c || { format: "reel" })), el("strong", {}, titre)),
      el("span", { class: f === u.length && u.length ? "complet" : "" }, u.length ? `${f}/${u.length}` : "passée")),
    el("div", { class: "sb-g" }, ...bs.map(prise)));
  };
  const ordre = (a, b) => (b.type === "face") - (a.type === "face") || a.n - b.n;
  const vus = new Set();
  const videos = (t.contenus || []).map((c) => { const bs = toutes.filter((b) => !vus.has(b.n) && b.contenus?.[0]?.slug === c.slug).sort(ordre); bs.forEach((b) => vus.add(b.n)); return bs.length ? planche(c.titre, c.slug, bs) : null; }).filter(Boolean);
  const autres = toutes.filter((b) => !vus.has(b.n));
  if (autres.length) videos.push(planche("Autres prises", null, autres.sort(ordre)));

  // Ce qui arrive (Galerie d'abord : la carte des reçus ; sinon : la case « tout est envoyé » et la vérification).
  let arrivee = null;
  if (gda) arrivee = vue.recusDuTournage(id, g, suivi, toutes.some((b) => b.ecran_partage && !b.deja));
  else if (!fini) {
    const envoi = el("input", { type: "checkbox", checked: suivi.envoi || null, disabled: !libre || null, "aria-label": "Tout est envoyé sur ton Mac" });
    envoi.addEventListener("change", async () => { envoi.disabled = true; try { redessiner(await vue.api.cocherPlan(id, "envoi", envoi.checked)); } catch (e) { annoncer(e.message, "erreur"); vue.afficher(); } });
    const ver = suivi.envoi ? suivi.verification : null;
    arrivee = el("article", { class: `prise prise-envoi${suivi.envoi ? " faite" : ""}` },
      el("label", { class: "prise-tete" }, envoi, el("span", { class: "prise-idee" }, "Tout est envoyé sur ton Mac")),
      ver ? el("p", { class: `verif ${ver.complet ? "verif-ok" : "verif-manque"}`, role: "status" }, el("span", { html: icone(ver.complet ? "coche" : "attention") }), el("span", {}, ver.message)) : null,
      ...(reception?.en_cours || []).map((f) => el("p", { class: "recap-charge", role: "status" }, el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i")), `En cours de réception : ${f.taille_lisible}`)));
  }

  // La fin : « Terminer » en haut (la vraie validation, active seulement quand le serveur le permet) ; après la fin,
  // « Ranger maintenant » si des fichiers attendent (hors Galerie d'abord).
  const terminer = fini ? null : el("button", { class: "bouton bouton-plein bouton-grand", type: "button", disabled: suivi.peut_valider && libre ? null : true, title: suivi.peut_valider ? null : "Quand tout ce que tu as filmé est arrivé" }, "Terminer");
  terminer?.addEventListener("click", async () => { terminer.disabled = true; try { redessiner(await vue.api.validerTournage(id)); annoncer(gda ? "Tournage terminé." : "Je range tes fichiers."); } catch (e) { annoncer(e.message, "erreur"); redessiner(e.donnees); } });
  let ranger = null;
  if (!gda && fini && !rangement?.en_cours) {
    ranger = el("button", { class: `bouton ${suivi.a_finir ? "bouton-plein" : ""}`, type: "button", disabled: arrive || null, html: `${icone(suivi.a_finir ? "coche" : "synchro")}<span>${suivi.a_finir ? "Ranger maintenant" : "Ranger ce qui est arrivé depuis"}</span>` });
    ranger.addEventListener("click", async () => { ranger.disabled = true; try { redessiner(await vue.api.validerTournage(id)); annoncer("Je range ce qui est arrivé."); } catch (e) { annoncer(e.message, "erreur"); ranger.disabled = false; } });
  }

  const d = new Date(t.cree_le || Date.now());
  const etat = fini ? (gda && g?.total ? `Tourné · ${pluriel(g.total, "fichier", "fichiers")} dans ta Galerie` : "Tourné") : !utiles.length ? "Rien à filmer" : n === utiles.length ? "Tout est filmé" : `Encore ${pluriel(utiles.length - n, "prise", "prises")}`;
  const tete = el("header", { class: "sb-tete" }, retour,
    el("div", { class: "sb-date" }, el("strong", {}, String(d.getDate())), el("span", {}, MOIS[d.getMonth()])),
    el("div", { class: "sb-av" }, el("p", {}, el("strong", {}, etat), el("span", {}, [pluriel((t.contenus || []).length, "vidéo", "vidéos"), t.duree_estimee_min ? `${t.duree_estimee_min} min` : null].filter(Boolean).join(" · "))),
      el("div", { class: "tn-cases" }, ...utiles.map((b) => el("i", { class: fait(b) ? "fait" : "" })))),
    terminer);
  return el("article", { class: "vue sb" }, tete, etape,
    ...(toutes.length ? videos : [el("p", { class: "vide-doux" }, "Le plan n'est pas encore écrit.")]),
    arrivee ? el("section", { class: "sb-fin" }, arrivee) : null,
    ranger ? el("div", { class: "bloc-pied" }, ranger) : null);
}
