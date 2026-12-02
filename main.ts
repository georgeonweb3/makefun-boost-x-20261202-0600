import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";

// Boost make.fun's newest posts on X — entry program.
// The posts on X are the entry; this program hands their addresses to the
// make.fun gate by copying POSTS.json into the output directory byte-for-byte
// after validating its shape. Node 22 standard library only, no network.

function fail(message: string): never {
  console.error("error: " + message);
  process.exit(1);
}

const botDir: string = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const outputDir: string = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const inputPath: string = join(botDir, "POSTS.json");
const outputPath: string = join(outputDir, "POSTS.json");

let raw: Buffer;
try {
  raw = readFileSync(inputPath);
} catch {
  fail("cannot read POSTS.json from " + inputPath);
}

let parsed: unknown;
try {
  parsed = JSON.parse(raw.toString("utf8"));
} catch {
  fail("POSTS.json is not valid JSON");
}

if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
  fail("POSTS.json must contain a JSON object");
}

const record = parsed as Record<string, unknown>;
const posts: unknown = record.posts;

if (!Array.isArray(posts)) {
  fail('"posts" must be an array');
}
if (posts.length < 1 || posts.length > 4) {
  fail('"posts" must contain between 1 and 4 items');
}

// One public X account, 1-4 distinct posts: every address is an x.com (or
// twitter.com) status URL, all under one handle, no post named twice.
const pattern = /^https:\/\/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/([0-9]{10,})$/;
let sharedHandle: string | null = null;
const seenIds = new Set<string>();

for (let i = 0; i < posts.length; i++) {
  const item: unknown = posts[i];
  if (typeof item !== "string") {
    fail("posts[" + i + "] must be a string");
  }
  const match = pattern.exec(item);
  if (match === null) {
    fail("posts[" + i + "] is not a valid X status URL: " + item);
  }
  const handle: string = match[1].toLowerCase();
  const statusId: string = match[2];
  if (sharedHandle === null) {
    sharedHandle = handle;
  } else if (handle !== sharedHandle) {
    fail("all posts must come from one X account");
  }
  if (seenIds.has(statusId)) {
    fail("posts[" + i + "] names a post already listed: " + item);
  }
  seenIds.add(statusId);
}

// Write atomically: a half-written POSTS.json must never reach the gate.
mkdirSync(outputDir, { recursive: true });
const tempPath: string = join(outputDir, ".POSTS.json.tmp");
writeFileSync(tempPath, raw);
renameSync(tempPath, outputPath);

let written: Buffer;
try {
  written = readFileSync(outputPath);
} catch {
  fail("cannot read back written file " + outputPath);
}
if (!written.equals(raw)) {
  fail("written file does not match input bytes");
}
console.log("wrote " + outputPath + " (" + posts.length + " posts)");
