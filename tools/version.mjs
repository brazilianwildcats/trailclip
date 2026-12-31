// Browsers keep files for a while, so right after an update some would be old and
// some new. Every address in index.html therefore ends in a version, made from
// what the files hold. Run this after changing any of them:
//   node tools/version.mjs
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");
const scripts = ["js/", "vendor/"].flatMap((folder) => readdirSync(new URL(folder, root)).filter((file) => /\.m?js$/.test(file)).sort().map((file) => folder + file));

// index.html as it should be.
export function withVersion(html) {
  const hash = createHash("sha256");
  for (const path of [...scripts, "style.css"]) hash.update(path + "\n" + read(path));
  const version = "?v=" + hash.digest("hex").slice(0, 8);
  const map = { imports: Object.fromEntries(scripts.map((path) => ["./" + path, "./" + path + version])) };
  return html
    .replace(/href="style\.css[^"]*"/, `href="style.css${version}"`)
    .replace(/(<script type="importmap">)[^]*?(<\/script>)/, (_, open, close) => open + JSON.stringify(map) + close)
    .replace(/src="js\/app\.js[^"]*"/, `src="js/app.js${version}"`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = new URL("index.html", root), html = readFileSync(path, "utf8");
  writeFileSync(path, withVersion(html));
}
