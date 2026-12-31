import assert from "node:assert/strict";
import { test } from "node:test";

import { safeArea } from "../js/safezone.js";

// The free part in pixels: left, top, right, bottom.
function pixels(width, height) {
  const { left, top, right, bottom } = safeArea({ width, height });
  return [left * width, top * height, right * width, bottom * height].map((n) => Math.round(n * 10) / 10);
}

test("an upright picture keeps clear of what either app covers", () => {
  assert.deepEqual(pixels(1080, 1920), [64.8, 288, 888, 1248]);
  assert.deepEqual(pixels(540, 960), [32.4, 144, 444, 624]);
});

test("the bars above and below other shapes take up part of what is covered", () => {
  assert.deepEqual(pixels(1080, 1080), [64.8, 64.8, 888, 828]); // 420 above and below
  assert.deepEqual(pixels(1080, 1350), [64.8, 64.8, 888, 963]); // 285
  assert.deepEqual(pixels(1080, 1440), [64.8, 64.8, 888, 1008]); // 240
});

test("a wide picture is no Short: only its edges are kept free", () => {
  assert.deepEqual(pixels(1920, 1080), [64.8, 64.8, 1855.2, 1015.2]);
});
