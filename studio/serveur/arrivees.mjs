// La Galerie d'abord (studio de Yoan, 30/11/2026, réglage « galerie_d_abord » du fichier du client) : ce qui arrive dans
// le dossier d'arrivée (ses Téléchargements : AirDrop, enregistreur de l'écran) entre dans la Galerie dès qu'il est
// arrivé en entier, sans rangement ni Claude ; l'analyse (vignette, visage, début transcrit, type, titre) suit en fond.
//
// Mêmes règles de détection qu'avant (arriveesPertinentes : vidéos et photos du téléphone ou de l'enregistreur, jamais un
// téléchargement d'internet, un fichier encore en réception attend, la sortie principale de l'enregistreur reste où elle
// est). Rien d'avant la mise en route n'est pris : la date de départ est écrite une fois dans
// STUDIO_HOME/galerie-arrivees.json, avec les fichiers déjà vus qui ne sont pas entrés (doublon, illisible).
// Chez Romain (réglage faux) : rien de tout ça ne tourne, son dossier d'arrivée n'est lu qu'à son geste, comme avant.
//
// Dossier d'arrivée dans iCloud Drive (studio de Yoan, 03/12/2026 : plus d'AirDrop, il enregistre ses vidéos dans
// Fichiers, dossier « Studio » d'iCloud Drive). Ce dossier ne sert qu'au studio :
//  - un fichier pas encore sur le Mac (iCloud ne l'a pas encore téléchargé, ou l'a retiré du Mac pour faire de la
//    place) est « en cours d'arrivée » : jamais prêt, jamais lu ni déplacé ; on le redemande à iCloud (icloud.py
//    telecharger, au plus une fois par minute et par fichier) et il entre au passage qui le voit complet ;
//  - ce qui arrive pendant un tournage entre dans la Galerie comme avant ; le reste n'est pas ignoré (il l'a posé là
//    exprès) : il attend dans « Arrivés, à placer » de la Galerie, où il le met dans sa Galerie d'un clic (placer).
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { CODE } from "./config.mjs";
import { lireJson, ecrireJson, isoZurich } from "./outils.mjs";
import { executer } from "./commandes.mjs";
import { spawnSync } from "node:child_process";
import { arriveesPertinentes, sonder, lireDate, estICloud } from "../rangement/lib/commun.mjs";
import { Galerie, dossierGalerie, fenetresTournage, planDeLArrivee } from "../rangement/lib/galerie.mjs";

// La date de prise de vue d'une vidéo (métadonnée de création de QuickTime) ou d'une photo (EXIF, lue par sips), jamais la
// date du fichier. null si on ne la trouve pas.
export function datePrise(chemin, type) {
  if (type === "video") { const m = sonder(chemin); return m?.source_date ? m.date.getTime() : null; }
  const r = spawnSync("/usr/bin/sips", ["-g", "creation", chemin], { encoding: "utf8" });
  const x = /creation:\s*(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(r.stdout || "");
  if (!x) return null;
  // EXIF sans fuseau : l'heure du Mac (Zurich chez Yoan).
  const d = new Date(`${x[1]}-${x[2]}-${x[3]}T${x[4]}`);
  return Number.isFinite(d.getTime()) ? d.getTime() : null;
}

// Le dossier d'arrivée est relu toutes les 2 s (et à chaque changement vu par le système) ; réglable pour les tests.
const pasMs = () => Number(process.env.GALERIE_ARRIVEES_PAS_MS || 2000);
const ANALYSES_EN_MEME_TEMPS = 2;
// Un fichier d'iCloud pas encore sur le Mac est redemandé au plus une fois par minute.
const REDEMANDE_MS = 60000;
const ICLOUD_PY = path.join(CODE, "rangement", "lib", "icloud.py");

// Demande à iCloud de télécharger ces fichiers (rend la main tout de suite). ICLOUD_TELECHARGER (essais) : un script
// node lancé à la place, avec les mêmes arguments.
export function redemanderICloud(chemins) {
  if (!chemins.length) return Promise.resolve({ code: 0, sortie: "" });
  const faux = process.env.ICLOUD_TELECHARGER;
  return executer(faux ? process.execPath : "/usr/bin/python3", [...(faux ? [faux] : [ICLOUD_PY]), "telecharger", ...chemins], { delaiMs: 30000 });
}

export class ArriveesGalerie extends EventEmitter {
  constructor({ config, journal = () => {} }) {
    super();
    this.config = config;
    this.journal = journal;
    this.etatP = path.join(config.home, "galerie-arrivees.json");
    this.occupe = false;
    this.encore = false;
    this.reception = [];
    this.attente = [];          // ids à analyser
    this.enCours = new Set();   // ids en analyse
    this.minuterie = null;
    this.veille = null;
    this.arrete = false;
    // iCloud Drive : ce qui attend d'être placé à la main (hors tournage) et les demandes de téléchargement faites.
    this.icloud = estICloud(config.arrivees);
    this.aPlacerListe = [];
    this.demandes = new Map();
    this.prises = new Map();
  }

  // Un autre dossier d'arrivée (Téléchargements -> iCloud Drive) repart de zéro : les fichiers vus là-bas ne disent
  // rien de ceux d'ici (mêmes noms d'iPhone). Un état sans dossier noté est celui des Téléchargements d'avant.
  etat() {
    const e = lireJson(this.etatP, null);
    const dossier = this.config.arrivees || null;
    if (e?.depuis && Date.parse(e.depuis) && (e.dossier ?? dossier) === dossier && (e.dossier || !this.icloud)) {
      return { version: 1, depuis: e.depuis, dossier, vus: e.vus && typeof e.vus === "object" ? e.vus : {} };
    }
    const neuf = { version: 1, depuis: isoZurich(), dossier, vus: {} };
    ecrireJson(this.etatP, neuf);
    return neuf;
  }

  demarrer() {
    // Ce qui attendait son analyse avant un redémarrage la reprend.
    try {
      for (const f of new Galerie(dossierGalerie(this.config)).index().fichiers) {
        if (f.analyse && ["a_faire", "en_cours", "image"].includes(f.analyse.etat)) this.analyser(f.id);
      }
    } catch { /* Galerie illisible : relue au prochain passage */ }
    // Sans dossier d'arrivée (réglage vide) : seulement les analyses des fichiers ajoutés depuis le studio.
    if (!this.config.arrivees || !fs.existsSync(this.config.arrivees)) return;
    this.etat();
    this.minuterie = setInterval(() => this.chercher(), pasMs());
    this.minuterie.unref?.();
    try {
      let t = null;
      this.veille = fs.watch(this.config.arrivees, () => { if (t) return; t = setTimeout(() => { t = null; this.chercher(); }, 250); });
      this.veille.on("error", () => {});
    } catch { /* la minuterie suffit */ }
    setImmediate(() => this.chercher());
  }

  arreter() {
    this.arrete = true;
    clearInterval(this.minuterie);
    try { this.veille?.close(); } catch { /* déjà fermée */ }
  }

  // Les noms des sources de l'enregistreur déjà entrées dans la Galerie (« ... cam.mov », « ... screen.mov ») : leur
  // sortie principale, restée dans les Téléchargements, n'entre pas.
  sourcesConnues() {
    try { return new Galerie(dossierGalerie(this.config)).index().fichiers.map((f) => f.nom_origine).filter(Boolean); } catch { return []; }
  }

  async chercher() {
    if (this.arrete || !this.config.arrivees) return;
    if (this.occupe) { this.encore = true; return; }
    this.occupe = true;
    try {
      do {
        this.encore = false;
        const e = this.etat();
        let lu;
        try {
          lu = arriveesPertinentes(this.config.arrivees, new Date(e.depuis), { media: this.config.media, sourcesConnues: this.sourcesConnues() });
        } catch (err) { this.journal("arrivees_illisibles", { erreur: String(err.message || err) }); break; }
        const reception = lu.en_cours.map((f) => ({ type: f.type, taille: f.taille, ...(f.icloud ? { icloud: true } : {}) }));
        if (JSON.stringify(reception) !== JSON.stringify(this.reception)) { this.reception = reception; this.emit("reception", reception); }
        // iCloud : ce qui n'est pas encore sur le Mac est redemandé (jamais lu ici, la lecture bloquerait).
        if (this.icloud) await this.redemander(lu.en_cours.filter((f) => f.icloud === "absent"));
        const horsTournage = [];
        // Tout ce qui est arrivé en entier entre d'un coup (un seul lancement de l'outil pour un envoi AirDrop entier).
        // La fenêtre de tournage : seul ce qui arrive pendant un tournage (ou filmé pendant et envoyé peu après) entre ;
        // le reste (photos perso, documents...) est ignoré sans bruit, une fois pour toutes (tant qu'il ne change pas).
        const fenetres = fenetresTournage(this.config);
        const x = this.etat();
        let vus = false;
        const parPlan = new Map();
        for (const f of lu.fichiers) {
          let cle;
          try { const st = fs.statSync(f.chemin); cle = `${st.size}:${Math.round(st.ctimeMs)}`; } catch { continue; }
          if (e.vus[f.nom] === cle) continue;
          const plan = planDeLArrivee(fenetres, f.quand, fenetres.length ? this.prise(f, cle) : null);
          if (!plan && this.icloud) { horsTournage.push({ nom: f.nom, type: f.type, taille: f.taille, arrive_le: isoZurich(new Date(f.quand)) }); continue; }
          if (!plan) { x.vus[f.nom] = cle; vus = true; this.journal("galerie_hors_tournage", { type: f.type }); continue; }
          if (!parPlan.has(plan)) parPlan.set(plan, new Map());
          parPlan.get(plan).set(f.nom, { f, cle });
        }
        if (vus) ecrireJson(this.etatP, x);
        if (this.icloud) this.majAPlacer(horsTournage);
        for (const [plan, cles] of parPlan) {
        if (this.arrete) break;
        const debut = Date.now();
        const r = await executer(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), "entrer", ...[...cles.values()].map((y) => y.f.chemin), "--plan", plan, "--config", this.config.fichier], {
          cwd: CODE, env: { ...process.env, STUDIO_CONFIG: this.config.fichier, ...(this.config.client?.id ? { STUDIO_CLIENT: this.config.client.id } : {}) }, delaiMs: 5 * 60000,
        });
        const sortie = r.sortie || "";
        const x = this.etat();
        let vus = false;
        for (const [nom, { cle }] of cles) {
          const entre = sortie.split("\n").find((l) => l.startsWith("ENTRE ") && l.endsWith(` ${nom}`));
          if (entre) {
            const [, id, type] = entre.split(" ");
            this.journal("galerie_arrivee", { id, type, ms: Date.now() - debut });
            this.emit("entre", { id });
            this.analyser(id);
            continue;
          }
          // Doublon, illisible, refusé : on ne le reprend que s'il change (taille ou date de changement). Un refus parce
          // que la Galerie était occupée (ou un outil qui n'a rien dit) se retente au passage suivant.
          const laisse = sortie.split("\n").find((l) => (l.startsWith("DOUBLON ") || l.startsWith("LAISSE ")) && l.endsWith(` ${nom}`));
          if (laisse) { x.vus[nom] = cle; vus = true; this.journal("galerie_arrivee_laissee", { pourquoi: laisse.startsWith("DOUBLON") ? "doublon" : laisse.split(" ")[1] }); }
          else this.journal("galerie_arrivee_reportee", { code: r.code });
        }
        if (vus) ecrireJson(this.etatP, x);
        }
      } while (this.encore && !this.arrete);
    } finally {
      this.occupe = false;
    }
  }

  // La date de prise d'un fichier, lue une fois par version (un fichier qui attend d'être placé est revu à chaque passage).
  prise(f, cle) {
    const k = `${f.nom}|${cle}`;
    if (!this.prises.has(k)) {
      if (this.prises.size > 500) this.prises.clear();
      this.prises.set(k, datePrise(f.chemin, f.type));
    }
    return this.prises.get(k);
  }

  async redemander(absents) {
    const maintenant = Date.now();
    for (const [c, t] of this.demandes) if (maintenant - t > 10 * REDEMANDE_MS) this.demandes.delete(c);
    const a = absents.map((f) => f.chemin).filter((c) => !(maintenant - (this.demandes.get(c) || 0) < REDEMANDE_MS));
    if (!a.length) return;
    for (const c of a) this.demandes.set(c, maintenant);
    const r = await redemanderICloud(a);
    this.journal("icloud_redemande", { n: a.length, code: r.code });
  }

  majAPlacer(liste) {
    liste.sort((a, b) => String(b.arrive_le).localeCompare(String(a.arrive_le)) || a.nom.localeCompare(b.nom));
    if (JSON.stringify(liste) === JSON.stringify(this.aPlacerListe)) return;
    this.aPlacerListe = liste;
    this.emit("a_placer", liste);
  }

  // Ce qui attend dans « Arrivés, à placer » (iCloud Drive, hors tournage) : { nom, type, taille, arrive_le }.
  aPlacer() { return this.aPlacerListe; }

  // Le client met dans sa Galerie des fichiers arrivés hors tournage (noms du dossier d'arrivée) : ils y entrent
  // (déplacés hors du dossier d'iCloud), rattachés au tournage de leur arrivée s'il y en a un, sinon à leur jour.
  // Rend { entres: [ids], laisses: [{ nom, pourquoi }] }. Attend la fin d'un passage en cours.
  async placer(noms) {
    if (!this.icloud || !this.config.arrivees) return { entres: [], laisses: noms.map((nom) => ({ nom, pourquoi: "FICHIER" })) };
    while (this.occupe) await new Promise((r) => setTimeout(r, 100));
    this.occupe = true;
    try {
      const connus = new Map(this.aPlacerListe.map((f) => [f.nom, f]));
      const ok = noms.filter((n) => connus.has(n));
      const r = { entres: [], laisses: noms.filter((n) => !connus.has(n)).map((nom) => ({ nom, pourquoi: "FICHIER" })) };
      if (!ok.length) return r;
      const x = await executer(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), "entrer", ...ok.map((n) => path.join(this.config.arrivees, n)), "--config", this.config.fichier], {
        cwd: CODE, env: { ...process.env, STUDIO_CONFIG: this.config.fichier, ...(this.config.client?.id ? { STUDIO_CLIENT: this.config.client.id } : {}) }, delaiMs: 5 * 60000,
      });
      const sortie = x.sortie || "";
      for (const nom of ok) {
        const entre = sortie.split("\n").find((l) => l.startsWith("ENTRE ") && l.endsWith(` ${nom}`));
        const doublon = sortie.split("\n").find((l) => l.startsWith("DOUBLON ") && l.endsWith(` ${nom}`));
        const laisse = sortie.split("\n").find((l) => l.startsWith("LAISSE ") && l.endsWith(` ${nom}`));
        if (entre) {
          const [, id] = entre.split(" ");
          r.entres.push(id);
          this.journal("galerie_placee", { id });
          this.emit("entre", { id });
          this.analyser(id);
        } else if (doublon) r.laisses.push({ nom, pourquoi: "DOUBLON" });
        else r.laisses.push({ nom, pourquoi: laisse ? laisse.split(" ")[1] : `code ${x.code}` });
      }
      return r;
    } finally {
      this.occupe = false;
      setImmediate(() => this.chercher());
    }
  }

  // L'analyse en fond d'un fichier (analyser.mjs), deux à la fois au plus.
  analyser(id) {
    if (this.enCours.has(id) || this.attente.includes(id)) return;
    this.attente.push(id);
    this.suivante();
  }

  suivante() {
    while (!this.arrete && this.enCours.size < ANALYSES_EN_MEME_TEMPS && this.attente.length) {
      const id = this.attente.shift();
      this.enCours.add(id);
      const debut = Date.now();
      executer(process.execPath, [path.join(CODE, "rangement", "analyser.mjs"), id, "--config", this.config.fichier], {
        cwd: CODE, env: { ...process.env, STUDIO_CONFIG: this.config.fichier, ...(this.config.client?.id ? { STUDIO_CLIENT: this.config.client.id } : {}) }, delaiMs: 15 * 60000,
      }).then((r) => {
        const a = /^ANALYSE \S+ (\S+) (\S+)$/m.exec(r.sortie || "");
        this.journal("galerie_analyse", { id, ...(a ? { type: a[1], raison: a[2] } : { code: r.code }), ms: Date.now() - debut });
      }).catch((e) => this.journal("galerie_analyse_erreur", { id, erreur: String(e.message || e) }))
        .finally(() => { this.enCours.delete(id); this.emit("analyse", { id }); this.suivante(); });
    }
  }

  // Ce qui est en train d'arriver (AirDrop pas fini, fichier d'iCloud pas encore sur le Mac), pour la Galerie :
  // { type, taille, icloud? }.
  enReception() { return this.reception; }
}
