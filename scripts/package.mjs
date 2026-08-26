import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
assert.match(manifest.version, /^\d+\.\d+\.\d+$/, "invalid manifest version");

const include = [
  "manifest.json",
  "background.js",
  "popup.html",
  "popup.css",
  "popup.js",
  "src",
  "icons",
  "README.md",
  "PRIVACY.md",
  "LICENSE",
];

function filesUnder(path) {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true })
    .flatMap((entry) => filesUnder(join(path, entry.name)));
}

const stage = mkdtempSync(join(tmpdir(), "oliexpress-package-"));
const folderName = "oliexpress-direct";
const stagedRoot = join(stage, folderName);
const dist = join(root, "dist");
const output = join(dist, `${folderName}-v${manifest.version}.zip`);
const fixedTime = new Date("2000-01-01T00:00:00.000Z");

try {
  mkdirSync(stagedRoot, { recursive: true });
  for (const entry of include) cpSync(join(root, entry), join(stagedRoot, entry), { recursive: true });

  const stagedFiles = filesUnder(stagedRoot).sort();
  for (const path of stagedFiles) utimesSync(path, fixedTime, fixedTime);

  mkdirSync(dist, { recursive: true });
  rmSync(output, { force: true });

  const archiveEntries = stagedFiles.map((path) => relative(stage, path));
  const zipped = spawnSync("zip", ["-X", "-q", output, ...archiveEntries], {
    cwd: stage,
    encoding: "utf8",
    env: { ...process.env, TZ: "UTC" },
  });

  if (zipped.error?.code === "ENOENT") {
    throw new Error("The system 'zip' command is required to create a release package.");
  }
  assert.equal(zipped.status, 0, zipped.stderr || "zip command failed");

  const tested = spawnSync("unzip", ["-tq", output], { encoding: "utf8" });
  if (tested.error?.code === "ENOENT") {
    throw new Error("The system 'unzip' command is required to verify the release package.");
  }
  assert.equal(tested.status, 0, tested.stderr || tested.stdout || "zip integrity check failed");

  const verifyDir = join(stage, "verified");
  mkdirSync(verifyDir);
  const extracted = spawnSync("unzip", ["-q", output, "-d", verifyDir], { encoding: "utf8" });
  assert.equal(extracted.status, 0, extracted.stderr || "could not extract the release package");

  for (const sourcePath of stagedFiles) {
    const archivePath = relative(stage, sourcePath);
    const extractedPath = join(verifyDir, archivePath);
    assert.deepEqual(readFileSync(extractedPath), readFileSync(sourcePath), `archive mismatch: ${archivePath}`);
  }

  const digest = createHash("sha256").update(readFileSync(output)).digest("hex");
  console.log(`${relative(root, output)}  sha256:${digest}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
