// « Tes notes » (studio de Yoan, 29/11/2026) : pour un reel en écran partagé, une petite fenêtre à part, en haut de
// l'écran juste sous la webcam, avec les points du brief pour improviser. Elle n'est jamais dans la fenêtre de la
// mindmap : l'enregistreur ne capture que celle-ci, les notes restent hors de la vidéo.
//
// La page est un fichier autonome (aucun script, aucune requête) écrit dans <home>/notes/<slug>.html, ouvert dans une
// fenêtre d'appli de Chrome à son profil à part (sa taille et sa place sont alors celles qu'on lui donne), sinon dans le
// navigateur par défaut. Ce qu'elle montre : la section en points du brief quand il y en a une (« En points », « Points
// à dire », « Bullet points »), sinon le texte complet, un morceau par ligne.
import fs from "node:fs";
import path from "node:path";

const normaliser = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/’/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
const POINTS = /^(en points|points|version en points|bullet points|script bullet|script en points)/;

// Les lignes des notes : { lignes: [texte | ""], source: "points" | "texte" } ("" = un blanc entre deux paragraphes).
export function notesDuScript(md) {
  const sections = new Map();
  let cle = null, dansCode = false;
  for (const ligne of String(md || "").replace(/\r\n/g, "\n").split("\n")) {
    if (/^```/.test(ligne)) dansCode = !dansCode;
    const m = !dansCode && /^##\s+(.+?)\s*$/.exec(ligne);
    if (m) {
      const t = normaliser(m[1]);
      cle = POINTS.test(t) ? "points" : t.startsWith("texte complet") ? "texte" : null;
      if (cle && !sections.has(cle)) sections.set(cle, []);
      continue;
    }
    if (cle) sections.get(cle).push(ligne);
  }
  const nettoyer = (l, puce) => (puce ? l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "") : l).trim();
  for (const source of ["points", "texte"]) {
    const brut = sections.get(source) || [];
    const lignes = [];
    for (const l of brut) {
      const t = nettoyer(l, source === "points");
      if (!t) { if (lignes.length && lignes.at(-1) !== "") lignes.push(""); continue; }
      lignes.push(t);
    }
    while (lignes.at(-1) === "") lignes.pop();
    if (lignes.length) return { lignes, source };
  }
  return { lignes: [], source: null };
}

// Échappé, et une espace insécable devant « ? ! : ; » (jamais un signe seul en début de ligne).
const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
  .replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");

// La page : gros texte clair sur fond sombre, rien d'autre. Le titre de la fenêtre (« Tes notes ») la distingue de la
// mindmap dans la liste des fenêtres de l'enregistreur.
export function pageNotes({ lignes, source }) {
  const corps = lignes.length
    ? (source === "points"
      ? `<ul>${lignes.filter(Boolean).map((l) => `<li>${echapper(l)}</li>`).join("")}</ul>`
      : lignes.map((l) => (l ? `<p>${echapper(l)}</p>` : '<p class="blanc"></p>')).join(""))
    : "<p>Ton texte n'est pas encore écrit.</p>";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Tes notes</title>
<style>
  html { background: #111214; color: #f3f3f1; }
  body { margin: 0; padding: 18px 26px 28px; font: 600 clamp(18px, 3.6vw, 30px)/1.28 -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif; }
  ul { margin: 0; padding-left: 1.1em; display: grid; gap: 0.45em; }
  li::marker { color: #8f9198; }
  p { margin: 0 0 0.35em; }
  p.blanc { height: 0.5em; margin: 0; }
</style>
</head>
<body>
${corps}
</body>
</html>
`;
}

// La place de la fenêtre : centrée en haut de l'écran (la webcam est au milieu du bord du haut), sous la barre des menus.
export function placeNotes(ecran = {}) {
  const largeurEcran = Math.round(Number(ecran.largeur)) || 1512;
  const largeur = Math.max(420, Math.min(720, Math.round(largeurEcran * 0.46)));
  const hauteur = 360;
  const haut = Math.max(0, Math.min(120, Math.round(Number(ecran.haut)) || 40));
  return { largeur, hauteur, x: Math.max(0, Math.round((largeurEcran - largeur) / 2)), y: haut };
}

const CHROMES = ["/Applications/Google Chrome.app", path.join(process.env.HOME || "", "Applications", "Google Chrome.app")];

// Écrit la page et donne la commande qui l'ouvre ({ fichier, args, fenetre }) : avec Chrome, une fenêtre d'appli à part.
export function preparerNotes(config, slug, md, ecran = {}) {
  const dossier = path.join(config.home, "notes");
  fs.mkdirSync(dossier, { recursive: true });
  const fichier = path.join(dossier, `${slug}.html`);
  fs.writeFileSync(fichier, pageNotes(notesDuScript(md)));
  const chrome = process.env.STUDIO_CHROME !== undefined ? process.env.STUDIO_CHROME || null : CHROMES.find((c) => fs.existsSync(c)) || null;
  const place = placeNotes(ecran);
  const url = `file://${fichier.split("/").map(encodeURIComponent).join("/")}`;
  const args = chrome
    ? ["-na", chrome, "--args", `--app=${url}`, `--user-data-dir=${path.join(config.home, "fenetre-notes")}`, "--no-first-run",
      "--no-default-browser-check", `--window-size=${place.largeur},${place.hauteur}`, `--window-position=${place.x},${place.y}`]
    : [fichier];
  return { fichier, args, fenetre: Boolean(chrome) };
}
