// Small pictures of the chosen videos.

import { openVideo } from "./cutter.js";

const HEIGHT = 108; // twice what the page shows, for sharp screens
const pictures = new WeakMap(); // file -> canvas, blank until its picture is ready
let queue = Promise.resolve(); // one after another: many files at once would fight over the decoder

// The canvas for a file, filled in later. isWanted() is asked just before the
// work starts; a file that cannot be read keeps a blank one.
export function thumbnail(file, isWanted) {
  if (!pictures.has(file)) {
    const canvas = document.createElement("canvas");
    pictures.set(file, canvas);
    queue = queue.then(async () => {
      if (isWanted()) await fill(canvas, file);
      else pictures.delete(file);
    }).catch(() => {}); // the reason is given once the videos are processed
  }
  return pictures.get(file);
}

async function fill(canvas, file) {
  const video = await openVideo(file, { onlyStart: true });
  try {
    const size = { width: Math.round((HEIGHT * video.width) / video.height), height: HEIGHT };
    const time = video.firstTimestamp + Math.min(1, video.duration / 2);
    for await (const frame of video.frames([time], size)) {
      if (!frame) continue;
      Object.assign(canvas, size);
      canvas.getContext("2d").drawImage(frame.canvas, 0, 0);
      canvas.classList.add("ready");
    }
  } finally {
    video.input.dispose();
  }
}
