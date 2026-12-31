# TrailClip

[English](README.md) | [Português](README.pt.md) | **Deutsch** | [Español](README.es.md) | [Français](README.fr.md)

**<https://brazilianwildcats.github.io/trailclip/>**

Zieh die Videos deiner Wildkamera hinein und du bekommst ein einziges Video für Shorts und
Reels, nur mit den Stellen, an denen Tiere zu sehen sind, und mit einem Bild, das dem Tier
folgt. Es ist hochkant (9:16), außer du wählst 4:5, 3:4, quadratisch oder das Originalformat.

Geänderte Version von [Trailcut](https://github.com/jonasvh24/trailcut), begonnen am
30.12.2026 auf Grundlage des Commits `62a7c68`.

Alles läuft im Browser-Tab. Die Videos werden nie hochgeladen, und die Originaldateien
bleiben unverändert.

Die Seite gibt es auf Englisch, Portugiesisch, Deutsch, Spanisch und Französisch. Sie öffnet
sich in der Sprache des Browsers oder in der, die du oben auf der Seite zuletzt gewählt hast.

## Was der Browser herunterlädt

Es wird nichts installiert. Die Seite lädt diese Dateien so, wie sie auch ein Bild lädt, und
alles läuft in diesem einen Browser-Tab:

| Was | Wofür | Wann | Größe |
| --- | --- | --- | --- |
| Die Seite | die Bedienung sowie das Schneiden und Zusammenfügen | beim Öffnen | 0,3 MB |
| MegaDetector v6 | die KI, die die Tiere findet | wenn du zum ersten Mal Videos verarbeitest | 9,7 MB (9.672.754 Bytes) |
| ONNX Runtime Web | der Motor, mit dem beide KIs laufen | zusammen mit MegaDetector | 4,7 MB komprimiert, 26,8 MB entpackt |
| RTMPose für Tiere | die KI, die den Kopf findet | wenn zum ersten Mal ein Tier mehr als 40 % der Bildbreite einnimmt | 13,8 MB (13.755.438 Bytes) |

Das sind 14,7 MB oder 28,5 MB, sobald ein großes Tier vorkommt. Der Browser behält die
Dateien, also passiert das nur beim ersten Mal. Sie werden erneut geladen, wenn der Cache des
Browsers geleert wird, und das kann auch nach einem Update der Seite vorkommen.

Der Motor kommt vom öffentlichen Server jsDelivr, alles andere von GitHub Pages. Die Videos
gehen nirgendwohin: Sie werden auf deinem eigenen Computer gelesen, geschnitten und
zusammengefügt.

## Warum zwei KIs

Jede erledigt einen Teil der Arbeit, den die andere nicht kann:

- **MegaDetector findet das Tier.** Er sieht sich das ganze Bild an und zeichnet einen Rahmen
  um jedes Tier, jeden Menschen und jedes Fahrzeug. Danach richtet sich, welche Stellen des
  Videos bleiben und wohin der Ausschnitt wandert. Wo der Kopf ist, sagt er nicht.
- **RTMPose findet den Kopf.** Es bekommt nur das, was in diesem Rahmen liegt, und markiert
  Augen und Nase. Es kann in einem Video keine Tiere suchen: Es geht davon aus, dass schon
  eines vor ihm steht.

Ein hochkantes Bild zeigt nur ein Drittel der Breite eines normalen Videos. Ein kleines Tier
passt ganz hinein, und MegaDetector genügt. Von einem großen passt nur ein Teil hinein, und
mit dem Rahmen allein konnte das Bild mitten auf dem Körper landen. Deshalb wird RTMPose nur
bei großen Tieren geladen und benutzt, und nie bei "Wie das Original, folgt dem Tier nicht".
Lässt es sich nicht laden, entsteht das Video trotzdem, und das Bild richtet sich nach der
Richtung, in die das Tier läuft.

In 247 Einzelbildern mit einem großen Tier aus echten Wildkamera-Videos war der ganze Kopf im
hochkanten Bild 205-mal nur mit MegaDetector zu sehen und 234-mal mit beiden KIs. Mit
denselben Bildern wurde das Programm auch eingestellt.

## So funktioniert es

1. Jedes Video wird viermal pro Sekunde geprüft.
2. Eine schnelle Bewegungsprüfung entscheidet, wo genauer hingesehen wird.
3. [MegaDetector v6](https://github.com/microsoft/CameraTraps) (das Standardmodell für
   Wildkameras: Tier, Mensch oder Fahrzeug) untersucht diese Bilder. Er sieht auch ohne
   Bewegung alle zwei Sekunden nach und bleibt nach einem Fund noch eine Weile dabei, damit ein
   still stehendes Tier nicht verloren geht.
4. Gab es in den letzten 3 s Bewegung im Rahmen, genügt eine niedrige Bewertung (unscharfe,
   weit entfernte Tiere werden niedrig bewertet). Wo sich nichts bewegt hat, muss sie hoch sein,
   denn Baumstümpfe und Aststummel sehen minutenlang wie Tiere aus.
5. Aus den Funden werden Abschnitte mit etwas Zugabe (normalerweise 1 s davor und 2 s danach).
   Liegen weniger als 4 s dazwischen, werden sie verbunden.
6. In jedem Abschnitt werden die Rahmen gewählt, die zusammen am besten ein einziges Tier
   ergeben. Der Ausschnitt folgt ihnen wie eine langsam geschwenkte Kamera: Er ruht, solange
   sich das Tier nur ein wenig bewegt. Bei einem großen Tier bleibt der Kopf im Bild:
   [RTMPose](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose) für Tiere sucht
   Augen und Nase, und solange sie nicht zu sehen sind, richtet sich die Kamera nach der Seite,
   zu der das Tier läuft. Die Leiste mit Datum und Temperatur wird in jedem Video gesucht und
   weggelassen, ob als einfarbiger Streifen mit Schrift oder als weiße Schrift direkt im Bild.
   Sonst wird die volle Höhe genutzt.
7. Der Ton jedes Videos wird lauter gemacht, wenn er leise ist: eine feste Verstärkung von
   höchstens 35 dB mit dem Ziel -30 LUFS, ein Tiefenfilter bei 50 Hz und ein Limiter bei
   -1,5 dBFS. Es gibt keine Kompression, und laute Videos werden nicht leiser gemacht.
8. Zuerst entsteht ein kleiner Entwurf mit bis zu 10 s Spielraum um jeden Abschnitt. Auf der
   Seite kannst du Anfang und Ende jedes Abschnitts in diesem Spielraum verschieben und zwei
   Texte schreiben, jeden in einer von sechs Schriften. Oben oder unten bleiben sie frei von
   dem, was Shorts und Reels auf einem hohen Handy über ein normales Video legen, so wie es im
   November 2026 [in den Apps gemessen](https://merginit.com/tools/safe-zone-checker) wurde.
   YouTube und Meta veröffentlichen solche Zahlen nur für Werbung, die unten mehr verdeckt. Wer
   nur auf einer der beiden Plattformen veröffentlicht, kann das angeben und bekommt deren Maße.
   Jeder Text lässt sich auch frei verschieben. Der Name des Kanals oder Profils steht oben
   links in diesem freien Bereich, als "@Name" auf einem abgerundeten Hintergrund in zwei Farben
   nach Wahl.
9. Die fertige Datei entsteht beim Herunterladen aus den Originalvideos, in der Reihenfolge der
   Dateinamen: 1080x1920, 1080x1350, 1080x1440 oder 1080x1080. "Wie das Original, folgt dem Tier
   nicht" schneidet am Bild nichts ab. In der letzten halben Sekunde wird das Bild dunkel und
   der Ton leise.

Menschen und Fahrzeuge fallen weg, außer "Auch Menschen und Fahrzeuge behalten" ist angekreuzt.

## Grenzen

- **Formate:** MP4, MOV, WebM und MKV mit H.264, H.265, VP9 oder AV1 (was der Browser abspielen
  kann), dazu AVI von Wildkameras mit Motion-JPEG-Video und PCM- oder IMA-ADPCM-Ton (liest das
  Programm selbst). AVI mit anderem Video, etwa H.264, wird mit einem Hinweis übersprungen;
  wandle es vorher in MP4 um.
- **Leiste mit Datum und Temperatur:** Weiße Schrift auf sehr hellem Bild (Wasser, Himmel) kann
  übersehen werden, eine Leiste am oberen Rand auch. Bei Schrift am unteren Rand wähle "Immer
  unten abschneiden".
- **Browser:** ein aktueller Chrome, Edge oder Safari. Ohne WebGPU läuft die Suche mit
  WebAssembly: genauso treffsicher, aber um ein Mehrfaches langsamer.
- **Größe:** Das fertige Video entsteht im Arbeitsspeicher. Bei sehr langen Ergebnissen (weit
  über eine Stunde behaltenes Material) kann er voll werden.
- **Genauigkeit:** Die Voreinstellungen wurden mit einigen öffentlichen Videos abgestimmt. Erhöhe
  die Empfindlichkeit, wenn Tiere fehlen, und senke sie, wenn leere Stellen durchkommen.

## Entwicklung

Es gibt keinen Build-Schritt. Jeder einfache Dateiserver genügt:

```sh
npm install
npm run serve         # http://127.0.0.1:8770
npm test              # alles, was keinen Browser braucht
npm run test:browser  # von Anfang bis Ende in Chrome; braucht Videos in tests/footage/
```

Nach einer Änderung in `js/`, `vendor/` oder `style.css` führe `node tools/version.mjs` aus: Es
setzt eine neue Version an die Adressen in `index.html`, damit kein Browser alte und neue Dateien
mischt. Ein Test schlägt fehl, wenn das vergessen wurde.

`tools/export_model.py` erstellt die ONNX-Datei von MegaDetector neu aus den veröffentlichten
Gewichten, und `tools/shrink_model.py` macht aus der veröffentlichten RTMPose-Datei die kleine.

| Pfad | Inhalt |
| --- | --- |
| `js/app.js`, `js/thumbs.js` | Ablauf der Seite und Vorschaubilder der gewählten Videos |
| `js/scan.js`, `js/motion.js`, `js/detector.js` | die Tiere finden |
| `js/head.js` | wo der Kopf eines großen Tieres ist |
| `js/segments.js` | von den Funden zu den Abschnitten |
| `js/follow.js` | welchem Tier gefolgt wird und der Weg der Kamera |
| `js/strip.js` | die Leiste mit Datum und Temperatur |
| `js/loudness.js` | leisen Ton lauter machen |
| `js/editor.js`, `js/trim.js`, `js/caption.js` | ansehen, zuschneiden und auf das Video schreiben |
| `js/safezone.js` | der Teil des Bildes, den Shorts und Reels frei lassen |
| `js/cutter.js` | Dateien öffnen, schneiden und zusammenfügen |
| `js/avi.js` | Leser für AVI mit Motion-JPEG |
| `js/texts.js`, `js/i18n.js` | die Texte in jeder Sprache und die Wahl der Sprache |
| `fonts/` | die sechs Schriften für den Text, jede mit ihrer Lizenz |
| `model/` | MegaDetector v6 (YOLOv10-c) und RTMPose-m für Tiere, als ONNX |
| `vendor/` | [Mediabunny](https://mediabunny.dev) (MPL-2.0) |

## Quellen und Lizenz

- Beruht auf [Trailcut](https://github.com/jonasvh24/trailcut) von jonasvh24, AGPL-3.0.
- MegaDetector v6 vom Microsoft AI for Good Lab. Die Gewichte auf Grundlage von YOLOv10 stehen
  unter AGPL-3.0, deshalb gilt sie auch für dieses Repository.
- RTMPose-m für Tiere von OpenMMLab, Apache 2.0 (`model/LICENSE-rtmpose.txt`), trainiert mit
  [AP-10K](https://github.com/AlexTheBad/AP-10K) (CC BY 4.0). Hier geändert:
  `tools/shrink_model.py` speichert die Gewichte in 8 Bit, 13,8 MB statt 54,5 MB.
- ONNX Runtime Web (MIT), geladen von jsDelivr.
- Montserrat, Anton, Bebas Neue, Merriweather, Lobster und Caveat (SIL Open Font License 1.1) von
  [Fontsource](https://fontsource.org).
