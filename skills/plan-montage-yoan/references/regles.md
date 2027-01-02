# Règles du plan : quoi poser, et quand

Copie des règles de PLACEMENT du pipeline de montage de Yoan (`style/REGLES-PLANIFICATEUR.md`, extrait de `REGLES.md`
pour l'agent `planificateur`, 2026-10-30, toutes validées par Yoan), recopiées pour son monteur du studio le 2026-11-18,
sans les valeurs de rendu (tailles, couleurs, courbes, niveaux : le skill animations-yoan s'en charge). Deux changements
seulement, propres au studio : il n'y a plus de storyboard à valider (ce qui s'y proposait se décide ici, et Yoan le
corrige sur l'aperçu par une note), et la caméra est celle du moteur partagé avec Romain (section 4, encadrés « Ici »).
Exemple d'écriture : `exemple-demo.json` (la démo validée par Yoan après 3 passages).

## 1. La matière (les coupes, avant le plan)

- **L'ordre du script, la voix de la rush.** On garde l'ordre des idées du script ; le texte est celui que Yoan a dit,
  jamais réécrit. Le script n'est pas un texte récité : Yoan improvise, il ajoute ou retire des idées, c'est la rush
  qui fait foi.
- **Prises répétées : une seule par groupe**, la meilleure : complète (pas de mot coupé `--`), fluide, sans filler, et
  la plus nette sur la fin. On peut combiner des morceaux de deux prises si les bornes tombent sur des blancs (`{i}`).
- **Couper ce qui n'apporte rien** : faux départs, hésitations, fillers (« bah », « euh ») quand un blanc permet la
  coupe, redites, récapitulatif avant le CTA (Yoan a fait couper « Donc voilà, je pense que [...] et tout ira mieux »).
  Ici, c'est toi qui tranches aux coupes (couper-silences) ; dans le doute, garde la phrase.
- **Ne pas couper une idée du script** (ni une information dont dépend la suite) : si tu le fais, dis-le dans ton message
  de fin.
- **Une coupe tombe dans un silence** (borne sous -60 dBFS, posée par la préparation) : seulement aux `{i}` du
  transcript, ou entre deux phrases.

## 2. Le hook (toujours)

- **Chez Yoan, titre fixe dès la première image (2027-01-02)** : ce qui suit sur l'ouverture mot à mot et le titre qui
  arrive mot par mot ne vaut plus que pour une vidéo qui coupe le réglage. Le hook s'écrit sur un modèle qui garde le
  titre entier (`t0` par défaut), et une capture après l'accroche va en haut, son visage en bas (`capture-haut`) :
  format.md, « Titre fixe dès la première image ».
- **Le titre du hook est la phrase d'ouverture**, en deux lignes de 880 px au plus (repère : « TON IA SONNE », 12 signes, tient sur une ligne). Si la
  phrase commence avant les mots du titre, l'**ouverture** affiche ces premiers mots derrière la tête, groupe par groupe ;
  le titre garde la fin, qui porte le mot appuyé (démo : ouverture « VOICI CE QUI / TE MANQUE POUR QUE / TON IA SONNE »,
  titre « EXACTEMENT / COMME TOI »). Les mots du titre ne sont jamais doublés dans l'ouverture.
- **Le mot doré du titre est celui que Yoan appuie à la voix** (EXACTEMENT, pas TOI).
- **Le hook secondaire** est un deuxième hook écrit pour la vidéo : une vraie phrase tirée du propos qui promet la suite
  (« COMMENT DONNER / TA VOIX À UNE IA »), jamais une catégorie ou un sujet (« IA POUR COACHS » refusé : « le tag est
  nul »). 1 ou 2 lignes, 18 caractères par ligne au plus, en MAJUSCULES. Il est là dès la première image, muet, et part
  avec le titre.
- **Le geste qui pointe** : une main qui pointe (doigt levé, main vers un côté) pendant le hook appelle une animation à
  l'endroit pointé (`objet-tournant` au-dessus d'un doigt levé, cube « ? » mystère), et le cadre passe en `large`, la tête
  décalée du côté opposé (`vers`). Un hook qui ouvre une boucle montre l'EXISTENCE de l'objet, pas son contenu.
- **Ici** : le cadre serré du hook est rendu par le dézoom d'ouverture du moteur (de 120 % à 100 % jusqu'à la sortie du
  hook, le titre suit la caméra et se pose sur la tête mesurée). Pas de variante `large` : le cadre reste centré ; un
  geste qui pointe garde son objet (`objet-tournant`) posé du côté libre. Le hook sort à 1 s au plus tôt.
- **Sortie** : titre et secondaire tiennent jusqu'à la première coupe, puis dézoom éclair (ou demi-écran qui cache la
  coupe). Jamais de sous-titres pendant le titre.

## 3. Sous-titres et mot doré

- **Le défaut depuis le 2026-12-30** (montage libre « Avant d'écrire quoi que ce soit », gardé par Yoan) : SF Pro
  semi-gras en minuscules, chaque mot qui monte sur sa voix depuis un léger flou, 4 mots au plus, et **le passage blanc /
  doré sur les mots les plus forts, avec parcimonie** (« trop de jaune » dans le test : un tiers des groupes et des
  lignes entières dorées). Sans crochets ni accent fort, sauf demande (`style-video.json`, `forts` du plan).
- **La règle du doré, chiffrée** (`sousTitres.parcimonie` du style, contrôlée par `valider`) : **au plus un mot ou une
  expression dorée par phrase**, **au plus un groupe doré sur 4 groupes** de sous-titres, une expression de **3 mots au
  plus**, **jamais deux groupes dorés de suite**. Ne dore que les vrais mots forts : le mot qu'il appuie à la voix, le
  chiffre qui frappe, le mot qui contredit, la chute (« contexte », « 10 fois », « change tout ») ; jamais un mot-outil,
  jamais une ligne entière, jamais par remplissage. Dans le doute, pas de doré : une phrase sans doré est normale. Le
  mot à commenter (posé seul par la brique) n'entre pas dans le compte.
- **Posé seul par la brique `sous-titres-yoan`, sans rien écrire au plan** (2026-12-06) : les nombres dits en chiffres
  (« 4 étapes », « 15 € ») et le mot à commenter (celui qui suit « commente ») en doré avec ses crochets. Jamais deux
  phrases sur la même ligne (le groupe se ferme sur un point). **Un emoji qu'il dit à l'oral s'affiche en emoji**
  (« emoji fusée » = 🚀), jamais en mot : le plan écrit ce groupe à la main (`groupes`, le mot remplacé par l'emoji) ou
  le pose dans le sous-titre enrichi ci-dessous.
- **Le mot en police de titre avec un emoji** (validé par Yoan le 2026-12-06 : « à notre SAUCE », « c'est fini ❌ »,
  « tu te demandes 🤔 ») : le sous-titre passe un instant sur sa police de titre pour le mot qu'il appuie, avec un emoji
  qui dit l'émotion. Un effet de sous-titres à part entière, **à petite dose** : seulement sur les vrais temps forts
  (une chute, une émotion, le mot qu'il appuie à la voix), **jamais deux de suite, et 10 à 15 s au moins entre deux**
  (sur la vidéo du 06/12, trop rapprochés vers 40 s, « ça ressortait trop »). Aujourd'hui une animation sur mesure à la
  place du groupe (`sur_mesure`, les sous-titres coupés juste autour avec `jusqua` / `depuis`) : les mots dits, dans
  l'ordre, à la même hauteur que les sous-titres, le mot fort en Anton, l'emoji à côté.
- Partout, en haut (vers y 330, sous les boutons d'Instagram), sauf pendant le titre du hook, un plein écran à mots et
  le CTA. Une ligne par groupe (deux seulement
  si la ligne ne tient pas), coupée là où la voix respire. Chaque mot affiché est un mot dit, dans l'ordre : jamais un mot non
  dit (Yoan avait écrit « mais », la voix dit « c'est juste » : refusé), jamais une phrase amputée (« PAS L'IA EN
  ELLE-MÊME », pas « PAS L'IA »).
- **Un mot doré par groupe au plus : le mot que Yoan appuie à la voix**, pas celui qui semble important sur le papier
  (20 s de la démo : UNE SEULE FOIS, pas MINUTES). Le texte ne dit pas l'accent : choisis-le (le mot que la phrase
  frappe à l'oral : l'adverbe d'intensité, le chiffre, le mot qui contredit, la fin d'une liste ; jamais un mot-outil),
  regarde la règle de ta mémoire, et Yoan le corrige sur l'aperçu par une note si tu t'es trompé.
- **Une expression accentuée se dore en entier** (UNE SEULE FOIS, pas SEULE), sur une seule ligne.
- **Accent fort** (sur demande) : pour la phrase la plus forte, le groupe entier devient l'expression en grand (`{"accent": "fort"}`,
  2 lignes au plus), avec un zoom éclair sur le PREMIER mot de l'expression (« hyper », pas « généralistes »). Un ou deux
  par reel au plus.
- Pas de crochets sur un B-roll (ils doubleraient l'annotation).

## 4. Caméra

- **Zoom éclair** : pour accentuer un mot, partant sur son attaque. Jamais suivi d'un dézoom immédiat (0,3 s au moins).
  Trois sorties : coupe sèche sur la phrase suivante dans le silence (cache une coupe de montage), dézoom éclair au début
  de la phrase suivante (relance), dézoom lent sur toute la phrase suivante (pose).
- **Zoom adouci** : marquer un moment sans le frapper. **Zoom lent continu** : une phrase qui se déroule, jamais pour
  accentuer un mot. Pas de punch-in sec (coupe directe à 115 %).
- **Dosage des zooms** (Yoan, 2026-12-06) : pas de zooms rapprochés (deux zooms à quelques secondes l'un de l'autre font
  trop de mouvement de caméra), un zoom pile sur le mot (jamais en retard), et aucun dézoom parasite juste avant ou juste
  après un plan filmé. Le zoom qui suit sa tête marche bien ponctuellement, bien placé, jamais partout : à poser quand le
  plan le permet (aujourd'hui le validateur refuse `suivi`, cadre fixe : un rapprochement à la place).
- **Ici, ce que la caméra du moteur sait faire** : le zoom éclair (115 % en 0,13 s, flou de mouvement) et le
  rapprochement (110 % en 1 s, pour `adouci` et `lent`) tiennent tous les deux **jusqu'à la coupe de prise qui suit**
  (ou la fin de la phrase s'il n'y en a pas dans les 4 s) : leur seule sortie est `coupe`. Pas de dézoom éclair, de
  dézoom lent ni de retour adouci au milieu d'un plan, pas de suivi de tête (cadre fixe). Un zoom part au moins 0,2 s
  après une coupe (éclair) et une coupe arrive au moins 0,4 s (éclair) ou 1,1 s (rapprochement) après son départ ;
  jamais pendant le hook. Le validateur le vérifie. Pour relancer après un zoom, la coupe de prise suivante fait le
  dézoom toute seule : c'est souvent le meilleur endroit pour un zoom (il cache la coupe).
- **Mot derrière la tête** : le mot qui porte l'idée de la phrase, forcément dit, posé sur ce mot ; jamais un mot de
  remplissage ni le mot déjà doré du titre (TOI à 51 s : « pas le bon »). Rare.
- **Chaque coupe de montage est cachée** (le validateur refuse sinon) : dézoom éclair, coupe sèche depuis un zoom tenu,
  faisceau, demi-écran qui entre dessus, plein écran ou B-roll qui la couvre. Plus il y a de coupes, plus il faut de
  gestes : en tenir compte dès le choix des prises.
- **Le flash (faisceau) seulement sur un vrai changement de plan** (Yoan, 2026-12-06) : de son visage à un écran (plein
  écran, plan filmé) et retour. Pas sur chaque coupe : une coupe dans la caméra se cache d'abord par un zoom éclair qui
  tient jusqu'à elle, ou par une animation qui entre dessus.

## 5. Changements de monde : caméra, demi-écran, plein écran

- **Ce que Yoan veut maintenant** (2026-12-06, retours de ses 17 premiers montages du studio) : **rester sur la caméra
  et poser des animations à l'écran plutôt que basculer en plein écran ou en demi-écran** (« reste sur la cam et fais des
  animations à l'écran »). Un plein ou un demi-écran se garde pour ce qui ne tient vraiment pas sur la caméra ; **jamais
  deux pleins écrans proches** (moins de 10 s entre eux) ni deux qui se ressemblent, pas de demi-écran hors sujet. **Un
  plein écran de sous-titres** (une phrase forte à lire en grand) est bien, **avec une petite animation qui illustre**
  (un logo, une icône, l'objet dont il parle), jamais le texte seul sur le fond. **Un plan filmé d'écran de
  téléphone** se pose dans un mockup d'iPhone réaliste, accéléré, pas en plein écran ; **le passage pris d'un plan
  filmé** est celui où il se passe quelque chose (il scrolle, il tape), pas le début du fichier.
- **Dosage du reel 4** (référence d'origine, à lire avec le point au-dessus qui passe devant) : 18 animations, 4 sur la caméra, 3 en demi-écran (2 passages), 11 en plein écran
  (3 passages). En temps : plein 49 %, demi 19 %, objet sur la caméra 11 %, caméra seule 21 %. Les pleins écrans sont
  longs (2,4 à 17 s) et changent de contenu à l'intérieur ; les gestes sur la caméra sont courts et fréquents (zooms par
  paires, objets à la poitrine). **Jamais une seule animation sur la caméra dans toute la vidéo** (démo v1 refusée).
  La démo validée était encore sous le reel 4 en demi et plein : viser plus de demi et de plein, pas moins.
- **Un demi-écran ou un plein écran a un rôle** : il montre l'objet ou l'idée dont on parle, plus longtemps que la caméra
  ne le permet. Il tient au moins 1,6 s, au mieux 2,4 s ou plus.
- **Jamais collé à un mouvement de caméra** : au moins 0,9 s entre la fin d'un zoom ou dézoom rapide (ou la sortie du
  hook) et l'entrée d'un demi-écran (démo : « trop rapide et saccadé »).
- **Demi -> plein -> caméra** : chaque état tient, et le retour est caché (faisceau, dézoom, coupe de prise) ; sinon un
  seul état, ou un geste sur la caméra (« ça switch trop rapidement »).
- Le contenu d'un demi-écran entre après la descente du fond (0,7 s), sinon il traverse les sous-titres.
- **Pleins écrans enchaînés** : un plein qui commence où un autre finit continue le même fond sans faisceau (plein à mots
  puis photo) : le contenu change, le plein écran continue.
- Plein écran à mots : `seule` (une ligne à la fois) ou `milieu` (le doré au milieu, la pile autour, exige un doré).

## 6. Choisir le geste

- **Un objet ou une durée nommés appellent leur geste du catalogue** : « fichier de contexte » -> `fichier-heros` (caméra
  si la phrase est courte, plein écran si elle construit le fichier, jamais en demi) ; une durée (« 30 minutes ») ->
  `minuteur`, puis `minuteur-suite` si la phrase qui suit dit ce qu'on fait pendant (un B-roll générique ne remplace pas
  le geste qui prolonge l'animation d'avant) ; « n'importe quelle IA, n'importe quel outil » -> `fichier-partout` ; une
  énumération dite face caméra -> `liste-torse`. Un geste générique (champ de chat, panneau à liste) posé sur une phrase
  pour laquelle le catalogue a un geste dédié est une faute de plan.
- **Imager le propos** (Yoan, 2026-12-30 : « que le monteur image davantage ce que je dis ») : ce qu'il nomme et ce
  qu'il annonce se voit.
  - **Il nomme un outil, une marque, un produit** (« Nano Banana 3 », « Notion », « ChatGPT ») : son vrai logo s'affiche
    sur le mot (`logo-nomme`, ou dans un geste qui en prend un : `appariement`, `fichier-partout`). Le fichier est
    officiel et net (SVG ou PNG : banque de son style, `chercher.py logo-web`, sinon l'icône officielle du produit sur le
    site de la marque, prise avec sa fiche de source) ; jamais un logo inventé ou redessiné. Rien d'officiel nulle part :
    pas de logo, le nom reste dans les sous-titres.
  - **Il annonce N choses sans les dire encore** (« y a deux choses », « trois erreurs », « la deuxième change tout ») :
    un teaser de N objets mystère (`objets-mystere` : coffres fermés numérotés, celui qu'il appuie tremble et s'allume)
    pour donner envie de voir la suite. Jamais un visuel d'un jeu ou d'une marque (pas de coffre de Clash Royale) : le
    dessin original du style.
  - **Il parle de contenus tous pareils, génériques** (« ça sonne comme tout le monde », « tout le monde poste la même
    chose ») : `grille-identiques`, le plein cadre du montage libre du 30/12, avec `efface_sous_titres`.
  - Au moins une fois par vidéo quand l'occasion existe ; un nom cité trois fois a son logo une fois (la première fois
    qui compte, souvent dans le corps), pas trois.
- **Le contenu d'une animation illustre la phrase** (champ de chat et panneau hors sujet refusés). Si le catalogue n'a
  rien de juste, commande une animation sur mesure au constructeur : l'intention, pas le code.
- **Une animation sur la caméra va sur le torse quand le haut est pris par les sous-titres** (minuteur, liste : « elle
  se mélange aux captions »). Le CTA, lui, va au-dessus de la tête.
- **Moment drôle possible** (un par reel au plus) : une image qui dit la phrase avec humour (`image-plein`, enchaînée
  dans un plein écran, sous-titres en haut) et un son comique calé sur la première image visible de la photo (entrée +
  1 image). L'image et le son sont fournis pour le reel (Yoan, ou recherche avec droits), jamais rangés dans le style.
- **Médias externes** : ce que la voix montre et que la rush n'a pas se cherche d'abord (consigne du monteur, « Chercher
  avant de demander » : sa Galerie, ses fichiers, la banque, son Mac, le web, une capture). Ne se demande à Yoan dans ton
  message de fin que ce que lui seul a (une vidéo de son téléphone, une photo de lui, un écran privé), avec ce qu'il faut
  exactement (nombre, format, durée) et ce que tu as déjà essayé. En attendant, pose un geste du catalogue qui illustre la
  phrase.
- **Le réel avant l'inventé** (Yoan, 2026-12-06 : « un bon monteur récupère des sons, des logos, des trucs, il crée
  très rarement de zéro ») : pour illustrer, d'abord ses plans de la Galerie et les fichiers du contenu, puis de vraies
  captures (prises par le monteur, brique `capture-ecran`), les vrais logos et des mockups qui existent, des
  reproductions fidèles d'interfaces connues faites en suivant les vraies (notification iOS Instagram en thème sombre,
  dossier et fichier Apple, chrono de l'iPhone, champ de ChatGPT ou dictaphone de Claude), et seulement en dernier un
  dessin à toi. Une animation basique inventée de zéro le déçoit à chaque fois. Fermé : de faux chiffres présentés comme
  les siens, son visage ou sa voix fabriqués, des plans pris sur internet (« c'est de la merde », sauf s'il le demande).

## 7. Le CTA

- Une fois, sur la phrase du mot-clé à commenter : consigne au-dessus (« COMMENTE »), le mot en doré, la ligne du bas
  (« ET JE T'AIDE EN DM »), chacun calé sur sa voix. **Le mot** : celui de la ressource reliée au contenu quand elle en
  a un (`$STUDIO_DEPOT/contenus/<slug>/ressource-liee.json`, champ `mot`, tel quel : c'est le mot que l'envoi automatique
  attend sous le post) ; sinon le mot-clé dit (CONTEXTE, MONTEUR...). La validation le pose seule sur le CTA et les
  sous-titres l'écrivent ainsi (avertissement `MOT_RELIE` si ton plan disait autre chose, ou si Yoan dit un autre mot à
  l'oral) : jamais une question à Yoan, une phrase dans ton message suffit (06/12 : « DICTER ou DICTEE ? » laissé sans
  réponse, la vidéo est partie avec DICTER alors que l'envoi attendait DICTEE).
- Sur la caméra, **au-dessus de la tête sans la chevaucher** (« il faut juste que ce soit au-dessus de ma tête pour que
  les 2 ne se superposent pas »), aucun sous-titre pendant. Sur fond uni : avec faisceau et quadrillage.
- Jamais en mot seul très grand, en faux champ de commentaire, ou avec le mot derrière la tête.

## 8. Son

- **Le son va sur les animations et les transitions** : chaque faisceau (déduit), l'apparition du CTA (déduit), et
  **chaque événement visuel d'une animation de motion**. Tu les écris (éléments `son`) aux instants des paramètres.
- **Ses sons validés d'abord** (2026-12-06, montage « les coachs qui postent le plus avec l'IA », 8 retours sur le son) :
  **éléments d'interface = sons iOS familiers, titres = whoosh, jamais un son sec et feutré « digital » sur une
  animation** (« trop des sons secs, feutrés »). Par défaut :
  - `iphone-message` : un élément d'interface ou un graphique qui arrive (ligne de liste, carte, tuile, graphique, logo
    qui apparaît, un « + » de l'accent fort) ;
  - `notification` : chaque notification affichée (bannière Instagram, message qui tombe), discret ;
  - `whoosh-blow` : un titre ou une liste en titre qui entre, un panneau ou un document qui arrive, posé au début de
    l'entrée ;
  - `glisse` (un objet qui glisse, se réduit, se verse) et `shimmer` (un état qui passe au doré) restent.
  `clic`, `pop`, `curseur` et `whoosh` (l'ancienne famille, sèche et feutrée) ne se posent plus de toi-même : seulement
  s'il les demande. Les niveaux sont ceux qu'il a validés (skill animations-yoan, `style.json`) : tu n'en écris aucun.
- **Jamais de son** sur un zoom, le suivi, les sous-titres, le mot doré, les crochets, le hook secondaire, le glissement
  du demi-écran, la frappe. Un son du style hors de toute fenêtre d'animation est refusé (un son à lui, demandé, passe).
- Le minuteur se présente comme le CTA : `cta` à son entrée, `cta_lignes` 0,25 s après.
- Musique : `hiphop` par défaut ; `trap`, `boombap` selon le sujet ; `nappe` pour un reel calme et cinématique.
- **Ses sons à lui** (importés dans sa Galerie, 2026-11-30) : seulement quand il le demande (« mets le whoosh sur la
  coupe du hook », « prends ma musique X ») ; par défaut, les sons et la musique du style. Un bruitage à lui se pose où il
  le dit, même hors d'une animation (`son` avec `fichier` + `sousVoix`, 20 par défaut) ; sa musique remplace celle du
  style (`ambiance` = `{"fichier": ...}`), avec les mêmes niveaux sous la voix.

## 9. Densité

Un geste = un événement visible (faisceau, zoom ou dézoom rapide, coupe avec recadrage, changement de contenu d'un plein
écran, incrustation ou demi-écran qui apparaît, CTA). Deux régimes : **sobre** (un geste marquant toutes les 4 à 5 s,
plus un zoom lent continu) ou **dense** (6 à 7 gestes par 10 s comme le reel 4 ; la démo validée : 4,9 par 10 s).

**Densité et variété** (Yoan, 2026-12-06 : « léger » a donné « trop vide, plus de matière », puis « trop de mots en titre
avec emoji autour de 40 s ») :
- **Repère sur un montage complet : un enrichissement toutes les 4 à 6 s** (animation sur la caméra, mot en police de
  titre avec emoji, plein écran de sous-titres avec son animation, zoom bien placé, plan filmé). « Léger » veut dire moins
  de pleins écrans et d'effets appuyés, jamais vide.
- **Jamais le même type d'enrichissement plus de 2 fois de suite** : on alterne les types.
- **Pas deux pleins écrans proches** (moins de 10 s entre eux), pas deux animations qui se ressemblent ; l'animation sur
  la caméra passe avant le plein écran et le demi-écran.
- Le mot en police de titre avec emoji : jamais deux de suite, 10 à 15 s au moins entre deux (section 3).

## 10. Ce qu'on ne pose jamais

Un mot doré qui n'est pas le mot appuyé ; une expression dorée coupée ; un hook secondaire en catégorie ; un hook sans
ouverture quand la phrase commence avant le titre ; un demi-écran sans rôle ou collé à un mouvement de caméra ; une
chaîne demi -> plein -> caméra qui ne tient pas ; un retour à la caméra sans transition ; une animation en haut de
l'image pendant les sous-titres ; un CTA qui chevauche la tête ; un zoom lent pour accentuer ; un dézoom immédiat après
un zoom éclair ; un fichier en héros en demi-écran ; une interface inventée là où une vraie capture ou une reproduction
fidèle de la vraie existe ; de faux chiffres présentés comme les siens ; un plan pris sur internet qu'il n'a pas demandé ;
un son sec et feutré sur une animation ; deux pleins écrans proches ; du vert vif.
