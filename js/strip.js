// Finds the camera's own line of information (date, temperature, model) at the
// bottom of the picture, so a Short can leave it out. Two kinds: a plain dark or
// light band with writing in it, and white writing straight on the picture.
// Tuned on real frames of Browning, Spartan, Spypoint and other trail cams.

const WIDTH = 1280; // pictures are looked at in this width
const FRAMES = 5; // per video; at least half of them must agree
const TALLEST = 0.14; // share of the picture's height that is looked at

const MARGIN_BAND = 0.004; // cut this much above a band...
const MARGIN_LETTERS = 0.01; // ...and above loose letters
const LOGO_WIDTH = 0.027; // of the logo that Browning cameras put above the left end of the band

export const NO_STRIP = { bottom: 0, left: 0 };
export const FIXED_STRIP = { bottom: 0.06, left: 0 }; // for "always cut"

// How much of a video's picture to leave out: { bottom, left }, as fractions.
export async function findStrip(video) {
  const height = Math.round((WIDTH * video.height) / video.width);
  const times = Array.from({ length: FRAMES }, (_, i) => video.firstTimestamp + (video.duration * (i + 0.5)) / FRAMES);
  const rows = Math.ceil(height * TALLEST);
  const canvas = new OffscreenCanvas(WIDTH, rows);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const found = [];
  let looked = 0;
  for await (const frame of video.frames(times, { width: WIDTH, height })) {
    if (!frame) continue;
    looked++;
    context.drawImage(frame.canvas, 0, rows - height);
    const strip = stripIn(luminance(context.getImageData(0, 0, WIDTH, rows).data), WIDTH, rows, height);
    if (strip.bottom) found.push(strip);
  }
  if (!found.length || found.length < looked / 2) return NO_STRIP;
  return { bottom: Math.max(...found.map((s) => s.bottom)), left: Math.max(...found.map((s) => s.left)) };
}

// gray: luminance of the bottom `rows` rows of a picture `height` rows tall.
export function stripIn(gray, width, rows, height) {
  const band = bandHeight(gray, width, rows, height);
  if (band) return { bottom: band / height + MARGIN_BAND, left: hasLogo(gray, width, rows, band) ? LOGO_WIDTH : 0 };
  const letters = lettersHeight(gray, width, rows, height);
  return letters ? { bottom: letters / height + MARGIN_LETTERS, left: 0 } : NO_STRIP;
}

// Rows of a band in one plain dark or light colour, with a sharp upper edge and
// writing in it (without writing it is just a dark corner of the scene).
function bandHeight(gray, width, rows, height) {
  const base = median(gray.subarray((rows - 4) * width));
  if (base >= 60 && base <= 195) return 0;
  const plain = (row) => share(gray, row * width, (row + 1) * width, (v) => Math.abs(v - base) <= 14);
  let band = 0;
  while (band < 0.11 * height && plain(rows - 1 - band) >= 0.5) band++;
  if (band < 0.02 * height || band > 0.095 * height) return 0;
  let above = 0;
  for (let k = 3; k < 9; k++) above += plain(rows - band - k) / 6;
  if (above > 0.35) return 0;
  return share(gray, (rows - band) * width, rows * width, (v) => Math.abs(v - base) > 90) >= 0.005 ? band : 0;
}

// Whether the band goes on upwards in the left corner, as a box with a logo.
function hasLogo(gray, width, rows, band) {
  const base = median(gray.subarray((rows - 4) * width));
  const box = Math.round(0.016 * width);
  let boxed = 0;
  for (let row = rows - band - Math.round(band / 2); row < rows - band; row++) {
    if (share(gray, row * width, row * width + box, (v) => Math.abs(v - base) <= 14 || Math.abs(v - base) > 90) >= 0.8) boxed++;
  }
  return boxed >= 0.8 * Math.round(band / 2);
}

// Distance from the bottom to the top of a line of white letters. Every row of
// such a line has many thin bright strokes; the rows above and below have few.
const STROKE = 6; // a stroke is darker again within this many pixels on both sides
const STROKES_MORE = 22; // than in the rows around; scenery alone reached 19
function lettersHeight(gray, width, rows, height) {
  const strokes = new Float32Array(rows);
  for (let row = 0; row < rows; row++) {
    for (let i = row * width + STROKE; i < (row + 1) * width - STROKE; i++) {
      if (gray[i] >= 190 && gray[i] - gray[i - STROKE] >= 30 && gray[i] - gray[i + STROKE] >= 30) strokes[row]++;
    }
  }
  const mean = (from, to) => {
    const part = strokes.subarray(Math.max(0, from), Math.max(0, to));
    return part.length ? part.reduce((a, b) => a + b, 0) / part.length : 0;
  };
  let best = STROKES_MORE, top = 0;
  for (let tall = Math.round(0.012 * height); tall <= Math.round(0.03 * height); tall++) {
    for (let row = 8; row + tall <= rows; row++) {
      const least = Math.min(...strokes.subarray(row + 1, row + tall - 1));
      const more = least - Math.max(mean(row - 8, row - 1), mean(row + tall + 1, row + tall + 9));
      if (more > best) { best = more; top = rows - row; }
    }
  }
  return top;
}

function luminance(rgba) {
  const gray = new Float32Array(rgba.length / 4);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  return gray;
}

function share(values, from, to, test) {
  let count = 0;
  for (let i = from; i < to; i++) if (test(values[i])) count++;
  return count / (to - from);
}

function median(values) {
  return Float32Array.from(values).sort()[values.length >> 1];
}
