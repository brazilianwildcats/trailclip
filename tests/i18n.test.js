import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { Explained, explain, msg, pickLanguage, translate } from "../js/i18n.js";
import { LANGUAGES, TEXTS } from "../js/texts.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const marks = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("every language has every text, with the same values in it", () => {
  assert.deepEqual(Object.keys(TEXTS), Object.keys(LANGUAGES));
  for (const [code, texts] of Object.entries(TEXTS)) {
    assert.deepEqual(Object.keys(texts), Object.keys(TEXTS.en), code);
    for (const [key, text] of Object.entries(texts)) {
      assert.ok(text.trim(), `${code}.${key} is empty`);
      assert.deepEqual(marks(text), marks(TEXTS.en[key]), `${code}.${key}`);
      assert.doesNotMatch(text, /[\u2013\u2014]/, `${code}.${key} has a dash`);
    }
  }
});

test("the page uses texts that exist, and its English is the same", () => {
  const html = read("index.html");
  const texts = [...html.matchAll(/data-i18n="(\w+)"[^>]*>([^<]*)</g)];
  const attributes = [...html.matchAll(/data-i18n-\w+="(\w+)" [\w-]+="([^"]*)"/g)];
  assert.ok(texts.length > 20 && attributes.length === 3);
  for (const [, key, english] of [...texts, ...attributes]) assert.equal(english, TEXTS.en[key], key);
});

test("every text is used, and the code asks for no other", () => {
  const code = readdirSync(new URL("../js/", import.meta.url)).filter((f) => f !== "texts.js").map((f) => read(`js/${f}`)).join("\n");
  const everywhere = code + read("index.html");
  for (const key of Object.keys(TEXTS.en)) assert.match(everywhere, new RegExp(`"${key}"`), `${key} is never used`);
  for (const [, key] of code.matchAll(/(?:\bmsg|\bExplained|\bsetProgress)\("(\w+)"/g)) assert.ok(key in TEXTS.en, `${key} does not exist`);
});

test("the browser's first known language wins, whatever the country", () => {
  assert.equal(pickLanguage(null, ["pt-BR", "en-US"]), "pt");
  assert.equal(pickLanguage(null, ["pt-PT"]), "pt");
  assert.equal(pickLanguage(null, ["de-AT", "en"]), "de");
  assert.equal(pickLanguage(null, ["es-419"]), "es");
  assert.equal(pickLanguage(null, ["ja-JP", "fr-CA", "en"]), "fr");
  assert.equal(pickLanguage(null, ["EN-gb"]), "en");
});

test("other languages get English", () => {
  assert.equal(pickLanguage(null, ["ja-JP", "zh"]), "en");
  assert.equal(pickLanguage(null, []), "en");
  assert.equal(pickLanguage(null, ["constructor"]), "en");
});

test("a language chosen by hand comes first, if it exists", () => {
  assert.equal(pickLanguage("fr", ["pt-BR"]), "fr");
  assert.equal(pickLanguage("xx", ["pt-BR"]), "pt");
});

test("messages inside messages are filled in, and names are left as they are", () => {
  const reason = explain(new Explained("cannotDecode", { codec: msg("unknown") }));
  assert.equal(translate(msg("skipped", { name: "a{b}.mp4", reason })), "Skipped a{b}.mp4: this browser cannot decode its video (unknown).");
  assert.equal(translate([msg("noAnimals"), "x"]), "No animals found x");
  assert.equal(explain(new Error("plain")), "plain");
});
