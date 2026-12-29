// Branchement de la publication (lot 5, studio/publication/publication.mjs) sur le serveur :
// le serveur ne réécrit rien de la publication, il passe la config, les cartes et suit chaque
// confirmation dans la file. Erreurs du lot 5 -> réponses JSON du contrat (section 10).
import * as pub from "../publication/publication.mjs";
import * as chg from "../publication/changements.mjs";
import * as appli from "../publication/appli.mjs";
import { construireCartes } from "./lecture.mjs";
import { ErreurStudio, MESSAGE_GENERIQUE } from "./depot-outils.mjs";
import { motParLeStudio, motParLeServeur } from "./ressources.mjs";
import { SonsInstagram, choixSonActif, ErreurSon } from "../publication/sons-instagram.mjs";
import { placements } from "./envois.mjs";

const STATUT_HTTP = { RESSOURCES_ABSENTES: 404, RIEN_A_POSER: 400, RIEN_A_REESSAYER: 400, PAS_DE_POST: 409, REFUS: 409, ARRET: 409, REESSAI_IMPOSSIBLE: 409, RIEN_A_PUBLIER: 409, DATE_ILLISIBLE: 400, RECAP_INCONNU: 409, RECAP_EXPIRE: 409, RECAP_DEJA_UTILISE: 409 };

// Le lot 5 lit la config sous sa forme de fichier (depot_hoc, depot_mac, media...) : on lui donne
// les chemins déjà développés.
export function configBrute(config) {
  return {
    ...config.brut,
    depot_hoc: config.depot,
    depot_mac: config.depotMac,
    media: config.media,
    carrousels: config.carrousels,
    skills: config.skills,
    // Le client (compte Zernio du garde-fou d'écriture) : jamais écrit dans un fichier.
    client: config.client,
    // Ressources gratuites dont le studio pose le mot : choix de la ressource au récapitulatif (--ressource).
    // Chez un client dont le serveur pose le mot (Romain), rien : ni liste, ni --ressource, ni règle depuis le Mac.
    ressources: motParLeStudio(config),
    publication: { ...(config.brut.publication || {}), simulation: config.simulation },
  };
}

function traduireErreur(e) {
  if (e instanceof ErreurStudio) return e;
  if (e instanceof pub.ErreurPublication) return new ErreurStudio(e.code, e.message, STATUT_HTTP[e.code] || 409);
  return new ErreurStudio("ERREUR", MESSAGE_GENERIQUE, 500);
}

export class Publication {
  constructor({ config, file, synchro, journal = () => {}, etatLocal = () => ({}), ressources = null }) {
    this.ressources = ressources;
    this.config = config;
    this.file = file;
    this.synchro = synchro;
    this.journal = journal;
    this.etatLocal = etatLocal;
  }

  // zernio.py tourne dans la copie des scripts du Mac (depot_mac), alignée sur le dépôt en ligne :
  // DEPOT est poussé avant (une validation restée hors ligne), et tiré après (registre).
  async pousser() {
    try { await this.synchro?.pousser(); } catch { /* hors ligne : on vérifie avec ce qu'on a */ }
  }

  async tirer() {
    try { await this.synchro?.tirer(); } catch { /* hors ligne */ }
  }

  // La liste des ressources du récapitulatif (offrables ou non, avec la raison) et la phrase qui dit
  // pourquoi elle est vide. Jamais une liste vide sans explication.
  async choixRessources() {
    if (!configBrute(this.config).ressources || !this.ressources?.actif()) return { ressources: null, note: null };
    try { return await this.ressources.pourUnPost(); } catch {
      return { ressources: [], note: "Je n'arrive pas à lire tes ressources gratuites pour l'instant : revérifie dans un moment." };
    }
  }

  // Lot 13 : le TikTok du client est-il relié chez Zernio, et que permet-il ? Lu par `zernio.py tiktok` (lecture
  // seule), gardé deux minutes. L'identifiant du fichier du client (zernio.tiktok) est passé s'il est connu ; sinon
  // zernio.py le découvre sur le profil (GET /v1/accounts) dès qu'il y apparaît. Illisible : null (TikTok grisé).
  async etatTiktok(maintenant = Date.now()) {
    if (this.tiktokCache && maintenant - this.tiktokCache.le < 120e3) return this.tiktokCache.etat;
    const id = this.config.client?.zernio?.tiktok;
    const args = ['tiktok', '--format', 'json', ...(id ? ['--tiktok-compte', String(id)] : [])];
    let etat = null;
    try {
      const { code, sortie } = await pub.lancerZernio(configBrute(this.config), args, { timeoutMs: 60000 });
      const ligne = String(sortie || '').trim().split('\n').pop();
      const j = code === 0 ? JSON.parse(ligne) : null;
      if (j && typeof j === 'object' && 'relie' in j) etat = j;
    } catch { etat = null; }
    this.tiktokCache = { le: maintenant, etat };
    this.journal("tiktok_lu", { relie: etat ? etat.relie : "illisible" });
    return etat;
  }

  async recap(elements) {
    // Un contenu en train de partir (envoi en arrière-plan) ne se reprogramme pas avant la fin de son envoi.
    const enEnvoi = this.enEnvoi();
    const pris = (Array.isArray(elements) ? elements : []).find((e) => enEnvoi.has(e?.slug));
    if (pris) throw new ErreurStudio("EN_ENVOI", "Ce contenu est en train de partir : attends la fin de son envoi.", 409);
    await this.pousser();
    try {
      const c = await this.choixRessources();
      const tiktok = await this.etatTiktok();
      const r = await pub.recap(elements, configBrute(this.config), { ressources: c.ressources, ressourcesNote: c.note, tiktok: tiktok || { relie: null } });
      // Chez Romain (le serveur pose le mot, 22/11/2026) : le mot, le message et le bouton de la ressource reliée à chaque
      // contenu, retouchables ici ; « Enregistrer » les met en attente pour son serveur (route ressources/relier).
      if (motParLeServeur(this.config) && this.ressources) {
        let mots = new Map();
        try { mots = await this.ressources.motsPourUnPost(); } catch { mots = new Map(); }
        for (const e of r.elements) {
          const m = mots.get(e.slug);
          if (!m) continue;
          e.mot_serveur = { ressource: m.ressource, ressource_titre: m.ressource_titre, mot: m.mot, message: m.message, bouton: m.bouton,
            empreinte: m.empreinte, valide: m.valide, offert: m.offert, bloquants: m.bloquants, etat: m.mot_serveur.etat, texte: m.mot_serveur.texte };
          // Lien en clair (02/12/2026) : pas de bouton, la ligne du lien finit le message, la place du texte vient de l'outil.
          if (this.config.client?.message_lien_en_clair) {
            Object.assign(e.mot_serveur, { bouton: null, ligne_lien: m.ligne_lien || null, max: m.message_max_texte || null,
              message_final: m.message_final || null });
          }
          // Les réponses publiques de ce contenu, retouchables (seulement si son outil sait les écrire).
          if (this.config.client?.reponses_modifiables && Array.isArray(m.reponses)) e.mot_serveur.reponses = m.reponses;
        }
      }
      this.journal("recap_publication", { recap_id: r.recap_id, n: r.elements.length });
      return r;
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // textes : { <slug>: { legende?, message?, bouton? } } retouchés au récapitulatif juste avant le clic.
  // quands : { <slug>: "maintenant" | "AAAA-MM-JJ HH:MM" } choisis après la préparation (lot 10).
  // plateformes : { <slug>: ["instagram", "tiktok"] } cochées au clic (lot 13) ; tiktok : { <slug>: { commentaires,
  // duo, collage, consentement } }, les réglages et l'accord donnés par ce clic.
  // sons : { <slug>: { id, son_volume, voix_volume, titre } }, le son d'Instagram choisi au clic (client « choix_son »).
  // tests : { <slug>: { choix, jour, legendes } }, le test d'accroches choisi au clic (19/12 ; ignoré tant que la
  // publication ne le lit pas).
  async confirmer(recapId, textes, quands = {}, plateformes = {}, tiktok = {}, sons = {}, youtube = {}, tests = {}) {
    await this.pousser();
    try {
      const r = await this.file.suivre("publication", {}, () => pub.confirmer(recapId, configBrute(this.config), { textes, quands, plateformes, tiktok,
        sons: choixSonActif(this.config) ? sons : {}, youtube, tests }));
      await this.tirer();
      this.journal("publication", { recap_id: recapId, simulation: Boolean(r.simulation), n: r.resultats?.length || 0,
        plateformes: (r.resultats || []).map((x) => `${x.slug}:${(x.plateformes_choisies || []).join("+") || "aucune"}:${x.statut}`) });
      return { resultats: r.resultats };
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // La même confirmation, en arrière-plan (« Poster » de Yoan, 22/12/2026) : le récapitulatif est pris tout de suite (un
  // double clic ou un second envoi est refusé, rien ne part deux fois), l'action est écrite dans la file avec où part
  // chaque contenu, et la réponse revient sans attendre l'envoi. Le résultat de chaque contenu est noté dans l'action
  // (lecture.mjs en tire l'état de la carte) ; une coupure du studio pendant l'envoi est relue au démarrage (file.mjs).
  // Rend { envoi: id de l'action, slugs } ; `fin` (tests) : la promesse de l'envoi.
  confirmerEnFond(recapId, textes, quands = {}, plateformes = {}, tiktok = {}, sons = {}, youtube = {}, tests = {}) {
    let r;
    try { r = pub.reserverRecap(recapId); } catch (e) { throw traduireErreur(e); }
    const envoi = placements(r, quands, tests);
    const { action, fin } = this.file.lancer("publication", { envoi }, async (a) => {
      await this.pousser();
      let res;
      try {
        res = await pub.confirmer(null, configBrute(this.config), { reserve: r, textes, quands, plateformes, tiktok,
          sons: choixSonActif(this.config) ? sons : {}, youtube, tests });
      } catch (e) { throw traduireErreur(e); }
      a.resultats = res.resultats || [];
      await this.tirer();
      this.journal("publication", { recap_id: recapId, fond: true, simulation: Boolean(res.simulation), n: a.resultats.length,
        plateformes: a.resultats.map((x) => `${x.slug}:${(x.plateformes_choisies || []).join("+") || "aucune"}:${x.statut}`) });
      return res;
    });
    return { envoi: action.id, slugs: Object.keys(envoi), fin };
  }

  // Les contenus en train de partir (envoi en arrière-plan pas fini) : un second récapitulatif ne les reprend pas.
  enEnvoi() {
    const s = new Set();
    for (const a of this.file?.actions || []) if (a.type === "publication" && a.statut === "en_cours" && a.envoi) for (const k of Object.keys(a.envoi)) s.add(k);
    return s;
  }

  // Yoan a lu ce qui n'est pas parti (ou ce qu'il y avait à lire) : la carte n'en parle plus.
  envoiVu(id, slug) {
    const a = this.file?.trouver(String(id || ""));
    if (!a || a.type !== "publication" || !a.envoi?.[slug]) throw new ErreurStudio("INTROUVABLE", "Je ne trouve plus cet envoi.", 404);
    if (a.statut === "en_cours") throw new ErreurStudio("EN_COURS", "Cet envoi n'est pas encore fini.", 409);
    this.file.noter(a.id, (x) => { x.vus = [...new Set([...(x.vus || []), slug])]; });
    return { ok: true };
  }

  // « Annuler le test » (test d'accroches, 19/12) : les essais pas encore partis sont retirés chez Zernio, au clic seulement.
  // En simulation : la requête est montrée, rien n'est retiré.
  async annulerTest(slug, maintenant = new Date()) {
    await this.pousser();
    try {
      const simulation = pub.enSimulation(configBrute(this.config));
      const args = ["essais-annuler", slug, "--maintenant", maintenant.toISOString(), ...(simulation ? [] : ["--envoyer", "--pousser"])];
      const { code, sortie } = await this.file.suivre("publication", {}, () => pub.lancerZernio(configBrute(this.config), args, { ecriture: !simulation }));
      await this.tirer();
      const m = /^(?:SIMULATION_OK|OK) annules=(\d+) deja_partis=(\d+)/m.exec(sortie || "");
      this.journal("essais_annuler", { slug, simulation, code });
      if (code !== 0 || !m) return { ok: false, message: "Je n'ai pas pu annuler le reel d'essai : rien n'a changé. Réessaie dans un moment." };
      const n = Number(m[1]);
      return { ok: true, simulation, annules: n, deja_partis: Number(m[2]),
        message: simulation ? `Simulation : en vrai, ${n} version${n > 1 ? "s" : ""} pas encore partie${n > 1 ? "s" : ""} serai${n > 1 ? "en" : ""}t retirée${n > 1 ? "s" : ""}.`
          : `Reel d'essai annulé : ${n} version${n > 1 ? "s" : ""} retirée${n > 1 ? "s" : ""}. Celles déjà parties restent en ligne.` };
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // « Brancher le mot » : la règle du mot sur un post déjà parti dont le clic n'a pas pu la poser.
  async poserMot(slug, ressource) {
    await this.pousser();
    try {
      const r = await this.file.suivre("publication", {}, () => pub.poserMot(slug, ressource, configBrute(this.config)));
      await this.tirer();
      this.journal("poser_mot", { slug, statut: r.statut });
      return r;
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // « Brancher le mot » sur les posts déjà programmés d'un contenu (reel normal, versions d'essai), au clic (26/12/2026).
  async relierPosts(slug, ressource) {
    await this.pousser();
    try {
      const r = await this.file.suivre("publication", {}, () => pub.relierPosts(slug, ressource, configBrute(this.config)));
      await this.tirer();
      this.journal("relier_posts", { slug, ressource, statut: r.statut });
      return r;
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // « Reposer la miniature » (YouTube, 11/12) : seulement la miniature d'une vidéo déjà sortie, au clic.
  async reposerMiniature(slug) {
    await this.pousser();
    try {
      const r = await this.file.suivre("publication", {}, () => pub.reposerMiniature(slug, configBrute(this.config)));
      await this.tirer();
      this.journal("miniature", { slug, statut: r.statut });
      return r;
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // « Réessayer sur TikTok » (ou Instagram) : seulement cette plateforme, au clic.
  async reessayer(slug, plateforme) {
    await this.pousser();
    try {
      const r = await this.file.suivre("publication", {}, () => pub.reessayer(slug, plateforme, configBrute(this.config)));
      await this.tirer();
      this.journal("reessayer", { slug, plateforme, statut: r.statut });
      return r;
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // Posté depuis l'appli Instagram (29/12/2026) : « Je l'ai déjà posté », « C'est celui-là » (post choisi), « Pas encore
  // posté ». Le registre seul change, écrit par zernio.py dans la copie des scripts du Mac ; DEPOT poussé avant, tiré après.
  async dejaPoste(slug, { post = null, annuler = false } = {}) {
    await this.pousser();
    try {
      const r = await this.file.suivre("publication", {}, () => appli.dejaPoste(slug, { post, annuler }, configBrute(this.config)));
      await this.tirer();
      this.journal("deja_poste", { slug, post: Boolean(post), annuler, statut: r.statut });
      return r;
    } catch (e) {
      throw traduireErreur(e);
    }
  }

  // Le rapprochement des posts faits depuis l'appli (après chaque relecture des chiffres, stats.mjs) : lecture chez Zernio,
  // registre écrit par zernio.py s'il retrouve un contenu prêt ; DEPOT tiré après une écriture.
  async rapprocher(cartes, opts = {}) {
    await this.pousser();
    const r = await appli.rapprocher(configBrute(this.config), cartes, { home: this.config.home, journal: this.journal, ...opts });
    if (r?.ecrit) await this.tirer();
    return r;
  }

  // Ce qui est programmé, changé au clic (01/12) : déplacer, inverser, retirer. Les posts sont relus chez Zernio et le
  // registre tiré juste avant : un post déjà parti ou déplacé entre-temps n'est jamais touché.
  async changer(demandes, { attendus = null } = {}) {
    if (!chg.actif(this.config)) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette action.", 404);
    await this.pousser();
    await this.tirer();
    try {
      const changements = chg.preparer(demandes, this.config.depot);
      if (attendus && changements.some((c) => attendus.get(c.slug) !== c.de)) {
        throw new ErreurStudio("CHANGE", "Ce qui est programmé a changé depuis cette proposition : redemande-la.", 409);
      }
      const r = await this.file.suivre("publication", {}, () => chg.appliquer(changements, configBrute(this.config)));
      await this.tirer();
      this.journal("changer_programmation", { simulation: r.simulation, n: changements.length, faits: r.resultats.filter((x) => x.ok).length });
      return { ...r, changements };
    } catch (e) {
      if (e instanceof pub.ErreurPublication) throw new ErreurStudio(e.code, e.message, e.code === "PAS_PROGRAMME" ? 409 : 400);
      throw traduireErreur(e);
    }
  }

  // Les sons d'Instagram (studio de Yoan, 10/12/2026) : lectures seulement (tendances, recherche, un son, son extrait).
  // Null chez un client sans le réglage : les routes répondent « introuvable ».
  sons() {
    if (!choixSonActif(this.config)) return null;
    this.sonsInstagram ||= new SonsInstagram({ config: configBrute(this.config), home: this.config.home, journal: this.journal });
    return this.sonsInstagram;
  }

  async sonsAppel(f) {
    try { return await f(); } catch (e) {
      if (e instanceof ErreurSon) throw new ErreurStudio(e.code, e.message, e.statut);
      throw traduireErreur(e);
    }
  }

  proposition() {
    if (!chg.actif(this.config)) return null;
    try { return chg.enAttente(this.config.home, this.config.depot); } catch { return null; }
  }

  cloreProposition(id, statut) { return chg.clore(this.config.home, id, statut); }

  async semaine(lundi) {
    await this.pousser();
    try {
      return await pub.semaine(lundi, configBrute(this.config), construireCartes(this.config, this.etatLocal()));
    } catch (e) {
      throw traduireErreur(e);
    }
  }
}
