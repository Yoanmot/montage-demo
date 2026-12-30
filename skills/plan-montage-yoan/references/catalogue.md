# Catalogue des gestes

Copie du catalogue du planificateur de Yoan (`planificateur/CATALOGUE.md`, 2026-10-30), réglée pour son monteur du
studio (2026-11-18). Une ligne par geste : quand le poser, support, ce que le plan donne. Les valeurs ne te regardent
pas. Champs exacts : `format.md`. Paramètres complets d'un gabarit : son README dans
`$SK/animations-yoan/moteur/briques/gabarits/<nom>/README.md`, à lire SEULEMENT pour un gabarit que tu poses ; un
exemple écrit : `grep` ciblé dans `exemple-demo.json`. Support : caméra (sur lui), demi (demi-écran), plein (fond
granuleux r4-01c).

**Ce que le moteur du studio ne fait pas** (le validateur le refuse) : sorties de zoom `dezoom_eclair`, `dezoom_lent`,
`retour_adouci` (un zoom tient jusqu'à la coupe qui suit : sortie `coupe`), `suivi`, `broll` « dossier » (ses plans
filmés passent par la brique b-roll), cadre `large` du hook (accepté, rendu comme `serre`).

## Gestes de base (éléments de la timeline)

| Geste | Support | Quand | La timeline donne |
|---|---|---|---|
| `hook` | caméra | toujours, une fois, sur la 1re phrase | ouverture (mots dits avant le titre), titre en 2 lignes + mot doré (le mot appuyé), secondaire (2e hook, dès la 1re image), cadre `serre` ou `large` (main qui pointe), `jusqua` (une coupe), sortie `coupe` (le dézoom d'ouverture la fait) |
| `sous_titres` | haut de l'image | tout le reel sauf hook, plein écran à mots, CTA | `auto` (une ligne de 4 mots au plus, en minuscules, chaque mot sur sa voix) avec `dores` sur les vrais mots forts, avec parcimonie (règles, section 3 : un par phrase au plus, un groupe sur 4 au plus, jamais deux groupes de suite) ; sur demande de Yoan seulement : `{"accent": "fort"}` |
| `zoom` éclair | caméra | accentuer un mot appuyé, cacher une coupe (sortie `coupe` sur `@coupeN`) | `a` (attaque du mot), sortie `coupe` (le zoom tient jusqu'à la coupe de prise qui suit) |
| `zoom` adouci | caméra | marquer un moment sans le frapper (rapprochement 110 % en 1 s) | `a` ; tient jusqu'à la coupe qui suit |
| `zoom` lent | caméra | une phrase qui se déroule, jamais pour accentuer (rapprochement) | `a`, `fin` ; tient jusqu'à la coupe qui suit |
| `suivi` | | n'existe pas ici (cadre fixe) | |
| `mot_derriere` | caméra | le mot qui porte l'idée, dit, derrière la tête ; rare | `mot`, `a`, `jusqua` |
| `faisceau` | transition | cacher une coupe, entrer/sortir d'un plein écran (déduit seul pour les pleins) | `a`, `recadrage`? |
| `plein_ecran` | plein | une phrase forte à lire en grand, mot par mot | `lignes` (texte dit, en entier), `variante` `seule` (une ligne à la fois) ou `milieu` (exige un doré), `dore` |
| `demi_ecran` | demi | montrer l'objet dont on parle plus longtemps que la caméra ne le permet, visage présent | `contenu` (gabarit), `bascule`? vers plein (`pousse` ou `faisceau`), `sortie` `remonte` ou `coupe` |
| `broll` | plein | n'existe qu'en visuel de démonstration (`dossier`) : à éviter, préférer un gabarit | |
| `cta` | caméra (au-dessus de la tête) ou fond | une fois, sur le mot-clé à commenter | `mot`, `consigne`, `bas`, `quand` (3 ancres), `jusqua` |
| `motion` | plein ou caméra | un gabarit ci-dessous | `gabarit`, `support`, `de`, `a`, `params` (instants en `{"@": ancre}`) |
| `sur_mesure` | plein ou caméra | une animation que le catalogue n'a pas : commandée au constructeur (étape 4) | `calque` (dossier écrit par le constructeur), `de`, `a`, `plein`? |
| `son` | | un son par événement visuel d'une animation ; un son de moment drôle | `son` (par défaut `iphone-message`, `notification`, `whoosh-blow`, `glisse`, `shimmer` ; sur demande seulement `whoosh`, `pop`, `clic`, `curseur` ; `tic`, `cta`, `cta_lignes`) + `a` (+ `duree` pour curseur) ; ou `fichier` + `sousVoix` |

## Gabarits de motion (`$SK/animations-yoan/moteur/briques/gabarits/`)

Sons (règles, section 8, depuis le 2026-12-06) : `iphone-message` = un élément d'interface ou un graphique qui arrive
(ligne, tuile, carte, section, source, logo, « + ») ; `notification` = une notification affichée ; `whoosh-blow` = un
titre, une liste en titre, un panneau ou un document qui entre ; `glisse` = un objet qui glisse ou se verse ; `shimmer` =
un état qui passe au doré. Les anciens `whoosh`, `pop`, `clic`, `curseur` (secs et feutrés, refusés par Yoan) : seulement
s'il les demande. Dans la colonne ci-dessous, « message » = `iphone-message`, « whoosh » = `whoosh-blow`. Instants : ceux
des paramètres du gabarit.

| Gabarit | Support | Quand l'utiliser | Paramètres clés | Sons (un par événement) |
|---|---|---|---|---|
| `fichier-heros` | caméra (phrase courte) ou plein (phrase qui construit le fichier) ; jamais demi | « fichier de contexte », un document qui se construit | `mode`, `doc {x,y,k}`, `sources` x4 + `verse` (option), `tDoc`, `tIA`, `titre {t, texte}`, `sections` x3, `tOr` | whoosh au doc, message par source, glisse au versement, message par section, shimmer au doré |
| `fichier-partout` | plein ou demi | « n'importe quelle IA, n'importe quel outil », le même fichier partout | `mode` `copies`/`cle`/`coffre`, `tuiles [{logo,x,y,t}]`, `tFichier`, `tPrecieux`, `copies [t]` | message par tuile, whoosh au fichier, shimmer au doré, message par copie arrivée |
| `minuteur` | plein (centre) ou caméra (au-dessus de la tête, ou torse si sous-titres en haut) | une durée dite (« 30 minutes ») | `cx, cy`, `depart` (s), `entree`, `debut`, `fin`, `etiquette`, `reduction` | `cta` à l'entrée, `cta_lignes` 0,25 s après, glisse à la réduction |
| `minuteur-suite` | caméra (torse) | la durée PUIS ce qu'on fait pendant (liste) : remplace un B-roll | `minuteur {...}`, `panneau {x,y,w,entree,entete}`, `liste {items [{icone,texte,t}]}` | comme minuteur + whoosh au panneau, message par ligne |
| `liste-torse` | caméra (buste) | une énumération dite face caméra (3 lignes, 4 au plus) | `items [{texte,t}]`, `actif`, `sortie` | message par ligne (3e passage : du son sur toutes les animations ; le « muette » de son README est antérieur) |
| `liste-cascade` | contenu de panneau (demi, plein) | une ligne par idée dite, avec icône | `items [{icone,texte,tag,t}]`, `actif` | message par ligne |
| `panneau-viseurs` | cadre (demi, plein) | contenant d'une liste ou d'un schéma | `entete {gauche,droite,t}`, `contenu` | whoosh à l'entrée |
| `schema-noeuds` | contenu de panneau | des étapes reliées, un système, un flux | `noeuds [{x,y,icone,etiquette,t}]`, `liens [{de,a,t}]`, `actif`, `consigne`? | message par nœud |
| `comparaison-empilee` | demi ou plein | avant / après, sans / avec, V1 / V2 | `cartes [{y,h,titre,texte,etiquette,t}]`, `actif` | whoosh par carte, shimmer à l'actif |
| `vignette-morph` | plein | un chiffre qui devient une étiquette, puis ce qu'il recouvre | `chiffre {texte,unite,t}`, `pastille {t}`, `titre`, `lignes` | glisse au morph, message par ligne |
| `appariement` | plein | relier, brancher, « ça marche avec tout » (logos) | `gauche`, `droite {icones|logo}`, `contact {t}`, `plus`, `legende` | glisse au contact, message aux « + » |
| `regle-pin` | caméra (bas) ou demi | « à quel moment », une progression, une valeur qui monte, V1 -> V6 | `y`, `reperes [{x,texte}]`, `entree`, `sortie`, `pin {t, arrets [{t,x,texte,d}]}`, `ellipse {t}` | whoosh à l'entrée, message au pin, rien sur le déplacement (`curseur` avec `duree` seulement s'il le demande), shimmer à l'ellipse |
| `champ-saisie` | caméra (poitrine) | une consigne qu'on tape, ce qui ne va pas (raturé) | `lignes`, `frappe`, `ratures`, `ecrasement` | rien sur la frappe ; message à l'écrasement |
| `objet-signature` | caméra (à côté de la tête) | métaphore courte : `fichier` ou `horloge` (refusé tel quel au tour 10 : à éviter) | `objet`, `cx, cy`, `entree`, `sortie` | message |
| `objet-tournant` | caméra | là où la main pointe (cube « ? » mystère au-dessus d'un doigt levé) | `cx, cy`, `taille`, `image`? (sinon face du style), `entree`, `fin` | message à l'entrée |
| `logo-nomme` | caméra (torse) | il nomme un outil, une marque, un produit (« Nano Banana 3 », « Notion ») : son vrai logo et le nom dit (règles, section 6, « Imager le propos ») | `image` (logo officiel, relatif au plan), `nom`, `entree`, `sortie`, `dore`? | un pop doux à l'entrée |
| `objets-mystere` | caméra (torse) | il annonce N choses sans les dire encore (« deux choses », « trois erreurs ») : N coffres fermés, celui qu'il appuie tremble et s'allume (règles, section 6) | `n`, `entrees [t]`, `accent {i, t}`, `sortie` | un pop doux par coffre, shimmer ou bloop doux sur l'accent |
| `grille-identiques` | caméra (plein cadre, son propre fond, coupes franches) avec `efface_sous_titres` | des contenus tous pareils, génériques, « comme tout le monde » : quinze posts identiques puis la phrase dite par-dessus (montage libre du 30/12, gardé tel quel) | `entree`, `haut [[mot, t]]`, `bas [[mot, t]]`, `post`? | un souffle doux à l'entrée |
| `image-plein` | plein, enchaîné après un plein à mots | moment drôle ou image qui dit la phrase (photo fournie) | `image` (relative à la timeline), `entree`, `h` | son du moment drôle (`fichier`) sur la 1re image visible (entrée + 1 image) |
| `demi-ecran` | cadre | (posé par l'élément `demi_ecran`, ne pas l'appeler en motion) | | |

Icônes (`icone`) : fichier, video, micro, onde, etincelle, bulle, mail, agenda, pile, texte, ecran. Logos (`logo`) :
openai (ChatGPT), claude, gemini, mistral, perplexity, notion, instagram, make, n8n (toujours dans une tuile). Pas de
WhatsApp. Une interface qui existe se montre par une vraie capture ou une reproduction fidèle de la vraie (règles,
section 6, « Le réel avant l'inventé »), jamais par une version inventée. Musique (`ambiance`) : hiphop (défaut), trap, boombap, nappe, null, ou sa
musique à lui (`{"fichier": ...}`, sa Galerie, sur demande). Ses bruitages à lui : `son` avec `fichier` + `sousVoix`, sur demande.

## Zone sûre (pour les positions en params)

La zone de Romain, telle quelle (Yoan, 2026-12-10, après des textes passés derrière l'interface d'Instagram ; style.json
`zoneSure`) : **tout texte dans x 91 à 990, y 237 à 1479** ; à droite, sous y 997, la colonne des boutons d'Instagram :
rien au-delà de x 990. Aucune tolérance plus bas (plus de « x 366 » ni de « y 1650 »). Le moteur ramène dedans ce qu'il
calcule (hook, sous-titres et `sous_titres_hauteur`, texte natif, CTA, mot derrière la tête) et le dit ; le reste (params
des gabarits, sur mesure) est contrôlé image par image : un texte dehors refuse les calques (`FAUTE ZONE`, avec l'élément,
les images et l'encre). 16:9 : sa propre règle, non concernée. Sous-titres : haut du bloc à y 330 (depuis le 2026-12-06),
~y 410 sur une ligne, ~y 490 sur deux ; sur le buste, `top` 1400 au plus pour une ligne (1320 pour deux). Tête au repos :
cheveux vers y 620, menton vers y 1130 ; poitrine vers y 1190 à 1480. Plein écran : contenu de y 560 à 1479.
