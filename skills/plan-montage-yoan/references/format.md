# Format du plan de montage de Yoan (`<nom>-montage/plan-montage.json`)

C'est la timeline du pipeline de Yoan (contrat `timeline/1`, source : `$SK/animations-yoan/moteur/executeur/CONTRAT-TIMELINE.md`,
à lire pour le détail d'un champ), écrite sur la vidéo coupée par couper-silences. Elle dit QUOI et QUAND, jamais
COMMENT. Validation : `python3 "$SK/animations-yoan/scripts/yoan.py" valider "<nom>-montage"` (règles du pipeline de Yoan
plus ce que le moteur du studio sait faire ; `FAUTE ...` = à corriger, `AVERTISSEMENT ...` = à lire).

## En-tête
```json
{ "contrat": "timeline/1",
  "densite": "dense",            // ou "sobre" (règles, section 9)
  "ambiance": "hiphop",          // musique : hiphop (défaut), trap, boombap, nappe, null (sans musique), ou sa musique à
                                 // lui : {"fichier": "<chemin>", "debut": 0} (sa Galerie, seulement s'il la demande)
  "elements": [ ... ] }
```
Pas de `rush` ni de `preparation` : le plan vit dans le dossier de montage, à côté de `words.cut.json` et `edl.json`.

## Ancres : jamais de secondes en dur
Tout instant est une ancre, lue dans `texte-plan.md` (`yoan.py texte`) :
| Ancre | Instant |
|---|---|
| `"manière"` | attaque du mot (s'il n'apparaît qu'une fois ; sinon refus avec la liste des occurrences) |
| `"contexte#2"` | 2e occurrence du mot (comparaison sans casse ni ponctuation) |
| `"w128"` | le mot n°128 de words.cut.json (`[w120]` en tête de ligne de `texte-plan.md`, puis on compte) : pour un mot-outil |
| `"toi#1:fin"` | fin du mot |
| `"fichier#3-0.10"`, `"voix#2:fin+0.2"` | décalage en secondes, toujours à la fin |
| `"@coupe4"` | 4e coupe de prise (`‖@coupe4‖` dans le texte) |
| `"@debut"`, `"@fin"` | début et fin de la vidéo coupée |
Dans les `params` d'un gabarit, un instant s'écrit `{"@": "ancre"}`.

## Éléments
| `type` | Champs |
|---|---|
| `hook` | `lignes` (2 chaînes en MAJUSCULES), `dore` (un mot du titre), `ouverture`?: `{"groupes": [["CETTE VIDÉO\|A ÉTÉ"]]}` (les mots dits AVANT le titre, dans l'ordre de la voix), `secondaire`?: `"LIGNE 1\|LIGNE 2"` (18 caractères par ligne au plus), `jusqua` (une coupe : `@coupe1`), `sortie`: `coupe` |
| `sous_titres` | **auto** : `{"type": "sous_titres", "auto": true, "dores": [...], "forts": [...]}` (voir plus bas) ; ou explicite : `depuis` (premier mot), `groupes`: `[["LIGNE 1\|LIGNE 2", "MOT DORÉ"?, {"accent": "fort"}?], ...]` |
| `zoom` | `geste`: `eclair` \| `adouci` \| `lent`, `a` (le mot), `sortie`: `{"geste": "coupe", "a": "@coupeN"}` (éclair) ; `fin` (lent) |
| `mot_derriere` | `mot` (en MAJUSCULES, dit), `a` (son mot), `jusqua` |
| `plein_ecran` | `de`, `a`, `variante`: `seule` \| `milieu`, `lignes` (mots dits, dans l'ordre, en MAJUSCULES, 11 caractères par ligne environ : 120 px dans 900 px), `dore` (un seul mot, obligatoire en `milieu` ; une expression dorée passe par les sous-titres) |
| `demi_ecran` | `de`, `a`, `contenu`: `{"gabarit": ..., "params": {...}}`, `bascule`?: `{"type": "pousse"\|"faisceau", "a": ancre}`, `sortie`: `remonte` \| `coupe` |
| `motion` | `gabarit`, `support`: `plein` \| `camera`, `de`, `a`, `params`, `efface_sous_titres`?: `true` (le gabarit porte la phrase : `grille-identiques`) |
| `sur_mesure` | `calque`: `"calques/<id>"` (écrit avant, skill animations-yoan), `de`, `a`, `plein`? (faisceaux aux deux bouts), `perforer`? (derrière la tête) |
| `faisceau` | `a` (une coupe à cacher, ou une transition) |
| `cta` | `support`: `camera` \| `fond`, `mot` (en MAJUSCULES : le `mot` de la ressource reliée s'il existe, posé seul par la validation, sinon le mot-clé dit), `consigne` (« COMMENTE »), `bas` (« ET JE T'AIDE EN DM »), `quand`: `{"consigne": ancre, "mot": ancre, "bas": ancre, "faisceau"?: ancre (fond)}`, `jusqua` (`@fin`) |
| `son` | `son`: `iphone-message` \| `notification` \| `whoosh-blow` \| `glisse` \| `shimmer` (par défaut, règles section 8) ; `whoosh` \| `clic` \| `pop` \| `curseur` (seulement s'il les demande) ; `tic` \| `cta` \| `cta_lignes`, `a` ; ou `fichier` (son propre au reel : chemin relatif au dossier de montage, ou chemin complet d'un son de sa Galerie, ligne `CHEMIN` de `poser`) + `sousVoix` (dB sous la voix, 20 pour un bruitage) ; un `fichier` peut aller hors d'une animation |

Déduits seuls (ne pas les écrire) : un faisceau et son flash à chaque bout d'un plein écran, d'un `motion` plein, d'un
`sur_mesure` plein, d'une bascule faisceau et d'un CTA sur fond ; le son du CTA et de ses lignes ; les sous-titres coupés
pendant le hook, un plein écran à mots et le CTA ; le titre du hook troué par la tête et posé sur elle.

## Hook sur un modèle de la liste fermée (ouvertures du Hook Lab, 01/01/2027)
**Titre fixe dès la première image (Yoan, 2027-01-02, audit @growwithmath : « dès la première image il y ait tout »).**
Réglage `hook.titreFixe` du style, actif chez Yoan. Chaque hook, vidéo normale comprise, s'ouvre sur un modèle de la liste
fermée qui garde le titre entier dès l'image 1 : `t0` (le titre seul, par défaut), `h10-03`, `h10-04`, `h10-14`. Le titre
est le bénéfice pour le coach, jamais la phrase qu'il dit (la voix porte la tension) : une petite ligne `{"p": "..."}`
puis une ligne forte `{"g": "EN MAJUSCULES"}`, 6 mots au plus, ligne forte de 1 à 3 mots, aucun chiffre qu'il n'a pas dit
(`TITRE_REDIT_LA_VOIX`, `TITRE_FORMAT`). Le moteur le pose toujours au même endroit (haut à y 320, entier dans le
recadrage 3:4 du profil), petite ligne Inter Display Bold blanche, ligne forte Inter Display Black dorée en majuscules,
fixe jusqu'à `jusqua` ; les sous-titres mot à mot viennent
dessous (petits, sur la poitrine) puis reprennent en haut après le hook. Refusés : le hook natif (`TITRE_FIXE` :
`ouverture` mot à mot, titre qui arrive mot par mot), `h2-02`, `h7-05`, `h10-01`, `h10-12`, `h13-15c`
(`OUVERTURE_TITRE_CACHE`). `t0` peut ouvrir plusieurs accroches d'un même reel d'essai ; une famille par vidéo et le reel
d'avant ne sont plus que des avertissements. Une vidéo ancienne qui doit garder l'ancien hook : `style-video.json`,
`{"style": {"hook": {"titreFixe": {"actif": false}}}}`.

**Visuel de l'accroche** : `visuel`: `{"image": "animations/images/x.png"}` sur le hook (tout modèle qui garde le titre) :
une capture ou une illustration en carte sur sa poitrine (y 1090 à 1475), entière, là dès l'image 1 ; les petits
sous-titres de l'ouverture ne se posent pas avec elle. Obligatoire sur chaque accroche d'un reel d'essai, différent par
version (`VISUEL_REQUIS`, `VERSIONS_SEMBLABLES`).

**Titre à l'écran du brief** (head of content, 02/01/2027) : la ligne « - À l'écran : petite ligne | mot fort » sous une
accroche passe avant le `titre` du plan (avertissement si les deux diffèrent). Reel d'essai : `titre_ecran` de la version
dans `versions-brief.json` (a2 = v2). Reel normal : la ligne sous l'accroche retenue (« - Accroche retenue : n ») du
`script.md` du contenu. Sans `|`, un seul niveau (la ligne forte). Sans la ligne : le `titre` du plan.

**Capture après l'accroche : en haut, son visage en bas.** Une capture prévue au brief (outil, résultat, avant/après) se
pose dans un `demi_ecran` au gabarit `capture-haut` (`{"gabarit": "capture-haut", "params": {"image":
"animations/images/x.png"}}`) : le fond descend sur la moitié haute, la capture entière y tient (y 500 à 1000), son
visage reste en bas. Jamais une capture en plein écran (`image-plein`, `motion` plein) qui fait disparaître son visage.
Une capture illisible en 2 s sur un téléphone (un paragraphe) se recadre avant sur la ligne ou le chiffre qui compte.

Obligatoire pour chaque accroche d'un reel d'essai (versions) ; permis pour le hook d'une vidéo normale. Le hook porte
`modele` et les clés de ce modèle, rien d'autre (ni `ouverture`, ni `secondaire`, ni `cadre` : le titre natif n'est pas
dessiné). La liste, quand chaque modèle colle, sa recette et ce qu'il prend : `yoan.py ouvertures <dossier>` (catalogue :
`animations-yoan/moteur/briques/ouvertures/modeles.json`). Le zoom et les sons du modèle sont posés par le moteur : ne les
répète pas dans le plan (pas de `zoom` ni de `son` pour l'ouverture, pas de `sur_mesure` d'ouverture).

| Clé | Format |
|---|---|
| `modele` | `t0` (titre fixe seul), `h2-02`, `h7-05`, `h10-01`, `h10-03`, `h10-12`, `h10-04`, `h13-15c`, `h10-14` |
| `defaut` | une phrase « le défaut ici serait X ; ici ... » : ton réflexe pour cette accroche, que le modèle écarte |
| `jusqua`, `sortie` | comme un hook (la fin de l'ouverture ; `coupe`) |
| `titre` | 2 ou 3 lignes `{"p": "petite ligne"}` / `{"g": "GÉANT EN MAJUSCULES"}`, une de chaque au moins (deux polices) : le titre écrit, en place dès l'image 1 (texte libre, tiré du titre ou de la légende). `a` seulement sur le géant de `h13-15c` (il arrive en balayage sur ce mot) |
| `voix` | ses mots EXACTS, dans l'ordre, une ligne par souffle : `h7-05` = 2 ou 3 lignes `[{"p": ...}, {"g": ...}]` ; `h10-01` = 1 à 3 groupes de lignes `[[{"p": ...}, {"g": ...}], [...]]`. Chaque ligne arrive sur son premier mot |
| `etiquette` | 1 à 3 lignes écrites comme une phrase (34 caractères par ligne au plus), texte natif d'Instagram |
| `logos` | `h2-02` : 1 à 3 `{"logo": "claude" ou "animations/images/x.svg", "a": "Claude#1"}` dans l'ordre ; `gris`?: une ancre |
| `autocollant` | 1 à 3 `{"logo": ..., "nom": "Claude", "a": ancre}` (marques : openai, claude, gemini, mistral, perplexity, notion, instagram, make, n8n ; sinon une image du montage) |
| `mot` | `h10-03`, `h10-12` : `{"texte": "GRATUIT", "a": "gratuit#1"}`, ce que dit sa voix, 0,2 s au moins après le début de l'accroche et 0,4 s avant sa fin (zoom éclair 1,2 dessus) |
| `captures` | `h10-14` : deux `{"image": "animations/images/x.png", "a": ancre, "pastille"?: "Wispr Flow", "logo"?: "claude"}` |
| `sous_titres` | petits sous-titres de poitrine : `"auto"` (défaut, tirés de sa voix), `{"dore": ancre}`, ou `[{"a": ancre, "texte": "ses mots"}]` |

La validation refuse : un modèle hors liste (avec sa raison), une clé d'un autre modèle, des mots qui ne sont pas les
siens, une seule police, un titre animé, `defaut` absent ; en versions : une accroche sans modèle, un modèle en double,
deux modèles de la même famille (`h10-03`/`h10-12`, `h10-04`/`h13-15c`), plus de 2 modèles en commun avec le reel d'essai
d'avant (journal des ouvertures).

## Sous-titres automatiques (le cas normal)
```json
{ "type": "sous_titres", "auto": true }
```
Les groupes se découpent seuls au style de Yoan (une ligne de 4 mots au plus, en minuscules, coupée où la voix respire :
ponctuation, blanc, coupe de prise), sur toute la vidéo hors hook, pleins écrans à mots et CTA. Depuis le 2026-12-30, le
plan pose des `dores` sur les vrais mots forts, avec parcimonie (règles, section 3) ; `forts` seulement sur demande :
```json
{ "type": "sous_titres", "auto": true,
  "dores": ["touché", {"a": "une#1", "mots": 3}, "w212"],
  "forts": [{"a": "pas#1", "mots": 3}] }
```
- `dores` (par défaut, avec parcimonie, depuis le 2026-12-30) : un mot (ancre) ou une expression (`{"a": premier mot,
  "mots": n}`, 3 mots au plus) : le mot passe du blanc au doré (sans halo), une seule ligne, un par groupe au plus (le
  groupe se ferme avant un 2e doré). La validation refuse au-delà de la règle du style (`sousTitres.parcimonie`) :
  `DORES_MEME_PHRASE` (deux dorés dans la même phrase), `DORES_TROP` (plus d'un groupe doré sur 4), `DORES_DE_SUITE`
  (deux groupes dorés de suite), `DORES_EXPRESSION_LONGUE` (plus de 3 mots). Crochets seulement s'il les demande
  (`style-video.json`, skill `sous-titres-yoan`).
- `forts` (sur demande) : l'accent fort : l'expression seule en grand (2 lignes de 840 px à 104 px au plus : 3 ou 4
  mots courts) ; pose un zoom éclair sur son PREMIER mot.
- `depuis` / `jusqua` (facultatifs) : limiter à un passage.
- `emojis` (facultatif) : un emoji qu'il dit à l'oral s'affiche en emoji, pas en mot :
  `"emojis": [{"a": "emoji#1", "emoji": "🚀", "mots": 2}]` (« emoji fusée » : le premier mot devient 🚀, le suivant
  disparaît). `mots` vaut 1 par défaut. Jamais dans un groupe qui a un doré ou un accent fort.
- Posés seuls par la brique, sans rien écrire : les nombres dits en chiffres (« quatre étapes » -> « 4 étapes »,
  « quinze euros » -> « 15 € ») et le mot à commenter (celui qui suit « commente », ou le `mot` du CTA dit près de
  « commentaire ») en doré avec ses crochets.
Explicite (`groupes`) seulement pour une coupure de ligne précise : chaque mot affiché consomme le mot suivant de la
voix, dans l'ordre, sans en sauter.

## Positions dans les params (zone sûre et repères, en px de 1080 x 1920)
Zone sûre de Romain (catalogue, « Zone sûre ») : tout texte dans x 91 à 990, y 237 à 1479, rien au-delà de x 990 ;
contrôlée image par image (`FAUTE ZONE`). Sous-titres : y 330 à ~410 sur une ligne, ~490 sur deux (depuis le 2026-12-06). Tête au repos : cheveux vers y 620, menton vers y 1130 ; poitrine
y 1190 à 1480. Plein écran : contenu de y 560 à 1479. **Demi-écran** : le fond descend sur la moitié haute (jusqu'à
y 1080) et pousse le visage vers le bas ; son contenu va de y 500 à ~1000 (jamais plus haut : les sous-titres sont en
haut), et il entre après la descente (0,7 s après `de`).

## Exemple (extrait, tiré de la démo validée par Yoan : ses ancres sont celles d'une autre vidéo)
```json
{ "contrat": "timeline/1", "densite": "dense", "ambiance": "hiphop", "elements": [
  {"type": "hook", "ouverture": {"groupes": [["VOICI CE QUI"], ["TE MANQUE|POUR QUE"], ["TON IA SONNE"]]},
   "lignes": ["EXACTEMENT", "COMME TOI"], "dore": "EXACTEMENT", "secondaire": "COMMENT DONNER|TA VOIX À UNE IA",
   "jusqua": "@coupe1", "sortie": "coupe"},
  {"type": "plein_ecran", "de": "@coupe2", "a": "la#1", "variante": "seule", "lignes": ["LE PROBLÈME", "PAS L'IA EN", "ELLE-MÊME", "C'EST JUSTE"]},
  {"type": "zoom", "geste": "eclair", "a": "vocaux#1", "sortie": {"geste": "coupe", "a": "@coupe5"}},
  {"type": "faisceau", "a": "@coupe4"},
  {"type": "motion", "gabarit": "regle-pin", "support": "camera", "de": "force#1-0.06", "a": "@coupe10",
   "params": {"y": 1390, "entree": {"@": "force#1-0.06"}, "sortie": {"@": "temps#1+0.34"},
              "reperes": [{"x": 160, "texte": "V1"}, {"x": 500, "texte": "V3"}, {"x": 840, "texte": "V6"}],
              "pin": {"t": {"@": "correction#1+0.04"}, "arrets": [{"x": 160, "texte": "V1"}, {"t": {"@": "de#10+0.04"}, "x": 840, "texte": "V6", "d": 0.6}]},
              "ellipse": {"t": {"@": "précis#2+0.1"}}}},
  {"type": "son", "son": "whoosh-blow", "a": "force#1-0.06"}, {"type": "son", "son": "iphone-message", "a": "de#10+0.04"},
  {"type": "cta", "support": "camera", "mot": "CONTEXTE", "consigne": "COMMENTE", "bas": "ET JE T'AIDE EN DM",
   "quand": {"consigne": "commente#1", "mot": "contexte#3", "bas": "et#11-0.02"}, "jusqua": "@fin"},
  {"type": "sous_titres", "auto": true, "dores": ["manière#1", {"a": "une#3", "mots": 3}], "forts": [{"a": "hyper#1", "mots": 2}]}
] }
```
Un exemple complet écrit par le planificateur de Yoan : `exemple-demo.json` (ses ancres sont celles d'une autre vidéo).

## Vidéo YouTube (`format.json` dans le dossier : 1920 x 1080)
Même format de plan, tous les éléments permis (2026-12-07 : `hook`, `cta`, `demi_ecran`, `mot_derriere`, `motion`,
`telephone` sont mis au cadre 16:9 par le moteur, détail dans le skill `animations-yoan`) ; les coupes peuvent rester
visibles (aucun geste obligatoire dessus) ; `densite` `sobre` d'habitude. Positions en px de 1920 x 1080 : sous-titres
en bas (bloc de x 260 à 1660, bas à y 984), plein écran centré (lignes de 1400 px à 110 px : 18 caractères par ligne
environ) ; une animation sur mesure prend toute la page 1920 x 1080. Exception : les `params` d'un gabarit de `motion`
ou du contenu d'un `demi_ecran` restent en px de la scène verticale (1080 x 1920, comme dans les README des gabarits) :
le moteur met cette scène à l'échelle du cadre.


## Coupes franches et plans filmés en plus (lot B1, 2026-12-06)
- `"coupes": "franches"` dans l'en-tête : ses coupes restent visibles, voulues (montage simple qu'il demande) ; aucun
  geste n'est exigé dessus et la densité n'a plus de plancher. Seulement s'il le demande ; sans ce réglage, chaque coupe
  doit être cachée.
- Un plan filmé en plus posé par la brique `b-roll` cache les coupes qu'il couvre : écris `b-roll.json` avant
  `valider` (sinon ces coupes sont refusées). Un `b-roll.json` pas encore posable est signalé (`AVERTISSEMENT`).

## Gestes ajoutés le 2026-12-06 (détail : skill `animations-yoan`, « Les gestes ajoutés le 2026-12-06 »)
| Élément ou clé | Champs |
|---|---|
| `hook` | `lignes` : 2 ou 3 chaînes (3 : la dernière derrière sa tête) ; `secondaire` au texte natif d'Instagram par défaut, écrit comme une phrase (`"Utiliser l'IA dans ton contenu\|sans faire de la merde"`, 3 lignes de 34 caractères au plus, jamais en capitales) |
| `sous_titres_hauteur` | `de`, `a` (ancres du passage), `top` : `"buste"` ou px (haut de la ligne) |
| `sur_mesure` | `efface_sous_titres`?: `true` (les sous-titres s'arrêtent net pendant l'animation) |
| `telephone` | `video` (plan de la Galerie, chemin relatif au dossier de montage), `de`, `a`, `vitesse`? (3, de 1 à 8), `debut`? (s), `support`? `camera` (caméra floutée, cache les coupes) ou `plein`, `flou`? |
| `sous_titres` | `titres`?: `[{"a": "sauce#1", "mots"?: 1, "emoji"?: "🥫"}]` (mot en police de titre + emoji, en fin de son groupe) ; un groupe écrit : `["à notre sauce", "sauce", {"titre": true, "emoji": "🥫"}]` |
| `coupes` (en tête du plan) | `"franches"` : les coupes se voient, aucun geste exigé dessus (montage simple) |
