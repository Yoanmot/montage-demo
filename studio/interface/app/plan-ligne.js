// Une ligne de « Plans à tourner » lue en champs et réécrite au même format (studio de Yoan, 28/12/2026) :
// « Vidéo, 9 s : ce qu'on voit ; cadre. Pour « la phrase ». » ou « Photo : ce qu'on voit. Pour « la phrase ». ».
// Le reste de la ligne (« ≈ », « environ », « , en une seule prise sans couper » après la durée, un « Pour » sans
// guillemets) est gardé tel quel tant que le champ n'a pas changé. Une ligne que ces champs ne savent pas réécrire à
// l'identique se retouche en entier (lirePlan rend null). Lue par l'outil du head of content, le plan de tournage et la
// comparaison à la Galerie (numérotation « Vidéo » / « Photo », durée « N s », phrase entre guillemets) : rien d'autre
// ne change. Module sans document : importé par les tests Node.

const TETE = /^(Vidéo|Video|Photo)\b([^:]*?)\s*:\s*([\s\S]*)$/i;
const DUREE = /^,\s*([^\d:,]*?)(\d+(?:[.,]\d+)?)\s*s\b([^:]*)$/;
const plat = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

// Le dernier « Pour » hors des guillemets, précédé d'une ponctuation ou d'un blanc : là commence la phrase servie.
function coupePour(corps) {
  let prof = 0; let pos = -1;
  for (let i = 0; i < corps.length; i++) {
    const c = corps[i];
    if (c === "«") prof++;
    else if (c === "»") prof = Math.max(0, prof - 1);
    else if (prof === 0 && corps.startsWith("Pour ", i) && i > 0 && /\s/.test(corps[i - 1])) pos = i;
  }
  return pos;
}

export function lirePlan(ligne) {
  const s = plat(ligne).replace(/^[-*]\s*/, "");
  const m = TETE.exec(s);
  if (!m) return null;
  const photo = /^photo$/i.test(m[1]);
  let duree = null, avantDuree = "", apresDuree = "";
  const reste = m[2].trim();
  if (reste) {
    const d = DUREE.exec(m[2]);
    if (!d || photo) return null;
    avantDuree = d[1]; duree = Number(d[2].replace(",", ".")); apresDuree = d[3].replace(/\s+$/, "");
  }
  const corps = m[3];
  const k = coupePour(corps);
  let voit = corps, pour = null, guillemets = false, sep = ". ", fin = ".";
  if (k >= 0) {
    const avant = corps.slice(0, k);
    const ponct = /([.;,]?)\s*$/.exec(avant)[1];
    voit = avant.replace(/[.;,]?\s*$/, "");
    sep = `${ponct} `;
    const queue = corps.slice(k + 5).trim();
    fin = /\.$/.test(queue) ? "." : "";
    const p = queue.replace(/\.$/, "").trim();
    const q = /^«\s*([^«»]*?)\s*»$/.exec(p);
    if (q) { pour = q[1]; guillemets = true; } else pour = p;
  } else {
    fin = /\.$/.test(corps) ? "." : "";
    voit = corps.replace(/\.$/, "");
  }
  const lu = { type: photo ? "photo" : "video", duree, voit: voit.trim(), pour, _: { mot: m[1], avantDuree, apresDuree, dureeBrute: duree, guillemets, sep, fin } };
  // Seule une ligne réécrite à l'identique se retouche par champs.
  return ecrirePlan(lu, lu) === s ? lu : null;
}

// La ligne (sans le tiret de liste) pour ces champs, au format de `lu` (ce qui n'a pas changé reste tel quel).
// Erreurs : { erreur } avec une phrase pour Yoan.
export function ecrirePlan(lu, champs) {
  const o = lu?._ || { mot: "Vidéo", avantDuree: "", apresDuree: "", dureeBrute: null, guillemets: true, sep: ". ", fin: "." };
  const photo = champs.type === "photo";
  const voit = plat(champs.voit).replace(/[.;,]+$/, "");
  if (!voit) return { erreur: "Dis ce qu'on voit dans ce plan." };
  let tete;
  if (photo) tete = /^photo$/i.test(o.mot) ? o.mot : "Photo";
  else {
    const mot = /^vid/i.test(o.mot) ? o.mot : "Vidéo";
    const n = plat(champs.duree) === "" ? null : Number(plat(champs.duree).replace(",", "."));
    if (n != null && !(Number.isFinite(n) && n > 0 && n <= 600)) return { erreur: "Donne une durée en secondes, entre 1 et 600." };
    // Sans durée : seulement une vidéo qui n'en avait déjà pas.
    if (n == null && !(lu?.type === "video" && o.dureeBrute == null)) return { erreur: "Donne la durée de ce plan, en secondes." };
    tete = n == null ? mot : `${mot}, ${n === o.dureeBrute ? o.avantDuree : ""}${String(n).replace(".", ",")} s${lu?.type === "video" ? o.apresDuree : ""}`;
  }
  const brut = plat(champs.pour);
  const memePour = Boolean(lu) && brut === plat(lu.pour);
  // Des guillemets tapés autour de toute la phrase ne se doublent pas.
  const pour = memePour ? brut : (/^«[^«»]*»$/.test(brut) ? brut.slice(1, -1).trim() : brut);
  // Un « Pour » nouveau ou retouché s'écrit entre guillemets (la comparaison à la Galerie y lit la phrase) ; un « Pour »
  // sans guillemets qui n'a pas bougé reste tel quel.
  const queue = !pour ? "" : `${memePour ? o.sep : ". "}Pour ${memePour && !o.guillemets ? pour : `« ${pour} »`}`;
  return `${tete} : ${voit}${queue}${memePour ? o.fin : "."}`;
}

// Le corps de « Plans à tourner » avec le plan `texte` remplacé par `nouvelle` (même ligne, même tiret) ; null si le plan
// n'y est plus tel quel.
export function remplacerPlan(corpsPlans, texte, nouvelle) {
  const lignes = String(corpsPlans || "").split("\n");
  const i = lignes.findIndex((l) => plat(l.replace(/^\s*[-*]\s*/, "")) === plat(texte));
  if (i < 0) return null;
  const tiret = /^\s*[-*]\s*/.exec(lignes[i])?.[0] || "- ";
  lignes[i] = tiret + nouvelle;
  return lignes.join("\n");
}
