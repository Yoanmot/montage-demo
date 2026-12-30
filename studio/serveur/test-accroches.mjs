// Le test d'accroches (studio de Yoan, 19/12/2026) : 5 essais Instagram d'un même reel, un verdict à 24 h, la gagnante
// reprogrammée en reel normal. Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (sections 2.1, 2.9,
// 2.10), recopié dans CONTRAT-STUDIO.md section 19 une fois codé.
//
// Lot 0 : le réglage du client (`testAccroches`) et la condition d'allumage (`testAccrochesActif`). Lot D : l'état du test
// d'un contenu (`testDe`, `carteTest`), ses routes (`routesTest`) et le travail périodique (`JobTestAccroches`).
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { etatTest, tousLesEssais, maitreDe, noterVue, jourPlus, racines, heuresEssais, jourLisible, heureLisible } from "../publication/test-accroches.mjs";
import { contact } from "./client.mjs";
import { ecartsReglage } from "../interface/app/essais-heures.js";
import { dateZurich, lancerZernio } from "../publication/publication.mjs";
import { configBrute } from "./publication.mjs";
import { cheminVersionsPy } from "../rangement/versions.mjs";
import { motParLeStudio, ressourceDuDossier } from "./ressources.mjs";
import { ficheRessource } from "./liaisons.mjs";

// Le texte d'une accroche tel que Yoan le lit : sans l'indication de qui la dit (« [à gauche] », consigne de tournage du
// brief), apparue dans Poster le 22/12/2026.
const sansLocuteur = (t) => (typeof t === "string" ? t.replace(/^\s*\[[^\]\n]{1,40}\]\s*/, "") : t);

// Les défauts du réglage « test_accroches » du fichier du client (contrat, section 2.1).
export const DEFAUTS_TEST_ACCROCHES = Object.freeze({
  horaires: Object.freeze(["09:00", "11:00", "13:00", "15:00", "17:00"]),
  verdict: "17:30",
  gagnante: "18:30",
  min_versions: 3,
  essai: "MANUAL",
  verdict_regle: Object.freeze({ ecart_reste_points: 5, ecart_temps_pct: 10, vues_min: 150 }),
});

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ESSAIS = new Set(["MANUAL", "SS_PERFORMANCE"]);
const objet = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const nombre = (x, defaut, min = 0) => (typeof x === "number" && Number.isFinite(x) && x >= min ? x : defaut);

// Le réglage du client, complété : `null` (clé absente ou `false` : fonction éteinte), sinon l'objet avec ses défauts
// (`true` = tous les défauts ; objet = ses valeurs, une valeur absente ou illisible prend le défaut). Seule lecture du
// réglage : tout le code passe par elle.
export function testAccroches(config) {
  const brut = config?.client?.test_accroches;
  if (brut === undefined || brut === null || brut === false) return null;
  const r = objet(brut) ? brut : {};
  const d = DEFAUTS_TEST_ACCROCHES;
  const horaires = Array.isArray(r.horaires) && r.horaires.length >= 1 && r.horaires.length <= 5 && r.horaires.every((h) => HEURE.test(h))
    ? [...r.horaires].sort() : [...d.horaires];
  const regle = objet(r.verdict_regle) ? r.verdict_regle : {};
  return {
    horaires,
    verdict: HEURE.test(r.verdict) ? r.verdict : d.verdict,
    gagnante: HEURE.test(r.gagnante) ? r.gagnante : d.gagnante,
    min_versions: Number.isInteger(r.min_versions) && r.min_versions >= 3 && r.min_versions <= 5 ? r.min_versions : d.min_versions,
    essai: ESSAIS.has(r.essai) ? r.essai : d.essai,
    verdict_regle: {
      ecart_reste_points: nombre(regle.ecart_reste_points, d.verdict_regle.ecart_reste_points),
      ecart_temps_pct: nombre(regle.ecart_temps_pct, d.verdict_regle.ecart_temps_pct),
      vues_min: nombre(regle.vues_min, d.verdict_regle.vues_min),
    },
  };
}

// Les outils du head of content suivent-ils ? (comme LEGENDE_SEULE) : le mot VERSIONS_ESSAI dans outils/brief.py de la
// copie de travail (DEPOT) et le mot TEST_ACCROCHES dans outils/zernio.py de la copie des scripts du Mac. Accepte la
// config du serveur (depot, depotMac) et celle de la publication (depot_hoc, depot_mac).
export function outilsTestAccroches(config) {
  const depot = config?.depot || config?.depot_hoc;
  const depotMac = config?.depotMac || config?.depot_mac;
  const contient = (f, mot) => { try { return new RegExp(`\\b${mot}\\b`).test(fs.readFileSync(f, "utf8")); } catch { return false; } };
  return Boolean(depot && depotMac)
    && contient(path.join(depot, "outils", "brief.py"), "VERSIONS_ESSAI")
    && contient(path.join(depotMac, "outils", "zernio.py"), "TEST_ACCROCHES");
}

// La fonction est allumée pour ce client : son réglage, et les outils qui suivent. Rend le réglage complété ou `null`.
// C'est ce que voit l'interface (`GET /api/etat` → `config.test_accroches`).
export function testAccrochesActif(config) {
  const r = testAccroches(config);
  return r && outilsTestAccroches(config) ? r : null;
}

// État du test d'un contenu (contrat, section 2.10 : `CarteDetail.test_accroches`), à partir de « pret ». `null`
// hors test (réglage éteint, ou aucune version d'essai fabriquée et aucun test). Lu dans les fichiers à chaque fois.
export function testDe(config, slug, maintenant = new Date()) {
  const t = etatTest(config, slug, maintenant);
  if (!t || !t.etape) return null;
  const mot = motDuTest(config, slug, t);
  return { ...t, versions: t.versions.map(({ video, ...v }) => v), normale: (({ video, ...n }) => n)(t.normale), ...(mot ? { mot } : {}) };
}

// Le résumé d'un test pour la liste des cartes (calendrier et page « Poster ») : étape, jour, horaires, barres, verdict.
export function carteTest(config, slug, maintenant = new Date()) {
  const t = testDe(config, slug, maintenant);
  if (!t || !["programme", "en_test", "resultat", "gagnante_postee", "pret"].includes(t.etape)) return null;
  return {
    etape: t.etape, jour: t.jour || null, horaires: t.reglage.horaires, verdict_prevu: t.verdict_prevu || null, n: t.n,
    partis: t.partis, vivants: t.vivants, peut_annuler: t.peut_annuler, gagnante_prete: t.gagnante_prete,
    gagnante_quand: t.gagnante_quand || null,
    // Résultats à la demande (24/12/2026) : posés seulement quand ils servent (réponses d'avant identiques sinon).
    ...(t.resultats_possibles ? { resultats_possibles: true } : {}), ...(t.gagnante_maintenant ? { gagnante_maintenant: true } : {}),
    versions: t.versions.map((v) => ({ id: v.id, texte: sansLocuteur(v.texte), statut: v.statut, quand: v.quand, reste: v.reste, vues: v.vues })),
    verdict: t.verdict ? { gagnante: t.verdict.gagnante, net: t.verdict.net, critere: t.verdict.critere, phrase: t.verdict.phrase,
      ...(t.verdict.a_la_demande ? { a_la_demande: true, tot: t.verdict.tot, ages_h: t.verdict.ages_h } : {}) } : null,
    normale: { version: t.normale.version, a_jour: t.normale.a_jour, ouverte: t.normale.ouverte },
    // Versions programmées qui disent le mot (26/12/2026) : branché sur chacune, ou la ressource à brancher (posée seulement
    // quand ça sert : réponses d'avant identiques sinon).
    ...(motDuTest(config, slug, t) ? { mot: motDuTest(config, slug, t) } : {}),
  };
}

// Le mot en commentaire d'un test programmé dont les versions finissent par « commente MOT » : { mot, branche, ressource }.
// ressource : celle qu'offre le contenu (sa liaison ou sa fiche), seulement si sa page est en ligne ; null sinon (le studio dit
// alors de la demander au head of content). null hors de ce cas (pas de mot, client dont le serveur pose le mot, test fini).
export function motDuTest(config, slug, t) {
  if (!t?.mots?.length || !["programme", "en_test"].includes(t.etape) || !motParLeStudio(config)) return null;
  const vivantes = t.versions.filter((v) => ["programmé", "envoyé", "publié"].includes(v.statut));
  const r = ressourceDuDossier(config, slug);
  const ressource = t.ressource || (r?.slug && r.etat === "en_ligne" ? r.slug : null);
  return { mot: t.mots[0], branche: vivantes.length > 0 && vivantes.every((v) => v.mot_branche), ressource,
    ...(ressource ? messageDeLaFiche(config.depot, ressource) : {}) };
}

// Le message automatique de la fiche (section « Message automatique », lignes « > »), tel que la personne le lira, et s'il
// reste à valider (« Validé par » vide) : le clic sur « Brancher » le valide, comme le clic qui programme.
export function messageDeLaFiche(depot, ressource) {
  let t = "";
  try { t = fs.readFileSync(ficheRessource(depot, ressource) || "", "utf8"); } catch { return {}; }
  const s = (/^## Message automatique\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(t) || [])[1] || "";
  const message = s.split("\n").filter((l) => /^\s*>/.test(l)).map((l) => l.replace(/^\s*>\s?/, "")).join("\n").trim()
    .replace(/\{\{\s*first_name\s*\}\}/g, "[son prénom]");
  const valide = /^-\s*Validé par [^:]*:\s*\S/m.test(s);
  return message ? { message, a_valider: !valide } : {};
}

// Routes du test (lot D) : appelée dans la route des cartes de serveur.mjs, après `routesVersions`. Rend `true` quand
// elle a répondu, `false` sinon (la route suit son chemin habituel).
// ctx : { config, env, file, pont, journal, diffuser, rafraichir, outilClic, avantAction, publication, etatLocal,
// envoyerJson, isoZurich } ; m : méthode ; p : segments après /api/ ; corps : JSON lu ; res : la réponse.
//   POST /api/cartes/:slug/essais/vue { version }  une vidéo finale (essai ou normale) dont la lecture a démarré
//   POST /api/cartes/:slug/essais/annuler {}       « Annuler le test » : les essais pas encore partis sont retirés
//   POST /api/cartes/:slug/essais/resultats {}     « Voir les résultats maintenant » / « Relire les chiffres » (24/12/2026) :
//                                                  relevé et verdict tout de suite (ctx.jobTest, sous son verrou), puis la
//                                                  normale gagnante se fabrique derrière
export async function routesTest(ctx, m, p, corps, res) {
  if (p[0] !== "cartes" || p[2] !== "essais" || p.length !== 4 || m !== "POST") return false;
  const { config } = ctx;
  if (!testAccrochesActif(config)) return false;
  const slug = p[1];
  const maintenant = ctx.env?.STUDIO_MAINTENANT ? new Date(ctx.env.STUDIO_MAINTENANT) : new Date();
  if (p[3] === "vue") {
    if (!noterVue(config, slug, corps?.version, maintenant)) {
      ctx.envoyerJson(res, 404, { erreur: "INTROUVABLE", message: "Je ne trouve pas cette vidéo." });
      return true;
    }
    ctx.journal("essai_vu", { slug, version: corps.version });
    ctx.diffuser("test_accroches", { slug });
    ctx.rafraichir();
    ctx.envoyerJson(res, 200, { ok: true });
    return true;
  }
  if (p[3] === "annuler") {
    const t = testDe(config, slug, maintenant);
    if (!t?.peut_annuler) {
      ctx.envoyerJson(res, 409, { erreur: "RIEN_A_ANNULER", message: "Il n'y a plus de version à retirer pour ce reel d'essai." });
      return true;
    }
    const r = await ctx.publication.annulerTest(slug, maintenant);
    ctx.diffuser("test_accroches", { slug });
    ctx.rafraichir();
    ctx.envoyerJson(res, r.ok ? 200 : 409, r.ok ? r : { erreur: "ANNULATION", message: r.message });
    return true;
  }
  if (p[3] === "resultats") {
    const t = testDe(config, slug, maintenant);
    if (!t?.resultats_possibles) {
      const message = !t || !["programme", "en_test", "resultat", "gagnante_postee"].includes(t.etape) ? "Ce reel n'a pas de reel d'essai en cours."
        : ["resultat", "gagnante_postee"].includes(t.etape) ? "Ta version gagnante est déjà programmée en reel normal : les chiffres ne se relisent plus."
          : `Les résultats se lisent dès que toutes les versions sont parties. La dernière part ${quandDerniere(t)}.`;
      ctx.envoyerJson(res, 409, { erreur: "PAS_ENCORE", message });
      return true;
    }
    if (!ctx.jobTest) {
      ctx.envoyerJson(res, 409, { erreur: "INDISPONIBLE", message: "Je ne peux pas lire les chiffres pour l'instant. Réessaie dans un moment." });
      return true;
    }
    const r = await ctx.jobTest.resultats(slug);
    ctx.diffuser("test_accroches", { slug });
    ctx.rafraichir();
    ctx.envoyerJson(res, r.ok ? 200 : 409, r);
    if (r.ok) ctx.jobTest.fabriquerNormale(slug).catch(() => {});
    return true;
  }
  return false;
}

// « samedi 26 décembre à 13 h » : l'heure de la dernière version pas encore partie.
function quandDerniere(t) {
  const q = t.versions.filter((v) => v.statut !== "publié" && ["programmé", "envoyé"].includes(v.statut) && v.quand).map((v) => v.quand).sort().pop();
  if (!q) return "bientôt";
  return `${jourLisible(q.slice(0, 10))} à ${heureLisible(q.slice(11, 16))}`;
}

// Ce que dit une lecture à la demande refusée par zernio.py (BLOQUE <CODE> ...), en clair. Rien n'a changé.
function messageResultats(sortie) {
  const b = /^BLOQUE (\S+)(.*)$/m.exec(String(sortie || ""));
  const code = b?.[1] || null;
  if (code === "PAS_TOUS_PARTIS") {
    const ids = (b[2].trim().match(/\bv[1-5]\b/g) || []).map((x) => `V${x.slice(1)}`);
    const qui = ids.length > 1 ? `Les versions ${ids.slice(0, -1).join(", ")} et ${ids[ids.length - 1]} ne sont pas encore sorties` : ids.length ? `La ${ids[0]} n'est pas encore sortie` : "Une version n'est pas encore sortie";
    return { erreur: code, message: `${qui} sur Instagram : réessaie dans quelques minutes. Rien n'a changé.` };
  }
  if (code === "AUCUN_CHIFFRE") return { erreur: code, message: "Instagram n'a encore aucun chiffre pour ces versions : réessaie dans un moment. Rien n'a changé." };
  if (code === "NORMALE_PROGRAMMEE") return { erreur: code, message: "Ta version gagnante est déjà programmée en reel normal : les chiffres ne se relisent plus." };
  return { erreur: "LECTURE", message: `Je n'ai pas pu lire les chiffres. Rien n'a changé. Réessaie, et si ça recommence, préviens ${contact()}.` };
}

// Le travail périodique du test (lot D) : relevés, verdict, fabrication de la normale gagnante. Rien n'est publié ici.
// ctx : { config, file, journal, outil(script, args), maintenant(), rafraichir?, diffuser? }. Démarré et arrêté à côté de
// JobDeclinaisons. Les lectures chez Zernio passent par zernio.py (lecture seule : essais-releve) ; le verdict ne lit que
// le fichier ; la normale gagnante se fabrique par versions.py (composer, puis fabriquer en fond).
const VERIFIER_MS = 10 * 60 * 1000;
export class JobTestAccroches {
  constructor(ctx) {
    this.ctx = ctx;
    this.maintenant = ctx.maintenant || (() => new Date());
    this.zernio = ctx.zernio || ((args, o) => lancerZernio(configBrute(ctx.config), args, o));
    this.versions = ctx.versions || lancerVersions;
    this.enCours = null;
  }

  demarrer(premierDans = 45e3) {
    if (!testAccrochesActif(this.ctx.config)) return;
    this.premier = setTimeout(() => this.verifier().catch(() => {}), premierDans);
    this.premier.unref?.();
    this.minuterie = setInterval(() => this.verifier().catch(() => {}), VERIFIER_MS);
    this.minuterie.unref?.();
  }

  arreter() {
    clearTimeout(this.premier);
    if (this.minuterie) clearInterval(this.minuterie);
    this.minuterie = null;
  }

  // Prend le verrou du job (le même que le passage périodique : jamais deux lectures en même temps), attend le passage en
  // cours s'il y en a un.
  async sousVerrou(travail) {
    while (this.enCours) await this.enCours.catch(() => {});
    this.enCours = (async () => { try { return await travail(); } finally { this.enCours = null; } })();
    return this.enCours;
  }

  // « Voir les résultats maintenant » / « Relire les chiffres » (24/12/2026) : relevé de chaque version quel que soit son
  // âge, puis verdict, par zernio.py --tout-de-suite (lecture seule chez Zernio). Rend { ok, gagnante, phrase } ou
  // { ok: false, erreur, message } (rien d'écrit). Rien n'est publié.
  resultats(slug) {
    return this.sousVerrou(async () => {
      const { config, journal = () => {} } = this.ctx;
      const reglage = testAccrochesActif(config);
      if (!reglage) return { ok: false, erreur: "ETEINT", message: "Ce reel n'a pas de reel d'essai en cours." };
      const d = tousLesEssais(config).find(([s]) => s === slug)?.[1];
      if (!d) return { ok: false, erreur: "AUCUN_TEST", message: "Ce reel n'a pas de reel d'essai en cours." };
      const iso = this.maintenant().toISOString();
      const r = await this.zernio(["essais-releve", slug, "--tout-de-suite", "--maintenant", iso, "--pousser"], { timeoutMs: 120000 });
      journal("essais_releve_demande", { slug, code: r.code, ligne: derniere(r.sortie) });
      if (r.code !== 0 || !/^OK releves=/m.test(r.sortie || "")) return { ok: false, ...messageResultats(r.sortie) };
      const h = heuresEssais(d, ecartsReglage(reglage));
      const prevu = h?.verdict || `${jourPlus(d.jour, 1)} ${reglage.verdict}`;
      const v = await this.zernio(["essais-verdict", slug, "--tout-de-suite", "--prevu", prevu, "--heure", prevu.slice(11),
        "--ecart-reste", String(reglage.verdict_regle.ecart_reste_points), "--ecart-temps", String(reglage.verdict_regle.ecart_temps_pct),
        "--vues-min", String(reglage.verdict_regle.vues_min), "--maintenant", iso, "--pousser"], { timeoutMs: 120000 });
      journal("essais_verdict_demande", { slug, code: v.code, ligne: derniere(v.sortie) });
      const ok = /^OK gagnante=(v[1-5])/m.exec(v.sortie || "");
      if (v.code !== 0 || !ok) return { ok: false, ...messageResultats(v.sortie) };
      const phrase = /^VERDICT (.+)$/m.exec(v.sortie || "")?.[1] || "";
      return { ok: true, gagnante: ok[1], phrase, message: phrase ? `Résultat prêt. ${phrase}` : "Résultat prêt." };
    });
  }

  // La normale gagnante d'un contenu, tout de suite après un verdict demandé (même étape que le passage périodique).
  fabriquerNormale(slug) {
    return this.sousVerrou(async () => {
      const faits = [];
      await this.normaleDe(slug, this.maintenant(), faits);
      if (faits.length) { this.ctx.rafraichir?.(); this.ctx.diffuser?.("test_accroches", { slug }); }
      return faits;
    });
  }

  // Verdict posé : la normale gagnante (nK) se fabrique si elle n'est pas à jour. Jamais publiée ici.
  async normaleDe(slug, now, faits) {
    const { config, journal = () => {} } = this.ctx;
    const t = etatTest(config, slug, now);
    if (t?.etape === "resultat" && !t.normale.a_jour && !t.normale.en_fabrication) {
      const m = maitreDe(config, slug);
      if (m) {
        const c = await this.versions(config, ["composer", m.dossier, "--versions", t.normale.version]);
        const f = c.code === 0 ? await this.versions(config, ["fabriquer", m.dossier, "--versions", t.normale.version, "--fond"]) : c;
        faits.push({ slug, quoi: "normale", version: t.normale.version, code: f.code });
        journal("essais_normale", { slug, version: t.normale.version, code: f.code, ligne: derniere(f.sortie) });
      }
    }
  }

  verifier() {
    if (this.enCours) return this.enCours;
    this.enCours = (async () => {
      const faits = [];
      const { config, journal = () => {} } = this.ctx;
      try {
        const reglage = testAccrochesActif(config);
        if (!reglage) return faits;
        const now = this.maintenant();
        const iso = now.toISOString();
        for (const [slug, d] of tousLesEssais(config)) {
          if (["programme", "en_test", "releve"].includes(d.statut)) {
            const r = await this.zernio(["essais-releve", slug, "--maintenant", iso, "--pousser"], { timeoutMs: 120000 });
            faits.push({ slug, quoi: "releve", code: r.code });
            journal("essais_releve", { slug, code: r.code, ligne: derniere(r.sortie) });
            // Le verdict tombe quand le dernier essai a ses 24 h (chaque essai à son heure, 22/12/2026). zernio.py refuse
            // avant « --heure » le lendemain du jour du test (jour du premier essai) : on lui donne l'heure du verdict, qui
            // tombe ce lendemain-là ou plus tard, jamais avant.
            const h = heuresEssais(d, ecartsReglage(reglage));
            const quandVerdict = h?.verdict || `${jourPlus(d.jour, 1)} ${reglage.verdict}`;
            const heure = dateZurich(quandVerdict);
            if (heure && now.getTime() >= heure.getTime()) {
              const v = await this.zernio(["essais-verdict", slug, "--heure", quandVerdict.slice(11),
                "--ecart-reste", String(reglage.verdict_regle.ecart_reste_points), "--ecart-temps", String(reglage.verdict_regle.ecart_temps_pct),
                "--vues-min", String(reglage.verdict_regle.vues_min), "--maintenant", iso, "--pousser"], { timeoutMs: 120000 });
              faits.push({ slug, quoi: "verdict", code: v.code });
              journal("essais_verdict", { slug, code: v.code, ligne: derniere(v.sortie) });
            }
          }
          await this.normaleDe(slug, now, faits);
        }
        if (faits.length) { this.ctx.rafraichir?.(); for (const f of faits) this.ctx.diffuser?.("test_accroches", { slug: f.slug }); }
        return faits;
      } catch (e) {
        journal("essais_impossible", { erreur: String(e?.message || e).slice(0, 200) });
        return faits;
      } finally {
        this.enCours = null;
      }
    })();
    return this.enCours;
  }
}

function derniere(s) { return String(s || "").trim().split("\n").pop()?.slice(0, 200) || ""; }

// versions.py (brique du lot B), trouvé comme pour « Fabrique les essais » (cheminVersionsPy), dans son propre groupe de
// processus. STUDIO_DEPOT : versions.py y lit le test programmé (verrou des versions déjà programmées).
export function lancerVersions(config, args, { timeoutMs = 5 * 60 * 1000 } = {}) {
  const r = racines(config);
  const outil = cheminVersionsPy({ skills: r.skills });
  if (!outil) return Promise.resolve({ code: -1, sortie: "BLOQUE OUTIL_ABSENT versions.py" });
  const env = r.depot ? { ...process.env, STUDIO_DEPOT: r.depot } : process.env;
  return new Promise((resolve) => {
    let sortie = "";
    const p = spawn("python3", [outil, ...args], { detached: true, stdio: ["ignore", "pipe", "pipe"], env });
    const minuterie = setTimeout(() => { try { process.kill(-p.pid, "SIGTERM"); } catch { /* fini */ } }, timeoutMs);
    p.stdout.on("data", (b) => { sortie += b; });
    p.stderr.on("data", (b) => { sortie += b; });
    p.on("error", (e) => { clearTimeout(minuterie); resolve({ code: -1, sortie: String(e) }); });
    p.on("close", (code) => { clearTimeout(minuterie); resolve({ code, sortie }); });
  });
}
