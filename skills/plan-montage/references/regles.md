# Règles de montage des reels de Romain

Les exemples entre guillemets viennent des tests de Yoan : ils montrent la forme, jamais un contenu à reprendre.

Ce fichier dit **quand** un effet sert, **ce qu'il fait** et **quand l'éviter**. Le **comment** (couleurs, tailles,
durées, sons) est dans le style de Romain, appliqué par les briques. Les retours de Yoan sont dans `preferences.md`, les
goûts retenus de Romain dans ta mémoire (`## Pour le plan`) : les deux passent avant ce fichier.

## Le principe : un montage classique, une accroche qui claque

Décision de Romain et Yoan (2026-11-20) : « Pour le reste du montage, Romain veut du très classique : les sous-titres,
les b-roll au bon moment avec les transitions, quelques animations mais très légères, on reste dans la simplicité, des
bons zooms. Des fois, rien qu'un zoom et un mouvement de caméra qui fait qu'on suit la tête, c'est un effet en soi. Faire
apparaître un fond uni en plein écran pour afficher des captions importantes en le stylisant un peu, c'est simple mais
c'est un effet aussi. »

Donc :
- **Les 5 premières secondes travaillent** : l'accroche composée (ci-dessous), dans sa signature, différente à chaque
  vidéo.
- **Le reste est simple et propre** : ses sous-titres, ses plans filmés en plus au bon moment, de bons zooms (le zoom qui
  suit sa tête d'abord), un plein écran sur fond uni pour la phrase qui compte. C'est son visage et sa voix qu'on vient
  chercher.
- **Peu d'animations, légères** : une ou deux dans le corps de la vidéo au plus, seulement quand elles font comprendre
  quelque chose qu'on ne verrait pas sinon (une liste qu'il énumère, un chiffre qu'il donne). Dans le doute, pas
  d'animation : un zoom qui suit sa tête ou un plein écran sur fond uni font l'effet.
- Chaque élément à l'écran **retient**, **fait comprendre** ou **fait agir**. Le reste est du bruit.
- **S'il demande autre chose, on le fait** : tout ce que la bibliothèque sait faire (mèmes, sous-titres enrichis,
  cartes, demi-écran, formats connus, animations sur mesure) reste possible sur sa demande, pour une vidéo, ou par
  défaut s'il te demande de t'en souvenir. Ce n'est simplement plus ce que tu proposes de toi-même.
- **Classique ne veut pas dire vide** (Yoan, 2026-11-20 : « il manque une ou deux animations à l'écran sur tout le reste
  de la vidéo quand même ») : voir « Comment penser chaque moment » et « Densité ».

## Comment penser chaque moment (la manière de Yoan)

Retours de Yoan sur deux montages (2026-11-20), dont on tire une façon de penser, pas des recettes. Le bon effet n'est
pas celui d'un gabarit : il sort **de ce que dit la phrase** et de **ce que le spectateur doit comprendre ou ressentir à
ce moment-là**. Avant de choisir quoi que ce soit, lis chaque phrase et demande-toi trois choses.

**1. Quelle est la forme de la phrase ?** Le texte à l'écran montre la structure de ce qu'il dit, pas seulement ses mots.

| Ce qu'il dit | Ce qu'on voit |
|---|---|
| Deux exemples (ou trois) qui servent le même propos, dits de la même façon (« X en A. Y en B. ») | une **substitution** : le premier exemple s'affiche, puis le second **prend sa place**, élément par élément, au même endroit (le mot fort remplace le mot fort, le pavé remplace le pavé). On sent que ce sont deux cas de la même chose. Dans l'accroche : `type: substitution` |
| Une opposition (« pas X, mais Y », « tout le monde fait X, toi fais Y ») | les deux côtés se voient, l'un après l'autre ou l'un contre l'autre ; le second l'emporte (il arrive plus fort, ou le premier se barre) |
| Une énumération (deux à quatre éléments) | chaque élément apparaît **sur son mot**, l'un sous l'autre, avec sa petite figure (courbe qui monte, cases qui se cochent, barre qui se remplit) |
| Une multitude **affirmée** : il dit qu'une chose se voit, se dit, se vend partout ou tout le temps (« on voit ça partout », « tout le monde dit », « tu l'as lu cent fois ») | **la multitude** : plein de pages, de captures, qui défilent autour du mot fixe (geste `partout`). Les pages sont la **preuve** de ce qu'il affirme : sans affirmation de fréquence, elles ne prouvent rien |
| Une connivence, un constat partagé : il prend le spectateur à témoin d'une expérience commune, d'un « toi aussi tu connais » | **lui**, sur sa caméra : c'est un regard échangé, pas une preuve à montrer. Ni multitude ni plein écran |
| Une question qu'il pose au spectateur | **toujours une animation sur lui** (geste `texte-sur-lui`, forme `question`) : ses mots apparaissent au-dessus de sa tête sur sa voix, il reste à l'image (contrôle `QUESTION_SUR_LUI`) |
| Une chose concrète qu'on peut voir (un exercice, un geste, un aliment, un objet, un écran, une scène de la vie) | **la chose**, filmée par lui (pour cette vidéo ou déjà dans sa Galerie) ; sinon, l'écran « B-ROLL » qui dit quoi filmer (geste `plan-a-filmer`), jamais escamoté |
| La phrase à retenir (le renversement, la promesse, le chiffre qui compte) | le **plein écran qui commence sur lui** (geste `plein-ecran-visage`) |
| Une confidence, une émotion, une adresse directe au spectateur | lui, de près : le zoom qui suit sa tête |

**Un effet a un lien logique avec le sens de la phrase** (Yoan, 2026-11-20 : une multitude posée sur une phrase de
connivence « ne colle pas », alors que sur une affirmation d'omniprésence elle marche « parce que les captures sont une
preuve »). Un effet montre, prouve ou joue ce que la phrase **dit**, pas ce qu'elle évoque, et jamais pour remplir un
temps fort. Avant de poser un effet, complète « on voit X **parce qu'il dit** Y » avec le sens exact de sa phrase (pas
un mot qu'elle contient) : si la phrase complétée sonne faux, ou si X marcherait aussi bien sur la phrase d'à côté,
reste sur lui. Écris ce lien dans la lecture des phrases (`remarques-plan.md`).

**2. Qu'est-ce que le spectateur doit en retenir ou ressentir ?** L'absurdité d'une promesse, la surprise d'un chiffre,
le soulagement d'une solution, le « c'est moi » d'une scène vécue. L'effet sert ça, et rien d'autre ; s'il ne sert rien,
on reste sur lui. Écris-le dans le `pourquoi` ou l'`intention` de chaque effet, en partant de sa phrase à lui.

**3. Comment garder Romain à l'image ?** C'est lui qu'on vient voir, et il trouve pénible de rester longtemps sans voir
sa tête. Un effet qui couvre l'écran **commence sur lui** (le mot clé d'abord au-dessus de sa tête, sur l'image filmée,
puis le fond passe en couleur unie en gardant le même texte, puis la suite) et **revient sur lui** dès que la phrase est
dite. Commencer un effet à l'écran par le texte sur lui et le finir en plein écran, c'est ce que Yoan préfère.

Et toujours :
- **Des tailles proches, une seule casse** (Yoan, 2026-11-20 : « quand il y a de trop grandes différences de taille entre
  un texte et un autre à côté, ça ne rend pas très bien ») : dans un même bloc de texte, deux voisins n'ont jamais des
  capitales plus de 1,6 fois plus hautes l'une que l'autre, et tout le bloc est en capitales. Ce qui doit ressortir
  ressort par sa ligne, sa place ou son pavé, pas par un écart de taille. Les scripts le contrôlent (`TAILLE`).
- **Un élément qui traverse une transition garde son apparence** : même place, même taille, même couleur. Ce qui
  arrive ensuite prend sa couleur. Chaque transition (entrée et sortie) a son flash et son clic.
- **Le texte à l'écran remplace les sous-titres, jamais les deux.** Pendant l'accroche, pendant un plein écran, pendant
  la multitude : pas de sous-titres dessous (ni pavé orange, ni pavé craie). Les briques le font.
- **Le manque se voit.** Un plan filmé qui manque n'est jamais remplacé par rien. D'abord sa Galerie : un plan qu'il a
  déjà filmé et qui montre tout ce que la phrase doit montrer, sans rien de contraire, prend la place (le détail peut
  différer ; règle des 3 vidéos respectée ; agent, « Sa Galerie »). Sinon l'écran « B-ROLL » prend sa place et dit ce
  qu'il faut filmer ; Romain le filme, le clip prend la place.
- **Pas de recette.** Ces formes sont des réponses à des phrases ; une vidéo sans exemples parallèles n'a pas de
  substitution, une vidéo sans liste n'a pas de figures. Ce qui ne colle à aucune phrase ne se pose pas.

## Le moment clé : ce que la vidéo veut, mis en avant

Toute vidéo a une intention : ce qu'elle veut que le spectateur fasse ou ressente en partant (se lancer, essayer,
arrêter quelque chose, se sentir compris). Il y a presque toujours **un moment où il la dit au spectateur** : la
bascule de l'explication vers lui (« alors toi… », la question qui l'engage, l'appel à agir, l'élan final). C'est le
temps fort le plus accentué de la fin (Yoan, 2026-11-20 : le moment qui porte l'intention de la vidéo doit être mis en
avant).
- **Trouve-le seul** : lis la vidéo en entier, écris son intention en une phrase, puis cherche la phrase où il la
  tourne vers le spectateur. Ce n'est pas forcément la dernière (la fin est souvent une conclusion ou un au revoir), ni
  la phrase la plus forte du corps (celle-là, c'est la phrase à retenir, en plein écran).
- **Ce qu'on voit** : lui, à l'image, de plus près que partout ailleurs : le **zoom le plus serré de la vidéo**, qui
  **suit sa tête** et tient tout le moment, coupes comprises (zoom `"moment": true`) ; et **une animation sur lui**
  (`texte-sur-lui` : les mots qui portent l'intention, sur sa voix, en pavé s'ils poussent à agir). Jamais de plein
  écran dessus : c'est son visage qui convainc.
- Écris-le dans le plan (`moment_cle` : `de`, `a`, `pourquoi`) ; le calage le contrôle (`MOMENT_CLE`, vidéo de 30 s et
  plus) : zoom le plus serré qui suit sa tête, animation sur lui, rien qui le cache.

## Lui à l'image, au début comme à la fin

- **Une vidéo finit toujours sur son visage** (Yoan, 2026-11-20) : sa dernière phrase se dit les yeux dans les yeux, et
  rien qui le cache (plein écran, multitude, écran « B-ROLL », plan filmé) ne va jusqu'à son dernier mot (contrôle
  `FIN_SUR_LUI`).
- **Jamais deux écrans qui le cachent l'un après l'autre** : entre deux, au moins une seconde de lui (contrôle
  `PLEINS_DE_SUITE`). Si deux phrases de suite en demandent un, garde celui qui a le lien le plus fort avec sa phrase.
- **Une question qu'il pose au spectateur est toujours animée sur lui** (contrôle `QUESTION_SUR_LUI`).

## Densité

Un montage classique, ce n'est pas un montage vide. Hors accroche, **un temps fort à l'écran toutes les 10 à 15
secondes** environ : une animation légère, un plein écran qui commence sur lui, la multitude, un plan filmé (ou son écran
« B-ROLL »). Les zooms et les sous-titres ne comptent pas : ils accompagnent. Aucun passage de plus de 15 s avec
seulement ses sous-titres et des zooms, sauf une histoire ou un moment d'émotion où son visage porte tout. Chaque temps
fort vient d'une phrase qui le demande (tableau ci-dessus) : s'il n'y en a pas, prends la phrase la plus forte du passage
et montre sa forme (une figure qui joue ce qu'il dit, un chiffre posé à côté de lui, sa phrase en plein écran qui
commence sur lui). Jamais deux temps forts de suite sans lui au milieu.
**Jusqu'à la fin, et pas seulement en plein écran** : en plus des pleins écrans, au moins une animation **sur la caméra**
(il reste à l'image) dans le dernier tiers, souvent deux. Elles vont sur les phrases d'enjeu ou de contraste : une
condition (« si tu… », une question qui l'engage), une opposition (maintenant / plus tard, ce qu'on croit / ce qui est), une
projection dans le temps, une adresse directe qui pousse à agir. Geste `texte-sur-lui` : ses mots en capitales au-dessus
de sa tête (ou sous son visage), chacun sur sa voix ; dans une opposition, ce qui tombe se barre quand l'autre arrive.
Le calage contrôle la densité (`DENSITE`) : plus de 15 s sans temps fort, ou rien sur la caméra dans le dernier tiers,
est refusé, sauf une dérogation écrite (`densite_derogation` : une histoire, une émotion).

## L'accroche (les 5 premières secondes) : composée, jamais recopiée

C'est elle qui décide si la personne reste. Elle a une **signature fixe** (on reconnaît Romain en une seconde) et une
**disposition libre** (on ne reconnaît jamais le moule). Geste `accroche`, format dans `format.md`, exemples commentés
dans `../../animations/bibliotheque/accroche/README.md` (des illustrations, pas des gabarits).

**La signature, la même à chaque vidéo** (le script la tient, tu n'as rien à régler) : Inter Black, **tout en capitales**
(depuis le 2026-11-20 : phrase en minuscules et mot en capitales « rend bizarre »), des tailles proches (1,6 fois au plus
entre deux voisins) ; un seul accent orange par image, le reste charbon et craie ; l'**ouverture en
dézoom** ; **trois temps** sur les 5 premières secondes (quelque chose dès le début, le mot fort sur sa voix vers 1,5 s,
une relance vers 2,5 s) ; elle dure le temps de ses phrases, puis ses sous-titres reprennent ; un son sur le mot fort.

**Ce que tu décides pour chaque vidéo**, dans cet ordre :
0. **Ses phrases entières, sans trou** (Yoan, 2026-11-20 : « une phrase tout en haut, ensuite il manque une phrase,
   ensuite le mot en bas » ; une phrase courte réduite à son mot clé au lieu d'être affichée en entier) : l'accroche **commence sur son premier mot** et affiche
   **tout ce qu'il dit** jusqu'à son dernier élément, sans un mot sauté (contrôle `LECTURE`). Une phrase courte (quatre
   mots environ) s'affiche en entier, petits mots compris, avec son « ? » ou son « ! » si elle se dit comme une question
   ou une exclamation. Une affirmation qu'il cite **pour la démonter** (une promesse de pub, une idée reçue, ce que « tout
   le monde dit ») prend « ? » : le spectateur lit le doute avant qu'il l'explique. Une phrase longue se coupe en éléments qui se suivent (une ligne chacun), jamais en mots-clés.
   L'accroche part dès qu'il dit un mot qu'elle n'affiche pas : ses sous-titres reprennent là (plus de minimum de 4 s).
0 bis. **La forme de ses premières phrases** (« Comment penser chaque moment », point 1). Deux exemples parallèles qui servent
   le même propos (« X en A. Y en B. ») : l'accroche est une **substitution** (`type: substitution`) : le premier exemple
   en entier (son mot fort, puis son pavé), puis le second qui prend la place du premier, élément par élément, sur sa voix
   (`remplace`), dézoom gardé. Chaque exemple est sa phrase courte en entier. Un remplacement net, pas un empilement : on doit sentir deux cas de la même absurdité. Une
   question puis sa réponse : `question-coupee`. Une opposition : les deux côtés, le second qui l'emporte.
1. **L'effet voulu chez le spectateur** (`effet`) : `surprise` (une idée reçue qui tombe), `tension` (un problème qu'il
   vit), `curiosite` (une question dont la réponse se fait attendre), `identification` (« c'est moi »). Il se lit dans sa
   première phrase.
2. **Le mot qui porte** : le mot qui fait réagir (un nom, un chiffre, un verbe fort, le contraste), jamais « vraiment »
   ou « en fait ». Il est dit vers 1 à 2 s, sinon prends un autre mot.
3. **Sa taille et sa place** : derrière sa tête en géant (il faut que sa tête laisse la place au-dessus), en haut, ou en
   bas ; à gauche, à droite ou au centre, **du côté de la place libre dans l'image** (regarde l'image de ses premières
   secondes : s'il est décalé d'un côté, le texte va de l'autre).
4. **L'entrée** du mot fort : `apparition` (calme, pour l'identification), `pose` (sèche, pour la surprise,
   la tension). Ce sont des pistes, pas une table. La montée du bas en saccade (`saccade`, 12 images par seconde) : Romain n'en
   veut pas (01/12/2026), jamais de toi-même, ni sur le mot fort ni sur la relance ; seulement s'il la demande.
5. **La relance** vers 2,5 s : la suite de sa phrase qui relance (« du tout », « c'est ce que tu fais après »), sur pavé,
   à l'opposé du mot fort le plus souvent.
6. **Un chiffre qui compte** (`compte_de`) seulement s'il dit un chiffre qui étonne ; **une question coupée**
   (`barre_sur`) seulement s'il pose une question et y répond tout de suite.
7. **En une phrase** (`pourquoi`) : l'effet visé et pourquoi cette disposition. Exemple de forme : « Surprise : RIEN en
   géant derrière lui casse l'idée reçue, la relance en bas à droite enfonce le clou ».

**Jamais la même deux fois de suite** : avant d'écrire l'accroche, lis le registre (`registre-accroches.mjs lire`) ; ne
reprends ni la combinaison (type, place, entrée du mot fort) des deux dernières vidéos, ni leur mot, ni la place de la
dernière. Le script refuse une répétition (`RÉPÉTITION`). À égalité, choisis la disposition qui n'a pas servi depuis le
plus longtemps.

**Elle se lit comme une phrase, jamais comme des mots-clés** (Yoan, 2026-11-20 : « les clients / MEILLEURS RÉSULTATS
/ LONG TERME » se lisait comme une liste). Lue de haut en bas, l'accroche est le début de sa phrase : une phrase de tête
courte (3 mots au moins) qui pose la tension, puis le mot fort qui la termine, puis la relance qui la prolonge, chacun
avec ses mots exacts, sans sauter un seul mot de ce qu'il dit d'un élément au suivant. Exemple de forme : « tu
t'entraînes / CINQ FOIS / par semaine et tu stagnes ? ». Le script le contrôle (`LECTURE`).
**Un titre reformulé** (qui n'est pas ce qu'il dit, pour se lire sans le son) reste possible quand aucune suite de ses
mots ne se lit seule : écris sa raison dans `composition.titre_reformule` ; il ne promet rien qu'il ne dit pas dans la
vidéo. Écris dans l'`intention` la phrase de lui d'où vient l'accroche.
**Rien sur ses yeux ni sa bouche** : un texte devant lui reste au-dessus de sa tête, ou en bas seulement si son visage
laisse la place (le script mesure ses yeux et refuse, `VISAGE`).

- Le dézoom d'ouverture va dans `zooms` : `{ "type": "ouverture", "sur": "<le mot fort>", "echelle": 1.12 }` ; il
  s'arrête net sur le mot fort, et le mot derrière lui dézoome avec la caméra. Aucun autre zoom pendant l'accroche.
- Dessous : **rien**. Tant que l'accroche est à l'écran, son texte remplace les sous-titres (Yoan, 2026-11-20 : « le
  côté caption avec le surlignage blanc sur le hook, il faut vraiment l'enlever »). Le script le marque ; les
  sous-titres reprennent quand elle part.
- Si l'accroche cite une chose concrète qu'on peut voir (un exercice, un geste, un aliment), son plan filmé (ou l'écran
  « B-ROLL ») vient **juste après** elle, sur la phrase qui la cite : l'accroche reste sur lui, et le script l'arrête à
  la coupe où ce plan commence (dès 2,8 s ; le plan prend le relais, il n'y a pas de vide).
- **Jamais** : ouvrir sur un plan filmé en plus sans lui, ouvrir sur un plein écran, une accroche qui annonce autre
  chose que la vidéo, une accroche recopiée d'une autre vidéo.

## Le corps de la vidéo : simple et propre

- **Ses sous-titres** tout le long, propres (orthographe, chiffres en chiffres, ses mots exacts). Rien à styliser de
  plus : c'est la base.
- **Ses plans filmés en plus au bon moment** : chacun sur la phrase qu'il montre (de son premier à son dernier mot),
  jamais un plan qui montre autre chose que ce qu'il dit. **Chaque chose concrète qu'il cite et qu'on peut voir**
  (exercice, geste, aliment, objet, écran, scène de la vie), même pour s'en moquer (« cet exercice miracle qu'on voit
  partout »), se montre : son clip ; sans clip, l'écran « B-ROLL » (`plan-a-filmer`) sur toute la phrase, avec ce qu'il
  faut filmer en une phrase (ce qu'on voit, ce qu'il fait). Ses sous-titres restent dessus. Transition simple : la coupe sèche, ou un flash avec son clic
  quand on change de lieu ou de partie (au plus un par changement de partie). Pas de faisceau, de demi-écran ni d'effet
  autour d'un plan filmé.
- **De bons zooms**, voir « Les zooms » : le **zoom qui suit sa tête** est l'effet par défaut d'une phrase qui compte.
- **Un plein écran qui commence sur lui** (`plein-ecran-visage`) pour **la phrase qu'on doit retenir** : le mot clé en
  grand au-dessus de sa tête sur son image, puis le fond uni (orange ou charbon) qui monte en gardant le mot, puis ce qu'il
  dit ensuite (une à trois choses : ce qu'on gagne, les étapes) qui apparaît chose par chose sur sa voix, chacune avec sa
  petite figure et son mot. Une fois par vidéo, deux au plus. `plein-ecran-fond` (sa phrase sur fond uni, entrée par un
  flash) reste pour une phrase sans mot clé à poser sur lui.
- **Des animations légères, au rythme de la densité** (une toutes les 10 à 15 s, voir « Densité »), chacune tirée d'une
  phrase : une liste qu'il énumère (chaque élément sur son mot), un chiffre ou un temps posé à côté de lui, la
  multitude, une substitution. Pas d'animation pour faire joli, pas de gabarit posé faute d'idée.
- **Laisser respirer** : son visage avec ses seuls sous-titres porte une bonne partie de la vidéo. Lui à l'écran au moins
  60 % du temps (les écrans « B-ROLL » comptent comme des plans filmés).
- **Un changement toutes les 5 à 8 secondes**, et un zoom est un changement ; un temps fort toutes les 10 à 15 s.
- **Un seul accent à la fois** : jamais un zoom pendant un plein écran, jamais deux animations en même temps.

## Dosage (pour un reel de 45 à 60 s)

| Élément | Par défaut |
|---|---|
| Accroche composée + dézoom d'ouverture | 1 |
| Zooms (le zoom qui suit sa tête d'abord, quelques éclairs) | 3 à 6, sur les passages caméra |
| Ses plans filmés en plus | tous ceux qu'il a donnés, chacun sur sa phrase |
| Plein écran qui commence sur lui (la phrase à retenir) | 1, 2 au plus |
| Écran « B-ROLL » (chose concrète citée, sans clip) | un par chose concrète citée et non filmée |
| Multitude (« partout ») | 1 s'il le dit |
| Flash avec clic | à la sortie d'un plein écran, à un changement de lieu |
| Temps forts hors accroche (animations légères, plein écran, multitude, plans filmés) | un toutes les 10 à 15 s : 3 à 5 pour 50 s |
| Sous-titres enrichis, images de réaction, cartes, demi-écran, formats connus | 0 (sur sa demande) |
| Fin (mot en commentaire) | 1 s'il en dit un |

Plus court (20 à 30 s) : divise par deux, garde l'accroche et la fin.

## Plein écran ou caméra

Par défaut, **on reste sur lui**. Le plein écran sert :
1. **La phrase la plus importante de la vidéo** (celle qu'on doit retenir, le renversement, « ce n'est pas le sport,
   c'est ce que tu manges »), **en commençant sur lui** : `plein-ecran-visage` (le mot clé en craie au-dessus de sa tête,
   puis un flash sur tout l'écran sauf les lettres de ce mot (rendu sous lui), puis le fond uni orange ou charbon ; le mot ne bouge pas et reste craie ;
   une à trois choses qu'il dit ensuite, chacune sur son mot avec sa figure, en craie elles aussi ; sortie par un flash et
   un clic, déjà dans l'effet). Le titre se lit au moins 0,8 s sur lui avant le fond ; 5,5 s au plus sans le voir. Sans mot clé
   à poser sur lui : `plein-ecran-fond` en `charbon` ou `orange`, ses mots en grand sur deux lignes, jamais sur sa vidéo
   floutée.
2. **Ce qui ne se comprend pas sans tout l'écran**, s'il l'énumère : une liste de 3 éléments ou plus (`liste`).
- **Entrée** : le plein écran qui commence sur lui n'a pas besoin de flash (le fond qui monte est la transition, avec
  son clic). `plein-ecran-fond` entre par un flash avec son clic, posé sur une coupe (un mot précédé d'un `/` dans le
  texte). **Sortie** : un flash avec son clic sur la coupe qui suit ; là où il n'y a pas de coupe, sèche.
- **Durée** : le temps de sa phrase, 6 s au plus. Deux pleins écrans qui s'enchaînent changent de fond ; jamais trois.
- **Jamais** : un plein écran sur un moment d'émotion ou d'histoire perso (c'est son visage qui porte), pour une action
  ou une scène de la vie (son plan filmé, sinon on reste sur lui), ou pour une idée qui tient en un mot.
- **Demi-écran** : seulement s'il le demande.

## Sur sa demande seulement

Ces effets existent toujours, avec leurs règles (`gestes.md`, le style). Tu ne les proposes plus de toi-même ; s'il les
demande, pour cette vidéo ou pour toutes, tu les fais.

### Sous-titres enrichis (sur sa demande)

Les sous-titres formels sont la base. Sur les mots clés, **ce sont les sous-titres eux-mêmes qui
changent**, à leur place et avec leur comportement (Yoan, 2026-11-11) : le mot arrive sur sa voix,
reste le temps de sa phrase, part avec elle. Ce n'est **pas** un mot posé ailleurs dans l'image (un
mot en grand au-dessus de sa tête pendant que les sous-titres le redisent : rejeté, « c'est nul »).
- **Jamais en double** : un mot affiché en grand n'apparaît pas aussi dans les sous-titres. La phrase
  devient : « pourquoi » en sous-titre normal, puis, quand il est parti, « 12 semaines » en plus gros à
  la même hauteur, souligné à main levée en orange, puis la suite de la phrase reprend en normal.
- **Même ligne, même taille** (Yoan, 2026-11-14) : sur une même ligne, tous les mots ont la même
  taille et la même police. Ce qu'on veut faire ressortir prend **sa propre ligne** ; deux lignes
  peuvent avoir des tailles différentes. Jamais un mot en gros au milieu de mots en petit sur la même
  ligne (« sur le » petit et « long terme » gros : rejeté ; c'est « sur le long terme » tout entier en
  gros).
- **Sur deux étages** quand le groupe est long : « 12 premières » sur une ligne un peu au-dessus des
  sous-titres, « semaines » à la hauteur des sous-titres, plus gros, **souligné à main levée en
  orange**.
- **Une ligne plus grosse** (« sur le long terme » tout entier en gros) : le plus léger, pour les phrases
  moins fortes. Une ligne trop longue pour la largeur en gros se coupe en deux lignes, toutes deux en
  gros (« reprendre les » / « bonnes habitudes »).
- **Jeu de style des sous-titres enrichis** (Yoan, 2026-11-14, règle finale) : le texte en gros est **tout en
  majuscules** (les sous-titres normaux restent en casse normale) ; **plus de 2 mots en gros = deux lignes** de même
  taille (« SUR LE » / « LONG TERME », « REPRENDRE LES » / « BONNES HABITUDES ») ; 2 mots ou moins = une ligne
  (« 12 SEMAINES ») ; « 12 PREMIÈRES » / « SEMAINES » garde ses deux étages (haut un peu plus petit). Chaque ligne
  arrive d'un bloc sur son premier mot (« coup de poing ») : l'intention dit les lignes, le mot souligné et
  l'**importance** de chaque ligne (fort, moyen ou secondaire) ; le monteur en tire la taille, entre 1 et 1,2 fois les
  sous-titres, jamais plus (« ça doit juste ressortir un peu »). Pas de taille en pixels dans le plan.
- **Le soulignage à main levée orange** sous le mot qui porte le sens : la marque de ces moments.
- **Chiffres toujours en chiffres** (« 12 », « 3 mois », « 10 pas »), dans les sous-titres comme
  partout : jamais « douze » écrit en lettres. Le plan le rappelle dans `notes` et met les chiffres
  dans `sous_titres.vocabulaire`.
- 1 à 3 mots courts en grand ; un mot trop long pour la largeur se met sur deux étages.
- Le mot affiché en grand reste au moins 0,5 s (il part avec sa phrase, ou à la coupe suivante).
- Demandé par un geste `sur-mesure` (format dans `format.md`) dont l'`intention` dit : les mots en
  normal et en grand, l'étage de chacun, le mot souligné, et « remplace les sous-titres de ces mots,
  même place, même comportement ».
- L'ancien « mot fort » (`mots_forts`, au-dessus de la ligne) n'existe plus : il doublait les
  sous-titres, et l'écart de taille était trop grand (Romain, 2026-11-13).
- Le grand est dans la police des sous-titres (la police unique de la vidéo), à leur place.

### Animations qui illustrent une idée (sur sa demande)

Par défaut, une chose concrète se montre par **son plan filmé** s'il en a un ; sans plan, par l'écran « B-ROLL » (voir
« Le corps de la vidéo ») ; une idée abstraite par les formes de « Comment penser chaque moment ». Ce qui suit vaut quand
il demande une animation de plus.

Quand une phrase raconte une idée qu'on peut **voir** (Yoan, 2026-11-11, 2026-11-12 et 2026-11-13),
on la montre plutôt que d'écrire ses mots en grand. **Pas de B-roll généré par IA de toi-même** (Romain ne
les aime pas du tout, 2026-11-13 ; s'il en demande un expressément, oui, jamais son visage). Dans cet ordre de préférence :

1. **Un B-roll filmé par Romain** : un de ses clips, tourné pour le brief de cette vidéo ou tiré de
   ceux qu'il a déjà. C'est le plus fort, parce que c'est lui. Exemple : « au début tu dois y
   penser… à force de répéter… à chaque fois » → son plan où il hésite devant son frigo, puis son
   plan où il prépare son repas sans réfléchir. Avec le brief de tournage, chaque clip a déjà sa
   phrase ; sans brief, tu choisis d'après ce que montrent ses vignettes. Le clip couvre **le
   passage qu'il joue** (de son premier à son dernier mot), pas une seconde de plus ; un clip qui ne
   montre pas ce qu'il dit ne se pose pas.
2. **Une idée abstraite : une animation plein écran minimaliste** (fond charbon ou orange).
   Sa phrase **en texte qui arrive comme les sous-titres** (chaque morceau sur sa voix, il reste) mais
   **mis en forme comme un titre**, jamais de simples sous-titres posés sur un plein écran (Yoan,
   2026-11-12) : capitales sur les mots qui portent le sens, des tailles qui varient **d'une ligne à
   l'autre, jamais dans une même ligne** (Yoan, 2026-11-14), une seule police (celle des sous-titres),
   soulignage à main levée orange sur le mot clé, et le **comportement de
   sous-titres** (chaque mot arrive sur sa voix, peut rester, tous repartent ensemble sur la voix). En haut ;
   au milieu, **une ou deux formes simples et nettes** qui jouent l'idée, avec ses mots dessus ; la
   suite de la phrase en texte en dessous. Pas de personnages, pas de décor (Yoan, 2026-11-12 : le
   dessin animé fait « encore plus cheap »). Exemple : « Tu comprends aussi ce qui marche pour toi.
   Tu trouves une nouvelle façon de manger, de t'entraîner qui colle à ta vie et ton entourage… » →
   en haut « TU COMPRENDS AUSSI » sur sa ligne, puis « CE QUI MARCHE » plus grand sur la sienne, puis
   « POUR TOI » sur la sienne (jamais « pour toi » en petit au bout de la ligne de « CE QUI MARCHE »), qui restent ; en dessous, une brique « une façon de manger et de t'entraîner » qui
   s'emboîte parfaitement dans une brique « ta vie » sur « colle à ta vie » ; puis, en dessous, la
   suite de la phrase en texte.
3. **Une chose qui existe, reproduite à l'identique** (voir « Les formats connus ») : sur la caméra,
   derrière sa tête ou à côté de lui. Exemple : « 12 semaines, ça paraît long » → **l'appli
   Calendrier d'Apple**, vue mois, à l'identique de la vraie (police, couleurs, mise en page), posée
   proprement comme un écran, jamais un objet accroché dans le vide ; la date dans 12 semaines
   s'entoure toute seule à main levée, et l'image de réaction pop à ce moment-là, à côté.
4. **Une animation d'objets sur la caméra** : en dernier, quand rien au-dessus ne marche.

**Une scène de vie qu'il n'a pas filmée** (quelqu'un qui hésite dans sa cuisine, qui marche, qui se
lève) : ni animation, ni B-roll généré. L'écran « B-ROLL » prend la phrase (ce qu'il faut filmer), et tu le notes dans
ton compte rendu comme « à filmer » (ce que le plan montrera, sur quelle phrase).

Les effets qui ont marché :
- « on voit ce chiffre partout » → la multitude, devenue un geste de la bibliothèque (`partout`, par défaut dès qu'il
  dit qu'une chose se voit ou se dit partout) : le mot ou le chiffre reste fixe, surligné, pendant que des captures
  d'articles sur téléphone changent autour en coupes sèches, environ 1 à 2 s, puis flash de sortie.
  Référence : https://www.youtube.com/shorts/STHOVgEWqf8 (les 2 premières secondes).
- « ce lundi, tu as un objectif ? » → un calendrier, la date qui ressort, « un objectif ? »
  dessous, puis le mot qui pousse à agir (« vas-y ») surligné en orange.

Règles pour les animations (sur la caméra ou plein écran) :
- **Qualité** (retours de Yoan, 2026-11-12 : « ça fait cheap ») : ce qui existe est reproduit à
  l'identique (une appli, un écran, un objet du quotidien) ; ce qu'on invente est **minimaliste** :
  du texte qui se comporte comme les sous-titres et une ou deux formes nettes aux couleurs de
  Romain, qui portent ses mots. Jamais de personnages dessinés (dessin animé, bonshommes bâtons),
  de fausse 3D (pièces de puzzle en relief), de pictos de base, de décor, d'objet suspendu dans le
  vide. Écris dans l'`intention` l'original exact, ou les textes, leurs places et ce que font les
  formes.
- **Les marques à main levée** (cercle autour d'une date, cases cochées, soulignage) se tracent
  **toutes seules**, comme dessinées à la main : jamais un stylo, un feutre ou une main qui les
  dessine à l'écran.
- L'animation **suit sa voix** : chaque étape arrive sur le mot qui la dit, et elle dure le passage
  (jusqu'au mot dit dans le plan), 8 s au plus.
- Les sous-titres **restent** en bas, sauf pour les mots que l'animation affiche elle-même : ceux-là
  ne sont pas redits.
- Un chiffre dans le texte d'un élément est lu comme un chiffre affiché : pour une étape sans texte,
  écris « étape sans texte : … » sans numéro.
- Les chiffres qui font partie d'un objet réel (les numéros des jours d'un calendrier) sont permis
  s'ils restent petits et ne disent rien qu'il ne dit pas : pas de mois, pas d'année, pas de date
  lisible comme une information.
- Décrite dans l'`intention` : où (sur la caméra : à côté de lui, quel côté, ou derrière sa tête ;
  ou plein écran et son fond), ce qu'on voit, étape par étape, chaque étape sur son mot.

### Images de réaction (mèmes) (sur sa demande)

Une image connue, posée sur la caméra une à deux secondes, sur une question ou une réaction : elle
dit tout de suite ce que la personne pense et relance l'attention (règle de Yoan, 2026-11-11).
- Exemple : sur « tu te demandes pourquoi douze semaines », le mème de Mr Bean qui attend à côté de
  sa montre dans un champ, l'air de se demander pourquoi.
- **Quand** : une question qu'il pose au spectateur, un étonnement, une idée reçue qu'il démonte, une
  exagération. Jamais sur un moment sérieux ou personnel, jamais pour se moquer de quelqu'un.
- **Lequel** : un mème très connu (reconnu en une demi-seconde par presque tout le monde), qui colle à
  l'émotion exacte. Nomme-le précisément dans le plan, avec les mots à chercher pour le trouver
  (« mr bean waiting meme »). C'est **toi** qui le télécharges, au moment de l'animation
  (on ne le demande pas à Romain). Format : `format.md`.
- **Quand exactement** : il **pop pile sur le mot** qui déclenche la réaction (« pourquoi »), jamais
  avant, avec le **son « Vine boom »** (impact grave qui résonne ; référence de Yoan :
  https://www.youtube.com/shorts/9rR97fbJpeA). « Pop » veut dire : apparaît d'un coup à sa taille,
  pile sur l'image du mot ; pas de rebond ni de grossissement. Il part à la fin de la phrase.
- **Où** : en haut à droite (ou du côté libre si une animation occupe la droite), au-dessus de sa tête, aussi gros que la place le permet (viser 40 % de
  la largeur) sans toucher son visage ; réduis-le s'il le faut. Avec une animation sur la
  caméra (le calendrier des 12 semaines), il pop à côté d'elle, au moment où elle montre ce qui
  fait réagir (la date entourée), même son.
- 1 ou 2 par vidéo au plus : au-delà, ça devient une vidéo de mèmes.

### Formats connus : à l'identique (sur sa demande)

Quand la vidéo parle d'une chose qui existe (une recherche Google, un commentaire Instagram, un DM,
un classement type tier list, une note de téléphone, une appli comme le Calendrier d'Apple, un
site, une étiquette de produit, un objet du quotidien),
on la **reproduit à l'identique** : vraie mise en page, vraie police, vraies couleurs, mêmes icônes.
Pas une copie « aux couleurs de Romain » : une fausse barre Google à sa manière fait amateur. Ses
couleurs ne servent qu'à ce qu'on invente. Dans l'`intention`, écris ce qu'on doit reconnaître au
premier coup d'œil (« la vraie page de recherche Google sur téléphone »). S'imprégner de l'original
avant de le refaire, c'est le travail de l'étape animations ; le plan, lui, nomme l'original exact.

## Une vidéo d'origine : s'en inspirer, jamais la recopier

Un contenu peut venir d'une vidéo qui a marché chez un autre compte : son head of content en a gardé la mécanique
(structure, procédés, format) et l'a écrit dans `reference.md`, à côté du script, avec une lecture de son montage et
ses images. Le script de Romain suit déjà cette mécanique ; le montage doit la rendre visible, parce que c'est elle
que le spectateur doit suivre.
- **Ce que tu prends** : une idée de mise en scène qui sert la mécanique, pas la décoration de l'autre vidéo. Ce qui
  se compare se voit comparé (côte à côte, ou à la même place l'un après l'autre, avec un repère qui dit qui est
  qui) ; ce qui a un nom porte son nom à l'écran quand il revient ; ce qui se classe ou se compte se remplit sous
  ses yeux au fil de sa voix ; ce qui évolue par étapes montre l'étape où on en est. Une seule idée qui porte toute
  la vidéo vaut mieux que trois reprises éparses.
- **Comment** : composée avec ta signature (accroche, sous-titres, Romain à l'image, densité) et dans ce que le style
  permet, sur ses mots à lui. Une mise en scène qui serait « sur sa demande » (carte, demi-écran, format connu) est
  permise ici sans qu'il la demande quand elle porte la mécanique reprise : une seule, son lien écrit dans
  `intention`. Ce qu'aucune brique ne sait faire : au plus proche avec ce qui existe, et une ligne dans
  `demandes-pour-yoan.md`.
- **Ce que tu ne prends jamais** : la disposition exacte, les couleurs, la police, les textes ou les images de
  l'autre vidéo. Quelqu'un qui a vu les deux doit reconnaître le principe, jamais le montage.
- Pas de `reference.md` : rien de tout ça, le plan suit ses règles habituelles.

## Montrer plutôt que dire

- Quand il raconte une scène de sa vie ou de celle du spectateur (hésiter, cuisiner, s'entraîner,
  se lever) : **son clip qui la joue** ; sans clip, l'écran « B-ROLL » sur la phrase, et tu le notes « à filmer ».
- Quand il parle d'un exercice, même pour le critiquer : **sa démo** (un de ses clips), annotée si un muscle ou un angle
  compte (annotation sur sa demande) ; sans clip, l'écran « B-ROLL » (« toi qui fais <l'exercice>, <comment> »). Pas
  d'animation qui dessine un exercice.
- Quand il parle d'un repas : ses plats en photo s'il en a donné (carte nutrition sur sa demande), jamais des plats génériques.
- Quand il énumère (3 éléments ou plus) : la liste, chaque élément sur son mot.
- Schéma, comparaison, cartes : sur sa demande.
- Jamais un texte qui dit ce qu'une image devrait montrer.

## Le rythme des coupes

- **Serré** (par défaut) : sans blancs, sans hésitations, sans reprises.
- **Très serré** : liste de conseils, réponse rapide, beaucoup d'énergie.
- **Normal** : histoire perso, moment d'émotion, coup de gueule où les silences comptent. Une coupe
  trop brute au milieu d'une émotion casse la confiance.
- Quel que soit le rythme, les coupes gardent les mots entiers, les négations, les nuances, les
  chiffres et les étapes du raisonnement, et garde la meilleure prise de chaque phrase.

## Les zooms

Un bon zoom est souvent tout l'effet qu'il faut (Romain, 2026-11-20).
- **Le zoom qui suit sa tête** (`suivi`) : l'image se resserre doucement (110 %) puis le cadre suit sa tête jusqu'à la
  coupe, comme un caméraman qui le suit. C'est le zoom par défaut : une phrase qui compte, une confidence, le moment où
  il parle directement à la personne, une explication un peu longue qu'il faut relancer.
- **Éclair** : sur le mot qui claque (chiffre, verdict), jamais sur le premier mot après une pause (il se lirait comme
  un saut sur la coupe ; prends un mot plus loin dans la phrase). `"suivre": true` lui ajoute le suivi de sa tête.
- **Rapprochement** : le même resserrement que le suivi, sans suivre sa tête (quand il ne bouge pas).
- **Dézoom d'ouverture** : voir l'accroche. Aucun autre zoom pendant l'accroche.
- Un zoom tient jusqu'à la coupe suivante : compte-le comme un accent jusqu'à cette coupe. Jamais pendant un plein
  écran, une carte ou un plan filmé en plus ; jamais deux phrases de suite ; alterne le suivi et l'éclair.

## La fin

La fin suit ce qu'il dit dans la vidéo : tu la lis dans la transcription.
- **Il ne demande pas de commenter un mot** (fin en message privé, fin d'encouragement) : aucun
  geste de fin. Un zoom ou un sous-titre enrichi sur sa dernière phrase utile suffit. Ne jamais
  inventer un mot en commentaire.
- **Elle finit sur lui**, toujours : voir « Lui à l'image ».
- **Il dit « commente MOT »** : l'élément arrive sur le mot, avec le geste « champ Instagram » (le
  mot se tape) ou « mot derrière lui ». Le mot affiché est exactement celui qu'il dit.
- Pas de fin qui traîne : la vidéo s'arrête après son dernier mot.

## Ce qu'on ne fait jamais

- Afficher un mot avant qu'il le dise. Afficher un chiffre qu'il ne dit pas, un classement qu'il n'a
  pas donné, un nom d'exercice qui n'est pas le sien.
- Inventer quelque chose sur lui ou ses clients (résultats, avant-après).
- Des effets « pour faire joli » : pop, rebond, texte qui tourne, emojis animés, fond qui bouge.
- Un plein écran de mots sur sa vidéo floutée pour le message principal (fond uni à la place).
- Un mot affiché en grand et redit dans les sous-titres (doublon).
- Un mot posé en grand au-dessus de sa tête pour illustrer une phrase (son clip ou une animation à la place). Seule
  exception : le mot clé qui ouvre le plein écran qui commence sur lui, puisque le fond arrive dessous.
- Un plein écran pour une action ou une scène de la vie (son clip, sinon l'écran « B-ROLL »).
- Escamoter un plan filmé qui manque (rester sur lui alors qu'il cite une chose qu'on peut voir) : l'écran « B-ROLL »
  à la place, pour que le manque se voie.
- Des sous-titres sous un texte qui dit déjà ses mots (accroche, plein écran, multitude).
- Des pictos de base, de la fausse 3D, des personnages dessinés (dessin animé, bonshommes bâtons), un
  objet suspendu dans le vide (le vrai à l'identique, ou une animation minimaliste à la place).
- Un stylo, un feutre ou une main qui dessine une marque à l'écran (la marque se trace seule).
- Un B-roll généré par IA qu'il n'a pas demandé (Romain n'en veut pas) ; un clip qui ne montre pas ce
  qu'il dit.
- Un chiffre écrit en lettres.
- Un demi-écran par réflexe, un plein écran par réflexe, une animation là où un zoom ou ses sous-titres suffisent.
- Une accroche reprise telle quelle d'une autre vidéo (même disposition, même mot).
- Une copie de format connu aux couleurs de Romain.
- Couvrir son visage avec du texte.
