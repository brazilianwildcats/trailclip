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
const GAP = 0.02; // between two texts, of the picture's height
const TAG_GAP = 0.004; // below the name in the corner; letters have some room above them already
// The name in the corner: letter size, of the picture's shorter side; height of
// what is behind it and room at both ends, in letter sizes.
const TAG = { font: "montserrat", size: 0.046, height: 1.8, ends: 0.65 };
const LONGEST_NAME = 30; // letters, on Instagram and YouTube alike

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
// of its shorter side; letters get smaller where the text would not fit. area,
// tallest: the free part and how much of its height may be used. Returns where the text is, { x, y, width, height } as fractions, or null if
// there is none.
export function drawCaption(context, { text, font = "montserrat", size, place = "free", x = 0.5, y = 0.5, area = safeArea(context.canvas), tallest = area.bottom - area.top }) {
  if (!text.trim()) return null;
  const { width, height } = context.canvas, shorter = Math.min(width, height);
  const free = place === "free";
  // The text is centred on the picture, so both sides give way equally: more so
  // beside the buttons, which a long text at the top may reach down to.
  let beside = place === "bottom";
  const highest = free ? height : tallest * height;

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
    const right = beside ? area.buttons.left : area.right;
    const widest = free ? WIDEST * width : 2 * Math.min(0.5 - area.left, right - 0.5) * width;
    context.font = cssFont(font, letter);
    const fits = (line) => lengthOf(line) + 2 * MARGIN * letter <= widest;
    lines = wrap(text, fits);
    // The first line has room for any accent, so that it stays put while one types.
    above = Math.max(...["Å", lines[0]].map((line) => context.measureText(line).actualBoundingBoxAscent));
    const below = Math.max(...["Çgj", lines.at(-1)].map((line) => context.measureText(line).actualBoundingBoxDescent));
    boxWidth = Math.max(...lines.map(lengthOf)) + 2 * MARGIN * letter;
    boxHeight = above + (lines.length - 1) * LINE * letter + below + 2 * MARGIN * letter;
    if (place === "top" && !beside && area.top * height + boxHeight > area.buttons.top * height) {
      beside = true;
      letter /= 0.95; // once more, at this size
      continue;
    }
    if (letter <= SMALLEST * shorter || (boxHeight <= highest && pieces(text).every(fits))) break;
  }
  const across = free ? inside(x * width, boxWidth, width) : width / 2;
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

// The name of a channel or profile, from what somebody typed or pasted: "name",
// "@name" or its address.
export function nameOf(typed) {
  const address = /^(https?:\/\/)?([\w-]+\.)*(instagram|youtube|tiktok|facebook)\.com\/((c|user|channel)\/)?/i;
  return typed.trim().replace(address, "").split(/[/?#]/)[0].replace(/[@\s]/g, "").slice(0, LONGEST_NAME);
}

// Draws "@name" on a rounded background, always in the top left corner of the
// part that Shorts and Reels leave free and always equally large; only a name
// too long for that part gets smaller. Returns where it is, or null.
export function drawTag(context, { name, color, background }, area = safeArea(context.canvas)) {
  if (!name) return null;
  const { width, height } = context.canvas, text = "@" + name;
  let letter = TAG.size * Math.min(width, height);
  const lengthAt = (letter) => {
    context.font = cssFont(TAG.font, letter);
    return context.measureText(text).width + 2 * TAG.ends * letter;
  };
  context.save();
  letter *= Math.min(1, ((area.right - area.left) * width) / lengthAt(letter));
  const boxWidth = lengthAt(letter), boxHeight = TAG.height * letter;
  const left = area.left * width, top = area.top * height;
  context.shadowColor = "rgba(0, 0, 0, 0.45)";
  context.shadowBlur = 0.3 * letter;
  context.fillStyle = background;
  context.beginPath();
  context.roundRect(left, top, boxWidth, boxHeight, boxHeight / 2);
  context.fill();
  context.shadowColor = "transparent";
  context.fillStyle = color;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillText(text, left + TAG.ends * letter, top + boxHeight / 2 + 0.32 * letter);
  context.restore();
  return { x: (left + boxWidth / 2) / width, y: (top + boxHeight / 2) / height, width: boxWidth / width, height: boxHeight / height };
}

// Draws several texts and returns where each is. Those at the top and bottom
// never touch: they share the free area equally, and of two at the same place
// the first stands above the second. tag: where drawTag() put something, which
// they leave free; whole: the part of the picture for all of them.
export function drawCaptions(context, texts, tag = null, whole = safeArea(context.canvas)) {
  const area = { ...whole };
  if (tag) area.top = tag.y + tag.height / 2 + TAG_GAP;
  const at = (place) => texts.filter((text) => text.place === place && text.text.trim());
  const top = at("top"), bottom = at("bottom").reverse(), count = top.length + bottom.length;
  const tallest = (area.bottom - area.top - (count - 1) * GAP) / count;
  const boxes = new Map();
  for (const text of [...top, ...bottom]) {
    const box = drawCaption(context, { ...text, area, tallest });
    boxes.set(text, box);
    if (text.place === "top") area.top = box.y + box.height / 2 + GAP;
    else area.bottom = box.y - box.height / 2 - GAP;
  }
  for (const text of at("free")) boxes.set(text, drawCaption(context, text));
  return texts.map((text) => boxes.get(text) ?? null);
}
