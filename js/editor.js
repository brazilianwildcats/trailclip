// The page where a video is watched, trimmed and written on before it is made.
// What plays is a draft that holds every clip with some room at both ends.

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "../vendor/mediabunny.min.mjs";
import { cssFont, drawCaptions, drawTag, FONTS, nameOf } from "./caption.js";
import { language, msg, onLanguage, say, stored, unsay } from "./i18n.js";
import { isShort, safeArea } from "./safezone.js";
import { clipOn, elapsed, endAt, layOut, lengthOf, lightAt, moved, startAt } from "./trim.js";

const $ = (id) => document.getElementById(id);
const player = $("player"), overlay = $("caption"), track = $("track");
const FRAME = 1 / 30; // seconds
const TILE = { width: 48, height: 56 }; // of the film behind the bar, in CSS pixels

let open = null; // what is on the page
let wanted = null; // where the player goes once it is done with its last jump

// draft: the video to play; clips: see trim.js, with `file` for the name of
// each; videos: all the footage; size: of the finished picture; changed():
// called after every edit, with false if it was none by hand.
export function openEditor({ draft, clips, videos, size, changed }) {
  const input = new Input({ source: new BlobSource(draft), formats: ALL_FORMATS });
  open = { clips, changed, input, footage: layOut(videos), url: URL.createObjectURL(draft), index: 0, films: [], written: false };

  $("editor").classList.toggle("wide", size.width > 1.2 * size.height);
  $("editor").style.setProperty("--ratio", size.width / size.height);
  Object.assign(overlay, size);
  for (const text of texts) {
    if (text.untouched) say(text.words, msg(text.example), "value");
    else text.words.value = "";
    text.size.value = text.size.defaultValue;
    text.spot = text.start;
    useFont(text);
  }
  usePlaces();

  $("clips").hidden = $("clips-label").hidden = clips.length < 2;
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

// The texts as a picture to lay over the video, or null if there are none.
export async function captionLayer() {
  await Promise.all([tagReady, ...texts.map((text) => text.fontReady)]); // or the letters would change halfway through the file
  return open.written ? overlay : null;
}

// ---- playing --------------------------------------------------------------

const clip = () => open.clips[open.index];
const now = () => wanted ?? player.currentTime;

// The end fades out as it will in the file, but only while it plays: whoever trims
// or writes sees the picture as it is.
function shine(light) {
  $("fade").style.opacity = 1 - light;
  player.volume = light;
}

// While something is dragged there are more jumps than the player can make.
function seek(time) {
  shine(1);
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
    shine(lightAt(lengthOf(open.clips) - elapsed(open.clips, open.index, player.currentTime)));
    if (on === open.clips.length) {
      player.pause();
      shine(0);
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
  showParts();
  showHead();
}

// What is kept of all the footage, below the picture. Only to look at.
function showParts() {
  const { place, borders } = open.footage, percent = (share) => 100 * share + "%";
  const mark = (name, left, width = "") => {
    const element = document.createElement("i");
    element.className = name;
    Object.assign(element.style, { left, width });
    return element;
  };
  const kept = (name) => open.clips.map(({ video, start, end }) => mark(name, percent(place(video, start)), percent(place(video, end) - place(video, start))));
  const played = document.createElement("div");
  played.className = "played";
  played.append(...kept("part"));
  $("parts").replaceChildren(...kept("part"), played, ...(borders.length < 30 ? borders : []).map((at) => mark("border", percent(at))), mark("now", "var(--now)"));
}

function showHead() {
  const { video, from, to, at } = clip(), time = now();
  $("parts").style.setProperty("--now", 100 * open.footage.place(video, from + time - at) + "%");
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

// ---- the texts ------------------------------------------------------------

// index.html has the fields of the first text, and the handle it is dragged by.
// The other text gets copies, made before app.js puts the page in its language.
const block = document.querySelector(".text"), handle = document.querySelector(".grip");
block.querySelector("[name=font]").replaceChildren(...Object.entries(FONTS).map(([font, { family }]) => {
  const option = new Option(family, font);
  option.style.font = cssFont(font, 18);
  return option;
}));
const second = { block: block.cloneNode(true), grip: handle.cloneNode(true) };
block.after(second.block);
handle.after(second.grip);

// example: what is written there until somebody changes it; place: chosen at first; start: where the text is once it is free, unless it
// was at the top or bottom before; spot: where it is now.
const texts = [
  { block, grip: handle, example: "exampleOne", place: "top", start: { x: 0.5, y: 0.3 } },
  { ...second, example: "exampleTwo", place: "bottom", start: { x: 0.5, y: 0.5 } },
].map(({ block, grip, example, place, start }, i) => {
  const [words, font, size, where, clear] = ["words", "font", "size", "place", "clear"].map((name) => block.querySelector(`[name=${name}]`));
  where.value = place;
  say(block.querySelector("span"), msg("text", { number: i + 1 }));
  say(block, msg("text", { number: i + 1 }), "ariaLabel");
  say(clear, msg("clearText", { number: i + 1 }), "title");
  return { words, font, size, place: where, clear, grip, example, untouched: true, start, spot: start, fontReady: null };
});

// A font is fetched when it is first used. Until then, and if it cannot be had,
// the text shows in the system's own.
function useFont(text) {
  const font = text.font.value;
  text.font.style.fontFamily = `"${FONTS[font].family}"`;
  text.fontReady = document.fonts.load(cssFont(font, 16)).catch((err) => console.warn("No font", err)).then(() => { if (open) write(); });
}

// The dashed line around what the apps leave free, with a corner cut out for
// their buttons.
function showSafe({ left, top, right, bottom, buttons }) {
  const size = overlay, svg = $("safe");
  const points = [[left, top], [right, top], [right, buttons.top], [buttons.left, buttons.top], [buttons.left, bottom], [left, bottom]];
  const line = points.map(([x, y]) => `${x * size.width} ${y * size.height}`).join("L");
  svg.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
  const [shade, dashes] = svg.children;
  shade.setAttribute("d", `M0 0H${size.width}V${size.height}H0ZM${line}Z`);
  dashes.setAttribute("d", `M${line}Z`);
}

function usePlaces() {
  const free = texts.some(({ place }) => place.value === "free");
  $("place-hint").hidden = !free;
  $("app-field").hidden = !isShort(overlay);
  say($("place-hint"), msg(isShort(overlay) ? "freeHint" : "moveText"));
  write();
}

function write() {
  shine(1);
  const context = overlay.getContext("2d");
  context.clearRect(0, 0, overlay.width, overlay.height);
  const tag = { name: nameOf($("tag").value), color: $("tag-color").value, background: $("tag-background").value };
  const area = safeArea(overlay, $("app").value);
  const corner = drawTag(context, tag, area);
  const boxes = drawCaptions(context, texts.map(({ words, font, size, place, spot }) => (
    { text: words.value, font: font.value, size: Number(size.value), place: place.value, ...spot }
  )), corner, area);
  open.written = Boolean(corner) || boxes.some(Boolean);
  texts.forEach((text, i) => {
    const box = boxes[i], { grip } = text;
    text.clear.hidden = !text.words.value;
    grip.hidden = !box || text.place.value !== "free";
    if (!box) return;
    text.spot = { x: box.x, y: box.y }; // the text can be dragged on from here
    Object.assign(grip.style, {
      left: 100 * (box.x - box.width / 2) + "%", top: 100 * (box.y - box.height / 2) + "%",
      width: 100 * box.width + "%", height: 100 * box.height + "%",
    });
  });
  showSafe(area);
  $("safe").classList.toggle("on", isShort(overlay) && texts.some(({ grip }) => !grip.hidden));
}
function rewrite() {
  write();
  open.changed();
}
onLanguage(() => {
  if (!open || !texts.some(({ untouched }) => untouched)) return;
  write(); // the examples are in the new language
  open.changed(false);
});

for (const text of texts) {
  const { words, font, size, place, clear, grip } = text;
  words.oninput = () => {
    text.untouched = false;
    unsay(words, "value");
    rewrite();
  };
  words.onfocus = words.onclick = () => { if (text.untouched) words.select(); }; // typing replaces the example
  clear.onclick = () => {
    words.value = "";
    words.oninput();
    words.focus();
  };
  size.oninput = rewrite;
  font.onchange = () => { useFont(text); open.changed(); };
  place.onchange = () => { usePlaces(); open.changed(); };

  draggable(grip, (e) => {
    const { width, height } = overlay.getBoundingClientRect();
    const off = { x: text.spot.x - e.clientX / width, y: text.spot.y - e.clientY / height };
    return (e) => {
      text.spot = { x: off.x + e.clientX / width, y: off.y + e.clientY / height };
      rewrite();
    };
  });
  grip.onclick = (e) => e.stopPropagation(); // the picture below it plays and pauses
  grip.onkeydown = (e) => {
    const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (!by) return;
    e.preventDefault();
    text.spot = { x: text.spot.x + by[0], y: text.spot.y + by[1] };
    rewrite();
  };
}

// ---- the name in the corner -----------------------------------------------

const tagReady = document.fonts.load(cssFont("montserrat", 16)).catch(() => {}).then(() => { if (open) write(); });
const KEPT = ["tag", "tag-color", "tag-background", "app"];

// It is the same in every video somebody makes, and so is where they post them:
// both are remembered.
const remembered = stored((storage) => JSON.parse(storage.getItem("tag"))) ?? {};
for (const id of KEPT) {
  if (typeof remembered[id] === "string") $(id).value = remembered[id];
  if (!$(id).value && id === "app") $(id).value = "both";
  $(id).oninput = () => {
    stored((storage) => storage.setItem("tag", JSON.stringify(Object.fromEntries(KEPT.map((id) => [id, id === "tag" ? nameOf($(id).value) : $(id).value])))));
    rewrite();
  };
}
$("tag").onchange = () => { $("tag").value = nameOf($("tag").value); }; // the field has its own @
