// Le plan de tournage vidéo par vidéo (studio de Yoan, 04/12/2026, réglage « tournage_par_video » du client).
// Module pur (importé par la vue et par les tests du serveur) : il ne change que l'ordre et le regroupement à l'écran,
// jamais le sens des données. Ce qui est fait ou pas fait vient du suivi écrit par le serveur (coches, sautees).
//
// - Chaque prise appartient à une vidéo : le premier contenu du plan (ordre de la liste du plan) qu'elle sert. Un plan
//   partagé par plusieurs vidéos va sous la première, et dit à quelles autres il sert (`aussi`).
// - Dans une vidéo : sa face caméra (ou sa voix), puis ses plans à filmer, puis ses photos, dans l'ordre du plan.
//   Un plan écrit à l'ancienne (toutes les face caméra d'abord) se regroupe de la même façon.
// - Une prise cochée va dans « fait » (en haut), une prise sautée dans « sautees » (en bas) ; décochée ou reprise, elle
//   revient à sa place, puisque cette place se recalcule à chaque affichage.

const RANG_TYPE = { face: 0, "b-roll": 1, photo: 2 };

export function rangerParVideo(bulles, contenus, suivi = {}) {
  const ordre = (contenus || []).map((c) => (typeof c === "string" ? { slug: c, titre: c } : c)).filter((c) => c && c.slug);
  const rang = new Map(ordre.map((c, i) => [c.slug, i]));
  const coches = new Set(suivi.coches || []);
  const sautees = new Set(suivi.sautees || []);
  const videos = new Map(ordre.map((c) => [c.slug, { slug: c.slug, titre: c.titre || c.slug, prises: [] }]));
  const places = (bulles || []).map((b, i) => {
    const siens = (b.contenus || []).filter((c) => c && c.slug);
    const connus = siens.filter((c) => rang.has(c.slug)).sort((x, y) => rang.get(x.slug) - rang.get(y.slug));
    const proprio = connus[0] || siens[0] || { slug: "", titre: b.titre || "" };
    if (!videos.has(proprio.slug)) videos.set(proprio.slug, { slug: proprio.slug, titre: proprio.titre || proprio.slug, prises: [] });
    const aussi = [...new Set(siens.filter((c) => c.slug !== proprio.slug).map((c) => c.titre || c.slug))];
    return { ...b, video: proprio.slug, video_titre: videos.get(proprio.slug).titre, aussi, _i: i };
  });
  const rangVideo = new Map([...videos.keys()].map((k, i) => [k, i]));
  places.sort((a, b) => rangVideo.get(a.video) - rangVideo.get(b.video)
    || (RANG_TYPE[a.type] ?? 9) - (RANG_TYPE[b.type] ?? 9) || a._i - b._i);
  const fait = [];
  const sautes = [];
  for (const p of places) {
    delete p._i;
    if (sautees.has(p.n) && !p.deja) sautes.push(p);
    else if (coches.has(p.n) && !p.deja) fait.push(p);
    else videos.get(p.video).prises.push(p);
  }
  return { fait, videos: [...videos.values()].filter((v) => v.prises.length), sautees: sautes };
}
