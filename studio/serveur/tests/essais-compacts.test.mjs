// Reels d'essai compacts dans « Poster » (studio de Yoan, 22/12/2026) : une case par contenu au calendrier (les versions
// d'un même jour en un bloc, réutilisable pour les stories), et ce que la ligne repliée du bandeau dit (état court,
// verdict, mini-barres). Le parcours cliqué (WebKit et Chrome) est dans essais-flexibles-clic.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

// essais.js lit le document au chargement (outils.js) : le strict nécessaire pour le jouer dans Node.
globalThis.document ??= { documentElement: { dataset: {} }, createElement: () => ({ setAttribute() {}, append() {}, dataset: {}, style: {} }) };
const C = await import("../../interface/app/calendrier.js");
const E = await import("../../interface/app/essais.js");

const carte = (versions, etape = "programme") => ({ slug: "r", titre: "Le reel", format: "reel", stade: "programme",
  test_accroches: { etape, jour: "2099-01-05", n: versions.length, versions } });

test("regrouperParContenu : un élément par groupe, à la place du premier, les autres intacts ; sans groupe, rien ne change", () => {
  const l = [
    { genre: "publie", cle: "a", jour: "2099-01-05", heure: "08:00" },
    { genre: "test", cle: "t:r:v1", groupe: "g", essai: "v1", texte: "version 1 sur 3", jour: "2099-01-05", heure: "09:00", parti: true },
    { genre: "programme", cle: "b", jour: "2099-01-05", heure: "10:00" },
    { genre: "test", cle: "t:r:v2", groupe: "g", essai: "v2", texte: "version 2 sur 3", jour: "2099-01-05", heure: "11:00", parti: false, envoi: true },
    { genre: "story", cle: "s1", groupe: "h", jour: "2099-01-05", heure: "12:00" },
  ];
  const r = C.regrouperParContenu(l);
  assert.deepEqual(r.map((e) => e.cle), ["a", "g", "b", "h"]);
  const g = r[1];
  assert.deepEqual([g.heure, g.heure_fin, g.partis, g.parti, g.envoi, g.cles], ["09:00", "11:00", 1, false, true, ["t:r:v1", "t:r:v2"]]);
  assert.equal("essai" in g, false, "le bloc n'est pas un essai");
  assert.deepEqual(g.membres.map((m) => m.essai), ["v1", "v2"]);
  assert.deepEqual(r[3].membres.map((m) => m.cle), ["s1"], "un groupe d'un seul élément reste un bloc");
  assert.equal("envoi" in r[3], false);
  assert.deepEqual(C.regrouperParContenu([l[0], l[2]]), [l[0], l[2]]);
  assert.equal(l[1].cle, "t:r:v1", "la liste d'origine n'est pas touchée");
});

test("calendrier : 5 versions le même jour = un bloc de la hauteur d'un post ; étalées = un bloc par jour ; le post normal à part", () => {
  const vs = ["09:00", "11:00", "13:00", "15:00", "17:00"].map((h, i) => ({ id: `v${i + 1}`, quand: `2099-01-05 ${h}`, statut: "programmé" }));
  const normal = { slug: "n", titre: "Un post", format: "reel", stade: "programme", publication_quand: "2099-01-05 18:30" };
  const { jours, parSemaine } = C.elementsCalendrier({ cartes: [carte(vs), normal], debut: "2099-01-05", fin: "2099-01-11" });
  const j = jours.get("2099-01-05");
  assert.deepEqual(j.map((e) => [e.genre, e.cle, e.heure]), [["test", "t:r:2099-01-05", "09:00"], ["programme", "n", "18:30"]]);
  assert.equal(j[0].membres.length, 5);
  assert.equal(j[0].heure_fin, "17:00");
  assert.equal(parSemaine.get("2099-01-05").tests, 1);
  assert.equal(parSemaine.get("2099-01-05").programmes, 1);
  // Étalées sur deux jours (essais-flexibles) : un bloc par jour ; une version annulée n'est pas montrée.
  const v2 = vs.map((v, i) => (i === 2 ? { ...v, quand: "2099-01-06 08:00" } : i === 4 ? { ...v, statut: "annulé" } : v));
  const k = C.elementsCalendrier({ cartes: [carte(v2)], debut: "2099-01-05", fin: "2099-01-11" }).jours;
  assert.deepEqual([...k.entries()].sort().map(([d, l]) => [d, l.map((e) => e.membres.map((m) => m.essai).join(","))]),
    [["2099-01-05", ["v1,v2,v4"]], ["2099-01-06", ["v3"]]]);
  // Filtre « Publiés » décoché : les versions parties quittent le bloc, les autres restent.
  const v3 = vs.map((v, i) => (i < 2 ? { ...v, statut: "publié" } : v));
  const f = { periode: "4s", sans: { statuts: ["publie"], formats: [], plateformes: [] } };
  const b = C.elementsCalendrier({ cartes: [carte(v3, "en_test")], filtres: f, debut: "2099-01-05", fin: "2099-01-11" }).jours.get("2099-01-05");
  assert.deepEqual(b[0].membres.map((m) => m.essai), ["v3", "v4", "v5"]);
});

test("avertissement du jour : le nom du reel d'essai, plus jamais « test d'accroches »", () => {
  const vs = [{ id: "v1", quand: "2099-01-05 09:00", statut: "programmé" }, { id: "v2", quand: "2099-01-05 11:30", statut: "programmé" }];
  assert.equal(C.avertissementJour("2099-01-05", [carte(vs)]),
    "Ce jour-là, 2 versions de ton reel d'essai « Le reel » partent aussi (9 h et 11 h 30) : elles ne vont qu'aux gens qui ne te suivent pas, ton post part normalement.");
  assert.equal(C.avertissementJour("2099-01-05", [carte(vs.slice(0, 1))]),
    "Ce jour-là, une version de ton reel d'essai « Le reel » part aussi (9 h) : elle ne va qu'aux gens qui ne te suivent pas, ton post part normalement.");
});

test("ligne repliée : état court, verdict court, mini-barres (vide, partie, chiffre, meneuse)", () => {
  const t = { etape: "en_test", partis: 2, vivants: 3, verdict_prevu: "2026-12-23 19:30",
    versions: [{ id: "v1", statut: "publié" }, { id: "v2", statut: "publié" }, { id: "v3", statut: "programmé" }] };
  assert.equal(E.etatCourt(t), "En test, 2 sur 3");
  assert.equal(E.verdictCourt(t), "Verdict mer. 19 h 30");
  assert.deepEqual(E.etatsVersions(t).map((x) => [x.id, x.etat, x.tete]), [["v1", "parti", false], ["v2", "parti", false], ["v3", "attente", false]]);
  assert.equal(E.etatCourt({ ...t, etape: "programme" }), "Programmé");
  // Les chiffres arrivés : la part qui reste rapportée à la meilleure ; la meneuse est la meilleure tant qu'il n'y a pas
  // de verdict, puis la gagnante du verdict.
  const c = { ...t, versions: [{ id: "v1", statut: "publié", reste: 30 }, { id: "v2", statut: "publié", reste: 60 }, { id: "v3", statut: "annulé" }] };
  assert.deepEqual(E.etatsVersions(c).map((x) => [x.id, x.etat, x.part, x.tete]), [["v1", "chiffre", 0.5, false], ["v2", "chiffre", 1, true], ["v3", "retire", null, false]]);
  const r = { ...c, etape: "resultat", verdict: { gagnante: "v1", net: false } };
  assert.deepEqual(E.etatsVersions(r).filter((x) => x.tete).map((x) => x.id), ["v1"]);
  assert.equal(E.etatCourt(r), "Résultat prêt");
  assert.equal(E.verdictCourt(r), "V1 en tête");
  assert.equal(E.verdictCourt({ ...r, verdict: { gagnante: "v2", net: true } }), "V2 gagne");
  assert.equal(E.verdictCourt({ ...r, etape: "gagnante_postee" }), "V1 repartie en reel normal");
});

test("textes de l'interface : « reel d'essai » et « versions », jamais « test d'accroches »", () => {
  assert.equal(E.resumeEssais({ n: 2, versions: [{ quand: "2099-01-05 09:00" }, { quand: "2099-01-05 11:00" }] }), "2 versions lundi 5 janvier, 9 h et 11 h");
  assert.equal(E.nomVersion({ essai: true, numero: 2 }), "Version 2");
  assert.equal(E.erreurLegende(""), "Chaque version a besoin de sa légende.");
  assert.equal(C.texteTest({ n: 5, horaires: ["09:00", "17:00"] }), "5 versions, 9 h à 17 h");
});
