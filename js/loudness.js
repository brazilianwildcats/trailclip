// Making quiet footage louder: one fixed gain per video, so near and far
// sounds keep their distance. No compression and no levelling within a video;
// a limiter only catches the peaks. Pure logic, for interleaved stereo at 48 kHz.

const RATE = 48000;
const TARGET = -30; // LUFS; louder than this mostly turns up the hiss of a trail cam
const MOST = 35; // dB
const SILENCE = -70; // LUFS; anything below does not count
const OUTBURST = 8; // LU above the median from which on a moment counts no further...
const HEADROOM = 20; // ...but the loudest one ends up at most this far above TARGET

const LOW_CUT = 50; // Hz; wind and handling rumble below this only eats headroom
const CEILING = 0.84; // -1.5 dBFS
const AHEAD = Math.round(0.005 * RATE); // the limiter sees peaks this many frames early
const RELEASE = 1 - Math.exp(-1 / (0.08 * RATE));

// A second-order filter: y = b0 x + b1 x' + b2 x'' - a1 y' - a2 y'', for each channel.
class Filter {
  constructor([b0, b1, b2, a1, a2]) {
    Object.assign(this, { b0, b1, b2, a1, a2 });
    this.state = [0, 0, 0, 0]; // two values per channel
  }
  run(x, channel) {
    const s = this.state, i = 2 * channel;
    const y = this.b0 * x + s[i];
    s[i] = this.b1 * x - this.a1 * y + s[i + 1];
    s[i + 1] = this.b2 * x - this.a2 * y;
    return y;
  }
}

// The ear's sensitivity as laid down in ITU-R BS.1770, for 48 kHz.
const EAR = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  [1, -2, 1, -1.99004745483398, 0.99007225036621],
];

function lowCut(frequency) {
  const w = (2 * Math.PI * frequency) / RATE;
  const alpha = Math.sin(w) / Math.SQRT2, a0 = 1 + alpha, c = Math.cos(w);
  return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0];
}

// Collects the loudness of every moment (0.4 s, ten times a second), in LUFS.
export class LoudnessMeter {
  moments = [];
  #filters = EAR.map((c) => new Filter(c));
  #blocks = [];
  #sum = 0;
  #count = 0;

  add(samples) {
    const [first, second] = this.#filters;
    for (let i = 0; i < samples.length; i += 2) {
      const left = second.run(first.run(samples[i], 0), 0);
      const right = second.run(first.run(samples[i + 1], 1), 1);
      this.#sum += left * left + right * right;
      if (++this.#count < RATE / 10) continue;
      this.#blocks.push(this.#sum / this.#count);
      this.#sum = this.#count = 0;
      if (this.#blocks.length > 4) this.#blocks.shift();
      if (this.#blocks.length === 4) {
        this.moments.push(-0.691 + 10 * Math.log10(this.#blocks.reduce((a, b) => a + b) / 4));
      }
    }
  }
}

// Loudness of a clip as a listener would put it: like integrated LUFS, except
// that one cry close to the camera does not hide how quiet the rest is.
export function levelOf(moments) {
  const m = moments.filter((v) => v > SILENCE).sort((a, b) => a - b);
  if (!m.length) return -Infinity;
  const highest = m[m.length >> 1] + OUTBURST;
  const energy = m.map((v) => 10 ** (Math.min(v, highest) / 10));
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
  const counted = energy.filter((e) => e >= mean(energy) / 10);
  return Math.max(10 * Math.log10(mean(counted)), m[m.length - 1] - HEADROOM);
}

// clips: [{ level, length }]. The gain in dB for a whole video; never below 0.
export function gainFor(clips) {
  const heard = clips.filter((c) => c.level > -Infinity);
  if (!heard.length) return 0;
  const length = heard.reduce((sum, c) => sum + c.length, 0);
  const level = 10 * Math.log10(heard.reduce((sum, c) => sum + c.length * 10 ** (c.level / 10), 0) / length);
  return Math.max(0, Math.min(MOST, TARGET - level));
}

// Applies a gain to one clip, piece by piece. What comes out is AHEAD frames
// (5 ms) late, which lets the limiter turn down softly before a peak arrives.
export class Booster {
  #gain;
  #filter = new Filter(lowCut(LOW_CUT));
  #waiting = new Float32Array(2 * AHEAD); // ring of frames still to come out
  #turns = new Float32Array(AHEAD).fill(1); // ring of the latest turn-downs, averaged
  #turnSum = AHEAD;
  #dips = []; // [frame, turn-down], rising: the lowest one still within reach is first
  #turn = 1;
  #frame = 0;

  constructor(decibels) {
    this.#gain = 10 ** (decibels / 20);
  }

  run(samples) {
    const out = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i += 2, this.#frame++) {
      const left = this.#filter.run(samples[i], 0) * this.#gain;
      const right = this.#filter.run(samples[i + 1], 1) * this.#gain;
      const peak = Math.max(Math.abs(left), Math.abs(right));

      const dips = this.#dips;
      const needed = peak > CEILING ? CEILING / peak : 1;
      while (dips.length && dips[dips.length - 1][1] >= needed) dips.pop();
      dips.push([this.#frame, needed]);
      if (dips[0][0] < this.#frame - AHEAD) dips.shift();
      this.#turn = Math.min(dips[0][1], this.#turn + (1 - this.#turn) * RELEASE);

      const slot = this.#frame % AHEAD;
      this.#turnSum += this.#turn - this.#turns[slot];
      this.#turns[slot] = this.#turn;
      const turn = Math.min(1, this.#turnSum / AHEAD);
      out[i] = this.#waiting[2 * slot] * turn;
      out[i + 1] = this.#waiting[2 * slot + 1] * turn;
      this.#waiting[2 * slot] = left;
      this.#waiting[2 * slot + 1] = right;
    }
    return out;
  }
}
