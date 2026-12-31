// Cut the kept ranges out of the source videos and join them into one MP4,
// re-encoding with the browser's own (usually hardware) encoders.

import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget,
  CanvasSink, Input, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSample, VideoSampleSink, VideoSampleSource,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from "../vendor/mediabunny.min.mjs";
import { isAvi, openAvi } from "./avi.js";
import { positionAt } from "./follow.js";
import { Explained, msg } from "./i18n.js";
import { Booster, LoudnessMeter, gainFor, levelOf } from "./loudness.js";
import { lightAt } from "./trim.js";

const AUDIO_RATE = 48000;
const AUDIO_CHANNELS = 2;
const LONG_FRAME = 0.25; // seconds; a picture shown for longer fades as if it were this long
const SLACK = 96; // frames, 2 ms; sources are no more exact than that about when a sample begins
// The shapes a video can be cropped to. YouTube takes anything square or
// taller as a Short; 4:5 and 3:4 are what the Instagram feed shows whole.
export const SHAPES = {
  "9:16": { width: 1080, height: 1920 },
  "4:5": { width: 1080, height: 1350 },
  "3:4": { width: 1080, height: 1440 },
  "1:1": { width: 1080, height: 1080 },
};
// 12 Mbit/s at 9:16. Far above the usual, because these sites re-encode
// whatever they are given.
const BITS_PER_PIXEL = 5.8;
const DRAFT_BITS_PER_PIXEL = 3;
const MOST_BITS = 50e6; // a second, reached by 4K
const DRAFT_PIXELS = 1280 * 720; // a draft is only watched on the page

// The part of a video's picture that is shown in one of the SHAPES, above the
// camera's strip: full height, or full width when the video is already narrower
// than the shape. `share` is its width as a fraction.
export function cropTo(shape, { width, height }, strip) {
  const usable = height * (1 - strip.bottom);
  const cropWidth = Math.min(width, (usable * shape.width) / shape.height);
  const cropHeight = (cropWidth * shape.height) / shape.width;
  return { width: cropWidth, height: cropHeight, top: (usable - cropHeight) / 2, share: cropWidth / width };
}

// Open a file and read what the rest of the pipeline needs. Throws a
// plain-language error when the browser cannot read or decode it. onlyStart: the
// first second is enough, which saves reading all of a long AVI.
// The size of the finished picture: a shape's, or that of the video.
export function outputSize(video, shape) {
  if (shape) return { width: shape.width, height: shape.height };
  return { width: video.width - (video.width % 2), height: video.height - (video.height % 2) };
}

export function draftSize({ width, height }) {
  const scale = Math.min(1, Math.sqrt(DRAFT_PIXELS / (width * height)));
  return { width: 2 * Math.round((width * scale) / 2), height: 2 * Math.round((height * scale) / 2) };
}

// Every video offers frames(times, size), videoSamples(from, to) and, when it
// has sound, audioSamples(from, to); times are in the file's own timeline.
export async function openVideo(file, { onlyStart = false } = {}) {
  if (await isAvi(file)) return openAvi(file, onlyStart ? 60 : Infinity);
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    if (!(await input.canRead())) throw new Explained("cannotRead");
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Explained("noVideo");
    if (!(await track.canDecode())) throw new Explained("cannotDecode", { codec: track.codec ?? msg("unknown") });

    const firstTimestamp = await track.getFirstTimestamp();
    const duration = (await track.computeDuration()) - firstTimestamp;
    if (!(duration > 0)) throw new Explained("emptyVideo");

    let audioTrack = await input.getPrimaryAudioTrack();
    if (audioTrack && !(await audioTrack.canDecode())) audioTrack = null;

    return {
      name: file.name, input, firstTimestamp, duration,
      width: track.displayWidth, height: track.displayHeight,
      frames: (times, size) => new CanvasSink(track, { ...size, fit: "fill", poolSize: 2 }).canvasesAtTimestamps(times),
      videoSamples: (from, to) => new VideoSampleSink(track).samples(from, to),
      audioSamples: audioTrack && ((from, to) => new AudioSampleSink(audioTrack).samples(from, to)),
    };
  } catch (err) {
    input.dispose();
    throw err;
  }
}

const firstFrame = (sample) => Math.round(sample.timestamp * AUDIO_RATE);

// The sound of a sample, left and right by turns. The encoder needs one rate and
// channel count throughout, but sources differ (trail cams record 8-32 kHz, often
// mono). Linear resampling is enough here; mono goes to both sides, channels past
// two are dropped. first: the frame of the output's rate it begins at, counted from
// the beginning of the video.
function soundOf(sample, first = firstFrame(sample)) {
  const rate = sample.sampleRate, channels = sample.numberOfChannels, count = sample.numberOfFrames;
  const source = new Float32Array(count * channels);
  sample.copyTo(source, { planeIndex: 0, format: "f32" });
  if (rate === AUDIO_RATE && channels === AUDIO_CHANNELS) return source;
  // The end is rounded where it lies in the video: rounding the length of every
  // sample by itself would add up to gaps.
  const frames = Math.round((sample.timestamp + count / rate) * AUDIO_RATE) - first;
  const data = new Float32Array(frames * AUDIO_CHANNELS);
  for (let i = 0; i < frames; i++) {
    const position = Math.max(0, Math.min(count - 1, ((first + i) / AUDIO_RATE - sample.timestamp) * rate));
    const a = Math.floor(position), b = Math.min(count - 1, a + 1), f = position - a;
    for (let c = 0; c < AUDIO_CHANNELS; c++) {
      const from = Math.min(c, channels - 1);
      data[i * AUDIO_CHANNELS + c] = source[a * channels + from] * (1 - f) + source[b * channels + from] * f;
    }
  }
  return data;
}

// How much louder, in dB, the kept parts of a video should be.
export async function soundGain(video, segments, { isCancelled = () => false } = {}) {
  if (!video.audioSamples) return 0;
  const clips = [];
  for (const { start, end } of segments) {
    const meter = new LoudnessMeter();
    for await (const sample of video.audioSamples(video.firstTimestamp + start, video.firstTimestamp + end)) {
      if (isCancelled()) { sample.close(); return 0; }
      meter.add(soundOf(sample));
      sample.close();
    }
    clips.push({ level: levelOf(meter.moments), length: end - start });
  }
  return gainFor(clips);
}

// Throws when this browser cannot make videos of that size.
export async function videoCodecFor(size) {
  const codec = await getFirstEncodableVideoCodec(new Mp4OutputFormat().getSupportedVideoCodecs(), size);
  if (!codec) throw new Explained("cannotEncode");
  return codec;
}

// Collects segments into one output file: in one of the SHAPES, or in that of the
// first segment's video, with later videos of another size fitted inside it.
export class Joiner {
  #output;
  #videoSource;
  #audioSource = null;
  #context = null; // of the canvas pictures are drawn on when frames are not used as they are
  #caption = null; // a picture laid over every frame
  #length = 0; // seconds written so far
  #ending; // seconds after which the output is over, if it is to go dark and quiet by then
  #audioEnd = 0; // end of the audio written so far; never left behind #length
  #codecs; // of picture and sound, null for no sound

  // caption: a canvas of the output's size, or null. ending: how many seconds all
  // segments will have together; the last moment of them fades out. draft: smaller
  // and quicker to make, for watching on the page.
  static async create(video, withAudio, { shape, caption = null, ending = Infinity, draft = false } = {}) {
    const { width, height } = draft ? draftSize(outputSize(video, shape)) : outputSize(video, shape);
    const format = new Mp4OutputFormat({ fastStart: "in-memory" });

    const videoCodec = await videoCodecFor({ width, height });
    const audioCodec = withAudio
      ? await getFirstEncodableAudioCodec(format.getSupportedAudioCodecs(), { numberOfChannels: AUDIO_CHANNELS, sampleRate: AUDIO_RATE })
      : null;

    const joiner = new Joiner();
    joiner.#output = new Output({ format, target: new BufferTarget() });
    joiner.#caption = caption;
    joiner.#ending = ending;
    joiner.#codecs = [videoCodec, audioCodec];
    if (shape || caption || ending < Infinity) {
      joiner.#context = new OffscreenCanvas(width, height).getContext("2d", { alpha: false });
      joiner.#context.imageSmoothingQuality = "high";
    }
    joiner.#videoSource = new VideoSampleSource({
      codec: videoCodec,
      bitrate: Math.min(MOST_BITS, Math.round(width * height * (draft ? DRAFT_BITS_PER_PIXEL : BITS_PER_PIXEL))),
      keyFrameInterval: draft ? 0.5 : 2, // seconds; dragging the bar jumps about in the draft
      transform: { width, height },
      sizeChangeBehavior: "contain",
    });
    joiner.#output.addVideoTrack(joiner.#videoSource);
    if (audioCodec) {
      joiner.#audioSource = new AudioSampleSource({
        codec: audioCodec,
        bitrate: QUALITY_HIGH,
      });
      joiner.#output.addAudioTrack(joiner.#audioSource);
    }
    await joiner.#output.start();
    return joiner;
  }

  get length() {
    return this.#length;
  }

  // Whether the file is of the kind that every site and phone takes.
  get isCommon() {
    const [picture, sound] = this.#codecs;
    return ["avc", "hevc"].includes(picture) && [null, "aac"].includes(sound);
  }

  // A frame as it looks in the output. With a crop: that part of it, centred
  // where the camera path is at time t. Without: all of it, as large as it fits.
  #draw(sample, video, crop, path, t, timestamp, duration) {
    const context = this.#context, { canvas } = context;
    if (crop) {
      const left = positionAt(path, t) * video.width - crop.width / 2;
      sample.draw(context, left, crop.top, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    } else {
      const scale = Math.min(canvas.width / sample.displayWidth, canvas.height / sample.displayHeight);
      const width = sample.displayWidth * scale, height = sample.displayHeight * scale;
      context.fillRect(0, 0, canvas.width, canvas.height);
      sample.draw(context, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }
    if (this.#caption) context.drawImage(this.#caption, 0, 0);
    const light = lightAt(this.#ending - timestamp - Math.min(duration, LONG_FRAME)); // so the last picture is black
    if (light < 1) {
      context.globalAlpha = 1 - light;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.globalAlpha = 1;
    }
    return new VideoSample(canvas, { timestamp, duration });
  }

  // Append [start, end) of the video (seconds from the start of that video).
  // crop and path: what to show and where it is, from cropTo() and cameraPath();
  // only used for cropped output. gain: from soundGain().
  async addSegment(video, start, end, { crop, path, gain = 0, onProgress = () => {}, isCancelled = () => false } = {}) {
    const from = video.firstTimestamp + start;
    const to = video.firstTimestamp + end;
    const offset = this.#length;
    const length = end - start;

    const writeVideo = async () => {
      let first = true;
      for await (const sample of video.videoSamples(from, to)) {
        const at = Math.max(0, sample.timestamp - from);
        if (isCancelled() || at >= length) { sample.close(); break; }
        const duration = Math.max(0.001, Math.min(sample.duration || length - at, length - at));
        let picture = sample;
        if (this.#context) {
          picture = this.#draw(sample, video, crop, path, start + at, offset + at, duration);
        } else {
          sample.setTimestamp(offset + at);
          sample.setDuration(duration);
        }
        // A key frame at each cut makes jumping to a clip instant.
        await this.#videoSource.add(picture, first ? { keyFrame: true } : {});
        if (picture !== sample) picture.close();
        sample.close();
        first = false;
        onProgress(at / length);
      }
    };

    // The audio track is kept gap-free and exactly as long as the video, with
    // silence wherever a source has no sound, so sound and picture stay in step.
    const writeAudio = async () => {
      if (!this.#audioSource) return;
      const booster = gain > 0 ? new Booster(gain) : null;
      if (video.audioSamples) {
        let next = NaN; // the frame after the last sample; the following one begins there
        for await (const sample of video.audioSamples(from, to)) {
          if (isCancelled()) { sample.close(); break; }
          const first = Math.abs(firstFrame(sample) - next) <= SLACK ? next : firstFrame(sample);
          const sound = soundOf(sample, first);
          sample.close();
          next = first + sound.length / AUDIO_CHANNELS;
          const at = first - Math.round(from * AUDIO_RATE);
          // What lies before or after the clip, or was written already, is left out.
          const late = Math.round((offset - this.#audioEnd) * AUDIO_RATE) + at;
          if (late > SLACK) await this.#silenceUntil(offset + at / AUDIO_RATE);
          const skip = Math.max(0, -at, late < -SLACK ? -late : 0);
          const stop = Math.min(sound.length / AUDIO_CHANNELS, Math.round(length * AUDIO_RATE) - at);
          if (stop <= skip) continue;
          const part = sound.subarray(skip * AUDIO_CHANNELS, stop * AUDIO_CHANNELS);
          await this.#addSound(booster ? booster.run(part) : part);
        }
      }
      await this.#silenceUntil(offset + length);
    };

    // When one of them fails the other still ends, and what follows begins where
    // it would have begun anyway.
    const failed = (await Promise.allSettled([writeVideo(), writeAudio()])).find((r) => r.status === "rejected");
    this.#length = offset + length;
    if (failed) throw failed.reason;
  }

  async #silenceUntil(time) {
    const frames = Math.round((time - this.#audioEnd) * AUDIO_RATE);
    if (frames > 0) await this.#addSound(new Float32Array(frames * AUDIO_CHANNELS));
  }

  async #addSound(data) {
    const left = (this.#ending - this.#audioEnd) * AUDIO_RATE; // frames
    if (lightAt((left - data.length / AUDIO_CHANNELS) / AUDIO_RATE) < 1) {
      for (let i = 0; i < data.length; i++) data[i] *= lightAt((left - Math.floor(i / AUDIO_CHANNELS)) / AUDIO_RATE);
    }
    const sample = new AudioSample({
      data, format: "f32", numberOfChannels: AUDIO_CHANNELS, sampleRate: AUDIO_RATE, timestamp: this.#audioEnd,
    });
    this.#audioEnd += data.length / AUDIO_CHANNELS / AUDIO_RATE;
    await this.#audioSource.add(sample);
    sample.close();
  }

  async finish() {
    await this.#output.finalize();
    return new Blob([this.#output.target.buffer], { type: "video/mp4" });
  }

  async cancel() {
    await this.#output.cancel().catch(() => {});
  }
}
