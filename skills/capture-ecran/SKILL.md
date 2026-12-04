---
name: capture-ecran
description: >-
  Brique du monteur. Prend soi-même les captures d'écran qu'il demande : une appli de son Mac (Claude, Notes...),
  un site où il est connecté (ChatGPT dans son Chrome), une page publique (un tarif, un site, un article), puis les
  recadre et floute ce qui est privé. Utiliser sur « prends un screen de... », « va sur mon ordi et capture... »,
  « montre la vraie interface », ou dès qu'un plan montre une interface qui existe (jamais redessinée). Jamais pour
  regarder Instagram (un compte, ses posts, ses carrousels, ses reels) : le head of content les récupère par l'étude.
---

# Captures d'écran

`C` = `$SK/capture-ecran/scripts/capture.mjs`. Les fichiers vont dans `<nom>-montage/captures/` (le brut), et l'image
recadrée qu'on affiche dans `<nom>-montage/animations/images/`.

**Jamais pour regarder Instagram** : ni un compte, ni ses posts, ni ses carrousels, ni ses reels, même s'il
demande de « les regarder » ou de « les comparer ». Le head of content les récupère sans toucher à son écran
(`etudier.py demander <compte> --carrousels`, ou `--lien <lien>` pour un post précis), puis lit les images lui-même.
Ouvrir Instagram dans son Chrome bloque son Mac pendant de longues minutes. Une capture d'Instagram ne se prend que
pour la poser dans un montage, quand il demande ce plan-là.

## Choisir
1. **Une page publique** (pas besoin d'être connecté) : `node "$C" page <adresse> <sortie.png>`. Invisible, ne demande
   rien. Options : `--selecteur <css>` (un seul élément), `--plein` (toute la page), `--sombre`, `--largeur`, `--hauteur`,
   `--attendre <s>`.
2. **Une appli de son Mac** : `node "$C" appli "Claude" <sortie.png>` (`--titre` pour une fenêtre précise, `--attendre`
   si elle met du temps à s'ouvrir). Si l'appli n'est pas sur son Mac (`APPLI_ABSENTE` : ChatGPT par exemple), prends
   son site.
3. **Un site où il est connecté** : `node "$C" site <adresse> <sortie.png>`. S'ouvre dans son Chrome, avec ses
   connexions, sans onglets ni barre d'adresse. La fenêtre reste ouverte : dis-le-lui en une demi-phrase.

Pour 2 et 3, la fenêtre passe devant quelques secondes puis la sienne revient : préviens-le avant, en une phrase (« je
prends la capture, ton écran va changer deux secondes »). Tu ne cliques pas et tu n'écris rien dans ses applis : si ce
qu'il veut voir n'est pas à l'écran d'accueil, cherche l'adresse directe de la page ; sinon demande-lui d'ouvrir l'appli
au bon endroit, puis prends la capture toi-même.

## Regarder, puis recadrer
1. **Regarde toujours la capture avec Read.** Écran de connexion, message de cookies, page qui charge, fenêtre vide :
   recommence (`--attendre` plus long), ou dis-lui ce qui bloque.
2. `node "$C" recadrer <brut.png> <image.png> x y largeur hauteur` (en pixels du brut, à l'échelle 2) : garde seulement ce
   dont il parle, assez grand pour se lire sur un téléphone. Regarde le résultat.
3. **Rien de privé à l'image** : conversations, noms de clients, adresses mail, colonne des discussions, solde, clés.
   D'abord en recadrant ; ce qui reste dans le cadre : `--flou x,y,l,h` (autant que nécessaire). Dans le doute, floute.
4. Pose-la comme ses images (une animation sur mesure, `fichiers`), avec une flèche ou un cadre s'il veut montrer un point.

Tu ne captures que ce qu'il a demandé ou ce que sa phrase montre, jamais ses messages, ses mails ni ses mots de passe.
Une vraie capture remplace toujours une interface redessinée ; une capture ne se retouche pas pour lui faire dire autre chose.

## Si ça rate
- `ERREUR PERMISSION` : lance une fois `node "$C" demander` et dis-lui, mot pour mot : « Ton Mac me demande l'accord
  pour prendre des captures : Réglages Système, Confidentialité et sécurité, Enregistrement de l'écran, active
  « Captures du studio ». Dis-moi quand c'est fait. » Continue le reste du montage en attendant, puis réessaie.
- `ERREUR FENETRE_CACHEE` : son écran est éteint ou verrouillé, ou la fenêtre est réduite ; réessaie quand il répond.
- `ERREUR ADRESSE`, `PAGE`, `SELECTEUR` : corrige l'adresse ou l'élément.
- N'utilise jamais `screencapture` : il n'a pas l'autorisation et ne rend que le fond d'écran.
