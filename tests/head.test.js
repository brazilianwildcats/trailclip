import assert from "node:assert/strict";
import { test } from "node:test";

import { headAmong } from "../js/head.js";

const LENGTH = 512;
// points: [[x, score], ...] of the eyes and the nose, x as a fraction of the width.
function rows(points) {
  const across = new Float32Array(17 * LENGTH), down = new Float32Array(17 * LENGTH);
  points.forEach(([x, score], k) => {
    across[k * LENGTH + Math.round(x * LENGTH)] = score;
    down[k * LENGTH + 100] = score;
  });
  across[5 * LENGTH + 500] = 0.9; // a paw is no head
  return [across, down, LENGTH];
}

test("the head is between the points of it that are seen well", () => {
  assert.ok(Math.abs(headAmong(...rows([[0.25, 0.8], [0.27, 0.8], [0.2, 0.8]])) - 0.24) < 0.002);
  assert.ok(Math.abs(headAmong(...rows([[0.25, 0.8], [0.9, 0.35], [0.25, 0.8]])) - 0.25) < 0.002); // a doubtful eye
});

test("a head that is not to be seen is not made up", () => {
  assert.equal(headAmong(...rows([[0.25, 0.2], [0.27, 0.1], [0.2, 0.25]])), null);
});
