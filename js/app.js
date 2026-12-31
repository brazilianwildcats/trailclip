import { Joiner, SHAPES, cropTo, openVideo, outputSize, soundGain, videoCodecFor } from "./cutter.js";
import { loadDetector } from "./detector.js";
import { captionLayer, closeEditor, openEditor, pauseEditor } from "./editor.js";
import { cameraPath, filling, trackAnimal } from "./follow.js";
import { loadHeadFinder } from "./head.js";
import { explain, language, msg, say, startLanguage, translate, unsay } from "./i18n.js";
import { SAMPLE_INTERVAL, scanSettings, scanVideo } from "./scan.js";
import { buildSegments } from "./segments.js";
import { FIXED_STRIP, NO_STRIP, findStrip } from "./strip.js";
import { thumbnail } from "./thumbs.js";
import { lengthOf, roomFor } from "./trim.js";

const $ = (id) => document.getElementById(id);
startLanguage($("language"));

const views = { start: $("view-start"), progress: $("view-progress"), result: $("view-result") };
const SCAN_SHARE = 0.6; // of each file's slice of the progress bar; the rest is cutting
const SHORT_LIMIT = 180; // seconds; the longest YouTube takes as a Short
let chosen = [];
let run = null; // { cancelled } while footage is being processed
let detectorReady = null; // loaded once, reused for later batches
let headFinderReady = null; // the same, but only once an animal is large enough to need it
let result = null; // what is in the editor, and the file made from it

class Cancelled extends Error {}
class NothingReadable extends Error {
  constructor(explanation) {
    super(translate(explanation));
    this.explanation = explanation;
  }
}

function show(name, state) {
  for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
  document.body.dataset.state = state;
  // Whoever uses the keyboard or a screen reader goes on from here.
  [...views[name].querySelectorAll("h2, #ask")].find((element) => element.offsetParent)?.focus({ preventScroll: true });
}

function span(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return msg("seconds", { s });
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? msg("hours", { h, m: String(m).padStart(2, "0") }) : msg("minutes", { m, s: String(r).padStart(2, "0") });
}

function bytes(n) {
  const digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  if (n >= 1e9) return msg("gigabytes", { n: () => (n / 1e9).toLocaleString(language(), digits) });
  if (n >= 1e6) return msg("megabytes", { n: Math.round(n / 1e6) });
  return msg("kilobytes", { n: Math.max(1, Math.round(n / 1e3)) });
}

const clipCount = (count) => msg(count === 1 ? "clipsOne" : "clipsOther", { count });
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

// ---- choosing files -------------------------------------------------------

const VIDEO = /\.(mp4|m4v|mov|avi|mkv|webm|mts|m2ts|ts|3gp|mpe?g|wmv|asf)$/i;
const isVideo = ({ name, type }) => type.startsWith("video/") || VIDEO.test(name);

function addFiles(list) {
  const files = [...list].filter(({ name }) => !name.startsWith(".")); // those hide what a Mac notes down
  const videos = files.filter(isVideo);
  for (const file of videos) {
    if (!chosen.some((f) => f.name === file.name && f.size === file.size)) chosen.push(file);
  }
  chosen.sort(byName);
  startError(videos.length < files.length ? msg("leftOut", { count: files.length - videos.length }) : "");
  renderChosen();
  if (videos.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $("tick").animate({ transform: ["scale(0.3)", "scale(1.25)", "scale(1)"] }, { duration: 350, easing: "ease-out" });
  }
}

function renderChosen() {
  const list = $("chosen"), count = chosen.length;
  $("drop").classList.toggle("filled", count > 0);
  say($("got"), count ? msg(count === 1 ? "videosOne" : "videosOther", { count }) : "");
  say($("got-size"), count ? bytes(chosen.reduce((sum, file) => sum + file.size, 0)) : "");
  list.replaceChildren();
  chosen.forEach((file, i) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = name.title = file.name;
    const size = document.createElement("span");
    size.className = "size";
    say(size, bytes(file.size));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    say(remove, msg("removeFile", { name: file.name }), "ariaLabel");
    remove.onclick = () => { chosen.splice(i, 1); renderChosen(); };
    li.append(thumbnail(file, () => !run && chosen.includes(file)), name, size, remove);
    list.append(li);
  });
  $("go").disabled = count === 0;
}

function startError(message) {
  say($("start-error"), message);
  $("start-error").hidden = !message;
}

$("picker").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
$("ask").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("picker").click(); } };

// Files can be dropped anywhere on the start page. Anywhere else the browser is
// still kept from leaving the page to show them.
const canDrop = (e) => !views.start.hidden && e.dataTransfer.types.includes("Files");
window.addEventListener("dragover", (e) => { e.preventDefault(); $("drop").classList.toggle("over", canDrop(e)); });
window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
window.addEventListener("drop", (e) => {
  e.preventDefault();
  $("drop").classList.remove("over");
  if (!canDrop(e)) return;
  const items = [...e.dataTransfer.items].filter(({ kind }) => kind === "file");
  const dropped = items.map((item) => item.webkitGetAsEntry?.() ?? item.getAsFile());
  Promise.all(dropped.map(filesIn)).then((lists) => addFiles(lists.flat()), (err) => startError(explain(err)));
});

// The files in what was dropped, which may be a folder of a memory card.
async function filesIn(entry) {
  if (entry instanceof File) return [entry];
  if (entry.isFile) return [await new Promise((resolve, reject) => entry.file(resolve, reject))];
  const reader = entry.createReader(), files = [];
  for (;;) {
    const some = await new Promise((resolve, reject) => reader.readEntries(resolve, reject)); // a part at a time
    if (!some.length) return files;
    for (const one of some) files.push(...(await filesIn(one)));
  }
}

$("shape").onchange = () => { $("strip").disabled = !SHAPES[$("shape").value]; };
$("shape").onchange(); // a reloaded page may come back with another choice

$("go").onclick = () => process(chosen.slice());

// ---- processing -----------------------------------------------------------

function setProgress(title, percent, message, found) {
  say($("progress-title"), msg(title));
  $("bar-fill").style.width = Math.min(100, percent).toFixed(1) + "%";
  $("bar-fill").parentElement.setAttribute("aria-valuenow", Math.round(percent));
  say($("progress-message"), message ?? "");
  say($("progress-found"), found ?? "");
}

// The detector, or null plus the reason animal detection is unavailable.
function getDetector() {
  detectorReady ??= loadDetector().then(
    (detector) => ({ detector, note: detector.backend === "wasm" ? msg("slowMode") : null }),
    (err) => {
      detectorReady = null; // allow a retry next time
      return { detector: null, note: msg("noModel", { reason: explain(err) }) };
    },
  );
  return detectorReady;
}

// Without the head the camera goes by where the animal walks, so a failure here
// stops nothing and nobody is told.
async function findHead(frame, animal) {
  const noHead = (err) => console.warn("No head looked for", err);
  headFinderReady ??= loadHeadFinder().catch(noHead);
  return (await headFinderReady)?.find(frame, animal).catch(noHead);
}

async function process(files) {
  const current = run = { cancelled: false };
  const isCancelled = () => current.cancelled;
  const check = () => { if (current.cancelled) throw new Cancelled(); };
  const videos = [];
  let joiner = null;

  show("progress", "working");
  setProgress("gettingReady", 0, msg("opening"));
  try {
    const warnings = [];
    for (const file of files.sort(byName)) {
      try {
        videos.push(await openVideo(file));
      } catch (err) {
        warnings.push(msg("skipped", { name: file.name, reason: explain(err) }));
      }
      check();
    }
    if (!videos.length) throw new NothingReadable(warnings.length ? warnings : msg("nothingToRead"));

    setProgress("gettingReady", 0, msg("loadingModel"));
    const { detector, note } = await getDetector();
    check();

    const settings = scanSettings(Number($("sensitivity").value), $("keep-people").checked);
    const padBefore = Number($("pad-before").value) || 0;
    const padAfter = Number($("pad-after").value) || 0;
    const shapeName = $("shape").value;
    const shape = SHAPES[shapeName]; // none for the shape of the original
    await videoCodecFor(outputSize(videos[0], shape)); // or all the looking would be for nothing
    const stripChoice = $("strip").value;
    const withAudio = videos.some((v) => v.audioSamples);
    const total = videos.reduce((sum, v) => sum + v.duration, 0);
    const clips = [];
    let done = 0; // seconds of source footage fully handled
    let failed = 0; // videos

    for (const [i, video] of videos.entries()) {
      const label = videos.length > 1 ? msg("fileOf", { name: video.name, number: i + 1, count: videos.length }) : video.name;
      const found = () => clips.length
        ? msg("foundSoFar", { clips: clipCount(clips.length), length: span(lengthOf(clips)) })
        : "";

      try {
        const hits = await scanVideo(video, detector, settings, {
          findHead: shape && findHead,
          wide: shape && filling(cropTo(shape, video, FIXED_STRIP).share),
          isCancelled,
          onProgress: (f) => setProgress("looking", (100 * (done + video.duration * SCAN_SHARE * f)) / total, label, found()),
        });
        check();

        const kept = buildSegments(hits.map((hit) => hit.t), video.duration, { sampleInterval: SAMPLE_INTERVAL, padBefore, padAfter });
        let strip = NO_STRIP, crop = null;
        if (shape && kept.length) {
          if (stripChoice === "cut") strip = FIXED_STRIP;
          else if (stripChoice === "auto") strip = await findStrip(video);
          crop = cropTo(shape, video, strip);
        }
        const gain = await soundGain(video, kept, { isCancelled });
        check();
        const rooms = roomFor(kept, video.duration);
        for (const [k, { start, end }] of kept.entries()) {
          joiner ??= await Joiner.create(video, withAudio, { shape, draft: true });
          const { from, to } = rooms[k], at = joiner.length;
          const track = crop && trackAnimal(hits.filter((hit) => hit.t >= start && hit.t <= end));
          const path = crop && cameraPath(track, from, to, crop.share, strip.left);
          await joiner.addSegment(video, from, to, {
            crop,
            path,
            gain,
            isCancelled,
            onProgress: (f) => setProgress(
              "cutting",
              (100 * (done + video.duration * (SCAN_SHARE + ((1 - SCAN_SHARE) * (k + f)) / kept.length))) / total,
              label, found(),
            ),
          });
          check();
          clips.push({ file: video.name, video, from, to, start, end, at, crop, path, gain });
        }
      } catch (err) {
        // One damaged file does not cost the others.
        check();
        console.error(err);
        warnings.push(msg("skipped", { name: video.name, reason: err.explanation ?? msg("damaged") }));
        failed++;
        detectorReady = headFinderReady = null; // in case it was the graphics card
      }
      done += video.duration;
    }

    const notes = [note, ...warnings].filter(Boolean);
    if (failed === videos.length) throw new NothingReadable(warnings);
    if (!clips.length) return showEmpty(notes, total);

    if (!joiner.isCommon) notes.push(msg("unusualFormat"));
    setProgress("finishing", 100, msg("joining"));
    const draft = await joiner.finish();
    joiner = null;
    check();
    showResult({ draft, clips, videos, withAudio, total, notes, shapeName });
  } catch (err) {
    if (joiner) await joiner.cancel();
    if (err instanceof Cancelled) return;
    if (!(err instanceof NothingReadable)) console.error(err);
    showFailure(explain(err));
  } finally {
    if (result?.videos !== videos) for (const video of videos) video.input.dispose();
    if (run === current) run = null;
  }
}

$("cancel").onclick = () => {
  if (run) run.cancelled = true;
  run = null;
  if (result) show("result", "done");
  else {
    renderChosen(); // for the pictures that were not made yet
    show("start", "idle");
  }
};

const unsaved = () => Boolean(result?.touched && !result.file);
window.addEventListener("beforeunload", (e) => { if (run || unsaved()) e.preventDefault(); });

// ---- result ---------------------------------------------------------------

function showNotes(notes) {
  say($("notice"), notes);
  $("notice").hidden = notes.length === 0;
}

function showEmpty(notes, total) {
  showNotes(notes);
  $("result-done").hidden = true;
  $("result-empty").hidden = false;
  say($("empty-title"), msg("noAnimals"));
  say($("empty-detail"), msg("noAnimalsDetail", { length: span(total) }));
  show("result", "empty");
}

function showFailure(message) {
  showNotes([]);
  $("result-done").hidden = true;
  $("result-empty").hidden = false;
  say($("empty-title"), msg("wentWrong"));
  say($("empty-detail"), message);
  show("result", "error");
}

// The videos stay open: the file is made from them once it is asked for.
function showResult({ draft, clips, videos, withAudio, total, notes, shapeName }) {
  const shape = SHAPES[shapeName];
  result = { clips, videos, withAudio, total, notes, shape, shapeName, file: null, url: null, touched: false };
  say($("download"), msg(shape ? "downloadShort" : "downloadVideo"));
  $("result-done").hidden = false;
  $("result-empty").hidden = true;
  show("result", "done");
  edited();
  const changed = (byHand = true) => {
    result.touched ||= byHand;
    edited();
  };
  openEditor({ draft, clips, videos, size: outputSize(clips[0].video, shape), changed });
}

// Brings the page in line with what was just changed; a file made before that
// is no longer the right one.
function edited() {
  const { clips, total, notes, shape } = result, length = lengthOf(clips);
  say($("summary"), msg("summary", { kept: span(length), total: span(total), clips: clipCount(clips.length) }));
  showNotes(shape && length > SHORT_LIMIT
    ? [...notes, msg("tooLong", { length: span(length), limit: span(SHORT_LIMIT) })]
    : notes);
  forgetFile();
}

function forgetFile() {
  if (result.url) URL.revokeObjectURL(result.url);
  result.file = result.url = null;
  $("file-ready").hidden = true;
  unsay($("file-ready")); // its name cannot be translated any more
}

function fileName() {
  const { shape, shapeName } = result, today = new Date().toLocaleDateString("sv");
  const name = !shape ? translate(msg("fileName")) : shapeName === "9:16" ? "short" : `short-${shapeName.replace(":", "x")}`;
  return `${name}-${today}.mp4`;
}

$("download").onclick = async () => {
  if (!result.file && !(await makeFile())) return;
  const link = document.createElement("a");
  link.href = result.url;
  link.download = fileName();
  link.click();
  $("download").focus({ preventScroll: true });
};

// Returns whether there is a file now.
async function makeFile() {
  const { clips, shape, withAudio } = result, total = lengthOf(clips);
  const current = run = { cancelled: false };
  const isCancelled = () => current.cancelled;
  let joiner = null;

  pauseEditor();
  show("progress", "working");
  setProgress("creating", 0);
  try {
    joiner = await Joiner.create(clips[0].video, withAudio, { shape, caption: await captionLayer(), ending: total });
    for (const { video, start, end, crop, path, gain } of clips) {
      const before = joiner.length;
      await joiner.addSegment(video, start, end, {
        crop, path, gain, isCancelled,
        onProgress: (f) => setProgress("creating", (100 * (before + f * (end - start))) / total),
      });
      if (isCancelled()) return false;
    }
    const file = await joiner.finish();
    joiner = null;
    if (isCancelled()) return false;
    Object.assign(result, { file, url: URL.createObjectURL(file) });
    say($("file-ready"), msg("fileReady", { name: fileName, size: bytes(file.size) }));
    $("file-ready").hidden = false;
    show("result", "done");
    return true;
  } catch (err) {
    if (isCancelled()) return false;
    console.error(err);
    showNotes([msg("problem", { reason: explain(err) })]);
    show("result", "done");
    return false;
  } finally {
    if (joiner) await joiner.cancel();
    if (run === current) run = null;
  }
}

// Back to the start page, with the same videos or without any.
function leave(keepVideos) {
  if (unsaved() && !confirm(translate(msg("loseEdits")))) return;
  if (result) {
    forgetFile();
    closeEditor();
    for (const video of result.videos) video.input.dispose();
    result = null;
  }
  if (!keepVideos) chosen = [];
  renderChosen();
  startError("");
  show("start", "idle");
}
$("again").onclick = () => leave(false);
$("back").onclick = $("back-empty").onclick = () => leave(true);
