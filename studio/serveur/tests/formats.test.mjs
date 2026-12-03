// Repères de format (03/12/2026) : onglets en choix multiple, plateforme d'un contenu, icônes prêtes pour plus tard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FORMATS, formatsActifs, basculerFormat, plateformeDe, svgFormat } from "../../interface/app/formats.js";

const tous = ["reel", "carrousel", "story", "youtube"];
const liste = (s) => [...s].sort().join(",");

test("onglets : depuis Tout un clic isole, puis chaque clic allume ou éteint, tout éteint ou tout allumé revient à Tout", () => {
  let s = new Set();
  s = basculerFormat(s, "youtube", tous); assert.equal(liste(s), "youtube");
  s = basculerFormat(s, "story", tous); assert.equal(liste(s), "story,youtube");
  s = basculerFormat(s, "youtube", tous); assert.equal(liste(s), "story");
  s = basculerFormat(s, "story", tous); assert.equal(s.size, 0, "tout éteint : Tout");
  s = basculerFormat(new Set(["reel", "carrousel", "story"]), "youtube", tous); assert.equal(s.size, 0, "tout allumé : Tout");
  assert.equal(basculerFormat(new Set(["reel"]), "tous", tous).size, 0);
  // Deux formats (aujourd'hui) : Reels, puis Carrousels, revient à Tout.
  assert.equal(basculerFormat(new Set(["reel"]), "carrousel", ["reel", "carrousel"]).size, 0);
});

test("formats : seuls reel et carrousel ont un onglet ; story et YouTube sont prêts (nom, plateforme, icône)", () => {
  assert.deepEqual(formatsActifs().map((f) => f.id), ["reel", "carrousel"]);
  for (const f of FORMATS) assert.match(svgFormat(f.id), /^<svg class="ico-format"[^>]*aria-hidden="true"/);
  assert.equal(plateformeDe({ format: "reel" }), "instagram");
  assert.equal(plateformeDe({ format: "story" }), "instagram");
  assert.equal(plateformeDe({ format: "youtube" }), "youtube");
  assert.equal(plateformeDe({ format: "reel", plateforme: "youtube" }), "youtube", "la plateforme écrite sur le contenu l'emporte");
});

test("icônes : le thème de Romain a ses dessins (R4) pour reel et carrousel, Yoan et le témoin gardent les communs", () => {
  for (const id of ["reel", "carrousel"]) {
    assert.notEqual(svgFormat(id, 14, "romain"), svgFormat(id, 14, "yoan"), `${id} : dessin propre à Romain`);
    assert.equal(svgFormat(id, 14, "yoan"), svgFormat(id), `${id} : Yoan inchangé`);
    assert.equal(svgFormat(id, 14, "temoin"), svgFormat(id));
  }
  assert.equal(svgFormat("story", 14, "romain"), svgFormat("story"), "un format absent du jeu garde le dessin commun");
});
