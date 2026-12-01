// Changer ce qui est programmé (01/12) : proposition écrite par une session, confirmée au clic, périmée d'elle-même ; boutons
// directs ; arrêt à la première erreur ; fermé chez Romain ; les vraies écritures refusées aux sessions.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { preparer, proposer, enAttente, clore, appliquer, programmes } from "../../publication/changements.mjs";
import { listePlateformes } from "../../publication/plateformes.mjs";
import { consigneStudio, refusCommuns } from "../reglages.mjs";
import { chargerClient } from "../client.mjs";
import { Publication } from "../publication.mjs";
const OUTIL = fileURLToPath(new URL("../../publication/changements.mjs", import.meta.url));
let home, depot;
const reg = (o) => { fs.mkdirSync(path.join(depot, "publications"), { recursive: true });
  fs.writeFileSync(path.join(depot, "publications/registre.json"), JSON.stringify({ version: 1, publications: o })); };
const prog = (quand, id) => ({ statut: "programmé", plateformes: { instagram: { statut: "programmé", zernio_post: id, prevu_le: quand } } });
const BASE = () => ({ a: prog("2098-12-02 18:30", "p1"), b: prog("2098-12-03 18:30", "p2"), c: { statut: "publié", plateformes: { instagram: { statut: "publié", zernio_post: "p3" } } } });
before(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), "chg-")); depot = path.join(home, "head-of-content");
  fs.mkdirSync(path.join(depot, "contenus/a"), { recursive: true }); fs.writeFileSync(path.join(depot, "contenus/a/etat.json"), JSON.stringify({ titre: "Titre A" })); reg(BASE()); });
after(() => fs.rmSync(home, { recursive: true, force: true }));
const INV = [{ slug: "a", action: "deplacer", a: "2098-12-03 18:30" }, { slug: "b", action: "deplacer", a: "2098-12-02 18:30" }];

test("préparer : seulement du programmé, dates à venir, pas deux fois", () => {
  assert.deepEqual(programmes(depot).map((x) => x.slug), ["a", "b"]);
  assert.equal(preparer(INV, depot)[0].de, "2098-12-02 18:30");
  for (const [d, code] of [[[{ slug: "c", action: "retirer" }], "PAS_PROGRAMME"], [[INV[0], INV[0]], "DOUBLE"], [[], "RIEN_A_CHANGER"],
    [[{ slug: "a", action: "deplacer", a: "2020-01-01 10:00" }], "DATE_PASSEE"], [[{ slug: "a", action: "deplacer", a: "demain" }], "DATE_ILLISIBLE"],
    [[{ slug: "a", action: "deplacer", a: "2098-12-02 18:30" }], "MEME_DATE"], [[{ slug: "a", action: "publier" }], "ACTION"]]) {
    assert.throws(() => preparer(d, depot), (e) => e.code === code, code);
  }
});

test("proposition : par la commande, affichée, périmée si la programmation change, close une seule fois", () => {
  const conf = path.join(home, "studio.config.json"); fs.writeFileSync(conf, JSON.stringify({ depot_hoc: depot }));
  const s = execFileSync("node", [OUTIL, "proposer", "--config", conf, "--deplacer", "a", "2098-12-03 18:30", "--deplacer", "b", "2098-12-02 18:30"], { encoding: "utf8" });
  assert.match(s, /« Titre A » passe de .*2 décembre.* à .*3 décembre à 18 h 30/);
  const p = enAttente(home, depot);
  assert.equal(p.phrases.length, 2);
  reg({ ...BASE(), a: prog("2098-12-05 18:30", "p1") });
  assert.equal(enAttente(home, depot), null);
  reg(BASE());
  assert.equal(clore(home, "autre", "confirme"), false);
  assert.equal(clore(home, p.id, "confirme"), true);
  assert.equal(enAttente(home, depot), null);
  assert.equal(clore(home, p.id, "confirme"), false);
  const r = spawnSync("node", [OUTIL, "proposer", "--config", conf, "--retirer", "c"], { encoding: "utf8" });
  assert.equal(r.status, 2); assert.match(r.stdout, /BLOQUE PAS_PROGRAMME/);
});

const VRAI = { publication: { simulation: false }, client: { zernio: { compte: "ia.yoan" } } };
test("appliquer : déplace puis l'autre ; s'arrête à la première erreur et dit ce qui reste ; simulation sans écriture", async () => {
  const vus = [];
  const ok = await appliquer(preparer(INV, depot), VRAI, { executer: async (args, o) => { vus.push([args, o.ecriture]); return { code: 0, sortie: "DEPLACE x\nFAIT\n" }; } });
  assert.equal(ok.complet, true);
  assert.deepEqual(vus[0], [["deplacer", "a", "--quand", "2098-12-03 18:30", "--envoyer", "--pousser"], true]);
  let n = 0;
  const ko = await appliquer(preparer(INV, depot), VRAI, { executer: async () => { n++; return { code: 1, sortie: "BLOQUE a n'est plus programmé (état published)\n" }; } });
  assert.equal(n, 1); assert.equal(ko.complet, false);
  assert.match(ko.message, /il n'est plus programmé.*L'autre changement n'a pas été fait/s);
  const sim = await appliquer(preparer([{ slug: "a", action: "retirer" }], depot), { publication: { simulation: true } },
    { executer: async (args, o) => { assert.deepEqual(args, ["deprogrammer", "a"]); assert.equal(o.ecriture, false); return { code: 0, sortie: "SIMULATION_OK\n" }; } });
  assert.equal(sim.simulation, true);
});

test("fermé sans le réglage (témoin) ; ouvert et annoncé chez Yoan et Romain ; les écritures réelles refusées aux sessions", async () => {
  const temoin = chargerClient({ id: "temoin" }), romain = chargerClient({ id: "romain" }), yoan = chargerClient({ id: "yoan" });
  assert.equal(temoin.changer_programmation, false); assert.equal(romain.changer_programmation, true); assert.equal(yoan.changer_programmation, true);
  const p = new Publication({ config: { client: temoin, home, depot }, file: null });
  assert.equal(p.proposition(), null);
  await assert.rejects(() => p.changer(INV), (e) => e.statut === 404 || e.code === "INTROUVABLE");
  assert.match(consigneStudio("Yoan", "Yoan", true), /changements\.mjs/);
  assert.doesNotMatch(consigneStudio("Romain", "Yoan", false), /changements\.mjs/);
  for (const c of [romain, yoan]) for (const x of ["deplacer", "deprogrammer"]) assert.ok(refusCommuns(c).includes(`Bash(*zernio.py ${x}*--envoyer*)`));
  assert.deepEqual(listePlateformes({ statut: "annulé", plateformes: { instagram: { statut: "annulé" } } }), []);
});
