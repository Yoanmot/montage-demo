// La Galerie d'abord (studio de Yoan, 30/11/2026, réglage « galerie_d_abord » du fichier du client) : ce qui arrive dans
// le dossier d'arrivée (ses Téléchargements : AirDrop, enregistreur de l'écran) entre dans la Galerie dès qu'il est
// arrivé en entier, sans rangement ni Claude ; l'analyse (vignette, visage, début transcrit, type, titre) suit en fond.
//
// Mêmes règles de détection qu'avant (arriveesPertinentes : vidéos et photos du téléphone ou de l'enregistreur, jamais un
// téléchargement d'internet, un fichier encore en réception attend, la sortie principale de l'enregistreur reste où elle
// est). Rien d'avant la mise en route n'est pris : la date de départ est écrite une fois dans
// STUDIO_HOME/galerie-arrivees.json, avec les fichiers déjà vus qui ne sont pas entrés (doublon, illisible).
// Chez Romain (réglage faux) : rien de tout ça ne tourne, son dossier d'arrivée n'est lu qu'à son geste, comme avant.
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { CODE } from "./config.mjs";
import { lireJson, ecrireJson, isoZurich } from "./outils.mjs";
import { executer } from "./commandes.mjs";
import { spawnSync } from "node:child_process";
import { arriveesPertinentes, sonder, lireDate } from "../rangement/lib/commun.mjs";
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
  }

  etat() {
    const e = lireJson(this.etatP, null);
    if (e?.depuis && Date.parse(e.depuis)) return { version: 1, depuis: e.depuis, vus: e.vus && typeof e.vus === "object" ? e.vus : {} };
    const neuf = { version: 1, depuis: isoZurich(), vus: {} };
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
        const reception = lu.en_cours.map((f) => ({ type: f.type, taille: f.taille }));
        if (JSON.stringify(reception) !== JSON.stringify(this.reception)) { this.reception = reception; this.emit("reception", reception); }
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
          const plan = planDeLArrivee(fenetres, f.quand, fenetres.length ? datePrise(f.chemin, f.type) : null);
          if (!plan) { x.vus[f.nom] = cle; vus = true; this.journal("galerie_hors_tournage", { type: f.type }); continue; }
          if (!parPlan.has(plan)) parPlan.set(plan, new Map());
          parPlan.get(plan).set(f.nom, { f, cle });
        }
        if (vus) ecrireJson(this.etatP, x);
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

  // Ce qui est en train d'arriver (AirDrop pas fini), pour la Galerie : { type, taille }.
  enReception() { return this.reception; }
}
