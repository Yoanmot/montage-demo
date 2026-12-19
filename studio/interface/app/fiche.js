// Interface « braise » (studio de Yoan, 19/12/2026) : les fichiers d'un contenu. Onglets en tête, l'idée en une page, le
// brief en script, légende et plans ; les plans gardent leurs gestes d'avant (regarder celui de la Galerie, en tourner un
// nouveau, en prendre un autre, le retirer) et un brief à versions d'essai montre le script de la version choisie.
import { el, icone, annoncer, markdown } from "./outils.js";
import { cle, NOMS_FICHIERS } from "./commun.js";
import { infoFormat } from "./formats.js";
import { marqueFormat } from "./accueil.js";
import { boutonReference, ouvrirEtiquette, fenetre } from "./menu.js";
import { Selecteur, phraseEcart } from "./galerie.js";
import { etatFichier } from "./arbre.js";
const NOMS = { ...NOMS_FICHIERS, idee: "Idée", video: "Vidéo", ressource: "Ressource", autres: "Fichiers" };

// L'étiquette : une pastille à côté du format. Elle s'ajoute ou se change par le clic droit, ou en cliquant dessus.
function etiquette(vue, c) {
  const a = vue.studio.cartes.get(cle(c))?.etiquette;
  return el("button", { class: `etq-b${a ? "" : " vide"}`, type: "button", onclick: () => ouvrirEtiquette(vue.studio, c) }, a || "+ Étiquette");
}

export function cadre(vue, c, fichier, corps) {
  const s = vue.studio; const fs = c.fichiers || ["idee"];
  // Ce que fait le studio en ce moment sur ce contenu (en cours, en attente, le souci), et « Reprendre » s'il est de côté.
  const act = c.activite === "en_cours" ? "en cours" : c.activite === "en_file" ? "en attente" : c.activite === "erreur" ? c.erreur_message || "souci" : null;
  let reprendre = null;
  if (c.stade === "abandonne" && c.slug) {
    reprendre = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("fleche")}<span>Reprendre</span>` });
    reprendre.addEventListener("click", async () => { reprendre.disabled = true; try { await vue.api.reprendreContenu(c.slug); annoncer("C'est repris."); } catch (e) { annoncer(e.message, "erreur"); reprendre.disabled = false; } });
  }
  return el("article", { class: "vue fiche" },
    el("header", { class: "fi-tete" }, el("div", { class: "fi-meta" }, marqueFormat(c), el("span", {}, infoFormat(c.format).nom.replace(/s$/, "")), el("span", { class: `fi-stade${c.a_toi ? " a-toi" : ""}` }, c.stade === "proposee" ? "idée proposée" : c.stade === "de_cote" ? "mise de côté" : c.libelle),
      act ? el("span", { class: `fi-act${c.activite === "erreur" ? " erreur" : ""}` }, act) : null, s.config?.etiquettes ? etiquette(vue, c) : null, reprendre, boutonReference(c)),
      el("h1", { class: "vue-titre" }, c.titre)),
    fs.length > 1 ? el("nav", { class: "fi-onglets", "aria-label": "Fichiers" }, ...fs.map((f) => {
      // Ce qui t'attend dans un onglet (« à relire », « aperçu à valider »...) : un point, et son nom pour le lecteur d'écran.
      const e = etatFichier(s.cartes.get(cle(c)) || c, f, s.etatsRessources); const repere = e?.[1] ? e[0] : null;
      return el("button", { type: "button", "aria-current": f === fichier ? "page" : null, "aria-label": repere ? `${NOMS[f] || f}, ${repere}` : null, title: repere, onclick: () => s.selectionner({ genre: "dossier", cle: cle(c), fichier: f }) },
        NOMS[f] || f, repere ? el("i", { class: "fi-repere", "aria-hidden": "true" }) : null);
    })) : null,
    corps);
}

// « - Angle : ... » : les lignes de la fiche d'idée, par nom.
export function lireIdee(texte) {
  const r = {}; let k = null;
  for (const l of String(texte || "").split("\n")) { const m = /^- ([^:]{2,40}?) ?: ?(.*)$/.exec(l); if (m) { k = m[1].trim().toLowerCase(); r[k] = m[2].trim(); } else if (k && l.trim() && !l.startsWith("#")) r[k] += ` ${l.trim()}`; }
  return r;
}
// Les adresses complètes alourdissent la lecture : un mot cliquable à la place.
const texte = (t) => markdown(String(t || "").replace(/\s*\((https?:\/\/[^\s)]+)\)/g, " [(voir)]($1)")).replace(/\[\(voir\)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$1">voir</a>');
export function pageIdee(x) {
  const bloc = (t, v, cl = "") => (v ? el("section", { class: `id-b ${cl}` }, el("h2", { class: "titre-carte" }, t), el("div", { class: "id-t", html: texte(v) })) : null);
  return el("div", { class: "id" }, x.accroche ? el("blockquote", { class: "id-acc" }, x.accroche.replace(/^[«"\s]+|[»"\s]+$/g, "")) : null,
    bloc("L'angle", x.angle, "id-angle"), el("div", { class: "id-duo" }, bloc("Pourquoi maintenant", x.pourquoi), bloc("Ce que tu en as dit", x.dit)), x.source ? el("p", { class: "id-src" }, x.source) : null);
}
export function ideeDepuis(d) {
  const i = lireIdee(d.textes?.idee); if (!i.angle) return null;
  const dit = Object.keys(i).find((k) => k.startsWith("ce que ")); const v = dit && !/^(rien|aucun|à remplir|-)/i.test(i[dit]) ? i[dit] : null;
  return pageIdee({ accroche: i["accroche possible"], angle: i.angle, pourquoi: i["pourquoi maintenant"], dit: v, source: i.source });
}

// ---------- Brief ----------
const petit = (ico, nom, fn) => el("button", { class: "bouton-icone", type: "button", title: nom, "aria-label": nom, html: icone(ico), onclick: fn });
export function section(vue, d, k, titre, valeur, lecture, { classe = "", droite = null, lignes = 10, copie = null } = {}) {
  const libre = !["en_cours", "en_file"].includes(d.activite) && !["programme", "publie", "abandonne"].includes(d.stade);
  const corps = el("div", { class: "br-corps" }, lecture);
  const outils = el("div", { class: "br-outils" }, droite, valeur ? petit("copier", "Copier", async () => { await navigator.clipboard?.writeText(copie ? copie() : valeur).catch(() => {}); annoncer("Copié."); }) : null, libre ? petit("crayon", "Retoucher", () => editer()) : null);
  const editer = () => {
    vue.edition = k; outils.hidden = true;
    const z = el("textarea", { class: "champ", rows: String(lignes), "aria-label": titre }); z.value = valeur || "";
    const fin = () => { vue.edition = null; vue.afficher(); };
    const ok = el("button", { class: "bouton bouton-plein bouton-petit", type: "button", onclick: async () => { ok.disabled = true; try { await vue.api.brief(d.slug, { empreinte: d.brief.empreinte, [k]: z.value }); fin(); } catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; } } }, "Enregistrer");
    z.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(); } });
    corps.replaceChildren(z, el("div", { class: "bloc-pied" }, ok, el("button", { class: "bouton bouton-discret bouton-petit", type: "button", onclick: fin }, "Annuler"))); z.focus();
  };
  return el("section", { class: `br-s ${classe}` }, el("header", {}, el("h2", { class: "titre-carte" }, titre), outils), corps);
}

export function script(vue, d) {
  const b = d.brief; const a = b.accroches?.find((x) => x.n === b.accroche); const t = String(b.texte || "").trim();
  const ouvre = a && t.startsWith(a.texte) ? a.texte : null; const suite = ouvre ? t.slice(ouvre.length).trim() : t;
  const libre = !["en_cours", "en_file"].includes(d.activite) && ["script_ecrit", "valide", "tournage_prevu"].includes(d.stade);
  const autres = (b.accroches || []).filter((x) => x !== a); const tete = el("div", { class: "sc-acc" });
  if (ouvre) tete.append(el("p", {}, ouvre));
  const nom = () => `${autres.length} ${a ? "autres accroches" : "accroches"}`;
  if (autres.length && (libre || !a) && !b.versions) {
    const liste = el("div", { class: "sc-autres", hidden: true }, ...autres.map((x) => el("button", { type: "button", disabled: libre ? null : true, onclick: async (e) => { e.currentTarget.disabled = true; try { await vue.api.accroche(d.slug, x.n, b.empreinte); vue.afficher(); } catch (err) { annoncer(err.message, "erreur"); } } }, x.texte)));
    const bt = el("button", { class: "sc-changer", type: "button", "aria-expanded": "false" }, nom());
    bt.addEventListener("click", () => { liste.hidden = !liste.hidden; bt.setAttribute("aria-expanded", String(!liste.hidden)); bt.textContent = liste.hidden ? nom() : "Replier"; });
    tete.append(bt, liste);
  }
  const paras = paragraphes(suite);
  return section(vue, d, "texte", "Script", t, el("div", { class: "sc" }, tete, ...paras), { classe: "br-script", lignes: 18, droite: dureeDe(b) });
}
const paragraphes = (texte, classe = "sc-p") => String(texte || "").split(/\n\s*\n/).filter((p) => p.trim()).map((p) => el("div", { class: classe }, ...p.split("\n").filter((l) => l.trim()).map((l) => (/^#{1,4} /.test(l) ? el("h3", { class: "sc-ch" }, l.replace(/^#+ /, "")) : el("p", { html: markdown(l).replace(/^<p>|<\/p>$/g, "") })))));
function dureeDe(b) {
  const duree = (/≈ ?([^()]+)/.exec(b.duree || "")?.[1] || /\d+ à \d+ min/.exec(b.duree || "")?.[0])?.trim();
  return duree ? el("span", { class: "br-duree" }, duree) : null;
}

// Brief à versions d'essai (test d'accroches, 19/12/2026) : comme l'aperçu du montage, on choisit une accroche et une fin,
// et on lit en dessous le script complet de cette version (accroche + corps commun + fin), avec ce qu'on voit au début
// et sa légende d'essai. Le corps vient du serveur (`versions.corps`, contrat 2.2) ; la retouche porte sur le texte
// complet du brief, comme un script normal. Les choix restent le temps de la session (vue.choixVersions).
const FINS_VERSIONS = [["essai", "Fin essai (abonne-toi)"], ["normale", "Fin reel normal"]];
function debutVersion(x, d) {
  const debut = x.debut || {};
  if (debut.genre === "face") return [null, `Face caméra, ${debut.cadrage || "cadrage à choisir"}`];
  if (debut.genre === "plan") {
    const stock = (d.stock || []).find((p) => p.n === debut.plan) || null; const brief = (d.brief.plans_liste || []).find((p) => p.n === debut.plan) || null;
    const quoi = String(brief?.texte || stock?.texte || `plan ${debut.plan}`).replace(/^(Vidéo|Photo)(,[^:]*)?\s*:\s*/, "").replace(/\s*Pour\s+«[\s\S]*$/, "").split(/\s*;\s*/)[0].replace(/[.;\s]+$/, "");
    const v = stock?.etat === "stock" && stock.fichier?.vignette_url ? stock.fichier.vignette_url : null;
    return [v ? el("img", { class: "sv-vig", src: v, alt: "" }) : el("span", { class: "sv-vig vide", "aria-hidden": "true", html: icone("camera") }), quoi.charAt(0).toUpperCase() + quoi.slice(1), v ? "dans ta Galerie" : "à tourner"];
  }
  return [null, "à préciser"];
}
export function scriptVersions(vue, d) {
  const b = d.brief; const v = b.versions; const liste = v.liste || [];
  vue.choixVersions ||= new Map();
  const choix = vue.choixVersions.get(d.slug) || { id: liste[0]?.id, fin: "essai" };
  if (!liste.some((x) => x.id === choix.id)) choix.id = liste[0]?.id;
  const zone = el("div", { class: "sc sv" });
  const assembler = () => {
    const x = liste.find((y) => y.id === choix.id) || liste[0];
    const ouverture = v.levier === "tout" ? String(x.texte_ecran || "") : String(x.texte || "");
    const corps = v.levier === "tout" ? "" : v.corps != null ? v.corps : String(b.texte || "").trim();
    const fin = choix.fin === "essai" ? v.fin_essai : v.fin_normale;
    return { x, ouverture, corps, fin, texte: [ouverture, corps, fin].filter((t) => String(t || "").trim()).join("\n\n") };
  };
  const dessiner = () => {
    vue.choixVersions.set(d.slug, choix);
    const a = assembler(); const [img, debut, etat] = debutVersion(a.x, d);
    const pastille = (libelle, choisi, fn, titre) => el("button", { class: `vs-choix${choisi ? " choisi" : ""}`, type: "button", "aria-pressed": String(choisi), title: titre || null, onclick: fn }, libelle);
    zone.replaceChildren(
      el("div", { class: "sv-choix" },
        el("div", { class: "vs-groupe", role: "group", "aria-label": "Accroche" }, ...liste.map((x, i) => pastille(`Accroche ${Number(/\d+/.exec(x.id)?.[0]) || i + 1}`, x.id === a.x.id, () => { choix.id = x.id; dessiner(); }, x.famille ? x.famille.charAt(0).toUpperCase() + x.famille.slice(1) : null))),
        el("div", { class: "vs-groupe", role: "group", "aria-label": "Fin" }, ...FINS_VERSIONS.map(([k, nom]) => pastille(nom, choix.fin === k, () => { choix.fin = k; dessiner(); })))),
      el("dl", { class: "sv-meta" },
        el("div", { class: "sv-debut" }, el("dt", {}, "Début"), el("dd", {}, img, el("span", {}, debut, etat ? el("small", {}, ` · ${etat}`) : null))),
        // La légende de l'essai ; en reel normal, c'est la légende du brief (à côté) qui part.
        el("div", {}, el("dt", {}, "Légende"), el("dd", {}, choix.fin === "essai" ? a.x.legende || "à écrire" : b.legende ? "celle du reel normal" : "à écrire"))),
      a.ouverture ? (v.levier === "tout" ? el("div", { class: "sc-acc sv-ouv" }, ...paragraphes(a.ouverture)) : el("div", { class: "sc-acc" }, el("p", {}, a.ouverture))) : null,
      ...paragraphes(a.corps),
      a.fin ? el("div", { class: "sc-p sv-fin" }, el("p", {}, a.fin)) : null);
  };
  dessiner();
  return section(vue, d, "texte", "Script", b.texte, zone, { classe: "br-script br-versions", lignes: 18, droite: dureeDe(b), copie: () => assembler().texte });
}

// Les gestes d'un plan (comme avant) : regarder celui pris dans la Galerie, en tourner un nouveau, en prendre un autre,
// reprendre celui de la Galerie, le retirer du brief. Tout est écrit par le serveur.
function gestes(vue, d, p, li) {
  const enC = ["en_cours", "en_file"].includes(d.activite);
  const libre = !enC && ["script_ecrit", "valide", "tournage_prevu", "rushs_recus"].includes(d.stade);
  const a = el("div", { class: "pl-gestes" }); const f = p.fichier || {};
  const petit = (ico, nom, fn) => { const b = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", html: `${icone(ico)}<span>${nom}</span>` }); b.addEventListener("click", () => fn(b)); return b; };
  if (p.etat === "stock" && f.url) a.append(petit("lecture", "Regarder", () => {
    const debut = p.stock?.debut ?? 0; const fin = p.stock?.fin;
    const m = p.type === "photo" ? el("img", { src: f.url, alt: "" }) : el("video", { src: `${f.url}#t=${debut}${fin != null ? `,${fin}` : ""}`, controls: true, autoplay: true, playsinline: true });
    if (p.type === "photo") m.addEventListener("error", () => { if (f.vignette_url) m.src = f.vignette_url; }, { once: true });
    fenetre(f.titre || "Ton plan", el("div", { class: "ref-v pl-voir" }, m), "ref insta");
  }));
  if (p.etat === "stock" && libre) a.append(petit("camera", "J'en tourne un nouveau", (b) => { b.disabled = true; vue.choisirPlan(d, p.n, { choix: "tourner" }, "C'est noté : il va dans ton plan de tournage."); }));
  if (p.etat === "a_tourner" && libre) {
    const k = `plan:${d.slug}:${p.n}`; const ouvert = vue.ouvertsGalerie.get(k) === "selecteur";
    const b = petit("galerie", "Prends plutôt celui-là", () => { if (ouvert) vue.ouvertsGalerie.delete(k); else vue.ouvertsGalerie.set(k, "selecteur"); vue.afficher(); });
    b.setAttribute("aria-expanded", String(ouvert)); a.append(b);
    if (p.par === "toi" && p.proposition) a.append(petit("fleche", "Reprendre celui de ta Galerie", (x) => { x.disabled = true; vue.choisirPlan(d, p.n, { choix: "proposition" }, "C'est noté : je reprends celui de ta Galerie."); }));
    if (ouvert) li.after(el("li", { class: "pl-choisir" }, new Selecteur({ api: vue.api, type: p.type === "photo" ? "photo" : "b-roll", pour: d.slug,
      prendre: (id) => vue.choisirPlan(d, p.n, { choix: "stock", id }, "C'est noté : pris dans ta Galerie.") }).racine));
  }
  if (vue.plansRetirables(d) && p.n != null) a.append(vue.boutonRetirer(d, p.n, p.texte));
  return a.childNodes.length ? a : null;
}

export function plans(vue, d) {
  const b = d.brief; const liste = d.stock?.length ? d.stock : (b.plans_liste || String(b.plans || "").split("\n").filter((l) => /^\s*[-*] /.test(l)).map((l, i) => ({ n: i + 1, texte: l.replace(/^\s*[-*]\s*/, "") })));
  if (!liste.length) return null;
  const ol = el("ol", { class: "pl" });
  for (const p of liste) {
    const m = /^(Vidéo|Photo)(?:,\s*([^:]+?))?\s*:\s*([\s\S]*?)(?:\s*Pour\s+«\s*([\s\S]*?)\s*»\.?)?$/.exec(p.texte) || []; const [geste, ...cadre] = String(m[3] || p.texte).replace(/[.;\s]+$/, "").split(/\s*;\s*/); const f = p.fichier;
    const pourquoi = p.etat === "stock" ? [p.stock?.par === "toi" ? "Tu l'as choisi toi-même." : p.stock?.pourquoi, p.type !== "photo" ? phraseEcart(p.ecart) : null].filter(Boolean).join(" ") : p.note || (p.par === "toi" ? "Tu as choisi d'en tourner un nouveau." : null);
    const li = el("li", { class: p.etat === "stock" ? "pl-c en-stock" : "pl-c" });
    ol.append(li);
    li.append(el("div", { class: "pl-img" }, f?.vignette_url ? el("img", { src: f.vignette_url, alt: "" }) : el("span", { html: icone(m[1] === "Photo" || p.type === "photo" ? "photo" : "camera") }), m[2] ? el("b", {}, m[2]) : null, p.etat === "stock" ? el("em", {}, "Galerie") : null),
      el("div", {}, el("p", { class: "pl-g" }, geste.charAt(0).toUpperCase() + geste.slice(1)), cadre.length ? el("p", { class: "pl-k" }, cadre.join(", ")) : null, m[4] ? el("p", { class: "pl-q" }, `« ${m[4]} »`) : null,
        pourquoi ? el("p", { class: "pl-k" }, pourquoi) : null, gestes(vue, d, p, li)));
  }
  return section(vue, d, "plans", "Plans", b.plans, ol, { classe: "br-plans" });
}

export const barre = (t, bt) => el("div", { class: "br-barre" }, el("p", {}, t), bt);
export function validerBrief(vue, d) {
  const v = el("button", { class: "bouton bouton-plein", type: "button", disabled: ["en_cours", "en_file"].includes(d.activite) || null, onclick: async () => { v.disabled = true; try { await vue.api.valider(d.slug); annoncer("C'est validé."); } catch (e) { annoncer(e.message, "erreur"); v.disabled = false; } } }, "Valider le brief");
  return barre("À relire", v);
}
export const verifier = (b) => (b.a_verifier ? el("section", { class: "br-verif" }, el("h2", { class: "titre-carte" }, "À vérifier"), el("div", { html: markdown(b.a_verifier) })) : null);
export function legende(vue, d) {
  const b = d.brief; const s = vue.studio;
  return b.legende ? section(vue, d, "legende", "Légende", b.legende, el("div", { class: "lg" }, el("p", { class: "lg-c" }, el("i", {}, (s.config.prenom || "Y")[0]), s.config.compte || s.config.prenom), el("div", { html: markdown(b.legende) })), { classe: "br-leg" }) : null;
}

export function pageBrief(vue, d) {
  const b = d.brief; const s = vue.studio; const r = [];
  if (d.stade === "script_ecrit") r.push(validerBrief(vue, d));
  else if (d.stade === "valide") r.push(barre("Prêt à tourner", el("button", { class: "bouton bouton-plein", type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "tournage", slugs: [d.slug] }) }, "Créer un plan de tournage")));
  else if (d.stade === "tournage_prevu") { const t = s.tournages.find((x) => x.id === d.tournage_id); r.push(t?.valide ? barre("Tourné", vue.aller(d, "montage", "Choisir mes fichiers", "ciseaux", "bouton bouton-plein")) : barre("Dans ton plan de tournage", el("button", { class: "bouton bouton-plein", type: "button", onclick: () => s.selectionner({ genre: "transverse", quoi: "tournage", id: d.tournage_id }) }, "Ouvrir le plan"))); }
  if (["en_cours", "en_file"].includes(d.activite)) r.push(vue.etape("<strong>Je travaille sur ce texte</strong>", null, { cours: true }));
  if (b.sans_brief) r.push(vue.etape("<strong>Pas de brief pour ce reel</strong>"));
  // Test d'accroches : un brief à versions d'essai montre le script de la version choisie (accroche et fin au choix).
  const sv = b.versions?.liste?.length && !b.sans_brief;
  r.push(verifier(b), el("div", { class: "br" }, el("div", { class: "br-g" }, b.sans_brief || !b.texte ? null : sv ? scriptVersions(vue, d) : script(vue, d)), el("div", { class: "br-d" }, legende(vue, d), b.message_auto ? el("section", { class: "br-s" }, el("header", {}, el("h2", { class: "titre-carte" }, "Mot en commentaire")), el("div", { class: "br-corps", html: markdown(b.message_auto) })) : null)), b.sans_brief ? null : plans(vue, d));
  return el("div", {}, ...r.filter(Boolean));
}
