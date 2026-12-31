import assert from "node:assert/strict";
import { test } from "node:test";

import { Booster, LoudnessMeter, gainFor, levelOf } from "../js/loudness.js";

const RATE = 48000;
// Interleaved stereo: a tone, its loudness given by level(t) in dBFS.
const tone = (seconds, level, hertz = 1000) => {
  const out = new Float32Array(2 * seconds * RATE);
  for (let i = 0; i < seconds * RATE; i++) {
    out[2 * i] = out[2 * i + 1] = 10 ** (level(i / RATE) / 20) * Math.sin((2 * Math.PI * hertz * i) / RATE);
  }
  return out;
};
const inPieces = (samples, size, fn) => { for (let i = 0; i < samples.length; i += 2 * size) fn(samples.subarray(i, i + 2 * size)); };
const measure = (samples) => {
  const meter = new LoudnessMeter();
  inPieces(samples, 1024, (piece) => meter.add(piece));
  return levelOf(meter.moments);
};
const boost = (samples, gain, size = 1024) => {
  const booster = new Booster(gain), out = [];
  inPieces(samples, size, (piece) => out.push(...booster.run(piece)));
  return Float32Array.from(out);
};
const highest = (samples) => samples.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
const near = (value, wanted, slack) => assert.ok(Math.abs(value - wanted) <= slack, `${value}, not ${wanted}`);

test("loudness is read as the standard says", () => {
  near(measure(tone(3, () => -23)), -23, 0.1); // EBU Tech 3341, case 1
  near(measure(tone(3, () => -33)), -33, 0.1); // case 2
});

test("quiet footage ends up at the target", () => {
  const quiet = tone(3, () => -52);
  const gain = gainFor([{ level: measure(quiet), length: 3 }]);
  near(gain, 22, 0.2);
  near(measure(boost(quiet, gain)), -30, 0.2);
});

test("loud footage is not turned down, silence is left alone, and there is a limit", () => {
  assert.equal(gainFor([{ level: -18, length: 5 }]), 0);
  assert.equal(measure(new Float32Array(2 * RATE)), -Infinity);
  assert.equal(gainFor([{ level: -Infinity, length: 5 }]), 0);
  assert.equal(gainFor([]), 0);
  assert.equal(gainFor([{ level: -69, length: 5 }]), 35);
});

test("one cry does not keep the rest of a clip quiet", () => {
  const cry = tone(10, (t) => (t > 5 && t < 5.5 ? -20 : -50));
  const gain = gainFor([{ level: measure(cry), length: 10 }]);
  assert.ok(gain > 9, `only ${gain} dB`);
});

test("a video's clips share one gain, long ones weighing more", () => {
  near(gainFor([{ level: -50, length: 30 }, { level: -50, length: 1 }]), 20, 1e-9);
  const mostlyQuiet = gainFor([{ level: -50, length: 30 }, { level: -40, length: 1 }]);
  assert.ok(mostlyQuiet > 18 && mostlyQuiet < 20);
});

test("peaks never pass the ceiling, whatever the size of the pieces", () => {
  const sudden = tone(2, (t) => (t % 0.5 < 0.02 ? -6 : -45), 700);
  for (const size of [1024, 333, 7]) assert.ok(highest(boost(sudden, 30, size)) <= 0.8401);
  assert.deepEqual(boost(sudden, 30, 333), boost(sudden, 30, 1024));
});

test("below the ceiling the sound is only louder and 5 ms later, rumble aside", () => {
  const plain = tone(1, () => -50), louder = boost(plain, 20);
  near(highest(louder.subarray(RATE)) / highest(plain), 10, 0.05);
  const rumble = tone(2, () => -40, 10);
  assert.ok(highest(boost(rumble, 0).subarray(RATE)) < 0.1 * highest(rumble));
});
