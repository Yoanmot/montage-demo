#!/usr/bin/env node
// Accès du Mac au bucket R2 du client, avec la clé du Mac (jamais affichée).
// Usage : node r2-mac.mjs <r2.env> lister [préfixe]
//         node r2-mac.mjs <r2.env> effacer <clé>...
// Sert aux essais du lot 0 (vérifier l'arrivée des envois de l'iPhone, effacer les objets d'essai).
import { readFileSync } from "node:fs";
import { presigner } from "./sigv4.mjs";

const [fichier, commande, ...args] = process.argv.slice(2);
if (!fichier || !commande) {
  console.error("Usage : r2-mac.mjs <r2.env> lister [préfixe] | effacer <clé>...");
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(fichier, "utf8")
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const base = {
  hote: `${env.R2_COMPTE}.r2.cloudflarestorage.com`,
  cleId: env.R2_ACCESS_KEY_ID,
  secret: env.R2_SECRET_ACCESS_KEY,
  expire: 300,
};

function balises(xml, nom) {
  return [...xml.matchAll(new RegExp(`<${nom}>([\\s\\S]*?)</${nom}>`, "g"))].map((m) => m[1]);
}

async function lister(prefixe = "") {
  const objets = [];
  let suite = null;
  do {
    const requete = { "list-type": "2", prefix: prefixe };
    if (suite) requete["continuation-token"] = suite;
    const url = await presigner({ ...base, methode: "GET", chemin: `/${env.R2_BUCKET}`, requete });
    const r = await fetch(url);
    const xml = await r.text();
    if (!r.ok) throw new Error(`Liste refusée (${r.status}) : ${balises(xml, "Message")[0] || ""}`);
    for (const c of balises(xml, "Contents"))
      objets.push({
        cle: balises(c, "Key")[0],
        taille: Number(balises(c, "Size")[0]),
        date: balises(c, "LastModified")[0],
      });
    suite = balises(xml, "IsTruncated")[0] === "true" ? balises(xml, "NextContinuationToken")[0] : null;
  } while (suite);
  return objets;
}

async function effacer(cle) {
  const url = await presigner({ ...base, methode: "DELETE", chemin: `/${env.R2_BUCKET}/${cle}` });
  const r = await fetch(url, { method: "DELETE" });
  if (!r.ok && r.status !== 204) throw new Error(`Effacement refusé (${r.status}) pour ${cle}`);
}

if (commande === "lister") {
  console.log(JSON.stringify(await lister(args[0] || ""), null, 1));
} else if (commande === "effacer") {
  for (const cle of args) {
    await effacer(cle);
    console.log(`effacé : ${cle}`);
  }
} else {
  console.error(`Commande inconnue : ${commande}`);
  process.exit(2);
}
