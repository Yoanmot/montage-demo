// Faux R2 pour les tests (contrat 18.2 ter) : petit serveur compatible S3, objets sur le disque, sans dépendance.
// Couvre ce que le studio utilise : liste (list-type=2), HEAD, GET avec plage, PUT (corps ou copie), DELETE, envoi en
// plusieurs morceaux (création, morceau, fin, abandon). Refuse toute requête sans signature présignée (403).
// Pannes à la demande : `pannes.refus` (n prochaines requêtes en 503), `pannes.couperGetApres` (octets envoyés avant
// de couper la prochaine lecture), `pannes.couperPutPart` ({ n, fois } : le morceau n échoue `fois` fois),
// `pannes.lenteurMs` (attente avant chaque réponse), `pannes.horsLigne` (connexion coupée sans réponse).
//
//   const r2 = await demarrerFauxR2({ dossier, bucket })   ->  { url, bucket, pannes, journal, objets(), arreter() }
//   node faux-r2.mjs <dossier> <bucket> [port]            (bac à sable : écrit « PRET <url> »)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function demarrerFauxR2({ dossier, bucket = 'essai', port = 0 } = {}) {
  const objetsD = path.join(dossier, 'objets');
  const envoisD = path.join(dossier, 'envois');
  fs.mkdirSync(objetsD, { recursive: true });
  fs.mkdirSync(envoisD, { recursive: true });
  const pannes = { refus: 0, couperGetApres: null, couperPutPart: null, lenteurMs: 0, horsLigne: false };
  const journal = [];
  const fichier = (cle) => path.join(objetsD, encodeURIComponent(cle));
  const meta = (cle) => `${fichier(cle)}.meta.json`;
  const lireMeta = (cle) => { try { return JSON.parse(fs.readFileSync(meta(cle), 'utf8')); } catch { return null; } };
  const ecrireObjet = (cle, source, type, etag) => {
    fs.renameSync(source, fichier(cle));
    const st = fs.statSync(fichier(cle));
    fs.writeFileSync(meta(cle), JSON.stringify({ cle, taille: st.size, type: type || 'application/octet-stream', etag, date: new Date().toISOString() }));
  };
  const md5Fichier = (p) => crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
  const cles = () => fs.readdirSync(objetsD).filter((n) => n.endsWith('.meta.json')).map((n) => decodeURIComponent(n.slice(0, -10)));

  const serveur = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const q = u.searchParams;
    const fin = (statut, corps = '', entetes = {}) => { res.writeHead(statut, entetes); res.end(corps); };
    const erreur = (statut, code, message) => fin(statut, `<?xml version="1.0"?><Error><Code>${code}</Code><Message>${esc(message)}</Message></Error>`, { 'content-type': 'application/xml' });
    if (pannes.horsLigne) { req.socket.destroy(); return; }
    if (pannes.lenteurMs) await new Promise((ok) => setTimeout(ok, pannes.lenteurMs));
    journal.push({ methode: req.method, chemin: decodeURIComponent(u.pathname), requete: Object.fromEntries([...q].filter(([k]) => !k.startsWith('X-Amz-'))) });
    if (!q.get('X-Amz-Signature') || !q.get('X-Amz-Credential')) return erreur(403, 'AccessDenied', 'Access Denied');
    if (pannes.refus > 0) { pannes.refus--; return erreur(503, 'ServiceUnavailable', 'Please try again'); }
    const morceaux = decodeURIComponent(u.pathname).split('/').slice(1);
    if (morceaux[0] !== bucket) return erreur(404, 'NoSuchBucket', 'The specified bucket does not exist');
    const cle = morceaux.slice(1).join('/');

    // Liste
    if (!cle && req.method === 'GET') {
      const prefixe = q.get('prefix') || '';
      const max = Number(q.get('max-keys') || 1000);
      const debut = q.get('continuation-token') || '';
      const toutes = cles().filter((c) => c.startsWith(prefixe) && c > debut).sort();
      const page = toutes.slice(0, max);
      const tronque = toutes.length > page.length;
      const xml = `<?xml version="1.0"?><ListBucketResult><Name>${bucket}</Name><Prefix>${esc(prefixe)}</Prefix><KeyCount>${page.length}</KeyCount><IsTruncated>${tronque}</IsTruncated>`
        + (tronque ? `<NextContinuationToken>${esc(page[page.length - 1])}</NextContinuationToken>` : '')
        + page.map((c) => { const m = lireMeta(c); return `<Contents><Key>${esc(c)}</Key><Size>${m.taille}</Size><ETag>&quot;${m.etag}&quot;</ETag><LastModified>${m.date}</LastModified></Contents>`; }).join('')
        + '</ListBucketResult>';
      return fin(200, xml, { 'content-type': 'application/xml' });
    }

    // Envoi en plusieurs morceaux
    if (req.method === 'POST' && q.has('uploads')) {
      const id = crypto.randomBytes(8).toString('hex');
      fs.mkdirSync(path.join(envoisD, id), { recursive: true });
      fs.writeFileSync(path.join(envoisD, id, 'info.json'), JSON.stringify({ cle, type: req.headers['content-type'] || null }));
      req.resume();
      return fin(200, `<?xml version="1.0"?><InitiateMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${esc(cle)}</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
    }
    if (q.has('uploadId')) {
      const id = q.get('uploadId');
      const d = path.join(envoisD, id);
      if (!/^[0-9a-f]{16}$/.test(id) || !fs.existsSync(d)) { req.resume(); return erreur(404, 'NoSuchUpload', 'The specified multipart upload does not exist'); }
      if (req.method === 'PUT') {
        const n = Number(q.get('partNumber'));
        const p = path.join(d, `part-${String(n).padStart(5, '0')}`);
        const tmp = `${p}.tmp`;
        const ws = fs.createWriteStream(tmp);
        let recu = 0;
        req.on('data', (b) => { recu += b.length; });
        req.pipe(ws);
        await new Promise((ok) => ws.on('close', ok));
        if (pannes.couperPutPart && pannes.couperPutPart.n === n) { if (--pannes.couperPutPart.fois <= 0) pannes.couperPutPart = null; fs.rmSync(tmp, { force: true }); res.destroy(); return; }
        fs.renameSync(tmp, p);
        return fin(200, '', { etag: `"${md5Fichier(p)}"` });
      }
      if (req.method === 'POST') {
        let corps = '';
        for await (const b of req) corps += b;
        const parts = [...corps.matchAll(/<PartNumber>(\d+)<\/PartNumber>\s*<ETag>"?([0-9a-f]+)"?<\/ETag>/g)].map((m) => ({ n: Number(m[1]), etag: m[2] }));
        const info = JSON.parse(fs.readFileSync(path.join(d, 'info.json'), 'utf8'));
        const tmp = path.join(d, 'assemble');
        const fd = fs.openSync(tmp, 'w');
        const md5s = [];
        for (const { n, etag } of parts) {
          const p = path.join(d, `part-${String(n).padStart(5, '0')}`);
          if (!fs.existsSync(p) || md5Fichier(p) !== etag) { fs.closeSync(fd); return erreur(400, 'InvalidPart', `part ${n}`); }
          fs.writeSync(fd, fs.readFileSync(p));
          md5s.push(Buffer.from(etag, 'hex'));
        }
        fs.closeSync(fd);
        const etag = `${crypto.createHash('md5').update(Buffer.concat(md5s)).digest('hex')}-${parts.length}`;
        ecrireObjet(info.cle, tmp, info.type, etag);
        fs.rmSync(d, { recursive: true, force: true });
        return fin(200, `<?xml version="1.0"?><CompleteMultipartUploadResult><Key>${esc(cle)}</Key><ETag>&quot;${etag}&quot;</ETag></CompleteMultipartUploadResult>`);
      }
      if (req.method === 'DELETE') { fs.rmSync(d, { recursive: true, force: true }); return fin(204); }
    }

    if (req.method === 'PUT') {
      const tmp = path.join(envoisD, `put-${crypto.randomBytes(6).toString('hex')}`);
      const source = req.headers['x-amz-copy-source'];
      if (source) {
        req.resume();
        const de = decodeURIComponent(String(source)).replace(/^\//, '').split('/').slice(1).join('/');
        const m = lireMeta(de);
        if (!m) return erreur(404, 'NoSuchKey', 'The specified key does not exist.');
        fs.copyFileSync(fichier(de), tmp);
        ecrireObjet(cle, tmp, m.type, m.etag);
        return fin(200, `<?xml version="1.0"?><CopyObjectResult><ETag>&quot;${m.etag}&quot;</ETag></CopyObjectResult>`);
      }
      const ws = fs.createWriteStream(tmp);
      req.pipe(ws);
      await new Promise((ok) => ws.on('close', ok));
      const etag = md5Fichier(tmp);
      ecrireObjet(cle, tmp, req.headers['content-type'], etag);
      return fin(200, '', { etag: `"${etag}"` });
    }
    if (req.method === 'DELETE') {
      fs.rmSync(fichier(cle), { force: true });
      fs.rmSync(meta(cle), { force: true });
      return fin(204);
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const m = lireMeta(cle);
      if (!m) return req.method === 'HEAD' ? fin(404) : erreur(404, 'NoSuchKey', 'The specified key does not exist.');
      const entetes = { 'content-type': m.type, etag: `"${m.etag}"`, 'last-modified': new Date(m.date).toUTCString(), 'accept-ranges': 'bytes' };
      let debut = 0, finO = m.taille - 1, statut = 200;
      const plage = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (plage) {
        if (plage[1] === '') { debut = Math.max(0, m.taille - Number(plage[2])); }
        else { debut = Number(plage[1]); if (plage[2] !== '') finO = Math.min(finO, Number(plage[2])); }
        if (debut >= m.taille) return fin(416, '', { 'content-range': `bytes */${m.taille}` });
        statut = 206;
        entetes['content-range'] = `bytes ${debut}-${finO}/${m.taille}`;
      }
      entetes['content-length'] = String(m.taille ? finO - debut + 1 : 0);
      res.writeHead(statut, entetes);
      if (req.method === 'HEAD' || !m.taille) return res.end();
      const couper = req.method === 'GET' ? pannes.couperGetApres : null;
      if (couper != null) pannes.couperGetApres = null;
      const rs = fs.createReadStream(fichier(cle), { start: debut, end: couper != null ? Math.min(finO, debut + couper - 1) : finO });
      rs.pipe(res, { end: couper == null });
      if (couper != null) rs.on('end', () => setTimeout(() => res.destroy(), 20));
      return;
    }
    req.resume();
    return erreur(405, 'MethodNotAllowed', req.method);
  });
  await new Promise((ok) => serveur.listen(port, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${serveur.address().port}`;
  return {
    url, bucket, pannes, journal,
    objets: () => cles().sort().map((c) => lireMeta(c)),
    chemin: (c) => fichier(c),
    arreter: () => new Promise((ok) => { serveur.closeAllConnections?.(); serveur.close(() => ok()); }),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [dossier, bucket, port] = process.argv.slice(2);
  const r2 = await demarrerFauxR2({ dossier, bucket, port: Number(port || 0) });
  process.stdout.write(`PRET ${r2.url}\n`);
}
