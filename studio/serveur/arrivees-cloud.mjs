// Les arrivées de l'iPhone par le stockage en ligne (Galerie en ligne, studio de Yoan, 19/12/2026, contrat 18.2 ter).
// Avec le réglage « stockage » du client, le dossier d'arrivée (iCloud Drive) n'est plus lu : le raccourci « Envoyer au
// studio » envoie chaque vidéo dans le bucket (billet `arrivees/<id>.json` écrit par le Worker, objet sous `originaux/`),
// et le Mac interroge la liste des billets : toutes les 5 s quand la Galerie ou un plan de tournage est à l'écran
// (regarde()), toutes les 30 s sinon, et au démarrage (Mac éteint pendant l'envoi : tout entre d'un coup).
//
// Mêmes événements que ArriveesGalerie (« reception », « entre », « analyse ») et même file d'analyse (deux à la fois),
// qui sert aussi les fichiers ajoutés depuis le studio. Pour un billet :
//  - « en_cours » sans objet : en réception ({ type, taille, cloud: true }) ; sans objet depuis plus de 2 h : envoi
//    abandonné, billet effacé, ligne au journal ;
//  - objet présent : il entre (un envoi par PUT n'existe en ligne qu'une fois complet ; la taille du billet est celle que
//    le raccourci annonce, arrondie et lue sur l'original de Photos, jamais comparée : le 21/12/2026, 17 vidéos
//    ont été abandonnées pour cette comparaison) : il entre (`galerie.mjs entrer --distant <clé>`), le tournage
//    se lit sur sa date de prise ; doublon et objet refusé (pas un média, trop gros) partent à la corbeille en ligne.
// Ancien format du lot 0 (`arrivees/AAAA/MM/<x>.<ext>`, sans billet) : traité comme une arrivée.
// Une analyse émet « analyse » dès la vignette prise à distance (ligne IMAGE), puis à la fin.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { CODE } from "./config.mjs";
import { lireJson, ecrireJson, isoZurich } from "./outils.mjs";
import { executer } from "./commandes.mjs";
import { ArriveesGalerie } from "./arrivees.mjs";
import { Galerie, dossierGalerie } from "../rangement/lib/galerie.mjs";
import { typeFichier } from "../rangement/lib/commun.mjs";
import { R2 } from "../rangement/lib/r2.mjs";

export const ABANDON_MS = 2 * 3600e3;
const pasRapideMs = () => Number(process.env.GALERIE_CLOUD_PAS_MS || 5000);
const pasLentMs = () => Number(process.env.GALERIE_CLOUD_LENT_MS || 30000);
const RAPIDE_PENDANT_MS = 60000;
// Une analyse en ligne télécharge l'original (jusqu'à 4,9 Go) : une heure au plus.
const ANALYSE_MS = 60 * 60000;
// Une analyse tombée (réseau coupé pendant le téléchargement) se reprend au plus toutes les 5 minutes.
const REPRISE_MS = 5 * 60000;

const BILLET = /^arrivees\/[^/]+\.json$/;
const ANCIEN = /^arrivees\/\d{4}\/\d{2}\/[^/]+$/;

export class ArriveesCloud extends ArriveesGalerie {
  constructor({ config, journal = () => {}, r2 = null }) {
    super({ config, journal });
    this.icloud = false;
    this.r2Donne = r2;
    this.etatP = path.join(config.home, "galerie-arrivees-cloud.json");
    this.injoignable = false;
    this.rapideJusqua = 0;
    this.prochain = null;
    this.reprises = new Map();
    this.procs = new Set();
  }

  r2() { return this.r2Donne || R2.depuis(this.config); }

  // Ce qui a été vu et laissé (illisible), par clé et etag : on ne le reprend que s'il change.
  vus() { return lireJson(this.etatP, null)?.vus || {}; }
  noterVu(cle, etag) {
    const e = lireJson(this.etatP, null) || { version: 1, vus: {} };
    e.vus = { ...(e.vus || {}), [cle]: etag };
    ecrireJson(this.etatP, e);
  }

  demarrer() {
    // Ce qui attendait son analyse avant un redémarrage la reprend (téléchargement compris).
    try {
      for (const f of new Galerie(dossierGalerie(this.config)).index().fichiers) {
        if (f.analyse && ["a_faire", "en_cours", "image", "telechargement"].includes(f.analyse.etat)) this.analyser(f.id);
      }
    } catch { /* Galerie illisible : relue au prochain passage */ }
    setImmediate(() => this.tour());
  }

  arreter() {
    this.arrete = true;
    clearTimeout(this.prochain);
    for (const p of this.procs) { try { process.kill(-p.pid, "SIGTERM"); } catch { /* fini */ } }
  }

  // La Galerie ou un plan de tournage est à l'écran : interrogation rapide pendant une minute.
  regarde() {
    const avant = this.rapideJusqua;
    this.rapideJusqua = Date.now() + RAPIDE_PENDANT_MS;
    if (avant < Date.now() && !this.arrete) { clearTimeout(this.prochain); this.prochain = setTimeout(() => this.tour(), 0); this.prochain.unref?.(); }
  }

  async tour() {
    if (this.arrete) return;
    try { await this.chercher(); } finally {
      if (!this.arrete) {
        clearTimeout(this.prochain);
        this.prochain = setTimeout(() => this.tour(), Date.now() < this.rapideJusqua ? pasRapideMs() : pasLentMs());
        this.prochain.unref?.();
      }
    }
  }

  async chercher() {
    if (this.arrete) return;
    if (this.occupe) { this.encore = true; return; }
    this.occupe = true;
    try {
      do {
        this.encore = false;
        const r2 = this.r2();
        if (!r2) { this.injoignable = false; break; }
        let objets;
        try {
          objets = await r2.lister("arrivees/");
          if (this.injoignable) { this.injoignable = false; this.emit("reception", this.reception); }
        } catch (e) {
          if (!this.injoignable) this.journal("galerie_cloud_injoignable", { code: e.code || null });
          if (!this.injoignable) { this.injoignable = true; this.emit("reception", this.reception); }
          break;
        }
        const reception = [];
        const prets = [];
        const vus = this.vus();
        const maintenant = Date.now();
        for (const o of objets) {
          if (BILLET.test(o.cle)) {
            let b = null;
            try { b = JSON.parse(await r2.lireTexte(o.cle)); } catch { b = null; }
            const cree = Date.parse(b?.cree_le || "") || Date.parse(o.date || "") || maintenant;
            if (!b?.cle) {
              if (maintenant - cree > ABANDON_MS) { await r2.effacer(o.cle).catch(() => {}); this.journal("galerie_cloud_billet_illisible", {}); }
              continue;
            }
            const h = await r2.regarder(b.cle).catch(() => null);
            if (h) {
              if (vus[o.cle] && vus[o.cle] === o.etag) continue;
              prets.push({ cle: b.cle, billet: o.cle, etagVu: o.etag, id: b.id || null, nom: b.nom || path.basename(b.cle), arrive: b.recu_le || h.date || null });
            } else if (maintenant - cree > ABANDON_MS) {
              await r2.effacer(o.cle).catch(() => {});
              this.journal("galerie_cloud_abandon", { taille: Number(b.taille) || 0, depuis_min: Math.round((maintenant - cree) / 60000) });
            } else {
              const genre = typeFichier(b.nom || b.cle);
              reception.push({ type: genre === "photo" ? "photo" : "video", taille: Number(b.taille) || 0, cloud: true });
            }
          } else if (ANCIEN.test(o.cle)) {
            if (vus[o.cle] && vus[o.cle] === o.etag) continue;
            prets.push({ cle: o.cle, billet: null, etagVu: o.etag, id: null, nom: path.basename(o.cle), arrive: o.date });
          }
        }
        if (JSON.stringify(reception) !== JSON.stringify(this.reception)) { this.reception = reception; this.emit("reception", reception); }
        for (const p of prets) {
          if (this.arrete) break;
          const debut = Date.now();
          const r = await executer(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), "entrer", "--distant", p.cle,
            ...(p.billet ? ["--billet", p.billet] : []), ...(p.id ? ["--id", p.id] : []), "--nom", p.nom, ...(p.arrive ? ["--arrive-le", p.arrive] : []),
            "--config", this.config.fichier], {
            cwd: CODE, env: { ...process.env, STUDIO_CONFIG: this.config.fichier, ...(this.config.client?.id ? { STUDIO_CLIENT: this.config.client.id } : {}) }, delaiMs: 5 * 60000,
          });
          const sortie = r.sortie || "";
          const entre = /^ENTRE (\S+) (\S+) /m.exec(sortie);
          if (entre) {
            this.journal("galerie_arrivee", { id: entre[1], type: entre[2], cloud: true, ms: Date.now() - debut });
            this.emit("entre", { id: entre[1] });
            this.analyser(entre[1]);
            continue;
          }
          const autre = /^(DOUBLON|CORBEILLE|LAISSE) (\S+)/m.exec(sortie);
          if (autre) {
            this.journal("galerie_arrivee_laissee", { pourquoi: autre[1] === "DOUBLON" ? "doublon" : `${autre[1].toLowerCase()}_${autre[2].toLowerCase()}`, cloud: true });
            // Un objet illisible reste en ligne (rien n'est perdu) : il n'est repris que s'il change.
            if (autre[1] === "LAISSE" && autre[2] === "ILLISIBLE") this.noterVu(p.billet || p.cle, p.etagVu);
            if (autre[1] !== "LAISSE") this.emit("entre", { id: null });
          } else this.journal("galerie_arrivee_reportee", { code: r.code, cloud: true });
        }
        // Une analyse tombée pendant le téléchargement (réseau) se reprend.
        this.reprendreAnalyses();
      } while (this.encore && !this.arrete);
    } finally {
      this.occupe = false;
    }
  }

  reprendreAnalyses() {
    let fiches = [];
    try { fiches = new Galerie(dossierGalerie(this.config)).index().fichiers; } catch { return; }
    const maintenant = Date.now();
    for (const f of fiches) {
      if (f.analyse?.etat !== "erreur" || !f.distant?.cle || f.empreinte) continue;
      if (maintenant - (this.reprises.get(f.id) || 0) < REPRISE_MS) continue;
      this.reprises.set(f.id, maintenant);
      this.analyser(f.id);
    }
  }

  // L'analyse en fond (analyser.mjs), deux à la fois : « analyse » dès la vignette prise à distance, puis à la fin.
  suivante() {
    while (!this.arrete && this.enCours.size < 2 && this.attente.length) {
      const id = this.attente.shift();
      this.enCours.add(id);
      const debut = Date.now();
      let sortie = "";
      let fini = false;
      const p = spawn(process.execPath, [path.join(CODE, "rangement", "analyser.mjs"), id, "--config", this.config.fichier], {
        cwd: CODE, env: { ...process.env, STUDIO_CONFIG: this.config.fichier, ...(this.config.client?.id ? { STUDIO_CLIENT: this.config.client.id } : {}) },
        detached: true, stdio: ["ignore", "pipe", "pipe"],
      });
      this.procs.add(p);
      const t = setTimeout(() => { try { process.kill(-p.pid, "SIGKILL"); } catch { /* fini */ } }, ANALYSE_MS);
      p.stdout.setEncoding("utf8");
      p.stdout.on("data", (d) => {
        const avant = sortie;
        sortie += d;
        if (!/^IMAGE /m.test(avant) && /^IMAGE /m.test(sortie)) this.emit("analyse", { id, image: true });
      });
      p.stderr.resume();
      const finir = (code) => {
        if (fini) return;
        fini = true;
        clearTimeout(t);
        this.procs.delete(p);
        const a = /^ANALYSE \S+ (\S+) (\S+)$/m.exec(sortie);
        this.journal("galerie_analyse", { id, ...(a ? { type: a[1], raison: a[2] } : { code }), ...(/^DOUBLON /m.test(sortie) ? { doublon: true } : {}), ms: Date.now() - debut, cloud: true });
        this.enCours.delete(id);
        this.emit("analyse", { id });
        this.suivante();
      };
      p.on("error", () => finir(-1));
      p.on("close", (code) => finir(code ?? -1));
    }
  }

  enReception() { return this.reception; }
}
