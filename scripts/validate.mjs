import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path));
const text = (path) => read(path).toString("utf8");
const existsAsFile = (path) => statSync(join(root, path)).isFile();

const manifest = JSON.parse(text("manifest.json"));
const pkg = JSON.parse(text("package.json"));

assert.equal(manifest.manifest_version, 3, "manifest must use Manifest V3");
assert.match(manifest.version, /^\d+\.\d+\.\d+$/, "manifest version must be x.y.z");
assert.equal(pkg.version, manifest.version, "package and manifest versions must match");
assert.equal(pkg.license, "MIT", "package metadata must identify the project license");
assert.match(text("LICENSE"), /^MIT License\n/, "the MIT license file must be present");
assert.equal(manifest.background?.service_worker, "background.js");
assert.equal(manifest.action?.default_popup, "popup.html");

const expectedPermissions = ["activeTab", "clipboardWrite", "storage"];
assert.deepEqual([...manifest.permissions].sort(), expectedPermissions);
assert.ok(
  manifest.host_permissions.every((pattern) => pattern.startsWith("https://") || pattern.startsWith("*://*.aliexpress.")),
  "host permissions must be HTTPS services or an AliExpress match pattern"
);

const runtimeFiles = new Set([
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.action.default_icon || {}),
  ...Object.values(manifest.icons || {}),
]);

for (const script of manifest.content_scripts || []) {
  for (const path of [...(script.js || []), ...(script.css || [])]) runtimeFiles.add(path);
}

for (const path of runtimeFiles) {
  assert.ok(existsAsFile(path), `manifest references missing file: ${path}`);
}

for (const path of [...runtimeFiles].filter((path) => path.endsWith(".js"))) {
  const checked = spawnSync(process.execPath, ["--check", join(root, path)], { encoding: "utf8" });
  assert.equal(checked.status, 0, checked.stderr || `JavaScript syntax check failed: ${path}`);
}

const popup = text("popup.html");
const scriptSources = [...popup.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((match) => match[1]);
assert.ok(scriptSources.length > 0, "popup should load local scripts");
assert.ok(scriptSources.every((src) => !/^[a-z]+:/i.test(src) && existsAsFile(src)), "popup scripts must be local files");
assert.doesNotMatch(popup, /<script\b(?![^>]*\bsrc=)[^>]*>/i, "inline popup scripts are not allowed");

for (const path of ["background.js", "popup.js", "src/common.js", "src/declutter.js", "src/wishlist.js"]) {
  const source = text(path);
  assert.doesNotMatch(source, /\beval\s*\(|\bnew\s+Function\b/, `${path} must not evaluate strings as code`);
}

function pngDimensions(path) {
  const png = read(path);
  assert.equal(png.subarray(1, 4).toString("ascii"), "PNG", `${path} must be a PNG`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

for (const size of [16, 48, 128]) {
  assert.deepEqual(pngDimensions(`icons/icon${size}.png`), [size, size], `icon${size}.png dimensions`);
}

console.log(`Validated OliExpress Direct v${manifest.version}`);
console.log(`Checked ${runtimeFiles.size} manifest-referenced files from ${relative(process.cwd(), root) || "."}`);
