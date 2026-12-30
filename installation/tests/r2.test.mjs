// Tests de la Galerie en ligne côté installation (contrat 18.2 ter) : r2.sh (bucket, règles de cycle de vie, Worker)
// avec un faux wrangler (npx) et un faux curl, et l'entrée r2 de cles.sh. Aucun réseau, aucun vrai compte.
//   cd installation && node --test tests/r2.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { demarrerFauxR2 } from "../../studio/tests-communs/faux-r2.mjs";

const DEPOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R2SH = path.join(DEPOT, "installation", "r2.sh");
const CLES = path.join(DEPOT, "installation", "cles.sh");

const CREES = [];
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "install-r2-")));
  CREES.push(d);
  return d;
}
process.on("exit", () => { for (const d of CREES) fs.rmSync(d, { recursive: true, force: true }); });

// Faux wrangler : note chaque appel (arguments seulement) et tient un petit état (buckets, règles, Worker, secrets).
const FAUX_NPX = `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const E = process.env.FAUX_WR_ETAT;
const a = process.argv.slice(2).filter((x) => x !== "--yes");
fs.appendFileSync(path.join(E, "appels.jsonl"), JSON.stringify(a) + "\\n");
if (a[0] !== "wrangler") process.exit(9);
const c = a.slice(1);
const lire = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(E, f), "utf8")); } catch { return d; } };
const ecrire = (f, v) => fs.writeFileSync(path.join(E, f), JSON.stringify(v));
const opt = (n) => { const i = c.indexOf(n); return i >= 0 ? c[i + 1] : undefined; };
const jours = (cond) => "after " + cond.maxAge / 86400 + " days";
if (c[0] === "r2" && c[1] === "bucket" && c[2] === "list") {
  for (const b of lire("buckets.json", [])) console.log("name:           " + b + "\\ncreation_date:  2026-12-19T00:00:00.000Z\\n");
} else if (c[0] === "r2" && c[1] === "bucket" && c[2] === "create") {
  const b = lire("buckets.json", []); b.push(c[3]); ecrire("buckets.json", b);
  ecrire("regles-" + c[3] + ".json", [{ id: "Default Multipart Abort Rule", enabled: true, conditions: {},
    abortMultipartUploadsTransition: { condition: { type: "Age", maxAge: 604800 } } }]);
} else if (c[0] === "r2" && c[2] === "lifecycle" && c[3] === "list") {
  console.log("Listing lifecycle rules for bucket '" + c[4] + "'...");
  for (const r of lire("regles-" + c[4] + ".json", [])) {
    const act = [];
    if (r.deleteObjectsTransition) act.push("Expire objects " + jours(r.deleteObjectsTransition.condition));
    for (const t of r.storageClassTransitions || []) act.push("Transition to Infrequent Access " + jours(t.condition));
    if (r.abortMultipartUploadsTransition) act.push("Abort incomplete multipart uploads " + jours(r.abortMultipartUploadsTransition.condition));
    console.log("name:     " + r.id + "\\nenabled:  " + (r.enabled ? "Yes" : "No") + "\\nprefix:   " + (r.conditions.prefix || "(all prefixes)") + "\\naction:   " + act.join(", ") + "\\n");
  }
} else if (c[0] === "r2" && c[2] === "lifecycle" && c[3] === "set") {
  ecrire("regles-" + c[4] + ".json", JSON.parse(fs.readFileSync(opt("--file"), "utf8")).rules);
} else if (c[0] === "deploy") {
  const toml = fs.readFileSync(opt("--config"), "utf8");
  fs.writeFileSync(path.join(E, "wrangler.toml"), toml);
  const nom = /^name = "([^"]+)"/m.exec(toml)[1];
  const w = lire("workers.json", {}); w[nom] = (w[nom] || 0) + 1; ecrire("workers.json", w);
  console.log("Uploaded " + nom + "\\nDeployed " + nom + " triggers\\n  https://" + nom + ".faux-sous-domaine.workers.dev");
} else if (c[0] === "secret" && c[1] === "put") {
  const s = lire("secrets.json", {}); s[c[2]] = fs.readFileSync(0, "utf8"); ecrire("secrets.json", s);
  console.log("Success! Uploaded secret " + c[2]);
} else process.exit(8);
`;
const FAUX_CURL = `#!/bin/bash
printf '%s\\n' "$*" >> "$FAUX_WR_ETAT/curl.log"
echo '{"ok":true}'
`;

function bac() {
  const t = tmp();
  const bin = path.join(t, "bin");
  const etat = path.join(t, "etat");
  fs.mkdirSync(bin);
  fs.mkdirSync(etat);
  fs.writeFileSync(path.join(bin, "npx"), FAUX_NPX, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "curl"), FAUX_CURL, { mode: 0o755 });
  const envf = path.join(t, "r2.env");
  const secrets = { R2_ACCESS_KEY_ID: "ID-NE-PAS-AFFICHER-111", R2_SECRET_ACCESS_KEY: "SECRET-NE-PAS-AFFICHER-222", ENVOI_CODE: "CODE-NE-PAS-AFFICHER-333" };
  fs.writeFileSync(envf, `R2_COMPTE=compte0123\nR2_BUCKET=bucket-essai\nR2_ACCESS_KEY_ID=${secrets.R2_ACCESS_KEY_ID}\nR2_SECRET_ACCESS_KEY=${secrets.R2_SECRET_ACCESS_KEY}\nENVOI_CODE=${secrets.ENVOI_CODE}\n`, { mode: 0o600 });
  const env = { HOME: t, PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, FAUX_WR_ETAT: etat, LANG: "fr_FR.UTF-8" };
  const lancer = (...args) => {
    const r = spawnSync("/bin/bash", [R2SH, envf, ...args], { env, encoding: "utf8", timeout: 60000 });
    return { code: r.status, sortie: (r.stdout || "") + (r.stderr || "") };
  };
  const lire = (f) => JSON.parse(fs.readFileSync(path.join(etat, f), "utf8"));
  const appels = () => fs.readFileSync(path.join(etat, "appels.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { t, etat, envf, secrets, lancer, lire, appels };
}

test("r2.sh : bucket, règles et Worker au 1er passage, rien en double au 2e", () => {
  const b = bac();
  const p1 = b.lancer("--worker", "studio-envoi-essai");
  assert.equal(p1.code, 0, p1.sortie);
  assert.match(p1.sortie, /^CREE bucket bucket-essai$/m);
  assert.match(p1.sortie, /^POSEES regles bucket-essai$/m);
  assert.match(p1.sortie, /^DEPLOYE worker studio-envoi-essai$/m);
  assert.match(p1.sortie, /^SANTE_OK https:\/\/studio-envoi-essai\.faux-sous-domaine\.workers\.dev$/m);

  const p2 = b.lancer("--worker", "studio-envoi-essai");
  assert.equal(p2.code, 0, p2.sortie);
  assert.match(p2.sortie, /^DEJA bucket bucket-essai$/m);
  assert.match(p2.sortie, /^DEJA regles bucket-essai$/m);
  assert.match(p2.sortie, /^SANTE_OK /m);

  const a = b.appels().map((x) => x.slice(1).join(" "));
  assert.equal(a.filter((x) => x.startsWith("r2 bucket create")).length, 1);
  assert.equal(a.filter((x) => x.startsWith("r2 bucket lifecycle set")).length, 1);
  assert.deepEqual(b.lire("buckets.json"), ["bucket-essai"]);
  assert.deepEqual(b.lire("workers.json"), { "studio-envoi-essai": 2 }, "un seul Worker, mis à jour");
  assert.ok(a.some((x) => x === "r2 bucket create bucket-essai --location weur"));

  // Les règles du contrat, la règle par défaut (7 jours) remplacée.
  const regles = b.lire("regles-bucket-essai.json");
  assert.deepEqual(regles.map((r) => r.id).sort(), ["studio-compteurs", "studio-corbeille", "studio-morceaux", "studio-originaux-ia"]);
  const par = Object.fromEntries(regles.map((r) => [r.id, r]));
  assert.equal(par["studio-originaux-ia"].conditions.prefix, "originaux/");
  assert.deepEqual(par["studio-originaux-ia"].storageClassTransitions, [{ condition: { type: "Age", maxAge: 30 * 86400 }, storageClass: "InfrequentAccess" }]);
  assert.equal(par["studio-originaux-ia"].deleteObjectsTransition, undefined, "aucune règle n'efface originaux/");
  assert.equal(par["studio-corbeille"].conditions.prefix, "corbeille/");
  assert.equal(par["studio-corbeille"].deleteObjectsTransition.condition.maxAge, 30 * 86400);
  assert.equal(par["studio-morceaux"].abortMultipartUploadsTransition.condition.maxAge, 86400);
  assert.equal(par["studio-compteurs"].conditions.prefix, "compteurs/");

  // Le Worker : liaison GALERIE sur le bucket, compte du fichier, secrets reçus par l'entrée standard.
  const toml = fs.readFileSync(path.join(b.etat, "wrangler.toml"), "utf8");
  assert.match(toml, /\[\[r2_buckets\]\]\nbinding = "GALERIE"\nbucket_name = "bucket-essai"/);
  assert.match(toml, /^name = "studio-envoi-essai"$/m);
  assert.match(toml, /^R2_BUCKET = "bucket-essai"$/m);
  assert.match(toml, /^account_id = "compte0123"$/m);
  assert.deepEqual(b.lire("secrets.json"), b.secrets);
});

test("r2.sh : aucun secret dans la ligne de commande, la sortie ou le fichier de config", () => {
  const b = bac();
  const r = b.lancer("--worker", "studio-envoi-essai");
  assert.equal(r.code, 0, r.sortie);
  const tout = JSON.stringify(b.appels()) + r.sortie + fs.readFileSync(path.join(b.etat, "curl.log"), "utf8")
    + fs.readFileSync(path.join(b.etat, "wrangler.toml"), "utf8");
  for (const s of Object.values(b.secrets)) assert.ok(!tout.includes(s), `secret visible : ${s.slice(0, 6)}`);
  assert.equal((fs.statSync(b.envf).mode & 0o777).toString(8), "600");
});

test("r2.sh : réglages (bucket, jours) et règles reposées quand ils changent", () => {
  const b = bac();
  let r = b.lancer("--bucket", "autre-bucket", "--ia-jours", "45", "--corbeille-jours", "10");
  assert.equal(r.code, 0, r.sortie);
  assert.match(r.sortie, /^CREE bucket autre-bucket$/m);
  assert.match(r.sortie, /^DEPLOYE worker studio-envoi$/m);
  const par = Object.fromEntries(b.lire("regles-autre-bucket.json").map((x) => [x.id, x]));
  assert.equal(par["studio-originaux-ia"].storageClassTransitions[0].condition.maxAge, 45 * 86400);
  assert.equal(par["studio-corbeille"].deleteObjectsTransition.condition.maxAge, 10 * 86400);
  assert.match(fs.readFileSync(path.join(b.etat, "wrangler.toml"), "utf8"), /bucket_name = "autre-bucket"/);
  // Le fichier de clés n'est pas réécrit par --bucket.
  assert.match(fs.readFileSync(b.envf, "utf8"), /^R2_BUCKET=bucket-essai$/m);
  r = b.lancer("--bucket", "autre-bucket", "--ia-jours", "30", "--corbeille-jours", "10");
  assert.match(r.sortie, /^DEJA bucket autre-bucket$/m);
  assert.match(r.sortie, /^POSEES regles autre-bucket$/m);
});

test("r2.sh : arguments refusés, rien de lancé", () => {
  const b = bac();
  const E = b.envf;
  const cas = [[], ["--worker", "x"], [E, "--worker", "Nom Faux"], [E, "--bucket", "../x"], [E, "--ia-jours", "abc"],
    [E, "--ia-jours", "0"], [E, "--inconnu"], [path.join(b.t, "absent.env")], [E, "--worker"]];
  for (const args of cas) {
    const r = spawnSync("/bin/bash", [R2SH, ...args], { env: { PATH: `${path.join(b.t, "bin")}:/usr/bin:/bin`, FAUX_WR_ETAT: b.etat }, encoding: "utf8" });
    assert.notEqual(r.status, 0, JSON.stringify(args));
  }
  assert.ok(!fs.existsSync(path.join(b.etat, "appels.jsonl")), "wrangler appelé malgré des arguments faux");
});

test("r2.sh : code d'envoi créé s'il manque, gardé ensuite", () => {
  const b = bac();
  fs.writeFileSync(b.envf, fs.readFileSync(b.envf, "utf8").replace(/^ENVOI_CODE=.*\n/m, ""), { mode: 0o600 });
  let r = b.lancer();
  assert.equal(r.code, 0, r.sortie);
  const code = /^ENVOI_CODE=(.+)$/m.exec(fs.readFileSync(b.envf, "utf8"))[1];
  assert.ok(code.length >= 40);
  assert.ok(!r.sortie.includes(code));
  r = b.lancer();
  assert.equal(/^ENVOI_CODE=(.+)$/m.exec(fs.readFileSync(b.envf, "utf8"))[1], code);
  assert.equal(b.lire("secrets.json").ENVOI_CODE, code);
});

// cles.sh r2 : un client isolé avec ou sans réglage `stockage`.
function clientR2(stockage) {
  const t = tmp();
  const maison = path.join(t, "maison");
  fs.mkdirSync(maison);
  const racine = path.join(t, "racine");
  const fichier = path.join(t, "essai.json");
  fs.writeFileSync(fichier, JSON.stringify({ id: "essai", racine, config_claude: `${racine}/claude`, ...(stockage ? { stockage } : {}) }));
  const env = {
    HOME: maison, USER: process.env.USER, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, LANG: "fr_FR.UTF-8",
    STUDIO_CLIENT: "essai", STUDIO_CLIENT_FICHIER: fichier, STUDIO_R2_ENDPOINT: "http://127.0.0.1:9",
  };
  const poser = (entree, ajout = {}) => {
    const r = spawnSync("/bin/bash", [CLES, "--stdin", "r2"], { env: { ...env, ...ajout }, input: entree, encoding: "utf8", timeout: 60000 });
    return (r.stdout || "") + (r.stderr || "");
  };
  return { racine, poser, r2env: path.join(racine, "r2.env") };
}

test("cles.sh r2 : clé posée (600), ENVOI_CODE et les autres lignes gardés, rien d'affiché", () => {
  const c = clientR2({ fournisseur: "r2", compte: "compte0123", bucket: "bucket-essai" });
  fs.mkdirSync(c.racine, { recursive: true });
  fs.writeFileSync(c.r2env, "ENVOI_CODE=code-a-garder\nR2_ACCESS_KEY_ID=ancienne\nAUTRE=x\n", { mode: 0o644 });
  const sortie = c.poser("ID-NEUF-111\nSECRET-NEUF-222\n");
  assert.match(sortie, /CLE_NON_VERIFIEE r2/);
  assert.ok(!sortie.includes("ID-NEUF-111") && !sortie.includes("SECRET-NEUF-222"));
  const lignes = fs.readFileSync(c.r2env, "utf8").trim().split("\n").sort();
  assert.deepEqual(lignes, ["AUTRE=x", "ENVOI_CODE=code-a-garder", "R2_ACCESS_KEY_ID=ID-NEUF-111", "R2_BUCKET=bucket-essai",
    "R2_COMPTE=compte0123", "R2_SECRET_ACCESS_KEY=SECRET-NEUF-222"]);
  assert.equal((fs.statSync(c.r2env).mode & 0o777).toString(8), "600");
  // Reposée une 2e fois : toujours une seule ligne par nom, code d'envoi toujours là.
  c.poser("ID-3\nSECRET-4\n");
  const t = fs.readFileSync(c.r2env, "utf8");
  assert.equal(t.match(/^R2_ACCESS_KEY_ID=/gm).length, 1);
  assert.match(t, /^ENVOI_CODE=code-a-garder$/m);
});

test("cles.sh r2 : vérifiée par une liste signée du bucket (CLE_OK)", async () => {
  const c = clientR2({ fournisseur: "r2", compte: "compte0123", bucket: "bucket-essai" });
  const r2 = await demarrerFauxR2({ dossier: tmp(), bucket: "bucket-essai" });
  try {
    // Lancement asynchrone : le faux R2 tourne dans ce processus (spawnSync bloquerait sa réponse).
    const sortie = await new Promise((ok) => {
      const p = spawn("/bin/bash", [CLES, "--stdin", "r2"], {
        env: { HOME: path.dirname(c.racine), PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, STUDIO_CLIENT: "essai",
          STUDIO_CLIENT_FICHIER: path.join(path.dirname(c.racine), "essai.json"), STUDIO_R2_ENDPOINT: r2.url },
      });
      let stdout = "", stderr = "";
      p.stdout.on("data", (d) => (stdout += d));
      p.stderr.on("data", (d) => (stderr += d));
      p.on("close", () => ok({ stdout, stderr }));
      p.stdin.end("ID-1\nSECRET-2\n");
    });
    assert.match(sortie.stdout, /^CLE_OK r2$/m, sortie.stdout + sortie.stderr);
    assert.ok(r2.journal.some((j) => j.methode === "GET" && j.chemin === "/bucket-essai" && j.requete["list-type"] === "2"));
  } finally {
    await r2.arreter();
  }
});

test("cles.sh r2 : client sans stockage en ligne, refusée, aucun fichier ; jamais demandée sans son nom", () => {
  const c = clientR2(null);
  const sortie = c.poser("ID\nSECRET\n");
  assert.match(sortie, /CLE_INTERDITE r2/);
  assert.ok(!fs.existsSync(c.r2env));
  const apres = fs.readFileSync(CLES, "utf8").split('if [ "${1:-}" = "claude-verifier" ]')[1];
  assert.doesNotMatch(apres, /poser r2|DEJA r2/);
});

test("cles.sh r2 : annulée au 2e champ, rien d'écrit", () => {
  const c = clientR2({ fournisseur: "r2", compte: "compte0123", bucket: "bucket-essai" });
  assert.match(c.poser("ID-SEUL\n\n"), /CLE_ANNULEE r2/);
  assert.ok(!fs.existsSync(c.r2env));
});
