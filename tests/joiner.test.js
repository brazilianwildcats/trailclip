// The real Joiner, with a stand-in for the video encoder that browsers have and
// Node has not. The sound comes out uncompressed, so it can be read back.
import assert from "node:assert/strict";
import { test } from "node:test";

import * as mediabunny from "../vendor/mediabunny.min.mjs";
import { Joiner } from "../js/cutter.js";

const { ALL_FORMATS, AudioSample, AudioSampleSink, BlobSource, CustomVideoEncoder, EncodedPacket, EncodedPacketSink, Input, VideoSample } = mediabunny;
const asked = []; // for every picture, whether a key frame was asked for

class Encoder extends CustomVideoEncoder {
  static supports(codec) { return codec === "vp8"; }
  init() {}
  encode(picture, { keyFrame }) {
    asked.push(keyFrame);
    const data = new Uint8Array([0x10, 0, 0, 0x9d, 1, 0x2a, 64, 0, 64, 0]);
    const packet = new EncodedPacket(data, "key", picture.timestamp, picture.duration);
    this.onPacket(packet, { decoderConfig: { codec: "vp8", codedWidth: 64, codedHeight: 64 } });
  }
  flush() {}
  close() {}
}
mediabunny.registerEncoder(Encoder);
mediabunny.registerVideoSampleTransformer(async (sample) => sample.clone());

// A video of `length` seconds whose sound is at 0.5 all the time, in packets of
// `size`: any zero in the result was put there.
function footage({ length = 20, rate, channels = 1, size = 1024 }) {
  return {
    firstTimestamp: 0, duration: length, width: 64, height: 64,
    async *videoSamples(from, to) {
      for (let t = from; t < to; t += 0.5) {
        yield new VideoSample(new Uint8Array(64 * 64 * 4), { format: "RGBA", codedWidth: 64, codedHeight: 64, timestamp: t, duration: 0.5 });
      }
    },
    async *audioSamples(from, to) {
      for (let i = Math.floor((from * rate) / size); (i * size) / rate < to; i++) {
        const timestamp = Math.round(((i * size) / rate) * 1e6) / 1e6;
        yield new AudioSample({ data: new Float32Array(size * channels).fill(0.5), format: "f32", numberOfChannels: channels, sampleRate: rate, timestamp });
      }
    },
  };
}

async function join(parts, options) {
  asked.length = 0;
  const joiner = await Joiner.create(parts[0].video, true, options);
  for (const { video, start, end } of parts) await joiner.addSegment(video, start, end);
  const input = new Input({ source: new BlobSource(await joiner.finish()), formats: ALL_FORMATS });
  const sound = [];
  for await (const sample of new AudioSampleSink(await input.getPrimaryAudioTrack()).samples()) {
    const data = new Float32Array(sample.numberOfFrames * sample.numberOfChannels);
    sample.copyTo(data, { planeIndex: 0, format: "f32" });
    for (let i = 0; i < data.length; i += sample.numberOfChannels) sound.push(data[i]);
    sample.close();
  }
  return sound;
}

const silent = (sound) => sound.filter((v) => Math.abs(v) < 0.01).length;

test("the sound has no gaps, whatever its rate", async () => {
  for (const [rate, channels] of [[8000, 1], [11025, 1], [16000, 1], [22050, 1], [32000, 1], [44100, 1], [44100, 2], [48000, 2]]) {
    const sound = await join([{ video: footage({ rate, channels }), start: 0, end: 20 }]);
    assert.equal(silent(sound), 0, `${rate} Hz`);
    assert.ok(Math.abs(sound.length - 20 * 48000) <= 1, `${rate} Hz: ${sound.length}`);
  }
});

test("a clip has its sound from the first moment to the last, and clips stay in step", async () => {
  const one = footage({ rate: 8000, size: 1600 }), two = footage({ rate: 44100, size: 1024 }), mute = { ...footage({ rate: 8000 }), audioSamples: null };
  const sound = await join([{ video: one, start: 1.1, end: 4.13 }, { video: mute, start: 0, end: 2 }, { video: two, start: 0.777, end: 9.5 }]);
  const before = Math.round(3.03 * 48000), after = Math.round(5.03 * 48000);
  assert.ok(silent(sound.slice(0, before - 2)) === 0 && silent(sound.slice(after + 2)) === 0);
  assert.ok(silent(sound.slice(before, after)) >= 2 * 48000 - 4);
  assert.ok(Math.abs(sound.length - (3.03 + 2 + 8.723) * 48000) <= 3);
});

test("a hole in the sound stays a hole, and sound that comes twice is written once", async () => {
  const video = footage({ rate: 16000, size: 1600 }), whole = video.audioSamples;
  video.audioSamples = async function* (from, to) {
    for await (const sample of whole(from, to)) {
      if (sample.timestamp > 0.95 && sample.timestamp < 1.45) continue;
      yield sample;
      if (sample.timestamp === 0.5) yield new AudioSample({ data: new Float32Array(1600).fill(0.5), format: "f32", numberOfChannels: 1, sampleRate: 16000, timestamp: 0.5 });
    }
  };
  const sound = await join([{ video, start: 0, end: 3 }]);
  assert.equal(sound.length, 3 * 48000);
  assert.equal(silent(sound), 0.5 * 48000);
  assert.equal(silent(sound.slice(48000, 72000)), 0.5 * 48000);
});

test("there is a key frame at every cut and every two seconds", async () => {
  const video = footage({ rate: 8000 });
  await join([{ video, start: 0, end: 5 }, { video, start: 10, end: 12 }]);
  assert.deepEqual(asked.map((key, i) => key && i / 2).filter((t) => t !== false), [0, 2, 4, 5, 6]);
});

test("the last half second of the whole video goes dark and quiet, and nothing before it", async () => {
  // A canvas that only remembers what was done on it: "picture", or how much a fill
  // covered. Every picture begins with a fill, and one that goes dark ends with another.
  const done = [];
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return { canvas: this, globalAlpha: 1, drawImage() {}, fillRect() { done.push(this.globalAlpha); } };
    }
  };
  const video = footage({ rate: 48000, channels: 2 });
  video.videoSamples = async function* (from, to) {
    for (let t = from; t < to - 1e-6; t += 0.1) {
      const sample = new VideoSample(new Uint8Array(64 * 64 * 4), { format: "RGBA", codedWidth: 64, codedHeight: 64, timestamp: t, duration: 0.1 });
      sample.draw = () => done.push("picture");
      yield sample;
    }
  };
  try {
    const sound = await join([{ video, start: 0, end: 2 }, { video, start: 5, end: 8 }], { ending: 5 });
    const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 1e-3, `${value}, not ${wanted}`);
    const dark = done.flatMap((what, i) => (what !== "picture" ? [] : done[i + 2] === "picture" || i + 1 === done.length ? 0 : done[i + 1]));
    assert.equal(dark.length, 50);
    dark.forEach((v, i) => near(v, Math.max(0, (i - 44) / 5)));
    assert.equal(sound.length, 5 * 48000);
    assert.ok(sound.slice(0, 4.5 * 48000).every((v) => Math.abs(v - 0.5) < 1e-3));
    near(sound[4.75 * 48000], 0.25);
    near(sound.at(-1), 0);
  } finally {
    delete globalThis.OffscreenCanvas;
  }
});
