// Déplacer un post déjà programmé dans la grille de « Poster » (studio de Yoan, 05/12/2026) : calculs purs de
// calendrier.js. Ce qui est proposé avant le clic (même heure par défaut, heure modifiable), jour déjà pris (inverser ou
// garder les deux, au choix, rien ne part avant), jour d'une déclinaison (avertissement), jour passé ou trop proche
// (refusé avec la phrase et le seuil du serveur), aperçu dans la grille. Les changements rendus sont exactement ce que le
// clic envoie à la route de « Changer la programmation ».
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { preparer } from "../../publication/changements.mjs";
import { dateZurich } from "../../publication/publication.mjs";

const C = await import("../../interface/app/calendrier.js");

// Un « maintenant » fixe : jeudi 3 décembre 2026, 10 h à Zurich.
const MAINTENANT = Date.parse("2026-12-03T09:00:00Z");
const prog = (slug, titre, quand) => ({ slug, titre, format: "reel", stade: "programme", publication_quand: quand, libelle: "programmé" });
const A = prog("clavier", "Le clavier", "2026-12-08 18:30");
const B = prog("idees", "Tes idées", "2026-12-10 18:30");
const BIENTOT = prog("bientot", "Part bientôt", "2026-12-03 10:10");
const PUBLIE = { slug: "vieux", titre: "Vieux", format: "reel", stade: "publie", publication_quand: "2026-12-01 18:30" };
const DECL = { slug: null, proposition_id: "p-1", titre: "Le tableur, en carrousel", format: "carrousel", stade: "proposee", declinaison: { poster_vers: "2026-12-12" } };
const CARTES = [A, B, BIENTOT, PUBLIE, DECL];
const prop = (o) => C.propositionDeplacement({ cartes: CARTES, maintenant: MAINTENANT, ...o });

test("heure de Zurich : même instant que le serveur, y compris aux changements d'heure", () => {
  for (const q of ["2026-12-08 18:30", "2026-03-29 01:30", "2026-03-29 03:30", "2026-10-25 02:30", "2026-10-25 03:30", "2027-07-01 00:05"]) {
    assert.equal(C.instantZurich(q), dateZurich(q).getTime(), q);
  }
  assert.equal(C.instantZurich("2026-12-08"), null);
  assert.equal(C.instantZurich("demain"), null);
});

test("déplaçable : un programmé qui ne part pas dans le prochain quart d'heure, jamais un publié", () => {
  assert.equal(C.estDeplacable(A, MAINTENANT), true);
  assert.equal(C.estDeplacable(BIENTOT, MAINTENANT), false, "part dans 10 minutes");
  assert.equal(C.estDeplacable(prog("x", "X", "2026-12-03 10:16"), MAINTENANT), true, "16 minutes");
  assert.equal(C.estDeplacable(prog("x", "X", "2026-12-03 10:14"), MAINTENANT), false, "14 minutes");
  assert.equal(C.estDeplacable(PUBLIE, MAINTENANT), false);
  assert.equal(C.estDeplacable({ ...A, publication_quand: null }, MAINTENANT), false);
});

test("jour libre : même heure par défaut, une seule demande « deplacer », heure modifiable", () => {
  const p = prop({ carte: A, jour: "2026-12-09" });
  assert.equal(p.refus, null); assert.equal(p.occupes.length, 0);
  assert.deepEqual(p.changements, [{ slug: "clavier", action: "deplacer", a: "2026-12-09 18:30" }]);
  assert.deepEqual(p.phrases, ["« Le clavier » passe de mar. 8 déc., 18:30 à mer. 9 déc., 18:30."]);
  assert.deepEqual(C.apercuDeplacement(p), new Map([["clavier", "2026-12-09 18:30"]]));
  const h = prop({ carte: A, jour: "2026-12-09", heure: "07:05" });
  assert.deepEqual(h.changements, [{ slug: "clavier", action: "deplacer", a: "2026-12-09 07:05" }]);
  // Même jour, autre heure : un déplacement aussi.
  assert.deepEqual(prop({ carte: A, jour: "2026-12-08", heure: "12:00" }).changements, [{ slug: "clavier", action: "deplacer", a: "2026-12-08 12:00" }]);
  // Sa date actuelle : rien à envoyer.
  const meme = prop({ carte: A, jour: "2026-12-08" });
  assert.equal(meme.inchange, true); assert.deepEqual(meme.changements, []);
});

test("jour déjà pris : rien ne part avant le choix ; inverser = deux demandes aux dates échangées ; ou les deux le même jour", () => {
  const p = prop({ carte: A, jour: "2026-12-10" });
  assert.deepEqual(p.occupes, [{ slug: "idees", titre: "Tes idées", quand: "2026-12-10 18:30", inversable: true }]);
  assert.equal(p.choixManquant, true); assert.deepEqual(p.changements, []);
  const inv = prop({ carte: A, jour: "2026-12-10", choix: "idees" });
  assert.deepEqual(inv.changements, [{ slug: "clavier", action: "deplacer", a: "2026-12-10 18:30" }, { slug: "idees", action: "deplacer", a: "2026-12-08 18:30" }]);
  assert.deepEqual(C.apercuDeplacement(inv), new Map([["clavier", "2026-12-10 18:30"], ["idees", "2026-12-08 18:30"]]));
  assert.equal(inv.phrases.length, 2);
  assert.match(inv.phrases[1], /« Tes idées » passe de jeu\. 10 déc\., 18:30 à mar\. 8 déc\., 18:30/);
  // Ce que le serveur fera de cette demande : accepté tel quel (même forme que la consigne « inverser » du head of content).
  const dep = depotDe([A, B]);
  try { assert.deepEqual(preparer(inv.changements, dep, new Date(MAINTENANT)).map((c) => [c.slug, c.de, c.a]), [["clavier", "2026-12-08 18:30", "2026-12-10 18:30"], ["idees", "2026-12-10 18:30", "2026-12-08 18:30"]]); }
  finally { fs.rmSync(path.dirname(dep), { recursive: true, force: true }); }
  const deux = prop({ carte: A, jour: "2026-12-10", choix: "meme_jour" });
  assert.deepEqual(deux.changements, [{ slug: "clavier", action: "deplacer", a: "2026-12-10 18:30" }]);
  assert.deepEqual(deux.memeHeure, ["Tes idées"], "même heure : signalé, pas bloqué");
  assert.deepEqual(prop({ carte: A, jour: "2026-12-10", choix: "meme_jour", heure: "12:15" }).memeHeure, []);
  // Un choix qui ne correspond à rien ne fait rien partir.
  assert.deepEqual(prop({ carte: A, jour: "2026-12-10", choix: "autre" }).changements, []);
});

test("inverser avec un post qui part dans un instant : impossible ; le garder le même jour reste possible", () => {
  const p = prop({ carte: A, jour: "2026-12-03", heure: "20:00" });
  assert.deepEqual(p.occupes.map((o) => [o.slug, o.inversable]), [["bientot", false]]);
  assert.deepEqual(prop({ carte: A, jour: "2026-12-03", heure: "20:00", choix: "bientot" }).changements, []);
  assert.deepEqual(prop({ carte: A, jour: "2026-12-03", heure: "20:00", choix: "meme_jour" }).changements, [{ slug: "clavier", action: "deplacer", a: "2026-12-03 20:00" }]);
});

test("jour passé ou à moins d'un quart d'heure : refusé avec la phrase du serveur ; un programmé qui part bientôt ne bouge pas", () => {
  const passe = prop({ carte: A, jour: "2026-12-02" });
  assert.equal(passe.refus, C.PHRASE_TROP_TOT); assert.deepEqual(passe.changements, []);
  const tot = prop({ carte: A, jour: "2026-12-03", heure: "10:10" });
  assert.equal(tot.refus, C.PHRASE_TROP_TOT);
  assert.equal(prop({ carte: A, jour: "2026-12-03", heure: "10:20" }).refus, null);
  assert.equal(prop({ carte: BIENTOT, jour: "2026-12-09" }).refus, C.PHRASE_PART_BIENTOT);
  assert.equal(prop({ carte: A, jour: null }).refus, "Choisis le nouveau jour.");
  // La phrase est bien celle du serveur.
  const dep = depotDe([A]);
  try { assert.throws(() => preparer([{ slug: "clavier", action: "deplacer", a: "2026-12-03 10:10" }], dep, new Date(MAINTENANT)), (e) => e.message === C.PHRASE_TROP_TOT); }
  finally { fs.rmSync(path.dirname(dep), { recursive: true, force: true }); }
});

test("le jour d'une déclinaison prévue : avertissement, jamais de blocage", () => {
  const p = prop({ carte: A, jour: "2026-12-12" });
  assert.match(p.avertissement, /Une déclinaison est prévue ce jour-là \(« Le tableur, en carrousel »\)/);
  assert.equal(p.changements.length, 1);
});

test("grille : le programmé déplacé à sa nouvelle place, une trace à l'ancienne, sans compter deux fois", () => {
  const sans = C.elementsCalendrier({ cartes: CARTES, debut: "2026-11-30", fin: "2026-12-13" });
  const avec = C.elementsCalendrier({ cartes: CARTES, deplaces: new Map([["clavier", "2026-12-10 07:00"], ["idees", "2026-12-08 18:30"]]), debut: "2026-11-30", fin: "2026-12-13" });
  const du = (r, j) => (r.jours.get(j) || []).map((e) => `${e.genre}:${e.slug}${e.deplace ? ":va" : ""}`);
  assert.deepEqual(du(sans, "2026-12-08"), ["programme:clavier"]);
  assert.deepEqual(du(avec, "2026-12-08"), ["programme:idees:va", "parti:clavier"]);
  assert.deepEqual(du(avec, "2026-12-10"), ["programme:clavier:va", "parti:idees"]);
  assert.equal(avec.jours.get("2026-12-10")[0].heure, "07:00");
  assert.equal(avec.parSemaine.get("2026-12-07").programmes, sans.parSemaine.get("2026-12-07").programmes);
  // Un publié ne se déplace jamais, même demandé.
  const pub = C.elementsCalendrier({ cartes: CARTES, deplaces: new Map([["vieux", "2026-12-09 18:30"]]), debut: "2026-11-30", fin: "2026-12-13" });
  assert.deepEqual(du(pub, "2026-12-01"), ["publie:vieux"]);
  // Les traces suivent le filtre des programmés.
  const f = C.normaliserFiltres({ sans: { statuts: ["programme"] } });
  const filtre = C.elementsCalendrier({ cartes: CARTES, deplaces: new Map([["clavier", "2026-12-09 18:30"]]), filtres: f, debut: "2026-11-30", fin: "2026-12-13" });
  assert.equal(filtre.jours.get("2026-12-08"), undefined);
});

// Un dépôt minimal (registre) pour faire passer une demande au contrôle du serveur.
function depotDe(cartes) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), "dep-"));
  const depot = path.join(racine, "depot");
  fs.mkdirSync(path.join(depot, "publications"), { recursive: true });
  const publications = Object.fromEntries(cartes.map((c, i) => [c.slug, { statut: "programmé", plateformes: { instagram: { statut: "programmé", zernio_post: `p${i}`, prevu_le: c.publication_quand } } }]));
  fs.writeFileSync(path.join(depot, "publications", "registre.json"), JSON.stringify({ version: 1, publications }));
  return depot;
}
