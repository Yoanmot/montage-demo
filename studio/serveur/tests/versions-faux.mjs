// Aide des tests des versions d'essai (test d'accroches, lot C, 19/12/2026) : un contenu face caméra à versions posé dans
// un monde de test, avec les outils du head of content qui suivent (faux brief.py qui rend la fixture de `brief.py lire`,
// zernio.py avec son mot), le faux versions.py et un maître dont versions.json est une fixture commune.
import fs from "node:fs";
import path from "node:path";
import { ICI } from "./aide.mjs";

export const FIXTURES = path.resolve(ICI, "../../tests-communs/test-accroches");
export const FAUX_VERSIONS = path.join(ICI, "faux-versions.py");
export const SLUG = "ton-tableur-te-fait-perdre-des-clients";
export const MAITRE = "rush-montage";
export const fixture = (nom) => JSON.parse(fs.readFileSync(path.join(FIXTURES, nom), "utf8"));
export const texteFixture = (nom) => fs.readFileSync(path.join(FIXTURES, nom), "utf8");

// Les outils du head of content (mots VERSIONS_ESSAI et TEST_ACCROCHES). brief.py lire rend outils/faux-lire/<slug>.json.
export function outilsAccroches(m) {
  m.ecrire("depot/outils/brief.py", `"""Faux outil du brief. VERSIONS_ESSAI : section des versions d'essai."""
import json, os, sys
if len(sys.argv) >= 3 and sys.argv[1] == "lire":
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), "faux-lire", sys.argv[2] + ".json")
    if os.path.exists(f):
        print(open(f, encoding="utf-8").read())
        sys.exit(0)
    print(json.dumps({"slug": sys.argv[2], "genre": "reel"}))
    sys.exit(0)
print("BLOQUE USAGE")
sys.exit(2)
`);
  m.ecrire("copie-mac/outils/zernio.py", `"""Zernio. TEST_ACCROCHES : essais, relevés, verdict."""\n`);
}

// Le contenu face caméra des fixtures (script à versions, lecture du brief), sans rien tourné.
export function contenuAVersions(m, { slug = SLUG } = {}) {
  m.contenu(slug, { titre: "Ton tableur te fait perdre des clients" });
  m.ecrire(`depot/contenus/${slug}/script.md`, texteFixture("script-versions-face.md"));
  m.json(`depot/outils/faux-lire/${slug}.json`, { ...fixture("brief-lire-face.json"), slug });
}

// Le maître du montage : versions.json (fixture d'état, sans `a_jour`, calculé par le studio) et un aperçu minimal.
export function maitre(m, etat = "versions-etat-compose.json", { slug = SLUG, apercu = true } = {}) {
  const base = `Contenu/${slug}/face/${MAITRE}`;
  const vj = fixture(etat);
  for (const v of Object.values(vj.versions)) delete v.a_jour;
  m.json(`${base}/versions/versions.json`, vj);
  if (apercu) {
    m.json(`${base}/apercu/apercu.json`, { version: 1, fps: 30, images: 988, couches: ["coupes"],
      camera: { fichier: "apercu/camera.mp4", largeur: 720, hauteur: 1280 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
    m.ecrire(`${base}/apercu/camera.mp4`, "video");
  }
  m.ecrire(`Contenu/${slug}/face/rush.mov`, "video");
  return { dossier: path.join(m.racine, base), vj };
}

// Toutes les parties vues pour leur empreinte actuelle (sauf celles de `sauf`).
export function toutVoir(m, vj, { slug = SLUG, sauf = [] } = {}) {
  const parties = {};
  for (const [k, p] of Object.entries(vj.parties)) if (!sauf.includes(k)) parties[k] = { le: "2026-12-20T15:00:00+01:00", empreinte: p.empreinte };
  m.json(`Contenu/${slug}/face/${MAITRE}/versions/vues-apercu.json`, { version: 1, parties });
}
