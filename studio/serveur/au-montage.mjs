#!/usr/bin/env node
// Le head of content envoie un contenu au montage (studio, 13/12/2026) : il ne monte jamais lui-même. L'outil demande au
// serveur local du studio la route POST /api/cartes/<slug>/au-montage, qui suit le chemin du bouton « Envoyer au montage »
// (mêmes contrôles, action « montage » de la file) ou, pour un montage déjà fait, passe la demande au chat Montage.
// Aucune logique de montage ici : le serveur seul décide (CONTRAT-STUDIO.md, section 12.5).
//
//   node au-montage.mjs <slug> --config "$STUDIO_CONFIG" --message "<ce que le client a demandé>"
//   (--message - : la demande est lue sur l'entrée standard, pour un texte avec des guillemets)
//
// Sortie (une ligne) : OK <file|chat> <phrase à dire au client> (code 0) ; BLOQUE <CODE> <phrase> (code 2).
// Adresse : $STUDIO_ADRESSE (posée par le studio dans chaque session), sinon le port de la configuration. Jeton : le
// fichier `jeton` du dossier du studio (à côté de la configuration), envoyé comme le cookie de la page, jamais affiché.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chargerClient } from "./client.mjs";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function lire(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } }

export function adresseDuStudio(conf, env = process.env) {
  if (env.STUDIO_ADRESSE && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.STUDIO_ADRESSE)) return env.STUDIO_ADRESSE;
  let port = Number(env.STUDIO_PORT || lire(conf)?.port || 0);
  if (!port) { try { port = Number(chargerClient({ env }).port || 0); } catch { port = 0; } }
  return `http://127.0.0.1:${port || 4747}`;
}

function poster(adresse, chemin, jeton, corps) {
  const u = new URL(chemin, adresse);
  const donnees = Buffer.from(JSON.stringify(corps));
  return new Promise((ok, ko) => {
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "POST", timeout: 60000,
      headers: { "Content-Type": "application/json", "Content-Length": donnees.length, Origin: adresse, Cookie: `studio=${jeton}` } }, (res) => {
      let t = "";
      res.setEncoding("utf8");
      res.on("data", (x) => { t += x; });
      res.on("end", () => { let j = null; try { j = JSON.parse(t); } catch { /* corps illisible */ } ok({ statut: res.statusCode, json: j }); });
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("délai"), { code: "DELAI" })));
    req.on("error", ko);
    req.end(donnees);
  });
}

export async function envoyerAuMontage({ slug, message, conf, env = process.env }) {
  if (!conf || !fs.existsSync(conf)) return { ok: false, code: "HORS_STUDIO", phrase: "L'envoi au montage se fait depuis ton studio, sur ton Mac." };
  if (!SLUG.test(String(slug || ""))) return { ok: false, code: "USAGE", phrase: "Je ne trouve pas ce contenu." };
  let jeton = "";
  try { jeton = fs.readFileSync(path.join(path.dirname(path.resolve(conf)), "jeton"), "utf8").trim(); } catch { /* absent */ }
  if (!jeton) return { ok: false, code: "HORS_LIGNE", phrase: "Ton studio n'est pas ouvert : ouvre-le, puis redemande-moi." };
  let r;
  try {
    r = await poster(adresseDuStudio(conf, env), `/api/cartes/${encodeURIComponent(slug)}/au-montage`, jeton, { message: message || "" });
  } catch (e) {
    return { ok: false, code: "HORS_LIGNE", phrase: e.code === "DELAI" ? "Ton studio ne répond pas : réessaie dans un instant." : "Ton studio n'est pas ouvert : ouvre-le, puis redemande-moi." };
  }
  if (r.statut === 200 && r.json) return { ok: true, chemin: r.json.chemin, phrase: r.json.message };
  return { ok: false, code: r.json?.erreur || `HTTP_${r.statut}`, phrase: r.json?.message || "Le montage n'a pas pu partir." };
}

async function cli() {
  const a = process.argv.slice(2);
  let conf = process.env.STUDIO_CONFIG || null, message = null, slug = null;
  while (a.length) {
    const k = a.shift();
    if (k === "--config") conf = a.shift();
    else if (k === "--message") message = a.shift();
    else if (!slug && !k.startsWith("--")) slug = k;
    else { console.log("BLOQUE USAGE commande incomplète : <slug> --message \"<demande>\""); process.exit(2); }
  }
  if (message === "-") message = fs.readFileSync(0, "utf8");
  if (!slug) { console.log("BLOQUE USAGE commande incomplète : <slug> --message \"<demande>\""); process.exit(2); }
  const r = await envoyerAuMontage({ slug, message: message?.trim() || "", conf });
  if (r.ok) { console.log(`OK ${r.chemin} ${r.phrase}`); process.exit(0); }
  console.log(`BLOQUE ${r.code} ${r.phrase}`);
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) cli();
