import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { withVersion } from "../tools/version.mjs";

test("index.html asks for the files as they are now", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html === withVersion(html), "run: node tools/version.mjs");
  assert.match(html, /"\.\/js\/app\.js\?v=|"\.\/js\/editor\.js":"\.\/js\/editor\.js\?v=[0-9a-f]{8}"/);
});
