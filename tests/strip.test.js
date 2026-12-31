import assert from "node:assert/strict";
import { test } from "node:test";

import { stripIn } from "../js/strip.js";

const WIDTH = 1280, HEIGHT = 720, ROWS = 101;

// A made-up scene: soft, uneven brightness around `level`, always the same.
function scene(level = 110, contrast = 60) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const coarse = Array.from({ length: 60 * 400 }, random);
  return Float32Array.from({ length: WIDTH * ROWS }, (_, i) => {
    const x = i % WIDTH, y = Math.floor(i / WIDTH);
    return Math.max(0, Math.min(255, level + contrast * coarse[Math.floor(y / 5) * 400 + Math.floor(x / 5)] + 6 * random()));
  });
}
const fill = (gray, x0, x1, y0, y1, value) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) gray[y * WIDTH + x] = value;
};
// Writing: upright strokes two pixels wide, ten apart.
const write = (gray, x0, x1, y0, y1, value) => { for (let x = x0; x < x1; x += 10) fill(gray, x, x + 2, y0, y1, value); };
const strip = (gray) => stripIn(gray, WIDTH, ROWS, HEIGHT);
const about = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.004, `${value}, not ${wanted}`);

test("a dark band with writing is found, just above its edge", () => {
  const gray = scene();
  fill(gray, 0, WIDTH, ROWS - 32, ROWS, 2);
  write(gray, 300, 1100, ROWS - 26, ROWS - 8, 250);
  about(strip(gray).bottom, 32 / HEIGHT + 0.004);
  assert.equal(strip(gray).left, 0);
});

test("a light band with dark writing too", () => {
  const gray = scene();
  fill(gray, 0, WIDTH, ROWS - 40, ROWS, 235);
  write(gray, 100, 900, ROWS - 30, ROWS - 10, 20);
  about(strip(gray).bottom, 40 / HEIGHT + 0.004);
});

test("a logo standing on the left end of the band is noticed", () => {
  const gray = scene();
  fill(gray, 0, WIDTH, ROWS - 32, ROWS, 2);
  fill(gray, 0, 32, ROWS - 62, ROWS, 2);
  write(gray, 300, 1100, ROWS - 26, ROWS - 8, 250);
  assert.ok(strip(gray).left > 0.02);
});

test("white letters straight on the picture are found", () => {
  const gray = scene();
  write(gray, 740, 1220, ROWS - 30, ROWS - 16, 250);
  about(strip(gray).bottom, 30 / HEIGHT + 0.01);
});

test("a picture without a strip is left whole", () => {
  assert.equal(strip(scene()).bottom, 0);
  assert.equal(strip(scene(3, 2)).bottom, 0, "pitch dark");
  const corner = scene(120);
  fill(corner, 0, WIDTH, ROWS - 35, ROWS, 4);
  assert.equal(strip(corner).bottom, 0, "a dark foreground without writing");
});
