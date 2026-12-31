// Where on a video the apps put nothing: on a phone, Shorts and Reels cover the
// rest with their buttons, the name and the description.

// What stays covered on a full screen of 1080 x 1920 by an ordinary post, as
// measured in the apps on tall phones in November 2026 by
// merginit.com/tools/safe-zone-checker. YouTube and Meta only publish it for ads,
// which cover 672 at the bottom. buttons: the column of them at the right, inside
// the rest, and where it begins; it ends at the bottom.
const SCREEN = { width: 1080, height: 1920 };
const COVERED = {
  shorts: { top: 230, bottom: 290, left: 70, right: 70, buttons: { width: 150, top: 1000 } },
  reels: { top: 240, bottom: 380, left: 80, right: 80, buttons: { width: 120, top: 890 } },
};
const EDGE = 0.04; // always kept free along the picture's edges, of its shorter side

// Whether the apps show a picture of this size as a Short or Reel.
export const isShort = ({ width, height }) => width <= height;

// The free part of a picture, as fractions of its width and height. From
// buttons.top down it only reaches to buttons.left. app: "shorts" or "reels", or
// else it is free in both.
export function safeArea({ width, height }, app) {
  const covered = COVERED[app] ? [COVERED[app]] : Object.values(COVERED);
  const most = (of) => Math.max(...covered.map(of));
  const edge = EDGE * Math.min(width, height);
  // The picture fills the phone's width or height and sits in the middle, so a
  // square one has bars above and below that take up some of what is covered.
  const scale = Math.min(SCREEN.width / width, SCREEN.height / height);
  const bars = { x: (SCREEN.width / scale - width) / 2, y: (SCREEN.height / scale - height) / 2 };
  const free = (side, bar) => {
    return Math.max(edge, isShort({ width, height }) ? most((app) => app[side]) / scale - bar : 0);
  };
  const buttons = isShort({ width, height }) ? {
    left: 1 - (most((app) => app.right + app.buttons.width) / scale - bars.x) / width,
    top: (-most((app) => -app.buttons.top) / scale - bars.y) / height,
  } : { left: 1 - edge / width, top: 1 - edge / height };
  return {
    buttons,
    left: free("left", bars.x) / width, right: 1 - free("right", bars.x) / width,
    top: free("top", bars.y) / height, bottom: 1 - free("bottom", bars.y) / height,
  };
}
