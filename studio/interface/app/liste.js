// La liste déroulante du studio, à la place de celle du Mac. Le vrai <select> reste dans la page, caché : il garde la valeur
// et envoie ses événements « change », donc le code qui l'utilise ne change pas.
import { el, icone } from "./outils.js";

function habiller(sel) {
  if (sel.dataset.habille || sel.multiple) return; sel.dataset.habille = "1";
  const b = el("button", { type: "button", class: `${sel.className} ld-b`, "aria-haspopup": "listbox", "aria-expanded": "false" }, el("span", {}), el("i", { html: icone("bas") }));
  const z = el("span", { class: "ld" }, b); sel.before(z); z.append(sel); sel.classList.add("ld-cache"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
  let pop = null;
  const maj = () => { b.firstChild.textContent = sel.selectedOptions[0]?.textContent || ""; b.disabled = sel.disabled; const nom = sel.getAttribute("aria-label"); if (nom) b.setAttribute("aria-label", `${nom} : ${b.firstChild.textContent}`); };
  const fermer = (focus) => { if (!pop) return; pop.remove(); pop = null; b.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", dehors, true); document.removeEventListener("scroll", defile, true); window.removeEventListener("resize", fermer); if (focus === true) b.focus(); };
  const dehors = (e) => { if (!pop?.contains(e.target) && !b.contains(e.target)) fermer(); };
  const defile = (e) => { if (!pop?.contains(e.target)) fermer(); };
  const choisir = (o) => { fermer(true); if (sel.value === o.value) return; sel.value = o.value; maj(); sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); };
  const ouvrir = () => {
    if (pop) { fermer(true); return; } if (sel.disabled) return;
    pop = el("div", { class: "ld-pop", role: "listbox", "aria-label": sel.getAttribute("aria-label") || "Choix" }, ...[...sel.options].map((o) => el("button", { type: "button", role: "option", "aria-selected": String(o.selected), disabled: o.disabled || null, onclick: () => choisir(o) }, el("span", {}, o.textContent), el("i", { html: icone("coche") }))));
    (b.closest(".boite, dialog") || document.body).append(pop); const r = b.getBoundingClientRect(); const h = Math.min(pop.scrollHeight + 2, 320);
    const bas = innerHeight - r.bottom - 14; const haut = bas < h && r.top > bas; pop.style.minWidth = `${r.width}px`; pop.style.maxHeight = `${Math.min(320, haut ? r.top - 14 : bas)}px`;
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 10))}px`; pop.style.top = haut ? `${r.top - pop.offsetHeight - 6}px` : `${r.bottom + 6}px`;
    b.setAttribute("aria-expanded", "true"); document.addEventListener("pointerdown", dehors, true); document.addEventListener("scroll", defile, true); window.addEventListener("resize", fermer);
    const os = [...pop.querySelectorAll("button:not(:disabled)")]; (os.find((x) => x.getAttribute("aria-selected") === "true") || os[0])?.focus();
    let tape = "", quand = 0;
    pop.addEventListener("keydown", (e) => { const i = os.indexOf(document.activeElement); const va = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: os.length - 1 }[e.key];
      if (va !== undefined) { e.preventDefault(); os[Math.max(0, Math.min(os.length - 1, va))]?.focus(); } else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); fermer(true); }
      else if (e.key.length === 1 && e.key !== " ") { tape = Date.now() - quand > 700 ? e.key : tape + e.key; quand = Date.now(); os.find((x) => x.textContent.toLowerCase().startsWith(tape.toLowerCase()))?.focus(); } });
  };
  b.addEventListener("click", (e) => { e.preventDefault(); ouvrir(); }); b.addEventListener("keydown", (e) => { if (["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); ouvrir(); } });
  sel.addEventListener("change", maj); sel.focus = (o) => b.focus(o);
  const v = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value"); Object.defineProperty(sel, "value", { configurable: true, get: () => v.get.call(sel), set: (x) => { v.set.call(sel, x); maj(); } });
  new MutationObserver(maj).observe(sel, { attributes: true, attributeFilter: ["disabled", "aria-label"], childList: true, subtree: true }); maj();
}
export function brancherListes() {
  const voir = (n) => { if (n.nodeType !== 1) return; if (n.matches("select")) habiller(n); else n.querySelectorAll("select").forEach(habiller); };
  voir(document.body); new MutationObserver((l) => { for (const m of l) m.addedNodes.forEach(voir); }).observe(document.body, { childList: true, subtree: true });
}
