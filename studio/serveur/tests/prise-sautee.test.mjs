// Un contenu dont toutes les prises ont été sautées (studio de Yoan, 2026-12-03). Yoan avait mis un reel dans un plan, n'en
// a tourné aucune prise (« Je ne la fais pas » sur chacune) et a validé la fin du tournage : la carte passait « tourné,
// à choisir ». Fin du plan validée, ce contenu n'a pas été tourné : il revient « brief validé », sort de ce plan (liste des
// tournages, fichiers attendus, « déjà filmé ») et peut entrer dans un prochain plan. Une partie seulement sautée : tourné.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { monde } from "./aide.mjs";
import { construireCartes, listeTournages, lireTournage } from "../lecture.mjs";
import { dejaFilme } from "../tournage.mjs";
import { contenusSautes, contenusDuPlan } from "../../rangement/lib/commun.mjs";

const mondes = [];
after(() => { for (const m of mondes) m.nettoyer(); });

const A = "rien-de-tourne", B = "tourne-en-partie", C = "remplace-par-un-autre";
const PLAN = {
  version: 1, id: "2026-11-30-1417", cree_le: "2026-11-30T14:17:00+01:00", contenus: [A, B, C], duree_estimee_min: 20,
  prises: [
    { n: 1, type: "face", contenus: [{ slug: A }] },
    { n: 2, type: "face", contenus: [{ slug: B }] },
    { n: 3, type: "face", contenus: [{ slug: C }] },
    { n: 4, type: "b-roll", contenus: [{ slug: A, usages: [{ phrase: "Le même coaching.", mouvement: 1 }] }] },
    { n: 5, type: "b-roll", contenus: [{ slug: B, usages: [{ phrase: "Pas la même vie.", mouvement: 1 }] }] },
    { n: 6, type: "b-roll", deja_en_bibliotheque: "clip-1", contenus: [{ slug: A }] },
    { n: 7, type: "b-roll", contenus: [{ slug: C, usages: [{ phrase: "Le même plan.", mouvement: 1 }] }] },
  ],
};

function preparer({ galerie = true, valide_le = "2026-11-30T15:45:12+01:00" } = {}) {
  const m = monde({ config: {} });
  mondes.push(m);
  if (galerie) m.config.galerieDAbord = true;
  for (const s of [A, B, C]) {
    const texte = `# ${s}\n\n## Script\n\nUne phrase.\n`;
    m.ecrire(`depot/contenus/${s}/script.md`, texte);
    m.contenu(s, { valide: m.valider(s, texte) });
  }
  m.json(`depot/tournages/${PLAN.id}.json`, PLAN);
  m.ecrire(`depot/tournages/${PLAN.id}.md`, "# Plan\n");
  // A : tout sauté (la photo de bibliothèque n'est pas à filmer). B : sa face faite, son b-roll sauté. C : sa face
  // sautée parce que la prise 2 est « le même plan », son b-roll sauté aussi.
  m.json(`studio/tournages/${PLAN.id}.json`, {
    version: 1, coches: [2], sautees: [1, 3, 4, 5, 7], memes: { 3: 2 }, envoi: true, verification: null, valide_le, rangement: null,
  });
  return m;
}

const carte = (m, slug) => construireCartes(m.config, {}).find((c) => c.slug === slug);

test("contenusSautes : seulement fin validée, toutes les prises à filmer sautées, sans « même plan »", () => {
  const suivi = { valide_le: "2026-11-30T15:45:12+01:00", sautees: [1, 3, 4, 5, 7], memes: { 3: 2 } };
  assert.deepEqual([...contenusSautes(PLAN, suivi)], [A]);
  assert.deepEqual([...contenusSautes(PLAN, { ...suivi, valide_le: null })], [], "plan en cours : rien ne change");
  assert.deepEqual([...contenusSautes(PLAN, { ...suivi, memes: {} })], [A, C], "sans le même plan, C n'a rien de tourné");
  assert.deepEqual([...contenusSautes(PLAN, { ...suivi, sautees: [] })], []);
  assert.deepEqual([...contenusSautes(PLAN, null)], []);
});

test("fin validée, tout sauté : « brief validé », hors du plan ; une partie sautée : « tourné, à choisir »", () => {
  const m = preparer();
  const a = carte(m, A);
  assert.equal(a.stade, "valide");
  assert.equal(a.libelle, "brief validé");
  assert.equal(a.tournage_id, undefined, "plus rattaché au plan qu'il n'a pas tourné");
  assert.ok(!a.tourne);
  for (const s of [B, C]) {
    const c = carte(m, s);
    assert.equal(c.stade, "tournage_prevu", s);
    assert.equal(c.libelle, "tourné, à choisir", s);
    assert.equal(c.tournage_id, PLAN.id, s);
  }
  const t = listeTournages(m.config).find((x) => x.id === PLAN.id);
  assert.deepEqual(t.contenus, [B, C], "la liste des tournages ne le compte plus");
  assert.deepEqual(lireTournage(m.config, PLAN.id).contenus.map((c) => c.slug), [B, C]);
  assert.deepEqual(contenusDuPlan(m.config, PLAN), [B, C]);
  assert.equal(dejaFilme(m.config, [{ ...PLAN, fichier: `${PLAN.id}.json` }], A, [{ type: "b-roll", phrase: "Le même coaching." }]), false,
    "un plan de son brief peut encore se retirer");
  assert.equal(dejaFilme(m.config, [{ ...PLAN, fichier: `${PLAN.id}.json` }], B, [{ type: "b-roll", phrase: "Pas la même vie." }]), true);
});

test("plan pas encore validé : le contenu reste « à tourner »", () => {
  const m = preparer({ valide_le: null });
  const a = carte(m, A);
  assert.equal(a.stade, "tournage_prevu");
  assert.equal(a.libelle, "à tourner");
  assert.equal(a.tournage_id, PLAN.id);
  assert.deepEqual(listeTournages(m.config).find((x) => x.id === PLAN.id).contenus, [A, B, C]);
});

test("remis dans un prochain plan : « à tourner » dans le nouveau plan", () => {
  const m = preparer();
  const id = "2026-12-03-1000";
  m.json(`depot/tournages/${id}.json`, { ...PLAN, id, cree_le: "2026-12-03T10:00:00+01:00", contenus: [A], prises: [PLAN.prises[0]] });
  const a = carte(m, A);
  assert.equal(a.stade, "tournage_prevu");
  assert.equal(a.libelle, "à tourner");
  assert.equal(a.tournage_id, id);
});

test("sans la Galerie d'abord (Romain) : même règle, le contenu revient « brief validé »", () => {
  const m = preparer({ galerie: false });
  m.config.galerieDAbord = false;
  assert.equal(carte(m, A).stade, "valide");
  assert.equal(carte(m, B).stade, "tournage_prevu");
  assert.equal(carte(m, B).libelle, "à tourner");
});

// Le cas vu chez Yoan le 19/12/2026 (« Mets l'IA... », tournage 2026-12-15-1541) : sa face caméra sautée, mais un b-roll
// commun avec un autre reel coché pour cet autre reel. Il passait « tourné, à choisir » sans aucune prise de sa vidéo.
// Ce qui compte : la face caméra s'il en a une ; sinon les prises filmées pour lui seul ; sinon toutes.
const D = "face-sautee-broll-commun", E = "voisin-tourne", F = "sans-face-propre-saute", G = "sans-face-que-du-commun";
const PLAN2 = {
  version: 1, id: "2026-12-15-1541", cree_le: "2026-12-15T15:41:00+01:00", contenus: [D, E, F, G], duree_estimee_min: 30,
  prises: [
    { n: 1, type: "face", contenus: [{ slug: E }] },
    { n: 2, type: "b-roll", contenus: [{ slug: E, usages: [{ phrase: "Le déclic.", mouvement: 1 }] }, { slug: D, usages: [{ phrase: "Mon studio.", mouvement: 1 }] }, { slug: F }, { slug: G }] },
    { n: 3, type: "face", contenus: [{ slug: D }] },
    { n: 4, type: "b-roll", contenus: [{ slug: D, usages: [{ phrase: "Une vidéo par jour.", mouvement: 1 }] }] },
    { n: 5, type: "b-roll", contenus: [{ slug: F, usages: [{ phrase: "Rien que pour lui.", mouvement: 1 }] }] },
  ],
};
function preparer2({ galerie = true } = {}) {
  const m = monde({ config: {} });
  mondes.push(m);
  m.config.galerieDAbord = galerie;
  for (const s of [D, E, F, G]) {
    const texte = `# ${s}\n\n## Script\n\nUne phrase.\n`;
    m.ecrire(`depot/contenus/${s}/script.md`, texte);
    m.contenu(s, { valide: m.valider(s, texte) });
  }
  m.json(`depot/tournages/${PLAN2.id}.json`, PLAN2);
  m.ecrire(`depot/tournages/${PLAN2.id}.md`, "# Plan\n");
  m.json(`studio/tournages/${PLAN2.id}.json`, {
    version: 1, coches: [1, 2], sautees: [3, 4, 5], memes: {}, envoi: true, verification: null, valide_le: "2026-12-15T16:09:57+01:00", rangement: null,
  });
  return m;
}

test("face caméra sautée, b-roll commun tourné pour un autre : pas tourné, hors du plan, prêt pour un prochain", () => {
  const suivi = { valide_le: "2026-12-15T16:09:57+01:00", sautees: [3, 4, 5], memes: {} };
  assert.deepEqual([...contenusSautes(PLAN2, suivi)], [D, F]);
  for (const galerie of [true, false]) {
    const m = preparer2({ galerie });
    const d = carte(m, D);
    assert.equal(d.stade, "valide", `galerie ${galerie}`);
    assert.equal(d.libelle, "brief validé");
    assert.ok(!d.tourne, "jamais « tourné, à choisir »");
    assert.equal(d.tournage_id, undefined);
    assert.equal(carte(m, F).stade, "valide", "sans face : sa prise à lui sautée");
    for (const s of [E, G]) assert.equal(carte(m, s).tournage_id, PLAN2.id, s);
    if (galerie) for (const s of [E, G]) assert.equal(carte(m, s).libelle, "tourné, à choisir", s);
    assert.deepEqual(listeTournages(m.config).find((x) => x.id === PLAN2.id).contenus, [E, G]);
    // Remis dans un nouveau plan : « à tourner ».
    const id = "2026-12-20-1000";
    m.json(`depot/tournages/${id}.json`, { ...PLAN2, id, cree_le: "2026-12-20T10:00:00+01:00", contenus: [D], prises: [PLAN2.prises[2]] });
    assert.equal(carte(m, D).libelle, "à tourner");
    assert.equal(carte(m, D).tournage_id, id);
  }
});
