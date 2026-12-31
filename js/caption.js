// The text on the video. The page and the finished file are drawn by the same
// code at the same size, so that what is seen is what is downloaded.

import { safeArea } from "./safezone.js";

// The files are in fonts/, named in style.css. scale: makes them look equally large.
export const FONTS = {
  montserrat: { family: "Montserrat", weight: 800, scale: 0.95 },
  anton: { family: "Anton", weight: 400, scale: 1.05 },
  bebas: { family: "Bebas Neue", weight: 400, scale: 1.25 },
  merriweather: { family: "Merriweather", weight: 800, scale: 0.95 },
  lobster: { family: "Lobster", weight: 400, scale: 1.15 },
  caveat: { family: "Caveat", weight: 700, scale: 1.35 },
};
const FALLBACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; // for letters a font lacks
const WIDEST = 0.9; // of the picture's width
const SMALLEST = 0.02; // of the picture's shorter side
const LINE = 1.2; // line height, in letter sizes
const OUTLINE = 0.16; // likewise
const MARGIN = 0.1; // around the letters, likewise

export const cssFont = (font, pixels) => `${FONTS[font].weight} ${pixels}px "${FONTS[font].family}", ${FALLBACK}`;

// Words, parts of words up to a hyphen, and the spaces between them.
const pieces = (words) => words.match(/-*[^\s-]+-*|-+|\s+/g) ?? [];

// Breaks text into lines. fits(line) tells whether a line is short enough.
export function wrap(text, fits) {
  const lines = [];
  for (const paragraph of text.trim().split("\n")) {
    let line = "", gap = "";
    for (const piece of pieces(paragraph.trim())) {
      if (!piece.trim()) {
        gap = " ";
        continue;
      }
      const longer = line ? line + gap + piece : piece;
      gap = "";
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      // A word wider than the picture is broken wherever it has to be.
      for (const letter of piece) {
        if (line && !fits(line + letter)) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

// The centre of something `length` long that is wanted at `at`, kept inside `room`.
export function inside(at, length, room) {
  return length >= room ? room / 2 : Math.max(length / 2, Math.min(room - length / 2, at));
}

// place: "top" or "bottom" of the part that Shorts and Reels leave free, or
// "free", which is x, y: centre of the text, as fractions of the picture. size:
// of its shorter side; letters get smaller where the text would not fit.
// Returns where the text is, { x, y, width, height } as fractions, or null if
// there is none.
export function drawCaption(context, { text, font = "montserrat", size, place = "free", x = 0.5, y = 0.5 }) {
  if (!text.trim()) return null;
  const { width, height } = context.canvas, shorter = Math.min(width, height);
  const area = place === "free" ? null : safeArea({ width, height });
  // The text is centred on the picture, so both sides give way equally.
  const widest = area ? 2 * Math.min(0.5 - area.left, area.right - 0.5) * width : WIDEST * width;
  const tallest = area ? (area.bottom - area.top) * height : height;

  context.save();
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  // Some letters reach out over their own width, such as an "f" written by hand.
  const lengthOf = (line) => {
    const { width, actualBoundingBoxLeft, actualBoundingBoxRight } = context.measureText(line);
    return Math.max(width, 2 * actualBoundingBoxLeft, 2 * actualBoundingBoxRight);
  };
  let letter = size * FONTS[font].scale * shorter, lines, above, boxWidth, boxHeight;
  for (;; letter *= 0.95) {
    context.font = cssFont(font, letter);
    const fits = (line) => lengthOf(line) + 2 * MARGIN * letter <= widest;
    lines = wrap(text, fits);
    // The first line has room for any accent, so that it stays put while one types.
    above = Math.max(...["Å", lines[0]].map((line) => context.measureText(line).actualBoundingBoxAscent));
    const below = Math.max(...["Çgj", lines.at(-1)].map((line) => context.measureText(line).actualBoundingBoxDescent));
    boxWidth = Math.max(...lines.map(lengthOf)) + 2 * MARGIN * letter;
    boxHeight = above + (lines.length - 1) * LINE * letter + below + 2 * MARGIN * letter;
    if (letter <= SMALLEST * shorter || (boxHeight <= tallest && pieces(text).every(fits))) break;
  }
  const across = area ? width / 2 : inside(x * width, boxWidth, width);
  const middle = place === "top" ? area.top * height + boxHeight / 2
    : place === "bottom" ? area.bottom * height - boxHeight / 2
    : inside(y * height, boxHeight, height);
  const first = middle - boxHeight / 2 + MARGIN * letter + above;
  const each = (draw) => lines.forEach((line, i) => draw(line, across, first + i * LINE * letter));

  // White with a dark outline and a soft shadow reads on snow and at night.
  context.lineJoin = "round";
  context.lineWidth = OUTLINE * letter;
  context.strokeStyle = "rgba(0, 0, 0, 0.85)";
  context.shadowColor = "rgba(0, 0, 0, 0.6)";
  context.shadowBlur = 0.2 * letter;
  each((line, at, top) => context.strokeText(line, at, top));
  context.shadowColor = "transparent";
  context.fillStyle = "#fff";
  each((line, at, top) => context.fillText(line, at, top));
  context.restore();
  return { x: across / width, y: middle / height, width: boxWidth / width, height: boxHeight / height };
}
