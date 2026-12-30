// La mindmap d'un reel en écran partagé (studio de Yoan, 14/12/2026) : fichier « Mindmap » du dossier d'un contenu
// dès que le head of content a écrit DEPOT/contenus/<slug>/mindmap.md. Le studio la montre telle qu'elle sera filmée :
// la page est construite par l'outil du dépôt (`outils/mindmap.py apercu`, la même page que celle mise en ligne, écrite
// hors du dépôt), puis rendue autonome ici (style, script et police du site posés dans la page) et servie dans un cadre
// isolé : aucune requête, aucun accès au studio (CSP à nonce, bac à sable sans même origine). Elle se refait quand sa
// source, le brief (les étapes suivent le texte), l'outil ou le style commun changent. Contrat : CONTRAT-STUDIO.md, 12.6.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { existe, stat, dedans } from "./outils.mjs";
import { executer, lireVerdict } from "./commandes.mjs";
import { contact, adresser } from "./client.mjs";

export const SOURCE = "mindmap.md";
const ASSETS = ["mindmap.css", "mindmap.js"];
const MARQUE = "NONCE_STUDIO_MINDMAP";
const TAILLE_MAX = 4 * 1024 * 1024;

const outil = (config) => path.join(config.depot, "outils", "mindmap.py");
const source = (config, slug) => path.join(config.depot, "contenus", slug, SOURCE);

// L'entrée « Mindmap » : là dès que la source existe (chez un client sans mindmap, comme Romain, jamais).
export function aUneMindmap(config, slug) {
  return existe(source(config, slug));
}

// Ce qui change la page : sa source, le brief, l'outil, le style et le script communs. Date et taille de chacun.
export function versionMindmap(config, slug) {
  const fichiers = [source(config, slug), path.join(config.depot, "contenus", slug, "script.md"), outil(config),
    ...ASSETS.map((a) => path.join(config.depot, "site", "assets", a))];
  const parts = fichiers.map((f) => { const s = stat(f); return s ? `${Math.round(s.mtimeMs)}:${s.size}` : "-"; });
  return crypto.createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 12);
}

// Un fichier du site (/assets/...) lu pour être posé dans la page ; jamais hors de site/assets, jamais un lien.
function lireAsset(config, adresse, encodage) {
  if (!/^\/assets\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(adresse) || adresse.includes("..")) return null;
  const racine = path.join(config.depot, "site", "assets");
  let reel;
  try { reel = fs.realpathSync(path.join(config.depot, "site", adresse)); } catch { return null; }
  let base;
  try { base = fs.realpathSync(racine); } catch { return null; }
  if (!dedans(base, reel)) return null;
  try {
    const s = fs.statSync(reel);
    if (!s.isFile() || s.size > TAILLE_MAX) return null;
    return fs.readFileSync(reel, encodage);
  } catch { return null; }
}

const TYPES_POLICE = { ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" };

// La page de l'outil rendue autonome : la feuille de style et le script du site posés dedans (marqués d'un nonce),
// les polices en data:, l'icône et le préchargement retirés. null si un fichier commun manque.
export function pageAutonome(config, brut, { attention = null } = {}) {
  let manque = false;
  let scripts = "";
  let html = brut
    .replace(/^[ \t]*<link rel="(?:icon|preload)"[^>]*>\n?/gm, "")
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_t, adr) => {
      const css = lireAsset(config, adr, "utf8");
      if (css == null) { manque = true; return ""; }
      const avecPolices = css.replace(/url\(\s*["']?(\/assets\/[^"')]+)["']?\s*\)/g, (t, p) => {
        const type = TYPES_POLICE[path.extname(p).toLowerCase()];
        const octets = type ? lireAsset(config, p, null) : null;
        if (!octets) return t;
        return `url("data:${type};base64,${octets.toString("base64")}")`;
      });
      return `<style nonce="${MARQUE}">\n${avecPolices.replace(/<\/style/gi, "<\\/style")}\n</style>`;
    })
    .replace(/<script src="([^"]+)"(?: defer)?><\/script>\n?/g, (_t, adr) => {
      const js = lireAsset(config, adr, "utf8");
      if (js == null) { manque = true; return ""; }
      scripts += `<script nonce="${MARQUE}">\n${js.replace(/<\/script/gi, "<\\/script")}\n</script>\n`;
      return "";
    });
  if (manque || !/<\/body>/.test(html)) return null;
  if (attention) {
    html = html.replace("</head>", `<style nonce="${MARQUE}">${STYLE_BANDEAU}</style>\n</head>`)
      .replace(/<body([^>]*)>/, (t) => `${t}\n<p class="studio-attention" role="status">${echapper(attention)}</p>`);
  }
  return html.replace("</body>", `${scripts}</body>`);
}

const STYLE_BANDEAU = ".studio-attention{position:fixed;z-index:50;left:16px;right:16px;top:12px;margin:0;padding:10px 14px;"
  + "border-radius:10px;background:#fff4d6;color:#4a3700;border:1px solid #e8c66a;font:500 14px/1.4 system-ui,sans-serif;"
  + "box-shadow:0 2px 10px rgba(0,0,0,.08)}";

function echapper(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Le message d'une mindmap qu'on ne peut pas montrer : une phrase pour le client, et ce que le head of content doit
// corriger (la ligne dite par l'outil), sans chemin de fichier.
export function messageMindmap(code, detail = "") {
  const propre = String(detail || "").replace(/\(?contenus\/[^\s)]*\)?/g, "").replace(/\s+/g, " ").trim();
  if (code === "PAS_DE_SOURCE") return { titre: "Ta mindmap n'est pas encore écrite.", detail: "Demande-la à ton head of content dans le chat de ce contenu." };
  if (code === "OUTIL_ABSENT") return { titre: "L'affichage des mindmaps n'est pas encore installé sur ton Mac.", detail: `Préviens ${contact()}.` };
  if (code === "ECHEC" || code === "ASSETS") return { titre: "Je n'arrive pas à afficher ta mindmap.", detail: `Réessaie dans un moment, et si ça recommence, préviens ${contact()}.` };
  return { titre: "Ta mindmap ne se lit pas.", detail: `Demande à ton head of content de la corriger dans le chat de ce contenu.${propre ? ` Ce qu'il doit corriger : ${propre}.`.replace(/\.\.$/, ".") : ""}` };
}

export function pageMessage({ titre, detail }) {
  return adresser(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mindmap</title>
<style nonce="${MARQUE}">
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f5f1;color:#24221d;font:16px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:520px;padding:24px}
h1{font-size:18px;margin:0 0 8px}
p{margin:0;color:#4a473f}
</style>
</head>
<body>
<main role="alert"><h1>${echapper(titre)}</h1><p>${echapper(detail)}</p></main>
</body>
</html>
`);
}

// Construite une fois par version (et une seule construction à la fois pour un même contenu).
const caches = new WeakMap();
function cacheDe(config) {
  if (!caches.has(config)) caches.set(config, { pages: new Map(), enCours: new Map() });
  return caches.get(config);
}

// { v, modele } (la page, nonce à poser) ou { v, erreur: { code, detail } }.
export async function construireMindmap(config, slug, { delaiMs = 30000 } = {}) {
  const v = versionMindmap(config, slug);
  const c = cacheDe(config);
  const connu = c.pages.get(slug);
  if (connu && connu.v === v) return connu;
  const cle = `${slug}:${v}`;
  if (c.enCours.has(cle)) return c.enCours.get(cle);
  const travail = (async () => {
    let r;
    if (!existe(source(config, slug))) r = { v, erreur: { code: "PAS_DE_SOURCE" } };
    else if (!existe(outil(config))) r = { v, erreur: { code: "OUTIL_ABSENT" } };
    else {
      const dossier = path.join(config.home, "mindmaps");
      fs.mkdirSync(dossier, { recursive: true });
      const sortie = path.join(dossier, `${slug}.html`);
      try { fs.rmSync(sortie, { force: true }); } catch { /* rien */ }
      const x = await executer("python3", [outil(config), "apercu", slug, "--sortie", sortie], {
        cwd: config.depot, env: { ...process.env, HOC_DEPOT: config.depot }, delaiMs,
      });
      const verdict = lireVerdict(x.sortie);
      if (verdict?.ok && existe(sortie)) {
        const att = /^ATTENTION\s+REPERE\b/m.test(x.sortie)
          ? "Une étape de ta mindmap ne suit plus ton texte : demande à ton head of content de la recaler dans le chat de ce contenu."
          : null;
        const modele = pageAutonome(config, fs.readFileSync(sortie, "utf8"), { attention: att });
        r = modele ? { v, modele, attention: att } : { v, erreur: { code: "ASSETS" } };
      } else {
        r = { v, erreur: { code: verdict && !verdict.ok ? verdict.code : "ECHEC", detail: verdict?.message || "" } };
      }
    }
    // Un échec du moment (outil coupé, délai) ne reste pas : on réessaie au prochain affichage.
    if (!(r.erreur && r.erreur.code === "ECHEC")) c.pages.set(slug, r);
    return r;
  })().finally(() => c.enCours.delete(cle));
  c.enCours.set(cle, travail);
  return travail;
}

// La réponse : la page (ou son message), avec un nonce neuf et la politique de sécurité qui va avec.
export function reponseMindmap(r) {
  const nonce = crypto.randomBytes(16).toString("base64");
  const ok = Boolean(r.modele);
  const corps = (ok ? r.modele : pageMessage(messageMindmap(r.erreur.code, r.erreur.detail))).split(MARQUE).join(nonce);
  return {
    statut: ok ? 200 : r.erreur.code === "PAS_DE_SOURCE" ? 404 : 409,
    corps,
    entetes: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; font-src data:; img-src data:; `
        + "base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts",
      "X-Frame-Options": "SAMEORIGIN",
    },
  };
}
