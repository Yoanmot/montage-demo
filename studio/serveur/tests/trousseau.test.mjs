// Chaque Chrome lancé par le studio, l'installation ou une brique a son propre profil (--user-data-dir) : sans
// trousseau factice, macOS affiche « Trousseau introuvable : impossible de trouver un trousseau pour stocker
// Chrome » à chaque lancement (vu chez Yoan le 29/11/2026, fenêtres « Tes notes » et du studio). Chaque lancement
// passe donc --use-mock-keychain et --password-store=basic, juste à côté de son profil.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = fileURLToPath(new URL("../../..", import.meta.url));
const DOSSIERS = ["studio", "installation", "skills", "agents"];
const EXTENSIONS = /\.(mjs|js|cjs|sh|ps1|py)$/;

function fichiers(d) {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return ["node_modules", "tests", ".git"].includes(e.name) ? [] : fichiers(p);
    return EXTENSIONS.test(e.name) ? [p] : [];
  });
}

test("trousseau : chaque Chrome lancé avec son profil a le trousseau factice", () => {
  const lancements = [];
  for (const f of DOSSIERS.flatMap((d) => fichiers(path.join(RACINE, d)))) {
    const lignes = fs.readFileSync(f, "utf8").split("\n");
    lignes.forEach((l, i) => {
      // Un argument de lancement (pas la relecture d'une ligne de commande, ni un commentaire, ni un motif de `case` qui
      // reconnaît une fenêtre de tournage dans la liste des processus : garde.sh, commun.sh).
      if (!/--user-data-dir=/.test(l) || /\.includes\(|^\s*(\/\/|#)|^\s*\*"--user-data-dir=/.test(l)) return;
      const autour = lignes.slice(Math.max(0, i - 3), i + 4).join("\n");
      lancements.push({ ou: `${path.relative(RACINE, f)}:${i + 1}`, ok: /--use-mock-keychain/.test(autour) && /--password-store=basic/.test(autour) });
    });
  }
  const attendus = ["studio/serveur/fenetres.mjs", "studio/serveur/vignettes.mjs", "studio/lancement/ouvrir.sh", "studio/lancement/fabriquer-icone.sh"];
  for (const a of attendus) assert.ok(lancements.some((x) => x.ou.startsWith(`${a}:`)), `lancement de Chrome attendu dans ${a}`);
  assert.deepEqual(lancements.filter((x) => !x.ok).map((x) => x.ou), [], "sans trousseau factice");
});
