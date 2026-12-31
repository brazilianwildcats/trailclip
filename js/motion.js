// Stage 1: cheap frame-difference motion check on downscaled luminance.

export const SCAN_WIDTH = 320;
const PIXEL_DELTA = 25; // luminance change (0-255) for a pixel to count as changed
const BACKGROUND_RATE = 0.03;
// Where something moves is told by half a second ago instead: the background
// keeps an animal that has left, and that would count as movement for seconds.
const STEP = 0.5;
const STEP_DELTA = 20; // luminance change in that time; at 15, plants in the wind count too
// Above this share of changed pixels it is a light switch (IR cut, sun, camera
// bump), not an animal. Only used to reject frames in motion-only mode.
export const GLOBAL_CHANGE = 0.5;

// Feed sampled frames in order; `changed` returns the share of pixels that moved.
export class MotionGate {
  #background = null;
  #earlier = []; // [{ time, gray }] of the last half second
  #lastMoved = null; // per pixel: time it last changed
  #width = 0;
  #height = 0;

  // rgba: pixel data of a width x height frame (as from ImageData.data).
  changed(rgba, width, height, time = 0) {
    const gray = blur(luminance(rgba, width * height), width, height);
    if (!this.#background) {
      this.#background = gray;
      this.#lastMoved = new Float64Array(gray.length).fill(-Infinity);
      this.#width = width;
      this.#height = height;
      this.#earlier = [{ time, gray: gray.slice() }];
      return 0;
    }
    this.#remember(gray, time);
    const background = this.#background;
    let changed = 0;
    for (let i = 0; i < gray.length; i++) {
      if (Math.abs(gray[i] - background[i]) > PIXEL_DELTA) changed++;
      background[i] += BACKGROUND_RATE * (gray[i] - background[i]);
    }
    return changed / gray.length;
  }

  #remember(gray, time) {
    const earlier = this.#earlier;
    while (earlier.length > 1 && earlier[1].time <= time - STEP) earlier.shift();
    const before = earlier[0].gray;
    earlier.push({ time, gray });
    const light = medianChange(gray, before); // brighter or darker all over is not something moving
    const moved = [];
    for (let i = 0; i < gray.length; i++) if (Math.abs(gray[i] - before[i] - light) > STEP_DELTA) moved.push(i);
    if (moved.length <= GLOBAL_CHANGE * gray.length) for (const i of moved) this.#lastMoved[i] = time;
  }

  // Share of the pixels inside box (x, y, w, h as fractions of the frame,
  // x/y the centre) that changed at or after `since`.
  movedIn({ x, y, w, h }, since) {
    if (!this.#lastMoved) return 0;
    const x0 = Math.max(0, Math.floor((x - w / 2) * this.#width)), x1 = Math.min(this.#width, Math.ceil((x + w / 2) * this.#width));
    const y0 = Math.max(0, Math.floor((y - h / 2) * this.#height)), y1 = Math.min(this.#height, Math.ceil((y + h / 2) * this.#height));
    let moved = 0, total = 0;
    for (let row = y0; row < y1; row++) {
      for (let col = x0; col < x1; col++, total++) if (this.#lastMoved[row * this.#width + col] >= since) moved++;
    }
    return total ? moved / total : 0;
  }
}

function medianChange(now, before) {
  const some = new Float32Array(Math.ceil(now.length / 7)); // every seventh pixel tells enough
  for (let i = 0; i < some.length; i++) some[i] = now[7 * i] - before[7 * i];
  return some.sort()[some.length >> 1];
}

function luminance(rgba, count) {
  const gray = new Float32Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }
  return gray;
}

// 3x3 box blur so sensor noise and compression speckle do not count as motion.
function blur(gray, width, height) {
  const out = new Float32Array(gray.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - 1), y1 = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - 1), x1 = Math.min(width - 1, x + 1);
      let sum = 0;
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) sum += gray[yy * width + xx];
      }
      out[y * width + x] = sum / ((y1 - y0 + 1) * (x1 - x0 + 1));
    }
  }
  return out;
}
