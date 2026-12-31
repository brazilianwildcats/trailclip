# TrailClip

**<https://brazilianwildcats.github.io/trailclip/>**

Drop in wildlife-camera footage and get back one video for Shorts and Reels, with
only the parts that have animals in them and the picture following the animal.
It is upright (9:16) unless you pick 4:5, 3:4, square or the original shape.

Modified version of [Trailcut](https://github.com/jonasvh24/trailcut), started on
2026-12-30 from commit `62a7c68`.

Everything runs in the browser tab. Footage is never uploaded, and the
original files are not changed.

The page is in English, Portuguese, German, Spanish and French. It opens in the
browser's language, or in the one last picked at the top of the page.

## How it works

1. Every video is sampled four times a second.
2. A cheap motion check decides where to look closely.
3. [MegaDetector v6](https://github.com/microsoft/CameraTraps) (the standard
   camera-trap model: animal / person / vehicle) checks those frames. It also
   looks every two seconds regardless of motion, and keeps looking for a while
   after a sighting, so an animal standing still is not lost.
4. A sighting whose box had motion inside it in the last 3 s needs only a weak
   score (blurred, distant animals score low); one where nothing moved needs a
   strong score, because stumps and branch stubs look like animals for minutes.
5. Sightings become time ranges, padded (2 s before, 3 s after by default)
   and merged when less than 4 s apart.
6. In each range the boxes that add up best as one animal are picked, and the
   cropped picture follows them like a slowly panned camera: it rests while the
   animal only shifts about. The camera's date and temperature bar is found
   in each video and left out: a plain band with writing, or white letters
   straight on the picture. Otherwise the full height is used.
7. The sound of each video is made louder where it is quiet: one fixed gain of up
   to 35 dB, aiming at -30 LUFS, with a low cut at 50 Hz and a limiter at
   -1.5 dBFS. No compression, and loud videos are not turned down.
8. A small draft is made, with up to 10 s of room around every range. On the page
   the beginning and end of each clip can be moved within that room, and a text
   can be written in one of six fonts. At the top or bottom it stays clear of what
   Shorts and Reels lay over a video on a phone, by the measures that
   [YouTube](https://support.google.com/google-ads/answer/9128498) and
   [Meta](https://www.facebook.com/business/ads-guide/update/image/instagram-reels)
   publish for ads; it can also be dragged anywhere.
9. The file is made from the original footage when it is downloaded, joined in
   file-name order: 1080x1920, 1080x1350, 1080x1440 or 1080x1080. "Original
   shape" crops nothing.

People and vehicles are dropped unless "Also keep people and vehicles" is ticked.

## Limits

- **Formats:** MP4, MOV, WebM, MKV with H.264 / H.265 / VP9 / AV1 (what the
  browser decodes), plus trail-cam AVI with Motion-JPEG video and PCM or IMA
  ADPCM sound (read by the program itself). AVI with other video, such as H.264,
  is skipped with a message; convert those to MP4 first.
- **Date and temperature bar:** white letters over a very bright picture (water,
  sky) can be missed, and so can a bar at the top. For letters at the bottom,
  choose "Always cut off the bottom of the picture".
- **Browser:** a current Chrome, Edge or Safari. Without WebGPU, detection
  falls back to WebAssembly: same accuracy, several times slower.
- **Size:** the finished video is built in memory, so very long results
  (well over an hour of kept footage) can run out of memory.
- **Accuracy:** defaults were tuned on a handful of public clips. Raise the
  sensitivity if animals are missed, lower it if empty clips get through.

## Development

No build step. Any static file server works:

```sh
npm install
npm run serve         # http://127.0.0.1:8770
npm test              # everything that does not need a browser
npm run test:browser  # end to end in Chrome; needs clips in tests/footage/
```

`tools/export_model.py` rebuilds the ONNX model from the published weights.

| Path | What |
| --- | --- |
| `js/app.js` | page logic |
| `js/scan.js`, `js/motion.js`, `js/detector.js` | finding the animals |
| `js/segments.js` | sightings to time ranges |
| `js/follow.js` | which animal to follow, and the camera path |
| `js/strip.js` | the camera's date and temperature bar |
| `js/loudness.js` | making quiet sound louder |
| `js/editor.js`, `js/trim.js`, `js/caption.js` | watching, trimming and writing on the video |
| `js/safezone.js` | the part of a picture that Shorts and Reels leave free |
| `js/cutter.js` | opening files, cutting and joining |
| `js/avi.js` | Motion-JPEG AVI reader |
| `js/texts.js`, `js/i18n.js` | the texts in every language, and picking one |
| `fonts/` | the six fonts for the text, each with its licence |
| `model/` | MegaDetector v6 (YOLOv10-c), ONNX |
| `vendor/` | [Mediabunny](https://mediabunny.dev) (MPL-2.0) |

## Credits and licence

- Based on [Trailcut](https://github.com/jonasvh24/trailcut) by jonasvh24, AGPL-3.0.
- MegaDetector v6 by Microsoft AI for Good Lab. The YOLOv10-based weights are
  AGPL-3.0, which is why this repository is AGPL-3.0 too.
- ONNX Runtime Web (MIT), loaded from jsDelivr.
- Montserrat, Anton, Bebas Neue, Merriweather, Lobster and Caveat (SIL Open Font
  License 1.1), from [Fontsource](https://fontsource.org).
