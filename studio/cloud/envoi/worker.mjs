// Worker d'envoi du studio : il ne fait que signer.
// POST /envoi (Authorization: Bearer <code d'envoi>, corps {nom, taille, type?})
//   -> URL PUT présignée 1 h vers une clé tirée ici (arrivees/AAAA/MM/<horodatage>-<hasard>.<ext>).
// Le code d'envoi ne permet ni de lire, ni de lister, ni d'effacer : le Worker ne signe que des PUT,
// vers un nom qu'il choisit lui-même.
// Secrets : ENVOI_CODE, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY. Variables : R2_COMPTE, R2_BUCKET.
// Liaison facultative LIMITE (limite de débit Cloudflare) ; sinon limite en mémoire de l'isolat.

import { presigner } from "../sigv4.mjs";

export const TAILLE_MAX = 4_900_000_000; // 4,9 Go : sous la limite d'un envoi en une fois sur R2 (4,995 Gio)
export const DUREE_URL = 3600;
const CORPS_MAX = 4096;
const LIMITE_MINUTE = 60;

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
  const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(o|octets?|b|bytes?|ko|kb|mo|mb|go|gb|to|tb)$/i);
  if (!m) return null;
  const facteurs = { o: 1, b: 1, k: 1e3, m: 1e6, g: 1e9, t: 1e12 };
  const u = m[2].toLowerCase();
  const f = /^(o|octets?|b|bytes?)$/.test(u) ? 1 : facteurs[u[0]];
  return Math.ceil(Number(m[1].replace(",", ".")) * f);
}

export function extensionDe(nom, type) {
  const m = typeof nom === "string" ? nom.trim().match(/\.([A-Za-z0-9]{1,5})$/) : null;
  const ext = m ? m[1].toLowerCase() : null;
  if (ext && TYPES[ext]) return ext;
  if (typeof type === "string" && EXT_PAR_TYPE[type.toLowerCase()]) return EXT_PAR_TYPE[type.toLowerCase()];
  return null;
}

function aleaHex(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function cleObjet(ext, date = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  const a = date.getUTCFullYear();
  const mo = p(date.getUTCMonth() + 1);
  const horo = `${a}${mo}${p(date.getUTCDate())}-${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`;
  return `arrivees/${a}/${mo}/${horo}-${aleaHex(4)}.${ext}`;
}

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

async function envoi(requete, env) {
  const ip = requete.headers.get("cf-connecting-ip") || "local";
  if (!(await autorise(env, ip))) return erreur(429, "debit");

  const auth = requete.headers.get("authorization") || "";
  const code = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!env.ENVOI_CODE || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_COMPTE || !env.R2_BUCKET)
    return erreur(503, "config");
  if (!(await codeValide(code, env.ENVOI_CODE))) return erreur(401, "code");

  const texte = await requete.text();
  if (texte.length > CORPS_MAX) return erreur(400, "incomplet");
  let corps;
  try {
    corps = JSON.parse(texte);
  } catch {
    return erreur(400, "incomplet");
  }
  if (!corps || typeof corps !== "object") return erreur(400, "incomplet");

  const taille = lireTaille(corps.taille);
  if (!corps.nom || taille === null) return erreur(400, "incomplet");
  if (taille === 0) return erreur(400, "vide");
  if (taille > TAILLE_MAX) return erreur(413, "lourde");
  if (corps.type && !/^(video|image)\//i.test(String(corps.type))) return erreur(415, "type");
  const ext = extensionDe(corps.nom, corps.type);
  if (!ext) return erreur(415, "type");

  const cle = cleObjet(ext);
  const url = await presigner({
    methode: "PUT",
    hote: `${env.R2_COMPTE}.r2.cloudflarestorage.com`,
    chemin: `/${env.R2_BUCKET}/${cle}`,
    cleId: env.R2_ACCESS_KEY_ID,
    secret: env.R2_SECRET_ACCESS_KEY,
    expire: DUREE_URL,
  });
  return json(200, { ok: true, url, methode: "PUT", cle, type: TYPES[ext], expire_dans: DUREE_URL });
}

export default {
  async fetch(requete, env) {
    const { pathname } = new URL(requete.url);
    if (pathname === "/sante" && requete.method === "GET") return json(200, { ok: true });
    if (pathname === "/envoi") {
      if (requete.method !== "POST") return erreur(405, "route");
      return envoi(requete, env);
    }
    return erreur(404, "route");
  },
};
