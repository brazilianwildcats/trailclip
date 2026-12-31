// The page where a video is watched, trimmed and written on before it is made.
// What plays is a draft that holds every clip with some room at both ends.

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "../vendor/mediabunny.min.mjs";
import { cssFont, drawCaption, FONTS } from "./caption.js";
import { language, msg, say } from "./i18n.js";
import { isShort, safeArea } from "./safezone.js";
import { clipOn, elapsed, endAt, lengthOf, moved, startAt } from "./trim.js";

const $ = (id) => document.getElementById(id);
const player = $("player"), overlay = $("caption"), grip = $("grip"), track = $("track");
const FRAME = 1 / 30; // seconds
const TILE = { width: 48, height: 56 }; // of the film behind the bar, in CSS pixels

let open = null; // what is on the page
let wanted = null; // where the player goes once it is done with its last jump
let fontReady = null; // a promise

// draft: the video to play; clips: see trim.js, with `file` for the name of
// each; size: of the finished picture; changed(): called after every edit.
export function openEditor({ draft, clips, size, changed }) {
  const input = new Input({ source: new BlobSource(draft), formats: ALL_FORMATS });
  open = { clips, changed, input, url: URL.createObjectURL(draft), index: 0, films: [], written: false, spot: { x: 0.5, y: 0.5 } };

  $("editor").classList.toggle("wide", size.width > 1.2 * size.height);
  $("editor").style.setProperty("--ratio", size.width / size.height);
  Object.assign(overlay, size);
  $("text").value = "";
  $("text-size").value = $("text-size").defaultValue;
  for (const [side, share] of Object.entries(safeArea(size))) {
    $("safe").style[side] = 100 * (side === "right" || side === "bottom" ? 1 - share : share) + "%";
  }
  useFont();
  usePlace();

  $("clips").hidden = clips.length < 2;
  $("clips").replaceChildren(...clips.map((clip, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = i + 1;
    say(button, msg("clip", { number: i + 1, name: clip.file }), "title");
    button.onclick = () => { select(i); seek(startAt(clip)); };
    return button;
  }));
  player.src = open.url;
  select(0);
  seek(startAt(clips[0]));
  showPlaying();
}

export function closeEditor() {
  if (!open) return;
  const { input, url } = open;
  open = wanted = null;
  player.pause();
  player.removeAttribute("src");
  player.load();
  input.dispose();
  URL.revokeObjectURL(url);
  $("film").replaceChildren();
}

export const pauseEditor = () => player.pause();

// The text as a picture to lay over the video, or null if there is none.
export async function captionLayer() {
  await fontReady; // or the letters would change halfway through the file
  return open.written ? overlay : null;
}

// ---- playing --------------------------------------------------------------

const clip = () => open.clips[open.index];
const now = () => wanted ?? player.currentTime;

// While something is dragged there are more jumps than the player can make.
function seek(time) {
  if (player.readyState && !player.seeking) player.currentTime = time;
  else wanted = time;
  showHead();
}
player.onseeked = player.onloadeddata = () => {
  if (wanted === null) return;
  player.currentTime = wanted;
  wanted = null;
};

function togglePlaying() {
  if (!player.paused) return player.pause();
  const time = now(), last = open.clips.length - 1;
  if (open.index === last && time >= endAt(clip()) - 0.1) {
    select(0);
    seek(startAt(clip()));
  } else if (time < startAt(clip()) - FRAME) {
    seek(startAt(clip()));
  }
  player.play().catch(() => {}); // stopped again before it began
}

// Jumps over what is trimmed away.
function step() {
  if (!open) return;
  if (!player.paused && wanted === null) {
    const on = clipOn(open.clips, open.index, player.currentTime);
    if (on === open.clips.length) {
      player.pause();
    } else if (on !== open.index) {
      select(on);
      if (Math.abs(startAt(clip()) - player.currentTime) > FRAME) player.currentTime = startAt(clip());
    }
  }
  showHead();
}
function everyFrame() {
  step();
  if (open && !player.paused) requestAnimationFrame(everyFrame);
}
player.ontimeupdate = step; // also in a hidden tab, which gets no frames
player.onplay = () => { showPlaying(); everyFrame(); };
player.onpause = showPlaying;

function showPlaying() {
  $("play").classList.toggle("playing", !player.paused);
  say($("play"), msg(player.paused ? "play" : "pause"), "ariaLabel");
}
$("play").onclick = $("stage").onclick = togglePlaying;

// ---- the bar --------------------------------------------------------------

// 0:07.4
function precise(seconds) {
  const tenths = Math.round(seconds * 10);
  const digits = { minimumIntegerDigits: 2, minimumFractionDigits: 1 };
  return () => `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toLocaleString(language(), digits)}`;
}

function select(index) {
  open.index = index;
  [...$("clips").children].forEach((button, i) => button.setAttribute("aria-pressed", i === index));
  open.films[index] ??= film(open, clip());
  $("film").replaceChildren(open.films[index]);
  showCut();
}

function showCut() {
  const { from, to, start, end } = clip();
  const percent = (t) => (100 * (t - from)) / (to - from) + "%";
  track.style.setProperty("--start", percent(start));
  track.style.setProperty("--end", percent(end));
  for (const [edge, t, key] of [["start", start, "cutStart"], ["end", end, "cutEnd"]]) {
    const message = msg(key, { time: precise(t) });
    say($(`${edge}-time`), message);
    say($(`cut-${edge}`), message, "ariaLabel");
    for (const [name, value] of [["min", from], ["max", to], ["now", t]]) $(`cut-${edge}`).setAttribute(`aria-value${name}`, value.toFixed(1));
  }
  showHead();
}

function showHead() {
  const { from, to, at } = clip(), time = now();
  const share = Math.max(0, Math.min(1, (time - at) / (to - from)));
  track.style.setProperty("--head", 100 * share + "%");
  say($("time"), msg("position", { time: precise(elapsed(open.clips, open.index, time)), length: precise(lengthOf(open.clips)) }));
}

// A strip of pictures from a clip, filled in as they get ready.
function film(shown, { at, from, to }) {
  const count = Math.max(1, Math.round(track.offsetWidth / TILE.width));
  const width = 2 * TILE.width, height = 2 * TILE.height;
  const canvas = document.createElement("canvas");
  canvas.width = count * width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  const times = Array.from({ length: count }, (_, i) => at + ((i + 0.5) / count) * (to - from));
  (async () => {
    const sink = new CanvasSink(await shown.input.getPrimaryVideoTrack(), { width, height, fit: "cover" });
    let i = 0;
    for await (const still of sink.canvasesAtTimestamps(times)) {
      if (open !== shown) return;
      if (still) context.drawImage(still.canvas, i * width, 0);
      i++;
    }
  })().catch((err) => { if (open === shown) console.warn("No pictures behind the bar", err); }); // the bar works without them
  return canvas;
}

// begin(event) returns what to do with every move until the pointer is let go.
function draggable(element, begin) {
  element.onpointerdown = (e) => {
    if (e.button) return;
    e.stopPropagation();
    const move = begin(e);
    element.setPointerCapture(e.pointerId);
    element.onpointermove = move;
    element.onpointerup = element.onpointercancel = () => { element.onpointermove = null; };
  };
}

function timeUnder(e) {
  const { left, width } = track.getBoundingClientRect(), { from, to } = clip();
  return from + ((e.clientX - left) / width) * (to - from);
}

for (const edge of ["start", "end"]) {
  const handle = $(`cut-${edge}`);
  const cut = (t) => {
    player.pause();
    clip()[edge] = moved(clip(), edge, t);
    seek(edge === "start" ? startAt(clip()) : endAt(clip()) - FRAME); // shows the first or last picture that is kept
    showCut();
    open.changed();
  };
  draggable(handle, (e) => {
    const off = clip()[edge] - timeUnder(e);
    return (e) => cut(timeUnder(e) + off);
  });
  handle.onkeydown = (e) => {
    const by = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    cut(clip()[edge] + by);
  };
}

draggable(track, (e) => {
  const look = (e) => {
    const { at, from, start, end } = clip();
    seek(at - from + Math.max(start, Math.min(end - FRAME, timeUnder(e))));
  };
  look(e);
  return look;
});

// ---- the text -------------------------------------------------------------

$("font").replaceChildren(...Object.entries(FONTS).map(([font, { family }]) => {
  const option = new Option(family, font);
  option.style.font = cssFont(font, 18);
  return option;
}));

// A font is fetched when it is first used. Until then, and if it cannot be had,
// the text shows in the system's own.
function useFont() {
  const font = $("font").value;
  $("font").style.fontFamily = `"${FONTS[font].family}"`;
  fontReady = document.fonts.load(cssFont(font, 16)).catch((err) => console.warn("No font", err)).then(() => { if (open) write(); });
}

function usePlace() {
  const free = $("place").value === "free";
  const hint = isShort(overlay) ? (free ? "freeHint" : "placeHint") : free ? "moveText" : null;
  $("place-hint").hidden = !hint;
  if (hint) say($("place-hint"), msg(hint));
  write();
}

function write() {
  const context = overlay.getContext("2d"), place = $("place").value;
  context.clearRect(0, 0, overlay.width, overlay.height);
  const box = drawCaption(context, { text: $("text").value, font: $("font").value, size: Number($("text-size").value), place, ...open.spot });
  open.written = Boolean(box);
  grip.hidden = !box || place !== "free";
  $("safe").hidden = grip.hidden || !isShort(overlay);
  if (!box) return;
  open.spot = { x: box.x, y: box.y }; // the text can be dragged on from here
  Object.assign(grip.style, {
    left: 100 * (box.x - box.width / 2) + "%", top: 100 * (box.y - box.height / 2) + "%",
    width: 100 * box.width + "%", height: 100 * box.height + "%",
  });
}
function rewrite() {
  write();
  open.changed();
}
$("text").oninput = $("text-size").oninput = rewrite;
$("font").onchange = () => { useFont(); open.changed(); };
$("place").onchange = () => { usePlace(); open.changed(); };

draggable(grip, (e) => {
  const { width, height } = overlay.getBoundingClientRect();
  const off = { x: open.spot.x - e.clientX / width, y: open.spot.y - e.clientY / height };
  return (e) => {
    open.spot = { x: off.x + e.clientX / width, y: off.y + e.clientY / height };
    rewrite();
  };
});
grip.onclick = (e) => e.stopPropagation(); // the picture below it plays and pauses
grip.onkeydown = (e) => {
  const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
  if (!by) return;
  e.preventDefault();
  open.spot = { x: open.spot.x + by[0], y: open.spot.y + by[1] };
  rewrite();
};
