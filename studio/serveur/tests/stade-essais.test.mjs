// Le stade d'un reel en test d'accroches (retour de Yoan du 22/12/2026 : « le statut est resté en monté » après avoir
// programmé ses essais). Le test vit dans publications/essais/<slug>.json (écrit par zernio.py), pas dans le registre des
// publications : le stade doit le lire. Essais programmés ou en cours : « programme » ; verdict tombé : de nouveau prêt à
// poster (la gagnante en reel normal) ; test annulé : « monte ». Le témoin (client sans test) ne lit jamais ce fichier.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.STUDIO_CLIENT ??= "temoin";
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const { construireCartes } = await import("../lecture.mjs");
const { stade } = await import("../stades.mjs");
const { estPret, elementsCalendrier } = await import("../../interface/app/calendrier.js");

const ICI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(ICI, "../../tests-communs/test-accroches");
const SLUG = "ton-tableur-te-fait-perdre-des-clients";
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n), "utf8"));
const nettoyages = [];
after(() => { for (const f of nettoyages) f(); });

function mondeEssais(client = "temoin-accroches") {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.ecrire("depot/outils/brief.py", '"""Outil du brief. VERSIONS_ESSAI."""\n');
  m.ecrire("copie-mac/outils/zernio.py", '"""Faux zernio.py : TEST_ACCROCHES."""\n');
  m.contenu(SLUG, { titre: "Ton tableur te fait perdre des clients" });
  m.json(`Contenu/${SLUG}/face/versions-brief.json`, fixture("versions-brief-face.json"));
  const vj = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(vj.versions)) delete v.a_jour;
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, vj);
  m.ecrire(`Contenu/${SLUG}/face/rush-monte.mp4`, "video");
  const config = { ...m.config, client: chargerClient({ id: client }) };
  const carte = () => construireCartes(config, {}).find((c) => c.slug === SLUG);
  const essais = (nom) => m.json(`depot/publications/essais/${SLUG}.json`, fixture(nom));
  return { m, config, carte, essais };
}

test("essais programmés : la carte passe « programme », libellé « reel d'essai programmé », hors des prêts, au calendrier", () => {
  const { carte, essais } = mondeEssais();
  assert.equal(carte().stade, "monte", "avant le test : monté");
  essais("essais-programme.json");
  const c = carte();
  assert.equal(c.stade, "programme");
  assert.equal(c.libelle, "reel d'essai programmé");
  assert.equal(estPret(c), false);
  const { jours } = elementsCalendrier({ cartes: [c], debut: "2026-12-14", fin: "2026-12-27" });
  const blocs = [...jours.values()].flat().filter((e) => e.genre === "test");
  assert.equal(blocs.length, 1, "les 5 essais du même jour en un bloc");
  assert.equal(blocs[0].membres.length, 5, "chaque essai dans son bloc");
});

test("essais en cours : « programme », libellé « reel d'essai en cours »", () => {
  const { carte, essais } = mondeEssais();
  essais("essais-en-test-3-sur-5.json");
  const c = carte();
  assert.equal(c.stade, "programme");
  assert.equal(c.libelle, "reel d'essai en cours");
});

test("verdict tombé : de nouveau « monte » (la gagnante se programme en reel normal) ; test annulé : « monte »", () => {
  const { carte, essais } = mondeEssais();
  essais("essais-verdict-net.json");
  assert.equal(carte().stade, "monte");
  essais("essais-annule.json");
  assert.equal(carte().stade, "monte");
});

test("le registre garde la main : un post publié reste « publie » même avec un fichier d'essais", () => {
  const f = { face: ["rush-monte.mp4"], essais: { statut: "en_test" }, publication: { statut: "publié" } };
  assert.equal(stade({ slug: "x", format: "reel", etat: null }, f).stade, "publie");
  assert.equal(stade({ slug: "x", format: "reel", etat: null }, { face: ["rush-monte.mp4"], essais: { statut: "en_test" } }).stade, "programme");
  assert.equal(stade({ slug: "x", format: "reel", etat: null }, { face: ["rush-monte.mp4"], essais: { statut: "verdict" } }).stade, "monte");
});

test("témoin (client sans test d'accroches) : le fichier d'essais n'est pas lu, la carte reste « monte »", () => {
  const { carte, essais } = mondeEssais("temoin");
  essais("essais-programme.json");
  const c = carte();
  assert.equal(c.stade, "monte");
  assert.equal(c.libelle, "monté");
});
