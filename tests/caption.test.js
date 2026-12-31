import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { drawCaption, FONTS, inside, wrap } from "../js/caption.js";
import { safeArea } from "../js/safezone.js";

const upTo = (n) => (line) => line.length <= n;

test("text is broken between words, and at the line breaks that were typed", () => {
  assert.deepEqual(wrap("a small wild cat", upTo(8)), ["a small", "wild cat"]);
  assert.deepEqual(wrap("one\ntwo  three", upTo(20)), ["one", "two three"]);
  assert.deepEqual(wrap("  one\n\ntwo\n", upTo(20)), ["one", "", "two"]);
});

test("a name with hyphens is broken after one of them", () => {
  assert.deepEqual(wrap("Gato-do-mato-pequeno", upTo(13)), ["Gato-do-mato-", "pequeno"]);
  assert.deepEqual(wrap("a - b -c", upTo(20)), ["a - b -c"]);
});

test("a word that is too long is broken, and nothing is lost", () => {
  assert.deepEqual(wrap("see abcdefghij now", upTo(4)), ["see", "abcd", "efgh", "ij", "now"]);
  assert.deepEqual(wrap("🐆🐆🐆", (line) => [...line].length <= 2), ["🐆🐆", "🐆"]);
});

test("the text stays inside the picture", () => {
  assert.equal(inside(50, 20, 100), 50);
  assert.equal(inside(3, 20, 100), 10);
  assert.equal(inside(99, 20, 100), 90);
  assert.equal(inside(3, 200, 100), 50);
});

// Letters half as wide as they are high, as much above the line as below it.
function canvas(width, height) {
  const drawn = [];
  const context = {
    canvas: { width, height }, drawn, save() {}, restore() {}, strokeText() {},
    letter: () => parseFloat(context.font.split(" ")[1]),
    measureText: (line) => {
      const letter = context.letter(), half = (line.length * letter) / 4;
      return { width: 2 * half, actualBoundingBoxLeft: half, actualBoundingBoxRight: half, actualBoundingBoxAscent: letter / 2, actualBoundingBoxDescent: letter / 2 };
    },
    fillText: (line, x, y) => drawn.push({ line, x, y }),
  };
  return context;
}

test("text is drawn around its place, equally large in every shape", () => {
  const context = canvas(1080, 1920);
  const box = drawCaption(context, { text: "Puma\nconcolor", size: 0.1, x: 0.5, y: 0.25 });
  assert.deepEqual(context.drawn.map((d) => [d.line, d.x]), [["Puma", 540], ["concolor", 540]]);
  assert.equal((context.drawn[0].y + context.drawn[1].y) / 2, 480);
  assert.deepEqual([box.x, box.y], [0.5, 0.25]);
  assert.ok(Math.abs(context.letter() - 0.1 * FONTS.montserrat.scale * 1080) < 1e-9);
  const wide = canvas(1920, 1080);
  drawCaption(wide, { text: "Puma", size: 0.1, x: 0.5, y: 0.5 });
  assert.equal(wide.font, context.font);
});

test("text dragged out of the picture comes back to its edge; no text draws nothing", () => {
  const context = canvas(1080, 1920);
  const box = drawCaption(context, { text: "Puma", size: 0.1, x: 2, y: -1 });
  assert.ok(Math.abs(box.x + box.width / 2 - 1) < 1e-9 && Math.abs(box.y - box.height / 2) < 1e-9);
  assert.equal(drawCaption(context, { text: " \n ", size: 0.1, x: 0.5, y: 0.5 }), null);
});

test("at the top and bottom the text stays in the free area, however long and large", () => {
  for (const [width, height] of [[1080, 1920], [1080, 1350], [1080, 1440], [1080, 1080], [1920, 1080]]) {
    const area = safeArea({ width, height });
    for (const text of ["Puma", "Gato-do-mato-pequeno", "um texto bem comprido ".repeat(13)]) {
      for (const size of [0.04, 0.08, 0.18]) {
        const top = drawCaption(canvas(width, height), { text, size, place: "top" });
        const bottom = drawCaption(canvas(width, height), { text, size, place: "bottom" });
        assert.ok(Math.abs(top.y - top.height / 2 - area.top) < 1e-9);
        assert.ok(Math.abs(bottom.y + bottom.height / 2 - area.bottom) < 1e-9);
        for (const box of [top, bottom]) {
          assert.equal(box.x, 0.5);
          assert.ok(box.x - box.width / 2 >= area.left && box.x + box.width / 2 <= area.right, `${width}x${height} ${size} ${text}`);
          assert.ok(box.y - box.height / 2 > area.top - 1e-9 && box.y + box.height / 2 < area.bottom + 1e-9);
        }
      }
    }
  }
});

test("a word is made smaller before it is broken", () => {
  const context = canvas(1080, 1920);
  drawCaption(context, { text: "Jaguatirica", size: 0.18, place: "top" });
  assert.deepEqual(context.drawn.map((d) => d.line), ["Jaguatirica"]);
});

test("every font has its file, its licence and its name in the style sheet", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  assert.equal(Object.keys(FONTS).length, 6);
  for (const { family, weight } of Object.values(FONTS)) {
    const [, file] = css.match(new RegExp(`"${family}"; font-weight: ${weight}; src: url\\("(fonts/[\\w-]+)\\.woff2"\\)`)) ?? [];
    assert.ok(file, family);
    for (const end of [".woff2", "-OFL.txt"]) assert.ok(existsSync(new URL(`../${file}${end}`, import.meta.url)), file + end);
  }
});
