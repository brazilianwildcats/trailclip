// Where the cropped picture sits while it follows the animal. Pure logic.
// Positions and widths are fractions of the source picture's width.

const POINTS_PER_SECOND = 8; // of the camera path

// Picking the animal: how it may plausibly move from one sighting to the next.
const SPEED = 0.9; // picture widths per second that cost nothing...
const SPEED_REACH = 0.5; // ...but only over this many seconds
const DRIFT = 0.12; // extra reach per second it was out of sight
const JUMP = 8; // most it can cost to go on somewhere else entirely
const LOST = 2; // seconds out of sight after which coming back takes more than one frame
const LOOKBACK = 32; // sighted frames considered as the previous one
const STILL_WEIGHT = 0.4; // a box where nothing moved may well be a stump
const PART = 0.5; // share of the best score that a box needs to count as more of the same animal...
const SHARED = 0.35; // ...share of the narrower one's width that both must cover...
const MORE = 0.15; // ...and how much wider, as a share, it has to make the animal

// Moving the camera.
const SLACK = 0.05; // the animal may wander this far from the target without the camera reacting...
const SLACK_PULL = 0.002; // ...except for this much of the usual pull
const SMOOTHNESS = 8e-3; // against jerks
const STILLNESS = 0.02; // against moving at all
const EASING = 4; // rounds of averaging, so it also leaves the edge of the source gently
const HEADING = 0.06; // movement within 4 s that counts as walking somewhere
const HEAD_NEAR = 1; // seconds for which a head that was seen tells where it is
const LEAD = 0.3; // share of the picture kept between its edge and the front of an animal that fills it
const ROUNDS = 25;

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

// sightings: [{ t, animals: [{ score, x, w, moving, head }] }] in time order, x =
// centre, head = where that is, if known. Returns [{ t, x, w, head }]: the one run
// that adds up best as a single animal, so the camera does not flick to a stump or
// to a second animal.
export function trackAnimal(sightings) {
  const frames = [];
  let best = null;
  for (const { t, animals } of sightings) {
    const nodes = animals.map(({ x, w, score, moving, head = null }) => {
      const value = moving ? score : STILL_WEIGHT * score;
      const node = { t, x, w, head, moving, total: value, previous: null };
      const consider = (from, cost) => {
        if (from.total - cost + value > node.total) {
          node.total = from.total - cost + value;
          node.previous = from;
        }
      };
      if (best) consider(best, JUMP);
      for (const frame of frames.slice(-LOOKBACK)) for (const from of frame) consider(from, stepCost(from, node));
      return node;
    });
    if (!nodes.length) continue;
    frames.push(nodes);
    for (const node of nodes) if (!best || node.total > best.total) best = node;
  }
  const track = [];
  for (let node = best; node; node = node.previous) track.push({ t: node.t, x: node.x, w: node.w, head: node.head });
  return track.reverse();
}

function stepCost(from, to) {
  const gap = to.t - from.t;
  const moved = Math.abs(to.x - from.x);
  const tooFar = Math.max(0, moved - SPEED * Math.min(SPEED_REACH, gap) - DRIFT * gap);
  const resized = Math.max(0, Math.abs(to.w - from.w) - 0.6 * gap);
  return Math.min(JUMP, 12 * tooFar + 0.5 * moved + 1.5 * resized)
    + (from.moving && !to.moving ? 0.5 : 0)
    + (gap > LOST ? 1.5 : 0);
}

// The detector reports the same animal several times over; keep one box of each.
// boxes: [{ score, x, y, w, h, moving }], x and y the centre.
export function animalsIn(boxes) {
  const kept = [];
  for (const box of [...boxes].sort((a, b) => b.score - a.score)) {
    const same = kept.some((k) => Math.abs(k.x - box.x) < 0.5 * Math.min(k.w, box.w));
    if (!same) kept.push(box);
    if (kept.length === 5) break;
  }
  return kept.map((box) => whole(box, boxes));
}

// Of a large animal close by, it may see the body in one box and the head with
// some of the body in another. This is the box around all of it.
function whole(box, boxes) {
  let left = box.x - box.w / 2, right = box.x + box.w / 2, top = box.y - box.h / 2, bottom = box.y + box.h / 2;
  for (const { x, y, w, h, score, moving } of [...boxes].sort((a, b) => b.score - a.score)) {
    if (score < PART * box.score || (box.moving && !moving)) continue;
    const from = x - w / 2, to = x + w / 2;
    if (Math.min(to, right) - Math.max(from, left) <= SHARED * Math.min(w, right - left)) continue;
    if (Math.max(left - from, 0) + Math.max(to - right, 0) < MORE * (right - left)) continue;
    left = Math.min(left, from);
    right = Math.max(right, to);
    top = Math.min(top, y - h / 2);
    bottom = Math.max(bottom, y + h / 2);
  }
  return { ...box, x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
}

// How wide an animal has to be for its middle and its front not to fit the picture
// with room to spare.
export const filling = (cropWidth) => (1 - 2 * LEAD) * cropWidth;

// Centre of the picture from `start` to `end` (seconds), moving like a slowly
// panned camera: it all but rests while the animal only shifts about, and
// otherwise follows without sudden changes of speed.
// cropWidth: width of the cropped picture; left: how much of the source's left
// edge must stay out of it. Returns a path for positionAt().
export function cameraPath(track, start, end, cropWidth, left = 0) {
  const lowest = Math.min(left + cropWidth / 2, 0.5), highest = Math.max(1 - cropWidth / 2, 0.5);
  if (!track.length || cropWidth >= 1) return { start, points: [0.5, 0.5] };

  const count = Math.max(4, Math.ceil((end - start) * POINTS_PER_SECOND - 1e-6) + 1);
  const times = Array.from({ length: count }, (_, i) => start + i / POINTS_PER_SECOND);

  // Of an animal that fills the picture, show the front: the head where that was
  // seen, or else the end it walks towards. As a share of half its width, from the
  // middle: -1 is its left end, 1 its right end.
  let front = null;
  const fronts = times.map((t) => {
    const walked = between(track, t + 2, "x") - between(track, t - 2, "x");
    return (front = headNear(track, t) ?? (Math.abs(walked) > HEADING ? Math.sign(walked) : front));
  });
  const first = fronts.find((v) => v !== null) ?? 0;
  const reach = POINTS_PER_SECOND / 2;
  const target = times.map((t, i) => {
    let side = 0;
    for (let k = i - reach; k <= i + reach; k++) side += fronts[clamp(k, 0, count - 1)] ?? first;
    side /= 2 * reach + 1;
    const ahead = Math.max(0, (Math.abs(side) * between(track, t, "w")) / 2 - (0.5 - LEAD) * cropWidth);
    // Past the edge of the source by the slack, or else it would stop short of that edge.
    const past = Math.min(ahead, SLACK);
    return clamp(between(track, t, "x") + Math.sign(side) * ahead, lowest - past, highest + past);
  });

  // Least squares on "stay near the target", "third differences are small" and
  // "steps are small", solved again and again so that points inside the slack
  // hardly pull at all.
  const force = SMOOTHNESS * POINTS_PER_SECOND ** 6;
  const thirdDifference = [-1, 3, -3, 1];
  const bands = [0, 1, 2, 3].map(() => new Float64Array(count));
  for (let i = 0; i + 3 < count; i++) {
    for (let p = 0; p < 4; p++) for (let q = 0; q <= p; q++) bands[p - q][i + p] += force * thirdDifference[p] * thirdDifference[q];
  }
  const brake = STILLNESS * POINTS_PER_SECOND ** 2;
  for (let i = 0; i + 1 < count; i++) {
    bands[0][i] += brake;
    bands[0][i + 1] += brake;
    bands[1][i + 1] -= brake;
  }
  let path = Float64Array.from(target);
  for (let round = 0; round < ROUNDS; round++) {
    const weight = new Float64Array(count), goal = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const off = path[i] - target[i];
      weight[i] = Math.abs(off) <= SLACK ? SLACK_PULL : 1;
      goal[i] = target[i] + (Math.abs(off) > SLACK ? clamp(off, -SLACK, SLACK) : 0);
    }
    path = solveBanded([bands[0].map((v, i) => v + weight[i]), ...bands.slice(1)], goal.map((v, i) => v * weight[i]));
  }
  let points = Array.from(path, (v) => clamp(v, lowest, highest));
  for (let round = 0; round < EASING; round++) {
    points = points.map((v, i) => (points[Math.max(0, i - 1)] + 2 * v + points[Math.min(count - 1, i + 1)]) / 4);
  }
  return { start, points };
}

// Centre of the picture at time t: a cubic B-spline over the path's points, so
// speed and acceleration are continuous and it stays within their range.
export function positionAt({ start, points }, t) {
  const last = points.length - 1;
  const at = clamp((t - start) * POINTS_PER_SECOND, 0, last);
  const i = Math.min(last - 1, Math.floor(at)), f = at - i;
  const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((k) => points[clamp(k, 0, last)]);
  return ((1 - f) ** 3 * a + (3 * f ** 3 - 6 * f * f + 4) * b + (-3 * f ** 3 + 3 * f * f + 3 * f + 1) * c + f ** 3 * d) / 6;
}

// Where the head was seen around time t (the median), as cameraPath() counts it, or null.
function headNear(track, t) {
  const seen = track.filter((p) => Number.isFinite(p.head) && Math.abs(p.t - t) <= HEAD_NEAR).map((p) => (2 * (p.head - p.x)) / p.w);
  return seen.length ? clamp(seen.sort((a, b) => a - b)[seen.length >> 1], -1, 1) : null;
}

// Value of the track at time t, in a straight line between sightings.
function between(track, t, key) {
  if (t <= track[0].t) return track[0][key];
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (t <= b.t) return a[key] + ((b[key] - a[key]) * (t - a.t)) / (b.t - a.t);
  }
  return track[track.length - 1][key];
}

// Solves A x = b for a symmetric positive A with three bands beside the
// diagonal (bands[k][i] = A[i][i - k]), by Cholesky factorisation.
function solveBanded(bands, b) {
  const n = b.length;
  const L = bands.map((band) => Float64Array.from(band));
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    for (let k = Math.min(3, i); k >= 0; k--) {
      let sum = L[k][i];
      for (let q = k + 1; q <= Math.min(3, i); q++) sum -= L[q][i] * L[q - k][i - k];
      L[k][i] = k ? sum / L[0][i - k] : Math.sqrt(sum);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 1; k <= Math.min(3, i); k++) x[i] -= L[k][i] * x[i - k];
    x[i] /= L[0][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = 1; k <= 3 && i + k < n; k++) x[i] -= L[k][i + k] * x[i + k];
    x[i] /= L[0][i];
  }
  return x;
}
