// Interface « braise » (studio de Yoan, 19/12/2026) : les fichiers d'un contenu. Onglets en tête, l'idée en une page, le
// brief en script, légende et plans ; les plans gardent leurs gestes d'avant (regarder celui de la Galerie, en tourner un
// nouveau, en prendre un autre, le retirer) et un brief à versions d'essai montre le script de la version choisie.
import { el, icone, annoncer, markdown } from "./outils.js";
import { cle, NOMS_FICHIERS } from "./commun.js";
import { infoFormat } from "./formats.js";
import { marqueFormat } from "./accueil.js";
import { boutonReference, ouvrirEtiquette } from "./menu.js";
import { phraseEcart, regarderUnite } from "./galerie.js";
import { SelecteurPlan } from "./galerie-vue.js";
import { etatFichier } from "./arbre.js";
import { lirePlan, ecrirePlan, remplacerPlan } from "./plan-ligne.js";
const NOMS = { ...NOMS_FICHIERS, idee: "Idée", video: "Vidéo finale", ressource: "Ressource", autres: "Fichiers" };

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
export function section(vue, d, k, titre, valeur, lecture, { classe = "", droite = null, lignes = 10, copie = null, retouche = true } = {}) {
  const libre = retouche && !["en_cours", "en_file"].includes(d.activite) && !["programme", "publie", "abandonne"].includes(d.stade);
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

// Une partie du script (accroche, corps, fin : 28/12/2026) : lue, ou retouchée seule avec ses champs (enregistrement
// explicite, écrit par l'outil du head of content). `envoyer(valeurs)` rend ce qui part au serveur (null : rien n'a changé).
let numeroChamp = 0;
function champ({ libelle, valeur, lignes = 1, court = false }) {
  const id = `ch-${++numeroChamp}`;
  const z = court ? el("input", { class: "champ", id, type: "text", autocomplete: "off" }) : el("textarea", { class: "champ", id, rows: String(lignes) });
  z.value = valeur || "";
  return { z, bloc: el("div", { class: "sc-champ" }, el("label", { for: id }, libelle), z) };
}
export function libreBrief(d) {
  return !["en_cours", "en_file"].includes(d.activite) && !["programme", "publie", "abandonne"].includes(d.stade);
}
function enregistre(d) {
  annoncer(d.stade === "valide" || d.stade === "tournage_prevu" ? "C'est enregistré. Relis ton brief, puis revalide-le." : "C'est enregistré.");
}
function partie(vue, d, { nom, titre, lecture, champs, envoyer, classe = "" }) {
  const corps = el("div", { class: "sc-part-corps" }, lecture);
  const libre = libreBrief(d) && champs?.length;
  const crayon = libre ? el("button", { class: "bouton-icone sc-crayon", type: "button", title: `Retoucher ${titre.toLowerCase()}`, "aria-label": `Retoucher ${titre.toLowerCase()}`, html: icone("crayon") }) : null;
  const tete = el("div", { class: "sc-part-t" }, el("span", {}, titre), crayon);
  const racine = el("div", { class: `sc-part ${classe}`.trim(), dataset: { partie: nom } }, tete, corps);
  crayon?.addEventListener("click", () => {
    vue.edition = `partie:${nom}`; crayon.hidden = true; racine.classList.add("en-edition");
    const cs = champs.map((c) => champ(c));
    const fin = () => { vue.edition = null; vue.afficher(); };
    const ok = el("button", { class: "bouton bouton-plein bouton-petit", type: "button" }, "Enregistrer");
    const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", onclick: fin }, "Annuler");
    ok.addEventListener("click", async () => {
      const r = envoyer(cs.map((c) => c.z.value));
      if (r && r.erreur) { annoncer(r.erreur, "erreur"); return; }
      if (!r) { fin(); return; }
      ok.disabled = true;
      try { await vue.api.brief(d.slug, { empreinte: d.brief.empreinte, ...r }); enregistre(d); fin(); }
      catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; if (e.code === "CHANGE") fin(); }
    });
    racine.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(); }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ok.click(); }
      if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); ok.click(); }
    });
    corps.replaceChildren(...cs.map((c) => c.bloc), el("div", { class: "bloc-pied" }, ok, non));
    const z = cs[0].z; z.focus({ preventScroll: true }); z.setSelectionRange(z.value.length, z.value.length);
  });
  return racine;
}
const plat = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const memeTexte = (a, b) => String(a ?? "").replace(/\r/g, "").trim() === String(b ?? "").replace(/\r/g, "").trim();
// Le texte complet coupé en sa première ligne (l'accroche) et le reste.
function couper(t) {
  const lignes = String(t || "").replace(/\r/g, "").split("\n");
  const i = lignes.findIndex((l) => l.trim());
  return i < 0 ? { premiere: "", reste: "" } : { premiere: lignes[i].trim(), reste: lignes.slice(i + 1).join("\n").trim() };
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
  // Accroche et corps retouchés chacun à part (28/12/2026), quand l'outil le sait et que le texte commence par l'accroche
  // choisie, seule sur sa ligne. Sinon, le texte se retouche en entier comme avant.
  const { premiere, reste } = couper(t);
  if (b.parties && a && plat(premiere) === plat(a.texte)) {
    const pAcc = partie(vue, d, { nom: "accroche", titre: "Accroche", lecture: tete, classe: "sc-part-acc",
      champs: [{ libelle: "Ton accroche", valeur: a.texte, court: true }],
      envoyer: ([v]) => (plat(v) === plat(a.texte) ? null : !plat(v) ? { erreur: "Ton accroche ne peut pas être vide." } : { accroches: { [a.n]: v } }) });
    const pCorps = partie(vue, d, { nom: "corps", titre: "Corps", lecture: el("div", {}, ...paragraphes(reste)),
      champs: [{ libelle: "Ton texte, après l'accroche", valeur: reste, lignes: 16 }],
      envoyer: ([v]) => (memeTexte(v, reste) ? null : !v.trim() ? { erreur: "Ton texte ne peut pas être vide." } : { corps: v }) });
    return section(vue, d, "texte", "Script", t, el("div", { class: "sc sc-parts" }, pAcc, pCorps), { classe: "br-script", droite: dureeDe(b), retouche: false });
  }
  return section(vue, d, "texte", "Script", t, el("div", { class: "sc" }, tete, ...paras), { classe: "br-script", lignes: 18, droite: dureeDe(b) });
}
const paragraphes = (texte, classe = "sc-p") => String(texte || "").split(/\n\s*\n/).filter((p) => p.trim()).map((p) => el("div", { class: classe }, ...p.split("\n").filter((l) => l.trim()).map((l) => (/^#{1,4} /.test(l) ? el("h3", { class: "sc-ch" }, l.replace(/^#+ /, "")) : el("p", { html: markdown(l).replace(/^<p>|<\/p>$/g, "") })))));
function dureeDe(b) {
  const duree = (/≈ ?([^()]+)/.exec(b.duree || "")?.[1] || /\d+ à \d+ min/.exec(b.duree || "")?.[0])?.trim();
  return duree ? el("span", { class: "br-duree" }, duree) : null;
}

// Brief à versions d'essai (test d'accroches, 19/12/2026, revu le 19/12 au soir) : un sélecteur commun (accroche, fin)
// collé en haut de la zone qui défile, puis le script de la version choisie d'un seul bloc, comme un texte normal
// (accroche + corps commun + fin), et dessous sa légende : celle de l'essai avec la fin essai, celle du reel normal avec la
// fin normale (contrat 2.2). Le corps vient du serveur (`versions.corps`). La retouche du script porte sur le texte complet
// du brief ; la légende d'un essai se copie (elle vit dans les versions, que le head of content réécrit). Les choix restent
// le temps de la session (vue.choixVersions).
const FINS_VERSIONS = [["essai", "Fin essai (abonne-toi)"], ["normale", "Fin reel normal"]];
function debutVersion(x, d) {
  const debut = x.debut || {};
  if (debut.genre === "face") return `Face caméra, ${debut.cadrage || "cadrage à choisir"}`;
  if (debut.genre === "plan") {
    const stock = (d.stock || []).find((p) => p.n === debut.plan) || null; const brief = (d.brief.plans_liste || []).find((p) => p.n === debut.plan) || null;
    const quoi = String(brief?.texte || stock?.texte || `plan ${debut.plan}`).replace(/^(Vidéo|Photo)(,[^:]*)?\s*:\s*/, "").replace(/\s*Pour\s+«[\s\S]*$/, "").split(/\s*;\s*/)[0].replace(/[.;\s]+$/, "");
    const v = stock?.etat === "stock" && stock.fichier?.vignette_url;
    return `${quoi.charAt(0).toUpperCase() + quoi.slice(1)}, ${v ? "dans ta Galerie" : "à tourner"}`;
  }
  return "à préciser";
}
export function briefVersions(vue, d) {
  const b = d.brief; const v = b.versions; const liste = v.liste || [];
  vue.choixVersions ||= new Map();
  const choix = vue.choixVersions.get(d.slug) || { id: liste[0]?.id, fin: "essai" };
  if (!liste.some((x) => x.id === choix.id)) choix.id = liste[0]?.id;
  const assembler = () => {
    const x = liste.find((y) => y.id === choix.id) || liste[0];
    const ouverture = v.levier === "tout" ? String(x.texte_ecran || "") : String(x.texte || "");
    const corps = v.levier === "tout" ? "" : v.corps != null ? v.corps : String(b.texte || "").trim();
    const fin = choix.fin === "essai" ? v.fin_essai : v.fin_normale;
    return { x, texte: [ouverture, corps, fin].filter((t) => String(t || "").trim()).map((t) => String(t).trim()).join("\n\n") };
  };
  const s = vue.studio;
  const pastille = (libelle, titre, fn) => el("button", { class: "vs-choix", type: "button", title: titre || null, onclick: fn }, libelle);
  // Les boutons restent en place (seul l'état choisi change) : un bouton cliqué retiré de la page fait sauter le défilement
  // dans WebKit (fenêtre du studio), comme le remplacement du texte ; on remet donc aussi le défilement après.
  const accroches = liste.map((x, i) => [x.id, pastille(`Accroche ${Number(/\d+/.exec(x.id)?.[0]) || i + 1}`, x.famille ? x.famille.charAt(0).toUpperCase() + x.famille.slice(1) : null, () => { choix.id = x.id; dessiner(); })]);
  const fins = FINS_VERSIONS.map(([k, nom]) => [k, pastille(nom, null, () => { choix.fin = k; dessiner(); })]);
  const barreChoix = el("div", { class: "sv-barre" },
    el("div", { class: "vs-groupe", role: "group", "aria-label": "Accroche" }, ...accroches.map(([, bt]) => bt)),
    el("div", { class: "vs-groupe", role: "group", "aria-label": "Fin" }, ...fins.map(([, bt]) => bt)));
  const parTrois = Boolean(b.parties) && v.levier !== "tout" && v.corps != null;
  const zoneScript = el("div", { class: `sc sv${parTrois ? " sc-parts" : ""}` }); const zoneLegende = el("div", { class: "sv-bas" });
  const marquer = (bt, oui) => { bt.classList.toggle("choisi", oui); bt.setAttribute("aria-pressed", String(oui)); };
  const dessiner = () => {
    vue.choixVersions.set(d.slug, choix);
    const a = assembler();
    const defile = [vue.racine, document.scrollingElement].filter(Boolean).map((z) => [z, z.scrollTop]);
    for (const [id, bt] of accroches) marquer(bt, id === a.x.id);
    for (const [k, bt] of fins) marquer(bt, k === choix.fin);
    // Le début en une petite ligne au-dessus. Le script en trois parts retouchables chacune (28/12/2026) : l'accroche de la
    // version choisie, le corps commun, la fin (les deux fins se retouchent ensemble) ; sinon d'un seul bloc comme avant.
    if (vue.edition?.startsWith?.("partie:")) vue.edition = null;
    const debut = el("p", { class: "sv-debut" }, `Début : ${debutVersion(a.x, d)}`);
    if (parTrois) {
      const x = a.x; const essaiFin = choix.fin === "essai";
      const nomFin = essaiFin ? "Fin des essais" : "Fin du reel normal";
      zoneScript.replaceChildren(debut,
        partie(vue, d, { nom: "accroche", titre: `Accroche ${x.accroche ?? ""}`.trim(), classe: "sc-part-acc",
          lecture: el("div", {}, ...paragraphes(x.texte || "")),
          champs: x.accroche != null && x.texte ? [{ libelle: `Accroche ${x.accroche}`, valeur: x.texte, court: true }] : null,
          envoyer: ([t]) => (plat(t) === plat(x.texte) ? null : !plat(t) ? { erreur: "Ton accroche ne peut pas être vide." } : { accroches: { [x.accroche]: t } }) }),
        partie(vue, d, { nom: "corps", titre: "Corps", lecture: el("div", {}, ...paragraphes(v.corps)),
          champs: [{ libelle: "Ton texte, après l'accroche, commun à toutes les versions", valeur: v.corps, lignes: 16 }],
          envoyer: ([t]) => (memeTexte(t, v.corps) ? null : !t.trim() ? { erreur: "Ton texte ne peut pas être vide." } : { corps: t }) }),
        partie(vue, d, { nom: "fin", titre: nomFin, lecture: el("div", {}, ...paragraphes(essaiFin ? v.fin_essai : v.fin_normale)),
          champs: [{ libelle: "Fin des essais (abonne-toi)", valeur: v.fin_essai || "", lignes: 3 }, { libelle: "Fin du reel normal", valeur: v.fin_normale || "", lignes: 3 }],
          envoyer: ([fe, fn]) => {
            if (!fe.trim() || !fn.trim()) return { erreur: "Une fin ne peut pas être vide." };
            const r = {};
            if (!memeTexte(fe, v.fin_essai)) r.fin_essai = fe;
            if (!memeTexte(fn, v.fin_normale)) r.fin_normale = fn;
            return Object.keys(r).length ? r : null;
          } }));
    } else zoneScript.replaceChildren(debut, ...paragraphes(a.texte));
    const essai = choix.fin === "essai";
    const leg = essai ? a.x.legende : b.legende;
    const carteLegende = essai
      ? (leg ? section(vue, d, "legende", "Légende", leg, el("div", { class: "lg" }, el("p", { class: "lg-c" }, el("i", {}, (s.config.prenom || "Y")[0]), s.config.compte || s.config.prenom), el("div", { html: markdown(leg) })), { classe: "br-leg", retouche: false }) : null)
      : legende(vue, d);
    zoneLegende.replaceChildren(...[carteLegende, !essai && b.message_auto ? el("section", { class: "br-s" }, el("header", {}, el("h2", { class: "titre-carte" }, "Mot en commentaire")), el("div", { class: "br-corps", html: markdown(b.message_auto) })) : null].filter(Boolean));
    for (const [z, t] of defile) if (z.scrollTop !== t) z.scrollTop = t;
  };
  dessiner();
  return el("div", { class: "sv-zone" }, barreChoix, section(vue, d, "texte", "Script", b.texte, zoneScript, { classe: "br-script br-versions", lignes: 18, droite: dureeDe(b), copie: () => assembler().texte, retouche: !parTrois }), zoneLegende);
}

// Les gestes d'un plan (comme avant) : regarder celui pris dans la Galerie, en tourner un nouveau, en prendre un autre,
// reprendre celui de la Galerie, le retirer du brief. Tout est écrit par le serveur.
function gestes(vue, d, p, li) {
  const enC = ["en_cours", "en_file"].includes(d.activite);
  const libre = !enC && ["script_ecrit", "valide", "tournage_prevu", "rushs_recus"].includes(d.stade);
  const a = el("div", { class: "pl-gestes" }); const f = p.fichier || {};
  const petit = (ico, nom, fn) => { const b = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", html: `${icone(ico)}<span>${nom}</span>` }); b.addEventListener("click", () => fn(b)); return b; };
  if (p.etat === "stock" && f.url) a.append(petit("lecture", "Regarder", (b) => voirPlan(vue, d, p, b)));
  if (p.etat === "stock" && libre) a.append(petit("camera", "J'en tourne un nouveau", (b) => { b.disabled = true; vue.choisirPlan(d, p.n, { choix: "tourner" }, "C'est noté : il va dans ton plan de tournage."); }));
  if (p.etat === "a_tourner" && libre) {
    const k = `plan:${d.slug}:${p.n}`; const ouvert = vue.ouvertsGalerie.get(k) === "selecteur";
    const b = petit("galerie", "Prends plutôt celui-là", () => { if (ouvert) vue.ouvertsGalerie.delete(k); else vue.ouvertsGalerie.set(k, "selecteur"); vue.afficher(); });
    b.setAttribute("aria-expanded", String(ouvert)); a.append(b);
    if (p.par === "toi" && p.proposition) a.append(petit("fleche", "Reprendre celui de ta Galerie", (x) => { x.disabled = true; vue.choisirPlan(d, p.n, { choix: "proposition" }, "C'est noté : je reprends celui de ta Galerie."); }));
    if (ouvert) li.after(el("li", { class: "pl-choisir" }, new SelecteurPlan({ api: vue.api, type: p.type === "photo" ? "photo" : "b-roll", pour: d.slug,
      prendre: (id) => vue.choisirPlan(d, p.n, { choix: "stock", id }, "C'est noté : pris dans ta Galerie.") }).racine));
  }
  // Retoucher un plan seul (28/12/2026) : des champs, la ligne réécrite au format du brief.
  if (!enC && ["script_ecrit", "valide", "tournage_prevu"].includes(d.stade) && p.n != null && p.texte && d.brief?.plans) {
    a.append(petit("crayon", "Retoucher", () => retoucherPlan(vue, d, p, li)));
  }
  if (vue.plansRetirables(d) && p.n != null) a.append(vue.boutonRetirer(d, p.n, p.texte));
  return a.childNodes.length ? a : null;
}

// Le plan pris dans la Galerie, en grand dans la fenêtre commune (le passage choisi s'il y en a un). Sa vignette et
// « Regarder » l'ouvrent ; la page ne bouge pas.
function voirPlan(vue, d, p, retour) {
  const f = p.fichier || {};
  const x = { ...f, url: f.url, type: p.type === "photo" ? "photo" : f.type || "b-roll", titre: f.titre || "Ton plan" };
  return regarderUnite({ f: x, membres: [x] }, { api: vue.api, retour, debut: p.stock?.debut ?? null, fin: p.stock?.fin ?? null,
    retrouver: () => document.querySelector(`.pl-c[data-plan="${p.n}"] .pl-img`) });
}

// Le plan en champs : vidéo ou photo, durée, ce qu'on voit, la phrase qu'il illustre. Une ligne que ces champs ne savent
// pas réécrire telle quelle se retouche en entier, toujours seule. L'outil du head of content enregistre le brief.
function retoucherPlan(vue, d, p, li) {
  const lu = lirePlan(p.texte);
  vue.edition = `plan:${p.n}`; li.classList.add("pl-edition");
  const fin = () => { vue.edition = null; vue.afficher(); };
  const cs = [];
  let type = lu?.type || "video";
  let corps;
  const typeBoutons = [["video", "Vidéo"], ["photo", "Photo"]].map(([k, nom]) => {
    const bt = el("button", { class: "vs-choix", type: "button", "aria-pressed": String(k === type) }, nom);
    bt.addEventListener("click", () => { type = k; for (const [kk, b2] of typeBoutons) { b2.classList.toggle("choisi", kk === type); b2.setAttribute("aria-pressed", String(kk === type)); } duree.bloc.hidden = type === "photo"; });
    bt.classList.toggle("choisi", k === type);
    return [k, bt];
  });
  const duree = champ({ libelle: "Durée, en secondes", valeur: lu?.duree != null ? String(lu.duree).replace(".", ",") : "", court: true });
  duree.z.setAttribute("inputmode", "decimal"); duree.bloc.classList.add("sc-champ-court"); duree.bloc.hidden = type === "photo";
  if (lu) {
    const voit = champ({ libelle: "Ce qu'on voit", valeur: lu.voit, lignes: 4 });
    const pour = champ({ libelle: "Pour quelle phrase du texte", valeur: lu.pour || "", lignes: 2 });
    cs.push(voit, pour);
    corps = [el("div", { class: "vs-groupe pl-types", role: "group", "aria-label": "Vidéo ou photo" }, ...typeBoutons.map(([, bt]) => bt)), duree.bloc, voit.bloc, pour.bloc];
  } else {
    const ligne = champ({ libelle: "Ton plan", valeur: p.texte, lignes: 5 });
    cs.push(ligne);
    corps = [ligne.bloc];
  }
  const ok = el("button", { class: "bouton bouton-plein bouton-petit", type: "button" }, "Enregistrer");
  const non = el("button", { class: "bouton bouton-discret bouton-petit", type: "button", onclick: fin }, "Annuler");
  ok.addEventListener("click", async () => {
    let nouvelle;
    if (lu) {
      nouvelle = ecrirePlan(lu, { type, duree: duree.z.value, voit: cs[0].z.value, pour: cs[1].z.value });
      if (nouvelle.erreur) { annoncer(nouvelle.erreur, "erreur"); return; }
    } else {
      nouvelle = plat(cs[0].z.value).replace(/^[-*]\s*/, "");
      if (!/^(vidéo|video|photo)\b/i.test(nouvelle)) { annoncer("Ton plan commence par « Vidéo » ou « Photo ».", "erreur"); return; }
    }
    if (plat(nouvelle) === plat(p.texte)) { fin(); return; }
    const plans = remplacerPlan(d.brief.plans, p.texte, nouvelle);
    if (plans == null) { annoncer("Je ne trouve plus ce plan dans ton brief : recharge.", "erreur"); return; }
    ok.disabled = true;
    try { await vue.api.brief(d.slug, { empreinte: d.brief.empreinte, plans }); enregistre(d); fin(); }
    catch (e) { annoncer(e.message, "erreur"); ok.disabled = false; if (e.code === "CHANGE") fin(); }
  });
  const form = el("div", { class: "pl-form", role: "group", "aria-label": "Retoucher ce plan" }, ...corps, el("div", { class: "bloc-pied" }, ok, non));
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(); }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey || e.target.tagName === "INPUT")) { e.preventDefault(); ok.click(); }
  });
  li.lastElementChild.replaceChildren(form);
  // La carte en retouche prend toute la largeur (une ligne à elle) : on l'amène à l'écran sans sauter ailleurs.
  li.scrollIntoView({ block: "nearest" });
  (cs[0]?.z || duree.z).focus({ preventScroll: true });
}

export function plans(vue, d) {
  const b = d.brief; const liste = d.stock?.length ? d.stock : (b.plans_liste || String(b.plans || "").split("\n").filter((l) => /^\s*[-*] /.test(l)).map((l, i) => ({ n: i + 1, texte: l.replace(/^\s*[-*]\s*/, "") })));
  if (!liste.length) return null;
  const ol = el("ol", { class: "pl" });
  for (const p of liste) {
    const m = /^(Vidéo|Photo)(?:,\s*([^:]+?))?\s*:\s*([\s\S]*?)(?:\s*Pour\s+«\s*([\s\S]*?)\s*»\.?)?$/.exec(p.texte) || []; const [geste, ...cadre] = String(m[3] || p.texte).replace(/[.;\s]+$/, "").split(/\s*;\s*/); const f = p.fichier;
    const pourquoi = p.etat === "stock" ? [p.stock?.par === "toi" ? "Tu l'as choisi toi-même." : p.stock?.pourquoi, p.type !== "photo" ? phraseEcart(p.ecart) : null].filter(Boolean).join(" ") : p.note || (p.par === "toi" ? "Tu as choisi d'en tourner un nouveau." : null);
    const li = el("li", { class: p.etat === "stock" ? "pl-c en-stock" : "pl-c", dataset: p.n != null ? { plan: String(p.n) } : {} });
    ol.append(li);
    // La vignette : bornée à son cadre (30/12/2026 : dans WebKit, l'image d'un plan pris dans la Galerie prenait sa taille
    // réelle et cachait tout le texte de la carte). Un plan de la Galerie s'ouvre en grand d'un clic sur elle.
    const voir = p.etat === "stock" && f?.url;
    const img = el(voir ? "button" : "div", voir ? { class: "pl-img pl-img-voir", type: "button", "aria-label": `Regarder en grand : ${f.titre || "ton plan"}`, title: "Regarder en grand" } : { class: "pl-img" },
      f?.vignette_url ? el("img", { src: f.vignette_url, alt: "" }) : el("span", { html: icone(m[1] === "Photo" || p.type === "photo" ? "photo" : "camera") }), m[2] ? el("b", {}, m[2]) : null, p.etat === "stock" ? el("em", {}, "Galerie") : null,
      voir && p.type !== "photo" ? el("i", { class: "pl-lire", html: icone("lecture") }) : null);
    if (voir) img.addEventListener("click", () => voirPlan(vue, d, p, img));
    li.append(img,
      el("div", {}, el("p", { class: "pl-g" }, geste.charAt(0).toUpperCase() + geste.slice(1)), cadre.length ? el("p", { class: "pl-k" }, cadre.join(", ")) : null, m[4] ? el("p", { class: "pl-q" }, `« ${m[4]} »`) : null,
        pourquoi ? el("p", { class: "pl-k" }, pourquoi) : null, gestes(vue, d, p, li)));
  }
  // Plus de retouche de toute la section (28/12/2026) : chaque plan se retouche seul, avec ses champs.
  return section(vue, d, "plans", "Plans", b.plans, ol, { classe: "br-plans", retouche: false });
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
  // Sélecteur commun collé en haut, script sur toute la largeur, légende de la version en dessous.
  const sv = b.versions?.liste?.length && !b.sans_brief && b.texte;
  r.push(verifier(b), sv ? briefVersions(vue, d) : el("div", { class: "br" }, el("div", { class: "br-g" }, b.sans_brief || !b.texte ? null : script(vue, d)), el("div", { class: "br-d" }, legende(vue, d), b.message_auto ? el("section", { class: "br-s" }, el("header", {}, el("h2", { class: "titre-carte" }, "Mot en commentaire")), el("div", { class: "br-corps", html: markdown(b.message_auto) })) : null)), b.sans_brief ? null : plans(vue, d));
  return el("div", {}, ...r.filter(Boolean));
}
