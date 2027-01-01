// Le récapitulatif avant programmation, dans la page (lot 9 : plus de fenêtre par-dessus).
// Rien ne part sans le clic sur « Programmer » ; un changement de date ou un retrait se revérifie.
// Ressources gratuites (recap.ressources présent : client qui a un site de ressources) : chaque post
// choisit dans une liste la ressource que reçoivent ceux qui commentent son mot ; ce choix se revérifie
// comme une date. Sans recap.ressources (Romain), la ligne « Mot en commentaire » d'avant reste.
// Retouches en place (18/11/2026) : la légende d'un reel et le message de la ressource choisie se
// modifient ici ; le clic sur Programmer les enregistre (et valide le message) avant d'envoyer, et ce
// qui part est ce qui est affiché. Une retouche fausse bloque le bouton, avec la raison sous le champ.
// « La légende ne cite pas le mot X » suit la légende en direct (même règle que zernio.py, motAbsent) :
// il disparaît dès que la légende retouchée contient le mot, revient s'il en sort.
// Reel d'essai (e.reel_essai présent : client qui l'a activé, reels seulement ; lot 9D) : une case et le
// choix du passage en reel normal. Comme une date, un changement se revérifie avant de pouvoir programmer.
// Aucune limite de durée : si Instagram refuse, la phrase du refus le dit.
// Lot 10 : c'est la « préparation » de « Poster ». Elle se vérifie sans date (comme « tout de suite ») ;
// le quand de chaque post (jour et heure, ou tout de suite) se choisit APRÈS, en bas de chaque post, sans revérifier :
// le serveur refait au clic les contrôles de date (lisible, au moins 10 minutes plus tard) avant tout envoi, et la page
// les montre avant (bouton éteint, raison sous le champ). Le clic envoie le quand choisi (confirmer, « quands »).

// Lot 13 (TikTok) : pour chaque contenu, deux cases, Instagram et TikTok, jamais cochées d'office ; un bloc par
// plateforme cochée (TikTok : sa légende avec son compteur, ses réglages, « visible par tout le monde ») ; TikTok
// grisé avec sa raison s'il n'est pas relié ; la ressource gratuite grisée sans Instagram ; bouton inactif tant
// qu'un contenu n'a pas de case ; en bas, où part chaque contenu et la phrase d'accord de TikTok (le clic la vaut).

// Son d'Instagram (e.son présent : client qui l'a activé, reels seulement ; 10/12/2026) : dans le bloc Instagram, une
// section « Son » : aucun son par défaut ; « Ajouter un son » ouvre les sons tendances (avec une recherche) ou un lien
// collé ; une fois choisi, deux volumes et un aperçu qui lit la vidéo montée avec le son mélangé, comme sur Instagram.
// Le choix ne revérifie rien : il part au clic (« sons »), le serveur relit le son juste avant.

// YouTube (11/12/2026) : une vidéo au format youtube a une seule case, YouTube (jamais cochée d'office), et un bloc YouTube :
// son titre (compteur 100) et sa description (compteur 5000), retouchables et enregistrés dans son brief au clic, qui peut
// la voir (tout le monde, avec le lien, toi seul), sa miniature (ou la phrase qui dit que YouTube prend une image de la
// vidéo), et l'avertissement des plus de 15 minutes. Ni ressource, ni mot, ni son.

import { el, icone, annoncer, quandLisible, pluriel } from "./outils.js";
import { motAbsent } from "./mot-absent.js";
import { vignetteVideo } from "./vignette-video.js";
import { apercuPost } from "./carrousel-vue.js";
import { pastillesBientot } from "./bientot.js";
import { MODES_JOURS, appliquerLot, heureHabituelle, resumeLot, quandCourt } from "./calendrier.js";
import { idDuLien, VOLUMES_DEFAUT, volume, duree, phraseDuree, brancherMelange } from "./son-instagram.js";
import { blocTestRecap, envoiEssais, premierQuandTest, joursTestTexte } from "./essais.js";

const VERDICTS = {
  OK: { cls: "ok", texte: "Prêt à partir" },
  ATTENTION: { cls: "attention", texte: "À regarder" },
  BLOQUE: { cls: "bloque", texte: "Ne peut pas partir" },
};

// conteneur : où dessiner ; chercher() : la promesse du récapitulatif (recap ou semaine du serveur).
// Les retouches en cours, gardées quand le récapitulatif se revérifie (conteneur -> Map slug -> textes).
const retouchesDe = new WeakMap();
// Le quand choisi pour chaque post (conteneur -> Map slug -> "maintenant" | "AAAA-MM-JJ HH:MM"), gardé aux revérifications.
const quandsDe = new WeakMap();
// Le son choisi pour chaque reel (conteneur -> Map slug -> { id, titre, artiste, compte, duree_ms, son_volume, voix_volume }).
const sonsDe = new WeakMap();
// Le test d'accroches de chaque reel à versions (conteneur -> Map slug -> { choix, jour, legendes }), gardé aux revérifications.
const testsDe = new WeakMap();

// opts.quands : Map slug -> quand proposé au départ ; opts.fermer : refermer la préparation sans rien envoyer.
// opts.panneau (page « Poster » en calendrier, 04/12/2026) : le même récapitulatif, rangé pour le panneau de droite :
// un bloc « pour les N » (où ils partent, quels jours, à quelle heure par format) qui change tout le lot, puis chaque
// contenu dépliable pour le régler seul. Mêmes contrôles, même clic, même route : rien d'autre ne part.
//   { auQuand(slug, quand), avertir(jour) -> phrase | null, mode, heures, joursHabituels, auj, pris: Set de jours }
// opts.fond (« Poster » de Yoan, 22/12/2026) : au clic, la programmation part en arrière-plan. fond({ places, reprise,
// envoyer }) reçoit où part chaque contenu, de quoi rouvrir le même récapitulatif (« Réessayer ») et l'envoi à lancer ; le
// récapitulatif n'attend pas le serveur. opts.reprise : ce qui avait été réglé avant (retouches, quands, cases, sons,
// test), remis tel quel.
export async function recapDans(studio, conteneur, chercher, { apres, quands, fermer, panneau, fond, reprise } = {}) {
  if (reprise) {
    for (const [carte, cle] of [[retouchesDe, "retouches"], [quandsDe, "quands"], [choixDe, "choix"], [sonsDe, "sons"], [testsDe, "tests"], [visibilitesDe, "visibilites"]]) {
      if (reprise[cle]) carte.set(conteneur, new Map(reprise[cle]));
    }
  }
  if (quands) quandsDe.set(conteneur, new Map([...(quandsDe.get(conteneur) || []), ...quands]));
  conteneur.replaceChildren(el("p", { class: "recap-charge" }, el("span", { class: "points", "aria-hidden": "true" }, el("i"), el("i"), el("i")), "Je prépare chaque publication"));
  let recap;
  try { recap = await chercher(); }
  catch (e) {
    conteneur.replaceChildren(el("div", { class: "recap-erreur-bloc" }, el("p", { class: "recap-erreur" }, e.message), boutonFermer(fermer)));
    return;
  }
  dessiner(studio, conteneur, recap, apres, chercher, fermer, panneau, fond);
}

function boutonFermer(fermer) {
  if (!fermer) return null;
  const b = el("button", { class: "bouton bouton-discret", type: "button" }, "Fermer sans poster");
  b.addEventListener("click", () => fermer());
  return b;
}

// Au moins 10 minutes plus tard (même règle que le serveur) : sinon la raison, sous le champ.
function erreurQuand(q) {
  if (q === "maintenant") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(q || "");
  if (!m) return "Choisis un jour et une heure.";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(Date.now() + 10 * 60 * 1000)).reduce((o, x) => ({ ...o, [x.type]: x.value }), {});
  const limite = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
  return q < limite ? "Cette heure est déjà passée, ou dans moins de 10 minutes : choisis plus tard." : null;
}

// Lot 13 : où part chaque contenu (Instagram, TikTok), coché par le client à chaque préparation. Rien n'est coché
// d'office, jamais, pas même le dernier choix : une nouvelle préparation repart de zéro. Une revérification de la
// même préparation (date, ressource changées) garde ce qui vient d'être coché. (conteneur -> Map slug -> choix)
const choixDe = new WeakMap();
const NOMS = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };
const PLATS = ["instagram", "tiktok", "youtube"];
// Qui peut voir une vidéo YouTube (visibilités de Zernio).
const VISIBILITES = [["public", "Tout le monde"], ["unlisted", "Les gens qui ont le lien (non répertoriée)"], ["private", "Toi seul (privée)"]];
// La visibilité choisie pour chaque vidéo YouTube (conteneur -> Map slug -> visibilité), gardée aux revérifications.
const visibilitesDe = new WeakMap();
const ou = (plats) => (plats.length > 1 ? `${plats.slice(0, -1).map((p) => NOMS[p]).join(", ")} et ${NOMS[plats[plats.length - 1]]}` : NOMS[plats[0]]);
// La phrase de TikTok : il exige, sur chaque post, que tu aies relu le post et que tu acceptes sa publication.
export const PHRASE_ACCORD_TIKTOK = "En cliquant, tu confirmes avoir relu ce post et tu acceptes qu'il parte sur ton TikTok, visible par tout le monde, en suivant les règles de TikTok (dont celles sur la musique).";
// Le champ d'une erreur -> la plateforme qu'il concerne (le reste vaut pour toutes).
const CHAMP_PLATEFORME = { legende: "instagram", message: "instagram", bouton: "instagram", mot: "instagram", mot_serveur: "instagram", legende_tiktok: "tiktok",
  titre_youtube: "youtube", description_youtube: "youtube" };

// Ce qui est ouvert dans le panneau (conteneur -> Set de slugs), gardé aux revérifications.
const ouvertsDe = new WeakMap();

function dessiner(studio, conteneur, recap, apres, chercher, fermer, panneau = null, fond = null) {
  const els = recap.elements || [];
  if (!els.length) {
    conteneur.replaceChildren(el("p", { class: "vide-doux" }, "Rien à poster ici : aucun contenu monté ou mis en page qui attend. Ce qui est déjà programmé ne bouge pas."));
    return;
  }
  if (!quandsDe.has(conteneur)) quandsDe.set(conteneur, new Map());
  const quands = quandsDe.get(conteneur);
  for (const e of els) if (!quands.has(e.slug)) quands.set(e.slug, e.quand && e.quand !== "maintenant" ? e.quand : "maintenant");
  if (!choixDe.has(conteneur)) choixDe.set(conteneur, new Map());
  const choix = choixDe.get(conteneur);
  for (const e of els) {
    const it = e.plateformes?.tiktok?.interactions || {};
    const c = choix.get(e.slug) || { instagram: false, tiktok: false, youtube: false,
      reglages: { commentaires: it.commentaires !== false, duo: it.duo === null ? null : it.duo !== false, collage: it.collage === null ? null : it.collage !== false } };
    if (!e.plateformes?.tiktok?.possible) c.tiktok = false;
    if (!e.plateformes?.youtube?.possible) c.youtube = false;
    choix.set(e.slug, c);
  }
  const plats = (e) => PLATS.filter((p) => choix.get(e.slug)?.[p]);
  if (!visibilitesDe.has(conteneur)) visibilitesDe.set(conteneur, new Map());
  // Le son qui partira avec ce reel : choisi, et Instagram coché.
  const sonSur = (e) => (e.son?.propose && choix.get(e.slug)?.instagram ? ctx.sons.get(e.slug) || null : null);
  const modifs = new Map();
  const choixRessource = new Map(); // slug -> slug de ressource choisi (ou "" pour aucune), s'il a changé
  const choixEssai = new Map(); // slug -> "MANUAL" | "SS_PERFORMANCE" | null, s'il a changé
  const retires = new Set();
  if (!sonsDe.has(conteneur)) sonsDe.set(conteneur, new Map());
  if (!testsDe.has(conteneur)) testsDe.set(conteneur, new Map());
  if (!retouchesDe.has(conteneur)) retouchesDe.set(conteneur, new Map());
  const retouches = retouchesDe.get(conteneur); // slug -> { legende?, legende_tiktok?, message?, bouton?, ressource? }
  const erreurs = new Map(); // "slug:champ" -> phrase
  const verdicts = new Map(); // slug -> () => "ok" | "attention" | "bloque" | null (rien de coché)
  const ctx = { recap, retouches, erreurs, quands, choix, verdicts, limites: recap.limites || { legende: 2200, message: 640, bouton: 20 }, pret: false,
    // L'aperçu d'un post carrousel : le nom du compte en tête, et les téléchargements de la visionneuse.
    compte: studio.config?.compte || (studio.config?.prenom || "").toLowerCase() || null, api: studio.api, maj: () => { if (ctx.pret) majPied(); },
    // Le lien en clair (studio de Yoan, 02/12/2026) : pas de champ « Bouton », la ligne du lien finit le message.
    lienEnClair: Boolean(studio.config?.lien_en_clair),
    // Les réponses publiques sous le commentaire, retouchables ici (studio de Yoan, 02/12/2026).
    reponsesModifiables: Boolean(studio.config?.reponses_modifiables),
    // Les plateformes « bientôt » du client (05/12/2026, Romain : LinkedIn) : montrées grisées, jamais choisies ni envoyées.
    config: studio.config || {},
    panneau, setQuand: new Map(), setPlat: new Map(), majTete: new Map(), lotQuands: new Map(), choixRessource, sons: sonsDe.get(conteneur),
    visibilites: visibilitesDe.get(conteneur),
    // Test d'accroches (19/12/2026) : le choix « Tester les N accroches » / « Reel normal » de chaque reel à versions.
    testsEtat: testsDe.get(conteneur), tests: new Map(), majTest: new Map() };
  // Un reel en mode test part en essais le jour choisi : ni « tout de suite », ni son quand habituel.
  const enTest = (e) => ctx.tests.get(e.slug)?.mode() === "test";
  if (panneau) {
    // La page peut poser un quand de l'extérieur (un « nouveau » glissé sur un autre jour de la grille).
    panneau.poser = (slug, q) => ctx.setQuand.get(slug)?.(q);
    if (!ouvertsDe.has(conteneur)) ouvertsDe.set(conteneur, new Set(els.length ? [els[0].slug] : []));
    ctx.ouverts = ouvertsDe.get(conteneur);
    for (const e of els) ctx.lotQuands.set(e.slug, quands.get(e.slug));
  }
  const lignes = els.map((e) => ligne(e, modifs, retires, () => majPied(), recap.ressources, choixRessource, ctx, choixEssai));
  const resume = el("p", { class: "recap-resume" });
  const lotResume = el("p", { class: "pc-lot-resume", hidden: true });
  const ouListe = el("ul", { class: "rp-ou", "aria-label": "Où part chaque contenu" });
  const accord = el("p", { class: "rp-accord", hidden: true }, PHRASE_ACCORD_TIKTOK);
  const confirmer = el("button", { class: "bouton bouton-accent bouton-grand", type: "button" });
  const maj = el("button", { class: "bouton", type: "button", hidden: true, html: `${icone("synchro")}<span>Revérifier avec les changements</span>` });

  function majPied() {
    const restants = els.filter((e) => !retires.has(e.slug));
    const change = modifs.size > 0 || retires.size > 0 || choixRessource.size > 0 || choixEssai.size > 0;
    const sansChoix = restants.filter((e) => !plats(e).length);
    const bloque = restants.some((e) => verdicts.get(e.slug)?.() === "bloque");
    const faux = [...erreurs.keys()].some((k) => restants.some((e) => {
      if (!k.startsWith(e.slug + ":")) return false;
      const p = CHAMP_PLATEFORME[k.slice(e.slug.length + 1)];
      return !p || plats(e).includes(p);
    }));
    const tout = restants.length > 0 && restants.every((e) => !enTest(e) && quands.get(e.slug) === "maintenant");
    const aucun = restants.every((e) => enTest(e) || quands.get(e.slug) !== "maintenant");
    maj.hidden = !change;
    confirmer.hidden = change;
    confirmer.disabled = bloque || faux || !restants.length || sansChoix.length > 0;
    const n = restants.length;
    confirmer.innerHTML = `${icone("envoi")}<span>${tout ? (n > 1 ? `Poster les ${n} maintenant` : "Poster maintenant")
      : aucun ? (n > 1 ? `Programmer les ${n}` : "Programmer") : `Poster et programmer les ${n}`}</span>`;
    if (panneau) {
      // Un reel en test d'accroches part le jour du test, au premier essai (TJ du 19/12/2026 : le résumé disait son quand
      // habituel).
      const quandDe = (e) => (enTest(e) ? premierQuandTest(e, ctx.testsEtat?.get(e.slug)) : quands.get(e.slug));
      const r = resumeLot(restants.map(quandDe).filter((q) => q && q !== "maintenant"));
      lotResume.textContent = r ? (r.endsWith(".") ? r : `${r}.`) : "";
      lotResume.hidden = !r;
      for (const e of restants) ctx.majTete.get(e.slug)?.();
    }
    resume.textContent = change ? "Tu as changé quelque chose : je revérifie avant que tu confirmes."
      : sansChoix.length ? (sansChoix.every((e) => e.type === "youtube") ? `Coche YouTube pour ${sansChoix.length > 1 ? "chaque vidéo" : "la poster"}. Rien n'est coché d'office.`
        : n > 1 ? "Coche où part chaque contenu : Instagram, TikTok, ou les deux. Rien n'est coché d'office." : "Coche où il part : Instagram, TikTok, ou les deux. Rien n'est coché d'office.")
      : bloque ? "Une publication ne peut pas partir. Décoche l'endroit qui bloque, retire-la, ou corrige ce qui est dit, puis revérifie."
      : faux ? "Un point est à corriger (la raison est sous le champ) avant de poster."
      : `${pluriel(n, "publication", "publications")}. Rien ne part tant que tu n'as pas cliqué.`;
    // Le récapitulatif dit clairement où chaque contenu part.
    ouListe.replaceChildren(...restants.map((e) => el("li", {}, el("strong", {}, e.titre), " : ",
      enTest(e) ? el("span", {}, `Instagram, reel d'essai en ${e.test.versions.length} versions, ${joursTestTexte(e, ctx.testsEtat.get(e.slug))}`)
      : plats(e).length ? el("span", {}, `${ou(plats(e))}, ${quands.get(e.slug) === "maintenant" ? "tout de suite" : quandLisible(quands.get(e.slug))}${sonSur(e) ? `, avec le son « ${sonSur(e).titre} » sur Instagram` : ""}`)
        : el("span", { class: "rp-ou-vide" }, "pas encore choisi"))));
    ouListe.hidden = !restants.length;
    accord.hidden = !restants.some((e) => plats(e).includes("tiktok"));
  }

  // Après « Enregistrer le mot » (chez Romain) : on revérifie, pour voir le mot en attente.
  ctx.reverifier = () => maj.click();
  maj.addEventListener("click", () => {
    const elements = els.filter((e) => !retires.has(e.slug)).map((e) => {
      const r = choixRessource.has(e.slug) ? choixRessource.get(e.slug) : e.ressource;
      const essai = choixEssai.has(e.slug) ? choixEssai.get(e.slug) : e.reel_essai?.choix || null;
      // « Aucune ressource » part en texte vide : sans rien, le serveur reprendrait la ressource reliée au contenu.
      if (e.type === "youtube") return { slug: e.slug, quand: modifs.get(e.slug) || e.quand, visibilite: ctx.visibilites.get(e.slug) || e.plateformes?.youtube?.visibilite || "public" };
      const te = e.test && ctx.testsEtat.get(e.slug);
      const test = te ? { test: { choix: te.choix, jour: te.jour, ...(te.quands ? { quands: { ...te.quands } } : {}) } } : {};
      return { slug: e.slug, quand: modifs.get(e.slug) || e.quand, ...(Array.isArray(recap.ressources) ? { ressource: r || "" } : r ? { ressource: r } : {}), ...(essai ? { essai } : {}), ...test };
    });
    if (!elements.length) { conteneur.replaceChildren(); fermer?.(); return; }
    recapDans(studio, conteneur, () => (chercher.length ? chercher(elements) : studio.api.recap(elements)), { apres, fermer, panneau, fond });
  });

  confirmer.addEventListener("click", async () => {
    confirmer.disabled = true;
    const restants = els.filter((e) => !retires.has(e.slug));
    confirmer.innerHTML = `<span>${restants.every((e) => quands.get(e.slug) === "maintenant") ? "Je poste" : "Je programme"}</span>`;
    try {
      const textes = {};
      const plateformes = {};
      const tiktok = {};
      const youtube = {};
      for (const e of restants) {
        const p = plats(e);
        plateformes[e.slug] = p;
        if (p.includes("youtube")) youtube[e.slug] = { visibilite: ctx.visibilites.get(e.slug) || e.plateformes.youtube.visibilite || "public" };
        // Le clic vaut l'accord demandé par TikTok, pour les contenus où TikTok est coché, et seulement eux.
        if (p.includes("tiktok")) tiktok[e.slug] = { ...choix.get(e.slug).reglages, consentement: true };
        const t = retouches.get(e.slug);
        if (!t) continue;
        const o = {};
        if (p.includes("instagram") && typeof t.legende === "string" && e.legende_modifiable) o.legende = t.legende;
        if (p.includes("tiktok") && typeof t.legende_tiktok === "string" && e.plateformes?.tiktok?.legende_modifiable) o.legende_tiktok = t.legende_tiktok;
        if (p.includes("youtube") && e.plateformes?.youtube?.modifiable) {
          if (typeof t.titre_youtube === "string") o.titre_youtube = t.titre_youtube;
          if (typeof t.description_youtube === "string") o.description_youtube = t.description_youtube;
        }
        if (p.includes("instagram") && e.message_dm && t.ressource === e.ressource) {
          if (typeof t.message === "string") o.message = t.message;
          if (typeof t.bouton === "string") o.bouton = t.bouton;
          if (typeof t.mot === "string" && e.message_dm.mot_modifiable) o.mot = t.mot;
          if (typeof t.reponses === "string" && Array.isArray(e.message_dm.reponses)) o.reponses = t.reponses;
        }
        if (Object.keys(o).length) textes[e.slug] = o;
      }
      const choisis = {};
      for (const e of restants) choisis[e.slug] = quands.get(e.slug);
      // Le son de chaque reel où Instagram est coché : son identifiant, ses deux volumes, son titre (pour la phrase).
      const sons = {};
      for (const e of restants) {
        const x = sonSur(e);
        if (x) sons[e.slug] = { id: x.id, son_volume: x.son_volume, voix_volume: x.voix_volume, titre: x.titre };
      }
      // Le test d'accroches choisi pour chaque reel à versions (« test » : ses essais partent, rien d'autre).
      const tests = {};
      for (const e of restants) if (ctx.tests.has(e.slug)) tests[e.slug] = ctx.tests.get(e.slug).valeur();
      ctx.arreterApercus?.();
      if (fond) {
        // En arrière-plan : où part chaque contenu (les essais d'un test, chacun à son heure), ce qui était réglé (pour
        // « Réessayer »), et l'envoi, lancé par la page. Le récapitulatif ne l'attend pas.
        const places = restants.map((e) => {
          const format = studio.cartes?.get(e.slug)?.format || (e.type === "carrousel" ? "carrousel" : e.type === "youtube" ? "youtube" : "reel");
          const t = tests[e.slug];
          return t?.choix === "test" && e.test?.versions
            ? { slug: e.slug, titre: e.titre, format, essais: e.test.versions.map((v, i) => ({ id: v.id, quand: t.quands?.[v.id] || `${t.jour} ${e.test.horaires?.[i] || "09:00"}` })) }
            : { slug: e.slug, titre: e.titre, format, quand: choisis[e.slug] };
        });
        const garder = (m) => (m ? new Map([...m].filter(([k]) => restants.some((e) => e.slug === k))) : null);
        const reprise = { retouches: garder(retouches), quands: garder(quands), choix: garder(choix), sons: garder(ctx.sons), tests: garder(ctx.testsEtat), visibilites: garder(ctx.visibilites) };
        testsDe.delete(conteneur);
        retouchesDe.delete(conteneur); quandsDe.delete(conteneur); choixDe.delete(conteneur); sonsDe.delete(conteneur); visibilitesDe.delete(conteneur);
        fond({ places, reprise, envoyer: () => studio.api.confirmer(recap.recap_id, textes, choisis, plateformes, tiktok, sons, youtube, tests, { fond: true }) });
        return;
      }
      const r = await studio.api.confirmer(recap.recap_id, textes, choisis, plateformes, tiktok, sons, youtube, tests);
      testsDe.delete(conteneur);
      retouchesDe.delete(conteneur); quandsDe.delete(conteneur); choixDe.delete(conteneur); sonsDe.delete(conteneur); visibilitesDe.delete(conteneur);
      resultats(studio, conteneur, r.resultats || [], els.map((e) => ({ ...e, quand: choisis[e.slug] || e.quand })), fermer);
      apres?.();
    } catch (e) { annoncer(e.message, "erreur"); majPied(); }
  });

  if (panneau) {
    // Le panneau : le bloc « pour les N », les contenus dépliables, puis le pied (résumé, où part chaque contenu,
    // l'accord de TikTok, et le seul bouton qui envoie).
    conteneur.replaceChildren(el("div", { class: "recap pc-recap" },
      el("div", { class: "pc-recap-corps" }, els.length > 1 ? blocLot(els, ctx, panneau) : null, ...lignes),
      el("div", { class: "recap-pied pc-recap-pied" },
        el("div", { class: "rp-pied-texte" }, lotResume, resume,
          // La liste « titre : où, quand » reste en bas, repliée : chaque en-tête de contenu la dit déjà.
          el("details", { class: "pc-ou" }, el("summary", {}, "Où et quand part chacun"), ouListe), accord,
          el("p", { class: "pc-mac-ferme doux" }, "Ton Mac peut être fermé : tout part à l'heure prévue.")),
        el("div", { class: "recap-boutons" }, maj, confirmer))));
  } else {
    conteneur.replaceChildren(el("div", { class: "recap" },
      el("h2", { class: "recap-titre" }, els.length > 1 ? `Préparer ${els.length} contenus à poster` : "Préparer à poster"),
      ...lignes,
      el("div", { class: "recap-pied" }, el("div", { class: "rp-pied-texte" }, resume, ouListe, accord), el("div", { class: "recap-boutons" }, boutonFermer(fermer), maj, confirmer))));
  }
  ctx.pret = true;
  majPied();
}

function ligne(e, modifs, retires, auChangement, ressources, choixRessource, ctx, choixEssai) {
  void modifs;
  if (e.type === "youtube") return ligneYoutube(e, retires, auChangement, ctx);
  const c = ctx.choix.get(e.slug);
  const tk = e.plateformes?.tiktok || { possible: false, raison: "Ton TikTok n'est pas encore relié." };
  const retirer = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Retirer");
  const n = el("article", { class: "recap-ligne" });
  retirer.addEventListener("click", () => {
    const r = !retires.has(e.slug);
    if (r) retires.add(e.slug); else retires.delete(e.slug);
    n.classList.toggle("retiree", r); retirer.textContent = r ? "Remettre" : "Retirer"; auChangement();
  });
  // Un carrousel : l'aperçu du post, slides dans l'ordre que le serveur a lu dans ce qui part vraiment (slides_urls).
  const post = !e.video_url && e.slides_urls?.length
    ? apercuPost({ urls: e.slides_urls, compte: ctx.compte, legende: e.legende, titre: e.titre, slug: e.slug, api: ctx.api }) : null;
  const media = e.video_url
    ? vignetteVideo({ src: e.video_url, nom: e.titre ? `« ${e.titre} »` : "la vidéo", classe: "recap-video", width: "110", height: "196" })
    : post ? post.noeud : null;
  if (!media) n.classList.add("sans-media");
  if (post) n.classList.add("avec-post");
  // Les messages du serveur, et l'avertissement du mot absent qui suit la légende telle qu'elle est tapée.
  const absent = e.mot_absent || null;
  // La légende manquante (13/12/2026) : son message et son blocage suivent le champ, comme le mot absent.
  const manquante = e.legende_manquante || null;
  const base = (e.messages || []).filter((m) => (!absent || m !== absent.message) && (!manquante || m !== manquante.message));
  const messages = el("ul", { class: "recap-messages" });
  const messagesTiktok = el("ul", { class: "recap-messages" });
  const verdict = el("span", { class: "verdict" });
  let legendeIg = e.legende;
  // Le mot retouché au récapitulatif (22/11/2026) : la légende doit le citer, l'avertissement le suit aussi.
  const absentDe = () => {
    const t = ctx.retouches.get(e.slug);
    const m = t && typeof t.mot === "string" && t.ressource === e.ressource ? t.mot.trim().toUpperCase() : "";
    if (!m || m === absent?.mot || m === e.message_dm?.mot && !absent) return absent;
    return { mot: m, message: `La légende ne cite pas le mot ${m} : dis-le bien dans la vidéo, sinon personne ne saura quoi commenter.`,
      verdict_sinon: absent ? absent.verdict_sinon : e.verdict };
  };
  const legendeVide = () => !String(legendeIg ?? "").trim();
  const verdictIg = () => {
    if (manquante && legendeVide()) return VERDICTS.BLOQUE;
    const a = absentDe();
    if (!a) return VERDICTS[manquante ? manquante.verdict_sinon : e.verdict] || VERDICTS.ATTENTION;
    const v = manquante ? manquante.verdict_sinon : a.verdict_sinon;
    return VERDICTS[motAbsent(legendeIg, a.mot) && v === "OK" ? "ATTENTION" : v] || VERDICTS.ATTENTION;
  };
  // TikTok sans légende à reprendre : il la reprend dès qu'une légende (Instagram ou TikTok) est tapée.
  const tkSansLegende = () => Boolean(tk.legende_manquante) && legendeVide() && !String(ctx.retouches.get(e.slug)?.legende_tiktok ?? "").trim();
  const verdictTk = () => (tk.legende_manquante ? (tkSansLegende() ? VERDICTS.BLOQUE : VERDICTS[tk.legende_manquante.verdict_sinon] || VERDICTS.ATTENTION)
    : VERDICTS[tk.verdict] || VERDICTS.ATTENTION);
  // Le verdict du contenu : le pire des endroits cochés ; rien de coché, rien à dire encore.
  const rang = { ok: 0, attention: 1, bloque: 2 };
  const verdictToutNormal = () => {
    const vs = [c.instagram ? verdictIg() : null, c.tiktok ? verdictTk() : null].filter(Boolean);
    return vs.length ? vs.sort((a, b) => rang[b.cls] - rang[a.cls])[0] : null;
  };
  // Test d'accroches : en mode test, seuls les essais comptent (Instagram seul, aucun mot, aucune ressource).
  const test = e.test && (e.test.possible || e.test.raison) ? blocTestRecap(e, ctx, () => { majModeTest(); ctx.majTete.get(e.slug)?.(); ctx.maj(); }) : null;
  if (test) ctx.tests.set(e.slug, test);
  const modeTest = () => test?.mode() === "test";
  // La fin des versions dit le mot (26/12/2026) : sans ressource en ligne choisie, le test ne part pas.
  const verdictTest = () => (e.test?.mot_requis || [...ctx.erreurs.keys()].some((k) => k.startsWith(`${e.slug}:essai-`)) ? VERDICTS.BLOQUE : VERDICTS.OK);
  const verdictTout = () => (modeTest() ? verdictTest() : verdictToutNormal());
  ctx.verdicts.set(e.slug, () => verdictTout()?.cls || null);
  const blocIg = el("div", { class: "rp-bloc rp-bloc-instagram" });
  const blocTk = el("div", { class: "rp-bloc rp-bloc-tiktok" });
  const majMot = (legende) => {
    if (legende !== undefined) { legendeIg = legende; post?.legende(legende); }
    const a = absentDe();
    const manque = Boolean(a) && motAbsent(legendeIg, a.mot);
    messages.replaceChildren(...(manquante && legendeVide() ? [el("li", { class: "recap-legende-manquante" }, manquante.message)] : []),
      ...base.map((m) => el("li", {}, m)), ...(manque ? [el("li", { class: "recap-mot-absent" }, a.message)] : []));
    messages.hidden = !messages.children.length || !c.instagram;
    messagesTiktok.replaceChildren(...(tk.messages || []).filter((m) => !manquante || m !== manquante.message || tkSansLegende()).map((m) => el("li", {}, m)));
    messagesTiktok.hidden = !messagesTiktok.children.length;
    const x = verdictTout();
    verdict.className = `verdict verdict-${x ? x.cls : "neutre"}`;
    verdict.replaceChildren(...(x ? [el("span", { html: icone(x.cls === "ok" ? "coche" : "attention") }), x.texte] : ["Où part-il ?"]));
    for (const k of ["ok", "attention", "bloque"]) n.classList.toggle(`v-${k}`, Boolean(x) && k === x.cls);
    blocIg.hidden = !c.instagram;
    blocTk.hidden = !c.tiktok;
    // Une zone de texte dessinée cachée n'a pas de hauteur : elle reprend celle de son texte quand son bloc s'ouvre.
    requestAnimationFrame(() => {
      for (const z of n.querySelectorAll("textarea.recap-texte")) {
        if (!z.offsetParent) continue;
        z.style.height = "auto"; z.style.height = `${Math.min(z.scrollHeight + 2, 460)}px`;
      }
    });
  };
  (ctx.majMot ||= new Map()).set(e.slug, () => majMot());

  // Les deux cases, décochées tant que tu n'as pas choisi. TikTok grisé, avec sa raison, s'il n'est pas relié.
  const caseIg = el("input", { type: "checkbox", id: `rp-ig-${e.slug}`, checked: c.instagram || null });
  const caseTk = el("input", { type: "checkbox", id: `rp-tk-${e.slug}`, checked: c.tiktok || null, disabled: tk.possible ? null : true,
    "aria-describedby": tk.possible ? null : `rp-tk-raison-${e.slug}` });
  const plateformes = el("fieldset", { class: "rp-plateformes" },
    el("legend", { class: "visuel-cache" }, `Où part « ${e.titre} »`),
    el("label", { class: "rp-case", for: caseIg.id }, caseIg, el("span", {}, "Instagram")),
    el("label", { class: `rp-case${tk.possible ? "" : " rp-case-grisee"}`, for: caseTk.id }, caseTk, el("span", {}, "TikTok")),
    ...pastillesBientot(ctx.config),
    tk.possible ? null : el("p", { class: "rp-raison doux", id: `rp-tk-raison-${e.slug}` }, tk.raison));

  const legende = e.legende_modifiable ? champLegende(e, ctx, majMot) : el("p", { class: "recap-legende" }, e.legende || "Pas de légende.");
  if (tk.legende_manquante) (ctx.majTk ||= new Map()).set(e.slug, () => majMot());
  let ressource = [];
  const ressourceNote = el("p", { class: "rp-raison doux" }, "Le mot en commentaire passe par Instagram : coche Instagram pour offrir une ressource.");
  if (Array.isArray(ressources)) {
    ressource = champRessource(e, ressources, choixRessource, auChangement, ctx);
    ressource[1].prepend(ressourceNote);
  }
  const majRessource = () => {
    if (!ressource.length) return;
    ressourceNote.hidden = c.instagram;
    for (const x of ressource[1].querySelectorAll("select, textarea, input")) x.disabled = !c.instagram;
    ressource[1].classList.toggle("rp-grise", !c.instagram);
  };
  blocIg.append(el("p", { class: "rp-bloc-titre" }, "Instagram"), messages,
    el("dl", { class: "recap-champs" },
      el("dt", {}, "Légende"), el("dd", {}, legende),
      ...(e.reel_essai ? champEssai(e, choixEssai, auChangement) : []),
      ...(e.son?.propose ? champSon(e, ctx) : []),
      ...(Array.isArray(ressources) ? [] : e.mot_serveur ? champMotServeur(e, ctx)
        : [el("dt", {}, "Mot en commentaire"), el("dd", {}, e.mot ? el("strong", { class: "mot-com" }, e.mot) : el("span", { class: "doux" }, "Aucun : pas de message automatique"))])));
  if (tk.possible) blocTk.append(el("p", { class: "rp-bloc-titre" }, `TikTok${tk.nom ? ` (@${tk.nom})` : ""}`), messagesTiktok, champsTiktok(e, tk, c, ctx));

  for (const [k, x] of [["instagram", caseIg], ["tiktok", caseTk]]) {
    x.addEventListener("change", () => { c[k] = x.checked; majMot(); majRessource(); post?.tiktok(Boolean(c.tiktok)); ctx.majTete.get(e.slug)?.(); ctx.majLot?.(); ctx.maj(); });
  }
  // Le bloc « pour les N » coche ou décoche une plateforme sur chaque contenu, comme un clic sur sa case.
  ctx.setPlat.set(e.slug, (k, v) => {
    const x = k === "instagram" ? caseIg : caseTk;
    if (x.disabled || x.checked === v) return;
    x.checked = v; x.dispatchEvent(new Event("change"));
  });
  post?.tiktok(Boolean(c.tiktok));
  // Le mode test : Instagram coché (les essais n'y partent que là), TikTok décoché, le reste du post replié.
  function majModeTest() {
    if (!test) return;
    const t = modeTest();
    n.classList.toggle("rp-mode-test", t);
    if (t) { c.instagram = true; c.tiktok = false; caseIg.checked = true; caseTk.checked = false; }
    majMot(); majRessource();
  }
  ctx.majTest.set(e.slug, () => { if (ctx.pret) majModeTest(); });
  majMot(e.legende);
  majRessource();
  majModeTest();
  const blocTest = test ? test.noeud : null;
  if (ctx.panneau) return lignePanneau(e, n, { media, verdict, plateformes, blocIg, blocTk, ressource, c, ctx, ressources, blocTest });
  n.append(
    media ? el("div", { class: "recap-media" }, media) : null,
    el("div", { class: "recap-infos" },
      el("div", { class: "recap-ligne-tete" },
        el("h4", {}, e.titre),
        verdict),
      blocTest,
      el("dl", { class: "recap-champs rp-sans-test" }, el("dt", {}, "Où il part"), el("dd", {}, plateformes)),
      blocIg, blocTk,
      ressource.length ? el("dl", { class: `recap-champs${e.test?.mots?.length ? "" : " rp-sans-test"}` }, ...ressource) : null,
      el("dl", { class: "recap-champs rp-sans-test" },
        // Après la préparation : quand ce post part.
        el("dt", {}, "Quand"), el("dd", {}, champQuand(e, ctx))),
      el("div", { class: "recap-ligne-pied" }, retirer)));
  return n;
}

// Une vidéo YouTube au récapitulatif : une seule case (YouTube), puis son bloc.
function ligneYoutube(e, retires, auChangement, ctx) {
  const c = ctx.choix.get(e.slug);
  const yt = e.plateformes?.youtube || { possible: false, raison: "Ta chaîne YouTube n'est pas encore reliée." };
  const retirer = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Retirer");
  const n = el("article", { class: "recap-ligne recap-ligne-youtube" });
  retirer.addEventListener("click", () => {
    const r = !retires.has(e.slug);
    if (r) retires.add(e.slug); else retires.delete(e.slug);
    n.classList.toggle("retiree", r); retirer.textContent = r ? "Remettre" : "Retirer"; auChangement();
  });
  const media = e.video_url ? el("video", { class: "recap-video recap-video-large", src: e.video_url, controls: true, preload: "metadata", width: "192", height: "108" }) : null;
  if (!media) n.classList.add("sans-media");
  const verdict = el("span", { class: "verdict" });
  const messages = el("ul", { class: "recap-messages" }, ...(yt.messages || e.messages || []).map((m) => el("li", {}, m)));
  messages.hidden = !messages.children.length;
  // Le titre ou la description qui manquaient : dès qu'ils sont écrits ici, le verdict redevient celui du reste.
  const verdictYt = () => {
    if (!c.youtube) return null;
    const t = ctx.retouches.get(e.slug) || {};
    const reste = (yt.a_ecrire || []).filter((k) => typeof t[k] !== "string" || !t[k].trim());
    return VERDICTS[yt.a_ecrire?.length && !reste.length ? yt.verdict_sinon : yt.verdict || e.verdict] || VERDICTS.ATTENTION;
  };
  ctx.verdicts.set(e.slug, () => verdictYt()?.cls || null);
  const bloc = el("div", { class: "rp-bloc rp-bloc-youtube" });
  const maj = () => {
    const x = verdictYt();
    verdict.className = `verdict verdict-${x ? x.cls : "neutre"}`;
    verdict.replaceChildren(...(x ? [el("span", { html: icone(x.cls === "ok" ? "coche" : "attention") }), x.texte] : ["Où part-elle ?"]));
    for (const k of ["ok", "attention", "bloque"]) n.classList.toggle(`v-${k}`, Boolean(x) && k === x.cls);
    bloc.hidden = !c.youtube;
    requestAnimationFrame(() => {
      for (const z of n.querySelectorAll("textarea.recap-texte")) {
        if (!z.offsetParent) continue;
        z.style.height = "auto"; z.style.height = `${Math.min(z.scrollHeight + 2, 460)}px`;
      }
    });
  };
  (ctx.majMot ||= new Map()).set(e.slug, () => maj());
  const caseYt = el("input", { type: "checkbox", id: `rp-yt-${e.slug}`, checked: c.youtube || null, disabled: yt.possible ? null : true,
    "aria-describedby": yt.possible ? null : `rp-yt-raison-${e.slug}` });
  const plateformes = el("fieldset", { class: "rp-plateformes" },
    el("legend", { class: "visuel-cache" }, `Où part « ${e.titre} »`),
    el("label", { class: `rp-case${yt.possible ? "" : " rp-case-grisee"}`, for: caseYt.id }, caseYt, el("span", {}, "YouTube")),
    yt.possible ? null : el("p", { class: "rp-raison doux", id: `rp-yt-raison-${e.slug}` }, yt.raison));
  caseYt.addEventListener("change", () => { c.youtube = caseYt.checked; maj(); ctx.majTete.get(e.slug)?.(); ctx.majLot?.(); ctx.maj(); });
  ctx.setPlat.set(e.slug, (k, v) => {
    if (k !== "youtube" || caseYt.disabled || caseYt.checked === v) return;
    caseYt.checked = v; caseYt.dispatchEvent(new Event("change"));
  });
  if (yt.possible) bloc.append(el("p", { class: "rp-bloc-titre" }, "YouTube"), messages, champsYoutube(e, yt, ctx));
  maj();
  if (ctx.panneau) return lignePanneau(e, n, { media, verdict, plateformes, blocIg: bloc, blocTk: null, ressource: [], c, ctx, ressources: null });
  n.append(
    media ? el("div", { class: "recap-media" }, media) : null,
    el("div", { class: "recap-infos" },
      el("div", { class: "recap-ligne-tete" }, el("h4", {}, e.titre), verdict),
      el("dl", { class: "recap-champs" }, el("dt", {}, "Où elle part"), el("dd", {}, plateformes)),
      yt.possible ? null : messages,
      bloc,
      el("dl", { class: "recap-champs" }, el("dt", {}, "Quand"), el("dd", {}, champQuand(e, ctx))),
      el("div", { class: "recap-ligne-pied" }, retirer)));
  return n;
}

// Le bloc YouTube : titre et description avec leurs compteurs (retouchés ici, enregistrés dans le brief au clic), qui
// peut la voir, la miniature.
function champsYoutube(e, yt, ctx) {
  const lim = yt.limites || { titre: 100, description: 5000 };
  const compteur = (max) => {
    const p = el("p", { class: "rp-compteur doux", "aria-live": "polite" });
    return [p, (v) => {
      const nb = Array.from(String(v ?? "").trim()).length;
      p.textContent = `${nb} / ${max} caractères`;
      p.classList.toggle("rp-compteur-trop", nb > max);
    }];
  };
  const [cTitre, majTitre] = compteur(lim.titre);
  const [cDesc, majDesc] = compteur(lim.description);
  const suivre = (maj) => (v) => { maj(v); ctx.majMot?.get(e.slug)?.(); };
  const titre = champTexte(e, ctx, "titre_youtube", yt.titre, { multi: false, label: `Titre YouTube de « ${e.titre} »`, aChaqueFrappe: suivre(majTitre), limite: lim.titre });
  const desc = champTexte(e, ctx, "description_youtube", yt.description, { label: `Description YouTube de « ${e.titre} »`, aChaqueFrappe: suivre(majDesc), limite: lim.description });
  const vis = el("select", { class: "champ rp-visibilite", "aria-label": `Qui peut voir « ${e.titre} »` },
    ...VISIBILITES.map(([v, t]) => el("option", { value: v, selected: (ctx.visibilites.get(e.slug) || yt.visibilite || "public") === v ? true : null }, t)));
  vis.addEventListener("change", () => { ctx.visibilites.set(e.slug, vis.value); ctx.majTete.get(e.slug)?.(); });
  const miniature = yt.miniature_url
    ? el("img", { class: "rp-miniature", src: yt.miniature_url, alt: `Miniature de « ${e.titre} »`, width: "256", height: "144", loading: "lazy" })
    : el("p", { class: "doux rp-note" }, "Sans miniature, YouTube prend une image de la vidéo.");
  return el("dl", { class: "recap-champs" },
    el("dt", {}, "Titre"), el("dd", {}, el("div", { class: "recap-texte-bloc" }, titre.champ, cTitre, titre.erreur)),
    el("dt", {}, "Description"), el("dd", {},
      yt.description_repli ? el("p", { class: "doux rp-note" }, "Reprise de la légende de ton brief.") : null,
      el("div", { class: "recap-texte-bloc" }, desc.champ, cDesc, desc.erreur)),
    el("dt", {}, "Visible par"), el("dd", {}, vis),
    el("dt", {}, "Miniature"), el("dd", {}, miniature));
}

// Un contenu dans le panneau (page « Poster » en calendrier) : une en-tête qui dit quand, où et quel mot, puis, déplié,
// ses réglages à lui seul (date et heure, où il part, légende, reel d'essai, TikTok, ressource et message). Le retrait
// passe par sa pastille en haut du panneau.
function lignePanneau(e, n, { media, verdict, plateformes, blocIg, blocTk, ressource, c, ctx, ressources, blocTest = null }) {
  const id = `pc-corps-${e.slug}`;
  const ouvert = ctx.ouverts.has(e.slug);
  const resume = el("p", { class: "pc-item-resume" });
  const tete = el("button", { class: "pc-item-tete", type: "button", "aria-expanded": String(ouvert), "aria-controls": id },
    el("span", { class: `pastille pastille-${e.type}`, "aria-hidden": "true" }),
    el("span", { class: "pc-item-titres" }, el("span", { class: "pc-item-titre" }, e.titre), resume),
    verdict,
    el("span", { class: "pc-chevron", "aria-hidden": "true", html: icone("fleche") }));
  const corps = el("div", { class: "pc-item-corps", id, hidden: ouvert ? null : true },
    el("div", { class: "pc-item-grille" },
      media ? el("div", { class: "recap-media" }, media) : null,
      el("div", { class: "recap-infos" },
        blocTest,
        el("dl", { class: "recap-champs rp-sans-test" }, el("dt", {}, "Quand"), el("dd", {}, champQuand(e, ctx))),
        el("dl", { class: "recap-champs rp-sans-test" }, el("dt", {}, "Où il part"), el("dd", {}, plateformes)),
        blocIg, blocTk,
        ressource.length ? el("dl", { class: `recap-champs${e.test?.mots?.length ? "" : " rp-sans-test"}` }, ...ressource) : null)));
  tete.addEventListener("click", () => {
    const o = corps.hidden;
    corps.hidden = !o; tete.setAttribute("aria-expanded", String(o)); n.classList.toggle("ouvert", o);
    if (o) ctx.ouverts.add(e.slug); else ctx.ouverts.delete(e.slug);
    if (o) for (const z of corps.querySelectorAll("textarea.recap-texte")) { z.style.height = "auto"; z.style.height = `${Math.min(z.scrollHeight + 2, 460)}px`; }
  });
  ctx.majTete.set(e.slug, () => {
    const q = ctx.quands.get(e.slug);
    const p = PLATS.filter((k) => c[k]);
    const rs = ctx.choixRessource.has(e.slug) ? ctx.choixRessource.get(e.slug) : e.ressource;
    const t = ctx.retouches.get(e.slug);
    const motRetouche = t && t.ressource === rs && typeof t.mot === "string" && t.mot.trim() ? t.mot.trim().toUpperCase() : null;
    const mot = rs ? motRetouche || (rs === e.ressource && e.message_dm?.mot) || (Array.isArray(ressources) ? ressources.find((r) => r.slug === rs)?.mot : null) || e.mot || null : null;
    const change = ctx.lotQuands.has(e.slug) && ctx.lotQuands.get(e.slug) !== q;
    if (ctx.tests.get(e.slug)?.mode() === "test") {
      resume.replaceChildren(el("span", { class: "pc-mono" }, "Reel d'essai"), el("span", {}, `${e.test.versions.length} versions ${joursTestTexte(e, ctx.testsEtat.get(e.slug))}`), el("span", {}, "Instagram seul"));
      return;
    }
    resume.replaceChildren(...[
      el("span", { class: "pc-mono" }, quandCourt(q)),
      el("span", {}, p.length ? ou(p) : "où il part : pas encore choisi"),
      mot ? el("span", {}, "mot ", el("strong", { class: "mot-com" }, mot)) : Array.isArray(ressources) && e.type !== "youtube" ? el("span", {}, "sans ressource") : null,
      e.type === "youtube" && c.youtube ? el("span", {}, VISIBILITES.find(([v]) => v === (ctx.visibilites.get(e.slug) || e.plateformes?.youtube?.visibilite || "public"))[1].split(" (")[0].toLowerCase()) : null,
      e.son?.propose && c.instagram && ctx.sons.get(e.slug) ? el("span", {}, `son « ${ctx.sons.get(e.slug).titre} »`) : null,
      change ? el("span", { class: "pc-change" }, "changé ici") : null,
    ].filter(Boolean));
  });
  n.classList.add("pc-item");
  n.classList.toggle("ouvert", ouvert);
  n.append(tete, corps);
  ctx.majTete.get(e.slug)();
  return n;
}

// « Pour les N » : où ils partent, quels jours, à quelle heure pour chaque format. Chaque changement se pose sur chaque
// contenu, comme si tu l'avais fait à la main dans chacun (mêmes cases, mêmes champs, mêmes contrôles).
function blocLot(els, ctx, p) {
  const n = els.length;
  const possible = (e, k) => (k === "youtube" ? e.type === "youtube" && Boolean(e.plateformes?.youtube?.possible)
    : e.type !== "youtube" && (k === "instagram" || Boolean(e.plateformes?.tiktok?.possible)));
  const boutons = PLATS.filter((k) => k !== "youtube" || els.some((e) => e.type === "youtube")).map((k) => {
    const b = el("button", { type: "button", class: "pc-bascule", "aria-pressed": "false", disabled: els.some((e) => possible(e, k)) ? null : true },
      el("span", { class: "pc-coche", "aria-hidden": "true", html: icone("coche") }), NOMS[k]);
    b.addEventListener("click", () => {
      const tous = els.every((e) => !possible(e, k) || ctx.choix.get(e.slug)?.[k]);
      for (const e of els) ctx.setPlat.get(e.slug)?.(k, !tous);
      ctx.majLot();
    });
    return [k, b];
  });
  ctx.majLot = () => {
    for (const [k, b] of boutons) b.setAttribute("aria-pressed", String(els.some((e) => possible(e, k)) && els.every((e) => !possible(e, k) || ctx.choix.get(e.slug)?.[k])));
  };
  const formats = [...new Set(els.map((e) => e.type))].sort((a) => (a === "reel" ? -1 : 1));
  const heures = new Map(formats.map((f) => [f, heureHabituelle(f, p.heures)]));
  const habituels = (p.joursHabituels || []).map((j) => `${j.slice(0, 3)}.`).join(", ");
  const mode = el("select", { class: "champ pc-jours", "aria-label": `Quels jours pour les ${n}` },
    ...MODES_JOURS.map((m) => el("option", { value: m.id, selected: m.id === (p.mode || "habituels") ? true : null },
      m.id === "habituels" && habituels ? `${m.nom} (${habituels})` : m.nom)));
  const appliquer = (quelMode) => {
    const actuels = new Map(els.map((e) => [e.slug, ctx.quands.get(e.slug)]));
    const r = appliquerLot(els.map((e) => ({ slug: e.slug, format: e.type })),
      { mode: quelMode, heures: Object.fromEntries(heures), joursHabituels: p.joursHabituels || [], auj: p.auj, pris: p.pris || new Set(), actuels });
    for (const [slug, q] of r) { ctx.lotQuands.set(slug, q); ctx.setQuand.get(slug)?.(q); }
  };
  mode.addEventListener("change", () => appliquer(mode.value));
  const champsHeures = formats.map((f) => {
    const nom = f === "carrousel" ? "carrousels" : f === "youtube" ? "vidéos" : "reels";
    const i = el("input", { type: "time", class: "champ champ-heure", value: heures.get(f), step: "300", "aria-label": `Heure des ${nom} de ce lot` });
    // Changer l'heure garde le jour de chacun.
    i.addEventListener("change", () => { if (/^\d{2}:\d{2}$/.test(i.value)) { heures.set(f, i.value); appliquer("garder"); } });
    return el("label", { class: "pc-heure" }, el("span", {}, `${nom} à`), i);
  });
  ctx.majLot();
  return el("section", { class: "pc-lot", "aria-label": `Réglages pour les ${n}` },
    el("div", { class: "pc-lot-tete" }, el("h3", {}, `Pour les ${n}`), el("span", { class: "doux" }, "ce que tu changes ici change pour tous")),
    el("dl", { class: "pc-champs" },
      el("dt", {}, "Où ils partent"), el("dd", { class: "pc-bascules" }, ...boutons.map(([, b]) => b), ...pastillesBientot(ctx.config, { petite: true })),
      el("dt", {}, "Quels jours"), el("dd", {}, mode),
      el("dt", {}, "Heure"), el("dd", { class: "pc-heures" }, ...champsHeures)));
}

// TikTok : sa légende (la variante du brief, sinon celle d'Instagram) avec son compteur, ses réglages (ouverts par
// défaut, fermés seulement si tu les as fermés dans ton appli TikTok) et sa visibilité.
let numeroTiktok = 0;
function champsTiktok(e, tk, c, ctx) {
  const id = `rp-tiktok-${++numeroTiktok}`;
  const max = tk.limite || 2200;
  const compteur = el("p", { class: "rp-compteur doux", "aria-live": "polite" });
  const majCompteur = (v) => {
    const nb = Array.from(String(v ?? "").trim()).length;
    compteur.textContent = `${nb} / ${max} caractères`;
    compteur.classList.toggle("rp-compteur-trop", nb > max);
  };
  const source = { variante: "Ta légende pour TikTok, écrite à part.", instagram: "Ta légende Instagram, reprise telle quelle.",
    coupee: `Ta légende Instagram, coupée à ${max} caractères pour TikTok.` }[tk.legende_source] || null;
  let legende;
  if (tk.legende_modifiable) {
    const t = champTexte(e, ctx, "legende_tiktok", tk.legende, { label: `Légende TikTok de « ${e.titre} »`, aChaqueFrappe: (v) => { majCompteur(v); ctx.majTk?.get(e.slug)?.(); }, limite: max,
      videPermis: Boolean(tk.legende_manquante) });
    legende = el("div", { class: "recap-texte-bloc" }, t.champ, compteur, t.erreur);
  } else {
    majCompteur(tk.legende);
    legende = el("div", { class: "recap-texte-bloc" }, el("p", { class: "recap-legende" }, tk.legende || "Pas de légende."), compteur,
      el("p", { class: "doux rp-note" }, "Elle se retouche dans le brief de ce contenu."));
  }
  const reglage = (cle, texte) => {
    if (c.reglages[cle] === null) return null;
    const ferme = tk.interactions?.[cle] === false;
    const x = el("input", { type: "checkbox", id: `${id}-${cle}`, checked: c.reglages[cle] && !ferme ? true : null, disabled: ferme ? true : null });
    x.addEventListener("change", () => { c.reglages[cle] = x.checked; });
    return el("label", { class: `rp-case${ferme ? " rp-case-grisee" : ""}`, for: x.id }, x, el("span", {}, texte),
      ferme ? el("span", { class: "doux rp-note" }, " (fermé dans ton appli TikTok)") : null);
  };
  return el("dl", { class: "recap-champs" },
    el("dt", {}, "Légende TikTok"), el("dd", {}, source ? el("p", { class: "doux rp-note" }, source) : null, legende),
    el("dt", {}, "Les gens peuvent"), el("dd", { class: "rp-reglages" },
      reglage("commentaires", "commenter"),
      reglage("duo", "faire un duo avec ta vidéo"),
      reglage("collage", "reprendre un passage de ta vidéo (collage)")),
    el("dt", {}, "Visible par"), el("dd", {}, "Tout le monde"));
}

// Tout de suite, ou un jour et une heure (proposés d'avance). Changer le quand ne revérifie rien : seule la date est
// contrôlée, ici et par le serveur au clic.
let numeroQuand = 0;
function champQuand(e, ctx) {
  const id = `quand-${++numeroQuand}`;
  const depart = ctx.quands.get(e.slug) || "maintenant";
  const [j0, h0] = depart === "maintenant" ? propose(e) : depart.split(" ");
  const plusTard = el("input", { type: "radio", name: id, value: "date", checked: depart !== "maintenant" || null, id: `${id}-date` });
  const toutDeSuite = el("input", { type: "radio", name: id, value: "maintenant", checked: depart === "maintenant" || null, id: `${id}-maintenant` });
  const date = el("input", { type: "date", class: "champ champ-date", value: j0, "aria-label": `Jour de « ${e.titre} »` });
  const heure = el("input", { type: "time", class: "champ champ-heure", value: h0, step: "300", "aria-label": `Heure de « ${e.titre} »` });
  const erreur = el("p", { class: "recap-champ-erreur", role: "alert", hidden: true });
  // Panneau du calendrier : un jour où une déclinaison est prévue se signale, sans rien bloquer.
  const avertir = el("p", { class: "pc-avertir", role: "status", hidden: true });
  const cle = `${e.slug}:quand`;
  const maj = () => {
    const q = toutDeSuite.checked ? "maintenant" : `${date.value} ${heure.value}`;
    ctx.quands.set(e.slug, q);
    for (const x of [date, heure]) x.classList.toggle("en-retrait", toutDeSuite.checked);
    const x = erreurQuand(q);
    erreur.textContent = x || ""; erreur.hidden = !x;
    if (x) ctx.erreurs.set(cle, x); else ctx.erreurs.delete(cle);
    if (ctx.panneau) {
      const a = !toutDeSuite.checked && ctx.panneau.avertir ? ctx.panneau.avertir(date.value) : null;
      avertir.textContent = a || ""; avertir.hidden = !a;
      // En mode test, la grille montre le jour du test (essais.js), pas ce quand.
      if (ctx.tests?.get(e.slug)?.mode() !== "test") ctx.panneau.auQuand?.(e.slug, q);
      ctx.majTete.get(e.slug)?.();
    }
    ctx.maj();
  };
  // Le bloc « pour les N » pose un quand, comme si tu l'avais choisi ici.
  ctx.setQuand?.set(e.slug, (q) => {
    if (q === "maintenant") toutDeSuite.checked = true;
    else { const [j, h] = q.split(" "); plusTard.checked = true; date.value = j; heure.value = h; }
    maj();
  });
  for (const n of [plusTard, toutDeSuite]) n.addEventListener("change", maj);
  for (const n of [date, heure]) {
    n.addEventListener("change", maj);
    n.addEventListener("focus", () => { if (!plusTard.checked) { plusTard.checked = true; maj(); } });
  }
  maj();
  return el("fieldset", { class: "recap-quand-choix" },
    el("legend", { class: "visuel-cache" }, `Quand « ${e.titre} » part`),
    el("div", { class: "recap-quand-option" }, el("label", { for: `${id}-date` }, plusTard, el("span", {}, "Programmer le")), el("span", { class: "quand-champs" }, date, el("span", { class: "doux" }, "à"), heure)),
    el("label", { class: "recap-quand-option", for: `${id}-maintenant` }, toutDeSuite, el("span", {}, "Tout de suite, dès que tu confirmes")),
    erreur, avertir);
}

// Le jour et l'heure proposés quand on passe de « tout de suite » à « programmer » : demain, à l'heure habituelle.
function propose(e) {
  const d = new Date(Date.now() + 864e5);
  const j = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return [j, e.type === "carrousel" ? "12:15" : "18:30"];
}

// « Reel d'essai » : une case, puis comment il passe en reel normal.
let numeroEssai = 0;
function champEssai(e, choixEssai, auChangement) {
  const info = e.reel_essai;
  const id = `essai-${++numeroEssai}`;
  const depart = info.choix || null;
  const coche = el("input", { type: "checkbox", id, checked: depart ? true : null, "aria-describedby": `${id}-note` });
  const option = (valeur, texte) => {
    const r = el("input", { type: "radio", name: `${id}-passage`, value: valeur, checked: (depart || "MANUAL") === valeur ? true : null });
    return { r, label: el("label", { class: "recap-essai-option" }, r, el("span", {}, texte)) };
  };
  const manuel = option("MANUAL", "moi, depuis Instagram");
  const auto = option("SS_PERFORMANCE", "tout seul, s'il marche auprès de ceux qui ne te suivent pas");
  const passage = el("fieldset", { class: "recap-essai-passage", hidden: !depart || null },
    el("legend", {}, "Le passer en reel normal"), manuel.label, auto.label);
  const valeur = () => (coche.checked ? (auto.r.checked ? "SS_PERFORMANCE" : "MANUAL") : null);
  const change = () => {
    passage.hidden = !coche.checked;
    const v = valeur();
    if (v === depart) choixEssai.delete(e.slug); else choixEssai.set(e.slug, v);
    auChangement();
  };
  coche.addEventListener("change", change);
  manuel.r.addEventListener("change", change);
  auto.r.addEventListener("change", change);
  return [el("dt", {}, "Format"), el("dd", { class: "recap-essai" },
    el("label", { class: "recap-essai-case", for: id }, coche, el("span", {}, "Reel d'essai")),
    passage,
    el("p", { class: "recap-essai-note doux", id: `${id}-note` }, "Instagram doit avoir ouvert cette fonction sur ton compte. Sinon, il la refuse et rien ne part."))];
}

// ---------- Son d'Instagram (10/12/2026) ----------

// Les sons tendances, lus une fois pour toute la page (dix minutes) : chaque reel ouvre la même liste.
let tendances = null;
function lireTendances(api) {
  if (!tendances || Date.now() - tendances.le > 600e3) tendances = { le: Date.now(), p: api.sons("") };
  tendances.p.catch(() => { tendances = null; });
  return tendances.p;
}
// Un seul lecteur d'extrait pour toute la page : écouter un son arrête le précédent.
let lecteurExtrait = null;
let boutonExtrait = null;
function ecouterExtrait(api, son, bouton) {
  lecteurExtrait ||= new Audio();
  const meme = boutonExtrait === bouton && !lecteurExtrait.paused;
  lecteurExtrait.pause();
  if (boutonExtrait) majBoutonExtrait(boutonExtrait, false);
  if (meme) { boutonExtrait = null; return; }
  boutonExtrait = bouton;
  lecteurExtrait.src = api.extraitSon(son.id);
  lecteurExtrait.onended = () => majBoutonExtrait(bouton, false);
  lecteurExtrait.onerror = () => { majBoutonExtrait(bouton, false); annoncer("Je n'arrive pas à faire écouter ce son pour l'instant : réessaie dans un moment.", "erreur"); };
  majBoutonExtrait(bouton, true);
  lecteurExtrait.play().catch(() => majBoutonExtrait(bouton, false));
}
function majBoutonExtrait(b, enCours) {
  b.innerHTML = icone(enCours ? "pause" : "lecture");
  b.setAttribute("aria-pressed", String(enCours));
}
// L'extrait décodé pour le mélange de l'aperçu, gardé pour la page (un par son).
const tampons = new Map();
function tamponDe(api, actx, id) {
  if (!tampons.has(id)) {
    const p = fetch(api.extraitSon(id), { credentials: "same-origin" }).then(async (r) => {
      if (!r.ok) throw new Error("extrait");
      return actx.decodeAudioData(await r.arrayBuffer());
    });
    p.catch(() => tampons.delete(id));
    tampons.set(id, p);
  }
  return tampons.get(id);
}
const quiEst = (x) => x.artiste || (x.compte ? `@${x.compte}` : null);

let numeroSon = 0;
function champSon(e, ctx) {
  const id = `rson-${++numeroSon}`;
  const etat = el("div", { class: "rson-etat" });
  const choisir = el("div", { class: "rson-choisir", hidden: true });
  const reglages = el("div", { class: "rson-reglages", hidden: true });
  const erreur = el("p", { class: "recap-champ-erreur rson-erreur", role: "alert", hidden: true });
  const dire = (t) => { erreur.textContent = t || ""; erreur.hidden = !t; };
  const ajouter = el("button", { class: "bouton bouton-petit", type: "button", "aria-expanded": "false", "aria-controls": `${id}-choisir` }, "Ajouter un son");
  choisir.id = `${id}-choisir`;
  let melange = null;
  let actx = null;
  let voixNode = null;

  // --- choisir : sons tendances (avec recherche) ou lien collé
  const ongletT = el("button", { class: "rson-onglet", type: "button", role: "tab", "aria-selected": "true", id: `${id}-t` }, "Sons tendances");
  const ongletL = el("button", { class: "rson-onglet", type: "button", role: "tab", "aria-selected": "false", id: `${id}-l` }, "Coller un lien");
  const recherche = el("input", { type: "search", class: "champ rson-recherche", placeholder: "Chercher un titre, un artiste", "aria-label": "Chercher un son" });
  const chercher = el("button", { class: "bouton bouton-petit", type: "submit" }, "Chercher");
  const liste = el("ul", { class: "rson-liste", "aria-label": "Sons" });
  const listeNote = el("p", { class: "doux rson-note", "aria-live": "polite" });
  const panT = el("div", { class: "rson-panneau", role: "tabpanel", "aria-labelledby": ongletT.id },
    el("form", { class: "rson-cherche" }, recherche, chercher), listeNote, liste);
  const lien = el("input", { type: "url", class: "champ rson-lien", placeholder: "https://www.instagram.com/reels/audio/...", "aria-label": "Lien du son Instagram" });
  const verifier = el("button", { class: "bouton bouton-petit", type: "submit" }, "Vérifier");
  const lienNote = el("p", { class: "doux rson-note" }, "Sur Instagram, ouvre le son (sous un reel, touche son nom), puis « Copier le lien ».");
  const panL = el("div", { class: "rson-panneau", role: "tabpanel", "aria-labelledby": ongletL.id, hidden: true },
    el("form", { class: "rson-cherche" }, lien, verifier), lienNote);
  choisir.append(el("div", { class: "rson-onglets", role: "tablist", "aria-label": "D'où vient le son" }, ongletT, ongletL), panT, panL);

  const montrerListe = (sons, note) => {
    listeNote.textContent = note;
    liste.replaceChildren(...sons.map((x) => {
      const ecoute = el("button", { class: "bouton bouton-petit rson-ecoute", type: "button", "aria-pressed": "false", "aria-label": `Écouter « ${x.titre} »`, html: icone("lecture") });
      ecoute.addEventListener("click", () => ecouterExtrait(ctx.api, x, ecoute));
      const prendre = el("button", { class: "bouton bouton-petit", type: "button" }, "Choisir");
      prendre.addEventListener("click", () => poser(x));
      return el("li", { class: "rson-item" },
        x.pochette ? el("img", { class: "rson-pochette", src: x.pochette, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
        el("span", { class: "rson-textes" }, el("span", { class: "rson-titre" }, x.titre),
          el("span", { class: "rson-qui doux" }, [quiEst(x), duree(x.duree_ms)].filter(Boolean).join(" · "))),
        ecoute, prendre);
    }));
  };
  const charger = async (q) => {
    dire(""); listeNote.textContent = q ? "Je cherche…" : "Je lis les sons tendances…"; liste.replaceChildren();
    try {
      const r = q ? await ctx.api.sons(q) : await lireTendances(ctx.api);
      montrerListe(r.sons || [], (r.sons || []).length ? (q ? `${pluriel(r.sons.length, "son trouvé", "sons trouvés")} pour « ${q} ».` : "Les sons qui montent sur Instagram en ce moment.")
        : q ? `Aucun son pour « ${q} ». Essaie un autre mot, ou colle le lien du son.` : "Instagram ne donne aucun son tendance pour l'instant : cherche un titre, ou colle un lien.");
    } catch (err) { listeNote.textContent = ""; dire(err.message); }
  };
  panT.querySelector("form").addEventListener("submit", (ev) => { ev.preventDefault(); charger(recherche.value.trim()); });
  panL.querySelector("form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    dire("");
    const i = idDuLien(lien.value);
    if (!i) { dire("Je ne reconnais pas ce lien : colle le lien d'un son Instagram (il contient « /reels/audio/ »)."); return; }
    verifier.disabled = true; verifier.textContent = "Je vérifie";
    try { const r = await ctx.api.son(i); poser(r.son); lien.value = ""; }
    catch (err) { dire(err.message); }
    finally { verifier.disabled = false; verifier.textContent = "Vérifier"; }
  });
  const onglet = (lienOuvert) => {
    ongletT.setAttribute("aria-selected", String(!lienOuvert)); ongletL.setAttribute("aria-selected", String(lienOuvert));
    panT.hidden = lienOuvert; panL.hidden = !lienOuvert; dire("");
    (lienOuvert ? lien : recherche).focus();
  };
  ongletT.addEventListener("click", () => onglet(false));
  ongletL.addEventListener("click", () => onglet(true));
  ajouter.addEventListener("click", () => {
    const o = choisir.hidden;
    choisir.hidden = !o; ajouter.setAttribute("aria-expanded", String(o));
    ajouter.textContent = o ? "Fermer" : ctx.sons.get(e.slug) ? "Changer de son" : "Ajouter un son";
    if (o && !liste.children.length && !panT.hidden) charger("");
  });

  // --- volumes et aperçu
  const curseur = (nom, cle) => {
    const i = el("input", { type: "range", min: "0", max: "100", step: "1", class: "rson-curseur", id: `${id}-${cle}`, "aria-describedby": `${id}-${cle}-v` });
    const v = el("output", { class: "rson-valeur", id: `${id}-${cle}-v`, for: i.id });
    i.addEventListener("input", () => {
      const x = ctx.sons.get(e.slug);
      if (!x) return;
      x[cle] = volume(i.value, x[cle]);
      v.textContent = String(x[cle]);
      melange?.regler(x.son_volume, x.voix_volume);
    });
    return { i, v, ligne: el("label", { class: "rson-volume", for: i.id }, el("span", {}, nom), v, i) };
  };
  const vSon = curseur("Son en fond", "son_volume");
  const vVoix = curseur("Ta voix", "voix_volume");
  const video = e.video_url ? el("video", { class: "rson-video", src: e.video_url, preload: "metadata", playsinline: true, width: "96", height: "170" }) : null;
  const ecouter = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("lecture")}<span>Écouter avec le son</span>` });
  const temps = el("span", { class: "rson-temps doux", "aria-live": "off" });
  const longueur = el("p", { class: "rson-longueur", role: "status" });
  const titreChoisi = el("p", { class: "rson-choisi" });
  const retirer = el("button", { class: "bouton bouton-discret bouton-petit", type: "button" }, "Retirer le son");
  const mm = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const arreter = () => {
    melange?.arreter(); melange = null;
    if (video && !video.paused) video.pause();
    ecouter.innerHTML = `${icone("lecture")}<span>Écouter avec le son</span>`;
  };
  (ctx.arretsApercu ||= new Set()).add(arreter);
  ctx.arreterApercus ||= () => { for (const f of ctx.arretsApercu) f(); };
  const majLongueur = () => {
    const x = ctx.sons.get(e.slug);
    const p = x && video ? phraseDuree(x.duree_ms, video.duration) : null;
    longueur.textContent = p || ""; longueur.hidden = !p;
  };
  if (video) {
    video.addEventListener("loadedmetadata", majLongueur);
    video.addEventListener("timeupdate", () => { temps.textContent = `${mm(video.currentTime)} / ${mm(video.duration || 0)}`; });
    video.addEventListener("ended", arreter);
    video.addEventListener("click", () => ecouter.click());
  }
  ecouter.addEventListener("click", async () => {
    if (melange) { arreter(); return; }
    const x = ctx.sons.get(e.slug);
    if (!x || !video) return;
    ctx.arreterApercus();
    lecteurExtrait?.pause();
    ecouter.disabled = true; ecouter.innerHTML = "<span>Je prépare le son</span>";
    try {
      actx ||= new AudioContext();
      await actx.resume();
      const tampon = await tamponDe(ctx.api, actx, x.id);
      // La voix (le son de la vidéo) passe par le même mélange : branchée une fois pour toutes sur ce lecteur.
      voixNode ||= actx.createMediaElementSource(video);
      video.currentTime = 0;
      await video.play();
      // La vidéo et le son partent ensemble, du début, comme sur Instagram.
      melange = brancherMelange(actx, { voix: voixNode, son: tampon, sonVolume: x.son_volume, voixVolume: x.voix_volume, depart: actx.currentTime });
      ecouter.innerHTML = `${icone("pause")}<span>Arrêter</span>`;
    } catch {
      arreter();
      dire("Je n'arrive pas à préparer l'aperçu pour l'instant : réessaie dans un moment. Le son reste choisi.");
    } finally { ecouter.disabled = false; }
  });
  reglages.append(
    el("div", { class: "rson-tete" }, titreChoisi, retirer),
    el("div", { class: "rson-grille" },
      video ? el("div", { class: "rson-lecteur" }, video) : null,
      el("div", { class: "rson-cote" }, vSon.ligne, vVoix.ligne, el("div", { class: "rson-ecouter" }, ecouter, temps), longueur,
        el("p", { class: "doux rson-note" }, "L'aperçu lit ta vidéo montée et le son ensemble, depuis le début, aux volumes choisis. Sur les téléphones, Instagram peut encore régler le niveau général."))));
  retirer.addEventListener("click", () => { arreter(); ctx.sons.delete(e.slug); majEtat(); ctx.majTete.get(e.slug)?.(); ctx.maj(); });

  function poser(x) {
    const avant = ctx.sons.get(e.slug);
    arreter();
    ctx.sons.set(e.slug, { id: x.id, titre: x.titre, artiste: x.artiste || null, compte: x.compte || null, duree_ms: x.duree_ms ?? null,
      son_volume: avant ? avant.son_volume : VOLUMES_DEFAUT.son, voix_volume: avant ? avant.voix_volume : VOLUMES_DEFAUT.voix });
    choisir.hidden = true; ajouter.setAttribute("aria-expanded", "false");
    lecteurExtrait?.pause(); if (boutonExtrait) majBoutonExtrait(boutonExtrait, false);
    majEtat(); ctx.majTete.get(e.slug)?.(); ctx.maj();
  }
  function majEtat() {
    const x = ctx.sons.get(e.slug);
    reglages.hidden = !x;
    ajouter.textContent = choisir.hidden ? (x ? "Changer de son" : "Ajouter un son") : "Fermer";
    etat.replaceChildren(x ? el("span", { class: "doux" }, "Ce son part avec ta vidéo, sur Instagram seulement.")
      : el("span", { class: "doux" }, "Aucun son : ta vidéo part avec son propre son."), ajouter);
    if (!x) return;
    titreChoisi.replaceChildren(el("strong", {}, x.titre), el("span", { class: "doux" }, [quiEst(x), duree(x.duree_ms)].filter(Boolean).map((t) => ` · ${t}`).join("")));
    vSon.i.value = String(x.son_volume); vSon.v.textContent = String(x.son_volume);
    vVoix.i.value = String(x.voix_volume); vVoix.v.textContent = String(x.voix_volume);
    majLongueur();
  }
  majEtat();
  // Sur toute la largeur du bloc (le titre au-dessus) : la liste et les réglages ont besoin de place.
  return [el("dt", { class: "rson-dt" }, "Son"), el("dd", { class: "rson" }, etat, choisir, erreur, reglages)];
}

// Les contrôles de zernio.py sur ce qui part (mêmes phrases que le serveur, publication.mjs erreursTextes).
const TIRET_LONG = "\u2014";
function erreurTexte(champ, valeur, limites) {
  const v = champ === "bouton" ? String(valeur).split(/\s+/).filter(Boolean).join(" ") : String(valeur).trim();
  const nom = { legende: "La légende", legende_tiktok: "La légende pour TikTok", message: "Le message", bouton: "Le texte du bouton" }[champ];
  if (champ === "reponses") return erreurReponses(valeur);
  if (champ === "mot") {
    if (!v) return "Il faut un mot à commenter.";
    return /^[A-Z]{5,14}$/.test(v.toUpperCase()) ? null : "Le mot doit être un seul mot sans accent, de 5 à 14 lettres.";
  }
  if (champ === "titre_youtube" || champ === "description_youtube") {
    const quoi = champ === "titre_youtube" ? "Le titre" : "La description";
    const t = champ === "titre_youtube" ? v.split(/\s+/).filter(Boolean).join(" ") : v;
    if (!t) return champ === "titre_youtube" ? "Ta vidéo a besoin d'un titre." : "Ta vidéo a besoin d'une description.";
    if (t.includes(TIRET_LONG)) return `${quoi} contient un tiret long : remplace-le par une virgule ou deux points.`;
    const n = Array.from(t.replace(/[<>]/g, "")).length;
    const max = limites[champ] || (champ === "titre_youtube" ? 100 : 5000);
    return n > max ? `${quoi} est trop ${champ === "titre_youtube" ? "long" : "longue"} pour YouTube (${n} caractères, ${max} au plus).` : null;
  }
  if (champ === "legende_tiktok") {
    if (!v) return `${nom} ne peut pas être vide.`;
    if (v.includes(TIRET_LONG)) return `${nom} contient un tiret long : remplace-le par une virgule ou deux points.`;
    const n = Array.from(v).length;
    return n > limites.legende_tiktok ? `La légende est trop longue pour TikTok (${n} caractères, ${limites.legende_tiktok} au plus).` : null;
  }
  if (!v) return champ === "bouton" ? "Le bouton a besoin d'un texte." : `${nom} ne peut pas être vide.`;
  if (v.includes(TIRET_LONG)) return `${nom} contient un tiret long : remplace-le par une virgule ou deux points.`;
  const n = champ === "legende" ? Array.from(v).length : champ === "message" ? v.replace(/\[\s*son\s+pr[ée]nom\s*\]/gi, "{{first_name}}").length : v.length;
  if (n > limites[champ]) return champ === "legende" ? `La légende est trop longue pour Instagram (${n} caractères, ${limites[champ]} au plus).`
    : `${nom} est trop long (${n} caractères, ${limites[champ]} au plus).`;
  return null;
}

// Les réponses sous le commentaire : une par ligne (mêmes règles que publication.mjs erreursTextes et zernio.py).
export function erreurReponses(valeur) {
  const r = String(valeur ?? "").replace(/\r\n?/g, "\n").split("\n").map((x) => x.split(/\s+/).filter(Boolean).join(" ")).filter(Boolean);
  if (!r.length) return "Écris au moins une réponse sous leur commentaire.";
  if (r.length > 6) return "Pas plus de 6 réponses (une par ligne).";
  if (r.some((x) => x.includes(TIRET_LONG))) return "Une réponse contient un tiret long : remplace-le par une virgule ou deux points.";
  if (r.some((x) => x.length > 150)) return "Une réponse est trop longue (150 caractères au plus par ligne).";
  return null;
}

// Un champ retouchable : la valeur affichée est celle qui partira ; l'erreur s'écrit dessous et bloque le bouton.
function champTexte(e, ctx, champ, initiale, { multi = true, label, ressource, aChaqueFrappe, limite, videPermis = false } = {}) {
  const t = ctx.retouches.get(e.slug) || {};
  const garde = ressource === undefined || t.ressource === ressource;
  const valeur = garde && typeof t[champ] === "string" ? t[champ] : initiale || "";
  const lignes = Math.min(14, Math.max(2, String(valeur).split("\n").length));
  const n = multi
    ? el("textarea", { class: `champ recap-texte recap-texte-${champ}`, rows: String(lignes), "aria-label": label, spellcheck: "true" }, valeur)
    : el("input", { type: "text", class: `champ recap-texte recap-texte-${champ}`, value: valeur, "aria-label": label });
  const erreur = el("p", { class: "recap-champ-erreur", role: "alert", hidden: true });
  const cle = `${e.slug}:${champ}`;
  const verifier = () => {
    // Un champ encore vide qui attend son texte (légende manquante) : le verdict le dit déjà, pas d'erreur dessous.
    const x = videPermis && !n.value.trim() ? null : erreurTexte(champ, n.value, limite ? { ...ctx.limites, [champ]: limite } : ctx.limites);
    erreur.textContent = x || ""; erreur.hidden = !x; n.classList.toggle("faux", Boolean(x));
    if (x) ctx.erreurs.set(cle, x); else ctx.erreurs.delete(cle);
  };
  // Un texte se lit en entier : la zone prend la hauteur de son contenu (bornée), dès qu'elle est affichée.
  const ajuster = () => { if (!multi || !n.isConnected) return; n.style.height = "auto"; n.style.height = `${Math.min(n.scrollHeight + 2, 460)}px`; };
  if (multi) requestAnimationFrame(() => requestAnimationFrame(ajuster));
  n.addEventListener("input", () => {
    ajuster();
    const r = ctx.retouches.get(e.slug) || {};
    if (ressource !== undefined && r.ressource !== ressource) { delete r.message; delete r.bouton; delete r.mot; delete r.reponses; r.ressource = ressource; }
    r[champ] = n.value;
    ctx.retouches.set(e.slug, r);
    verifier(); aChaqueFrappe?.(n.value); ctx.maj();
  });
  verifier();
  aChaqueFrappe?.(n.value);
  return { champ: n, erreur, oublier: () => ctx.erreurs.delete(cle) };
}

function champLegende(e, ctx, aChaqueFrappe) {
  const manquante = Boolean(e.legende_manquante);
  let demande = null;
  // Le bouton « Écrire la légende » se range dès qu'une légende est tapée (il revient si le champ se vide).
  const montrer = (v) => { if (demande && !demandesLegende.has(e.slug)) demande.hidden = Boolean(String(v ?? "").trim()); };
  const c = champTexte(e, ctx, "legende", e.legende, { label: `Légende de « ${e.titre} »`, videPermis: manquante,
    aChaqueFrappe: (v) => { aChaqueFrappe?.(v); ctx.majTk?.get(e.slug)?.(); montrer(v); } });
  if (manquante) { c.champ.placeholder = "Écris la légende de ce reel ici."; demande = demanderLegende(e, ctx, c.champ); montrer(c.champ.value); }
  return el("div", { class: "recap-texte-bloc" }, c.champ, c.erreur, demande);
}

// « Écrire la légende » (13/12/2026) : la demande part au head of content, dans le chat de ce contenu. Le studio relit
// le contenu toutes les 5 secondes ; dès que sa légende est enregistrée, le récapitulatif se refait avec elle (si tu
// n'as rien tapé entre-temps). Rien ne part sans légende.
const ATTENTE_LEGENDE_MS = 5000;
const ATTENTE_LEGENDE_MAX = 180; // un quart d'heure
const demandesLegende = new Map(); // slug -> true : demandée, on attend (gardé aux revérifications)
function demanderLegende(e, ctx, champ) {
  const bt = el("button", { class: "bouton bouton-petit", type: "button", html: `${icone("bulle")}<span>Écrire la légende</span>` });
  const note = el("p", { class: "doux rp-note", "aria-live": "polite", hidden: true });
  const zone = el("div", { class: "rp-legende-demande" }, bt, note);
  const attendre = () => {
    bt.disabled = true;
    note.hidden = false;
    note.textContent = "Demandée à ton head of content : elle s'écrit ici dès qu'elle arrive. Tu peux aussi la taper toi-même.";
    let n = 0;
    const tour = async () => {
      if (!zone.isConnected || n++ > ATTENTE_LEGENDE_MAX) { if (!zone.isConnected) return; demandesLegende.delete(e.slug); bt.disabled = false; note.textContent = "Ta légende n'est pas encore arrivée : redemande-la, ou tape-la ici."; return; }
      let legende = null;
      try { legende = (await ctx.api.carte(e.slug))?.brief?.legende || null; } catch { /* on réessaie */ }
      if (!zone.isConnected) return;
      if (legende && String(legende).trim()) {
        demandesLegende.delete(e.slug);
        if (champ.value.trim()) { note.textContent = "Ton head of content a écrit sa légende : refais le récapitulatif pour la voir (tu gardes la tienne sinon)."; return; }
        annoncer("Ta légende est arrivée.");
        const r = ctx.retouches.get(e.slug);
        if (r) delete r.legende;
        ctx.reverifier?.();
        return;
      }
      setTimeout(tour, ATTENTE_LEGENDE_MS);
    };
    setTimeout(tour, ATTENTE_LEGENDE_MS);
  };
  bt.addEventListener("click", async () => {
    bt.disabled = true;
    try {
      await ctx.api.envoyer(`${e.slug}:hoc`, "Écris la légende de ce reel pour Instagram, je suis en train de le programmer.");
      demandesLegende.set(e.slug, true);
      attendre();
    } catch (x) { annoncer(x.message, "erreur"); bt.disabled = false; }
  });
  if (demandesLegende.has(e.slug)) attendre();
  return zone;
}

// La ressource offerte par ce post : la liste des ressources du site (celle dont la légende cite le mot
// en premier), choisie par le client, jamais d'office. Une ressource qui ne peut pas être offerte est
// grisée, avec sa raison sous la liste ; une liste vide dit pourquoi. Puis le message exact du DM.
function champRessource(e, ressources, choixRessource, auChangement, ctx) {
  const legende = String(e.legende || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const cite = (r) => r.mot && new RegExp(`(^|[^A-Z0-9])${r.mot}([^A-Z0-9]|$)`).test(legende);
  const offrable = (r) => r.disponible !== false;
  const triees = [...ressources].sort((a, b) => (offrable(b) - offrable(a)) || (cite(b) - cite(a)) || a.titre.localeCompare(b.titre, "fr"));
  const choix = el("select", { class: "champ recap-ressource", "aria-label": `Ressource offerte avec « ${e.titre} »` },
    el("option", { value: "" }, "Aucune ressource"),
    ...triees.map((r) => el("option", { value: r.slug, selected: r.slug === e.ressource || null, disabled: !offrable(r) && r.slug !== e.ressource ? true : null },
      `${r.mot || "Sans mot"} : ${r.titre}${!offrable(r) ? " (indisponible)" : cite(r) ? " (dans ta légende)" : ""}`)));
  if (!triees.some((r) => r.slug === e.ressource) && e.ressource) {
    choix.append(el("option", { value: e.ressource, selected: true }, `${e.ressource_titre || "Ressource choisie"} (pas en ligne)`));
  }
  const grisees = triees.filter((r) => !offrable(r));
  const raisons = grisees.length ? el("ul", { class: "recap-ressource-raisons" },
    ...grisees.map((r) => el("li", {}, el("strong", {}, r.titre), ` : ${r.probleme || "elle ne peut pas être offerte pour l'instant."}`))) : null;
  const note = ctx.recap.ressources_note ? el("p", { class: "recap-ressource-note doux" }, ctx.recap.ressources_note) : null;
  const phrase = el("p", { class: "recap-mot" });
  const message = el("div", { class: "recap-dm" });
  let champsDm = [];
  const majPhrase = () => {
    const r = triees.find((x) => x.slug === choix.value && offrable(x));
    const motVu = r && r.slug === e.ressource && e.message_dm?.mot ? e.message_dm.mot : r?.mot;
    phrase.replaceChildren(...(r ? ["Ceux qui commentent ", el("strong", { class: "mot-com" }, motVu), " reçoivent : ", el("span", {}, r.titre),
      ...(r.slug === e.ressource && e.ressource_par_defaut ? [el("span", { class: "doux" }, ". C'est la ressource reliée à ce contenu.")] : [])]
      : [el("span", { class: "doux" }, triees.some(offrable) ? "Aucun mot : personne ne reçoit de message." : "Personne ne reçoit de message.")]));
    for (const c of champsDm) c.oublier();
    champsDm = [];
    // Le message exact du DM : celui vérifié au récapitulatif si c'est la ressource choisie, sinon celui de la liste.
    const dm = r && r.slug === e.ressource && e.message_dm ? e.message_dm : r && typeof r.message === "string" ? { mot: r.mot, message: r.message, bouton: r.bouton || "", a_valider: r.a_valider,
      ...(ctx.lienEnClair ? { ligne_lien: r.ligne_lien || null, max: r.message_max_texte || null } : {}),
      ...(ctx.reponsesModifiables && Array.isArray(r.reponses) ? { reponses: r.reponses } : {}) } : null;
    if (!dm) { message.replaceChildren(); message.hidden = true; ctx.maj(); return; }
    // Le mot de ce contenu (22/11/2026) : retouchable ici, pour ce post seulement ; la phrase au-dessus le suit.
    const motModifiable = Boolean(dm.mot_modifiable);
    const mo = motModifiable ? champTexte(e, ctx, "mot", dm.mot || "", { multi: false, label: "Mot à commenter sous ce post", ressource: r.slug,
      aChaqueFrappe: (v) => { const s = phrase.querySelector(".mot-com"); if (s) s.textContent = String(v).trim().toUpperCase() || dm.mot; ctx.majMot?.get(e.slug)?.(); } }) : null;
    const clair = ctx.lienEnClair;
    const m = champTexte(e, ctx, "message", dm.message, { label: `Message privé envoyé à ceux qui commentent ${dm.mot}`, ressource: r.slug,
      limite: clair && dm.max ? dm.max : undefined });
    const b = clair ? null : champTexte(e, ctx, "bouton", dm.bouton, { multi: false, label: "Texte du bouton du message", ressource: r.slug });
    const rep = ctx.reponsesModifiables && Array.isArray(dm.reponses)
      ? champTexte(e, ctx, "reponses", dm.reponses.join("\n"), { label: `Ta réponse sous le commentaire de ceux qui écrivent ${dm.mot}`, ressource: r.slug }) : null;
    champsDm = [m, ...(b ? [b] : []), ...(mo ? [mo] : []), ...(rep ? [rep] : [])];
    message.hidden = false;
    // replaceChildren écrirait « null » pour un morceau absent : seulement ceux qui existent.
    message.replaceChildren(...[
      mo ? el("label", { class: "recap-dm-bouton recap-dm-mot" }, el("span", {}, "Mot"), mo.champ) : null, mo ? mo.erreur : null,
      el("p", { class: "recap-dm-titre" }, "Le message privé qu'ils reçoivent"),
      m.champ, clair && dm.ligne_lien ? el("p", { class: "recap-dm-lien" }, dm.ligne_lien) : null, m.erreur,
      b ? el("label", { class: "recap-dm-bouton" }, el("span", {}, "Bouton"), b.champ) : null, b ? b.erreur : null,
      el("p", { class: "recap-dm-note" + (dm.a_valider ? " a-valider" : "") }, dm.a_valider
        ? "Ce message n'est pas encore validé : en cliquant pour poster (Programmer ou Publier maintenant), tu le valides tel qu'il est ici."
        : "Tu peux le retoucher ici : il est enregistré tel qu'il est affiché quand tu cliques pour poster."),
      el("p", { class: "recap-dm-aide doux" }, clair ? "[son prénom] est remplacé par le prénom de la personne qui commente. La ligne du lien finit toujours le message : elle ne se retouche pas." : "[son prénom] est remplacé par le prénom de la personne qui commente."),
      rep ? el("p", { class: "recap-dm-titre recap-reponses-titre" }, "Ta réponse sous leur commentaire") : null,
      rep ? rep.champ : null, rep ? rep.erreur : null,
      rep ? el("p", { class: "recap-dm-aide doux" }, "Une phrase par ligne, 6 au plus. Une est choisie au hasard à chaque commentaire, pour que ça ne fasse pas robot.") : null
    ].filter(Boolean));
    ctx.maj();
  };
  choix.addEventListener("change", () => {
    if ((choix.value || null) === (e.ressource || null)) choixRessource.delete(e.slug); else choixRessource.set(e.slug, choix.value);
    majPhrase(); auChangement();
  });
  majPhrase();
  return [el("dt", {}, "Ressource gratuite"), el("dd", { class: "recap-ressource-champ" }, choix, raisons, note, phrase, message)];
}

// Chez Romain (le serveur pose le mot, 22/11/2026) : la ressource reliée à ce contenu, son mot, son message et son
// bouton (ou, lien en clair, la ligne du lien et ses réponses sous le commentaire, 02/12/2026), retouchables ici. « Enregistrer le mot » les met en attente pour son serveur, qui les branche tout seul
// sur la vidéo qui annonce le mot ; rien ne part chez Instagram à ce clic. Une retouche pas encore enregistrée
// bloque le bouton pour poster : sinon c'est l'ancien mot qui partirait.
function champMotServeur(e, ctx) {
  const m = e.mot_serveur;
  const phrase = el("p", { class: "recap-mot" }, "Ceux qui commentent ", el("strong", { class: "mot-com" }, m.mot || "son mot"), " reçoivent : ",
    el("span", {}, m.ressource_titre || "la ressource"), ".");
  if (m.offert) {
    return [el("dt", {}, "Ressource gratuite"), el("dd", { class: "recap-ressource-champ" }, phrase,
      el("div", { class: "recap-dm" }, el("p", { class: "recap-dm-titre" }, "Le message privé qu'ils reçoivent"),
        el("p", { class: "recap-legende" }, (ctx.lienEnClair && m.message_final) || m.message || ""), m.bouton ? el("p", { class: "doux" }, `Bouton : ${m.bouton}`) : null,
        el("p", { class: "recap-dm-note" }, m.texte || "Ce mot est déjà branché sur ta vidéo : il ne se change plus ici.")))];
  }
  const cle = `${e.slug}:mot_serveur`;
  const pasEnregistre = el("p", { class: "recap-champ-erreur", role: "alert", hidden: true });
  const etat = el("p", { class: `recap-dm-note${m.etat === "en_attente" ? "" : " a-valider"}` }, m.texte || "");
  const enregistrer = el("button", { class: "bouton bouton-petit", type: "button" }, "Enregistrer le mot");
  const champs = [];
  const champ = (nom, initiale, { multi, label }) => {
    const n = multi
      ? el("textarea", { class: `champ recap-texte recap-texte-${nom}`, rows: String(Math.min(10, Math.max(2, String(initiale || "").split("\n").length + 1))), "aria-label": label, spellcheck: "true" }, initiale || "")
      : el("input", { type: "text", class: `champ recap-texte recap-texte-${nom}`, value: initiale || "", "aria-label": label });
    const err = el("p", { class: "recap-champ-erreur", role: "alert", hidden: true });
    const x = { nom, n, err, initiale: initiale || "", faux: null };
    n.addEventListener("input", () => majTout());
    champs.push(x);
    return x;
  };
  const mot = champ("mot", m.mot, { multi: false, label: `Mot à commenter sous « ${e.titre} »` });
  const message = champ("message", m.message, { multi: true, label: "Message privé envoyé à ceux qui commentent le mot" });
  // Lien en clair (02/12/2026) : pas de bouton, la ligne du lien finit le message ; la place du texte vient de l'outil.
  const clair = ctx.lienEnClair;
  const bouton = clair ? null : champ("bouton", m.bouton, { multi: false, label: "Texte du bouton du message" });
  const reponses = ctx.reponsesModifiables && Array.isArray(m.reponses)
    ? champ("reponses", m.reponses.join("\n"), { multi: true, label: `Ta réponse sous le commentaire de ceux qui écrivent ${m.mot || "le mot"}` }) : null;
  const limites = clair && m.max ? { ...ctx.limites, message: m.max } : ctx.limites;
  function majTout() {
    for (const x of champs) {
      x.faux = erreurTexte(x.nom, x.n.value, limites);
      x.err.textContent = x.faux || ""; x.err.hidden = !x.faux; x.n.classList.toggle("faux", Boolean(x.faux));
    }
    const s = phrase.querySelector(".mot-com");
    if (s) s.textContent = mot.n.value.trim().toUpperCase() || m.mot || "son mot";
    const retouche = champs.some((x) => x.n.value !== x.initiale);
    const faux = champs.some((x) => x.faux);
    const aEnregistrer = retouche || m.etat !== "en_attente";
    enregistrer.disabled = faux || !aEnregistrer || (m.bloquants || []).length > 0;
    // Une retouche pas enregistrée : le bouton pour poster attend (sinon c'est l'ancien mot qui partirait).
    // Un seul message à la fois (22/11/2026) : la retouche pas enregistrée remplace l'état du mot.
    if (retouche) { ctx.erreurs.set(cle, "Enregistre d'abord le mot."); pasEnregistre.textContent = "Enregistre le mot avant de poster : sinon c'est l'ancien qui partirait."; pasEnregistre.hidden = false; etat.hidden = true; }
    else { ctx.erreurs.delete(cle); pasEnregistre.hidden = true; etat.hidden = !etat.textContent; }
    ctx.maj();
  }
  enregistrer.addEventListener("click", async () => {
    enregistrer.disabled = true; enregistrer.textContent = "J'enregistre";
    try {
      await ctx.api.relierRessource(e.slug, m.ressource, { mot: mot.n.value.trim().toUpperCase(), message: message.n.value,
        ...(bouton ? { bouton: bouton.n.value } : {}), ...(reponses ? { reponses: reponses.n.value } : {}), empreinte: m.empreinte });
      ctx.erreurs.delete(cle);
      annoncer("C'est enregistré : ce mot attend ta vidéo qui l'annonce, avec ce message. Je revérifie.");
      ctx.reverifier?.();
    } catch (err) { annoncer(err.message, "erreur"); enregistrer.textContent = "Enregistrer le mot"; majTout(); }
  });
  majTout();
  return [el("dt", {}, "Ressource gratuite"), el("dd", { class: "recap-ressource-champ" }, phrase,
    el("div", { class: "recap-dm" },
      el("label", { class: "recap-dm-bouton recap-dm-mot" }, el("span", {}, "Mot"), mot.n), mot.err,
      el("p", { class: "recap-dm-titre" }, "Le message privé qu'ils reçoivent"),
      message.n, clair && m.ligne_lien ? el("p", { class: "recap-dm-lien" }, m.ligne_lien) : null, message.err,
      bouton ? el("label", { class: "recap-dm-bouton" }, el("span", {}, "Bouton"), bouton.n) : null, bouton ? bouton.err : null,
      clair ? el("p", { class: "recap-dm-aide doux" }, "[son prénom] est remplacé par le prénom de la personne qui commente. La ligne du lien finit toujours le message : elle ne se retouche pas.") : null,
      reponses ? el("p", { class: "recap-dm-titre recap-reponses-titre" }, "Ta réponse sous leur commentaire") : null,
      reponses ? reponses.n : null, reponses ? reponses.err : null,
      reponses ? el("p", { class: "recap-dm-aide doux" }, "Une phrase par ligne, 6 au plus. Une est choisie au hasard à chaque commentaire, pour que ça ne fasse pas robot.") : null,
      (m.bloquants || []).length ? el("ul", { class: "recap-ressource-raisons" }, ...m.bloquants.map((x) => el("li", {}, x))) : null,
      etat, pasEnregistre,
      el("p", { class: "recap-dm-aide doux" }, clair ? "Le mot se branche tout seul sur ta vidéo qui l'annonce, d'où que tu la postes."
        : "[son prénom] est remplacé par le prénom de la personne qui commente. Le mot se branche tout seul sur ta vidéo qui l'annonce, d'où que tu la postes."),
      el("div", { class: "programmer-ligne" }, enregistrer)))];
}

// Un bouton qui fait une action une fois, au clic, puis se remplace par la phrase du résultat.
function boutonUneFois(texte, enCours, action) {
  const b = el("button", { class: "bouton bouton-petit", type: "button" }, texte);
  b.addEventListener("click", async () => {
    b.disabled = true; b.textContent = enCours;
    try { const x = await action(); b.replaceWith(el("p", {}, x.message)); }
    catch (err) { annoncer(err.message, "erreur"); b.disabled = false; b.textContent = texte; }
  });
  return b;
}

// Les liens d'un post, un par plateforme (lot 13).
export function liensPlateformes(plateformes) {
  const avec = (plateformes || []).filter((x) => x.lien);
  if (!avec.length) return null;
  return el("div", { class: "rp-liens" }, ...avec.map((x) => el("a", { class: "bouton bouton-petit", href: x.lien, target: "_blank", rel: "noopener",
    html: `${icone("lien")}<span>Voir sur ${NOMS[x.plateforme] || x.plateforme}</span>` })));
}

// Un résultat du clic : sa phrase, ce qui partirait (simulation), et ses boutons (réessayer sur une plateforme, brancher le
// mot, reposer la miniature, annuler le test). L'alerte d'un envoi en arrière-plan (« Poster » de Yoan) le montre aussi.
// e : l'élément envoyé ({ quand }) ; titre : celui du contenu.
export function itemResultat(studio, r, e, titre) {
  const bon = /programm|publi|simulation/i.test(r.statut || "");
  // Le post est parti, pas la règle du mot : un bouton pour la brancher, une fois.
  const brancher = r.poser_mot ? boutonUneFois("Brancher le mot", "Je branche le mot", () => studio.api.poserMot(r.poser_mot.slug, r.poser_mot.ressource))
    // Versions d'essai parties sans toutes leurs règles (26/12/2026) : le mot posé sur chaque post déjà programmé.
    : r.relier_posts ? boutonUneFois("Brancher le mot", "Je branche le mot", () => studio.api.relierPosts(r.relier_posts.slug, r.relier_posts.ressource)) : null;
  // Une plateforme a refusé, l'autre est partie : renvoyer seulement celle-là, au clic.
  // YouTube : la vidéo est partie, sa miniature refusée : la reposer seule, au clic, une fois la chaîne vérifiée.
  const miniature = r.miniature ? boutonUneFois("Reposer la miniature", "Je repose la miniature", () => studio.api.reposerMiniature(r.miniature.slug)) : null;
  const reessayer = r.reessayer ? boutonUneFois(`Réessayer sur ${NOMS[r.reessayer.plateforme]}`, `Je renvoie sur ${NOMS[r.reessayer.plateforme]}`,
    () => studio.api.reessayer(r.reessayer.slug, r.reessayer.plateforme)) : null;
  // Simulation : les textes exacts qui partiraient (lus dans les requêtes préparées, retouches comprises).
  const v = r.envoi;
  const envoi = v ? el("dl", { class: "recap-envoi" },
    ...(v.plateformes?.length ? [el("dt", {}, "Où ça partirait"), el("dd", {}, ou(v.plateformes))] : []),
    ...(typeof v.legende === "string" ? [el("dt", {}, "Légende Instagram qui partirait"), el("dd", {}, v.legende)] : []),
    ...(typeof v.legende_tiktok === "string" ? [el("dt", {}, "Légende TikTok qui partirait"), el("dd", {}, v.legende_tiktok)] : []),
    ...(v.youtube ? [el("dt", {}, "Titre qui partirait"), el("dd", {}, v.youtube.titre || ""),
      el("dt", {}, "Description qui partirait"), el("dd", { class: "recap-envoi-long" }, v.youtube.description || ""),
      el("dt", {}, "Visible par"), el("dd", {}, (VISIBILITES.find(([x]) => x === v.youtube.visibilite) || [null, "Tout le monde"])[1]),
      el("dt", {}, "Miniature"), el("dd", {}, v.youtube.miniature ? "La tienne" : "Aucune : YouTube prend une image de la vidéo")] : []),
    ...(v.tiktok ? [el("dt", {}, "Sur TikTok"), el("dd", {}, [
      v.tiktok.public ? "visible par tout le monde" : null,
      v.tiktok.commentaires ? "commentaires ouverts" : "commentaires fermés",
      v.tiktok.duo === undefined ? null : v.tiktok.duo ? "duos ouverts" : "duos fermés",
      v.tiktok.collage === undefined ? null : v.tiktok.collage ? "collages ouverts" : "collages fermés",
      v.tiktok.consentement ? "ton accord donné par ton clic" : null].filter(Boolean).join(", "))] : []),
    ...(v.reel_essai ? [el("dt", {}, "Reel d'essai"), el("dd", {}, v.reel_essai === "SS_PERFORMANCE"
      ? "Oui : montré seulement aux gens qui ne te suivent pas, passé en reel normal tout seul s'il marche."
      : "Oui : montré seulement aux gens qui ne te suivent pas, passé en reel normal par toi depuis Instagram.")] : []),
    ...(v.son ? [el("dt", {}, "Son sur Instagram"), el("dd", {}, `${v.son.titre ? `« ${v.son.titre} »` : "Le son choisi"} : son à ${v.son.son_volume}, ta voix à ${v.son.voix_volume}`)] : []),
    ...(typeof v.message === "string" ? [
      el("dt", {}, `Message à ceux qui commentent ${v.mot || ""}`.trim()), el("dd", {}, v.message),
      ...(v.bouton ? [el("dt", {}, "Bouton"), el("dd", {}, v.bouton)] : [])] : []),
    ...(Array.isArray(v.reponses) && v.reponses.length ? [el("dt", {}, "Réponse sous leur commentaire (une au hasard)"),
      // Pas de liste ici : les « li » des résultats ont leur propre cadre (.recap-resultats li).
      el("dd", {}, el("div", { class: "recap-reponses" }, ...v.reponses.map((x) => el("p", {}, x))))] : [])) : null;
  const partiel = r.statut === "partiel" || r.statut === "miniature_non_posee";
  // Test d'accroches parti à moitié (moins d'essais que le minimum) : l'annuler, au clic.
  const annulerTest = r.annuler ? boutonUneFois("Annuler le reel d'essai", "J'annule le reel d'essai", () => studio.api.essaisAnnuler(r.annuler.slug)) : null;
  return el("li", { class: partiel ? "partiel" : bon ? "ok" : "ko" }, el("span", { html: icone(bon && !partiel ? "coche" : "attention") }),
    el("div", {}, el("strong", {}, titre), el("p", {}, r.message || (bon && e ? `Part ${quandLisible(e.quand)}.` : "Pas programmé.")),
      envoi, envoiEssais(r), liensPlateformes(r.plateformes), reessayer, miniature, brancher, annulerTest));
}

function resultats(studio, conteneur, res, els, fermer) {
  const titre = (s) => els.find((e) => e.slug === s)?.titre || "Un contenu";
  const toutDeSuite = els.every((e) => e.quand === "maintenant");
  conteneur.replaceChildren(el("div", { class: "recap" },
    el("ul", { class: "recap-resultats" }, ...res.map((r) => itemResultat(studio, r, els.find((x) => x.slug === r.slug), titre(r.slug)))),
    toutDeSuite ? null : el("p", { class: "recap-note" }, "Tu peux fermer ton Mac : tout part à l'heure prévue."),
    fermer ? el("div", { class: "recap-boutons" }, (() => { const b = el("button", { class: "bouton", type: "button" }, "Revenir aux contenus prêts"); b.addEventListener("click", () => fermer()); return b; })()) : null));
}
