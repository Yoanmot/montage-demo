// Worker d'envoi du studio (contrat 18.2 ter) : il ne fait que signer et noter les arrivées.
// POST /envoi (Authorization: Bearer <code d'envoi>, corps {nom, taille, type?})
//   -> id au format de la Galerie (AAAAMMJJ-HHMMSS-xxxx, heure de Zurich), billet arrivees/<id>.json
//      (etat "en_cours") et URL PUT présignée 1 h vers originaux/<id>/<nom nettoyé>.
// POST /fini (Bearer, {id}) -> regarde l'objet, passe le billet à "recu" avec la taille : { ok, taille }.
// GET /sante.
// Le code d'envoi ne permet ni de lire, ni de lister, ni d'effacer : le Worker ne signe que des PUT,
// vers un nom qu'il choisit lui-même. Plafond : PLAFOND_JOUR envois par jour (compteur dans le bucket).
// Content-Type n'est PAS signé : le raccourci installé l'envoie, une signature le ferait échouer pour
// un écart de casse ; le Mac vérifie le type à l'arrivée.
// Secrets : ENVOI_CODE, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY. Variables : R2_COMPTE, R2_BUCKET.
// Liaison R2 GALERIE (le bucket du client). Liaison facultative LIMITE (limite de débit Cloudflare) ;
// sinon limite en mémoire de l'isolat.

import { presigner } from "../sigv4.mjs";

export const TAILLE_MAX = 4_900_000_000; // 4,9 Go : sous la limite d'un envoi en une fois sur R2 (4,995 Gio)
export const DUREE_URL = 3600;
const CORPS_MAX = 4096;
const LIMITE_MINUTE = 60;
export const PLAFOND_JOUR = 200;
export const ID = /^\d{8}-\d{6}-[a-z0-9]{4}$/;

export const TYPES = {
  mov: "video/quicktime",
  qt: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  hevc: "video/hevc",
  heic: "image/heic",
  heif: "image/heif",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  dng: "image/x-adobe-dng",
  gif: "image/gif",
  webp: "image/webp",
  tif: "image/tiff",
  tiff: "image/tiff",
};
const EXT_PAR_TYPE = {
  "video/quicktime": "mov",
  "video/mp4": "mp4",
  "video/x-m4v": "m4v",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export const MESSAGES = {
  code: "Code d'envoi manquant ou faux. Réinstalle le raccourci avec le code donné par le studio.",
  lourde: "Trop lourde pour l'envoi direct : passe-la par ton Mac.",
  type: "Ce fichier ne part pas au studio : seulement des vidéos et des photos.",
  incomplet: "Envoi incomplet : il manque le nom ou la taille du fichier. Relance le raccourci.",
  vide: "Ce fichier est vide : rien à envoyer.",
  debit: "Trop d'envois d'un coup. Attends une minute et relance.",
  config: "Le service d'envoi n'est pas prêt. Préviens Yoan.",
  route: "Adresse inconnue.",
  plafond: "Tu as déjà envoyé 200 fichiers aujourd'hui. Reprends demain, ou passe par ton Mac.",
  absent: "Le fichier n'est pas arrivé au studio. Relance l'envoi.",
  id: "Envoi inconnu. Relance l'envoi.",
};

function json(statut, corps) {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
const erreur = (statut, cle) => json(statut, { ok: false, erreur: MESSAGES[cle] });

// Taille en octets : nombre, chaîne de chiffres (séparateurs de milliers tolérés),
// ou taille lisible telle que les Raccourcis peuvent la formater (« 1,2 Go », « 345 MB »).
export function lireTaille(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/[  ]/g, " ");
  if (/^\d[\d\s.,'’]*$/.test(s) && !/[.,]\d{1,2}$/.test(s)) {
    const n = Number(s.replace(/\D/g, ""));
    return Number.isSafeInteger(n) ? n : null;
  }
  // « 1 234,5 Mo », « 1,2 Gio » : espaces de milliers et unités binaires (Raccourcis selon la langue de l'iPhone).
  const m = s.match(/^(\d{1,3}(?:[\s'’]\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s*(o|octets?|b|bytes?|[kmgt]i?o|[kmgt]i?b)$/i);
  if (!m) return null;
  const facteurs = { k: 1, m: 2, g: 3, t: 4 };
  const u = m[2].toLowerCase();
  const f = /^(o|octets?|b|bytes?)$/.test(u) ? 1 : (u[1] === "i" ? 1024 : 1000) ** facteurs[u[0]];
  return Math.ceil(Number(m[1].replace(/[\s'’]/g, "").replace(",", ".")) * f);
}

export function extensionDe(nom, type) {
  const m = typeof nom === "string" ? nom.trim().match(/\.([A-Za-z0-9]{1,5})$/) : null;
  const ext = m ? m[1].toLowerCase() : null;
  if (ext && TYPES[ext]) return ext;
  if (typeof type === "string" && EXT_PAR_TYPE[type.toLowerCase()]) return EXT_PAR_TYPE[type.toLowerCase()];
  return null;
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
function alea(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => ALPHABET[x % 36]).join("");
}

// Date et heure de Zurich : { jour: "AAAAMMJJ", heure: "HHMMSS" }.
const FORMAT_ZURICH = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Zurich",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
export function heureZurich(date = new Date()) {
  const p = Object.fromEntries(FORMAT_ZURICH.formatToParts(date).map((x) => [x.type, x.value]));
  return { jour: `${p.year}${p.month}${p.day}`, heure: `${p.hour}${p.minute}${p.second}` };
}

// Identifiant au format de la Galerie : AAAAMMJJ-HHMMSS-xxxx (heure de Zurich, 4 caractères [a-z0-9]).
export function nouvelId(date = new Date()) {
  const { jour, heure } = heureZurich(date);
  return `${jour}-${heure}-${alea(4)}`;
}

// Nom d'origine sans chemin, en caractères sûrs, extension gardée (ou tirée du type).
export function nomNettoye(nom, ext) {
  let base = String(nom || "").split(/[\\/]/).pop();
  base = base.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const m = base.match(/^(.*)\.([A-Za-z0-9]{1,5})$/);
  let tronc = m && m[2].toLowerCase() === ext ? m[1] : base;
  const extension = m && m[2].toLowerCase() === ext ? m[2] : ext;
  tronc = tronc.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/_+/g, "_").replace(/^[_-]+|[_-]+$/g, "").slice(0, 80);
  return `${tronc || "fichier"}.${extension}`;
}

export const cleOriginal = (id, nom) => `originaux/${id}/${nom}`;
export const cleBillet = (id) => `arrivees/${id}.json`;
export const cleCompteur = (jour) => `compteurs/envois-${jour}.json`;

async function codeValide(recu, attendu) {
  if (!recu || !attendu) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(recu)),
    crypto.subtle.digest("SHA-256", enc.encode(attendu)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// Limite de débit : liaison Cloudflare si présente, sinon fenêtre d'une minute en mémoire.
const compteurs = new Map();
async function autorise(env, cle) {
  if (env.LIMITE && typeof env.LIMITE.limit === "function") {
    const { success } = await env.LIMITE.limit({ key: cle });
    return success;
  }
  const minute = Math.floor(Date.now() / 60000);
  const k = `${cle}:${minute}`;
  const n = (compteurs.get(k) || 0) + 1;
  compteurs.set(k, n);
  if (compteurs.size > 5000) for (const c of compteurs.keys()) if (!c.endsWith(`:${minute}`)) compteurs.delete(c);
  return n <= LIMITE_MINUTE;
}
export function _remettreLimite() {
  compteurs.clear();
}

// Plafond quotidien : compteur du jour dans le bucket, écrit sous condition (etag) pour que deux envois
// simultanés ne comptent pas pour un. Rend true si l'envoi passe (et l'a compté).
async function sousLePlafond(env, jour) {
  const plafond = Number(env.PLAFOND_JOUR) > 0 ? Number(env.PLAFOND_JOUR) : PLAFOND_JOUR;
  const cle = cleCompteur(jour);
  for (let essai = 0; essai < 5; essai++) {
    const obj = await env.GALERIE.get(cle);
    let n = 0;
    if (obj) {
      try {
        n = Number(JSON.parse(await obj.text()).n) || 0;
      } catch {
        n = 0;
      }
    }
    if (n >= plafond) return false;
    const corps = JSON.stringify({ n: n + 1 });
    // Premier envoi du jour : écriture simple (au pire un envoi de moins compté, une fois par jour).
    const ecrit = obj
      ? await env.GALERIE.put(cle, corps, { onlyIf: { etagMatches: obj.etag } })
      : await env.GALERIE.put(cle, corps);
    if (ecrit) return true;
  }
  return false;
}

function lireCode(requete) {
  const auth = requete.headers.get("authorization") || "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

async function lireCorps(requete) {
  const texte = await requete.text();
  if (texte.length > CORPS_MAX) return null;
  try {
    const corps = JSON.parse(texte);
    return corps && typeof corps === "object" ? corps : null;
  } catch {
    return null;
  }
}

async function envoi(requete, env) {
  const ip = requete.headers.get("cf-connecting-ip") || "local";
  if (!(await autorise(env, ip))) return erreur(429, "debit");

  if (!env.ENVOI_CODE || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_COMPTE || !env.R2_BUCKET || !env.GALERIE)
    return erreur(503, "config");
  if (!(await codeValide(lireCode(requete), env.ENVOI_CODE))) return erreur(401, "code");

  const corps = await lireCorps(requete);
  if (!corps) return erreur(400, "incomplet");
  // La taille annoncée n'est qu'indicative (arrondie, lue sur l'original de Photos) : illisible, l'envoi part quand
  // même (30/12/2026 : « Envoi incomplet » sur une vidéo de Yoan) ; la vraie taille est lue à /fini.
  if (!corps.nom) return erreur(400, "incomplet");
  const taille = lireTaille(corps.taille);
  if (taille === 0) return erreur(400, "vide");
  if (taille !== null && taille > TAILLE_MAX) return erreur(413, "lourde");
  if (corps.type && !/^(video|image)\//i.test(String(corps.type))) return erreur(415, "type");
  const ext = extensionDe(String(corps.nom).split(/[\\/]/).pop(), corps.type);
  if (!ext) return erreur(415, "type");

  const maintenant = new Date();
  if (!(await sousLePlafond(env, heureZurich(maintenant).jour))) return erreur(429, "plafond");

  let id = nouvelId(maintenant);
  for (let i = 0; i < 5 && (await env.GALERIE.head(cleBillet(id))); i++) id = nouvelId(maintenant);
  const nom = nomNettoye(corps.nom, ext);
  const cle = cleOriginal(id, nom);
  const type = TYPES[ext];
  const billet = { version: 1, id, nom, taille, type, cle, etat: "en_cours", cree_le: maintenant.toISOString() };
  if (taille === null) billet.taille_annoncee = String(corps.taille ?? "").slice(0, 40);
  await env.GALERIE.put(cleBillet(id), JSON.stringify(billet), { httpMetadata: { contentType: "application/json" } });

  const url = await presigner({
    methode: "PUT",
    hote: `${env.R2_COMPTE}.r2.cloudflarestorage.com`,
    chemin: `/${env.R2_BUCKET}/${cle}`,
    cleId: env.R2_ACCESS_KEY_ID,
    secret: env.R2_SECRET_ACCESS_KEY,
    expire: DUREE_URL,
  });
  return json(200, { ok: true, id, url, methode: "PUT", cle, type, expire_dans: DUREE_URL });
}

async function fini(requete, env) {
  const ip = requete.headers.get("cf-connecting-ip") || "local";
  if (!(await autorise(env, ip))) return erreur(429, "debit");
  if (!env.ENVOI_CODE || !env.GALERIE) return erreur(503, "config");
  if (!(await codeValide(lireCode(requete), env.ENVOI_CODE))) return erreur(401, "code");
  const corps = await lireCorps(requete);
  const id = corps && typeof corps.id === "string" ? corps.id.trim() : "";
  if (!ID.test(id)) return erreur(400, "id");

  // La clé vient du billet ; si le Mac l'a déjà lu et effacé, on cherche sous originaux/<id>/.
  const objBillet = await env.GALERIE.get(cleBillet(id));
  let billet = null;
  if (objBillet) {
    try {
      billet = JSON.parse(await objBillet.text());
    } catch {
      billet = null;
    }
  }
  let cle = billet && typeof billet.cle === "string" && billet.cle.startsWith(`originaux/${id}/`) ? billet.cle : null;
  if (!cle) {
    const liste = await env.GALERIE.list({ prefix: `originaux/${id}/`, limit: 1 });
    cle = liste.objects[0]?.key || null;
  }
  const objet = cle ? await env.GALERIE.head(cle) : null;
  if (!objet) return erreur(404, "absent");

  if (billet && billet.etat !== "recu") {
    const recu = { ...billet, etat: "recu", taille: objet.size, recu_le: new Date().toISOString() };
    await env.GALERIE.put(cleBillet(id), JSON.stringify(recu), { httpMetadata: { contentType: "application/json" } });
  }
  return json(200, { ok: true, taille: objet.size });
}

export default {
  async fetch(requete, env) {
    const { pathname } = new URL(requete.url);
    if (pathname === "/sante" && requete.method === "GET") return json(200, { ok: true });
    if (pathname === "/envoi") {
      if (requete.method !== "POST") return erreur(405, "route");
      return envoi(requete, env);
    }
    if (pathname === "/fini") {
      if (requete.method !== "POST") return erreur(405, "route");
      return fini(requete, env);
    }
    return erreur(404, "route");
  },
};
