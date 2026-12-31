import assert from "node:assert/strict";
import { test } from "node:test";

import { safeArea } from "../js/safezone.js";

// The free part in pixels: left, top, right, bottom, and where the buttons begin.
function pixels(width, height, app) {
  const { left, top, right, bottom, buttons } = safeArea({ width, height }, app);
  return [left * width, top * height, right * width, bottom * height, buttons.left * width, buttons.top * height].map((n) => Math.round(n * 10) / 10);
}

test("an upright picture keeps clear of what either app covers", () => {
  assert.deepEqual(pixels(1080, 1920), [80, 240, 1000, 1540, 860, 890]);
  assert.deepEqual(pixels(540, 960), [40, 120, 500, 770, 430, 445]);
});

test("for one app alone, only what that one covers counts", () => {
  assert.deepEqual(pixels(1080, 1920, "shorts"), [70, 230, 1010, 1630, 860, 1000]);
  assert.deepEqual(pixels(1080, 1920, "reels"), [80, 240, 1000, 1540, 880, 890]);
  assert.deepEqual(pixels(1080, 1920, "both"), pixels(1080, 1920));
});

test("the bars above and below other shapes take up part of what is covered", () => {
  assert.deepEqual(pixels(1080, 1080), [80, 43.2, 1000, 1036.8, 860, 470]); // 420 above and below
  assert.deepEqual(pixels(1080, 1350), [80, 43.2, 1000, 1255, 860, 605]); // 285
  assert.deepEqual(pixels(1080, 1440), [80, 43.2, 1000, 1300, 860, 650]); // 240
});

test("a wide picture is no Short: only its edges are kept free", () => {
  assert.deepEqual(pixels(1920, 1080), [43.2, 43.2, 1876.8, 1036.8, 1876.8, 1036.8]);
});
