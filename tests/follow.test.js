import assert from "node:assert/strict";
import { test } from "node:test";

import { animalsIn, cameraPath, positionAt, trackAnimal } from "../js/follow.js";

const CROP = 0.316; // 9:16 out of a 16:9 picture
const FPS = 30;
const box = (x, more = {}) => ({ score: 0.8, x, w: 0.1, moving: true, ...more });
const sightings = (seconds, boxesAt) => Array.from({ length: seconds * 4 }, (_, i) => ({ t: i / 4, animals: animalsIn(boxesAt(i / 4, i)) }));
const perFrame = (path, seconds) => Array.from({ length: seconds * FPS }, (_, i) => positionAt(path, i / FPS));
const steps = (values) => values.slice(1).map((v, i) => v - values[i]);
const largest = (values) => Math.max(...values.map(Math.abs));
// On a 1080-wide Short, CROP picture widths are 1080 pixels.
const pixels = (values) => values.map((v) => (v / CROP) * 1080);
const inPicture = (v, animal) => Math.abs(v - Math.min(1 - CROP / 2, Math.max(CROP / 2, animal))) / (CROP / 2); // 1 = at its edge

test("an animal shifting about on the spot leaves the camera still", () => {
  const track = trackAnimal(sightings(12, (t, i) => [box(0.4 + 0.025 * (i % 2 ? 1 : -1))]));
  const x = perFrame(cameraPath(track, 0, 12, CROP), 12);
  assert.ok(largest(steps(pixels(x))) < 0.3, `moves ${largest(steps(pixels(x)))} pixels per frame`);
  assert.ok(Math.max(...pixels(x)) - Math.min(...pixels(x)) < 40);
});

test("a walking animal stays in the picture and the camera moves without jerks", () => {
  const animal = (t) => 0.1 + 0.8 * Math.min(1, Math.max(0, (t - 2) / 8)); // stands, walks across, stands
  const track = trackAnimal(sightings(12, (t, i) => [box(animal(t) + 0.015 * Math.sin(i * 2.4))]));
  const x = perFrame(cameraPath(track, 0, 12, CROP), 12);
  x.forEach((v, i) => assert.ok(inPicture(v, animal(i / FPS)) < 0.5, `lost it at ${i / FPS}s`));
  const change = largest(steps(steps(pixels(x))));
  assert.ok(change < 0.3, `speed changed by ${change} pixels per frame`);
});

test("an animal that suddenly runs across in two seconds is not lost", () => {
  const animal = (t) => 0.05 + 0.9 * Math.min(1, Math.max(0, (t - 4) / 2));
  const x = perFrame(cameraPath(trackAnimal(sightings(12, (t) => [box(animal(t))])), 0, 12, CROP), 12);
  x.forEach((v, i) => assert.ok(inPicture(v, animal(i / FPS)) < 0.8, `lost it at ${i / FPS}s`));
  assert.ok(largest(steps(steps(pixels(x)))) < 2);
});

test("the picture never leaves the source", () => {
  for (const at of [0.01, 0.99]) {
    const path = cameraPath(trackAnimal(sightings(5, () => [box(at)])), 0, 5, CROP);
    for (const v of perFrame(path, 5)) assert.ok(v >= CROP / 2 - 1e-9 && v <= 1 - CROP / 2 + 1e-9);
  }
});

test("the part of the left edge that has to stay out does", () => {
  const path = cameraPath(trackAnimal(sightings(5, () => [box(0.05)])), 0, 5, CROP, 0.03);
  for (const v of perFrame(path, 5)) assert.ok(v >= CROP / 2 + 0.03 - 1e-9);
});

test("a stump that looks like an animal does not draw the camera away", () => {
  const track = trackAnimal(sightings(8, (t) => [box(0.9, { score: 0.95, moving: false }), box(0.2 + 0.03 * t, { score: 0.6 })]));
  assert.ok(track.every((p) => p.x < 0.5));
});

test("with two animals the camera stays with one", () => {
  const track = trackAnimal(sightings(8, (t, i) => [box(0.2, { score: i % 2 ? 0.7 : 0.8 }), box(0.8, { score: i % 2 ? 0.8 : 0.7 })]));
  assert.ok(largest(steps(track.map((p) => p.x))) < 0.01);
});

test("repeated boxes of one animal count once, and gaps are bridged", () => {
  const track = trackAnimal(sightings(8, (t) => (t > 3 && t < 5 ? [] : [box(0.1 * t), box(0.1 * t + 0.01, { score: 0.4 })])));
  assert.ok(track.every((p) => Math.abs(p.x - 0.1 * p.t) < 1e-9));
  const middle = positionAt(cameraPath(track, 0, 8, CROP), 4);
  assert.ok(Math.abs(middle - 0.4) < 0.08, `at ${middle}`);
});

test("of an animal wider than the picture, the end it walks towards is shown", () => {
  const track = trackAnimal(sightings(8, (t) => [box(0.4 + 0.03 * t, { w: 0.6 })]));
  assert.ok(positionAt(cameraPath(track, 0, 8, CROP), 4) > 0.6);
});

test("the head of an animal that fills the picture stays clear of its edge", () => {
  for (const way of [1, -1]) {
    const middle = (t) => 0.5 + way * (0.04 * t - 0.16), wide = 0.4;
    const path = cameraPath(trackAnimal(sightings(8, (t) => [box(middle(t), { w: wide })])), 0, 8, CROP);
    for (let t = 1; t < 7; t += 0.25) {
      const room = CROP / 2 - way * (middle(t) + (way * wide) / 2 - positionAt(path, t));
      assert.ok(room > 0.05 * CROP, `only ${room} left at ${t}s`);
    }
  }
});

test("the head of an animal that stands still is shown, whichever way it came", () => {
  const came = (t) => (t < 2 ? 0.1 + 0.2 * t : 0.5); // to the right; then its head is on the left
  const seen = sightings(12, (t) => [box(came(t), { w: 0.4 })]);
  for (const { t, animals } of seen) if (t > 3 && Math.round(4 * t) % 3) animals[0].head = 0.33;
  const path = cameraPath(trackAnimal(seen), 0, 12, CROP);
  for (let t = 5; t < 12; t += 0.25) assert.ok(positionAt(path, t) - CROP / 2 < 0.3, `cut off at ${t}s`);
  seen[30].animals[0].head = 0.68; // one mistake of the head finder
  assert.ok(Math.abs(positionAt(cameraPath(trackAnimal(seen), 0, 12, CROP), 7.5) - positionAt(path, 7.5)) < 0.01);
});

test("the picture goes all the way to the edge of the source for a head that is there", () => {
  const seen = sightings(10, () => [box(0.81, { w: 0.36 })]);
  for (const { animals } of seen) animals[0].head = 0.98;
  const path = cameraPath(trackAnimal(seen), 0, 10, CROP);
  for (let t = 0; t < 10; t += 0.25) assert.ok(positionAt(path, t) + CROP / 2 > 0.99, `cut off at ${t}s`);
});

test("an animal seen in two parts is followed as a whole", () => {
  const parts = [{ ...box(0.58, { w: 0.44 }), score: 0.6 }, { ...box(0.46, { w: 0.46 }), score: 0.4 }];
  const [{ x, w }] = animalsIn(parts);
  assert.ok(Math.abs(x - w / 2 - 0.23) < 1e-9 && Math.abs(x + w / 2 - 0.8) < 1e-9);
  const [beside] = animalsIn([box(0.3, { w: 0.2 }), box(0.48, { w: 0.2, score: 0.7 })]);
  assert.ok(Math.abs(beside.w - 0.2) < 1e-9); // another animal next to it
});

test("nothing to follow, or a source that is already upright, gives a centred picture", () => {
  assert.equal(positionAt(cameraPath([], 0, 5, CROP), 3), 0.5);
  assert.equal(positionAt(cameraPath([{ t: 1, x: 0.2, w: 0.1 }], 0, 5, 1), 3), 0.5);
});

test("a very short clip and a single sighting work", () => {
  const path = cameraPath([{ t: 3, x: 0.7, w: 0.1 }], 2.9, 3.1, CROP);
  assert.ok(Math.abs(positionAt(path, 3) - 0.7) <= 0.06);
});
