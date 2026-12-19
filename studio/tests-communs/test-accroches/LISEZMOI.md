# Fixtures du test d'accroches (lot 0, 19/12/2026)

Mêmes fichiers dans les deux dépôts : `outils/tests/fixtures/test-accroches/` (head of content de Yoan) et
`studio/tests-communs/test-accroches/` (dépôt commun). Contrat : `projets/perso/studio-yoan/rapports/test-accroches-contrat.md`.
Un lot qui doit changer une fixture le dit dans son compte rendu ; la session principale la change dans les deux dépôts.
Tout est synthétique : aucune donnée réelle, aucun appel Zernio.

## Conventions communes
- Parties : `a1` à `a5` = l'accroche de la version `v1` à `v5` (pas le numéro de l'accroche proposée : `v2` dit l'accroche 3
  dans le brief face), `corps`, `fin-essai`, `fin-normale`. Ordre de tournage : `a1`, `corps`, `a2` à `a5`, fin essai, fin normale.
- `versions-brief.json` (écrit par le serveur à côté du rush) = la clé `versions` de `brief.py lire`, seule (fichiers
  `versions-brief-*.json`).

## Brief (lot A en sortie, B, C, D en entrée)
- `script-versions-face.md` : reel face caméra, 5 versions, levier `accroche dite`. Slug `ton-tableur-te-fait-perdre-des-clients`,
  `etat.json` : `format: reel`, `genre: face-camera`.
- `script-versions-plans-texte.md` : plans avec texte à l'écran, 3 versions, levier `plan et texte d'ouverture`, débuts
  `plan 1`, `plan 4`, `plan 5`. Slug `il-y-a-deux-types-de-coachs`, `genre: plans-texte`.
- `script-sans-versions.md` : le même reel face caméra sans section (fin normale en dernière ligne du texte complet).
- `script-versions-fausses.md` : un cas par `BLOQUE` de `versions.py verifier` (contrat 2.2). Chaque cas commence par la ligne
  `=== CAS <CODE> : <ce qui est faux> ===` suivie du `script.md` complet ; un seul défaut par cas (le reste = le brief face).
  Codes : MOINS_DE_3, FAMILLES, V1_TEXTE, FIN_MANQUANTE, DEBUTS_PAREILS, LEGENDES_PAREILLES, MOT_DANS_ESSAI.
- `script-versions-fausses-face-plus.md` (lot A) : même forme, sur le brief face : LEVIER (deux cas), NUMEROS, TROP,
  ACCROCHE (numéro inconnu, numéro en double), DEBUT, LEGENDE_MANQUANTE, MOT_DANS_ESSAI (un lien), FIN_DANS_TEXTE,
  FIN_ESSAI (pas d'« abonne-toi »), VOUVOIEMENT (fin normale en « Commentez ... vous », accroche en « Arrêtez ... vos »).
- `script-versions-fausses-plans-texte.md` (lot A) : même forme, sur le brief en plans avec texte (`genre:
  plans-texte`) : POURQUOI, LEVIER (« accroche dite » sans parole), ACCROCHE (« plan seul » avec des accroches
  différentes), DEBUT (plan inconnu), DEBUTS_PAREILS (même plan), TEXTE_MANQUANT.
- Codes sans fixture de texte (tirés de l'état) : SANS_VERSIONS (pas de section), REEL_NORMAL (`etat.json`
  `test_accroches: "non"`), FORMAT (pas un reel), TIRET_LONG.
- `brief-lire-face.json`, `brief-lire-plans-texte.json` : la sortie attendue de `brief.py lire <slug>` sur ces briefs (sortie
  actuelle de l'outil + la clé `versions`). `empreinte` = sha256 du `script.md` à l'octet près (le fichier tel quel, dans un
  dossier `contenus/<slug>/` avec l'`etat.json` ci-dessus). `corps_debut` = les 12 premiers mots (coupés aux espaces,
  ponctuation gardée) du texte complet sans sa première ligne non vide.
- `versions-brief-face.json`, `versions-brief-plans-texte.json` : la clé `versions` seule.

## Prises tournées (lots B et C)
- `words-rush-5.json`, `words-rush-3.json`, `words-rush-reprises.json` : transcriptions horodatées au format `words.json`
  (`{language, text, words: [{text, start, end, logprob}]}`), du brief face. Un « Bon, c'est parti. » avant, un « Voilà. »
  après. `-3` : a4 et a5 jamais dites. `-reprises` : a2 dite deux fois en entier (la 2e gagne), a3 faux départ puis complète,
  a4 complète puis faux départ (la complète gagne : la dernière COMPLÈTE).
- `versions-tournees-5.json`, `-3`, `-reprises` : le fichier attendu (contrat 2.4). `debut` = début du premier mot,
  `fin` = fin du dernier mot (secondes de la source). Comparer `trouvee`, `debut`, `fin` à 0,05 s près ; `score` n'est pas
  comparé (1.0 ici pour une partie dite telle quelle ; attendu >= 0,8). `fichier`, `le` : propres à chaque test.

## Le maître synthétique (lots B et C)
- `fabriquer-maitre.sh <sortie vide>` (2 s) : `<sortie>/ton-tableur-te-fait-perdre-des-clients/face/` avec `rush.mov`
  (1080 x 1920, 30 i/s, 1277 images ; fond d'une couleur par partie, mire qui bouge, bip par partie), `versions-brief.json`,
  et le maître `rush-montage/` (info, words, edl en 9 segments dont le corps en 2, filtre.txt au format de `couper.mjs`,
  words.cut, calques.json + 2 calques HTML, zooms.json, sons.json avec musique). Plus `<sortie>/versions-apres-reperer.json`.
- `maitre-versions-apres-reperer.json` : ce que `versions.py reperer` doit écrire (`parties` : `images` [début, fin) du maître
  coupé, 988 images en tout ; `mots` [premier, dernier] inclus dans words.cut.json). Sans `empreinte` (calculée par
  versions.py, non comparée). `_source` et `_images_total` : hors contrat, pour vérifier les rendus.
- Corrigé à la fusion (19/12) pour que le maître se rende pour de vrai : le zoom d'ouverture de l'accroche 2 est un
  `rapprochement` (un éclair au premier mot d'une partie tombe sur une coupe, la brique zooms le refuse), et les deux calques
  HTML portent `data-composition-id`, `data-width`, `data-height`, `data-start` et `data-duration` (HyperFrames).

## États de la fabrication (lot C en entrée, sortie de `versions.py etat --format json` du lot B)
- `versions-etat-compose.json`, `-fabrication-2-sur-6.json`, `-tout-fait.json`, `-v3-perimee.json` : versions.json + `a_jour`
  dans chaque version. Empreintes factices mais cohérentes (une partie changée change ses versions). `fabrication` vaut
  `null` quand aucune file ne tourne. Vidéos : `versions/vK/rush-vK.mp4`, `n1` : `../rush-monte.mp4` (relatives au maître).

## Le test (lot D, et C pour les étapes)
- `essais-programme.json`, `-en-test-3-sur-5`, `-releves-complets`, `-verdict-net`, `-verdict-faible`,
  `-verdict-critere-manquant`, `-partiel`, `-annule`, `-normale-programmee` : le fichier `publications/essais/<slug>.json`
  à chaque statut (contrat 2.9). Ids de posts `6c00...01` à `6c00...05`. Les verdicts suivent la règle de la section 1
  (calculés par une implémentation de référence) : comparer `gagnante`, `net`, `critere`, `classement`, `manques` ;
  `phrase` est indicative. `manques` = les critères sautés pour tous (ici `["reste"]` : la V2 n'a pas de `reelsSkipRate`).
  `partiel` : 3 programmés, 2 refusés par Zernio (`statut: "failed"`, `zernio_post: null`, `erreur`).
- `analytics-essais.json`, `analytics-essais-sans-reste.json` : réponses de `GET /v1/analytics?postId=<id>`, une par id de
  post (relevés du verdict net, et du critère manquant). Enveloppe supposée identique aux posts de `GET /v1/analytics`
  (`_id`, `publishedAt`, `platformPostUrl`, `analytics`) : à vérifier sur un vrai essai au lot TA.
