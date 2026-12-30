// La Galerie en ligne (studio de Yoan, 2026-12-19, contrat 18.2 ter) : accès du Mac au bucket R2 du client, sans
// dépendance. Chaque requête est une URL présignée (cloud/sigv4.mjs, même signature que le Worker d'envoi).
//
// Réglage : clé `stockage` du fichier du client (absente chez Romain, romain-test et les témoins : rien de tout ça ne
// tourne). Clé S3 du Mac : `<racine>/r2.env` (R2_COMPTE, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY ; jamais
// affichée, jamais dans un dépôt). Essais : STUDIO_R2_ENV (autre fichier de clé), STUDIO_R2_ENDPOINT (faux R2 local,
// http://127.0.0.1:<port>), STUDIO_R2_BUCKET.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { presigner } from '../../cloud/sigv4.mjs';

export const MORCEAU = 64 * 1024 * 1024;          // envoi en plusieurs morceaux et lecture par plages
export const ENVOI_SIMPLE_MAX = 64 * 1024 * 1024;  // en dessous : un seul PUT
const ESSAIS = 5;

export const DEFAUTS_STOCKAGE = {
  fournisseur: 'r2', compte: null, bucket: null, envoi: null,
  cache_go: 40, ia_apres_jours: 30, corbeille_jours: 30, menage: { jamais_utilise_mois: 6 },
};

// Le réglage du client (config du serveur : config.client ; rangement : le client chargé), ou null.
// STUDIO_STOCKAGE=aucun (tests seulement, comme STUDIO_INTERFACE=avant) : le client se comporte sans le réglage, pour
// garder les tests de l'arrivée par iCloud et de la page d'avant sur le code commun.
export function stockageDe(configOuClient) {
  if (process.env.STUDIO_STOCKAGE === 'aucun') return null;
  const c = configOuClient?.client || configOuClient;
  const s = c?.stockage;
  if (!s || typeof s !== 'object' || s.fournisseur !== 'r2') return null;
  return { ...DEFAUTS_STOCKAGE, ...s, menage: { ...DEFAUTS_STOCKAGE.menage, ...(s.menage || {}) }, racine: c.racineAbs || null };
}

export function lireCleR2(fichier) {
  const t = fs.readFileSync(fichier, 'utf8');
  return Object.fromEntries(t.split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
}

export function fichierCleR2(stockage, env = process.env) {
  if (env.STUDIO_R2_ENV) return env.STUDIO_R2_ENV;
  if (stockage?.cle) return stockage.cle;
  return stockage?.racine ? path.join(stockage.racine, 'r2.env') : null;
}

export class ErreurR2 extends Error {
  constructor(message, code, statut = null) { super(message); this.code = code; this.statut = statut; }
}

function balises(xml, nom) {
  return [...String(xml).matchAll(new RegExp(`<${nom}>([\\s\\S]*?)</${nom}>`, 'g'))].map((m) => m[1]);
}
const xmlTexte = (s) => String(s).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export class R2 {
  // endpoint : https://<compte>.r2.cloudflarestorage.com (ou le faux R2 des tests).
  constructor({ endpoint, bucket, cleId, secret, region = 'auto' }) {
    const u = new URL(endpoint);
    this.protocole = u.protocol.replace(':', '');
    this.hote = u.host;
    this.bucket = bucket;
    this.cleId = cleId;
    this.secret = secret;
    this.region = region;
  }

  // Le R2 du client d'après son réglage, ou null (pas de réglage, clé absente ou incomplète).
  static depuis(configOuClient, { env = process.env } = {}) {
    const s = stockageDe(configOuClient);
    if (!s) return null;
    // Sous `node --test` (et dans tout ce qu'un test lance), jamais le vrai bucket : seulement un faux R2 donné par
    // STUDIO_R2_ENDPOINT. Le 19/12/2026, des tests lancés avec le client « yoan » ont lu sa vraie clé et envoyé leurs
    // fichiers d'essai dans son bucket.
    if (env.NODE_TEST_CONTEXT && !env.STUDIO_R2_ENDPOINT) return null;
    const f = fichierCleR2(s, env);
    let k;
    try { k = lireCleR2(f); } catch { return null; }
    const compte = k.R2_COMPTE || s.compte;
    const bucket = env.STUDIO_R2_BUCKET || s.bucket || k.R2_BUCKET;
    if (!k.R2_ACCESS_KEY_ID || !k.R2_SECRET_ACCESS_KEY || !bucket || (!compte && !env.STUDIO_R2_ENDPOINT)) return null;
    const endpoint = env.STUDIO_R2_ENDPOINT || `https://${compte}.r2.cloudflarestorage.com`;
    return new R2({ endpoint, bucket, cleId: k.R2_ACCESS_KEY_ID, secret: k.R2_SECRET_ACCESS_KEY });
  }

  url(methode, cle, { requete = {}, entetes = {}, expire = 900 } = {}) {
    return presigner({
      methode, hote: this.hote, protocole: this.protocole, chemin: cle == null ? `/${this.bucket}` : `/${this.bucket}/${cle}`,
      cleId: this.cleId, secret: this.secret, region: this.region, expire, requete, entetes,
    });
  }

  // Une requête signée ; les erreurs réseau et 5xx sont retentées (sauf `essais: 1`).
  async requete(methode, cle, { requete = {}, entetes = {}, corps, ok = [200], essais = ESSAIS, signal } = {}) {
    let derniere;
    for (let i = 0; i < essais; i++) {
      if (i) await dormir(Math.min(8000, 400 * 2 ** i));
      let r;
      try {
        const url = await this.url(methode, cle, { requete, entetes });
        r = await fetch(url, { method: methode, headers: entetes, body: corps, signal, ...(corps && typeof corps.pipe === 'function' ? { duplex: 'half' } : {}) });
      } catch (e) {
        if (signal?.aborted) throw new ErreurR2(`Stockage en ligne injoignable : ${e.cause?.code || e.message}`, 'RESEAU');
        derniere = new ErreurR2(`Stockage en ligne injoignable : ${e.cause?.code || e.message}`, 'RESEAU');
        continue;
      }
      if (ok.includes(r.status)) return r;
      const texte = await r.text().catch(() => '');
      const msg = balises(texte, 'Message')[0] || balises(texte, 'Code')[0] || `HTTP ${r.status}`;
      if (r.status === 404) throw new ErreurR2(msg, 'ABSENT', 404);
      if (r.status === 403 || r.status === 401) throw new ErreurR2(msg, 'REFUS', r.status);
      derniere = new ErreurR2(msg, 'HTTP', r.status);
      if (r.status < 500 && r.status !== 429) throw derniere;
    }
    throw derniere;
  }

  // Le stockage répond-il ? Une seule liste courte, sans nouvel essai, 8 s au plus : { ok, code }. Sert à dire « pas de
  // connexion » tout de suite au lieu d'attendre la fin des nouveaux essais.
  async joignable({ delaiMs = 8000 } = {}) {
    try {
      await this.requete('GET', null, { requete: { 'list-type': '2', prefix: 'arrivees/', 'max-keys': '1' }, essais: 1, signal: AbortSignal.timeout(delaiMs) });
      return { ok: true, code: null };
    } catch (e) { return { ok: false, code: e.code === 'REFUS' ? 'REFUS' : 'RESEAU' }; }
  }

  // Les objets sous un préfixe : [{ cle, taille, etag, date }].
  async lister(prefixe = '', { max = Infinity } = {}) {
    const objets = [];
    let suite = null;
    do {
      const requete = { 'list-type': '2', prefix: prefixe };
      if (suite) requete['continuation-token'] = suite;
      const xml = await (await this.requete('GET', null, { requete })).text();
      for (const c of balises(xml, 'Contents')) {
        objets.push({ cle: xmlTexte(balises(c, 'Key')[0]), taille: Number(balises(c, 'Size')[0]), etag: xmlTexte(balises(c, 'ETag')[0] || '').replace(/"/g, ''), date: balises(c, 'LastModified')[0] || null });
      }
      suite = balises(xml, 'IsTruncated')[0] === 'true' ? xmlTexte(balises(xml, 'NextContinuationToken')[0]) : null;
    } while (suite && objets.length < max);
    return objets;
  }

  // { taille, etag, type, date } ou null si l'objet n'existe pas.
  async regarder(cle) {
    try {
      const r = await this.requete('HEAD', cle);
      return { taille: Number(r.headers.get('content-length')), etag: String(r.headers.get('etag') || '').replace(/"/g, ''), type: r.headers.get('content-type'), date: r.headers.get('last-modified') };
    } catch (e) { if (e.code === 'ABSENT') return null; throw e; }
  }

  // URL de lecture (GET) valable `expire` secondes : entrée de ffmpeg (vignette sans télécharger), lecture d'appoint.
  urlLecture(cle, { expire = 900 } = {}) { return this.url('GET', cle, { expire }); }

  async lirePlage(cle, debut, fin) {
    const r = await this.requete('GET', cle, { entetes: { range: `bytes=${debut}-${fin}` }, ok: [200, 206] });
    return Buffer.from(await r.arrayBuffer());
  }

  async lireTexte(cle) {
    try { return await (await this.requete('GET', cle)).text(); } catch (e) { if (e.code === 'ABSENT') return null; throw e; }
  }

  // Un petit objet (billet, texte) en un seul PUT.
  async ecrire(cle, contenu, { type = 'application/octet-stream' } = {}) {
    const corps = Buffer.isBuffer(contenu) ? contenu : Buffer.from(String(contenu));
    const r = await this.requete('PUT', cle, { corps, entetes: { 'content-type': type } });
    return { etag: String(r.headers.get('etag') || '').replace(/"/g, '') };
  }

  async copier(de, vers) {
    await this.requete('PUT', vers, { entetes: { 'x-amz-copy-source': `/${this.bucket}/${de.split('/').map(encodeURIComponent).join('/')}` } });
  }

  async effacer(cle) {
    await this.requete('DELETE', cle, { ok: [200, 204, 404] });
  }

  // L'empreinte sha256 d'un objet, lu en entier sans l'écrire sur le disque (sortie gratuite chez R2).
  async empreinte(cle, { progression = null } = {}) {
    const r = await this.requete('GET', cle);
    const h = crypto.createHash('sha256');
    let n = 0;
    for await (const morceau of r.body) { h.update(morceau); n += morceau.length; progression?.(n); }
    return { empreinte: `sha256:${h.digest('hex')}`, taille: n };
  }

  // Télécharge un objet vers `dest` en reprenant là où un essai précédent s'est arrêté (`dest.part`). La taille est
  // vérifiée (`taille` attendue, sinon celle de l'objet) ; `dest` n'apparaît qu'entier (renommage). Rend { taille }.
  async telecharger(cle, dest, { taille = null, progression = null, signal = null } = {}) {
    const part = `${dest}.part`;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const attendu = taille ?? (await this.regarder(cle))?.taille;
    if (attendu == null) throw new ErreurR2('objet absent', 'ABSENT', 404);
    for (let essai = 0; ; essai++) {
      let deja = 0;
      try { deja = fs.statSync(part).size; } catch { /* rien encore */ }
      if (deja > attendu) { fs.rmSync(part, { force: true }); deja = 0; }
      if (deja < attendu) {
        try {
          const r = await this.requete('GET', cle, { entetes: deja ? { range: `bytes=${deja}-` } : {}, ok: [200, 206], signal });
          if (deja && r.status === 200) { fs.rmSync(part, { force: true }); deja = 0; }
          const fd = fs.openSync(part, deja ? 'a' : 'w');
          try {
            for await (const m of r.body) { fs.writeSync(fd, m); deja += m.length; progression?.(deja, attendu); }
          } finally { fs.closeSync(fd); }
        } catch (e) {
          if (signal?.aborted || e.code === 'ABSENT' || e.code === 'REFUS' || essai >= ESSAIS) throw e;
          await dormir(Math.min(8000, 500 * 2 ** essai));
          continue;
        }
      }
      const fin = fs.statSync(part).size;
      if (fin === attendu) { fs.renameSync(part, dest); return { taille: fin }; }
      if (essai >= ESSAIS) throw new ErreurR2(`taille différente (${fin} au lieu de ${attendu})`, 'TAILLE');
    }
  }

  // Envoie un fichier local vers `cle` : un PUT sous 64 Mo, sinon en plusieurs morceaux de 64 Mo, repris après une coupure
  // grâce à `etatP` (fichier JSON : uploadId et morceaux déjà envoyés ; effacé à la fin). Rend { taille, etag }.
  async envoyer(source, cle, { type = 'application/octet-stream', etatP = null, progression = null, signal = null, paralleles = 3 } = {}) {
    const st = fs.statSync(source);
    if (st.size <= ENVOI_SIMPLE_MAX) {
      const corps = fs.readFileSync(source);
      const r = await this.requete('PUT', cle, { corps, entetes: { 'content-type': type }, signal });
      progression?.(st.size, st.size);
      if (etatP) fs.rmSync(etatP, { force: true });
      return { taille: st.size, etag: String(r.headers.get('etag') || '').replace(/"/g, '') };
    }
    const n = Math.ceil(st.size / MORCEAU);
    if (n > 10000) throw new ErreurR2('fichier trop gros pour un envoi en morceaux', 'TAILLE');
    let etat = null;
    if (etatP) { try { etat = JSON.parse(fs.readFileSync(etatP, 'utf8')); } catch { etat = null; } }
    // Un état d'un autre fichier, ou d'une autre version du même fichier, ne se reprend pas.
    if (etat && (etat.cle !== cle || etat.taille !== st.size || etat.mtime !== Math.round(st.mtimeMs) || etat.morceau !== MORCEAU)) {
      try { await this.requete('DELETE', cle, { requete: { uploadId: etat.uploadId }, ok: [200, 204, 404] }); } catch { /* abandonné par la règle de cycle de vie */ }
      etat = null;
    }
    const sauver = () => { if (etatP) { fs.mkdirSync(path.dirname(etatP), { recursive: true }); fs.writeFileSync(`${etatP}.tmp`, JSON.stringify(etat)); fs.renameSync(`${etatP}.tmp`, etatP); } };
    if (!etat) {
      const xml = await (await this.requete('POST', cle, { requete: { uploads: '' }, entetes: { 'content-type': type }, signal })).text();
      etat = { cle, uploadId: xmlTexte(balises(xml, 'UploadId')[0]), taille: st.size, mtime: Math.round(st.mtimeMs), morceau: MORCEAU, parts: {} };
      sauver();
    }
    const fd = fs.openSync(source, 'r');
    try {
      let envoyes = Object.keys(etat.parts).length * MORCEAU;
      const restants = [];
      for (let i = 1; i <= n; i++) if (!etat.parts[i]) restants.push(i);
      const travail = async () => {
        for (let i; (i = restants.shift()) !== undefined;) {
          if (signal?.aborted) throw new ErreurR2('envoi arrêté', 'ARRET');
          const debut = (i - 1) * MORCEAU;
          const long = Math.min(MORCEAU, st.size - debut);
          const buf = Buffer.allocUnsafe(long);
          fs.readSync(fd, buf, 0, long, debut);
          let r;
          try {
            r = await this.requete('PUT', cle, { requete: { partNumber: String(i), uploadId: etat.uploadId }, corps: buf, signal });
          } catch (e) {
            // L'envoi en morceaux a disparu côté R2 (abandonné après un jour) : on repartira de zéro au prochain passage.
            if (e.code === 'ABSENT') { etat = null; if (etatP) fs.rmSync(etatP, { force: true }); }
            throw e;
          }
          etat.parts[i] = String(r.headers.get('etag') || '').replace(/"/g, '');
          sauver();
          envoyes += long;
          progression?.(Math.min(envoyes, st.size), st.size);
        }
      };
      await Promise.all(Array.from({ length: Math.min(paralleles, n) }, travail));
    } finally { fs.closeSync(fd); }
    const corps = `<CompleteMultipartUpload>${Array.from({ length: n }, (_, k) => `<Part><PartNumber>${k + 1}</PartNumber><ETag>"${etat.parts[k + 1]}"</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
    const xml = await (await this.requete('POST', cle, { requete: { uploadId: etat.uploadId }, corps, entetes: { 'content-type': 'application/xml' }, signal })).text();
    if (/<Error>/.test(xml)) throw new ErreurR2(balises(xml, 'Message')[0] || 'envoi pas terminé', 'HTTP');
    if (etatP) fs.rmSync(etatP, { force: true });
    return { taille: st.size, etag: xmlTexte(balises(xml, 'ETag')[0] || '').replace(/"/g, '') };
  }
}
