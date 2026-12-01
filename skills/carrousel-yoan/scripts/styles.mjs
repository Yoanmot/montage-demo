// styles.mjs : les styles « faits à la main » des carrousels de Yoan (choisis le 2026-12-01).
//   uni    fond uni, texte simple, un trait doré tracé à la main
//   notes  une note de l'iPhone, en mode sombre
//   tweet  une capture de X, en mode sombre
//   photo  une vraie photo ou un plan filmé, texte posé en étiquettes comme dans Instagram
// Le texte arrive tel quel du head of content : rien n'est reformulé, ajouté ni retiré.
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, extname, join, resolve } from 'node:path';
import { urlFichier } from './theme.mjs';

export const STYLES = ['uni', 'notes', 'tweet', 'photo'];
export const CHARTE = 'charte';
const DORE = '#F2B544', BRUN = '#20140C', CREME = '#F3E8D6', ENCRE = '#17100B';
const SF = "-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','Helvetica Neue',sans-serif";
const TAILLE_MIN = { uni: 30, notes: 32, tweet: 32, photo: 34 };

export const styleDe = (carrousel, slide) => slide.style || carrousel.style || null;
export const aDesStyles = (c) => Boolean(c?.style && c.style !== CHARTE) || (c?.slides || []).some((s) => s.style && s.style !== CHARTE);

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const nu = (t) => String(t || '').replace(/\*\*|__|==/g, '');
// « mot ? » : le signe ne part jamais seul à la ligne.
const colle = (t) => t.replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ');
export const blocs = (t) => String(t || '').split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

// **gras** ; __phrase__ = l'accent du style ; == == sans effet. Les signes ne s'affichent jamais.
function riche(t, style) {
  const acc = { uni: 'u', notes: 'a', tweet: null, photo: 'b' }[style];
  const gras = style === 'tweet' ? null : 'b';
  return colle(esc(t))
    .replace(/__(.+?)__/g, acc ? `<${acc}>$1</${acc}>` : '$1')
    .replace(/\*\*(.+?)\*\*/g, gras ? `<${gras}>$1</${gras}>` : '$1')
    .replace(/==/g, '');
}

// Les morceaux d'une slide, dans l'ordre de lecture : { titre, avant[], etapes[], apres[] }
export function morceaux(s) {
  const etapes = (s.etapes || []).map((e) => (typeof e === 'string' ? e : e.texte || e.txt || '')).map((e) => e.trim()).filter(Boolean);
  return {
    titre: String(s.titre || '').trim(),
    avant: [...blocs(s.texte), ...blocs(s.punch)],
    etapes,
    apres: [...blocs(s.closer), ...blocs(s.action)],
  };
}

const p = (l, st) => l.map((x) => `<p>${riche(x, st)}</p>`).join('');

function uni(s, i, n) {
  const m = morceaux(s);
  // Couverture et fin en brun, le reste en crème ; « fond » sur la slide pour choisir.
  const sombre = s.fond ? s.fond === 'brun' : i === 0 || i === n - 1;
  const [bg, c, d] = sombre ? [BRUN, '#F4EBDD', '#CDBDA7'] : [CREME, ENCRE, '#5A4A3B'];
  return {
    fond: bg, base: 46,
    css: `body{color:${c};font-family:'Inter Tight'}.in{justify-content:center}h1{font-weight:700;font-size:2.1em;letter-spacing:-.03em;word-spacing:.04em;line-height:1.12;text-wrap:balance}
      p,li{font-weight:500;letter-spacing:-.012em;line-height:1.34;color:${d}}h1+p,h1+ul{margin-top:1.15em}p+p,p+ul,ul+p{margin-top:.8em}
      ul{list-style:none}li{display:flex;gap:.8em}li+li{margin-top:.75em}li i{font-style:normal;font-weight:700;color:${sombre ? DORE : '#A8640F'}}
      b{font-weight:700;color:${c}}u{text-decoration:none;padding-bottom:.14em;background:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 420 26' preserveAspectRatio='none'><path d='M6 15C90 6 200 5 300 9S400 14 412 10' fill='none' stroke='${DORE}' stroke-width='9' stroke-linecap='round'/></svg>`)}") 0 100%/100% .24em no-repeat;-webkit-box-decoration-break:clone}
      .sig{position:absolute;left:100px;bottom:64px;font:500 30px 'Inter Tight';color:${d}}.z{left:100px;right:100px;top:110px;bottom:150px}`,
    html: `<h1>${riche(m.titre, 'uni')}</h1>${p(m.avant, 'uni')}${m.etapes.length ? `<ul>${m.etapes.map((e, k) => `<li>${m.etapes.some((x) => /^\W*\d/.test(x)) ? '' : `<i>${k + 1}.</i>`}<span>${riche(e, 'uni')}</span></li>`).join('')}</ul>` : ''}${p(m.apres, 'uni')}`,
    hors: '<div class=sig>@ia.yoan</div>', grain: .14,
  };
}

function notes(s) {
  const m = morceaux(s);
  const ic = (d) => `<svg width=46 height=46 viewBox='0 0 24 24' fill=none stroke='${DORE}' stroke-width=1.9 stroke-linecap=round stroke-linejoin=round>${d}</svg>`;
  const coches = new Set(s.coches || []);
  return {
    fond: '#000', base: 52,
    css: `body{color:#fff;font-family:${SF}}h1{font-weight:700;font-size:1.48em;letter-spacing:-.018em;line-height:1.16;text-wrap:balance}p,li{line-height:1.36;letter-spacing:-.008em}
      h1+p,h1+ul{margin-top:.8em}p+p,p+ul,ul+p{margin-top:.85em}b{font-weight:700}a{color:${DORE}}ul{list-style:none}li{display:flex;gap:.55em;align-items:flex-start}li+li{margin-top:.62em}
      li i{flex:none;width:.98em;height:.98em;border-radius:50%;border:.07em solid #5A5A5E;margin-top:.17em;display:grid;place-items:center}li i.x{background:${DORE};border-color:${DORE}}li i svg{width:.62em;height:.62em}
      .bar{position:absolute;top:60px;left:50px;right:60px;display:flex;justify-content:space-between;align-items:center;color:${DORE};font-size:44px}.bar span{display:flex;align-items:center;gap:8px}
      .z{left:80px;right:80px;top:182px;bottom:90px}`,
    html: `<h1>${riche(m.titre, 'notes')}</h1>${p(m.avant, 'notes')}${m.etapes.length ? `<ul>${m.etapes.map((e, k) => `<li><i class=${coches.has(k + 1) ? 'x' : 'o'}>${coches.has(k + 1) ? "<svg viewBox='0 0 24 24' fill=none stroke='#000' stroke-width=4 stroke-linecap=round stroke-linejoin=round><path d='M4 13l5 5L20 6'/></svg>" : ''}</i><span>${riche(e, 'notes')}</span></li>`).join('')}</ul>` : ''}${p(m.apres, 'notes')}`,
    hors: `<div class=bar><span>${ic("<path d='M15 5l-7 7 7 7'/>")}Notes</span><span style='gap:42px'>${ic("<path d='M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2'/>")}<b style='font-weight:600'>OK</b></span></div>`, grain: 0,
  };
}

const BADGE = "<svg class=bd viewBox='0 0 22 22'><path fill='#1D9BF0' d='M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.438 1.69-.882.445-.47.749-1.055.878-1.688.13-.633.08-1.29-.144-1.896.587-.274 1.087-.705 1.443-1.245.356-.54.555-1.17.574-1.817zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z'/></svg>";

function tweet(s, i, n, c, da) {
  const m = morceaux(s);
  const ic = (d) => `<svg viewBox='0 0 24 24' fill=none stroke='#71767B' stroke-width=1.6 stroke-linecap=round stroke-linejoin=round>${d}</svg>`;
  return {
    fond: '#000', base: 48,
    // Proportions d'une capture iPhone : texte 17, nom et @ 15, photo 40.
    css: `body{color:#E7E9EA;font-family:'Inter'}.in{justify-content:center}.t{display:flex;align-items:center;gap:.7em;margin-bottom:.72em}.t img{width:2.35em;height:2.35em;border-radius:50%;object-fit:cover}
      .n{flex:1;font-size:.88em;line-height:1.33}.n b{font-weight:700;display:flex;align-items:center;gap:.13em}.n span{color:#71767B}.bd{width:1.25em;height:1.25em}.pl{width:1.15em;height:1.15em;align-self:flex-start;margin-top:.15em}
      p{font-weight:400;line-height:1.41;letter-spacing:-.003em}p+p{margin-top:1.1em}
      .ac{display:flex;justify-content:space-between;border-top:2px solid #2F3336;margin-top:1.25em;padding-top:.8em}.ac svg{width:1.12em;height:1.12em}
      .z{left:72px;right:72px;top:90px;bottom:90px}`,
    html: `<div class=t><img src="${urlFichier(resolve(c.avatar || join(da, 'avatar.jpg')))}"><div class=n><b>${esc(c.nom || 'Yoan')}${c.certifie ? BADGE : ''}</b><span>${esc(c.pseudo || '@ia.yoan')}</span></div><svg class=pl viewBox='0 0 24 24' fill='#71767B'><circle cx=4 cy=12 r=2 /><circle cx=12 cy=12 r=2 /><circle cx=20 cy=12 r=2 /></svg></div>
      ${p([m.titre, ...m.avant, ...m.etapes, ...m.apres].filter(Boolean), 'tweet')}
      <div class=ac>${ic("<path d='M12 4c5 0 9 3.2 9 7.4 0 4.6-4.2 7.2-8 9.1v-1.9C7.6 18.6 3 15.600 3 11.400 3 7.200 7 4 12 4z'/>")}${ic("<path d='M4 9l3-3 3 3M7 6v9a3 3 0 003 3h3M20 15l-3 3-3-3M17 18V9a3 3 0 00-3-3h-3'/>")}${ic("<path d='M12 20.500S3.500 15.500 3.500 9.500A4.700 4.700 0 0112 6.800a4.700 4.700 0 018.500 2.700c0 6-8.500 11-8.500 11z'/>")}${ic("<path d='M6 4h12v17l-6-4.500L6 21z'/>")}${ic("<path d='M12 15V3M8 7l4-4 4 4M4 14v6h16v-6'/>")}</div>`,
    hors: '', grain: 0,
  };
}

function photo(s, i, n, c, da, image) {
  const m = morceaux(s);
  const et = (t, k) => `<div class="e ${k}"><span>${riche(t, 'photo')}</span></div>`;
  const voile = typeof s.voile === 'number' ? Math.min(.9, Math.max(0, s.voile)) : .22;
  const fond = image ? `linear-gradient(rgba(30,14,4,${voile}),rgba(30,14,4,${voile})),url("${urlFichier(image)}") ${/^[\d.%\s]+$/.test(s.cadrage || '') ? s.cadrage : '50% 50%'}/cover` : BRUN;
  const place = { haut: 'flex-start', centre: 'center', bas: 'flex-end' }[s.position] || (image ? 'flex-start' : 'center');
  return {
    fond, base: 46,
    css: `body{font-family:${SF}}body::before{${image ? 'filter:sepia(.18) saturate(1.12) contrast(1.06)' : ''}}.in{justify-content:${place};gap:.75em}.e{text-align:center;line-height:1.5;font-weight:600;letter-spacing:-.012em;text-wrap:balance}
      .e span{padding:.1em .34em .13em;border-radius:.26em;-webkit-box-decoration-break:clone;background:#fff;color:#111}.e.h{font-size:1.42em;letter-spacing:-.02em}.e.k span{background:#120B07;color:#fff}.e.g span{background:${DORE};color:${ENCRE}}b{font-weight:700}
      .z{left:64px;right:64px;top:96px;bottom:110px}`,
    html: et(m.titre, 'h') + m.avant.map((t) => et(t, 'k')).join('') + m.etapes.map((t) => et(t, 'w')).join('') + m.apres.map((t) => et(t, 'g')).join(''),
    hors: '', grain: .12,
  };
}

const MOTEURS = { uni, notes, tweet, photo };

// HEIC, ou photo énorme : une copie JPEG que le navigateur sait lire.
function imageLisible(f, src, k) {
  const a = resolve(f);
  if (!existsSync(a)) throw new Error(`PHOTO_ILLISIBLE : ${basename(a)} introuvable`);
  if (/^\.(jpe?g|png|webp)$/i.test(extname(a))) return a;
  const out = join(src, `photo-${k}.jpg`);
  const r = spawnSync('/usr/bin/sips', ['-s', 'format', 'jpeg', '-Z', '2400', a, '--out', out], { stdio: 'ignore' });
  if (r.status !== 0 || !existsSync(out)) throw new Error(`PHOTO_ILLISIBLE : ${basename(a)}`);
  return out;
}

export function pageStyle(carrousel, i, { da, src, hauteur }) {
  const s = carrousel.slides[i], st = styleDe(carrousel, s);
  if (!MOTEURS[st]) throw new Error(`style inconnu « ${st} » (attendus : ${STYLES.join(', ')})`);
  const img = st === 'photo' && s.photo ? imageLisible(s.photo, src, i + 1) : null;
  const o = MOTEURS[st](s, i, carrousel.slides.length, carrousel, da, img);
  const f = (fam, fi, w) => `@font-face{font-family:'${fam}';src:url("${urlFichier(join(da, 'fonts', fi))}");font-weight:${w};font-display:block}`;
  const base = o.base * (Number(s.taille) > 0 ? Number(s.taille) : 1);
  return `<!doctype html><meta charset=utf-8><title>EN_COURS</title><style>${f('Inter Tight', 'inter-tight-500.woff2', 500)}${f('Inter Tight', 'inter-tight-700.woff2', 700)}${f('Inter', 'Inter.ttf', '100 900')}
*{margin:0;padding:0;box-sizing:border-box}html{background:${img ? BRUN : o.fond}}html,body{width:1080px;height:${hauteur}px;overflow:hidden}body{position:relative;isolation:isolate;-webkit-font-smoothing:antialiased}
body::before{content:'';position:absolute;inset:0;background:${o.fond};z-index:-2}${o.grain ? `body::after{content:'';position:absolute;inset:0;background:url("${urlFichier(join(da, 'fonds', 'grain.png'))}") 0 0/512px;opacity:${o.grain};mix-blend-mode:overlay;pointer-events:none}` : ''}
.z{position:absolute;font-size:${base}px}.in{display:flex;flex-direction:column;min-height:100%}.z,.in{overflow-wrap:break-word}p,li span{text-wrap:pretty}${o.css}</style>${o.hors}<div class=z><div class=in>${o.html}</div></div>
<script>Promise.all([].map.call(document.fonts,function(x){return x.load().catch(function(){})})).then(function(){return document.fonts.ready}).then(function(){
var z=document.querySelector('.z'),n=z.firstElementChild,t=${base};function trop(){return n.scrollHeight>z.clientHeight+1||n.scrollWidth>z.clientWidth+1}
while(trop()&&t>${TAILLE_MIN[st]}){t-=1;z.style.fontSize=t+'px'}document.title=trop()?'OVERFLOW':'OK';document.body.dataset.taille=t})</script>`;
}

// Rend les slides demandées (numéros à partir de 1). Rend le nombre de slides faites.
export function rendreStyles(carrousel, numeros, { dossier, src, da, chrome, profil, dire }) {
  const hauteur = carrousel.format === '3:4' ? 1440 : 1350;
  let ok = 0;
  for (const k of numeros) {
    const kk = String(k).padStart(2, '0'), out = join(dossier, `slide-${kk}.png`);
    try {
      const s = carrousel.slides[k - 1];
      const f = join(src, `slide-${kk}.html`);
      writeFileSync(f, pageStyle(carrousel, k - 1, { da, src, hauteur }));
      const dom = execFileSync(chrome, ['--headless=new', `--user-data-dir=${profil}`, '--use-mock-keychain', '--password-store=basic', '--no-first-run',
        '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--virtual-time-budget=5000',
        `--screenshot=${out}`, `--window-size=1080,${hauteur}`, '--dump-dom', urlFichier(f)], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, maxBuffer: 64e6 }).toString();
      if (!dom.includes('<title>OK</title>')) {
        if (existsSync(out)) unlinkSync(out);
        dire(`DEBORDE slide ${k} : le texte est trop long pour le style ${styleDe(carrousel, s)}, même en plus petit`);
        continue;
      }
      const b = readFileSync(out);
      if (b.readUInt32BE(16) !== 1080 || b.readUInt32BE(20) !== hauteur) throw new Error('image aux mauvaises dimensions');
      if (styleDe(carrousel, s) === 'photo' && !s.photo) dire(`ATTENTION slide ${k} : style photo sans photo, fond brun`);
      dire(`SLIDE ${k} OK`); ok++;
    } catch (e) {
      if (existsSync(out)) unlinkSync(out);
      dire(/^PHOTO_ILLISIBLE/.test(e.message) ? `${e.message} (slide ${k})` : `ERREUR slide ${k} : ${e.message}`);
    }
  }
  return ok;
}
