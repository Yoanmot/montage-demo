---
name: animations-yoan
description: >-
  Brique du monteur de Yoan (@ia.yoan). Prépare tout ce qu'on voit et entend dans son style à partir de son plan
  de montage, avec les gestes et la banque de motion de son pipeline de montage : hook (ouverture et titre en
  Anton derrière la tête, hook secondaire), faisceaux, pleins écrans à mots, demi-écrans, ses 20 gabarits de motion
  (fichier en héros, minuteur, liste sur le torse, schéma, comparaison...), mot derrière la tête, CTA au-dessus de
  la tête, animations sur mesure écrites avec la grammaire de motion validée par Yoan, sons de la famille « motion
  premium » et musique. Traduit le plan en couches du moteur partagé (zooms, aperçu, rendu). Utiliser quand le
  monteur de Yoan arrive à « préparer ce qu'on verra » ou retouche une animation.
---

# Animations, sons et musique de Yoan

Le **dessin** de chaque geste vient du pipeline de montage de Yoan (copié dans `moteur/`, valeurs dans
`moteur/style/style.json`, rien en dur ailleurs) ; le **zoom, le détourage, l'aperçu et le rendu** sont ceux du moteur
partagé avec Romain (briques `zooms` et `rendu`), sans changement. Le script `scripts/yoan.py` fait le pont : il lit
`plan-montage.json` (skill `plan-montage-yoan`) et écrit les couches au contrat des briques (`$SK/animations/CONTRAT.md`).
Si tu parles à Yoan : français, tutoiement, jamais de commande, de fichier ni de nom d'outil.

## Ce qu'il y a dans ce dossier
- `scripts/yoan.py` : `texte`, `regarder`, `valider`, `zooms`, `calques`, `sons`, `simple` (aide : `python3 scripts/yoan.py`).
- `scripts/plan.py` : la résolution du plan (validateur du pipeline de Yoan + contraintes du moteur, sous-titres auto).
- `scripts/sur-mesure.mjs` : écrire une animation sur mesure avec les briques du style.
- `scripts/chercher.py` : trouver soi-même un visuel, une icône, un son ou une police avant de le demander à Yoan
  (`local`, `icone`, `logo-web`, `son-web`, `police-web`, `youtube` ; aide en tête du fichier, ordre dans la consigne du
  monteur, « Chercher avant de demander »). Les visuels qui reviennent (logo Claude horizontal, mascotte Clawd, logo
  Wispr Flow, icône de l'appli Instagram, icônes de macOS) sont dans `moteur/briques/logos/` avec leurs mots
  (`visuels.json`) et leur source (`SOURCES.md`).
- `moteur/executeur/calques/` (gestes : `commun.mjs`, `gestes.mjs`), `moteur/briques/gabarits/<nom>/` (20 gabarits et
  leur README), `moteur/briques/encre/`, `moteur/briques/logos/`, `moteur/style/` (style.json, polices, grain, musiques),
  `moteur/executeur/valider_timeline.py` et `CONTRAT-TIMELINE.md` (le contrat d'origine du plan).
- `references/motion-design.md` : la grammaire du motion (After Effects traduit en HTML, CSS, SVG et GSAP) ; §10 = la
  barre de qualité de Yoan pour un effet qui illustre un propos.
- `references/exemple-annonce-memoire.mjs` : l'exemple canonique de §10 (`demi-haut-annonce-memoire` v5.3, cinq
  itérations validées par Yoan), à LIRE pour ses gestes (popIn, glisse, sortie accélérée, punch, poussée et dérive),
  son vocabulaire illustratif et ses règles de déterminisme. Il vient de l'ancienne banque : ne le lance pas.

## Le déroulé (après `yoan.py valider` vert)
Toutes les commandes : `STUDIO_CLIENT=yoan`, dossier = `<nom>-montage`, `Y` = `scripts/yoan.py` de ce skill.
1. **Zooms** : `python3 "$Y" zooms <dossier>` puis `/usr/bin/python3 "$SK/zooms/scripts/zooms.py" preparer <dossier>`.
   Le cadre serré du hook devient le dézoom d'ouverture (120 % vers 100 % jusqu'à la sortie du hook), les zooms éclair
   et rapprochements tiennent jusqu'à la coupe de prise qui suit. Regarde `zooms-apercu/`.
2. **Sur mesure** (si le plan en a, `A_ECRIRE` à la validation) : voir plus bas.
3. **Calques** : `python3 "$Y" calques <dossier>` (une vingtaine de secondes ; mesures de la tête par Apple Vision pour le
   hook, le mot derrière la tête et le CTA sur la caméra). Écrit `calques/<id>/` et les entrées « animations » de
   `calques.json` :
   | Calque | Couche, ordre | Ce que c'est |
   |---|---|---|
   | `hook-titre` | derrière, 10 | ouverture puis titre Anton, troués par la tête ; suit le dézoom d'ouverture, posé sur la tête mesurée (haut des cheveux au tiers de la 2e ligne) |
   | `hook-secondaire` | devant, 31 | le second hook au texte natif d'Instagram (ou néon), là dès la première image |
   | `md<i>` | derrière, 12 | mot derrière la tête (Anton doré), sur les cheveux mesurés |
   | `de<i>` | devant, 20 | demi-écran (fond granuleux + gabarit), visage poussé (`plan.decalage_y`) |
   | `mo<i>` | devant, 22 ou 40 | gabarit de motion sur la caméra, ou plein écran (fond + gabarit) |
   | `pe<i>` | devant, 40 | plein écran à mots |
   | `sm<id>` | devant 45 (derrière s'il est troué) | animation sur mesure |
   | `tel<i>` | devant, 45 (40 en plein écran) | plan filmé dans un téléphone (caméra floutée par le calque) |
   | `cta<i>` | devant, 60 | CTA au-dessus de la tête (cheveux mesurés sur toute sa durée) ou sur fond |
   | `fx<i>` | devant, 90 | faisceau (la seule transition flash) |
   **Zone sûre d'Instagram** (celle de Romain, `zoneSure` du style : texte dans x 91 à 990, y 237 à 1479) : hook,
   texte natif, CTA et mot derrière la tête y sont ramenés seuls (`AVERTISSEMENT zone sûre`, regarde l'aperçu) ; puis
   chaque calque est contrôlé image par image (`moteur/executeur/zone.mjs`) : un texte dehors refuse (`FAUTE ZONE`,
   code 3, avec l'élément, les images et l'encre) : corrige ses params ou le sur mesure. `yoan.py zone <dossier>` refait
   le contrôle sur tout le dossier avant l'aperçu. 16:9 : non contrôlé (sa propre règle).
4. **Sous-titres** : skill `sous-titres-yoan` (après les calques).
5. **Sons et musique** : `python3 "$Y" sons <dossier>` écrit `sons.json` : flash sur chaque faisceau, son du CTA à
   l'entrée du mot et ses lignes 11 dB plus bas, chaque `son` du plan à son niveau du style (whoosh 21, clic et pop 18,
   glisse 21, shimmer 22, curseur 20 dB RMS sous la voix ; famille générée pour Yoan, « motion premium SaaS explainer »),
   et la musique de l'ambiance du plan : une piste préparée une fois (`sons/musique-<ambiance>.wav`, tempo ramené à
   135, boucle reprise à la 2e mesure, 15 dB K sous la voix, ducking de 2 dB pendant la parole, entrée 0,3 s, sortie
   0,6 s), que l'aperçu et le rendu ajoutent telle quelle. Pas de brique sound-design ici (ses règles sont celles de
   Romain).
6. **Regarder** : la planche (`rendu`, « La planche ») aux moments clés, puis l'aperçu.

Une retouche : corrige le plan, relance seulement ce qui dépend du changement (`zooms` + brique zooms, `calques`,
sous-titres, `sons`), puis l'aperçu. Un calque d'un plan précédent qui n'est plus dans le plan est retiré seul.

## Le style de cette vidéo (`style-video.json`)
Le style (`moteur/style/style.json`) est le défaut. Une demande pour **cette vidéo** (une couleur, une durée ou une
entrée d'animation, le niveau d'un son) s'écrit dans `<nom>-montage/style-video.json`, clé `style`, avec les mêmes noms
que `style.json` et seulement ce qui change (ex. `{"style": {"couleurs": {"dore": "#E8C77A"}}}`,
`{"style": {"entrees": {"texte": {"flou": 6}}}}`). `yoan.py` (toutes ses commandes) et les sous-titres l'appliquent ;
relance ce qui en dépend (`calques`, sous-titres, `sons`) puis l'aperçu. `format` ne se change pas ; une clé inconnue est
refusée. L'étalonnage se règle dans le même fichier (skill `rendu`). Sans fichier, rien ne change.

## Le motion sur mesure
Quand le catalogue n'a rien qui illustre la phrase (règle du planificateur : le contenu d'une animation illustre la
phrase), tu l'écris toi-même pour ce montage. Il ne rentre jamais dans la banque.
1. **Vérifie d'abord** que rien du catalogue ne répond, réglages compris (lis les README de la famille, pas seulement les
   noms).
2. **Lis** `references/motion-design.md` (§5 recettes, §6 grammaire d'une séquence, §7 déterminisme, §10 barre de
   qualité, §11 relais de cartons) et, pour un effet qui illustre un propos, `references/exemple-annonce-memoire.mjs`.
3. **Écris** `<dossier>/sur-mesure/<id>.mjs` avec `scripts/sur-mesure.mjs` (exemple en tête du fichier) : les briques
   du style (`M.fondC`, `M.ent`, `M.sortie`, `M.croix`, `M.crochetsCss/Html/Entree`, `M.icone`, `M.logo`, `M.etiqCss`,
   `M.grainJs`, et les gabarits eux-mêmes comme parts), les instants par `instant(dossier, ancre)`. Lance-le avec node.
4. Dans le plan : `{"type": "sur_mesure", "calque": "calques/<id>", "de": ..., "a": ..., "plein"?: true}` et un `son` par
   événement visuel.
   **Un texte qui « arrive d'en bas », « en 12 fps », « en low FPS », « en saccade », « l'effet viral »** (plein écran ou
   non) : toujours `texteSaccade` (ou `monteeSaccade` pour un seul élément) de `scripts/sur-mesure.mjs`, mot par mot sur
   sa voix : `const t = texteSaccade('m', [[["J'AI", r('w62', -0.1)], ['QUASIMENT', r('w63', -0.1)]], [['MESSAGE',
   r('w68', -0.1), true]]]);` puis `ecrireSurMesure(W, 'sm-x', d, [fond, t], { polices: ['satoshi'], grain: true })`. C'est le
   geste validé (40 px, 0,4 s, 12 i/s, décélération, fondu). Ne le réécris jamais à la main : pas de `steps()`, pas de
   ligne qui sort d'un masque (`overflow:hidden`), pas de mouvement à vitesse constante (refusé par Yoan le 01/12 : lettres
   coupées à mi-hauteur, saccade qui ne décélère pas).
5. **Regarde-le** à plusieurs instants (planche de vignettes `{ "image": N }`) : un défaut de cette famille ne se voit
   qu'à l'image.
Règles (constructeur de Yoan) : un accent par intention (sur un reel de 30 s, le geste qui porte, pas les quatre qui
l'entourent) ; la courbe n'est jamais un paramètre ; un geste qui traverse les sous-titres (haut de l'image) se pose sur
le torse ; pas de `will-change`, pas d'échelle sur une surface à texte (translation), bascules en `display`.
**Le réel avant l'inventé** (Yoan, 06/12 : « un bon monteur récupère des sons, des logos, des trucs, il crée très
rarement de zéro ») : ce qui illustre se prend dans ce qui existe, dans cet ordre : ses plans de la Galerie et les
fichiers du contenu ; de vraies captures (brique `capture-ecran`, recadrées, floutées là où c'est privé) ; les vrais
logos (`moteur/briques/logos/`, sinon `scripts/chercher.py logo-web`), les icônes de son Mac (`chercher.py icone
dossier`, `icone Claude`) et les mockups existants (`telephone` : le vrai cadre d'iPhone) ; des reproductions
fidèles d'interfaces connues (iOS, Instagram, Apple, ChatGPT : le texte natif d'Instagram `M.texteInstagram`, une
notification iOS en thème sombre), qu'on reconnaît au premier coup d'œil ; en dernier, un dessin à toi aux couleurs et
polices du style (doré #F2B544 avec halo, crème, fond granuleux ; Satoshi, Inter, JetBrains Mono, Anton). Jamais de faux
chiffres présentés comme les siens, jamais son visage ni sa voix fabriqués, jamais un mot affiché qu'il n'a pas dit.

## Les gestes ajoutés le 2026-12-06 (retours de Yoan sur 17 montages)
Tous se posent depuis le plan (skill `plan-montage-yoan`), sans outil maison dans le dossier de montage.
- **Hook secondaire au texte natif d'Instagram** (défaut) : `"secondaire": "Utiliser l'IA dans ton contenu|sans faire de
  la merde"`, écrit comme une phrase (jamais en capitales), 3 lignes de 34 caractères au plus. Texte noir dans la police
  du système (SF Pro), surlignage blanc arrondi par ligne, les lignes se touchent ; centré sur sa poitrine (y 1400), là
  dès la première image. L'ancien rectangle au néon doré : `style-video.json` `{"style": {"hook": {"secondaire":
  {"forme": "neon"}}}}` (alors en capitales, 2 lignes de 18). Dans une animation sur mesure : `M.texteInstagram('x',
  { lignes: [...], haut | centreY })` rend la même brique (apparition à poser sur `#xig`).
- **Titre du hook sur trois lignes** : `"lignes": ["C'EST PAS L'IA", "QUI REND TON", "CONTENU MAUVAIS"]` ; les lignes
  s'alignent par le bas, la dernière reste derrière sa tête, la première monte d'un pas (y 91, 236, 381).
- **Sous-titres à une autre hauteur sur un passage** : `{"type": "sous_titres_hauteur", "de": ancre, "a": ancre, "top":
  "buste"}` (y 1260, sur sa poitrine) ou un nombre de px (haut de la ligne). Chaque groupe qui commence dans le passage
  s'y pose, même dessin ; l'accent fort garde sa place.
- **Animation sur mesure qui efface les sous-titres** : `"efface_sous_titres": true` sur l'élément `sur_mesure` (une
  phrase stylisée, des sous-titres refaits dans l'animation) : les sous-titres s'arrêtent net à son entrée et reprennent
  après elle, comme pour le CTA.
- **Plan filmé dans un téléphone** : `{"type": "telephone", "video": "../<plan de la Galerie>.mp4", "de": ancre, "a":
  ancre, "vitesse": 3, "debut": 0, "support": "camera"}`. Le vrai cadre de l'iPhone 16 Pro (`moteur/style/mockups/`),
  la vidéo jouée dans l'écran, accélérée `vitesse` fois (1 à 8) depuis `debut` s ; sur sa caméra floutée (`camera`,
  défaut ; elle cache les coupes, sans faisceau ; `"flou": false` la laisse nette et ne cache plus rien) ou sur le fond
  plein écran entre deux faisceaux (`plein`). Calque `tel<i>`. `valider` refuse s'il manque de la vidéo (la durée du
  passage fois la vitesse). Un `son` (whoosh) à son entrée.
- **Mot en police de titre + emoji dans les sous-titres** (« à notre SAUCE », « tu te demandes 🤔 ») : dans les
  sous-titres automatiques `"titres": [{"a": "sauce#1", "mots": 1, "emoji": "🥫"}]` ; écrit à la main, le groupe
  `["à notre sauce", "sauce", {"titre": true, "emoji": "🥫"}]` (le titre termine son groupe). Les mots d'avant restent
  en petit au-dessus, le mot passe en Anton dorée sur sa voix, l'emoji saute juste après ; c'est un groupe de
  sous-titres, il s'arrête net quand le suivant arrive. À petite dose : les vrais temps forts, jamais deux de suite.
- **Recadrer toute la vidéo** (il est décalé dans son cadre) : `python3 "$Y" cadre <dossier> centrer` mesure sa tête et
  pose le léger zoom (1,08 à 1,15) qui le remet au centre, tête et épaules plus haut ; `cadre <dossier> 1.1 0.04 -0.03`
  pose un cadre donné (x, y : déplacement de l'image en part de la largeur et de la hauteur) ; `cadre <dossier>
  retirer`. `cadre.json` est posé par la brique rendu sur l'original, avant les coupes : zooms, aperçu, planche, rendu et
  mesures de la tête le voient tous, les zooms du plan s'y ajoutent. Ensuite : `zooms` (et la brique zooms), `calques`,
  sous-titres, aperçu. En écran partagé, le cadre de la caméra se règle dans `ecran-partage.json`.
- **Coupes franches** : `"coupes": "franches"` en tête du plan : les coupes se voient, aucun geste n'est exigé dessus.
- **Montage simple** (« simple », « juste les cuts », « captions classiques ») : `python3 "$Y" simple <dossier>` (après
  couper-silences ; `--ecran <enregistrement>` si l'écran n'est pas le seul fichier du dossier `ecran/` du contenu).
  Un seul réglage pose tout : sous-titres classiques dans `style-video.json` (minuscules, Inter 800, 4 mots, la ligne
  entière d'un coup, crochets à l'encre ; le reste du fichier gardé), le plan `{"montage": "simple", "coupes":
  "franches"}` avec les seuls sous-titres (un plan d'avant est gardé dans `plan-montage.avant-simple.json`), et l'écran
  partagé caméra en bas s'il y a un enregistrement d'écran. Puis `valider`, `calques`, sous-titres, aperçu (pas de
  zooms). « Garder tout sauf le début et la fin » se règle dans couper-silences.

## Les gestes ajoutés le 2026-12-30 (imager le propos)
Trois gabarits de `motion`, détail dans leur README et le catalogue du plan :
- **`logo-nomme`** : le vrai logo de ce qu'il nomme (fichier officiel passé en `image`, relatif au plan, avec sa fiche de
  source), dans une tuile de verre sombre avec le nom dit, sur son torse ; bouge à peine.
- **`objets-mystere`** : N coffres fermés numérotés (dessin original du style) quand il annonce N choses sans les dire ;
  `accent {i, t}` : celui qu'il appuie tremble, une lumière dorée filtre sous le couvercle, les autres s'effacent.
- **`grille-identiques`** : le plein cadre du montage libre du 30/12 repris tel quel (quinze posts identiques sur son
  fond sombre, grisés, puis la phrase dite par-dessus, mot par mot) ; support `camera` (coupes franches comme l'original)
  avec `"efface_sous_titres": true` (permis sur un `motion` depuis le 30/12).

## Vidéo YouTube (`format.json` dans le dossier)
`format.py youtube` (brique `rendu`) pose la clé `youtube` de `moteur/style/style.json` par-dessus le style, avant
`style-video.json` : 1920 x 1080, sous-titres en bas (`sousTitres.bas`), plein écran et faisceau au cadre 16:9, zooms
plus doux (`camera.eclair` et `camera.adouci`, passés à la brique zooms par `yoan.py zooms`). `valider` permet les
coupes franches. Aucun geste n'est refusé (2026-12-07, Yoan : « on ne met aucune limitation ») : chacun est mis au cadre
16:9, géométries dans la même clé `youtube` :
- **hook** : titre Anton 150 px en haut du cadre, posé sur la tête mesurée (cheveux vers y 345, bornes pour rester dans
  le cadre) ; hook secondaire sur sa poitrine (y 800) ;
- **mot derrière la tête** : Anton 240 px ; s'il n'a pas de place au-dessus de sa tête, le mot se pose à 30 px du haut,
  assez large pour déborder de sa tête (`AVERTISSEMENT` : regarde l'aperçu) ;
- **CTA sur la caméra** : un peu plus petit, centré sur sa tête ; sans place au-dessus, à côté d'elle (côté le plus
  large), jamais sur les sous-titres ;
- **demi-écran** : le panneau arrive par le côté sur une moitié (960 px), du côté opposé à sa tête mesurée, et le pousse
  de l'autre côté juste assez pour que son visage soit au milieu de la moitié libre (`plan.decalage_x`, rendu et aperçu
  le suivent). Le contenu garde ses paramètres du vertical (moitié haute 1080 x 1080), mis à l'échelle dans le panneau ;
- **gabarits de motion** : composés dans leur scène verticale 1080 x 1920 (paramètres x, y inchangés, en px de cette
  scène), mise à l'échelle du cadre et centrée : la bande du milieu, là où il se tient ;
- **téléphone** : même mockup, plus petit (760 px de haut sur la caméra, 900 en plein écran) ;
- **écran partagé** : voir le skill `ecran-partage` (son écran plein cadre, sa caméra en vignette dans un coin ; les
  sous-titres restent en bas, resserrés si la vignette est dans un coin du bas). Hook, mot derrière la tête et CTA sur
  la caméra y sont permis mais avertis : sa tête est dans la vignette, un CTA sur le fond se lit mieux.
Une animation sur mesure se dessine sur la page du montage : `scripts/sur-mesure.mjs` lit le format du dossier de
montage qui contient le script (`M.STYLE.format.largeur` et `.hauteur`).

## Un son propre au reel, généré (ElevenLabs)
Quand il veut un son que sa bibliothèque n'a pas, ou trouve ceux du style trop feutrés sur une animation :
`python3 scripts/effet-sonore.py "<ce qu'on entend, en anglais>" <dossier> <nom> [--duree 1]` écrit
`<dossier>/sons/<nom>.wav` (`PRÊT son=...`), puis pose-le dans le plan comme un son propre au reel (la ligne donnée par
l'outil : `fichier`, `sousVoix`, `a`) et relance `yoan.py sons`. Une description précise et sèche (« a single dry card
slap on a wooden table, no reverb ») ; la même description ne recoûte rien (`CACHE`). `CLE_MANQUANTE` : dis-lui en une
phrase que la clé des sons n'est pas posée dans le studio, et prends un son de sa bibliothèque en attendant.

## Les erreurs
- `PLAN_REFUSÉ` / `FAUTE ...` : le plan est faux, corrige-le (skill plan-montage-yoan).
- `MESURE_IMPOSSIBLE` : personne n'est vu à l'image d'un mot derrière la tête ou du CTA : déplace le geste.
- `CALQUES_RATÉS` : un paramètre de gabarit illisible (lis son README) ou une erreur dans un sur mesure.
- `SUR_MESURE_A_ECRIRE` : l'animation sur mesure n'est pas encore écrite.
- `FAUTE ZONE` : un texte sort de la zone sûre d'Instagram (calque, texte, images, encre) : rentre-le (params, sur mesure).

## Dépendances
Python 3 (numpy, scipy, Pillow, pyobjc Vision), Node 20+, ffmpeg 7+, la bibliothèque du style `yoan` du skill
`animations` (sons avec leur fiche d'attaque, Satoshi posée à l'installation, GSAP). Rien ne part sur un serveur, sauf
la description d'un son généré par `effet-sonore.py` (ElevenLabs).
