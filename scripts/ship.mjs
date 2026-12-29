// Makes a downloaded ship model light enough for the game: textures at most 2048 pixels across, stored as JPEG.
//   node scripts/ship.mjs downloaded.glb public/ships/name.glb
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import sharp from 'sharp';

const [, , from, to] = process.argv, SIZE = 2048;
if (!from || !to) { console.error('node scripts/ship.mjs downloaded.glb public/ships/name.glb'); process.exit(1); }
const glb = await readFile(from), head = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + head)), bin = glb.subarray(28 + head);
const pictures = new Map((json.images ?? []).filter((i) => i.bufferView !== undefined).map((i) => [i.bufferView, i])), out = [];
let at = 0;
for (const [i, v] of json.bufferViews.entries()) {
  let data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const picture = pictures.get(i);
  if (picture) {
    const small = await sharp(data).resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true }).removeAlpha().jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer();
    if (small.length < data.length || (await sharp(data).metadata()).width > SIZE) { data = small; picture.mimeType = 'image/jpeg'; }
  }
  const pad = Buffer.alloc((4 - (data.length % 4)) % 4);
  v.byteOffset = at; v.byteLength = data.length; at += data.length + pad.length; out.push(data, pad);
}
json.buffers = [{ byteLength: at }];
let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const word = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
await mkdir(dirname(to), { recursive: true });
await writeFile(to, Buffer.concat([word(0x46546c67, 2, 28 + text.length + at, text.length, 0x4e4f534a), text, word(at, 0x004e4942), ...out]));
console.log(`${to}: ${(glb.length / 1e6).toFixed(1)} MB to ${((28 + text.length + at) / 1e6).toFixed(1)} MB`);
