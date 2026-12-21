// Calculs de l'aperçu sans DOM (testés côté serveur) : le plan caméra à l'image n, comme le rendu.
const FPS = 30;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const eo = (p) => { p = clamp(p, 0, 1); return 1 - (1 - p) ** 2; };
const eio = (p) => { p = clamp(p, 0, 1); return p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2; };

// Échelle d'un zoom à l'image n, comme le graphe du rendu (zooms.py, graphe) : dézoom d'ouverture d'un pas égal par
// image ; geste en mouvement = moyenne des 10 sous-images de l'obturateur ; geste posé = son échelle.
export function zoomA(zooms, n) {
  for (const z of zooms || []) {
    if (z.type === "ouverture") {
      if (n >= 0 && n < z.f1) return { s: z.echelle - (z.echelle - 1) * n / z.f1, ancre: z.ancre };
      continue;
    }
    if (n < z.f0 || n >= z.f1) continue;
    if (n >= z.fixe) return { s: z.echelle, ancre: suivre(z, n) };
    let somme = 0;
    for (let j = 0; j < 10; j++) {
      const t = (n + j / 10) / FPS;
      const p = t < z.t0 ? 0 : (t - z.t0) / z.duree;
      somme += 1 + (z.echelle - 1) * (z.courbe === "power2.out" ? eo(p) : eio(p));
    }
    return { s: somme / 10, ancre: z.ancre };
  }
  return { s: 1, ancre: [0.5, 0.5] };
}

// Zoom qui suit sa tête (zooms.py, « suivi ») : le cadre se décale de d (part de l'image) à l'image n, interpolé entre
// les images clés comme dans le rendu. Décaler le cadre de d à l'échelle s revient à poser l'ancre en a + d s / (s - 1).
export function decalageSuivi(suivi, n) {
  const I = suivi.images, D = suivi.decalage;
  if (n <= I[0]) return D[0];
  for (let k = 0; k < I.length - 1; k++) {
    if (n < I[k + 1]) { const u = (n - I[k]) / (I[k + 1] - I[k]); return [D[k][0] + (D[k + 1][0] - D[k][0]) * u, D[k][1] + (D[k + 1][1] - D[k][1]) * u]; }
  }
  return D[D.length - 1];
}
function suivre(z, n) {
  if (!z.suivi || !(z.echelle > 1)) return z.ancre;
  const [dx, dy] = decalageSuivi(z.suivi, n), f = z.echelle / (z.echelle - 1);
  return [z.ancre[0] + dx * f, z.ancre[1] + dy * f];
}

// Le plan caméra à l'image n : zoom, décalage (px sur la hauteur du cadre, 1920 en vertical ; axe « x » : px sur sa
// largeur, le plan poussé de côté, demi-écran d'une vidéo 16:9), flou (rayon en px sur sa largeur, 1080 en vertical ;
// assombrissement).
export function planA(d, n) {
  const z = zoomA(d.zooms, n);
  let dx = 0, dy = 0;
  for (const x of d.decalages || []) {
    if (n < x.debut || n >= x.debut + x.valeurs.length) continue;
    if (x.axe === "x") dx = x.valeurs[n - x.debut]; else dy = x.valeurs[n - x.debut];
  }
  const flou = (d.flous || []).find((f) => n >= f.debut && n < f.fin) || null;
  return { ...z, dx, dy, flou };
}

// Test d'accroches (19/12/2026) : les plages du maître jouées à la suite, dans l'ordre de la version (accroche, corps, fin),
// qui n'est pas celui du maître (accroche 2 : 433-755, puis le corps 322-433). Position dans la version jouée <-> image du
// maître. Chaque plage se cherche par son contenu, jamais en supposant les plages rangées (21/12/2026 : le temps et le
// curseur restaient à 0 pendant tout le corps des accroches 2 et suivantes).
export function indexPlage(plages, n) { return plages.findIndex((x) => n >= x.debut && n < x.fin); }

// Une image hors de la version jouée revient au début de la plage suivante dans le maître (ou à la fin de la dernière).
export function dansLesPlages(plages, n) {
  if (indexPlage(plages, n) >= 0) return n;
  const suivante = plages.find((x) => x.debut > n);
  return suivante ? suivante.debut : plages[plages.length - 1].fin - 1;
}

export function versVirtuel(plages, n) {
  let t = 0;
  for (const x of plages) {
    if (n >= x.debut && n < x.fin) return t + n - x.debut;
    t += x.fin - x.debut;
  }
  return versVirtuel(plages, dansLesPlages(plages, n));
}

export function versMaitre(plages, v) {
  let t = 0;
  for (const x of plages) {
    if (v < t + x.fin - x.debut) return x.debut + Math.max(0, v - t);
    t += x.fin - x.debut;
  }
  return plages[plages.length - 1].fin - 1;
}
