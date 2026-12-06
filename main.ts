// news-image-20261206 entrypoint (Node 22, stdlib only, no network).
//
// Validates entry.png sitting beside this file, then copies it to
// $MAKEFUN_OUTPUT_DIR/entry.png and verifies the copy byte-for-byte.
// Exits 1 with a clean message on bad input, an unset output dir, or an
// unwritable output path.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "entry.png");
const MAX_BYTES = 1024 * 1024;
const MAX_DIM = 1024;

function fail(message: string): never {
  console.error(`news-image-20261206: ${message}`);
  process.exit(1);
}

function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

// --- validate entry.png -------------------------------------------------
if (!existsSync(SRC)) fail(`entry.png not found beside main.ts (${SRC})`);

let png: Buffer;
try {
  png = readFileSync(SRC);
} catch {
  fail(`could not read entry.png (${SRC})`);
}

if (png.length > MAX_BYTES) {
  fail(`entry.png is ${png.length} bytes, over the 1 MiB limit`);
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
if (!png.subarray(0, 8).equals(PNG_SIG)) fail("entry.png has a bad PNG signature");

let offset = 8;
let width = 0;
let height = 0;
let chunks = 0;
let sawIEND = false;
while (offset < png.length) {
  if (offset + 8 > png.length) fail("entry.png is truncated inside a chunk header");
  const len = png.readUInt32BE(offset);
  const type = png.toString("ascii", offset + 4, offset + 8);
  if (offset + 12 + len > png.length) fail(`entry.png is truncated inside chunk ${type}`);
  const data = png.subarray(offset + 8, offset + 8 + len);
  const stored = png.readUInt32BE(offset + 8 + len);
  const calc = zlib.crc32(Buffer.concat([Buffer.from(type, "ascii"), data]));
  if (stored !== calc) fail(`entry.png chunk ${type} (#${chunks}) fails its CRC32 check`);
  if (type === "IHDR") {
    width = data.readUInt32BE(0);
    height = data.readUInt32BE(4);
  }
  chunks++;
  offset += 12 + len;
  if (type === "IEND") {
    sawIEND = true;
    break;
  }
}
if (!sawIEND) fail("entry.png does not end with an IEND chunk");
if (offset !== png.length) fail("entry.png has trailing bytes after IEND");
if (width > MAX_DIM || height > MAX_DIM) {
  fail(`entry.png is ${width}x${height}, over the 1024x1024 limit`);
}
if (chunks === 0) fail("entry.png contains no chunks");

// --- copy to the output dir ---------------------------------------------
const outDir = process.env.MAKEFUN_OUTPUT_DIR;
if (!outDir) fail("MAKEFUN_OUTPUT_DIR is not set");

let dest: string;
try {
  mkdirSync(outDir, { recursive: true });
  dest = join(outDir, "entry.png");
  copyFileSync(SRC, dest);
} catch {
  fail(`could not write entry.png into ${outDir} (check the path is a writable directory)`);
}

let copied: Buffer;
try {
  copied = readFileSync(dest);
} catch {
  fail(`could not read back the copied entry.png in ${outDir}`);
}
if (!copied.equals(png)) fail("copied entry.png does not match the source byte-for-byte");

console.log(`news-image-20261206: wrote ${dest} (${png.length} bytes, sha256 ${sha256(png)})`);
