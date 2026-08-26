import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const tag = process.argv[2];

assert.ok(tag, "usage: npm run verify-tag -- vX.Y.Z");
assert.equal(tag, `v${manifest.version}`, `tag ${tag} does not match manifest v${manifest.version}`);
console.log(`Tag ${tag} matches the manifest version.`);
