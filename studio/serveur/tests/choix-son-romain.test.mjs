// Le son d'Instagram chez Romain (10/12/2026) : réglage éteint (son compte est relié sans Facebook). Aucune route de
// sons, aucun drapeau dans l'état servi à la page : la section « Son » n'apparaît pas, rien ne change chez lui.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.STUDIO_CLIENT = "romain";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");

let m, s;
before(async () => {
  m = monde();
  const journal = path.join(m.racine, "outils.jsonl");
  const faux = "#!/usr/bin/env python3\nimport json, os, sys\nopen(os.environ['FAUX_OUTILS_LOG'], 'a').write(json.dumps(sys.argv[1:]) + '\\n')\nprint('BLOQUE INCONNU')\nsys.exit(2)\n";
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, faux); m.ecrire(`copie-mac/outils/${n}`, faux); }
  m.env.FAUX_OUTILS_LOG = journal;
  s = await demarrer({ env: m.env, silencieux: true });
});
after(async () => { await s?.arreter("fin"); m?.nettoyer(); });

const lire = (chemin) => fetch(`http://127.0.0.1:${s.config.port}${chemin}`, { headers: { Cookie: `studio=${s.jeton}` } });

test("Romain : aucune route de sons (404), drapeau choix_son faux, aucun appel à l'outil", async () => {
  for (const c of ["/api/sons", "/api/sons/29681284078172916", "/api/sons/29681284078172916/extrait"]) {
    const r = await lire(c);
    assert.equal(r.status, 404, c);
  }
  const e = await (await lire("/api/etat")).json();
  assert.equal(e.config.choix_son, false);
  const j = path.join(m.racine, "outils.jsonl");
  const appels = fs.existsSync(j) ? fs.readFileSync(j, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  assert.ok(appels.every((a) => a[0] !== "sons" && a[0] !== "son"));
});
