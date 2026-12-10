// Le son d'Instagram posé sous un reel (studio de Yoan, 10/12/2026 ; CONTRAT-STUDIO.md section 12.2). Réglage du
// client « choix_son » : vrai chez Yoan, absent chez Romain (rien n'apparaît, rien ne part de plus).
//
// Les lectures passent par zernio.py, comme tout ce qui va chez Zernio (la clé ne quitte jamais l'outil) :
//   sons [--q TEXTE]   les sons tendances, ou une recherche dans la musique d'Instagram
//   son <id>           un son revalidé, avec un extrait d'écoute neuf
// L'extrait (adresse temporaire chez Meta, ~1,5 jour) n'est jamais montré à la page : le studio le télécharge et le
// sert lui-même (même adresse que la page, pour le mélange de l'aperçu), gardé 12 heures au plus.
import fs from 'node:fs';
import path from 'node:path';
import { lancerZernio } from './publication.mjs';
import { SON_ID, volume, VOLUMES_DEFAUT } from '../interface/app/son-instagram.js';

export const PHRASE_SON_FACEBOOK = "Reconnecte ton compte Instagram par Facebook pour choisir un son : Instagram ne donne ses sons qu'aux comptes connectés comme ça.";
export const PHRASE_SON_INDISPONIBLE = "Ce son n'est pas disponible sur Instagram (retiré, ou pas ouvert à ton compte) : choisis-en un autre, ou poste sans son.";
export const PHRASE_SON_LIEN = "Je ne reconnais pas ce lien : colle le lien d'un son Instagram (il contient « /reels/audio/ »).";
export const PHRASE_SON_ILLISIBLE = "Je n'arrive pas à lire les sons d'Instagram pour l'instant : réessaie dans un moment.";

const EXTRAIT_MAX = 25 * 1024 * 1024;
const EXTRAIT_GARDE_MS = 12 * 3600e3;
const ADRESSE_GARDE_MS = 3600e3;
// L'extrait vient des serveurs de médias de Meta ; en test, d'une adresse locale. Jamais d'ailleurs.
const HOTES = /^(?:[a-z0-9-]+\.)*(?:fbcdn\.net|cdninstagram\.com)$/i;

export function choixSonActif(config) {
  return (config?.client || {}).choix_son === true;
}

export class ErreurSon extends Error {
  constructor(code, message, statut) { super(message); this.code = code; this.statut = statut; }
}

// La catégorie de zernio.py -> la phrase et le statut HTTP.
export function erreurDe(sortie) {
  const e = sortie?.erreur;
  if (e === 'FACEBOOK') return new ErreurSon('SON_FACEBOOK', PHRASE_SON_FACEBOOK, 409);
  if (e === 'INDISPONIBLE') return new ErreurSon('SON_INDISPONIBLE', PHRASE_SON_INDISPONIBLE, 404);
  if (e === 'LIEN') return new ErreurSon('SON_LIEN', PHRASE_SON_LIEN, 400);
  return new ErreurSon('SON_ILLISIBLE', PHRASE_SON_ILLISIBLE, 502);
}

// Ce que la page voit d'un son : jamais l'adresse de l'extrait.
export function sonVisible(x) {
  return { id: x.id, titre: x.titre || 'Son sans titre', type: x.type || null, duree_ms: Number.isFinite(x.duree_ms) ? x.duree_ms : null,
    artiste: x.artiste || null, compte: x.compte || null, pochette: x.pochette || null };
}

function derniereLigneJson(sortie) {
  const l = String(sortie || '').trim().split('\n').pop();
  try { return JSON.parse(l); } catch { return null; }
}

// Lecture des sons d'un client, adresses d'extraits gardées une heure en mémoire.
export class SonsInstagram {
  // config : la config sous sa forme de fichier (configBrute) ; home : STUDIO_HOME, où vivent les extraits.
  constructor({ config, home = null, executer = null, journal = () => {}, maintenant = Date.now }) {
    this.config = config;
    this.executer = executer || ((args, o) => lancerZernio(config, args, o));
    this.journal = journal;
    this.maintenant = maintenant;
    this.adresses = new Map();
    this.dossier = home ? path.join(home, 'sons-instagram') : null;
  }

  noter(sons) {
    for (const x of sons) if (x?.id && x.extrait) this.adresses.set(x.id, { url: x.extrait, le: this.maintenant() });
  }

  async chercher(q) {
    // « --q=texte » d'un seul tenant : un mot qui commence par un tiret reste un mot cherché.
    const texte = String(q || '').trim().slice(0, 80);
    const { sortie } = await this.executer(['sons', ...(texte ? [`--q=${texte}`] : []), '--format', 'json'], { ecriture: false, timeoutMs: 60000 });
    const j = derniereLigneJson(sortie);
    if (!j || j.erreur || !Array.isArray(j.sons)) throw erreurDe(j);
    this.noter(j.sons);
    this.journal('sons_lus', { q: texte ? 'recherche' : 'tendances', n: j.sons.length });
    return { sons: j.sons.filter((x) => SON_ID.test(String(x.id))).map(sonVisible), tendances: !texte };
  }

  // Un son relu chez Zernio (revalidé, extrait neuf). Rend le son tel que zernio.py le dit (adresse comprise).
  async lireBrut(id) {
    if (!SON_ID.test(String(id || ''))) throw erreurDe({ erreur: 'LIEN' });
    const { sortie } = await this.executer(['son', String(id), '--format', 'json'], { ecriture: false, timeoutMs: 60000 });
    const j = derniereLigneJson(sortie);
    if (!j || j.erreur || !j.son) throw erreurDe(j);
    this.noter([j.son]);
    return j.son;
  }

  async lire(id) { return { son: sonVisible(await this.lireBrut(id)) }; }

  // L'extrait d'écoute, en fichier local (rend son chemin). Téléchargé au besoin, gardé 12 heures au plus.
  async extrait(id) {
    if (!SON_ID.test(String(id || ''))) throw erreurDe({ erreur: 'LIEN' });
    if (!this.dossier) throw erreurDe({ erreur: 'ZERNIO' });
    fs.mkdirSync(this.dossier, { recursive: true });
    this.nettoyer();
    const f = path.join(this.dossier, `${id}.m4a`);
    try { if (this.maintenant() - fs.statSync(f).mtimeMs < EXTRAIT_GARDE_MS) return f; } catch { /* à télécharger */ }
    let a = this.adresses.get(String(id));
    if (!a || this.maintenant() - a.le > ADRESSE_GARDE_MS) { await this.lireBrut(id); a = this.adresses.get(String(id)); }
    if (!a?.url) throw erreurDe({ erreur: 'INDISPONIBLE' });
    let u;
    try { u = new URL(a.url); } catch { throw erreurDe({ erreur: 'INDISPONIBLE' }); }
    const local = u.protocol === 'http:' && u.hostname === '127.0.0.1';
    if (!local && !(u.protocol === 'https:' && HOTES.test(u.hostname))) throw erreurDe({ erreur: 'INDISPONIBLE' });
    let r;
    try { r = await fetch(u, { signal: AbortSignal.timeout(30000), redirect: 'error' }); } catch { throw erreurDe({ erreur: 'ZERNIO' }); }
    if (!r.ok) { this.adresses.delete(String(id)); throw erreurDe({ erreur: 'INDISPONIBLE' }); }
    const octets = Buffer.from(await r.arrayBuffer());
    if (!octets.length || octets.length > EXTRAIT_MAX) throw erreurDe({ erreur: 'INDISPONIBLE' });
    // Écrit à côté puis renommé : jamais lu à moitié écrit.
    const t = `${f}.${process.pid}.part`;
    fs.writeFileSync(t, octets);
    fs.renameSync(t, f);
    this.journal('son_extrait', { id, octets: octets.length });
    return f;
  }

  nettoyer() {
    let noms = [];
    try { noms = fs.readdirSync(this.dossier); } catch { return; }
    for (const n of noms) {
      const f = path.join(this.dossier, n);
      try { if (this.maintenant() - fs.statSync(f).mtimeMs > EXTRAIT_GARDE_MS) fs.rmSync(f, { force: true }); } catch { /* rien */ }
    }
  }
}

// Le choix du clic pour un contenu : { id, son_volume, voix_volume } propre, ou null (rien de choisi), ou une phrase
// d'erreur ({ erreur }).
export function choixSon(brut) {
  if (!brut || typeof brut !== 'object' || brut.id === undefined || brut.id === null || brut.id === '') return null;
  const id = String(brut.id).trim();
  if (!SON_ID.test(id)) return { erreur: PHRASE_SON_LIEN };
  const titre = typeof brut.titre === 'string' ? brut.titre.slice(0, 200) : null;
  return { id, son_volume: volume(brut.son_volume, VOLUMES_DEFAUT.son), voix_volume: volume(brut.voix_volume, VOLUMES_DEFAUT.voix), titre };
}
