// Reel sans brief (studio de Yoan, 13/12/2026) : un reel « trend » se monte avec les plans choisis dans sa Galerie,
// sans brief. Chez un client à Galerie d'abord, son onglet Montage est là dès l'idée gardée (comme une vidéo YouTube) ;
// sa carte dit « idée gardée » ; le monteur reçoit l'idée et la consigne de ne pas demander de brief. Un script.md réduit
// à sa légende (« - Brief : aucun », écrit par l'outil du brief) n'est pas un brief : la carte ne passe pas « brief à
// relire », le fichier « Brief » montre la légende. Chez Romain (sans Galerie d'abord) : rien ne change.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { monde } from "./aide.mjs";
import { construireCartes, briefDe, reelSansBrief } from "../lecture.mjs";
import { messageAction, ligneScript } from "../file.mjs";

const mondes = [];
after(() => mondes.forEach((m) => m.nettoyer()));
const LOCAL = { actions: [], actives: [], maintenant: new Date() };
const LEGENDE_SEULE = "# Trend\n\n- Format : reel\n- Brief : aucun (reel tourné sans brief : seulement sa légende)\n\n## Légende\n\nMonstre des ténèbres\n";
const par = (cs, slug) => cs.find((c) => c.slug === slug);

test("reel sans brief : Montage dès l'idée gardée chez un client à Galerie d'abord, « idée gardée », jamais chez le témoin", () => {
  const m = monde();
  mondes.push(m);
  m.contenu("trend", { titre: "Trend" });
  let c = par(construireCartes(m.config, LOCAL), "trend");
  assert.deepEqual(c.fichiers, ["idee"], "témoin : comme avant");
  assert.equal(c.libelle, "brief à écrire");
  m.config.galerieDAbord = true;
  c = par(construireCartes(m.config, LOCAL), "trend");
  assert.deepEqual(c.fichiers, ["idee", "montage"]);
  assert.equal(c.stade, "gardee");
  assert.equal(c.libelle, "idée gardée");
  // Sa légende seule (écrite au récapitulatif) : un fichier « Brief », pas « brief à relire ».
  m.ecrire("depot/contenus/trend/script.md", LEGENDE_SEULE);
  c = par(construireCartes(m.config, LOCAL), "trend");
  assert.equal(c.stade, "gardee");
  assert.deepEqual(c.fichiers, ["idee", "brief", "montage"]);
  assert.equal(c.sans_brief, true, "l'arborescence dit « sans brief », pas « validé »");
  const b = briefDe(m.config, "trend", "reel");
  assert.equal(b.sans_brief, true);
  assert.equal(b.legende, "Monstre des ténèbres");
  assert.equal(b.texte, null);
});

test("un vrai brief, ou un script court d'avant sans marqueur : toujours un brief (à relire)", () => {
  const m = monde({ config: { galerie_d_abord: true } });
  mondes.push(m);
  m.config.galerieDAbord = true;
  m.contenu("court");
  m.ecrire("depot/contenus/court/script.md", "# x\n\n## Légende\n\nL.\n");
  m.contenu("plein");
  m.ecrire("depot/contenus/plein/script.md", "# x\n\n- Brief : aucun\n\n## Texte à l'écran\n\nHAUT\n\n## Légende\n\nL.\n");
  const cs = construireCartes(m.config, LOCAL);
  assert.equal(par(cs, "court").stade, "script_ecrit");
  assert.equal(par(cs, "plein").stade, "script_ecrit");
  assert.equal("sans_brief" in briefDe(m.config, "court", "reel"), false);
  assert.equal(reelSansBrief(LEGENDE_SEULE), true);
  assert.equal(reelSansBrief("# x\n\n## Légende\n\nL.\n"), false);
});

test("monteur : un reel sans brief se monte avec son idée et le chat, sans demander de brief ; avec brief, inchangé", () => {
  const m = monde();
  mondes.push(m);
  m.contenu("trend", { titre: "Trend" });
  m.ecrire("depot/contenus/trend/idee.md", "# Trend\n\n- Format : reel, plans filmés avec texte à l'écran\n");
  m.ecrire("Contenu/trend/face/IMG_1.mov", "v");
  m.contenu("reel");
  m.ecrire("depot/contenus/reel/script.md", "# x\n\n## Texte complet\nBonjour.\n");
  m.ecrire("Contenu/reel/face/IMG_2.mov", "v");
  // Témoin (sans Galerie d'abord) : comme avant, le chemin du script.
  assert.match(messageAction({ type: "montage", slug: "trend" }, m.config), /Son script : \S+\/contenus\/trend\/script\.md\n/);
  m.config.galerieDAbord = true;
  const t = messageAction({ type: "montage", slug: "trend" }, m.config);
  assert.match(t, /Son script : aucun\. Pas de brief : reel monté sans brief\. Monte avec son idée \(\S+\/contenus\/trend\/idee\.md\)/);
  assert.match(t, /ne lui demande pas de brief\. Suis « Reel sans brief » de tes consignes\./);
  assert.doesNotMatch(t, /Sa légende est dans/);
  m.ecrire("depot/contenus/trend/script.md", LEGENDE_SEULE);
  assert.match(ligneScript(m.config, "trend"), /Sa légende est dans \S+\/contenus\/trend\/script\.md\.$/);
  // Avec un brief : le chemin, comme avant.
  assert.match(messageAction({ type: "montage", slug: "reel" }, m.config), /Son script : \S+\/contenus\/reel\/script\.md\n/);
});
