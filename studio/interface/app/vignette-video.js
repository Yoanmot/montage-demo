// Une petite vidéo qui se regarde en plein écran (01/01/2027, Yoan : « je ne peux pas mettre la vidéo en plein écran » dans
// Poster, sur les versions d'un reel d'essai). À 72 px de large, les contrôles de WebKit (le moteur de la fenêtre du studio)
// n'ont pas la place : le bouton du son recouvre celui du plein écran, qui ne se clique plus (il faut environ 120 px pour
// qu'ils soient côte à côte). La vignette n'a donc pas de contrôles : un clic la lance en plein écran, avec les contrôles
// habituels ; en sortant du plein écran, elle s'arrête et redevient une vignette. Si le plein écran est refusé, elle se lit
// sur place avec ses contrôles, comme avant.
// src : l'adresse de la vidéo ; nom : ce qu'on regarde (« la V2 ») ; classe, width, height : ceux de l'ancienne <video>.
import { el, icone } from "./outils.js";

export function vignetteVideo({ src, nom, classe = "", width = null, height = null }) {
  const v = el("video", { class: classe, src, preload: "metadata", playsinline: true, width, height });
  const lire = el("button", { class: "vignette-video-lire", type: "button", "aria-label": `Regarder ${nom} en plein écran`, title: "Regarder en plein écran",
    html: `<span class="vignette-video-rond">${icone("lecture")}</span>` });
  const enPlein = () => (document.fullscreenElement || document.webkitFullscreenElement || null) === v;
  const evts = ["fullscreenchange", "webkitfullscreenchange"];
  const suivre = () => {
    if (enPlein()) return;
    for (const e of evts) document.removeEventListener(e, suivre);
    v.pause();
    v.controls = false;
  };
  lire.addEventListener("click", async () => {
    v.controls = true;
    // La lecture part dans le geste du clic (un plein écran refusé consomme ce geste dans Chrome, et la lecture avec le son
    // serait alors bloquée).
    v.play().catch(() => {});
    for (const e of evts) document.addEventListener(e, suivre);
    try {
      if (v.requestFullscreen) await v.requestFullscreen();
      else if (v.webkitRequestFullscreen) v.webkitRequestFullscreen();
      else throw new Error("plein écran absent");
    } catch {
      // Refusé : lecture sur place, contrôles visibles (la vignette ne redevient pas une vignette).
      for (const e of evts) document.removeEventListener(e, suivre);
      lire.hidden = true;
    }
  });
  return el("span", { class: "vignette-video" }, v, lire);
}
