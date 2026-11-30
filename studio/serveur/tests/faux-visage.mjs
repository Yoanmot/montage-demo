#!/usr/bin/env node
// Faux Apple Vision pour les tests de la Galerie d'abord : « --video <fichier de la Galerie> <images...> ». Le nom d'origine
// du fichier (lu dans sa fiche, à côté) donne la largeur du visage vu dans FAUX_VISAGES (JSON { "IMG_1.MOV": 0.3 }) ;
// absent : pas de visage. Même sortie que rangement/lib/visage.py.
import fs from "node:fs";
import path from "node:path";
const a = process.argv.slice(2);
const video = a[0] === "--video" ? a[1] : null;
const images = a[0] === "--video" ? a.slice(2) : a;
let nom = null;
try {
  const reel = fs.realpathSync(video);
  const id = path.basename(reel).replace(/\.[^.]+$/, "");
  nom = JSON.parse(fs.readFileSync(path.join(path.dirname(path.dirname(reel)), "fiches", `${id}.json`), "utf8")).nom_origine;
} catch { /* inconnu */ }
let table = {};
try { table = JSON.parse(process.env.FAUX_VISAGES || "{}"); } catch { /* vide */ }
const l = Number(table[nom] || 0);
process.stdout.write(JSON.stringify({ images: images.map((p) => ({ image: path.basename(p), visages: l > 0 ? [{ l, h: l * 0.6, x: 0.3, y: 0.4 }] : [] })) }));
