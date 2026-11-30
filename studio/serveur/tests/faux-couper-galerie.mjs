#!/usr/bin/env node
// Fausse brique de transcription pour la Galerie d'abord : « transcrire <lien> » écrit <nom>-montage/words.json à côté du
// lien, avec le texte que FAUX_COUPER_TEXTES (JSON { "IMG_1.MOV": "Ce que je dis..." }) donne au nom d'origine du fichier
// de la Galerie (lu dans sa fiche) ; rien pour un fichier absent de la table.
import fs from "node:fs";
import path from "node:path";
const [quoi, lien] = process.argv.slice(2);
if (quoi !== "transcrire" || !lien) process.exit(2);
let nom = null;
try {
  const reel = fs.realpathSync(lien);
  const id = path.basename(reel).replace(/\.[^.]+$/, "");
  nom = JSON.parse(fs.readFileSync(path.join(path.dirname(path.dirname(reel)), "fiches", `${id}.json`), "utf8")).nom_origine;
} catch { /* inconnu */ }
let table = {};
try { table = JSON.parse(process.env.FAUX_COUPER_TEXTES || "{}"); } catch { /* vide */ }
const dossier = path.join(path.dirname(lien), `${path.parse(lien).name}-montage`);
fs.mkdirSync(dossier, { recursive: true });
const mots = String(table[nom] || "").split(/\s+/).filter(Boolean).map((text) => ({ text }));
fs.writeFileSync(path.join(dossier, "words.json"), JSON.stringify({ words: mots }));
