import assert from "node:assert/strict";
import { test } from "node:test";

import { clipOn, elapsed, endAt, layOut, lengthOf, lightAt, moved, roomFor, startAt } from "../js/trim.js";

test("a clip can be stretched by 10 s, inside its video and up to its neighbours", () => {
  assert.deepEqual(roomFor([{ start: 20, end: 30 }], 60), [{ from: 10, to: 40 }]);
  assert.deepEqual(roomFor([{ start: 4, end: 30 }], 33), [{ from: 0, to: 33 }]);
  assert.deepEqual(roomFor([{ start: 5, end: 10 }, { start: 16, end: 20 }], 60), [{ from: 0, to: 16 }, { from: 10, to: 30 }]);
});

test("an edge stays inside that room and does not cross the other one", () => {
  const clip = { from: 10, to: 40, start: 20, end: 30 };
  assert.equal(moved(clip, "start", 15), 15);
  assert.equal(moved(clip, "start", 2), 10);
  assert.equal(moved(clip, "start", 35), 29.5);
  assert.equal(moved(clip, "end", 33), 33);
  assert.equal(moved(clip, "end", 99), 40);
  assert.equal(moved(clip, "end", 12), 20.5);
});

test("a very short video never gets edges outside of it", () => {
  const clip = { from: 0, to: 0.3, start: 0, end: 0.3 };
  for (const t of [-1, 0.1, 9]) {
    assert.equal(moved(clip, "start", t), 0);
    assert.equal(moved(clip, "end", t), 0.3);
  }
});

// Two clips of 10 and 5 s, in a draft with room around them.
const clips = [{ from: 10, to: 40, start: 20, end: 30, at: 0 }, { from: 0, to: 12, start: 3, end: 8, at: 30 }];

test("the draft is longer than what is kept", () => {
  assert.equal(lengthOf(clips), 15);
  assert.deepEqual(clips.map(startAt), [10, 33]);
  assert.deepEqual(clips.map(endAt), [20, 38]);
});

test("playing goes from clip to clip, and time counts only what is kept", () => {
  assert.equal(clipOn(clips, 0, 12), 0);
  assert.equal(clipOn(clips, 0, 20), 1);
  assert.equal(clipOn(clips, 1, 37.9), 1);
  assert.equal(clipOn(clips, 1, 38), 2); // over
  assert.equal(elapsed(clips, 0, 4), 0); // before the kept part
  assert.equal(elapsed(clips, 0, 12), 2);
  assert.equal(elapsed(clips, 1, 34), 11);
  assert.equal(elapsed(clips, 1, 41), 15);
});

test("all the footage is laid end to end, with a border between the videos", () => {
  const [a, b, c] = [{ duration: 30 }, { duration: 10 }, { duration: 60 }];
  const { place, borders } = layOut([a, b, c]);
  assert.deepEqual(borders, [0.3, 0.4]);
  assert.deepEqual([place(a, 0), place(a, 15), place(b, 5), place(c, 60)], [0, 0.15, 0.35, 1]);
  assert.deepEqual(layOut([a]).borders, []);
});

test("only the last half second goes dark", () => {
  assert.deepEqual([60, 0.5, 0.25, 0, -0.01].map(lightAt), [1, 1, 0.5, 0, 0]);
});
