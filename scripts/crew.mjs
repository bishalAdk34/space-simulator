// Makes a downloaded astronaut ready for the pilot's seat: old gloss materials become ordinary ones, animations go
// (the game moves the body itself), and textures are at most 1024 pixels across, stored as JPEG.
//   node scripts/crew.mjs downloaded.glb public/crew/pilot.glb
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import sharp from 'sharp';

const [, , from, to] = process.argv, SIZE = 1024, GLOSS = 'KHR_materials_pbrSpecularGlossiness';
if (!from || !to) { console.error('node scripts/crew.mjs downloaded.glb public/crew/pilot.glb'); process.exit(1); }
const glb = await readFile(from), head = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + head)), bin = glb.subarray(28 + head);
if (!json.skins?.length) { console.error(`${from} has no skeleton, so it cannot be posed. Rig it first, for example at mixamo.com.`); process.exit(1); }
const view = (i) => { const v = json.bufferViews[i]; return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); };
delete json.animations;

const pictures = new Map(); // picture number -> new bytes
const shrink = (i) => sharp(view(json.images[i].bufferView)).resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true });
for (const m of json.materials ?? []) {
  const g = m.extensions?.[GLOSS]; if (!g) continue;
  const p = m.pbrMetallicRoughness = { baseColorFactor: g.diffuseFactor ?? [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 - (g.glossinessFactor ?? 1) };
  if (g.diffuseTexture) p.baseColorTexture = g.diffuseTexture;
  if (g.specularGlossinessTexture) {
    // Gloss sits in the alpha channel; roughness is its opposite, in green.
    const i = json.textures[g.specularGlossinessTexture.index].source, { data, info } = await shrink(i).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), out = Buffer.alloc(info.width * info.height * 3);
    for (let k = 0; k < info.width * info.height; k++) { out[k * 3] = 255; out[k * 3 + 1] = 255 - data[k * 4 + 3] * (g.glossinessFactor ?? 1); }
    pictures.set(i, await sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer()); p.metallicRoughnessTexture = g.specularGlossinessTexture; p.roughnessFactor = 1;
  }
  delete m.extensions[GLOSS]; if (!Object.keys(m.extensions).length) delete m.extensions;
}
for (const k of ['extensionsUsed', 'extensionsRequired']) if (json[k]) { json[k] = json[k].filter((e) => e !== GLOSS); if (!json[k].length) delete json[k]; }
for (const i of (json.images ?? []).keys()) if (!pictures.has(i)) pictures.set(i, await shrink(i).removeAlpha().jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer());

/** The numbers of one accessor, packed tight. */
const packed = (i) => {
  const a = json.accessors[i], v = json.bufferViews[a.bufferView], size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType] * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type], step = v.byteStride ?? size, all = view(a.bufferView), first = a.byteOffset ?? 0;
  if (step === size) return all.subarray(first, first + size * a.count);
  const d = Buffer.alloc(size * a.count); for (let k = 0; k < a.count; k++) all.copy(d, k * size, first + k * step, first + k * step + size); return d;
};
// Copies of the first set of texture places go, and so do tangents, which the game works out itself.
for (const m of json.meshes) for (const p of m.primitives) {
  const t = p.attributes, mat = json.materials?.[p.material] ?? {}, maps = [mat.normalTexture, mat.occlusionTexture, mat.emissiveTexture, mat.pbrMetallicRoughness?.baseColorTexture, mat.pbrMetallicRoughness?.metallicRoughnessTexture].filter(Boolean); delete t.TANGENT;
  for (let k = 1; t[`TEXCOORD_${k}`] !== undefined; k++) { const same = packed(t[`TEXCOORD_${k}`]).equals(packed(t.TEXCOORD_0)); if (same) for (const q of maps) if (q.texCoord === k) q.texCoord = 0; if (same || !maps.some((q) => q.texCoord === k)) t[`TEXCOORD_${k}`] = -1; }
  for (const k of Object.keys(t)) if (t[k] === -1) delete t[k];
}
// Keep only the data something still points at.
const used = new Set(), accessors = [], views = [], out = [], newAccessor = new Map(); let at = 0;
const put = (data, v) => { const pad = Buffer.alloc((4 - (data.length % 4)) % 4); views.push({ ...v, buffer: 0, byteOffset: at, byteLength: data.length }); out.push(data, pad); at += data.length + pad.length; return views.length - 1; };
for (const m of json.meshes) for (const p of m.primitives) { for (const a of [...Object.values(p.attributes), ...(p.targets ?? []).flatMap(Object.values)]) used.add(a); if (p.indices !== undefined) used.add(p.indices); }
for (const s of json.skins) if (s.inverseBindMatrices !== undefined) used.add(s.inverseBindMatrices);
for (const i of used) { const a = json.accessors[i]; if (a.sparse) throw new Error('Sparse data is not handled'); if (a.bufferView !== undefined) { const { target } = json.bufferViews[a.bufferView]; a.bufferView = put(packed(i), target ? { target } : {}); delete a.byteOffset; } newAccessor.set(i, accessors.push(a) - 1); }
for (const m of json.meshes) for (const p of m.primitives) { for (const set of [p.attributes, ...(p.targets ?? [])]) for (const k of Object.keys(set)) set[k] = newAccessor.get(set[k]); if (p.indices !== undefined) p.indices = newAccessor.get(p.indices); }
for (const s of json.skins) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = newAccessor.get(s.inverseBindMatrices);
for (const [i, data] of pictures) json.images[i] = { mimeType: 'image/jpeg', bufferView: put(data, {}) };
json.accessors = accessors; json.bufferViews = views; json.buffers = [{ byteLength: at }];

let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const word = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
await mkdir(dirname(to), { recursive: true });
await writeFile(to, Buffer.concat([word(0x46546c67, 2, 28 + text.length + at, text.length, 0x4e4f534a), text, word(at, 0x004e4942), ...out]));
console.log(`${to}: ${(glb.length / 1e6).toFixed(1)} MB to ${((28 + text.length + at) / 1e6).toFixed(1)} MB`);
