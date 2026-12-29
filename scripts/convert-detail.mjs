// Phase 2 data: close-up tile packs for Earth and the Moon, the Moon's elevation, and the Sun's surface map.
import { open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Body, GeoVector, MakeTime, RotationAxis } from 'astronomy-engine';
import sharp from 'sharp';
import { SUN_DAYS } from './sources.mjs';

const raw = (f) => fileURLToPath(new URL(`../raw/${f}`, import.meta.url));
const pub = (f) => fileURLToPath(new URL(`../public/${f}`, import.meta.url));
const big = { limitInputPixels: false };
sharp.cache(false);
sharp.concurrency(4);
export const TILE = 512;

/**
 * Cuts images into 512 px tiles and joins them into one file, which the game reads piece by piece.
 * Layout: 'TIL1', columns, rows, then (offset, length) per tile, row by row from the north-west, then JPEGs.
 */
async function pack(name, cols, rows, parts, quality, chroma = '4:2:0') {
  const index = Buffer.alloc(12 + cols * rows * 8);
  index.write('TIL1', 0, 'latin1'); index.writeUInt32LE(cols, 4); index.writeUInt32LE(rows, 8);
  const f = await open(pub(`data/${name}.tiles`), 'w');
  let at = index.length;
  await f.write(index, 0, index.length, 0);
  const cut = parts.map((p, i) => async () => {
    const dir = raw(`tmp_${name}_${i}`);
    await rm(`${dir}_files`, { recursive: true, force: true });
    await (await p.image()).resize({ width: p.cols * TILE, height: p.rows * TILE, fit: 'fill' }).jpeg({ quality, chromaSubsampling: chroma })
      .tile({ size: TILE, overlap: 0, depth: 'one', layout: 'dz' }).toFile(`${dir}.dz`);
    return { p, dir };
  });
  // One source image at a time, to keep memory low.
  for (let i = 0; i < cut.length; i++) {
    for (const { p, dir } of await Promise.all(cut.slice(i, i + 1).map((c) => c()))) {
      const level = (await readdir(`${dir}_files`))[0], files = await readdir(`${dir}_files/${level}`);
      if (files.length !== p.cols * p.rows) throw new Error(`${name}: ${files.length} tiles, expected ${p.cols * p.rows}`);
      for (let k = 0; k < files.length; k += 64) {
        const batch = files.slice(k, k + 64), data = await Promise.all(batch.map((n) => readFile(`${dir}_files/${level}/${n}`)));
        batch.forEach((n, j) => {
          const [x, y] = n.split('.')[0].split('_').map(Number), o = 12 + ((p.y + y) * cols + p.x + x) * 8;
          index.writeUInt32LE(at, o); index.writeUInt32LE(data[j].length, o + 4); at += data[j].length;
        });
        await f.write(Buffer.concat(data), 0, undefined, at - data.reduce((s, d) => s + d.length, 0));
      }
      await rm(`${dir}_files`, { recursive: true, force: true });
      await rm(`${dir}.dzi`, { force: true });
    }
  }
  await f.write(index, 0, index.length, 0);
  await f.close();
  console.log(`  ${name}.tiles: ${cols}x${rows} tiles, ${(at / 1e6).toFixed(0)} MB`);
}

/**
 * NASA's cloud picture has missing scan lines and pits where the brightest cloud overflowed, all left exactly black. Bridges only
 * those: black runs up to 6 pixels tall, or up to 40 between bright cloud, are filled in a straight line from the pixels at each end.
 */
async function cleanCloud(side) {
  const { data, info: { width: w, height: h } } = await sharp(raw(`cloud_${side}.png`), big).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const start = new Int32Array(w).fill(-1); let filled = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (data[i] <= 1) { if (start[x] < 0) start[x] = y; continue; }
    const s = start[x], n = y - s; start[x] = -1;
    if (s <= 0 || n > 40) continue;
    const a = data[(s - 1) * w + x], b = data[i];
    if (n > 6 && Math.min(a, b) < 120) continue;
    for (let k = 0; k < n; k++) data[(s + k) * w + x] = a + ((b - a) * (k + 1)) / (n + 1);
    filled += n;
  }
  await sharp(data, { raw: { width: w, height: h, channels: 1 }, ...big }).png({ compressionLevel: 1 }).toFile(raw(`clean_cloud_${side}.png`));
  console.log(`  cloud_${side}: bridged ${((filled / data.length) * 100).toFixed(2)}% of pixels`);
}

/** Joins side-by-side source images into one global map at the given width. */
async function globe(name, width, tiles, options = {}) {
  const w = width / options.across, h = width / 2 / options.down;
  const parts = await Promise.all(tiles.map(async (t) => ({ input: await sharp(raw(t.file), big).removeAlpha().resize({ width: w, height: h, fit: 'fill' }).png({ compressionLevel: 0 }).toBuffer(), left: t.x * w, top: t.y * h })));
  const joined = await sharp({ create: { width, height: width / 2, channels: 3, background: '#000' } }).composite(parts).removeAlpha().raw().toBuffer();
  if (joined.length !== width * width / 2 * 3) throw new Error(`${name}: expected 3 channels`);
  const src = { raw: { width, height: width / 2, channels: 3 } };
  await Promise.all([[8192, '8k'], [2048, '2k']].map(([z, n]) => sharp(joined, src).resize(z).jpeg({ quality: 91 }).toFile(pub(`textures/${name}_${n}.jpg`))));
  const small = await sharp(joined, src).resize(512, 256).raw().toBuffer(), sum = [0, 0, 0]; let area = 0;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) {
    const c = Math.cos(((y + 0.5) / 256 - 0.5) * Math.PI); area += c;
    for (let j = 0; j < 3; j++) { const v = small[(y * 512 + x) * 3 + j] / 255; sum[j] += c * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }
  }
  console.log(`  ${name}: joined ${tiles.length} images`);
  return [name, { source: [width, width / 2], sizes: { '2k': 2048, '8k': 8192 }, ext: 'jpg', meanLinear: sum.map((v) => +(v / area).toFixed(5)) }];
}

const DAY = ['A', 'B', 'C', 'D'].flatMap((c, x) => [1, 2].map((r) => ({ file: `bmng_200412_${c}${r}.jpg`, x, y: r - 1 })));
const CLOUD = [{ file: 'clean_cloud_W.png', x: 0, y: 0 }, { file: 'clean_cloud_E.png', x: 1, y: 0 }];

/** East and north slopes as a normal map, from elevation in half metres, for source rows y0 to end. */
async function moonSlopes(y0, end) {
  const { width: w, height: h } = await sharp(raw('ldem_64_uint.tif'), big).metadata(), dy = (Math.PI * 1737400) / h;
  const top = Math.max(0, y0 - 1), bottom = Math.min(h, end + 1);
  const { data, info } = await sharp(raw('ldem_64_uint.tif'), big).extract({ left: 0, top, width: w, height: bottom - top }).toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const ch = info.channels, d = new Uint16Array(data.buffer, data.byteOffset, data.length / 2), out = Buffer.allocUnsafe(w * (end - y0) * 3);
  for (let y = y0; y < end; y++) {
    const dx = dy * Math.max(0.02, Math.cos(((y + 0.5) / h - 0.5) * Math.PI)), up = (Math.max(top, y - 1) - top) * w, dn = (Math.min(bottom - 1, y + 1) - top) * w, r = (y - top) * w;
    for (let x = 0; x < w; x++) {
      const e = ((d[(r + ((x + 1) % w)) * ch] - d[(r + ((x + w - 1) % w)) * ch]) * 0.25) / dx, n = ((d[(up + x) * ch] - d[(dn + x) * ch]) * 0.25) / dy, l = 127.5 / Math.sqrt(e * e + n * n + 1), o = ((y - y0) * w + x) * 3;
      out[o] = 127.5 - e * l + 0.5; out[o + 1] = 127.5 - n * l + 0.5; out[o + 2] = 127.5 + l + 0.5;
    }
  }
  return sharp(out, { raw: { width: w, height: end - y0, channels: 3 }, ...big });
}

/** Elevation for the ground mesh: 16-bit half metres split over red and green, lossless. */
async function moonHeight() {
  const W = 4096, H = 2048;
  const { data, info } = await sharp(raw('ldem_16_uint.tif'), big).toColourspace('grey16').resize({ width: W, height: H, fit: 'fill' }).raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const d = new Uint16Array(data.buffer, data.byteOffset, data.length / 2), out = new Uint16Array(W * H);
  let lo = 65535, hi = 0;
  for (let i = 0; i < W * H; i++) { const v = d[i * info.channels]; out[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  await writeFile(pub('data/moon_height.bin'), Buffer.from(out.buffer)); // 4096 x 2048, 16 bit little-endian, half metres, offset 10 km
  // LOLA: highest about +10.8 km, lowest about -9.1 km. Used to confirm the file's zero level.
  console.log(`  moon_height: raw ${lo}..${hi}`);
  return { lo, hi };
}

/** Slope map from whole-planet heights in metres, plate carree, row 0 at the north pole. `from` is the longitude of the left edge. */
async function slopes(name, d, w, h, radius, from) {
  const roll = Math.round(((((-180 - from) % 360) + 360) % 360) / 360 * w), out = Buffer.allocUnsafe(w * h * 3), dy = (Math.PI * radius) / h;
  for (let y = 0; y < h; y++) {
    const dx = dy * Math.max(0.02, Math.cos(((y + 0.5) / h - 0.5) * Math.PI)), up = Math.max(0, y - 1) * w, dn = Math.min(h - 1, y + 1) * w, r = y * w;
    for (let i = 0; i < w; i++) {
      const x = (i + roll) % w, e = (d[r + ((x + 1) % w)] - d[r + ((x + w - 1) % w)]) / (2 * dx), n = (d[up + x] - d[dn + x]) / (2 * dy), l = 127.5 / Math.sqrt(e * e + n * n + 1), o = (r + i) * 3;
      out[o] = 128 - e * l; out[o + 1] = 128 - n * l; out[o + 2] = 128 + l;
    }
  }
  const im = () => sharp(out, { raw: { width: w, height: h, channels: 3 }, ...big });
  await im().jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toFile(pub(`textures/${name}_8k.jpg`));
  await im().resize(2048, 1024).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toFile(pub(`textures/${name}_2k.jpg`));
  return [name, { source: [w, h], sizes: { '2k': 2048, '8k': w }, ext: 'jpg' }];
}
/** MOLA: big-endian 16-bit metres, 16 samples per degree, eastwards from longitude 0. */
async function marsSlopes() {
  const b = (await readFile(raw('megt90n000eb.img'))).swap16();
  return slopes('mars_normal', new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), 5760, 2880, 3396190, 0);
}
/** Mars for the ground mesh: the same heights, turned so that rows start at longitude 180 west. 5760 x 2880, 16 bit little-endian, metres. */
async function marsHeight() {
  const b = (await readFile(raw('megt90n000eb.img'))).swap16(), W = 5760, H = 2880, d = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), out = new Int16Array(W * H);
  let lo = 32767, hi = -32768;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = d[y * W + ((x + W / 2) % W)]; out[y * W + x] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  await writeFile(pub('data/mars_height.bin'), Buffer.from(out.buffer));
  console.log(`  mars_height: ${lo}..${hi} m`); // MOLA: about -8,200 m in Hellas to +21,200 m on Olympus Mons
}
/** Earth for the ground mesh: 4 x 4 points of ETOPO averaged, the sea at 0. 5400 x 2700, 16 bit little-endian, metres. Land may lie below the sea only where the map of water agrees that it is land. */
async function earthHeight() {
  const W = 5400, H = 2700, BAND = 300, sum = new Float32Array(W * BAND), out = new Int16Array(W * H), wet = await sharp(pub('textures/earth_water_2k.jpg')).extractChannel(0).resize(W, H, { fit: 'fill' }).raw().toBuffer();
  let lo = 32767, hi = -32768, peak = -Infinity;
  for (let y0 = 0; y0 < H; y0 += BAND) {
    const { data, info } = await sharp(raw('ETOPO_2022_v1_60s_N90W180_surface.tif'), big).extract({ left: 0, top: y0 * 4, width: W * 4, height: BAND * 4 }).raw({ depth: 'float' }).toBuffer({ resolveWithObject: true });
    const d = new Float32Array(data.buffer, data.byteOffset, data.length / 4), ch = info.channels; sum.fill(0);
    for (let y = 0; y < BAND * 4; y++) for (let x = 0; x < W * 4; x++) { const v = d[(y * W * 4 + x) * ch]; if (v > peak) peak = v; sum[(y >> 2) * W + (x >> 2)] += v / 16; }
    for (let i = 0; i < sum.length; i++) { const at = y0 * W + i, v = Math.round(sum[i] < 0 && (wet[at] > 40 || sum[i] < -450) ? 0 : sum[i]); out[at] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  await writeFile(pub('data/earth_height.bin'), Buffer.from(out.buffer));
  console.log(`  earth_height: ${lo}..${hi} m, highest single point ${peak.toFixed(0)} m`); // Dead Sea shore about -430 m; Everest 8,849 m, less once averaged
}
/** Signed 16-bit heights in half metres (SCALE in the file's own notes), which the image library cannot read. The file is plain rows of 23040, so average 4 x 4 samples by hand. */
async function mercurySlopes() {
  const f = await open(raw('Mercury_Messenger_USGS_DEM_Global_665m_v2.tif'), 'r'), at = async (n, o) => { const b = Buffer.alloc(n); await f.read(b, 0, n, o); return b; };
  const n = (await at(2, 8)).readUInt16LE(), tags = await at(n * 12, 10), tag = (id) => { for (let i = 0; i < n; i++) if (tags.readUInt16LE(i * 12) === id) return i * 12; throw new Error(`no tag ${id}`); };
  const w = tags.readUInt16LE(tag(256) + 8), h = tags.readUInt16LE(tag(257) + 8), rows = await at(h * 4, tags.readUInt32LE(tag(273) + 8)), W = w / 4, H = h / 4, d = new Float32Array(W * H);
  console.log(`  file notes: ${(await at(144, tags.readUInt32LE(tag(42112) + 8))).toString('latin1').replace(/\s+/g, ' ')}`);
  for (let y = 0; y < h; y++) { const r = await at(w * 2, rows.readUInt32LE(y * 4)), o = (y >> 2) * W; for (let x = 0; x < w; x++) d[o + (x >> 2)] += r.readInt16LE(x * 2) / 32; }
  await f.close();
  let lo = 1e9, hi = -1e9; for (const v of d) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  console.log(`  mercury heights: ${lo}..${hi}`); // MESSENGER: about -5,380 to +4,480 m
  return slopes('mercury_normal', d, W, H, 2439400, -180);
}

/** Joins a rotation of daily full-disc images into a map in Carrington longitude, each day weighted to its centre. */
async function sunMap() {
  const W = 8192, H = 4096, sum = new Float32Array(W * H), weight = new Float32Array(W * H), DEG = Math.PI / 180;
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  let rows = 0;
  for (const { file, time } of SUN_DAYS) {
    const { data: g, info } = await sharp(raw(file)).extractChannel('green').raw().toBuffer({ resolveWithObject: true });
    const S = info.width;
    // Disc edge along the middle row and column gives centre and radius.
    const edge = (f) => { let a = 0, b = S - 1; while (f(a) < 60) a++; while (f(b) < 60) b--; return [a, b]; };
    const [x0, x1] = edge((i) => g[(S >> 1) * S + i]), [y0, y1] = edge((i) => g[i * S + (S >> 1)]);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = (x1 - x0 + y1 - y0) / 4;
    if (Math.abs(x1 - x0 - (y1 - y0)) > 20) throw new Error(`${file}: disc is not round`);
    const hist = new Uint32Array(256); let n = 0;
    for (let i = 0; i < g.length; i += 7) if (g[i] > 60) { hist[g[i]]++; n++; }
    let quiet = 0; for (let c = 0; c < n / 2;) c += hist[++quiet];
    const t = MakeTime(new Date(time)), a = RotationAxis(Body.Sun, t), z = [a.north.x, a.north.y, a.north.z];
    const node = unit(cross([0, 0, 1], z)), side = cross(z, node), x = node.map((v, i) => v * Math.cos(a.spin * DEG) + side[i] * Math.sin(a.spin * DEG)), y = cross(z, x);
    const s = GeoVector(Body.Sun, t, false), toEarth = unit([-s.x, -s.y, -s.z]);
    const right = unit(cross(z, toEarth)), up = cross(toEarth, right); // image: solar north up, solar west right
    const B = [x, y, z].map((v) => [dot(v, right), dot(v, up), dot(v, toEarth)]);
    for (let j = 0; j < H; j++) {
      const lat = (0.5 - (j + 0.5) / H) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
      for (let i = 0; i < W; i++) {
        const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI, p = [cl * Math.cos(lon), cl * Math.sin(lon), sl];
        const mu = p[0] * B[0][2] + p[1] * B[1][2] + p[2] * B[2][2];
        if (mu < 0.12) continue;
        const px = cx + R * (p[0] * B[0][0] + p[1] * B[1][0] + p[2] * B[2][0]), py = cy - R * (p[0] * B[0][1] + p[1] * B[1][1] + p[2] * B[2][1]);
        const k = mu ** 24, fx = px | 0, fy = py | 0, u = px - fx, v = py - fy, o = fy * S + fx;
        sum[j * W + i] += (k * ((g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + S] * (1 - u) + g[o + S + 1] * u) * v)) / quiet;
        weight[j * W + i] += k;
      }
    }
    rows++;
  }
  const out = Buffer.alloc(W * H); let empty = 0;
  for (let i = 0; i < W * H; i++) { if (!weight[i]) empty++; out[i] = Math.min(255, Math.max(0, Math.round((weight[i] ? sum[i] / weight[i] : 1) * 200))); }
  await Promise.all([[W, '8k'], [2048, '2k']].map(([z, n]) => sharp(out, { raw: { width: W, height: H, channels: 1 } }).resize(z).jpeg({ quality: 92 }).toFile(pub(`textures/sun_${n}.jpg`))));
  console.log(`  sun: ${rows} days joined, ${((100 * empty) / W / H).toFixed(2)}% of the surface unseen (poles tilted away)`);
  return ['sun', { source: [W, H], sizes: { '2k': 2048, '8k': W }, ext: 'jpg', meanLinear: [1, 1, 1], quiet: 200 / 255 }];
}

export const DETAIL = {
  earth_day: async () => globe('earth_day', 8192, DAY, { across: 4, down: 2 }),
  day_tiles: async () => pack('earth_day', 168, 84, DAY.map((t) => ({ image: () => sharp(raw(t.file), big), cols: 42, rows: 42, x: t.x * 42, y: t.y * 42 })), 80),
  // Night lights at 1 km.
  night_tiles: async () => pack('earth_night', 84, 42, DAY.map((t) => ({ image: () => sharp(raw(t.file.replace('bmng_200412', 'night_2016')), big).extractChannel(0), cols: 21, rows: 21, x: t.x * 21, y: t.y * 21 })), 85),
  clean_clouds: async () => { for (const s of ['E', 'W']) if (existsSync(raw(`cloud_${s}.png`))) await cleanCloud(s); },
  earth_clouds: async () => (existsSync(raw('cloud_E.png')) && existsSync(raw('cloud_W.png')) ? globe('earth_clouds', 8192, CLOUD, { across: 2, down: 1 }) : undefined),
  cloud_tiles: async () => (existsSync(raw('cloud_E.png')) && existsSync(raw('cloud_W.png')) ? pack('earth_clouds', 84, 42, CLOUD.map((t) => ({ image: () => sharp(raw(t.file), big).extractChannel(0), cols: 42, rows: 42, x: t.x * 42, y: 0 })), 82) : undefined),
  moon_tiles: async () => pack('moon', 54, 27, [{ image: () => sharp(raw('lroc_color_poles.tif'), big).removeAlpha(), cols: 54, rows: 27, x: 0, y: 0 }], 86),
  // 480 source rows make exactly one row of tiles. Four bands keep memory low.
  slope_tiles: async () => pack('moon_normal', 48, 24, [0, 1, 2, 3].map((k) => ({ image: () => moonSlopes(k * 2880, (k + 1) * 2880), cols: 48, rows: 6, x: 0, y: k * 6 })), 90, '4:4:4'),
  // Jupiter's large moons at close to the full size of the USGS maps.
  io_tiles: async () => pack('io', 22, 11, [{ image: () => sharp(raw('Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif'), big).removeAlpha(), cols: 22, rows: 11, x: 0, y: 0 }], 88),
  europa_tiles: async () => pack('europa', 38, 19, [{ image: () => sharp(raw('Europa_Voyager_GalileoSSI_global_mosaic_500m.tif'), big).extractChannel(0), cols: 38, rows: 19, x: 0, y: 0 }], 88),
  ganymede_tiles: async () => pack('ganymede', 22, 11, [{ image: () => sharp(raw('Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif'), big).removeAlpha(), cols: 22, rows: 11, x: 0, y: 0 }], 88),
  callisto_tiles: async () => pack('callisto', 28, 14, [{ image: () => sharp(raw('Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif'), big).extractChannel(0), cols: 28, rows: 14, x: 0, y: 0 }], 88),
  mars_slopes: marsSlopes,
  mars_height: marsHeight,
  earth_height: earthHeight,
  mercury_slopes: mercurySlopes,
  moon_height: moonHeight,
  sun: sunMap,
  // Must come last. A browser needs 134 MB to decode one 8K map, so each is cut into eight bands that load one by one.
  strips: async () => {
    const p = pub('data/textures.json'), all = JSON.parse(await readFile(p, 'utf8'));
    for (const [name, info] of Object.entries(all)) {
      const file = pub(`textures/${name}_8k.jpg`);
      if (['milkyway', 'saturn_ring'].includes(name) || !info.sizes['8k'] || !existsSync(file)) continue;
      const { width, height } = await sharp(file).metadata(), h = Math.ceil(height / 8);
      const { data, info: raw8 } = await sharp(file, big).raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i * h < height; i++) {
        const top = i * h, rows = Math.min(h, height - top);
        await sharp(data.subarray(top * width * raw8.channels, (top + rows) * width * raw8.channels), { raw: { width, height: rows, channels: raw8.channels } }).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toFile(pub(`textures/${name}_8k_${i}.jpg`));
      }
      info.strip = h; info.height = height; info.sizes['8k'] = width;
      await rm(file);
    }
    await writeFile(p, JSON.stringify(all, null, 1));
  },
};

// node scripts/convert-detail.mjs name ... : run chosen steps, in order
export async function runDetail(names = Object.keys(DETAIL)) {
  const found = {};
  for (const n of names) { const r = await DETAIL[n](); if (Array.isArray(r)) found[r[0]] = r[1]; }
  if (Object.keys(found).length) {
    const p = pub('data/textures.json');
    let old = {}; try { old = JSON.parse(await readFile(p, 'utf8')); } catch { /* first run */ }
    await writeFile(p, JSON.stringify({ ...old, ...found }, null, 1));
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await runDetail(process.argv.slice(2).length ? process.argv.slice(2) : undefined);
