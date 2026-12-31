# TrailClip

[English](README.md) | [Português](README.pt.md) | [Deutsch](README.de.md) | **Español** | [Français](README.fr.md)

**<https://brazilianwildcats.github.io/trailclip/>**

Suelta los videos de tu cámara trampa y recibe un solo video para Shorts y Reels, solo con
las partes en las que aparecen animales y con la imagen siguiendo al animal. Sale en
vertical (9:16), a menos que elijas 4:5, 3:4, cuadrado o el formato original.

Versión modificada de [Trailcut](https://github.com/jonasvh24/trailcut), iniciada el
30/12/2026 a partir del commit `62a7c68`.

Todo funciona en la pestaña del navegador. Los videos nunca se suben a internet y los
archivos originales no se modifican.

La página está en inglés, portugués, alemán, español y francés. Se abre en el idioma del
navegador o en el último que elegiste en la parte de arriba de la página.

## Qué descarga el navegador

No se instala nada. La página carga estos archivos igual que carga una imagen, y todo
funciona dentro de esa pestaña del navegador:

| Qué | Para qué | Cuándo | Tamaño |
| --- | --- | --- | --- |
| La página | los botones, y cortar y unir el video | al abrirla | 0,3 MB |
| MegaDetector v6 | la IA que encuentra los animales | la primera vez que procesas videos | 9,7 MB (9.672.754 bytes) |
| ONNX Runtime Web | el motor con el que funcionan las dos IA | junto con MegaDetector | 4,7 MB comprimido, 26,8 MB ya abierto |
| RTMPose para animales | la IA que encuentra la cabeza | la primera vez que un animal ocupa más del 40% del ancho de la imagen | 13,8 MB (13.755.438 bytes) |

Son 14,7 MB, o 28,5 MB cuando aparece un animal grande. El navegador guarda los archivos,
así que esto solo pasa la primera vez. Se descargan de nuevo si se borra la caché del
navegador, y también puede pasar después de una actualización de la página.

El motor viene del servidor público jsDelivr y lo demás, de GitHub Pages. Los videos no van a
ninguna parte: se leen, se cortan y se unen en tu propia computadora.

## Por qué dos IA

Cada una hace una parte del trabajo que la otra no puede hacer:

- **MegaDetector encuentra al animal.** Mira el cuadro entero y dibuja un recuadro
  alrededor de cada animal, persona o vehículo. Eso decide qué partes del video se
  conservan y hacia dónde va la imagen. No dice dónde está la cabeza.
- **RTMPose encuentra la cabeza.** Recibe solo lo que hay dentro de ese recuadro y marca los
  ojos y la nariz. No puede buscar animales en un video: da por hecho que ya tiene uno
  delante.

La imagen vertical muestra solo un tercio del ancho de un video común. Un animal pequeño cabe
entero y MegaDetector es suficiente. De uno grande solo cabe una parte y, con el recuadro
solo, la imagen podía quedarse en la mitad del cuerpo. Por eso RTMPose solo se carga y se usa
con animales grandes, y nunca con "Como el original, sin seguir al animal". Si no se puede
cargar, el video se hace igual y la imagen se guía por la dirección en la que camina el
animal.

En 247 cuadros con un animal grande, sacados de videos reales de cámaras trampa, la cabeza
entera apareció en la imagen vertical en 205 solo con MegaDetector y en 234 con las dos IA.
Los mismos cuadros sirvieron para ajustar el programa.

## Cómo funciona

1. Cada video se examina cuatro veces por segundo.
2. Una revisión rápida del movimiento decide dónde mirar con más atención.
3. [MegaDetector v6](https://github.com/microsoft/CameraTraps) (el modelo más usado con
   cámaras trampa: animal, persona o vehículo) analiza esos cuadros. También mira cada dos
   segundos aunque no haya movimiento, y sigue mirando un rato después de encontrar un animal,
   para no perder al que se queda quieto.
4. Cuando hubo movimiento dentro del recuadro en los últimos 3 s, basta una puntuación baja
   (los animales borrosos y lejanos tienen puntuación baja). Donde nada se movió, tiene que
   ser alta, porque los tocones y las puntas de ramas parecen animales durante minutos.
5. Los hallazgos se convierten en tramos, con un margen (1 s antes y 2 s después, si no lo
   cambias), y se unen cuando hay menos de 4 s entre ellos.
6. En cada tramo se eligen los recuadros que mejor forman un solo animal, y la imagen
   recortada los sigue como una cámara que gira despacio: descansa mientras el animal apenas se
   acomoda. De un animal grande se mantiene la cabeza en la imagen:
   [RTMPose](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose) para animales
   busca los ojos y la nariz y, mientras no se ven, la cámara se guía por el lado hacia el que
   camina el animal. La barra de fecha y temperatura de la cámara se busca en cada video y
   queda fuera: tanto la franja lisa con texto como las letras blancas sobre la imagen. En los
   demás casos se usa toda la altura.
7. El sonido de cada video se sube cuando está bajo: una ganancia fija de hasta 35 dB, con
   objetivo de -30 LUFS, corte de graves en 50 Hz y limitador en -1,5 dBFS. No hay compresión, y
   a los videos fuertes no se les baja el volumen.
8. Se hace un borrador pequeño, con hasta 10 s de margen alrededor de cada tramo. En la página
   puedes mover el comienzo y el final de cada tramo dentro de ese margen y escribir dos
   textos, cada uno en una de seis fuentes. Arriba o abajo quedan lejos de lo que Shorts y Reels
   ponen encima de un video común en un celular alargado, según las medidas
   [tomadas en las aplicaciones](https://merginit.com/tools/safe-zone-checker) en noviembre de
   2026. YouTube y Meta solo publican esos números para anuncios, que cubren más la parte de
   abajo. Si publicas en uno solo de los dos, puedes indicarlo y se usan sus medidas. Cada texto
   también se puede arrastrar a cualquier lugar. El nombre del canal o perfil va en la esquina
   superior izquierda de esa parte libre, como "@nombre", sobre un fondo redondeado en dos
   colores a tu gusto.
9. El archivo se hace con los videos originales en el momento de descargarlo, unidos en el orden
   de sus nombres: 1080x1920, 1080x1350, 1080x1440 o 1080x1080. "Como el original, sin seguir al
   animal" no recorta nada. En el último medio segundo la imagen se oscurece y el sonido baja
   hasta apagarse.

Las personas y los vehículos se descartan, a menos que esté marcado "Mantener también personas
y vehículos".

## Límites

- **Formatos:** MP4, MOV, WebM y MKV con H.264, H.265, VP9 o AV1 (lo que el navegador pueda
  abrir), además del AVI de cámara trampa con video Motion-JPEG y sonido PCM o IMA ADPCM (lo lee
  el propio programa). Un AVI con otro tipo de video, como H.264, se omite con un aviso;
  conviértelo antes a MP4.
- **Barra de fecha y temperatura:** las letras blancas sobre una imagen muy clara (agua, cielo)
  pueden pasar sin ser detectadas, y también una barra en la parte de arriba. Para letras abajo,
  elige "Cortar siempre la parte de abajo".
- **Navegador:** Chrome, Edge o Safari actualizado. Sin WebGPU, la búsqueda usa WebAssembly:
  acierta igual, pero es varias veces más lenta.
- **Tamaño:** el video final se arma en la memoria, así que los resultados muy largos (bastante
  más de una hora conservada) pueden agotarla.
- **Precisión:** los valores iniciales se ajustaron con unos cuantos videos públicos. Sube la
  sensibilidad si faltan animales y bájala si pasan tramos vacíos.

## Desarrollo

No hay paso de compilación. Sirve cualquier servidor de archivos:

```sh
npm install
npm run serve         # http://127.0.0.1:8770
npm test              # todo lo que no necesita navegador
npm run test:browser  # de principio a fin en Chrome; necesita videos en tests/footage/
```

Después de cambiar algo en `js/`, `vendor/` o `style.css`, ejecuta `node tools/version.mjs`: pone
una versión nueva en las direcciones de `index.html`, para que ningún navegador mezcle archivos
viejos con nuevos. Una prueba falla si se olvida.

`tools/export_model.py` rehace el archivo ONNX de MegaDetector a partir de los pesos publicados,
y `tools/shrink_model.py` hace el archivo pequeño de RTMPose a partir del publicado.

| Ruta | Qué es |
| --- | --- |
| `js/app.js`, `js/thumbs.js` | funcionamiento de la página y miniaturas de los videos elegidos |
| `js/scan.js`, `js/motion.js`, `js/detector.js` | encontrar los animales |
| `js/head.js` | dónde está la cabeza de un animal grande |
| `js/segments.js` | de los hallazgos a los tramos |
| `js/follow.js` | a qué animal seguir y el recorrido de la cámara |
| `js/strip.js` | la barra de fecha y temperatura de la cámara |
| `js/loudness.js` | subir el sonido bajo |
| `js/editor.js`, `js/trim.js`, `js/caption.js` | ver, ajustar y escribir sobre el video |
| `js/safezone.js` | la parte de la imagen que Shorts y Reels dejan libre |
| `js/cutter.js` | abrir los archivos, cortar y unir |
| `js/avi.js` | lector de AVI Motion-JPEG |
| `js/texts.js`, `js/i18n.js` | los textos en cada idioma y la elección del idioma |
| `fonts/` | las seis fuentes del texto, cada una con su licencia |
| `model/` | MegaDetector v6 (YOLOv10-c) y RTMPose-m para animales, en ONNX |
| `vendor/` | [Mediabunny](https://mediabunny.dev) (MPL-2.0) |

## Créditos y licencia

- Basado en [Trailcut](https://github.com/jonasvh24/trailcut), de jonasvh24, AGPL-3.0.
- MegaDetector v6, de Microsoft AI for Good Lab. Los pesos basados en YOLOv10 son AGPL-3.0, y por
  eso este repositorio también es AGPL-3.0.
- RTMPose-m para animales, de OpenMMLab, Apache 2.0 (`model/LICENSE-rtmpose.txt`), entrenado con
  [AP-10K](https://github.com/AlexTheBad/AP-10K) (CC BY 4.0). Modificado aquí:
  `tools/shrink_model.py` guarda los pesos en 8 bits, con 13,8 MB en vez de 54,5 MB.
- ONNX Runtime Web (MIT), cargado desde jsDelivr.
- Montserrat, Anton, Bebas Neue, Merriweather, Lobster y Caveat (SIL Open Font License 1.1), de
  [Fontsource](https://fontsource.org).
