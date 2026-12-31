# TrailClip

[English](README.md) | [Português](README.pt.md) | [Deutsch](README.de.md) | [Español](README.es.md) | **Français**

**<https://brazilianwildcats.github.io/trailclip/>**

Déposez les vidéos de votre piège photographique et recevez une seule vidéo pour Shorts et
Reels, avec uniquement les passages où l'on voit des animaux et une image qui suit l'animal.
Elle est verticale (9:16), sauf si vous choisissez 4:5, 3:4, carré ou le format d'origine.

Version modifiée de [Trailcut](https://github.com/jonasvh24/trailcut), commencée le 30/12/2026
à partir du commit `62a7c68`.

Tout fonctionne dans l'onglet du navigateur. Les vidéos ne sont jamais envoyées sur internet et
les fichiers d'origine ne sont pas modifiés.

La page existe en anglais, portugais, allemand, espagnol et français. Elle s'ouvre dans la
langue du navigateur, ou dans la dernière que vous avez choisie en haut de la page.

## Ce que le navigateur télécharge

Rien n'est installé. La page charge ces fichiers comme elle charge une image, et tout fonctionne
dans cet onglet du navigateur :

| Quoi | Pour quoi faire | Quand | Taille |
| --- | --- | --- | --- |
| La page | les boutons, la coupe et l'assemblage de la vidéo | à l'ouverture | 0,3 Mo |
| MegaDetector v6 | l'IA qui trouve les animaux | la première fois que vous traitez des vidéos | 9,7 Mo (9 672 754 octets) |
| ONNX Runtime Web | le moteur qui fait tourner les deux IA | en même temps que MegaDetector | 4,7 Mo compressé, 26,8 Mo une fois ouvert |
| RTMPose pour les animaux | l'IA qui trouve la tête | la première fois qu'un animal occupe plus de 40 % de la largeur de l'image | 13,8 Mo (13 755 438 octets) |

Cela fait 14,7 Mo, ou 28,5 Mo dès qu'un grand animal apparaît. Le navigateur garde les fichiers :
cela n'arrive donc que la première fois. Ils sont téléchargés à nouveau si le cache du navigateur
est vidé, et cela peut aussi arriver après une mise à jour de la page.

Le moteur vient du serveur public jsDelivr, et tout le reste de GitHub Pages. Les vidéos ne vont
nulle part : elles sont lues, coupées et assemblées sur votre propre ordinateur.

## Pourquoi deux IA

Chacune fait une partie du travail dont l'autre est incapable :

- **MegaDetector trouve l'animal.** Il regarde l'image entière et trace un cadre autour de chaque
  animal, personne ou véhicule. C'est ce qui décide des passages à garder et de l'endroit où se
  place l'image. Il ne dit pas où est la tête.
- **RTMPose trouve la tête.** Il ne reçoit que l'intérieur de ce cadre et repère les yeux et le
  nez. Il ne sait pas chercher des animaux dans une vidéo : il part du principe qu'il en a déjà un
  devant lui.

Une image verticale ne montre qu'un tiers de la largeur d'une vidéo ordinaire. Un petit animal y
tient en entier, et MegaDetector suffit. D'un grand animal, seule une partie y tient et, avec le
cadre seul, l'image pouvait s'arrêter au milieu du corps. RTMPose n'est donc chargé et utilisé
que pour les grands animaux, et jamais avec « Comme l'original, sans suivre l'animal ». S'il ne
peut pas être chargé, la vidéo est faite quand même, et l'image se règle sur la direction dans
laquelle l'animal marche.

Sur 247 images avec un grand animal, tirées de vraies vidéos de pièges photographiques, la tête
entière était dans l'image verticale 205 fois avec MegaDetector seul et 234 fois avec les deux IA.
Les mêmes images ont servi à régler le programme.

## Comment ça marche

1. Chaque vidéo est examinée quatre fois par seconde.
2. Une vérification rapide du mouvement décide où regarder de plus près.
3. [MegaDetector v6](https://github.com/microsoft/CameraTraps) (le modèle de référence pour les
   pièges photographiques : animal, personne ou véhicule) analyse ces images. Il regarde aussi
   toutes les deux secondes, même sans mouvement, et continue un moment après avoir trouvé un
   animal, pour ne pas perdre celui qui reste immobile.
4. S'il y a eu du mouvement dans le cadre au cours des 3 dernières secondes, une note faible suffit
   (les animaux flous et lointains ont une note faible). Là où rien n'a bougé, elle doit être
   élevée, car les souches et les bouts de branches ressemblent à des animaux pendant des minutes.
5. Ces repérages deviennent des passages, avec une marge (1 s avant et 2 s après par défaut), et
   sont réunis quand moins de 4 s les séparent.
6. Dans chaque passage, on retient les cadres qui forment le mieux un seul et même animal, et
   l'image recadrée les suit comme une caméra que l'on tourne lentement : elle se repose tant que
   l'animal bouge à peine. D'un grand animal, c'est la tête qui reste dans l'image :
   [RTMPose](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose) pour les animaux
   cherche les yeux et le nez et, tant qu'on ne les voit pas, la caméra se règle sur le côté vers
   lequel l'animal marche. La barre de date et de température est cherchée dans chaque vidéo et
   laissée de côté, qu'il s'agisse d'une bande unie avec du texte ou de lettres blanches posées sur
   l'image. Sinon, toute la hauteur est utilisée.
7. Le son de chaque vidéo est augmenté quand il est faible : un gain fixe de 35 dB au plus, visant
   -30 LUFS, avec un coupe-bas à 50 Hz et un limiteur à -1,5 dBFS. Il n'y a pas de compression, et
   le son des vidéos fortes n'est pas baissé.
8. Un petit brouillon est préparé, avec jusqu'à 10 s de marge autour de chaque passage. Sur la page,
   vous pouvez déplacer le début et la fin de chaque passage dans cette marge et écrire deux textes,
   chacun dans l'une des six polices. En haut ou en bas, ils restent à l'écart de ce que Shorts et
   Reels affichent par-dessus une vidéo ordinaire sur un téléphone allongé, selon des mesures
   [prises dans les applications](https://merginit.com/tools/safe-zone-checker) en novembre 2026.
   YouTube et Meta ne publient ces chiffres que pour les publicités, qui couvrent davantage le bas.
   Si vous ne publiez que sur l'un des deux, vous pouvez l'indiquer et ses mesures sont utilisées.
   Chaque texte peut aussi être déplacé où vous voulez. Le nom de la chaîne ou du profil se place
   en haut à gauche de cette zone libre, sous la forme « @nom », sur un fond arrondi en deux
   couleurs de votre choix.
9. Le fichier est fait à partir des vidéos d'origine au moment du téléchargement, assemblées dans
   l'ordre des noms de fichiers : 1080x1920, 1080x1350, 1080x1440 ou 1080x1080. « Comme l'original,
   sans suivre l'animal » ne recadre rien. Dans la dernière demi-seconde, l'image s'assombrit et
   le son baisse jusqu'au silence.

Les personnes et les véhicules sont écartés, sauf si « Garder aussi les personnes et les
véhicules » est coché.

## Limites

- **Formats :** MP4, MOV, WebM et MKV en H.264, H.265, VP9 ou AV1 (ce que le navigateur sait
  lire), ainsi que l'AVI des pièges photographiques avec vidéo Motion-JPEG et son PCM ou IMA ADPCM
  (lu par le programme lui-même). Un AVI avec une autre vidéo, comme H.264, est ignoré avec un
  message ; convertissez-le d'abord en MP4.
- **Barre de date et de température :** des lettres blanches sur une image très claire (eau, ciel)
  peuvent passer inaperçues, tout comme une barre en haut. Pour des lettres en bas, choisissez
  « Toujours couper le bas ».
- **Navigateur :** Chrome, Edge ou Safari à jour. Sans WebGPU, la recherche passe par WebAssembly :
  aussi précise, mais plusieurs fois plus lente.
- **Taille :** la vidéo finale est construite en mémoire ; des résultats très longs (bien plus d'une
  heure conservée) peuvent donc la saturer.
- **Précision :** les réglages de départ ont été mis au point sur quelques vidéos publiques.
  Augmentez la sensibilité s'il manque des animaux, baissez-la si des passages vides sont gardés.

## Développement

Aucune étape de compilation. N'importe quel serveur de fichiers convient :

```sh
npm install
npm run serve         # http://127.0.0.1:8770
npm test              # tout ce qui n'a pas besoin d'un navigateur
npm run test:browser  # du début à la fin dans Chrome ; il faut des vidéos dans tests/footage/
```

Après une modification dans `js/`, `vendor/` ou `style.css`, lancez `node tools/version.mjs` : il met
une nouvelle version sur les adresses d'`index.html`, pour qu'aucun navigateur ne mélange anciens et
nouveaux fichiers. Un test échoue en cas d'oubli.

`tools/export_model.py` refait le fichier ONNX de MegaDetector à partir des poids publiés, et
`tools/shrink_model.py` tire le petit fichier de RTMPose de celui qui est publié.

| Chemin | Contenu |
| --- | --- |
| `js/app.js`, `js/thumbs.js` | fonctionnement de la page et vignettes des vidéos choisies |
| `js/scan.js`, `js/motion.js`, `js/detector.js` | trouver les animaux |
| `js/head.js` | où se trouve la tête d'un grand animal |
| `js/segments.js` | des repérages aux passages |
| `js/follow.js` | quel animal suivre et le trajet de la caméra |
| `js/strip.js` | la barre de date et de température |
| `js/loudness.js` | augmenter un son faible |
| `js/editor.js`, `js/trim.js`, `js/caption.js` | regarder, ajuster et écrire sur la vidéo |
| `js/safezone.js` | la partie de l'image que Shorts et Reels laissent libre |
| `js/cutter.js` | ouvrir les fichiers, couper et assembler |
| `js/avi.js` | lecteur d'AVI Motion-JPEG |
| `js/texts.js`, `js/i18n.js` | les textes dans chaque langue et le choix de la langue |
| `fonts/` | les six polices du texte, chacune avec sa licence |
| `model/` | MegaDetector v6 (YOLOv10-c) et RTMPose-m pour les animaux, en ONNX |
| `vendor/` | [Mediabunny](https://mediabunny.dev) (MPL-2.0) |

## Crédits et licence

- D'après [Trailcut](https://github.com/jonasvh24/trailcut) de jonasvh24, AGPL-3.0.
- MegaDetector v6 du Microsoft AI for Good Lab. Les poids fondés sur YOLOv10 sont sous AGPL-3.0, et
  c'est pourquoi ce dépôt l'est aussi.
- RTMPose-m pour les animaux d'OpenMMLab, Apache 2.0 (`model/LICENSE-rtmpose.txt`), entraîné avec
  [AP-10K](https://github.com/AlexTheBad/AP-10K) (CC BY 4.0). Modifié ici :
  `tools/shrink_model.py` enregistre les poids en 8 bits, 13,8 Mo au lieu de 54,5 Mo.
- ONNX Runtime Web (MIT), chargé depuis jsDelivr.
- Montserrat, Anton, Bebas Neue, Merriweather, Lobster et Caveat (SIL Open Font License 1.1), de
  [Fontsource](https://fontsource.org).
