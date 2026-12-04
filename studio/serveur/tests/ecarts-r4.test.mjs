// Écarts du thème R4 chez Romain (04/12/2026) : graphiques à la hauteur de R4, axe en chiffres tabulaires (« 1 000 »),
// Envoyer grisé quand il n'y a rien à envoyer. Réglés par le thème de Romain seulement : Yoan et le style commun gardent
// leur aspect (hauteur 112, bouton jamais grisé à vide). Le comportement est prouvé dans le navigateur (rapport).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const lire = (p) => fs.readFileSync(new URL(`../../interface/${p}`, import.meta.url), "utf8");

test("graphiques : hauteur réglable par le thème, 112 et 12 par défaut ; Romain à 96 et 0 (R4), Yoan sans réglage", () => {
  const g = lire("app/graphiques.js");
  assert.match(g, /reglage\("--graph-hauteur", 112\)/);
  assert.match(g, /reglage\("--graph-marge-haut", 12\)/);
  const r = lire("themes/romain.css");
  assert.match(r, /\.tb-carte \.graph-zone \{ min-height: 96px; --graph-hauteur: 96; --graph-marge-haut: 0; \}/);
  assert.match(r, /\.graph-axe \{[^}]*font-variant-numeric: tabular-nums/);
  for (const p of ["themes/yoan.css", "app/style.css"]) assert.doesNotMatch(lire(p), /--graph-hauteur|--graph-marge-haut/, p);
});

test("Envoyer : chat.js pose data-vide (champ vide ou espaces, aucun fichier joint) ; seul le thème de Romain le grise", () => {
  const c = lire("app/chat.js");
  assert.match(c, /toggleAttribute\("data-vide", !this\.champ\.value\.trim\(\) && !this\.joints\.length\)/);
  // Mis à jour à chaque frappe (ajuster), à chaque changement de fichiers joints, et au départ.
  assert.match(c, /ajuster\(\) \{[^\n]*this\.marquerVide\(\); \}/);
  assert.match(c, /dessinerJoints\(\) \{\n[^\n]*\n\s*this\.marquerVide\(\);/);
  assert.match(lire("themes/romain.css"), /\.chat-envoyer\[data-vide\][^{]*\{[^}]*cursor: not-allowed/);
  for (const p of ["themes/yoan.css", "app/style.css"]) assert.doesNotMatch(lire(p), /data-vide/, p);
});
