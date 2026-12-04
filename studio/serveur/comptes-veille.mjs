// Les comptes suivis par la veille, dans la page « Paramètres » (2026-12-04, demandé par Romain, construit chez Yoan).
// Seulement pour un client qui a « veille_comptes » dans son fichier (clients/<id>.json) : sinon ni bouton, ni page,
// ni outil lancé. Ce réglage dit où vit la liste et comment l'écrire ; l'outil du head of content (outils/comptes.py)
// fait tout le travail, le studio lit sa sortie (contrat, section 19) :
//   { "fichier": "veille/comptes.json" }                       la liste est dans le dépôt du head of content (Romain)
//   { "depot": "git@...", "cle_ssh": "~/.ssh/...", "fichier": "veille/selection.json", "format": "selection" }
//                                                              la liste est dans un autre dépôt (veille du cloud de Yoan),
//                                                              copie à part dans <racine>/veille-comptes
// Ajouter = demander une vérification au serveur d'études (le compte existe, il est public) ; le studio repasse ensuite
// toutes les 30 s (`terminer`) tant qu'une vérification attend, et prévient la page (événement « comptes »).
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { executer, lireVerdict } from "./commandes.mjs";
import { ErreurStudio, phraseBloque, MESSAGE_GENERIQUE } from "./depot-outils.mjs";
import { contact } from "./client.mjs";

export const comptesVeilleActifs = (config) => Boolean(config?.client?.veille_comptes && typeof config.client.veille_comptes === "object");

const PAS_MS = Number(process.env.STUDIO_COMPTES_PAS_MS || 30000);
const SUIVI_MAX_MS = 60 * 60 * 1000;   // au-delà d'une heure sans réponse, on attend la prochaine ouverture de la page

// Les phrases des refus de l'outil (BLOQUE <CODE> <phrase>) que la page montre telles quelles : elles sont écrites pour
// le client. Les autres codes (réseau, verrou) passent par les phrases communes de depot-outils.mjs.
const CODES_CLAIRS = new Set(["DOUBLON", "EN_COURS", "COMPTE", "ABSENT", "INTROUVABLE", "CLE_VEILLE"]);

function deplier(p) {
  if (!p) return p;
  return p === "~" ? os.homedir() : p.startsWith("~/") ? path.join(os.homedir(), p.slice(2)) : p;
}

export class ComptesVeille {
  constructor({ config, journal = () => {}, diffuser = () => {}, direct = null }) {
    this.config = config;
    this.journal = journal;
    this.diffuser = diffuser;
    this.direct = direct;   // actions directes du client : { env, apres } (enregistré tout de suite, envoyé en fond)
    this.minuteur = null;
    this.suiviDepuis = 0;
    this.derniere = null;
  }

  actif() { return comptesVeilleActifs(this.config); }

  env() {
    const r = this.config.client.veille_comptes;
    const env = {
      VEILLE_COMPTES_FICHIER: r.fichier || "veille/comptes.json",
      VEILLE_COMPTES_FORMAT: r.format || "comptes",
      PYTHONIOENCODING: "utf-8",
    };
    // Bac à sable et essais de Yoan seulement : STUDIO_VEILLE_DEPOT remplace le dépôt de la liste (une copie locale), sans clé.
    const essai = process.env.STUDIO_VEILLE_DEPOT || null;
    if (r.depot) {
      env.VEILLE_COMPTES_DEPOT = essai || r.depot;
      // La copie à part vit à côté de STUDIO_HOME (<racine>/studio chez un client installé : <racine>/veille-comptes).
      env.VEILLE_COMPTES_COPIE = path.join(path.dirname(this.config.home), "veille-comptes");
      if (r.cle_ssh && !essai) env.VEILLE_COMPTES_CLE = deplier(r.cle_ssh);
      if (r.branche) env.VEILLE_COMPTES_BRANCHE = r.branche;
      const email = this.config.client.head_of_content?.email_commits;
      if (email) env.VEILLE_COMPTES_EMAIL = email;
    }
    return env;
  }

  async outil(args, { differe = false } = {}) {
    if (!this.actif()) throw new ErreurStudio("INTROUVABLE", "Cette page n'existe pas.", 404);
    const fichier = path.join(this.config.depot, "outils", "comptes.py");
    if (!fs.existsSync(fichier)) throw new ErreurStudio("OUTIL_ABSENT", `Cette partie n'est pas encore installée sur ton Mac. Préviens ${contact()}.`, 503);
    const r = await executer("python3", [fichier, ...args], {
      cwd: this.config.depot,
      env: { ...process.env, HOC_DEPOT: this.config.depot, ...this.env(), ...(differe && this.direct ? this.direct.env : {}) },
      delaiMs: 240000,
    });
    const v = lireVerdict(r.sortie);
    if (v?.ok) return { ...v, sortie: r.sortie };
    // L'outil écrit ses refus pour le client (« @x est déjà dans ta liste. ») : on les montre tels quels.
    if (v && CODES_CLAIRS.has(v.code)) throw new ErreurStudio(v.code, v.message, 409);
    if (v) throw new ErreurStudio(v.code, phraseBloque(v.code), 409);
    throw new ErreurStudio("ECHEC", MESSAGE_GENERIQUE, 500);
  }

  // La liste telle que les fichiers la disent : comptes, vérifications en cours, refus à montrer.
  async vue() {
    const r = await this.outil(["lister"]);
    const ligne = String(r.sortie || "").split("\n").find((l) => l.startsWith("COMPTES "));
    if (!ligne) throw new ErreurStudio("ECHEC", "Je n'arrive pas à lire ta liste de comptes.", 500);
    const v = JSON.parse(ligne.slice("COMPTES ".length));
    this.derniere = v;
    if (v.en_verification?.length) this.suivre();
    return v;
  }

  async ajouter(brut) {
    const r = await this.outil(["demander", String(brut ?? ""), "--pousser"], { differe: true });
    this.direct?.apres?.();
    this.journal("comptes_demande", { compte: r.champs?.compte || null });
    this.suivre({ neuf: true });
    return { compte: r.champs?.compte || null, id: r.champs?.id || null };
  }

  async retirer(brut) {
    const r = await this.outil(["retirer", String(brut ?? ""), "--pousser"], { differe: true });
    this.direct?.apres?.();
    this.journal("comptes_retire", { compte: r.champs?.compte || null });
    return { compte: r.champs?.compte || null };
  }

  async oublier(id) {
    await this.outil(["oublier", String(id ?? ""), "--pousser"], { differe: true });
    this.direct?.apres?.();
    return {};
  }

  // Tant qu'une vérification attend sa réponse : `terminer` (tire, applique ce qui est revenu, envoie) toutes les 30 s,
  // une heure au plus ; la page est prévenue de chaque changement.
  suivre({ neuf = false } = {}) {
    if (neuf || !this.minuteur) this.suiviDepuis = Date.now();
    if (this.minuteur) return;
    const tour = async () => {
      this.minuteur = null;
      let fini = false;
      try {
        const r = await this.outil(["terminer", "--pousser"]);
        const ajoutes = Number(r.champs?.ajoutes || 0), refuses = Number(r.champs?.refuses || 0);
        fini = Number(r.champs?.en_attente || 0) === 0;
        if (ajoutes || refuses) this.journal("comptes_verifies", { ajoutes, refuses });
        if (ajoutes || refuses || fini) this.diffuser("comptes", { change: true });
      } catch (e) {
        this.journal("comptes_suivi_impossible", { code: e?.code || null });
        if (e?.code === "OUTIL_ABSENT") return;
      }
      if (!fini && Date.now() - this.suiviDepuis < SUIVI_MAX_MS) this.minuteur = setTimeout(tour, PAS_MS);
    };
    this.minuteur = setTimeout(tour, Math.min(PAS_MS, 15000));
    this.minuteur.unref?.();
  }

  arreter() { clearTimeout(this.minuteur); this.minuteur = null; }
}
