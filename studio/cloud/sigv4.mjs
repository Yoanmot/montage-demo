// Signature AWS SigV4 en WebCrypto, sans dépendance : URLs présignées vers R2 (compatible S3).
// Même module dans le Worker d'envoi et sur le Mac (Node 24 a crypto.subtle).

const enc = new TextEncoder();

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(texte) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(texte)));
}

async function hmac(cle, texte) {
  const k = await crypto.subtle.importKey(
    "raw",
    typeof cle === "string" ? enc.encode(cle) : cle,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", k, enc.encode(texte));
}

// Encodage RFC 3986 exigé par SigV4 (encodeURIComponent laisse passer !'()*).
export function encoder(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function cheminCanonique(chemin) {
  return chemin.split("/").map(encoder).join("/");
}

function dateAmz(d) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/**
 * URL présignée (paramètres dans la requête, corps non signé).
 * @param {object} o
 * @param {string} o.methode   GET, PUT, HEAD...
 * @param {string} o.hote      ex. <compte>.r2.cloudflarestorage.com
 * @param {string} o.chemin    ex. /<bucket>/<clé> (non encodé)
 * @param {string} o.cleId
 * @param {string} o.secret
 * @param {string} [o.region]  "auto" pour R2
 * @param {number} [o.expire]  secondes (1 à 604800)
 * @param {Date}   [o.date]
 * @param {Record<string,string>} [o.entetes] en-têtes signés en plus de host (le client devra les envoyer à l'identique)
 * @param {Record<string,string>} [o.requete] paramètres de requête en plus (ex. list-type, prefix)
 * @param {string} [o.protocole] "https" (R2) ; "http" seulement pour le faux R2 des tests, sur 127.0.0.1
 */
export async function presigner({
  methode,
  hote,
  chemin,
  cleId,
  secret,
  region = "auto",
  service = "s3",
  expire = 3600,
  date = new Date(),
  entetes = {},
  requete = {},
  protocole = "https",
}) {
  if (!(expire >= 1 && expire <= 604800)) throw new Error("expire hors bornes");
  const amzDate = dateAmz(date);
  const jour = amzDate.slice(0, 8);
  const portee = `${jour}/${region}/${service}/aws4_request`;

  const signes = { host: hote };
  for (const [k, v] of Object.entries(entetes)) signes[k.toLowerCase()] = String(v).trim();
  const noms = Object.keys(signes).sort();
  const enTetesCanon = noms.map((n) => `${n}:${signes[n]}\n`).join("");
  const enTetesSignes = noms.join(";");

  const params = {
    ...Object.fromEntries(Object.entries(requete).map(([k, v]) => [k, String(v)])),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${cleId}/${portee}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expire),
    "X-Amz-SignedHeaders": enTetesSignes,
  };
  const requeteCanon = Object.keys(params)
    .sort()
    .map((k) => `${encoder(k)}=${encoder(params[k])}`)
    .join("&");

  const canonique = [
    methode,
    cheminCanonique(chemin),
    requeteCanon,
    enTetesCanon,
    enTetesSignes,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const aSigner = ["AWS4-HMAC-SHA256", amzDate, portee, await sha256Hex(canonique)].join("\n");

  let k = await hmac("AWS4" + secret, jour);
  k = await hmac(k, region);
  k = await hmac(k, service);
  k = await hmac(k, "aws4_request");
  const signature = hex(await hmac(k, aSigner));

  return `${protocole}://${hote}${cheminCanonique(chemin)}?${requeteCanon}&X-Amz-Signature=${signature}`;
}
