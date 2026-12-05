// Les déclinaisons de ce qui marche (studio de Yoan, 04/12/2026, idée de Romain ; réglage « declinaisons » du fichier
// du client, faux chez Romain et chez le témoin).
//
// Chaque semaine, le studio lance `outils/declinaisons.py choisir` (lundi à partir de 7 h, ou à la première ouverture du
// Mac après) : les contenus publiés il y a 7 à 14 jours qui ont marché, deux au plus. La semaine faite est écrite par ce
// script dans DEPOT/declinaisons/etat.json : jamais retenue de mémoire. S'il en retient, une action « declinaisons »
// part dans la file : une session du head of content lit chaque original et en propose une déclinaison (idees.py
// proposer, source « declinaison »). Ces propositions vont dans le dossier « Déclinaisons » de l'arborescence.
//
// « Vu » : STUDIO_HOME/declinaisons-vues.json (ids des propositions déjà vues), écrit quand le client déroule le dossier.
// La pastille du dossier compte les déclinaisons proposées pas encore vues.
import path from "node:path";
import { lireJson, ecrireJson, isoZurich, jourZurich, lundiDe, existe } from "./outils.mjs";
import { sourceStats } from "./stats.mjs";

export const HEURE_DU_LUNDI = 7;
const VERIFIER_MS = 10 * 60e3;

export function declinaisonsActives(config) {
  return config?.client?.declinaisons === true;
}

export function fichierEtat(config) { return path.join(config.depot, "declinaisons", "etat.json"); }
function fichierVues(config) { return path.join(config.home, "declinaisons-vues.json"); }

// La semaine à faire maintenant (son lundi), ou null : déjà faite (fichier du dépôt), ou lundi avant 7 h.
export function semaineDue(config, maintenant = new Date()) {
  const jour = jourZurich(maintenant);
  const lundi = lundiDe(jour);
  if (jour === lundi && Number(isoZurich(maintenant).slice(11, 13)) < HEURE_DU_LUNDI) return null;
  const etat = lireJson(fichierEtat(config), null);
  if (etat?.semaines?.[lundi]) return null;
  return lundi;
}

// La fiche d'un original retenu (ses chiffres face à la normale), la plus récente, ou null. Un post publié hors du studio
// (05/12/2026) n'a pas de slug : il est désigné par sa référence (« ref », ig-<code>). Les fiches viennent des semaines et
// du passage de rattrapage (« rattrapages », un historique plus ancien examiné une fois).
export function ficheRetenue(etat, slug) {
  const passages = [...Object.entries(etat?.semaines || {}), ...Object.entries(etat?.rattrapages || {})]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));
  for (const [, passage] of passages) {
    const f = (passage?.examines || []).find((x) => x && (x.slug === slug || x.ref === slug) && x.retenu);
    if (f) return f;
  }
  return null;
}

export function vues(config) {
  const v = lireJson(fichierVues(config), null);
  return new Set(Array.isArray(v?.vues) ? v.vues.map(String) : []);
}

// Note des propositions comme vues (le client a déroulé le dossier). Rend le nombre ajouté.
export function marquerVues(config, ids) {
  const deja = vues(config);
  let n = 0;
  for (const id of ids || []) {
    if (typeof id === "string" && /^[\w-]{1,80}$/.test(id) && !deja.has(id)) { deja.add(id); n += 1; }
  }
  if (n) ecrireJson(fichierVues(config), { version: 1, vues: [...deja].slice(-500), maj: isoZurich() });
  return n;
}

const nombre = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Ce que la carte d'une déclinaison proposée montre de plus qu'une idée : l'original, ses chiffres, ce qu'elle garde, la
// date conseillée, et si elle est nouvelle (pas encore vue). titreDe(slug) -> titre de l'original.
export function infosDeclinaison(config, p, { etat = lireJson(fichierEtat(config), null), vus = vues(config), titreDe = () => null } = {}) {
  const de = p.declinaison_de || p.source?.ref || null;
  const f = de ? ficheRetenue(etat, de) : null;
  return {
    de,
    titre_de: (de && titreDe(de)) || f?.sujet || de,
    lien_de: f?.lien || null,
    // Publié hors du studio : pas de dossier d'origine ici, « Tirée de » mène au post Instagram.
    hors_studio: Boolean(f?.hors_studio),
    chiffres: f ? {
      vues: nombre(f.vues), x_vues: nombre(f.x_vues), partages: nombre(f.partages), enregistrements: nombre(f.enregistrements),
      commentaires: nombre(f.commentaires), normale_vues: nombre(f.normale?.vues),
    } : null,
    garde: typeof p.garde === "string" ? p.garde : null,
    poster_vers: /^\d{4}-\d{2}-\d{2}$/.test(p.poster_vers || "") ? p.poster_vers : null,
    nouvelle: p.statut === "proposee" && !vus.has(String(p.id)),
  };
}

// Le premier message de la session du head of content (action « declinaisons »).
export function messageDeclinaisons(config, a, titreDe = (s) => s) {
  const etat = lireJson(fichierEtat(config), null);
  const liste = (a.slugs || []).map((s) => {
    const f = ficheRetenue(etat, s);
    // Publié hors du studio (05/12/2026) : pas de dossier, son nom est le début de sa légende.
    if (f?.hors_studio) return `- ${s} (« ${f.sujet || s} », publié hors du studio : pas de script d'origine, le dossier le reconstitue depuis Instagram)`;
    return `- ${s} (« ${titreDe(s)} »)`;
  }).join("\n");
  const [an, mo, jo] = String(a.semaine).split("-");
  return [
    `Les déclinaisons de la semaine du ${jo}/${mo}/${an}. Ces contenus publiés il y a 7 à 14 jours ont marché, au-dessus de la normale du compte :`,
    liste,
    "",
    "Suis « Les déclinaisons de la semaine » de tes consignes : pour chacun, lis l'original en entier"
      + " (`python3 outils/declinaisons.py dossier <slug>`), trouve toi-même ce qui l'a fait marcher, et propose UNE déclinaison"
      + " proche qui garde ce levier, la plus forte selon toi (autre format, sujet twisté, même mécanique sur un sujet voisin,"
      + " ou republication). Enregistre-les en un seul envoi (`idees.py proposer --pousser`, source « declinaison », champ"
      + ` « garde », demande « Déclinaisons de la semaine du ${jo}/${mo} »). Personne ne lit cette session : pas de question,`
      + " une phrase à la fin.",
  ].join("\n");
}

// L'action est finie quand chaque original a au moins une déclinaison proposée depuis son début.
export function declinaisonsProposees(config, action, debutMs, propositions) {
  const faites = new Set();
  for (const p of propositions || []) {
    if (p?.source?.type !== "declinaison") continue;
    const le = Date.parse(p.cree_le || "") || 0;
    if (le >= debutMs - 60e3) faites.add(p.declinaison_de || p.source.ref);
  }
  return (action.slugs || []).length > 0 && action.slugs.every((s) => faites.has(s));
}

// Le job de la semaine : vérifié au démarrage puis toutes les 10 minutes (lundi 7 h, ou au réveil du Mac après).
export class JobDeclinaisons {
  constructor({ config, file, outil, journal = () => {}, maintenant = () => new Date() }) {
    this.config = config;
    this.file = file;
    this.outil = outil;          // (script, args) -> { champs } ; lève une ErreurStudio sur BLOQUE
    this.journal = journal;
    this.maintenant = maintenant;
    this.enCours = null;
    this.minuterie = null;
  }

  demarrer(premierDans = 60e3) {
    if (!declinaisonsActives(this.config)) return;
    this.premier = setTimeout(() => this.verifier().catch(() => {}), premierDans);
    this.premier.unref?.();
    this.minuterie = setInterval(() => this.verifier().catch(() => {}), VERIFIER_MS);
    this.minuterie.unref?.();
  }

  arreter() {
    clearTimeout(this.premier);
    if (this.minuterie) clearInterval(this.minuterie);
    this.minuterie = null;
  }

  verifier() {
    if (this.enCours) return this.enCours;
    this.enCours = (async () => {
      try {
        if (!declinaisonsActives(this.config)) return { fait: false, pourquoi: "inactif" };
        if (!existe(path.join(this.config.depot, "outils", "declinaisons.py"))) return { fait: false, pourquoi: "outil_absent" };
        const lundi = semaineDue(this.config, this.maintenant());
        if (!lundi) return { fait: false, pourquoi: "pas_du" };
        // Les chiffres : le fichier du bac à sable ou des tests, sinon Instagram (lecture seule). En simulation sans
        // chiffres, la semaine attend (rien n'est marqué fait sans avoir regardé).
        const source = sourceStats(this.config);
        if (!source) return { fait: false, pourquoi: "sans_chiffres" };
        const args = ["choisir", "--semaine", lundi, ...(source === "fichier" ? ["--stats", this.config.stats.fichier] : [])];
        const r = await this.outil("declinaisons.py", args);
        const slugs = String(r.champs?.slugs || "").split(",").filter(Boolean);
        this.journal("declinaisons_semaine", { semaine: lundi, retenus: slugs.length, examines: Number(r.champs?.examines ?? 0) });
        if (slugs.length && !this.file.actions.some((a) => a.type === "declinaisons" && a.semaine === lundi)) {
          this.file.ajouterDeclinaisons(lundi, slugs);
        }
        return { fait: true, semaine: lundi, slugs };
      } catch (e) {
        this.journal("declinaisons_impossible", { code: e?.code || null, erreur: String(e?.message || e).slice(0, 200) });
        return { fait: false, pourquoi: "erreur" };
      } finally {
        this.enCours = null;
      }
    })();
    return this.enCours;
  }
}
