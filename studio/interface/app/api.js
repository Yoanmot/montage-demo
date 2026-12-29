// Le lien avec le serveur du studio (contrat, section 10).
// Même interface que la maquette (maquette.js) : l'appli ne sait pas laquelle elle utilise.
import { previens } from "./outils.js";

const MESSAGE_RESEAU = "Le studio ne répond pas. Il redémarre peut-être : réessaie dans un instant.";

export class ErreurStudio extends Error {
  constructor(code, message, statut) { super(message); this.code = code; this.statut = statut; }
}

async function appel(methode, route, corps) {
  let rep;
  try {
    rep = await fetch(route, {
      method: methode,
      credentials: "same-origin",
      headers: corps !== undefined ? { "Content-Type": "application/json" } : {},
      body: corps !== undefined ? JSON.stringify(corps) : undefined,
    });
  } catch {
    throw new ErreurStudio("RESEAU", MESSAGE_RESEAU, 0);
  }
  let donnees = null;
  const texte = await rep.text();
  if (texte) { try { donnees = JSON.parse(texte); } catch { donnees = null; } }
  if (rep.status === 401) window.dispatchEvent(new CustomEvent("studio-deconnecte"));
  if (!rep.ok) {
    const code = donnees?.erreur || (rep.status === 401 ? "NON_CONNECTE" : "ERREUR");
    const message = donnees?.message || (rep.status === 401
      ? "Rouvre le studio depuis son icône."
      : `Ça n'a pas marché. Réessaie, et si ça recommence, ${previens()}.`);
    const e = new ErreurStudio(code, message, rep.status);
    e.donnees = donnees;
    throw e;
  }
  return donnees ?? {};
}

const enc = encodeURIComponent;

export function creerApiServeur() {
  return {
    maquette: false,
    etat: () => appel("GET", "/api/etat"),
    carte: (slug) => appel("GET", `/api/cartes/${enc(slug)}`),
    garder: (id, jour) => appel("POST", `/api/propositions/${enc(id)}/garder`, jour ? { jour } : {}),
    refuser: (id, raison) => appel("POST", `/api/propositions/${enc(id)}/supprimer`, raison ? { raison } : {}),
    supprimer: (id, raison) => appel("POST", `/api/propositions/${enc(id)}/supprimer`, raison ? { raison } : {}),
    mettreDeCote: (id) => appel("POST", `/api/propositions/${enc(id)}/mettre-de-cote`, {}),
    reprendre: (id) => appel("POST", `/api/propositions/${enc(id)}/reprendre`, {}),
    // Le dossier « Déclinaisons » déroulé : ces propositions sont vues (la pastille s'éteint).
    declinaisonsVues: (ids) => appel("POST", "/api/declinaisons/vues", { ids }),
    // L'étiquette d'un contenu ou d'une idée (studio de Yoan, 13/12) : cle = slug ou « p:<id> », vide = retirée.
    etiquette: (cle, etiquette) => appel("POST", "/api/etiquette", { cle, etiquette }),
    accroche: (slug, n, empreinte) => appel("POST", `/api/cartes/${enc(slug)}/accroche`, { n, empreinte }),
    cocherPlan: (id, cle, coche) => appel("POST", `/api/tournages/${enc(id)}/cocher`, { cle, coche }),
    sauterPrise: (id, n, sautee, meme = null) => appel("POST", `/api/tournages/${enc(id)}/sauter`, { n, sautee, ...(meme != null ? { meme } : {}) }),
    validerTournage: (id) => appel("POST", `/api/tournages/${enc(id)}/valider`, {}),
    ouvrirLien: (url) => appel("POST", "/api/lien", { url }),
    // La miniature d'une vidéo YouTube (11/12/2026).
    miniatureVersion: (slug, version) => appel("POST", `/api/cartes/${enc(slug)}/miniature/version`, { version }),
    miniatureBlender: (slug) => appel("POST", `/api/cartes/${enc(slug)}/miniature/blender`, {}),
    miniatureRendre: (slug) => appel("POST", `/api/cartes/${enc(slug)}/miniature/rendre`, {}),
    valider: (slug) => appel("POST", `/api/cartes/${enc(slug)}/valider`, {}),
    jour: (slug, jour) => appel("POST", `/api/cartes/${enc(slug)}/jour`, { jour: jour || null }),
    abandonner: (slug, raison) => appel("POST", `/api/cartes/${enc(slug)}/abandonner`, raison ? { raison } : {}),
    reprendreContenu: (slug) => appel("POST", `/api/cartes/${enc(slug)}/reprendre`, {}),
    lancer: (type, slugs) => appel("POST", "/api/actions", { type, slugs }),
    arreterAction: (id) => appel("POST", `/api/actions/${enc(id)}/arreter`, {}),
    chat: (chatId) => appel("GET", `/api/chats/${enc(chatId)}`),
    envoyer: (chatId, texte, joints = []) => appel("POST", `/api/chats/${enc(chatId)}/messages`, { texte, ...(joints.length ? { joints } : {}) }),
    envoyerJoint,
    retirerJoint: (chatId, id) => appel("POST", `/api/chats/${enc(chatId)}/joints/${enc(id)}/retirer`, {}),
    urlJoint: (chatId, fichier) => `/api/chats/${enc(chatId)}/joints/${enc(fichier)}`,
    arreterChat: (chatId) => appel("POST", `/api/chats/${enc(chatId)}/arreter`, {}),
    nouvelleConversation: (chatId) => appel("POST", `/api/chats/${enc(chatId)}/nouvelle`, {}),
    relancerAction: (id) => appel("POST", `/api/actions/${enc(id)}/relancer`, {}),
    effacerAction: (id) => appel("POST", `/api/actions/${enc(id)}/effacer`, {}),
    archiver: () => appel("POST", "/api/archiver", {}),
    tournage: (id) => appel("GET", `/api/tournages/${enc(id)}`),
    receptionPlan: (id) => appel("GET", `/api/tournages/${enc(id)}/reception`),
    ouvrirNotes: (id, n, ecran) => appel("POST", `/api/tournages/${enc(id)}/notes`, { n, ...ecran }),
    ouvrirMindmap: (id, n, ecran) => appel("POST", `/api/tournages/${enc(id)}/mindmap`, { n, ...ecran }),
    ecranTournage: (id, n, ecran) => appel("POST", `/api/tournages/${enc(id)}/ecran-tournage`, { n, ...ecran }),
    brief: (slug, corps) => appel("POST", `/api/cartes/${enc(slug)}/brief`, corps),
    retirerRush: (slug, id) => appel("POST", `/api/cartes/${enc(slug)}/rushs/retirer`, { id }),
    changerType: (slug, id, type) => appel("POST", `/api/cartes/${enc(slug)}/rushs/type`, { id, type }),
    envoyerFichier,
    noteApercu: (slug, note) => appel("POST", `/api/cartes/${enc(slug)}/apercu/notes`, note),
    garderVideo: (slug) => appel("POST", `/api/cartes/${enc(slug)}/apercu/garder`, {}),
    fabriquer: (slug) => appel("POST", `/api/cartes/${enc(slug)}/apercu/fabriquer`, {}),
    // version (« v2 », « n1 »...) : une seule version d'un reel à versions (test d'accroches, 22/12/2026).
    telecharger: (slug, version = null) => appel("POST", `/api/cartes/${enc(slug)}/telecharger`, version ? { version } : {}),
    // Une slide (n, à partir de 1) ou toutes dans un zip (n absent) : déposées dans Téléchargements.
    telechargerSlides: (slug, n = null) => appel("POST", `/api/cartes/${enc(slug)}/slides/telecharger`, n ? { slide: n } : {}),
    placer: (fichier, slug, type, arrivee = false) => appel("POST", "/api/rangement/placer", { fichier, slug, type, ...(arrivee ? { arrivee: true } : {}) }),
    relancerRangement: () => appel("POST", "/api/rangement/relancer", {}),
    recap: (elements) => appel("POST", "/api/publication/recap", { elements }),
    // fond : la programmation part en arrière-plan (« Poster » de Yoan, 22/12/2026) ; la réponse revient tout de suite.
    confirmer: (recap_id, textes, quands, plateformes, tiktok, sons, youtube, tests, { fond = false } = {}) => appel("POST", "/api/publication/confirmer", { recap_id, ...(textes ? { textes } : {}), ...(quands ? { quands } : {}),
      ...(plateformes ? { plateformes } : {}), ...(tiktok ? { tiktok } : {}), ...(sons && Object.keys(sons).length ? { sons } : {}),
      ...(youtube && Object.keys(youtube).length ? { youtube } : {}), ...(tests && Object.keys(tests).length ? { tests } : {}), ...(fond ? { fond: true } : {}) }),
    envoiVu: (id, slug) => appel("POST", "/api/publication/envoi/vu", { id, slug }),
    // Le test d'accroches (studio de Yoan, 19/12) : routes des lots C (versions) et D (essais), contrat test-accroches.
    versionsVue: (slug, vue) => appel("POST", `/api/cartes/${enc(slug)}/apercu/vue`, vue),
    versionsFabriquer: (slug) => appel("POST", `/api/cartes/${enc(slug)}/versions/fabriquer`, {}),
    essaisVue: (slug, version) => appel("POST", `/api/cartes/${enc(slug)}/essais/vue`, { version }),
    essaisAnnuler: (slug) => appel("POST", `/api/cartes/${enc(slug)}/essais/annuler`, {}),
    // « Voir les résultats maintenant » / « Relire les chiffres » (24/12/2026).
    essaisResultats: (slug) => appel("POST", `/api/cartes/${enc(slug)}/essais/resultats`, {}),
    // Les sons d'Instagram (client « choix_son ») : tendances (sans mot) ou recherche, un son par son identifiant.
    sons: (q = "") => appel("GET", `/api/sons${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    son: (id) => appel("GET", `/api/sons/${enc(id)}`),
    extraitSon: (id) => `/api/sons/${enc(id)}/extrait`,
    changerProgrammation: (changements) => appel("POST", "/api/publication/changer", { changements }),
    confirmerChangements: (id) => appel("POST", "/api/publication/changements/confirmer", { id }),
    refuserChangements: (id) => appel("POST", "/api/publication/changements/refuser", { id }),
    reessayer: (slug, plateforme) => appel("POST", "/api/publication/reessayer", { slug, plateforme }),
    // Posté depuis l'appli Instagram (29/12/2026) : « Je l'ai déjà posté » (post : celui choisi à « C'est lequel ? »).
    dejaPoste: (slug, post = null) => appel("POST", "/api/publication/deja-poste", post ? { slug, post } : { slug }),
    annulerDejaPoste: (slug) => appel("POST", "/api/publication/deja-poste/annuler", { slug }),
    reposerMiniature: (slug) => appel("POST", "/api/publication/miniature", { slug }),
    poserMot: (slug, ressource) => appel("POST", "/api/publication/poser-mot", { slug, ressource }),
    relierPosts: (slug, ressource) => appel("POST", "/api/publication/relier-posts", { slug, ressource }),
    ressources: () => appel("GET", "/api/ressources"),
    // Les filtres de la page « Poster » en calendrier, écrits par le serveur (relus avec l'état du studio).
    posterFiltres: (filtres) => appel("POST", "/api/poster/filtres", { filtres }),
    // Paramètres : les comptes suivis par la veille (contrat, section 19).
    comptesVeille: () => appel("GET", "/api/parametres/comptes"),
    ajouterCompteVeille: (compte) => appel("POST", "/api/parametres/comptes", { compte }),
    retirerCompteVeille: (compte) => appel("POST", "/api/parametres/comptes/retirer", { compte }),
    oublierVerification: (id) => appel("POST", "/api/parametres/comptes/oublier", { id }),
    supprimerRessource: (slug) => appel("POST", `/api/ressources/${enc(slug)}/supprimer`, {}),
    relierRessource: (contenu, ressource, textes = {}) => appel("POST", "/api/ressources/relier", { contenu, ressource, ...textes }),
    delierRessource: (contenu) => appel("POST", "/api/ressources/delier", { contenu }),
    // La Galerie (lot 15).
    galerie: (pour = null) => appel("GET", `/api/galerie${pour ? `?pour=${enc(pour)}` : ""}`),
    ficheGalerie: (id) => appel("GET", `/api/galerie/${enc(id)}`),
    decrireGalerie: (id, description) => appel("POST", `/api/galerie/${enc(id)}/description`, { description }),
    redecrireGalerie: (id) => appel("POST", `/api/galerie/${enc(id)}/redecrire`, {}),
    supprimerGalerie: (id) => appel("POST", `/api/galerie/${enc(id)}/supprimer`, {}),
    reglerSon: (id, corps) => appel("POST", `/api/galerie/${enc(id)}/son`, corps),
    // Galerie d'abord (studio de Yoan) : le type d'une vidéo, le choix des fichiers d'une vidéo, la fin de montage.
    typeGalerie: (id, type) => appel("POST", `/api/galerie/${enc(id)}/type`, { type }),
    choisirGalerie: (slug, ids) => appel("POST", `/api/cartes/${enc(slug)}/galerie/choisir`, { ids }),
    // Pendant le montage, depuis le chat du monteur (06/12) : les plans cochés et où les mettre (facultatif).
    ajouterAuMontage: (slug, ids, note = "") => appel("POST", `/api/cartes/${enc(slug)}/galerie/au-montage`, { ids, ...(note ? { note } : {}) }),
    finMontage: (slug, choix) => appel("POST", `/api/cartes/${enc(slug)}/fin-montage`, { choix }),
    versGalerie: (fichier) => appel("POST", "/api/galerie/a-ranger", { fichier }),
    poserGalerie: (slug, id, slide = null) => appel("POST", `/api/cartes/${enc(slug)}/galerie/poser`, { id, ...(slide ? { slide } : {}) }),
    retirerGalerie: (slug, id, slide = null) => appel("POST", `/api/cartes/${enc(slug)}/galerie/retirer`, { id, ...(slide ? { slide } : {}) }),
    choixPlan: (slug, n, corps) => appel("POST", `/api/cartes/${enc(slug)}/plans/${enc(String(n))}`, corps),
    retirerPlan: (slug, n, corps) => appel("POST", `/api/cartes/${enc(slug)}/plans/${enc(String(n))}/retirer`, corps),
    envoyerGalerie,
    // La Galerie en ligne (studio de Yoan, réglage « stockage », contrat 18.2 ter) : récupérer des fichiers sur le Mac,
    // effacer ce que le ménage propose (après son clic), le code d'envoi du raccourci (copié, jamais affiché).
    rapatrierGalerie: (ids) => appel("POST", "/api/galerie/rapatrier", { ids }),
    menageGalerie: (ids) => appel("POST", "/api/galerie/menage", { ids }),
    codeEnvoi: () => appel("GET", "/api/stockage/code"),
    stats: () => appel("GET", "/api/stats"),
    actualiserStats: () => appel("POST", "/api/stats/actualiser", {}),
    ecouter: ecouterServeur,
  };
}

// « Ajouter une vidéo » (vue Montage) : d'abord les contrôles du studio sans rien envoyer (réponse claire avant de
// lancer plusieurs Go), puis le fichier tel quel, en flux, avec sa progression. Renvoie { fin, arreter }.
function envoyerFichier(slug, fichier, type, onProgres = () => {}) {
  let xhr = null; let arrete = false;
  const route = (q) => `/api/cartes/${enc(slug)}/rushs/envoyer?${new URLSearchParams({ nom: fichier.name, type, ...q })}`;
  const fin = (async () => {
    await appel("POST", route({ verifier: "1", taille: String(fichier.size) }));
    if (arrete) throw new ErreurStudio("ARRETE", "Envoi arrêté.", 0);
    return new Promise((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open("POST", route({}));
      xhr.withCredentials = true;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgres(Math.min(100, Math.floor((e.loaded / e.total) * 100))); };
      xhr.onabort = () => reject(new ErreurStudio("ARRETE", "Envoi arrêté.", 0));
      xhr.onerror = () => reject(new ErreurStudio("RESEAU", MESSAGE_RESEAU, 0));
      xhr.onload = () => {
        let d = null; try { d = JSON.parse(xhr.responseText); } catch { d = null; }
        if (xhr.status === 401) window.dispatchEvent(new CustomEvent("studio-deconnecte"));
        if (xhr.status >= 200 && xhr.status < 300) return resolve(d || {});
        reject(new ErreurStudio(d?.erreur || "ERREUR", d?.message || `Ça n'a pas marché. Réessaie, et si ça recommence, ${previens()}.`, xhr.status));
      };
      xhr.send(fichier);
    });
  })();
  return { fin, arreter: () => { arrete = true; xhr?.abort(); } };
}

// Un fichier du Mac vers la Galerie (lot 15) : mêmes contrôles d'abord, puis le fichier en flux, avec sa progression.
function envoyerGalerie(fichier, { slug = null, slide = null, tournage = null } = {}, onProgres = () => {}) {
  let xhr = null; let arrete = false;
  const route = (q) => `/api/galerie/envoyer?${new URLSearchParams({ nom: fichier.name, ...(slug ? { slug } : {}), ...(slide ? { slide: String(slide) } : {}), ...(tournage ? { tournage } : {}), ...q })}`;
  const fin = (async () => {
    await appel("POST", route({ verifier: "1", taille: String(fichier.size) }));
    if (arrete) throw new ErreurStudio("ARRETE", "Envoi arrêté.", 0);
    return new Promise((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open("POST", route({}));
      xhr.withCredentials = true;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgres(Math.min(100, Math.floor((e.loaded / e.total) * 100))); };
      xhr.onabort = () => reject(new ErreurStudio("ARRETE", "Envoi arrêté.", 0));
      xhr.onerror = () => reject(new ErreurStudio("RESEAU", MESSAGE_RESEAU, 0));
      xhr.onload = () => {
        let d = null; try { d = JSON.parse(xhr.responseText); } catch { d = null; }
        if (xhr.status === 401) window.dispatchEvent(new CustomEvent("studio-deconnecte"));
        if (xhr.status >= 200 && xhr.status < 300) return resolve(d || {});
        reject(new ErreurStudio(d?.erreur || "ERREUR", d?.message || `Ça n'a pas marché. Réessaie, et si ça recommence, ${previens()}.`, xhr.status));
      };
      xhr.send(fichier);
    });
  })();
  return { fin, arreter: () => { arrete = true; xhr?.abort(); } };
}

// Un fichier joint à un message du chat (22/11) : mêmes contrôles d'abord, puis le fichier en flux, avec sa progression.
// Rend { fin, arreter } ; fin donne { id, nom, genre }, l'identifiant à joindre au message.
function envoyerJoint(chatId, fichier, onProgres = () => {}) {
  let xhr = null; let arrete = false;
  const route = (q) => `/api/chats/${enc(chatId)}/joints?${new URLSearchParams({ nom: fichier.name, ...q })}`;
  const fin = (async () => {
    await appel("POST", route({ verifier: "1", taille: String(fichier.size) }));
    if (arrete) throw new ErreurStudio("ARRETE", "Envoi arrêté.", 0);
    return new Promise((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open("POST", route({}));
      xhr.withCredentials = true;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgres(Math.min(100, Math.floor((e.loaded / e.total) * 100))); };
      xhr.onabort = () => reject(new ErreurStudio("ARRETE", "Envoi arrêté.", 0));
      xhr.onerror = () => reject(new ErreurStudio("RESEAU", MESSAGE_RESEAU, 0));
      xhr.onload = () => {
        let d = null; try { d = JSON.parse(xhr.responseText); } catch { d = null; }
        if (xhr.status === 401) window.dispatchEvent(new CustomEvent("studio-deconnecte"));
        if (xhr.status >= 200 && xhr.status < 300) return resolve(d || {});
        reject(new ErreurStudio(d?.erreur || "ERREUR", d?.message || `Ça n'a pas marché. Réessaie, et si ça recommence, ${previens()}.`, xhr.status));
      };
      xhr.send(fichier);
    });
  })();
  return { fin, arreter: () => { arrete = true; xhr?.abort(); } };
}

// Flux d'événements : reconnexion automatique avec attente croissante.
// À chaque reconnexion, l'appli recharge l'état complet (onConnexion("ok")) pour ne rien rater.
function ecouterServeur({ onEvenement, onConnexion }) {
  const TYPES = ["carte", "carte_retiree", "chat", "chat_reinitialise", "file", "alertes", "a_ranger", "sync", "stats", "tournages", "changements", "galerie", "conso", "comptes", "versions", "test_accroches", "ping"];
  let source = null; let attente = 1000; let minuteur = null; let ferme = false; let dernierSignal = Date.now();
  let veille = null;

  const ouvrir = () => {
    if (ferme) return;
    source = new EventSource("/api/evenements", { withCredentials: true });
    source.onopen = () => { attente = 1000; dernierSignal = Date.now(); onConnexion("ok"); };
    source.onerror = () => {
      onConnexion("coupe");
      if (source.readyState === EventSource.CLOSED) relancer();
    };
    for (const t of TYPES) {
      source.addEventListener(t, (e) => {
        dernierSignal = Date.now();
        if (t === "ping") return;
        let d = null; try { d = JSON.parse(e.data); } catch { return; }
        onEvenement(t, d);
      });
    }
  };
  const relancer = () => {
    try { source?.close(); } catch {}
    clearTimeout(minuteur);
    minuteur = setTimeout(ouvrir, attente);
    attente = Math.min(attente * 2, 15000);
  };
  // Le serveur envoie un ping toutes les 20 s : sans signal depuis 50 s, on rouvre.
  veille = setInterval(() => { if (Date.now() - dernierSignal > 50000) { dernierSignal = Date.now(); onConnexion("coupe"); relancer(); } }, 10000);
  ouvrir();
  return () => { ferme = true; clearInterval(veille); clearTimeout(minuteur); try { source?.close(); } catch {} };
}
