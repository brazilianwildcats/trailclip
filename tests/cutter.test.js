import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { SHAPES, cropTo, draftSize, outputSize } from "../js/cutter.js";

const none = { bottom: 0, left: 0 };
const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 1e-6, `${value}, not ${wanted}`);

test("every shape is what its name says, and can be encoded", () => {
  for (const [name, { width, height }] of Object.entries(SHAPES)) {
    const [w, h] = name.split(":");
    near(width / height, w / h);
    assert.ok(width % 2 === 0 && height % 2 === 0);
  }
});

test("the crop has the output's shape and lies above the strip", () => {
  const strip = { bottom: 0.06, left: 0 };
  for (const [width, height] of [[1920, 1080], [2560, 1440], [1600, 1200], [1080, 1920], [720, 720]]) {
    for (const shape of Object.values(SHAPES)) {
      const crop = cropTo(shape, { width, height }, strip);
      near(crop.width / crop.height, shape.width / shape.height);
      near(crop.share, crop.width / width);
      assert.ok(crop.width <= width + 1e-6 && crop.top >= -1e-6 && crop.top + crop.height <= height * 0.94 + 1e-6);
    }
  }
});

test("wide footage is used in its full height", () => {
  for (const shape of Object.values(SHAPES)) near(cropTo(shape, { width: 1920, height: 1080 }, none).height, 1080);
});

test("a draft has the same shape as the file, and is never larger", () => {
  assert.deepEqual(outputSize({ width: 1279, height: 721 }), { width: 1278, height: 720 });
  for (const size of [...Object.values(SHAPES), { width: 3840, height: 2160 }, { width: 640, height: 360 }]) {
    const draft = draftSize(size);
    assert.ok(Math.abs(draft.width / draft.height - size.width / size.height) < 0.003);
    assert.ok(draft.width % 2 === 0 && draft.height % 2 === 0 && draft.width <= size.width && draft.width * draft.height < 930_000);
  }
  assert.deepEqual(draftSize(SHAPES["9:16"]), { width: 720, height: 1280 });
});

test("the page offers every shape, and 9:16 to start with", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const options = [...html.matchAll(/<option value="([^"]+)"( selected)? data-i18n="format/g)];
  assert.deepEqual(options.map((o) => o[1]), [...Object.keys(SHAPES), "original"]);
  assert.deepEqual(options.filter((o) => o[2]).map((o) => o[1]), ["9:16"]);
});
