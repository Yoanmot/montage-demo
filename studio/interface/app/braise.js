// Interface « braise » (studio de Yoan, réglage "interface": "2", 19/12/2026) : le logo et la barre du haut avec la
// navigation. Sans le réglage, rien ici n'est appelé (BRAISE de commun.js).
import { el } from "./outils.js";

// ---------- Logos ----------
const DEFS = `<defs>
<linearGradient id="lb-haut" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF3DC"/><stop offset="1" stop-color="#FFC463"/></linearGradient>
<linearGradient id="lb-gauche" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB02E"/><stop offset="1" stop-color="#E9780C"/></linearGradient>
<linearGradient id="lb-droite" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D2660A"/><stop offset="1" stop-color="#7C3205"/></linearGradient>
<linearGradient id="lb-liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFBE4A"/><stop offset="1" stop-color="#C4560A"/></linearGradient>
<radialGradient id="lb-orbe" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#FFF0D2"/><stop offset=".3" stop-color="#FFB236"/><stop offset=".75" stop-color="#D9640A"/><stop offset="1" stop-color="#7C3205"/></radialGradient>
</defs>`;
const LECTURE = `<path d="M40 43 71 61 40 79Z" fill="#1A0D04" stroke="#1A0D04" stroke-width="13" stroke-linejoin="round"/><path d="M40 43 71 61 40 79Z" fill="#FFF3DC" stroke="#FFF3DC" stroke-width="5" stroke-linejoin="round"/>`;
const LOGOS = {
  bloc: { nom: "Le bloc", svg: `<g stroke-linejoin="round" stroke-width="5"><path d="M50 10 84 29.500 50 49 16 29.500Z" fill="url(#lb-haut)" stroke="url(#lb-haut)"/><path d="M14 36 47 55V91L14 72Z" fill="url(#lb-gauche)" stroke="url(#lb-gauche)"/><path d="M86 36 53 55V91L86 72Z" fill="url(#lb-droite)" stroke="url(#lb-droite)"/></g><g transform="translate(0 -9)">${LECTURE}</g>` },
};
export const IDS_LOGOS = Object.keys(LOGOS);
export const nomLogo = (id) => LOGOS[id].nom;
export const svgLogo = (id) => `<svg viewBox="0 0 100 100" aria-hidden="true">${DEFS}${LOGOS[id].svg}</svg>`;

export function monterBraise() {
  const marque = document.querySelector(".marque");
  const nom = marque.querySelector(".mot")?.textContent || "Studio";
  const tuile = el("span", { class: "logo-tuile", html: svgLogo("bloc") });
  marque.replaceChildren(tuile, el("span", { class: "logo-mot" }, nom));
  const gauche = el("div", { class: "barre-gauche" });
  marque.before(gauche); gauche.append(marque);
  gauche.after(el("nav", { class: "nav-braise", "aria-label": "Pages du studio" }));
  // La lumière suit la souris sur les cards de l'accueil.
  document.addEventListener("pointermove", (e) => {
    const c = e.target.closest?.(".b-carte, .ligne");
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--x", `${e.clientX - r.left}px`); c.style.setProperty("--y", `${e.clientY - r.top}px`);
  }, { passive: true });
}
