// La page « Poster » en calendrier (direction A validée par Yoan le 04/12/2026, réglage `poster_calendrier` du fichier
// du client ; Romain garde l'ancienne page tant que Yoan ne la lui donne pas). Module pur, sans page : le serveur
// l'importe (filtres enregistrés) et les tests le jouent seul.
//
// - La grille : des semaines entières, du lundi au dimanche. Par défaut 4 semaines : la précédente, la courante et les
//   deux suivantes. Les autres périodes : 2 semaines (la courante et la suivante), le mois (les semaines qui le
//   couvrent) et 3 mois (ce mois et les deux suivants). La navigation avance d'une semaine (périodes en semaines) ou
//   d'un mois (périodes en mois).
// - Dans chaque case : ce qui est publié (avec ses vues, lues dans les chiffres d'Instagram), ce qui est programmé
//   (heure, plateformes), et les déclinaisons prévues (« à poster vers le », en pointillé), plus ce que Yoan est en train
//   de régler (« nouveau »). Rien n'est deviné : l'état vient des cartes du serveur (registre des publications) et des
//   chiffres.
// - Les filtres (période, statut, format, plateforme) s'écrivent côté serveur (STUDIO_HOME/poster-filtres.json) : ce
//   qui est décoché est noté dans `sans`, pour qu'un format ou une plateforme ajouté plus tard soit coché d'office.

export const FUSEAU = "Europe/Zurich";
const fJour = new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" });
export function jourDe(date = new Date()) { return fJour.format(date); }

// Jour + n, calculé à midi UTC (aucun changement d'heure ne fait sauter ou doubler un jour).
export function plusJours(jour, n) {
  const [a, m, d] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n, 12)).toISOString().slice(0, 10);
}
const jourSemaine = (jour) => new Date(`${jour}T12:00:00Z`).getUTCDay(); // 0 = dimanche
export function lundiDe(jour) { return plusJours(jour, -((jourSemaine(jour) + 6) % 7)); }
function premierDuMois(jour, decalageMois = 0) {
  const [a, m] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + decalageMois, 1, 12)).toISOString().slice(0, 10);
}
function dernierDuMois(jour) {
  const [a, m] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0, 12)).toISOString().slice(0, 10);
}

export const PERIODES = [
  { id: "2s", nom: "2 semaines", unite: "semaine" },
  { id: "4s", nom: "4 semaines", unite: "semaine" },
  { id: "mois", nom: "Mois", unite: "mois" },
  { id: "3m", nom: "3 mois", unite: "mois" },
];
export const STATUTS = [
  { id: "publie", nom: "Publiés" },
  { id: "programme", nom: "Programmés" },
  { id: "a_poster", nom: "À poster" },
  { id: "declinaison", nom: "Déclinaisons" },
];
export const PLATEFORMES = [
  { id: "instagram", nom: "Instagram", court: "IG" },
  { id: "tiktok", nom: "TikTok", court: "TT" },
  { id: "youtube", nom: "YouTube", court: "YT" },
];
const NOMS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

// Les semaines montrées : une liste de lundis, chacun avec ses 7 jours. `decalage` : semaines (ou mois) depuis aujourd'hui.
export function semaines(auj, periode = "4s", decalage = 0) {
  const p = PERIODES.find((x) => x.id === periode) ? periode : "4s";
  const lundi = lundiDe(auj);
  let debut, n;
  if (p === "2s") { debut = plusJours(lundi, 7 * decalage); n = 2; }
  else if (p === "4s") { debut = plusJours(lundi, 7 * (decalage - 1)); n = 4; }
  else {
    const premier = premierDuMois(auj, decalage);
    const dernier = dernierDuMois(p === "mois" ? premier : premierDuMois(premier, 2));
    debut = lundiDe(premier);
    n = Math.round((Date.parse(`${lundiDe(dernier)}T12:00:00Z`) - Date.parse(`${debut}T12:00:00Z`)) / (7 * 864e5)) + 1;
  }
  const liste = Array.from({ length: n }, (_, i) => {
    const l = plusJours(debut, 7 * i);
    return { lundi: l, jours: Array.from({ length: 7 }, (_, k) => plusJours(l, k)) };
  });
  return { periode: p, debut, fin: plusJours(debut, 7 * n - 1), semaines: liste };
}

// « 23 nov. au 20 déc. » ; l'année seulement si elle n'est pas celle d'aujourd'hui.
export function jourCourtFr(jour, auj = null) {
  const [a, m, d] = jour.split("-").map(Number);
  const annee = auj && Number(auj.slice(0, 4)) !== a ? ` ${a}` : "";
  return `${d === 1 ? "1er" : d} ${MOIS[m - 1]}${annee}`;
}
export function textePeriode(debut, fin, auj = null) { return `${jourCourtFr(debut, auj)} au ${jourCourtFr(fin, auj)}`; }

// Le nom d'une ligne de la grille : « Semaine dernière », « Cette semaine », « Semaine prochaine », sinon les dates.
export function nomSemaine(lundi, auj) {
  const ici = lundiDe(auj);
  if (lundi === plusJours(ici, -7)) return "Semaine dernière";
  if (lundi === ici) return "Cette semaine";
  if (lundi === plusJours(ici, 7)) return "Semaine prochaine";
  const fin = plusJours(lundi, 6);
  const [, m1, d1] = lundi.split("-").map(Number);
  const [, m2, d2] = fin.split("-").map(Number);
  return m1 === m2 ? `${d1} au ${d2} ${MOIS[m2 - 1]}` : `${d1} ${MOIS[m1 - 1]} au ${d2} ${MOIS[m2 - 1]}`;
}

// ---------------------------------------------------------------- filtres

// Défaut d'origine : 4 semaines, tout coché. `formats` : ceux du client (un format inconnu ne se décoche pas).
export function filtresParDefaut() { return { periode: "4s", sans: { statuts: [], formats: [], plateformes: [] } }; }

// Ce qui arrive (fichier, requête) -> un objet propre ; tout ce qui est faux retombe sur le défaut.
export function normaliserFiltres(x, { formats = ["reel", "carrousel", "youtube"] } = {}) {
  const d = filtresParDefaut();
  if (!x || typeof x !== "object" || Array.isArray(x)) return d;
  const liste = (v, permis) => (Array.isArray(v) ? [...new Set(v.map(String).filter((k) => permis.includes(k)))].sort() : []);
  const sans = x.sans && typeof x.sans === "object" ? x.sans : {};
  return {
    periode: PERIODES.some((p) => p.id === x.periode) ? x.periode : d.periode,
    sans: {
      statuts: liste(sans.statuts, STATUTS.map((s) => s.id)),
      formats: liste(sans.formats, formats),
      plateformes: liste(sans.plateformes, PLATEFORMES.map((p) => p.id)),
    },
  };
}
export function estDefaut(f) {
  const d = filtresParDefaut();
  return f.periode === d.periode && !f.sans.statuts.length && !f.sans.formats.length && !f.sans.plateformes.length;
}
// Combien de choses s'écartent du défaut d'origine (le bouton « Filtres » le montre discrètement).
export function ecartsAuDefaut(f) {
  return (f.periode !== "4s" ? 1 : 0) + f.sans.statuts.length + f.sans.formats.length + f.sans.plateformes.length;
}

// ---------------------------------------------------------------- le contenu de la grille

const QUAND_RE = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/;
export function lireQuand(q) {
  const m = QUAND_RE.exec(String(q || ""));
  return m ? { jour: m[1], heure: m[2] ? `${m[2]}:${m[3]}` : null } : null;
}
const plateformeFormat = (format) => (format === "youtube" ? "youtube" : "instagram");

// Les éléments de la grille, par jour. `nouveaux` : Map slug -> quand ("AAAA-MM-JJ HH:MM") des contenus en réglage.
// Rend { jours: Map jour -> [element], parSemaine: Map lundi -> { vues, programmes, declinaisons, publies } }.
// `deplaces` : Map slug -> quand des programmés en cours de déplacement (proposition pas encore confirmée) : chacun est
// montré à sa nouvelle place (`deplace`), et une trace (`genre: "parti"`) reste à l'ancienne, hors des totaux.
// `envois` (« Poster » de Yoan, 22/12/2026) : Map slug -> { quand } | { essais: [{ id, quand }] } des contenus en train de
// partir en arrière-plan : chacun est montré à sa place tout de suite (`envoi`), avec les mêmes clés que le post ou les
// essais qu'il deviendra (la carte ne saute pas quand l'envoi finit). Un contenu déjà à sa place (programmé, test en
// cours) n'est pas montré deux fois.
export function elementsCalendrier({ cartes = [], stats = null, nouveaux = new Map(), deplaces = new Map(), envois = new Map(), filtres = filtresParDefaut(), debut, fin }) {
  const sans = filtres.sans;
  const vuesDe = new Map();
  for (const p of stats?.publications || []) if (p.slug && typeof p.vues === "number") vuesDe.set(p.slug, Math.max(vuesDe.get(p.slug) || 0, p.vues));
  const elements = [];
  const slugsCartes = new Set();
  for (const c of cartes) {
    if (c.slug) slugsCartes.add(c.slug);
    // Test d'accroches : chaque essai à son jour et à son heure (22/12/2026 : Yoan les choisit un par un). Un essai annulé
    // ou refusé ne part pas : il n'est pas montré. Un test sans heure par essai (fichier d'avant) garde son bloc unique.
    // Les essais d'un même jour portent la même clé `groupe` : la grille en fait un seul bloc (regrouperParContenu).
    const ta = c.test_accroches;
    if (ta?.jour && TEST_AU_CALENDRIER.includes(ta.etape)) {
      const avecHeure = (ta.versions || []).filter((v) => lireQuand(v.quand)?.heure);
      const n = ta.n || ta.versions?.length || 0;
      if (avecHeure.length) {
        for (const v of avecHeure.filter((x) => !["failed", "annulé"].includes(x.statut))) {
          const q = lireQuand(v.quand);
          const k = Number(String(v.id).slice(1)) || 0;
          elements.push({ genre: "test", cle: `t:${c.slug}:${v.id}`, groupe: `t:${c.slug}:${q.jour}`, slug: c.slug, titre: c.titre, format: "reel", jour: q.jour, heure: q.heure,
            plateformes: ["instagram"], etape: ta.etape, essai: v.id, parti: v.statut === "publié", texte: `version ${k} sur ${n}` });
        }
      } else {
        const hs = ta.horaires || [];
        elements.push({ genre: "test", cle: `t:${c.slug}`, slug: c.slug, titre: c.titre, format: "reel", jour: ta.jour, heure: hs[0] || null,
          plateformes: ["instagram"], etape: ta.etape, texte: texteTest(ta) });
      }
    }
    const env = c.slug ? envois.get(c.slug) : null;
    if (env && !["programme", "publie"].includes(c.stade) && !TEST_AU_CALENDRIER.includes(ta?.etape)) {
      if (Array.isArray(env.essais)) {
        const n = env.essais.length;
        for (const [i, v] of env.essais.entries()) {
          const q = lireQuand(v.quand);
          const k = Number(String(v.id).slice(1)) || i + 1;
          if (q) elements.push({ genre: "test", cle: `t:${c.slug}:${v.id}`, groupe: `t:${c.slug}:${q.jour}`, slug: c.slug, titre: c.titre, format: "reel", jour: q.jour, heure: q.heure,
            plateformes: ["instagram"], etape: "programme", essai: v.id, parti: false, texte: `version ${k} sur ${n}`, envoi: true });
        }
      } else {
        const q = lireQuand(env.quand);
        if (q) elements.push({ genre: "programme", cle: c.slug, slug: c.slug, titre: c.titre, format: c.format, jour: q.jour, heure: q.heure,
          plateformes: [plateformeFormat(c.format)], vues: null, souci: null, envoi: true });
      }
      continue;
    }
    if (c.slug && nouveaux.has(c.slug)) {
      const q = lireQuand(nouveaux.get(c.slug));
      if (q) elements.push({ genre: "nouveau", cle: c.slug, slug: c.slug, titre: c.titre, format: c.format, jour: q.jour, heure: q.heure, plateformes: [] });
      continue;
    }
    if (c.stade === "publie" || c.stade === "programme") {
      const q = lireQuand(c.publication_quand);
      if (!q) continue;
      const pl = Array.isArray(c.publication_plateformes) && c.publication_plateformes.length ? c.publication_plateformes : [plateformeFormat(c.format)];
      const vers = c.stade === "programme" && deplaces.has(c.slug) ? lireQuand(deplaces.get(c.slug)) : null;
      if (vers) elements.push({ genre: "parti", cle: `${c.slug}:de`, slug: c.slug, titre: c.titre, format: c.format, jour: q.jour, heure: q.heure, plateformes: pl });
      elements.push({ ...(c.test_accroches?.etape === "gagnante_postee" ? { gagnante: c.test_accroches.verdict?.gagnante || null } : {}),
        genre: c.stade === "publie" ? "publie" : "programme", cle: c.slug, slug: c.slug, titre: c.titre, format: c.format, jour: (vers || q).jour, heure: (vers || q).heure,
        plateformes: pl, vues: c.stade === "publie" ? (vuesDe.has(c.slug) ? vuesDe.get(c.slug) : null) : null, souci: c.stade === "programme" && !/^programmé( |$)/.test(c.libelle || "") ? c.libelle : null,
        ...(vers ? { deplace: true, de: c.publication_quand } : {}) });
    } else if (c.stade === "proposee" && c.declinaison?.poster_vers) {
      elements.push({ genre: "declinaison", cle: `p:${c.proposition_id}`, proposition_id: c.proposition_id, titre: c.titre, format: c.format,
        jour: c.declinaison.poster_vers, heure: null, plateformes: [plateformeFormat(c.format)] });
    }
  }
  // Ce qui est sorti sur Instagram sans passer par le studio : lu dans les chiffres, avec ses vues.
  for (const p of stats?.publications || []) {
    if (p.slug && slugsCartes.has(p.slug)) continue;
    const q = lireQuand(String(p.le || "").replace("T", " "));
    if (!q) continue;
    elements.push({ genre: "publie", cle: `stats:${p.le}:${p.titre || ""}`, slug: null, titre: p.titre || (p.type === "carrousel" ? "Carrousel" : "Reel"),
      format: p.type === "carrousel" ? "carrousel" : "reel", jour: q.jour, heure: q.heure, plateformes: ["instagram"], vues: typeof p.vues === "number" ? p.vues : null, lien: p.lien || null });
  }
  const statutDe = (e) => (e.genre === "nouveau" ? "a_poster" : e.genre === "parti" ? "programme"
    : e.genre === "test" ? (["programme", "en_test"].includes(e.etape) && !e.parti ? "programme" : "publie") : e.genre);
  const visibles = elements.filter((e) => (!debut || e.jour >= debut) && (!fin || e.jour <= fin)
    && (e.genre === "nouveau" || !sans.statuts.includes(statutDe(e)))
    && (e.genre === "nouveau" || !sans.formats.includes(e.format))
    && (e.genre === "nouveau" || e.plateformes.some((p) => !sans.plateformes.includes(p))));
  const ordre = { publie: 0, test: 0.5, programme: 1, parti: 1.5, nouveau: 2, declinaison: 3 };
  visibles.sort((a, b) => String(a.heure || "99").localeCompare(String(b.heure || "99")) || ordre[a.genre] - ordre[b.genre] || String(a.titre).localeCompare(String(b.titre), "fr"));
  const jours = new Map();
  const parSemaine = new Map();
  const testsDeSemaine = new Map(); // lundi -> slugs : un test compte une fois par semaine, quel que soit son nombre d'essais
  for (const e of regrouperParContenu(visibles)) {
    if (!jours.has(e.jour)) jours.set(e.jour, []);
    jours.get(e.jour).push(e);
    if (e.genre === "parti") continue;
    const l = lundiDe(e.jour);
    const s = parSemaine.get(l) || { vues: null, publies: 0, programmes: 0, declinaisons: 0, nouveaux: 0, tests: 0 };
    if (e.genre === "test") {
      const vus = testsDeSemaine.get(l) || new Set();
      if (!vus.has(e.slug)) { vus.add(e.slug); s.tests += 1; }
      testsDeSemaine.set(l, vus);
    }
    if (e.genre === "publie") { s.publies += 1; if (typeof e.vues === "number") s.vues = (s.vues || 0) + e.vues; }
    if (e.genre === "programme") s.programmes += 1;
    if (e.genre === "declinaison") s.declinaisons += 1;
    if (e.genre === "nouveau") s.nouveaux += 1;
    parSemaine.set(l, s);
  }
  return { jours, parSemaine };
}

// Une case par contenu, pas par publication (22/12/2026, Yoan : « 5 essais le même jour = case immense », et les stories
// viendront) : les éléments qui portent la même clé `groupe` (les versions d'un reel d'essai le même jour ; plus tard, les
// stories d'un même contenu) deviennent un seul élément, à la place du premier (la liste est déjà dans l'ordre des
// heures). Il garde les champs du premier, prend `cle` = la clé du groupe, et ajoute `membres` (les éléments d'origine),
// `cles` (leurs clés : l'envol vise le bloc), `heure` et `heure_fin` (première et dernière), `partis` (combien sont partis),
// `parti` (tous partis) et `envoi` (l'un d'eux part en ce moment). Un élément sans `groupe` passe tel quel.
export function regrouperParContenu(liste) {
  const sortie = [];
  const groupes = new Map();
  for (const e of liste) {
    if (!e.groupe) { sortie.push(e); continue; }
    let g = groupes.get(e.groupe);
    if (!g) {
      const { essai, texte, ...premier } = e;
      g = { ...premier, cle: e.groupe, membres: [] };
      groupes.set(e.groupe, g);
      sortie.push(g);
    }
    g.membres.push(e);
  }
  for (const g of groupes.values()) {
    const hs = g.membres.map((m) => m.heure).filter(Boolean);
    g.heure = hs[0] || null;
    g.heure_fin = hs[hs.length - 1] || null;
    g.cles = g.membres.map((m) => m.cle);
    g.partis = g.membres.filter((m) => m.parti).length;
    g.parti = g.partis === g.membres.length;
    g.envoi = g.membres.some((m) => m.envoi) || undefined;
    if (!g.envoi) delete g.envoi;
  }
  return sortie;
}

// ---------------------------------------------------------------- programmer

// Ce qui peut se poster d'ici : monté ou mis en page. Une vidéo YouTube part sur YouTube (11/12/2026), seulement chez
// un client dont la chaîne est reliée (config.youtube, posé par relierYoutube au chargement de la configuration).
let youtubeRelie = false;
export function relierYoutube(v) { youtubeRelie = Boolean(v); }
// Un reel en test d'accroches n'est pas prêt pendant le test, ni après le verdict tant que sa gagnante en reel normal
// n'est pas fabriquée et à jour (vue ou pas : « Programmer la V3 en reel normal » s'allume alors).
export const enTestAccroches = (c) => ["programme", "en_test"].includes(c?.test_accroches?.etape)
  || (c?.test_accroches?.etape === "resultat" && !c.test_accroches.gagnante_prete);
// Un contenu en train de partir (envoi en arrière-plan, 22/12/2026) n'est plus prêt : il est déjà à sa place.
export const estPret = (c) => Boolean(c?.slug) && ["monte", "mis_en_page"].includes(c.stade) && !enTestAccroches(c) && c.envoi?.etat !== "en_cours";
// Les étapes d'un test qui ont leur bloc au calendrier (le jour du test).
export const TEST_AU_CALENDRIER = ["programme", "en_test", "resultat", "gagnante_postee"];
// « 5 versions, 9 h à 17 h » (bloc unique d'un test d'avant, sans heure par essai)
const heureCourte = (h) => { const [a, b] = String(h || "").split(":"); return `${Number(a)} h${b && b !== "00" ? ` ${b}` : ""}`; };
export function texteTest(ta) {
  const hs = ta.horaires || [];
  const n = ta.n || hs.length;
  return `${n} version${n > 1 ? "s" : ""}${hs.length ? `, ${heureCourte(hs[0])} à ${heureCourte(hs[hs.length - 1])}` : ""}`;
}
export const estProgrammable = (c, { youtube = youtubeRelie } = {}) => estPret(c) && (c.format !== "youtube" || Boolean(youtube));
export const RAISON_YOUTUBE = "Ta chaîne YouTube n'est pas encore reliée au studio.";

// L'heure habituelle d'un format (réglage du studio), sinon celle de toujours.
export function heureHabituelle(format, heures = {}) {
  return (heures && heures[format]) || (format === "carrousel" ? "12:15" : "18:30");
}

// Lâcher un contenu sur un jour : ce jour, à l'heure habituelle de son format. null : pas posable là (vidéo YouTube sans
// chaîne reliée, jour déjà passé).
export function quandDepose(c, jour, { heures = {}, auj = jourDe(), youtube } = {}) {
  if (!estProgrammable(c, youtube === undefined ? {} : { youtube }) || !/^\d{4}-\d{2}-\d{2}$/.test(jour || "") || jour < auj) return null;
  return `${jour} ${heureHabituelle(c.format, heures)}`;
}

// Le prochain jour habituel libre à partir de `depuis` (inclus). `jours` : noms (« mardi »...) ; vide = tous les jours.
export function prochainJourHabituel(jours, depuis, pris = new Set()) {
  let j = depuis;
  for (let i = 0; i < 60; i++) {
    if ((!jours?.length || jours.includes(NOMS_JOURS[jourSemaine(j)])) && !pris.has(j)) return j;
    j = plusJours(j, 1);
  }
  return depuis;
}

export const MODES_JOURS = [
  { id: "habituels", nom: "Tes jours habituels encore libres" },
  { id: "suite", nom: "Un par jour, à partir de demain" },
  { id: "garder", nom: "Garder le jour de chacun" },
];

// Le bloc « pour les N » : un quand pour chaque contenu du lot. elements : [{ slug, format }] dans l'ordre du panneau ;
// actuels : Map slug -> quand actuel (pour « garder ») ; pris : jours déjà occupés par un programmé (jamais deux posts le
// même jour par ce bloc). Rend une Map slug -> "AAAA-MM-JJ HH:MM".
export function appliquerLot(elements, { mode = "habituels", heures = {}, joursHabituels = [], auj = jourDe(), pris = new Set(), actuels = new Map() } = {}) {
  const r = new Map();
  const occupes = new Set(pris);
  const demain = plusJours(auj, 1);
  let suivant = demain;
  for (const e of elements) {
    const h = heureHabituelle(e.format, heures);
    let jour;
    if (mode === "garder") jour = lireQuand(actuels.get(e.slug))?.jour || prochainJourHabituel(joursHabituels, demain, occupes);
    else if (mode === "suite") { jour = prochainJourHabituel([], suivant, occupes); suivant = plusJours(jour, 1); }
    else jour = prochainJourHabituel(joursHabituels, demain, occupes);
    occupes.add(jour);
    r.set(e.slug, `${jour} ${h}`);
  }
  return r;
}

// Un jour où une déclinaison est prévue : un avertissement, jamais un blocage. Un jour d'essais d'un test d'accroches
// (22/12/2026) : une information, pour dire que le post part quand même normalement (« reel d'essai » pour Yoan).
export function avertissementJour(jour, cartes = []) {
  const d = cartes.filter((c) => c.stade === "proposee" && c.declinaison?.poster_vers === jour);
  const t = d.map((c) => `« ${c.titre} »`).join(" et ");
  const decl = d.length ? `${d.length > 1 ? "Des déclinaisons sont prévues" : "Une déclinaison est prévue"} ce jour-là (${t}). Tu peux garder ce jour, ou en choisir un autre pour ne pas poster deux fois.` : null;
  const parTest = cartes.filter((c) => ["programme", "en_test"].includes(c.test_accroches?.etape))
    .map((c) => ({ titre: c.titre, heures: (c.test_accroches.versions || []).filter((v) => v.statut === "programmé" && lireQuand(v.quand)?.jour === jour).map((v) => lireQuand(v.quand).heure).sort() }))
    .filter((x) => x.heures.length);
  const essais = parTest.flatMap((x) => x.heures).sort();
  const h = essais.map((x) => heureCourte(x));
  const de = parTest.length === 1 ? `de ton reel d'essai « ${parTest[0].titre} »` : "de tes reels d'essai";
  const test = essais.length ? `Ce jour-là, ${essais.length > 1 ? `${essais.length} versions ${de} partent aussi (${h.slice(0, -1).join(", ")} et ${h[h.length - 1]})` : `une version ${de} part aussi (${h[0]})`} : ${essais.length > 1 ? "elles ne vont" : "elle ne va"} qu'aux gens qui ne te suivent pas, ton post part normalement.` : null;
  return [decl, test].filter(Boolean).join(" ") || null;
}

// « 3 contenus, du mardi 8 au dimanche 13 déc. »
export function resumeLot(quands) {
  const jours = [...quands].map((q) => lireQuand(q)?.jour).filter(Boolean).sort();
  if (!jours.length) return "";
  const nom = (j) => `${NOMS_JOURS[jourSemaine(j)]} ${Number(j.slice(8, 10)) === 1 ? "1er" : Number(j.slice(8, 10))}`;
  const n = quands.length;
  const debut = jours[0], fin = jours[jours.length - 1];
  const mois = (j) => MOIS[Number(j.slice(5, 7)) - 1];
  if (debut === fin) return `${n > 1 ? `${n} contenus, le` : "1 contenu, le"} ${nom(debut)} ${mois(debut)}`;
  return `${n} contenus, du ${nom(debut)}${mois(debut) !== mois(fin) ? ` ${mois(debut)}` : ""} au ${nom(fin)} ${mois(fin)}`;
}

// « mar. 8 déc., 18:30 » (en-tête d'un contenu dans le panneau).
const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
export function quandCourt(q) {
  if (q === "maintenant") return "tout de suite";
  const x = lireQuand(q);
  if (!x) return "pas encore de date";
  const [, m, d] = x.jour.split("-").map(Number);
  return `${JOURS_COURTS[jourSemaine(x.jour)]} ${d === 1 ? "1er" : d} ${MOIS[m - 1]}${x.heure ? `, ${x.heure}` : ""}`;
}

// ---------------------------------------------------------------- déplacer un post déjà programmé (05/12/2026)
// Un programmé se glisse sur un autre jour (ou « Déplacer » au clavier) : le studio propose, Yoan confirme d'un clic, et
// ce clic passe par le chemin de « Changer la programmation » (route publication/changer, mêmes contrôles du serveur,
// même outil, même simulation). Réglage : la page en calendrier ET `changer_programmation`.

// Le serveur refuse une date à moins d'un quart d'heure (publication/changements.mjs, preparer) : même seuil, même phrase.
export const DELAI_CHANGER_MS = 15 * 60e3;
export const PHRASE_TROP_TOT = "Choisis une heure dans au moins un quart d'heure.";
export const PHRASE_PART_BIENTOT = "Il part dans un instant, trop tard pour le changer.";

function partiesZurich(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: FUSEAU, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}
// « AAAA-MM-JJ HH:MM » (heure de Zurich) -> instant en ms ; null si illisible ou sans heure.
export function instantZurich(q) {
  const x = lireQuand(q);
  if (!x?.heure) return null;
  const [a, m, d] = x.jour.split("-").map(Number);
  const [h, mi] = x.heure.split(":").map(Number);
  const naif = Date.UTC(a, m - 1, d, h, mi);
  let t = naif;
  for (let i = 0; i < 2; i++) t += naif - partiesZurich(t); // deux passes suffisent autour des changements d'heure
  return Number.isFinite(t) ? t : null;
}

// Un programmé qu'on peut encore déplacer : il ne part pas dans le prochain quart d'heure.
export function estDeplacable(c, maintenant = Date.now()) {
  if (!c?.slug || c.stade !== "programme") return false;
  const t = instantZurich(c.publication_quand);
  return t != null && t >= Number(maintenant) + DELAI_CHANGER_MS;
}

// La proposition affichée avant le clic. carte : le programmé déplacé ; jour, heure : où il irait (heure absente : la
// sienne) ; choix : quand le jour a déjà un programmé, « meme_jour » ou le slug de celui avec qui inverser (null : pas
// encore choisi, rien ne part). Rend { de, a, refus, inchange, occupes, avertissement, memeHeure, changements, phrases }.
// `changements` est exactement ce que le clic envoie (vide tant que la proposition ne peut pas partir).
export function propositionDeplacement({ carte, jour, heure = null, choix = null, cartes = [], maintenant = Date.now() }) {
  const de = carte?.publication_quand || null;
  const h = /^\d{2}:\d{2}$/.test(heure || "") ? heure : (lireQuand(de)?.heure || "18:30");
  const jourOk = /^\d{4}-\d{2}-\d{2}$/.test(jour || "");
  const a = jourOk ? `${jour} ${h}` : null;
  const occupes = jourOk ? cartes.filter((x) => x.slug && x.slug !== carte.slug && x.stade === "programme" && lireQuand(x.publication_quand)?.jour === jour)
    .map((x) => ({ slug: x.slug, titre: x.titre, quand: x.publication_quand, inversable: estDeplacable(x, maintenant) }))
    .sort((x, y) => String(x.quand).localeCompare(String(y.quand))) : [];
  let refus = null;
  if (!estDeplacable(carte, maintenant)) refus = PHRASE_PART_BIENTOT;
  else if (!a || instantZurich(a) == null) refus = "Choisis le nouveau jour.";
  else if (instantZurich(a) < Number(maintenant) + DELAI_CHANGER_MS) refus = PHRASE_TROP_TOT;
  const inchange = !refus && a === de;
  const autre = choix && choix !== "meme_jour" ? occupes.find((o) => o.slug === choix && o.inversable) || null : null;
  const choixValide = !occupes.length || choix === "meme_jour" || Boolean(autre);
  const changements = refus || inchange || !choixValide ? []
    : autre ? [{ slug: carte.slug, action: "deplacer", a }, { slug: autre.slug, action: "deplacer", a: de }]
      : [{ slug: carte.slug, action: "deplacer", a }];
  const memeHeure = choix === "meme_jour" ? occupes.filter((o) => lireQuand(o.quand)?.heure === h).map((o) => o.titre) : [];
  const phrases = changements.map((c) => {
    const t = c.slug === carte.slug ? carte.titre : autre?.titre;
    const avant = c.slug === carte.slug ? de : autre?.quand;
    return `« ${t} » passe ${avant ? `de ${quandCourt(avant)} à` : "au"} ${quandCourt(c.a)}.`;
  });
  return { de, a, refus, inchange, occupes, avertissement: jourOk ? avertissementJour(jour, cartes) : null, memeHeure, changements, phrases,
    choixManquant: !refus && !inchange && !choixValide };
}

// Pendant la proposition, la grille montre où chacun va : slug -> nouveau quand.
export function apercuDeplacement(p) {
  return new Map((p?.changements || []).map((c) => [c.slug, c.a]));
}
