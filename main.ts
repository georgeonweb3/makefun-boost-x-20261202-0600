import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";

// Boost make.fun's newest posts on X (Dec 2 edition) — entry program.
//
// The X posts are the entry. This program's only job is to hand their
// addresses to the make.fun gate: it validates POSTS.json (1-4 status URLs
// from one public X account, no duplicates) and copies the file into the
// output directory byte-for-byte. Node 22 standard library only, no network,
// deterministic: same input bytes in, same bytes out, every run.

const botDir: string = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const outputDir: string = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const inputPath: string = join(botDir, "POSTS.json");
const outputPath: string = join(outputDir, "POSTS.json");

function fail(message: string): never {
  console.error("error: " + message);
  process.exit(1);
}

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

const posts: unknown = (parsed as Record<string, unknown>).posts;
if (!Array.isArray(posts)) {
  fail('"posts" must be an array');
}
if (posts.length < 1 || posts.length > 4) {
  fail('"posts" must contain between 1 and 4 items');
}

// Every address is an x.com (or twitter.com) status URL with a numeric id of
// at least 10 digits; all posts come from one account; no post twice. Ids
// must also be distinct once leading zeros are stripped, so the same post
// cannot slip in twice under two spellings, and the gate reads the posts in
// list order, so keep the list sorted oldest-first for a stable reading.
const pattern = /^https:\/\/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/([0-9]{10,})$/;
let handle: string | null = null;
const seen = new Set<string>();
let previousId: bigint | null = null;

for (let i = 0; i < posts.length; i++) {
  const item: unknown = posts[i];
  if (typeof item !== "string") {
    fail("posts[" + i + "] must be a string");
  }
  const match = pattern.exec(item);
  if (match === null) {
    fail("posts[" + i + "] is not a valid X status URL: " + item);
  }
  const thisHandle: string = match[1].toLowerCase();
  const statusId: string = match[2].replace(/^0+/, "");
  if (handle === null) {
    handle = thisHandle;
  } else if (thisHandle !== handle) {
    fail("all posts must come from one X account");
  }
  if (seen.has(statusId)) {
    fail("posts[" + i + "] repeats a post already listed: " + item);
  }
  seen.add(statusId);
  const numericId: bigint = BigInt(statusId);
  if (previousId !== null && numericId < previousId) {
    fail("posts must be listed oldest-first: posts[" + i + "] is older than the post before it");
  }
  previousId = numericId;
}

// Atomic write: a half-written POSTS.json must never reach the gate.
mkdirSync(outputDir, { recursive: true });
const tempPath: string = join(outputDir, ".POSTS.json.tmp");
writeFileSync(tempPath, raw);
renameSync(tempPath, outputPath);

// Read back and verify the bytes landed intact.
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
