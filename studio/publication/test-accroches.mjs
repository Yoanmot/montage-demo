// Le test d'accroches au moment de programmer (studio de Yoan, 19/12/2026) : l'élément de test du récapitulatif et
// l'envoi des essais par `zernio.py essais`. Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md
// (sections 2.8 à 2.10 et 4, lot D).
//
// Ce module est aussi la seule lecture de l'état d'un test (fichier des essais écrit par zernio.py, versions.json écrit
// par versions.py, vues des vidéos écrites par le serveur) : le serveur (serveur/test-accroches.mjs) et la publication
// passent par `etatTest`. Rien n'est retenu en mémoire : tout se déduit des fichiers à chaque lecture.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { developper } from './carrousels.mjs';
import { clientActif, contact } from '../serveur/client.mjs';
import { testAccrochesActif } from '../serveur/test-accroches.mjs';
import { dateZurich, quandLisible, enSimulation, lancerZernio, motsDemandes } from './publication.mjs';
import { ecartsReglage, heuresDuTest, estQuand, erreurQuandEssai } from '../interface/app/essais-heures.js';

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const STATUTS_ACTIFS = ['programme', 'en_test', 'releve', 'verdict', 'normale_programmee'];
const ESSAI = /^v[1-5]$/;

function lireJson(f, defaut = null) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return defaut; }
}
function ecrireJson(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, f);
}

// Les chemins, que la config soit celle du serveur (depot, depotMac, media) ou celle de la publication (depot_hoc...).
export function racines(config) {
  const client = config?.client || clientActif();
  const d = (x) => (x ? path.resolve(developper(x)) : null);
  return {
    depot: d(config?.depot || config?.depot_hoc),
    depotMac: d(config?.depotMac || config?.depot_mac || (client?.racine ? `${client.racine}/head-of-content` : null)),
    media: d(config?.media),
    skills: d(config?.skills),
  };
}

// Le fichier du test (publications/essais/<slug>.json, seul écrivain zernio.py) : la copie de travail du studio, ou
// celle des scripts du Mac quand elle est plus récente (zernio.py y écrit avant que le studio ait tiré).
export function lireEssais(config, slug) {
  const r = racines(config);
  let meilleur = null;
  for (const base of [r.depot, r.depotMac]) {
    if (!base) continue;
    const d = lireJson(path.join(base, 'publications', 'essais', `${slug}.json`));
    if (d && typeof d === 'object' && (!meilleur || String(d.maj_le || d.cree_le || '') > String(meilleur.maj_le || meilleur.cree_le || ''))) meilleur = d;
  }
  return meilleur;
}

export function tousLesEssais(config) {
  const r = racines(config);
  const slugs = new Set();
  for (const base of [r.depot, r.depotMac]) {
    if (!base) continue;
    try { for (const n of fs.readdirSync(path.join(base, 'publications', 'essais'))) if (n.endsWith('.json')) slugs.add(n.slice(0, -5)); } catch { /* aucun */ }
  }
  return [...slugs].map((s) => [s, lireEssais(config, s)]).filter(([, d]) => d);
}

// Le maître d'un contenu à versions : MEDIA/<slug>/face/<nom>-montage/ qui a versions/versions.json (le plus récent).
export function maitreDe(config, slug) {
  const { media } = racines(config);
  if (!media) return null;
  let r = null;
  for (const sous of ['face', 'b-roll']) {
    const dir = path.join(media, slug, sous);
    let noms = [];
    try { noms = fs.readdirSync(dir); } catch { continue; }
    for (const n of noms) {
      if (!n.endsWith('-montage')) continue;
      const f = path.join(dir, n, 'versions', 'versions.json');
      let st;
      try { st = fs.statSync(f); } catch { continue; }
      if (!r || st.mtimeMs > r.t) r = { t: st.mtimeMs, dossier: path.join(dir, n), sous, nom: n };
    }
  }
  return r;
}

const aJour = (v) => Boolean(v) && (v.a_jour === true || (v.fabrication?.etat === 'faite' && v.fabrication?.empreinte && v.fabrication.empreinte === v.empreinte));

function urlVideo(slug, m, rel, empreinte) {
  const abs = path.resolve(m.dossier, rel);
  const depuis = path.relative(path.dirname(path.dirname(m.dossier)), abs); // relatif à MEDIA/<slug>
  if (depuis.startsWith('..')) return null;
  const v = String(empreinte || '').replace(/^sha256:/, '').slice(0, 12);
  return `/api/media/${[slug, ...depuis.split(path.sep)].map(encodeURIComponent).join('/')}${v ? `?v=${v}` : ''}`;
}

// La date du jour (AAAA-MM-JJ) à Zurich, et un jour plus n.
export function jourZurich(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function jourPlus(jour, n) {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function jourLisible(jour) {
  const d = new Date(`${jour}T12:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate() === 1 ? '1er' : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}
export const heureLisible = (h) => { const [a, b] = String(h).split(':'); return `${Number(a)} h${b && b !== '00' ? ` ${b}` : ''}`; };
export function heuresLisibles(hs) {
  const t = hs.map(heureLisible);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} et ${t[t.length - 1]}` : t[0] || '';
}

// Les horaires d'un test de n versions : les n premiers du réglage.
export function horairesDe(reglage, n) { return reglage.horaires.slice(0, Math.max(1, Math.min(n, reglage.horaires.length))); }

// Ce qui est déjà pris autour d'un test (22/12/2026 : chaque essai a son jour et son heure) : le jour de chaque autre test
// en cours (un test par jour, règle de zernio.py : le jour d'un test est celui de son premier essai) et chaque minute où
// part déjà autre chose (un post programmé du registre, un essai programmé d'un autre test). Un post normal le même jour
// qu'un essai ne gêne pas : seule la même minute est refusée.
export function occupations(config, slug) {
  const jours = new Map();
  const minutes = new Map();
  const depot = racines(config).depot || '';
  const titre = (s) => lireJson(path.join(depot, 'contenus', s, 'etat.json'))?.titre || s;
  for (const [s, d] of tousLesEssais(config)) {
    if (s === slug || !STATUTS_ACTIFS.includes(d.statut) || d.statut === 'normale_programmee') continue;
    if (d.jour) jours.set(d.jour, titre(s));
    for (const v of d.versions || []) if (v.statut === 'programmé' && estQuand(v.quand)) minutes.set(v.quand, titre(s));
  }
  const reg = lireJson(path.join(depot, 'publications', 'registre.json'), {});
  for (const [s, e] of Object.entries(reg?.publications || {})) {
    if (s === slug) continue;
    const q = String(e?.prevu_le || '').replace('T', ' ').slice(0, 16);
    if (e?.statut === 'programmé' && estQuand(q)) minutes.set(q, titre(s));
  }
  return { jours, minutes };
}

// Le jour proposé : le premier jour dont le premier horaire est à plus de 30 minutes, sans autre test, et dont aucun
// horaire du test ne tombe à la minute d'un post déjà programmé.
export function jourPropose(config, slug, reglage, n, maintenant = new Date()) {
  const hs = horairesDe(reglage, n);
  const { jours, minutes } = occupations(config, slug);
  let j = jourZurich(maintenant);
  for (let i = 0; i < 60; i++, j = jourPlus(j, 1)) {
    const d = dateZurich(`${j} ${hs[0]}`);
    if (!d || d.getTime() < maintenant.getTime() + 30 * 60 * 1000) continue;
    if (!jours.has(j) && !hs.some((h) => minutes.has(`${j} ${h}`))) return j;
  }
  return jourPlus(jourZurich(maintenant), 1);
}

// Les heures d'un test programmé (fichier des essais) : premier essai, dernier, verdict, gagnante proposée. Les essais
// qui ne sont pas partis (refusés, annulés) ne retardent pas le verdict. null sans aucune heure lisible.
export function heuresEssais(essais, ecarts) {
  const vs = (essais?.versions || []).filter((v) => estQuand(v.quand));
  const vivants = vs.filter((v) => !['failed', 'annulé'].includes(v.statut));
  return heuresDuTest((vivants.length ? vivants : vs).map((v) => v.quand), ecarts);
}

// « lundi 5 janvier à 9 h, 11 h et 13 h » (un seul jour) ; sinon chaque essai : « V1 lundi 5 janvier à 9 h, V2 mardi 6
// janvier à 11 h et V3 ... ».
export function quandsLisibles(versions) {
  const jours = [...new Set(versions.map((v) => v.quand.slice(0, 10)))];
  if (jours.length === 1) return `${jourLisible(jours[0])} à ${heuresLisibles(versions.map((v) => v.quand.slice(11)))}`;
  const t = versions.map((v) => `${v.id.toUpperCase()} ${jourLisible(v.quand.slice(0, 10))} à ${heureLisible(v.quand.slice(11))}`);
  return `${t.slice(0, -1).join(', ')} et ${t[t.length - 1]}`;
}

// L'état complet du test d'un contenu (contrat, section 2.10, à partir de « pret »), ou null : réglage éteint, ni
// fichier d'essais ni versions d'essai fabriquées. Les étapes d'avant (à tourner... fabrication) sont celles des
// versions (serveur/versions.mjs, lot C).
export function etatTest(config, slug, maintenant = new Date()) {
  const reglage = testAccrochesActif(config);
  if (!reglage || !slug) return null;
  const essais = lireEssais(config, slug);
  const m = maitreDe(config, slug);
  const vj = m ? lireJson(path.join(m.dossier, 'versions', 'versions.json')) : null;
  if (!essais && !vj) return null;
  const { media } = racines(config);
  const brief = lireJson(path.join(media || '', slug, 'face', 'versions-brief.json')) || lireJson(path.join(media || '', slug, 'b-roll', 'versions-brief.json'));
  const parBrief = new Map((brief?.liste || []).map((x) => [x.id, x]));
  const vues = m ? lireJson(path.join(m.dossier, 'versions', 'vues-videos.json'), {})?.videos || {} : {};
  const ouverte = (id, v) => Boolean(v && vues[id] && vues[id].empreinte && vues[id].empreinte === v.fabrication?.empreinte);
  const fabEnCours = Boolean(vj?.fabrication?.pid);

  // Les essais possibles : ceux que versions.json porte (accroches tournées).
  const ids = Object.keys(vj?.versions || {}).filter((k) => ESSAI.test(k)).sort();
  const versions = (essais ? essais.versions.map((x) => x.id) : ids).map((id) => {
    const v = vj?.versions?.[id];
    const b = parBrief.get(id) || {};
    const e = essais?.versions?.find((x) => x.id === id) || {};
    const r = essais?.releves?.[id] || null;
    const cl = essais?.verdict?.classement?.find((x) => x.id === id) || null;
    return {
      id, accroche: e.accroche ?? b.accroche ?? null, famille: e.famille ?? b.famille ?? null, texte: e.texte ?? b.texte ?? '',
      legende: b.legende ?? null, a_jour: aJour(v), ouverte: ouverte(id, v),
      video: v?.video && m ? path.resolve(m.dossier, v.video) : e.video || null,
      video_url: v?.video && m ? urlVideo(slug, m, v.video, v.fabrication?.empreinte) : null,
      quand: e.quand || null, statut: e.statut || null, lien: e.lien || null, erreur: e.erreur || null,
      // La règle du mot en commentaire posée sur ce post (26/12/2026).
      mot_branche: Boolean(e.regle_mot?.id),
      reste: cl?.reste ?? (r && typeof r.reelsSkipRate === 'number' ? Math.round((100 - r.reelsSkipRate) * 10) / 10 : null),
      temps_s: cl?.temps_s ?? (r && typeof r.igReelsAvgWatchTime === 'number' ? Math.round(r.igReelsAvgWatchTime / 100) / 10 : null),
      vues: cl?.vues ?? r?.views ?? null, age_h: cl?.age_h ?? r?.age_h ?? null,
    };
  });
  const n = versions.length;
  const hs = horairesDe(reglage, n);
  const ecarts = ecartsReglage(reglage);
  // Les mots que la fin des versions demande de commenter (« Commente CLAVIER »), et la ressource du test si elle est posée.
  const mots = motsDemandes(brief?.fin_essai);
  const o = { ...(mots.length ? { mots, ressource: essais?.ressource || null } : {}), reglage: { verdict: reglage.verdict, gagnante: reglage.gagnante, horaires: hs, min_versions: reglage.min_versions,
    verdict_apres_min: ecarts.verdict_apres_min, gagnante_apres_min: ecarts.gagnante_apres_min }, versions, n };

  // La normale (n1 sans test, nK après le verdict).
  const nId = essais?.normale?.version || (essais?.verdict?.gagnante ? `n${essais.verdict.gagnante.slice(1)}` : 'n1');
  const nv = vj?.versions?.[nId];
  o.normale = { version: nId, a_jour: aJour(nv), ouverte: ouverte(nId, nv), video: nv?.video && m ? path.resolve(m.dossier, nv.video) : null,
    video_url: nv?.video && m ? urlVideo(slug, m, nv.video, nv.fabrication?.empreinte) : null,
    en_fabrication: ['en_file', 'en_cours'].includes(nv?.fabrication?.etat),
    programmee: Boolean(essais?.normale?.zernio_post) || essais?.statut === 'normale_programmee', quand: essais?.normale?.programmee_le || null };
  // Le reel normal programmé depuis le récapitulatif n'est noté qu'au registre (25/12/2026 : les tests déjà repostés
  // restaient « Résultat prêt » en haut de Poster) : une entrée enregistrée après le verdict compte comme gagnante postée.
  const auRegistre = essais?.statut === 'verdict' && normaleAuRegistre(config, slug, essais.verdict?.le);
  if (auRegistre) { o.normale.programmee = true; o.normale.quand = o.normale.quand || (typeof auRegistre === 'string' ? auRegistre : null); }

  const actif = essais && STATUTS_ACTIFS.includes(essais.statut);
  if (essais) {
    o.jour = essais.jour;
    o.statut = essais.statut;
    o.cree_le = essais.cree_le || null;
    if (essais.verdict) {
      const v = essais.verdict;
      o.verdict = { gagnante: v.gagnante, net: Boolean(v.net), critere: v.critere, phrase: v.phrase, manques: v.manques || [],
        le: v.le, classement: v.classement || [],
        // Résultats à la demande (24/12/2026) : demandé par Yoan (et avant l'heure prévue ou non), âge des chiffres.
        ...(v.a_la_demande ? { a_la_demande: true, tot: Boolean(v.tot), ages_h: Array.isArray(v.ages_h) ? v.ages_h : null,
          sans_chiffres: v.sans_chiffres || [] } : {}) };
    }
    // Verdict quand le dernier essai a ses 24 h (essais à leur propre jour et heure, 22/12/2026) ; un fichier sans heures
    // garde l'ancien calcul (le lendemain du jour du test, à l'heure du réglage).
    o.heures = heuresEssais(essais, ecarts);
    o.verdict_prevu = o.heures?.verdict || `${jourPlus(essais.jour, 1)} ${reglage.verdict}`;
  }
  const partis = versions.filter((v) => v.statut === 'publié').length;
  const vivants = versions.filter((v) => ['programmé', 'publié', 'envoyé'].includes(v.statut)).length;
  o.partis = partis;
  o.vivants = vivants;
  if (actif && (essais.statut === 'normale_programmee' || auRegistre)) o.etape = 'gagnante_postee';
  else if (actif && essais.statut === 'verdict') o.etape = 'resultat';
  else if (actif && (essais.statut === 'en_test' || essais.statut === 'releve' || partis > 0)) o.etape = 'en_test';
  else if (actif) o.etape = 'programme';
  else {
    // Pas de test en cours (aucun, annulé ou refusé) : prêt quand chaque essai est fait et à jour. Ouvert ou pas, c'est
    // Yoan qui décide (22/12/2026) : « ouverte » reste une information sur chaque version, jamais une condition.
    if (essais) o.precedent = { statut: essais.statut, jour: essais.jour };
    if (!vj || fabEnCours || !ids.length) return essais ? { ...o, etape: null } : null;
    if (!versions.every((v) => v.a_jour)) return essais ? { ...o, etape: null } : null;
    o.etape = 'pret';
  }
  o.peut_annuler = ['programme', 'en_test'].includes(o.etape) && versions.some((v) => v.statut === 'programmé'
    && (dateZurich(v.quand)?.getTime() || 0) > maintenant.getTime() + 5 * 60 * 1000);
  // « Programmer la V3 en reel normal » : la normale gagnante est fabriquée et à jour (ouverte ou pas).
  o.gagnante_prete = o.etape === 'resultat' && o.normale.a_jour;
  if (o.etape === 'resultat') o.gagnante_quand = o.heures?.gagnante || `${jourPlus(essais.jour, 1)} ${reglage.gagnante}`;
  // Résultats à la demande (24/12/2026, « c'est moi qui gère le timing ») : dès que toutes les versions vivantes sont
  // parties (publiées, ou leur heure passée : zernio.py relit leur sortie et dit celle qui n'est pas encore sortie), puis
  // relus tant que la normale n'est pas programmée (fichier du test ou registre).
  if (['programme', 'en_test', 'resultat'].includes(o.etape)) {
    const vivantes = versions.filter((v) => ['programmé', 'publié', 'envoyé'].includes(v.statut));
    const partie = (v) => v.statut === 'publié' || (dateZurich(v.quand)?.getTime() ?? Infinity) <= maintenant.getTime();
    o.resultats_possibles = o.etape === 'resultat' ? !o.normale.programmee && !normaleAuRegistre(config, slug)
      : vivantes.length > 0 && vivantes.every(partie);
    // Verdict demandé avant l'heure prévue : la gagnante se propose « tout de suite » au récapitulatif.
    o.gagnante_maintenant = o.etape === 'resultat' && Boolean(o.verdict?.tot);
  }
  return o;
}

// Le reel normal d'un contenu testé est-il au registre (programmé ou publié) ? Il n'y entre qu'une fois programmé, et
// zernio.py ne réécrit pas le fichier du test à ce moment-là.
// apres (ISO, facultatif) : l'entrée doit avoir été enregistrée après cet instant (le verdict), sinon elle date d'avant le
// test. Rend le « prévu le » de l'entrée (ou true), false sinon.
function normaleAuRegistre(config, slug, apres = null) {
  const e = lireJson(path.join(racines(config).depot || '', 'publications', 'registre.json'), {})?.publications?.[slug];
  if (!e) return false;
  const st = e.plateformes && typeof e.plateformes === 'object' ? e.plateformes.instagram?.statut : e.statut;
  if (!['programmé', 'publié', 'envoyé'].includes(st)) return false;
  if (apres) {
    const a = Date.parse(apres), q = Date.parse(e.enregistre_le || '');
    if (Number.isFinite(a) && Number.isFinite(q) && q < a) return false;
  }
  return e.prevu_le || true;
}

// La vidéo normale d'un contenu après un verdict (nK) : celle que `videoMontee` doit prendre. null sinon.
export function videoNormaleTest(slug, config) {
  if (!testAccrochesActif(config)) return null;
  const essais = lireEssais(config, slug);
  if (!essais?.verdict || !essais.normale?.version) return null;
  const m = maitreDe(config, slug);
  const v = m ? lireJson(path.join(m.dossier, 'versions', 'versions.json'))?.versions?.[essais.normale.version] : null;
  if (!v?.video || !aJour(v)) return null;
  const f = path.resolve(m.dossier, v.video);
  try {
    const st = fs.statSync(f);
    return st.isFile() ? { chemin: f, nom: path.basename(f), taille: st.size, mtimeMs: st.mtimeMs, test: true } : null;
  } catch { return null; }
}

// Ajoute à l'élément du récapitulatif d'un contenu à versions son champ `test` ({ possible, raison, choix, jour,
// versions }). el : l'élément tel que verifierUn le rend ; demande : ce que l'interface a demandé pour ce contenu ;
// config : la config de la publication. Rend l'élément (inchangé hors test).
export function elementTest(el, demande, config, maintenant = new Date()) {
  if (!el || el.type !== 'reel') return el;
  const t = etatTest(config, el.slug, maintenant);
  if (!t) return el;
  if (['programme', 'en_test'].includes(t.etape)) {
    el.messages.push(`Ce reel est en reel d'essai : la version gagnante se programme après le verdict, ${quandLisible(t.verdict_prevu)}.`);
    el.bloque = true;
    el.bloque_commun = true;
    el.test = { possible: false, en_cours: true };
    return el;
  }
  if (t.etape === 'resultat' || t.etape === 'gagnante_postee') {
    // La gagnante repart en reel normal : la vidéo nK (videoMontee la prend), la légende, le mot et la ressource habituels.
    el.test = { possible: false, gagnante: t.verdict?.gagnante || null, normale: t.normale.version, net: t.verdict?.net ?? null };
    if (t.etape === 'resultat' && !t.gagnante_prete) {
      el.messages.push(`La vidéo de la ${t.verdict.gagnante.toUpperCase()} en reel normal se fabrique encore : attends qu'elle soit prête.`);
      el.bloque = true;
      el.bloque_commun = true;
    }
    return el;
  }
  if (t.etape !== 'pret') return el;
  const r = t.reglage;
  const dem = demande && typeof demande.test === 'object' && demande.test ? demande.test : {};
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(dem.jour || '') ? dem.jour : jourPropose(config, el.slug, { horaires: r.horaires }, t.n, maintenant);
  // Chaque essai a son jour et son heure (22/12/2026) : ceux que l'interface a déjà choisis, sinon le jour du test aux
  // horaires du réglage.
  const quands = dem.quands && typeof dem.quands === 'object' ? dem.quands : {};
  const possible = t.n >= r.min_versions;
  el.test = {
    possible,
    raison: possible ? null : `Il faut au moins ${r.min_versions} versions pour un reel d'essai : celui-ci part en une seule version.`,
    choix: possible && dem.choix !== 'normal' ? 'test' : 'normal',
    jour, horaires: r.horaires, verdict: r.verdict, gagnante: r.gagnante, min_versions: r.min_versions,
    verdict_apres_min: r.verdict_apres_min, gagnante_apres_min: r.gagnante_apres_min,
    versions: t.versions.map((v, i) => ({ id: v.id, accroche: v.accroche, famille: v.famille, accroche_texte: v.texte,
      quand: estQuand(quands[v.id]) ? quands[v.id] : `${jour} ${r.horaires[i]}`, legende: v.legende || '', video_url: v.video_url, video: v.video })),
  };
  return el;
}

// Ce que l'interface reçoit de l'élément de test (sans les chemins).
export function testVersApi(el) {
  if (!el.test) return null;
  const t = { ...el.test };
  if (Array.isArray(t.versions)) t.versions = t.versions.map(({ video, ...x }) => x);
  return t;
}

// Ce qui empêche une légende d'essai de partir (mêmes règles que zernio.py : ni mot en commentaire, ni lien).
const COMMENTE = /\b(?:comment(?:e|ez))\s*(?:le mot\s*)?[«"“]?\s*[A-ZÀ-Ý]{2,}/i;
export function erreurLegendeEssai(t) {
  const x = String(t ?? '').trim();
  if (!x) return 'chaque version a besoin de sa légende';
  if (x.includes(String.fromCharCode(0x2014))) return 'enlève le tiret long de la légende';
  if (Array.from(x).length > 2200) return 'légende trop longue (2200 caractères au plus)';
  if (COMMENTE.test(x) || /(https?:\/\/|www\.)\S+/i.test(x)) return "une version d'essai ne montre ni mot en commentaire ni lien : elle ne touche que des gens qui ne te suivent pas";
  return null;
}

// Les requêtes « vK-3-post » que `zernio.py essais` montre en simulation : ce qui partirait, version par version.
export function essaisSimules(sortie) {
  const out = [];
  const re = /^REQUETE (v[1-5])-3-post POST \S+.*\n(\{[\s\S]*?\n\})/gm;
  let m;
  while ((m = re.exec(sortie))) {
    try {
      const c = JSON.parse(m[2]);
      // La règle du mot de cette version (« vK-4-mot »), si elle partirait.
      const r = new RegExp(`^REQUETE ${m[1]}-4-mot POST \\S+.*\\n(\\{[\\s\\S]*?\\n\\})`, 'm').exec(sortie);
      let mot = false;
      try { mot = r ? (JSON.parse(r[1]).keywords || [])[0] || false : false; } catch { mot = false; }
      out.push({ id: m[1], quand: String(c.scheduledFor || '').replace('T', ' ').slice(0, 16), legende: c.content,
        essai: c.platforms?.[0]?.platformSpecificData?.trialParams?.graduationStrategy || null,
        mot });
    } catch { /* bloc illisible */ }
  }
  return out;
}

// Au clic de confirmation : envoie le test (choix « test ») ou rend la main au chemin habituel (choix « normal »).
// choix : `tests[slug]` du clic ({ choix, jour, quands, legendes } ; quands : { v1: "AAAA-MM-JJ HH:MM", ... }, l'heure de
// chaque essai choisie par Yoan, sinon le jour aux horaires du réglage) ; opts : ceux de confirmer (executer, maintenant, simulation,
// temporaires). Rend le résultat du test pour ce contenu ({ statut, message, ... }), ou `null` quand le chemin habituel
// s'applique.
export async function confirmerTest(el, choix, config, opts = {}) {
  if (!el?.test || !choix || typeof choix !== 'object' || choix.choix !== 'test') return null;
  if (!el.test.possible) return { statut: 'bloque', message: `Pas programmé : ${el.test.raison || "ce reel d'essai ne peut pas partir."}` };
  const maintenant = opts.maintenant || new Date();
  const simulation = opts.simulation ?? enSimulation(config);
  const executer = opts.executer || ((args, o) => lancerZernio(config, args, o));
  const t = el.test;
  const jourChoisi = /^\d{4}-\d{2}-\d{2}$/.test(choix.jour || '') ? choix.jour : t.jour;
  // L'heure de chaque essai (22/12/2026) : celle choisie au récapitulatif, sinon le jour choisi à l'horaire du réglage.
  const qs = choix.quands && typeof choix.quands === 'object' ? choix.quands : {};
  const quands = t.versions.map((v, i) => (estQuand(qs[v.id]) ? qs[v.id] : `${jourChoisi} ${t.horaires[i]}`));
  for (const [i, q] of quands.entries()) {
    if (erreurQuandEssai(q, maintenant.getTime())) {
      return { statut: 'bloque', message: `Pas programmé : la version ${i + 1} (${estQuand(q) ? quandLisible(q) : 'sans heure'}) est déjà passée, ou part dans moins de 10 minutes. Choisis une heure plus tard.` };
    }
  }
  const h = heuresDuTest(quands, t);
  const jour = h.jour;
  const { jours, minutes } = occupations(config, el.slug);
  if (jours.has(jour)) {
    return { statut: 'bloque', message: `Pas programmé : le reel d'essai « ${jours.get(jour)} » commence déjà ${jourLisible(jour)}. Mets la première version un autre jour.` };
  }
  for (const [i, q] of quands.entries()) {
    if (minutes.has(q)) return { statut: 'bloque', message: `Pas programmé : la version ${i + 1} part ${quandLisible(q)}, à la même minute que « ${minutes.get(q)} ». Change son heure.` };
  }
  // La fin des versions dit « commente MOT » (26/12/2026) : une ressource en ligne choisie, ou rien ne part ; son message
  // est validé par ce clic comme pour un reel normal, puis sa règle se pose sur chaque version.
  const avecMot = Array.isArray(t.mots) && t.mots.length > 0;
  if (avecMot && t.mot_requis) return { statut: 'bloque', message: `Pas programmé : ${t.mot_requis}` };
  if (avecMot && !el.ressource) return { statut: 'bloque', message: `Pas programmé : ${t.mots[0]} n'a pas de ressource gratuite choisie.` };
  if (avecMot && opts.enregistrer) {
    const x = await opts.enregistrer();
    if (x) return { statut: 'bloque', message: `Pas programmé : ${x}` };
  }
  const argsMot = avecMot ? ['--ressource', el.ressource] : [];
  const phraseMot = avecMot ? `ceux qui commentent ${el.mot || t.mots[0]} sous une version ${simulation ? 'recevraient' : 'reçoivent'} ${el.ressource_titre ? `« ${el.ressource_titre} »` : 'ta ressource gratuite'}` : null;
  const legendes = choix.legendes && typeof choix.legendes === 'object' ? choix.legendes : {};
  const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'studio-essais-'));
  (opts.temporaires || []).push(d);
  const versions = [];
  const vues = new Set();
  for (const [i, v] of t.versions.entries()) {
    const leg = typeof legendes[v.id] === 'string' ? legendes[v.id].trim() : String(v.legende || '').trim();
    const x = erreurLegendeEssai(leg);
    if (x) return { statut: 'bloque', message: `Pas programmé : ${v.id.toUpperCase()}, ${x}.` };
    const cle = leg.toLowerCase().split(/\s+/).join(' ');
    if (vues.has(cle)) return { statut: 'bloque', message: 'Pas programmé : chaque version a besoin de sa propre légende.' };
    vues.add(cle);
    const f = path.join(d, `legende-${v.id}.txt`);
    fs.writeFileSync(f, leg + '\n');
    versions.push({ id: v.id, accroche: v.accroche, famille: v.famille, texte: v.accroche_texte, quand: quands[i],
      video: v.video, legende_fichier: f, legende: leg });
  }
  // Les légendes retouchées s'enregistrent dans le brief (brief.py ecrire, versions_legendes), en vrai seulement.
  const retouchees = Object.fromEntries(versions.filter((v, i) => v.legende !== String(t.versions[i].legende || '').trim()).map((v) => [v.id, v.legende]));
  if (Object.keys(retouchees).length && !simulation) {
    const f = path.join(d, 'entree.json');
    fs.writeFileSync(f, JSON.stringify({ versions_legendes: retouchees }));
    const { sortie } = await executer(['ecrire', el.slug, '--depuis', f, '--empreinte', el.script_empreinte || 'aucun', '--pousser'],
      { ecriture: false, dans: 'depot', script: 'brief.py', timeoutMs: 2 * 60 * 1000 });
    if (!/^OK /m.test(sortie)) return { statut: 'bloque', message: `Pas programmé : je n'ai pas pu enregistrer tes légendes, rien n'est parti. Préviens ${contact()} si ça recommence.` };
  }
  const plan = path.join(d, 'plan.json');
  fs.writeFileSync(plan, JSON.stringify({ jour, essai: 'MANUAL', versions: versions.map(({ legende, ...v }) => v) }, null, 2));
  const n = versions.length;
  const quand = quandsLisibles(versions);
  const verdict = `${jourLisible(h.verdict.slice(0, 10))} vers ${heureLisible(h.verdict.slice(11))}`;
  const base = { test: { jour, versions: versions.map((v) => ({ id: v.id, quand: v.quand })) }, plateformes_choisies: ['instagram'] };
  if (simulation) {
    const { sortie } = await executer(['essais', el.slug, '--plan', plan, ...argsMot], { ecriture: false });
    if (/^SIMULATION_OK essais=\d+/m.test(sortie)) {
      return { ...base, statut: 'simulation', essais_envoi: essaisSimules(sortie),
        message: `Simulation, rien n'est parti : en vrai, les ${n} versions de ton reel d'essai partiraient ${quand}, montrées seulement aux gens qui ne te suivent pas, ${phraseMot ? `et ${phraseMot}` : 'sans mot en commentaire'}. Verdict ${verdict}.` };
    }
    return { statut: 'erreur', message: messageBloque(sortie), detail: derniere(sortie) };
  }
  const { code, sortie } = await executer(['essais', el.slug, '--plan', plan, ...argsMot, '--envoyer', '--pousser'], { ecriture: true, timeoutMs: 30 * 60 * 1000 });
  if (code === 0 && /^OK essais=\d+/m.test(sortie)) {
    return { ...base, statut: 'programmé',
      message: `Ton reel d'essai est programmé : ses ${n} versions partent ${quand}. Elles ne sont montrées qu'aux gens qui ne te suivent pas${phraseMot ? `, et ${phraseMot}` : ''}. Verdict ${verdict} : je te dis alors laquelle garde le mieux les gens. Tu peux fermer ton Mac.` };
  }
  // Les versions sont parties, pas toutes les règles du mot : « Brancher le mot » les pose (zernio.py mot-posts), une fois.
  if (code === 6 && /^MOT_NON_POSE\b/m.test(sortie) && avecMot) {
    return { ...base, statut: 'mot_non_pose', detail: derniere(sortie), relier_posts: { slug: el.slug, ressource: el.ressource },
      message: `Ton reel d'essai est programmé : ses ${n} versions partent ${quand}. Mais le mot ${el.mot || t.mots[0]} n'est pas encore branché sur toutes : ceux qui commentent ne recevraient rien. Clique sur « Brancher le mot », une seule fois.` };
  }
  if (code === 7 || /BLOQUE ESSAI_REFUSE/m.test(sortie)) {
    return { statut: 'bloque', reel_normal: true, detail: derniere(sortie),
      message: "Instagram refuse les reels d'essai sur ton compte pour l'instant : rien d'autre n'est parti. Tu peux programmer ce reel en reel normal (choix « Une seule version »)." };
  }
  const p = /^BLOQUE PARTIEL programmes=(\d+) erreurs=(\d+)/m.exec(sortie);
  if (p) {
    const ok = Number(p[1]);
    return ok >= t.min_versions
      ? { ...base, statut: 'partiel', detail: derniere(sortie),
        message: `${ok} versions sur ${n} sont programmées : le reel d'essai continue avec elles. Les autres n'ont pas été acceptées.` }
      : { ...base, statut: 'partiel', annuler: { slug: el.slug }, detail: derniere(sortie),
        message: `Seulement ${ok} version${ok > 1 ? 's' : ''} sur ${n} ${ok > 1 ? 'sont parties' : 'est partie'} : pas assez pour un reel d'essai. Clique « Annuler le reel d'essai », puis programme ce reel en une seule version.` };
  }
  return { statut: 'erreur', stop: true, message: messageBloque(sortie), detail: derniere(sortie) };
}

function derniere(sortie) { return String(sortie || '').trim().split('\n').slice(-2).join(' / ').slice(0, 300); }

const PHRASES = {
  JOUR_PRIS: "Ce jour-là a déjà son reel d'essai : choisis un autre jour.",
  DEJA_PROGRAMME: 'Ce reel est déjà programmé en reel normal : plus de reel d\'essai pour lui.',
  DEJA_EN_TEST: 'Un reel d\'essai est déjà prévu pour ce reel : annule-le d\'abord.',
  MOT_DANS_ESSAI: "Une version d'essai ne montre ni mot en commentaire ni lien : retire-les de sa légende.",
  LEGENDES_PAREILLES: 'Chaque version a besoin de sa propre légende.',
  QUAND_PASSE: "Une version est déjà passée, ou part dans moins de 10 minutes : change son heure.",
  VIDEO: "Une vidéo d'essai est introuvable : refabrique les vidéos d'essai.",
};
function messageBloque(sortie) {
  const b = /^BLOQUE (\S+)/m.exec(sortie || '');
  if (b && PHRASES[b[1]]) return `Pas programmé : ${PHRASES[b[1]]}`;
  return `Il y a eu un souci avec le reel d'essai : rien n'est parti. Préviens ${contact()} avec le message ci-dessous.`;
}

// Vues des vidéos d'essai (2.8) : une vidéo finale est « ouverte » dès que sa lecture a démarré, pour l'empreinte
// fabriquée en cours. Seul écrivain : le serveur (route POST /api/cartes/:slug/essais/vue).
export function noterVue(config, slug, version, maintenant = new Date()) {
  if (!/^[vn][1-5]$/.test(String(version || ''))) return false;
  const m = maitreDe(config, slug);
  const v = m ? lireJson(path.join(m.dossier, 'versions', 'versions.json'))?.versions?.[version] : null;
  if (!v?.fabrication?.empreinte) return false;
  const f = path.join(m.dossier, 'versions', 'vues-videos.json');
  const d = lireJson(f, null) || { version: 1, videos: {} };
  d.videos ||= {};
  if (d.videos[version]?.empreinte === v.fabrication.empreinte) return true;
  d.videos[version] = { le: maintenant.toISOString(), empreinte: v.fabrication.empreinte };
  ecrireJson(f, d);
  return true;
}

export function empreinteCourte(x) { return crypto.createHash('sha256').update(String(x)).digest('hex').slice(0, 12); }
