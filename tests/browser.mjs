// End-to-end check in real Chrome: runs the page against real trail-cam clips.
// Footage goes in tests/footage/ (not in the repo). Set TRAILCUT_URL to test a
// deployed copy instead of the local files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { ALL_FORMATS, BlobSource, Input } from "../vendor/mediabunny.min.mjs";
import { serve } from "./serve.mjs";

const footage = (name) => fileURLToPath(new URL(`footage/${name}`, import.meta.url));
const server = process.env.TRAILCUT_URL ? null : await serve();
const url = process.env.TRAILCUT_URL ?? `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({
  channel: "chrome",
  headless: !process.env.HEADED,
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
});
const page = await browser.newPage({ locale: "en-US" }); // the page follows the browser's language
const problems = [];
page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
page.on("console", (msg) => { if (msg.type() === "error") problems.push(`console: ${msg.text()}`); });

async function finished(timeout = 600_000) {
  await page.waitForFunction(() => ["done", "empty", "error"].includes(document.body.dataset.state), null, { timeout });
  return page.evaluate(async () => {
    const text = (id) => document.getElementById(id).textContent;
    const state = document.body.dataset.state;
    const clips = [];
    if (state === "done") {
      for (const button of document.getElementById("clips").children) {
        button.click(); // shows the clip on the bar
        clips.push(`${button.title} from ${text("start-time").match(/\d+:\d+/)} to ${text("end-time").match(/\d+:\d+/)}`);
      }
    }
    return {
      state,
      clips,
      summary: document.getElementById("summary").textContent,
      notice: document.getElementById("notice").hidden ? "" : document.getElementById("notice").textContent,
      detail: document.getElementById("empty-detail").textContent,
    };
  });
}

// Makes and downloads the file, and looks into it.
async function download() {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 600_000 }), page.click("#download")]);
  const input = new Input({ source: new BlobSource(new Blob([readFileSync(await download.path())])), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const file = { name: download.suggestedFilename(), duration: await track.computeDuration(), size: [track.displayWidth, track.displayHeight], download };
  input.dispose();
  return file;
}

async function step(name, fn) {
  const started = Date.now();
  await fn();
  console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
}

try {
  await page.goto(url);
  console.log("WebGPU:", await page.evaluate(async () => !!(navigator.gpu && (await navigator.gpu.requestAdapter()))));

  await step("one clip: the empty stretch is cut, the Short is upright, can be trimmed and written on, and downloads", async () => {
    await page.setInputFiles("#picker", footage("cam2-ringtail.webm"));
    await page.click("#go");
    const result = await finished();
    console.log("   ", result.summary, result.clips, result.notice);
    assert.equal(result.state, "done", result.detail);
    const file = await download();
    assert.deepEqual(file.size, [1080, 1920]);
    assert.match(file.name, /^short-\d{4}-\d{2}-\d{2}\.mp4$/);
    if (process.env.SAVE_RESULT) await file.download.saveAs(process.env.SAVE_RESULT);

    await page.focus("#cut-end");
    for (let i = 0; i < 2; i++) await page.keyboard.press("PageDown"); // a second each
    await page.locator("[name=words]").first().fill("Ringtail");
    assert.equal(await page.isVisible("#file-ready"), false); // the first file is out of date
    const shorter = await download();
    assert.ok(Math.abs(file.duration - 2 - shorter.duration) < 0.1, `${file.duration}s became ${shorter.duration}s`);
    await page.click("#again");
  });

  await step("one clip in the other shapes", async () => {
    for (const [shape, size] of [["4:5", [1080, 1350]], ["3:4", [1080, 1440]], ["1:1", [1080, 1080]], ["original", null]]) {
      await page.selectOption("#shape", shape); // the original stays selected for the steps below
      await page.setInputFiles("#picker", footage("cam2-ringtail.webm"));
      await page.click("#go");
      const result = await finished();
      assert.equal(result.state, "done", result.detail);
      const file = await download();
      if (size) assert.deepEqual(file.size, size);
      else assert.match(file.name, /^animals-\d{4}-\d{2}-\d{2}\.mp4$/);
      await page.click("#again");
    }
  });

  await step("several cameras, mixed sizes, one without sound, one unreadable file", async () => {
    await page.setInputFiles("#picker", ["cam3-lynx.webm", "cam1-weasel.webm", "broken.mp4", "cam2-ringtail.webm"].map(footage));
    await page.click("#go");
    const result = await finished();
    console.log("   ", result.summary, result.clips, result.notice);
    assert.equal(result.state, "done", result.detail);
    assert.match(result.notice, /Skipped broken\.mp4/);
    // Clips come out in file-name order, and every camera contributed.
    const order = result.clips.map((c) => c.match(/cam\d/)[0]);
    assert.deepEqual(order, [...order].sort());
    assert.deepEqual([...new Set(order)], ["cam1", "cam2", "cam3"]);
    // The ringtail leaves at ~24s; the empty IR tail after it must not be kept.
    const ringtailEnd = result.clips.filter((c) => c.includes("cam2")).map((c) => c.match(/to (\d+):(\d+)/)).map((m) => m[1] * 60 + Number(m[2]));
    assert.ok(Math.max(...ringtailEnd) <= 28, `ringtail kept until ${Math.max(...ringtailEnd)}s`);
    const file = await download();
    assert.deepEqual(file.size, [1280, 720]); // the first clip sets the picture size
    const kept = result.summary.match(/Kept (?:(\d+)m )?(\d+)s/);
    assert.ok(Math.abs(file.duration - (Number(kept[1] ?? 0) * 60 + Number(kept[2]))) < 1.5, `${file.duration} vs ${result.summary}`);
    await page.click("#again");
  });

  await step("trail-cam AVI: Motion-JPEG with ADPCM, PCM or no sound; frames without Huffman tables; H.264 AVI refused", async () => {
    await page.setInputFiles("#picker", ["avi-weasel-adpcm.avi", "avi-ringtail-nodht.avi", "avi-lynx-pcm.avi", "h264.avi"].map(footage));
    await page.click("#go");
    const result = await finished();
    console.log("   ", result.summary, result.clips, result.notice);
    assert.equal(result.state, "done", result.detail);
    assert.match(result.notice, /Skipped h264\.avi: .*Motion-JPEG/);
    assert.deepEqual([...new Set(result.clips.map((c) => c.match(/avi-(\w+)/)[1]))], ["lynx", "ringtail", "weasel"]);
    const ringtailEnd = result.clips.filter((c) => c.includes("ringtail")).map((c) => c.match(/to (\d+):(\d+)/)).map((m) => m[1] * 60 + Number(m[2]));
    assert.ok(Math.max(...ringtailEnd) <= 28, `ringtail kept until ${Math.max(...ringtailEnd)}s`);
    const file = await download();
    assert.deepEqual(file.size, [1920, 1080]); // lynx sorts first
    const kept = result.summary.match(/Kept (?:(\d+)m )?(\d+)s/);
    assert.ok(Math.abs(file.duration - (Number(kept[1] ?? 0) * 60 + Number(kept[2]))) < 1.5, `${file.duration} vs ${result.summary}`);
    if (process.env.SAVE_AVI_RESULT) await file.download.saveAs(process.env.SAVE_AVI_RESULT);
    await page.click("#again");
    await page.setInputFiles("#picker", footage("avi-empty.avi"));
    await page.click("#go");
    assert.equal((await finished()).state, "empty");
    await page.click("#back-empty"); // the videos are still there
    while (await page.isVisible("#chosen button")) await page.click("#chosen button");
  });

  await step("footage with no animal produces no video", async () => {
    // Stumps that look like animals (MegaDetector scores them up to ~0.7) but never move.
    await page.setInputFiles("#picker", [footage("empty.mp4"), footage("stumps.webm")]);
    await page.click("#go");
    const result = await finished();
    assert.equal(result.state, "empty", result.detail || result.summary);
    await page.click("#back-empty"); // the videos are still there
    while (await page.isVisible("#chosen button")) await page.click("#chosen button");
  });

  await step("only unreadable files gives a clear error", async () => {
    await page.setInputFiles("#picker", footage("broken.mp4"));
    await page.click("#go");
    const result = await finished();
    assert.equal(result.state, "error");
    assert.match(result.detail, /broken\.mp4/);
  });

  assert.deepEqual(problems, []);
  console.log("all browser checks passed");
} finally {
  if (problems.length) console.log(problems.join("\n"));
  await browser.close();
  server?.close();
}
