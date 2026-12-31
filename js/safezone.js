// Where on a video the apps put nothing: on a phone, Shorts and Reels cover the
// rest with their buttons, the name and the description.

// What stays covered on a full screen of 1080 x 1920. Both are published for
// ads, which carry a button more than other videos do.
const SCREEN = { width: 1080, height: 1920 };
const COVERED = [
  { top: 288, bottom: 672, left: 48, right: 192 }, // YouTube: support.google.com/google-ads/answer/9128498
  { top: 0.14 * 1920, bottom: 0.35 * 1920, left: 0.06 * 1080, right: 0.06 * 1080 }, // Meta: facebook.com/business/ads-guide/update/image/instagram-reels
];
const EDGE = 0.06; // always kept free along the picture's edges, of its shorter side

// Whether the apps show a picture of this size as a Short or Reel.
export const isShort = ({ width, height }) => width <= height;

// The free part of a picture, as fractions of its width and height.
export function safeArea({ width, height }) {
  const edge = EDGE * Math.min(width, height);
  // The picture fills the phone's width or height and sits in the middle, so a
  // square one has bars above and below that take up some of what is covered.
  const scale = Math.min(SCREEN.width / width, SCREEN.height / height);
  const bars = { x: (SCREEN.width / scale - width) / 2, y: (SCREEN.height / scale - height) / 2 };
  const free = (side, bar) => {
    const covered = isShort({ width, height }) ? Math.max(...COVERED.map((app) => app[side])) / scale - bar : 0;
    return Math.max(edge, covered);
  };
  return {
    left: free("left", bars.x) / width, right: 1 - free("right", bars.x) / width,
    top: free("top", bars.y) / height, bottom: 1 - free("bottom", bars.y) / height,
  };
}
