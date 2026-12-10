// Le son d'Instagram posé sous un reel (studio de Yoan, 10/12/2026) : le lien collé, les volumes, le mélange de
// l'aperçu. Module pur : la page (programmer.js) s'en sert pour la section « Son », le serveur (sons-instagram.mjs,
// publication.mjs) pour les mêmes contrôles, et les tests pour mesurer le mélange.
//
// Ce que fait Instagram (docs Zernio et Meta lues le 10/12/2026) : le son et la vidéo ont chacun un volume de 0 à 100
// (100 par défaut), le son part avec la vidéo. Rien n'est dit d'un point de départ dans le son, d'une boucle quand il
// est plus court que la vidéo, ni d'une égalisation du volume : l'aperçu part du début du son, sans boucle, et le dit.

// Un son d'Instagram : https://www.instagram.com/reels/audio/<id>/ (aussi /reel/audio/, sans www, avec des paramètres
// ou un #), ou l'identifiant seul. Rend l'identifiant, ou null.
export const SON_ID = /^[0-9]{5,30}$/;
export function idDuLien(texte) {
  const t = String(texte ?? "").trim();
  if (SON_ID.test(t)) return t;
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  if (!/^(?:www\.|m\.)?instagram\.com$/i.test(u.hostname)) return null;
  const m = /^\/reels?\/audio\/([0-9]{5,30})\/?$/i.exec(u.pathname);
  return m ? m[1] : null;
}

// Les volumes : entiers de 0 à 100. Par défaut, le son en fond reste sous la voix (25), la voix entière (100).
export const VOLUMES_DEFAUT = { son: 25, voix: 100 };
export function volume(v, defaut) {
  const n = Number(v);
  if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return defaut;
  return Math.min(100, Math.max(0, Math.round(n)));
}
// Le gain appliqué à une piste dans l'aperçu : linéaire, volume / 100 (même échelle que les réglages d'Instagram).
export const gain = (v) => volume(v, 0) / 100;

// « 11 s », « 1 min 05 s ».
export function duree(ms) {
  const s = Math.round(Number(ms) / 1000);
  if (!Number.isFinite(s) || s < 0) return null;
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

// Le son comparé à la vidéo : null s'il couvre toute la vidéo (ou si une durée manque), sinon la phrase à montrer.
export function phraseDuree(sonMs, videoS) {
  const v = Number(videoS);
  const s = Number(sonMs) / 1000;
  if (!Number.isFinite(v) || !Number.isFinite(s) || v <= 0 || s <= 0) return null;
  if (s + 0.5 >= v) return null;
  return `Le son dure ${duree(sonMs)}, ta vidéo ${duree(v * 1000)}. Dans l'aperçu, il s'arrête à ${duree(sonMs)} et on n'entend plus que ta voix : Instagram ne dit pas s'il le répète.`;
}

// Le mélange de l'aperçu : la voix (son de la vidéo, déjà branché sur `voix`) et le son (AudioBuffer), chacun derrière
// son gain linéaire, additionnés à la sortie. Le son démarre à `depart` depuis son début, sans boucle : il s'arrête à sa
// fin. Rend de quoi régler les volumes pendant l'écoute et arrêter le son.
export function brancherMelange(ctx, { voix = null, son = null, sonVolume, voixVolume, depart = ctx.currentTime, sortie = ctx.destination }) {
  const gVoix = ctx.createGain();
  const gSon = ctx.createGain();
  gVoix.gain.value = gain(voixVolume);
  gSon.gain.value = gain(sonVolume);
  gVoix.connect(sortie);
  gSon.connect(sortie);
  if (voix) voix.connect(gVoix);
  let source = null;
  if (son) {
    source = ctx.createBufferSource();
    source.buffer = son;
    source.loop = false;
    source.connect(gSon);
    source.start(depart, 0);
  }
  return {
    gVoix, gSon, source,
    regler(sv, vv) {
      if (sv !== undefined) gSon.gain.value = gain(sv);
      if (vv !== undefined) gVoix.gain.value = gain(vv);
    },
    arreter() {
      try { source?.stop(); } catch { /* déjà fini */ }
      try { source?.disconnect(); } catch { /* rien */ }
      try { voix?.disconnect(gVoix); } catch { /* rien */ }
      gVoix.disconnect(); gSon.disconnect();
    },
  };
}
