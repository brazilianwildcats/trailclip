// Where the head of an animal is: RTMPose for animals (AP-10K), which marks the
// eyes and the nose among other points, on the part of a frame around the animal.

import { openModel } from "./detector.js";

const MODEL_URL = new URL("../model/rtmpose-m-ap10k.onnx", import.meta.url).href;
const SIZE = 256; // of the picture the model takes, in pixels
const AROUND = 1.25; // how much more than the animal that picture shows
const HEAD_POINTS = 3; // both eyes and the nose come first
const SURE = 0.3; // below this score the head is hidden, or it is no animal the model knows
const ALIKE = 0.6; // points this close to the best score count too
const MEAN = [123.675, 116.28, 103.53], SPREAD = [58.395, 57.12, 57.375]; // of the pictures it learned from

export async function loadHeadFinder() {
  const { ort, session } = await openModel(MODEL_URL);
  return new HeadFinder(ort, session);
}

export class HeadFinder {
  #ort;
  #session;
  #context = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { willReadFrequently: true });

  constructor(ort, session) {
    this.#ort = ort;
    this.#session = session;
  }

  // Horizontal position of the head as a fraction of the frame, or null when it
  // is not to be seen. box: { x, y, w, h } as fractions, x and y the centre.
  async find(frame, { x, y, w, h }) {
    const side = AROUND * Math.max(w * frame.width, h * frame.height);
    const left = x * frame.width - side / 2, top = y * frame.height - side / 2;
    const context = this.#context;
    context.fillRect(0, 0, SIZE, SIZE); // black, where the frame ends
    context.drawImage(frame, left, top, side, side, 0, 0, SIZE, SIZE);
    const rgba = context.getImageData(0, 0, SIZE, SIZE).data;

    const area = SIZE * SIZE, input = new Float32Array(3 * area);
    for (let i = 0; i < area; i++) {
      for (let c = 0; c < 3; c++) input[c * area + i] = (rgba[4 * i + c] - MEAN[c]) / SPREAD[c];
    }
    const tensor = new this.#ort.Tensor("float32", input, [1, 3, SIZE, SIZE]);
    const { simcc_x: across, simcc_y: down } = await this.#session.run({ [this.#session.inputNames[0]]: tensor });
    const head = headAmong(across.data, down.data, across.dims[2]);
    return head === null ? null : (left + head * side) / frame.width;
  }
}

// The model gives every point a row of scores over the width and one over the
// height. Returns the middle of the points of the head that it is sure of, as a
// fraction of the width, or null.
export function headAmong(across, down, length) {
  const points = Array.from({ length: HEAD_POINTS }, (_, k) => {
    const row = across.subarray(k * length, (k + 1) * length), column = down.subarray(k * length, (k + 1) * length);
    const at = highest(row);
    return { x: at / length, score: Math.min(row[at], column[highest(column)]) };
  });
  const best = Math.max(...points.map((p) => p.score));
  if (!(best >= SURE)) return null;
  let sum = 0, total = 0;
  for (const { x, score } of points) if (score >= SURE && score >= ALIKE * best) { sum += x * score; total += score; }
  return sum / total;
}

function highest(values) {
  let at = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[at]) at = i;
  return at;
}
