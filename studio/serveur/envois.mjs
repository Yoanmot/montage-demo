// La programmation en arrière-plan de « Poster » (studio de Yoan, 22/12/2026 : « dès qu'on programme, les cartes vont à
// leur place, l'envoi se fait en fond, une alerte s'il y a un souci »). Module pur : aucune lecture de disque.
//
// Un envoi est une action « publication » de la file (STUDIO_HOME/file.json) avec un champ `envoi` : où chaque contenu
// part ({ <slug>: { titre, format, quand } } ou, pour un test d'accroches, { essais: [{ id, quand }] }). Le résultat de
// chaque contenu y est noté à la fin (`resultats`), et ce que Yoan a lu (`vus`). Après un redémarrage pendant l'envoi,
// l'action est « interrompu » (file.mjs) : la programmation lue dans les fichiers fait foi. Rien n'est retenu en mémoire.

// Ce qui est parti comme prévu : rien à dire, la carte est à sa place.
const BONS = new Set(["programmé", "publié"]);
// Ce qui n'est pas parti : la carte revient dans les prêts, avec l'alerte et « Réessayer ».
const ECHECS = new Set(["bloque", "erreur", "pas_envoye"]);

// Où part chaque contenu du récapitulatif pris (r : celui de reserverRecap), d'après le clic (quands, tests).
export function placements(r, quands = {}, tests = {}) {
  const o = {};
  for (const el of r?.elements || []) {
    const base = { titre: el.titre || el.slug, format: el.type === "carrousel" ? "carrousel" : el.type === "youtube" ? "youtube" : "reel" };
    const t = tests?.[el.slug];
    if (el.test?.possible && t?.choix === "test" && Array.isArray(el.test.versions)) {
      const qs = t.quands && typeof t.quands === "object" ? t.quands : {};
      const jour = /^\d{4}-\d{2}-\d{2}$/.test(t.jour || "") ? t.jour : el.test.jour;
      o[el.slug] = { ...base, essais: el.test.versions.map((v, i) => ({ id: v.id,
        quand: typeof qs[v.id] === "string" && qs[v.id] ? qs[v.id] : `${jour} ${el.test.horaires?.[i] || "09:00"}` })) };
    } else {
      const q = typeof quands?.[el.slug] === "string" ? quands[el.slug] : el.quand;
      o[el.slug] = { ...base, quand: q || "maintenant" };
    }
  }
  return o;
}

// Le résultat d'un contenu (tel que confirmer le rend) : « bon » (rien à dire), « echec » (pas parti) ou « a_voir » (parti
// avec quelque chose à lire : simulation, une plateforme refusée, le mot pas branché...).
export function genreResultat(res) {
  if (!res) return null;
  if (BONS.has(res.statut)) return "bon";
  if (ECHECS.has(res.statut)) return "echec";
  return "a_voir";
}

// L'envoi d'un contenu pour sa carte : { etat: "en_cours" | "echec" | "a_voir", id, ... } ou null. actions : la file ;
// stade : le stade lu dans les fichiers (un envoi coupé dont le contenu est programmé est parti : rien à dire).
export function envoiDeCarte(slug, actions = [], stade = null) {
  let a = null;
  for (let i = actions.length - 1; i >= 0 && !a; i--) if (actions[i]?.type === "publication" && actions[i].envoi?.[slug]) a = actions[i];
  if (!a) return null;
  const p = a.envoi[slug];
  const place = p.essais ? { essais: p.essais } : { quand: p.quand };
  if (a.statut === "en_cours") return { etat: "en_cours", id: a.id, ...place };
  if ((a.vus || []).includes(slug)) return null;
  if (a.statut === "erreur") {
    if (["programme", "publie"].includes(stade)) return null;
    return { etat: "echec", id: a.id, ...place, resultat: { slug, statut: "erreur", ...(a.interrompu ? { interrompu: true } : {}),
      message: a.interrompu ? "Le studio s'est fermé pendant l'envoi, et ce post n'est pas dans ta programmation. Réessaie."
        : `Pas programmé : ${a.erreur || "il y a eu un souci pendant l'envoi."}` } };
  }
  const res = (a.resultats || []).find((x) => x.slug === slug) || null;
  const g = genreResultat(res);
  if (!g || g === "bon") return null;
  return { etat: g, id: a.id, ...place, resultat: res };
}
