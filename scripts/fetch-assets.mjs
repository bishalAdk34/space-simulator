// Downloads every source file into raw/ and converts it into public/.
// Any failure stops the run and names the exact file to fetch by hand.
//   node scripts/fetch-assets.mjs [--download-only | --convert-only]
import { createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { SOURCES } from './sources.mjs';

const RAW = new URL('../raw/', import.meta.url);
const MAGIC = {
  gz: [[0x1f, 0x8b]],
  exr: [[0x76, 0x2f, 0x31, 0x01]],
  jpg: [[0xff, 0xd8, 0xff]],
  png: [[0x89, 0x50, 0x4e, 0x47]],
  tif: [[0x49, 0x49, 0x2a, 0], [0x4d, 0x4d, 0, 0x2a], [0x49, 0x49, 0x2b, 0], [0x4d, 0x4d, 0, 0x2b]],
};

/** Raw binary has no signature; its exact size is the check. */
async function valid(url, type, bytes) {
  if (type === 'raw') return (await stat(url).catch(() => ({ size: 0 }))).size === bytes;
  let f;
  try { f = await open(url); } catch { return false; }
  try {
    const { buffer } = await f.read(Buffer.alloc(4), 0, 4, 0);
    return MAGIC[type].some((m) => m.every((b, i) => buffer[i] === b));
  } finally { await f.close(); }
}

async function download(s) {
  const dest = new URL(s.file, RAW);
  if (await valid(dest, s.type, s.bytes)) return;
  const part = new URL(`${s.file}.part`, RAW);
  let why = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(s.url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const want = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length'));
      await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
      const got = (await stat(part)).size;
      if (want && got !== want) throw new Error(`got ${got} of ${want} bytes`);
      // Some hosts answer 200 with an error page or placeholder image.
      if (!(await valid(part, s.type, s.bytes))) throw new Error(`server did not return a ${s.type} file`);
      await rename(part, dest);
      console.log(`  ok ${s.file} (${(got / 1e6).toFixed(1)} MB)`);
      return;
    } catch (e) { why = e.cause?.code ?? e.message; }
  }
  await rm(part, { force: true });
  throw new Error(why);
}

async function downloadAll() {
  await mkdir(RAW, { recursive: true });
  const queue = [...SOURCES];
  const failed = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let s; (s = queue.shift());) await download(s).catch((e) => failed.push([s, e.message]));
  }));
  if (!failed.length) return;
  console.error('\nSTOPPED. These files could not be downloaded. Nothing was substituted.');
  for (const [s, why] of failed) console.error(`\n  ${why}\n  get:  ${s.url}\n  save: raw/${s.file}`);
  process.exit(1);
}

if (!process.argv.includes('--convert-only')) await downloadAll();
if (!process.argv.includes('--download-only')) await (await import('./convert.mjs')).convertAll();
if (!process.argv.includes('--download-only')) await import('./galaxies.mjs').catch((e) => console.warn(`  ${e.message}`)); // the game runs without these
