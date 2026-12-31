import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

import { TEXTS } from "../js/texts.js";

const root = new URL("../", import.meta.url);
const fileOf = (code) => (code === "en" ? "README.md" : `README.${code}.md`);
const read = (code) => readFileSync(new URL(fileOf(code), root), "utf8").replace(/\s+/g, " ");

test("there is a README in every language, and each leads to the others", () => {
  for (const code of Object.keys(TEXTS)) {
    const text = read(code);
    for (const other of Object.keys(TEXTS)) if (other !== code) assert.ok(text.includes(`](${fileOf(other)})`), `${code} to ${other}`);
    assert.doesNotMatch(text, /[\u2013\u2014]/, `${code} has a dash`);
  }
});

test("every README gives the size of the models as it is, and the texts of the page as they are", () => {
  for (const code of Object.keys(TEXTS)) {
    const text = read(code), digits = text.replace(/(\d)[., ](?=\d{3})/g, "$1");
    for (const model of ["MDV6-yolov10-c", "rtmpose-m-ap10k"]) {
      assert.ok(digits.includes(`(${statSync(new URL(`model/${model}.onnx`, root)).size} `), `${code}: ${model}`);
    }
    for (const key of ["keepPeople", "stripCut"]) assert.ok(text.includes(TEXTS[code][key]), `${code}: ${key}`);
  }
});
