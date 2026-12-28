// Converts raw/ into public/. Resizes, re-encodes and packs only; no pixels or stars are invented.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { FloatType } from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { SOURCES } from './sources.mjs';

const raw = (f) => fileURLToPath(new URL(`../raw/${f}`, import.meta.url));
const pub = (f) => fileURLToPath(new URL(`../public/${f}`, import.meta.url));
const big = { limitInputPixels: false };
sharp.cache(false);

// ---------- stars ----------
const NO_COLOUR = 32767;

function splitCsv(line) {
  const out = [];
  let cur = '', q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (c === ',' && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

export async function loadHyg() {
  const lines = gunzipSync(await readFile(raw('hygdata_v42.csv.gz'))).toString('utf8').split(/\r?\n/);
  const head = splitCsv(lines[0]);
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  return lines.slice(1).filter(Boolean).map((l) => {
    const f = splitCsv(l), n = (k) => Number(f[col[k]]), s = (k) => f[col[k]] ?? '';
    // HYG gives x,y,z to 6 decimals; ra/dec/dist reproduce them.
    return {
      hip: s('hip'), proper: s('proper'), bf: s('bf').replace(/\s+/g, ' ').trim(), con: s('con'), spect: s('spect'),
      ra: n('ra'), dec: n('dec'), dist: n('dist'), mag: n('mag'), absmag: n('absmag'),
      ci: s('ci') === '' ? null : n('ci'), x: n('x'), y: n('y'), z: n('z'),
    };
  });
}

async function stars(all) {
  // The Sun is drawn as a body, not a catalogue star. dist >= 100000 is HYG's "no usable parallax" marker.
  const rest = all.filter((s) => s.proper !== 'Sol').sort((a, b) => a.mag - b.mag);
  const real = rest.filter((s) => s.dist < 100000), backdrop = rest.filter((s) => s.dist >= 100000);
  const buf = Buffer.alloc(16 + 16 * rest.length);
  buf.write('STR1', 0, 'latin1');
  buf.writeUInt32LE(real.length, 4);
  buf.writeUInt32LE(backdrop.length, 8);
  buf.writeFloatLE(2000, 12);
  let o = 16;
  for (const s of [...real, ...backdrop]) {
    const far = s.dist >= 100000, r = far ? s.dist : 1;
    buf.writeFloatLE(s.x / r, o); buf.writeFloatLE(s.y / r, o + 4); buf.writeFloatLE(s.z / r, o + 8);
    buf.writeInt16LE(Math.round((far ? s.mag : s.absmag) * 1000), o + 12);
    buf.writeInt16LE(s.ci === null ? NO_COLOUR : Math.round(s.ci * 1000), o + 14);
    o += 16;
  }
  await writeFile(pub('data/stars.bin'), buf);
  const names = [];
  [...real, ...backdrop].forEach((s, i) => {
    if (s.proper || s.mag < 6.5) {
      names.push({ i, name: s.proper || undefined, bf: s.bf || undefined, con: s.con, hip: s.hip || undefined,
        sp: s.spect || undefined, mag: s.mag, ci: s.ci, dist: i < real.length ? s.dist : null });
    }
  });
  await writeFile(pub('data/star-names.json'), JSON.stringify(names));
  console.log(`  stars: ${real.length} with distances, ${backdrop.length} backdrop only, ${names.length} named/bright`);
}

// ---------- Milky Way ----------
const flux = (m) => 10 ** (-0.4 * m);
const MAG0_LUX = 2.54e-6; // illuminance of a V=0 star outside the atmosphere (Allen's Astrophysical Quantities)

async function exr(file) {
  const b = await readFile(raw(file));
  const t = new EXRLoader().setDataType(FloatType).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const ch = t.data.length / (t.width * t.height);
  return { d: t.data, w: t.width, h: t.height, ch };
}
const lum = (m, i) => 0.2126 * m.d[i] + 0.7152 * m.d[i + 1] + 0.0722 * m.d[i + 2];

// NASA's units are arbitrary. The star map minus the Milky Way map leaves single catalogue stars, so
// comparing those with HYG magnitudes gives the absolute scale of the diffuse light.
async function calibrate(all) {
  const mw = await exr('milkyway_2020_4k.exr'), st = await exr('starmap_2020_4k.exr');
  const { w, h } = mw, px = (2 * Math.PI) / w;
  const pick = all.filter((s) => s.mag > 2.5 && s.mag < 5.5 && Math.abs(s.dec) < 50);
  const measure = (flip) => pick.map((s) => {
    const cx = (((0.5 - s.ra / 24) % 1) + 1) % 1 * w, cy = (flip ? 0.5 + s.dec / 180 : 0.5 - s.dec / 180) * h;
    const c = Math.cos((s.dec * Math.PI) / 180), rx = Math.ceil(3 / c);
    let sum = 0;
    for (let y = Math.floor(cy) - 3; y <= Math.floor(cy) + 3; y++) for (let x = Math.floor(cx) - rx; x <= Math.floor(cx) + rx; x++) {
      const i = (y * w + ((x + w) % w)) * mw.ch;
      sum += lum(st, i) - lum(mw, i);
    }
    return { mag: s.mag, k: (sum * px * px * c) / flux(s.mag) };
  });
  const med = (a) => a.map((r) => r.k).sort((p, q) => p - q)[a.length >> 1];
  const up = measure(false), dn = measure(true), flip = med(dn) > med(up);
  const good = flip ? dn : up, k = med(good);
  const bright = med(good.filter((r) => r.mag < 4)), faint = med(good.filter((r) => r.mag >= 4.8));
  const contrast = Math.max(med(up), med(dn)) / Math.max(Math.min(med(up), med(dn)), 1e-30);
  console.log(`  sky calibration: k=${k.toExponential(3)} bright/faint=${(bright / faint).toFixed(2)} orientation contrast=${contrast.toExponential(1)} rows ${flip ? 'south' : 'north'} first`);
  if (!(contrast > 20)) throw new Error('Milky Way map does not line up with the star catalogue');
  return { k, flip, linearity: bright / faint, orientationContrast: contrast };
}

async function milkyWay(all) {
  const cal = await calibrate(all);
  const m = await exr('milkyway_2020_8k.exr');
  const scale = MAG0_LUX / cal.k; // map units -> cd/m^2
  const sample = [];
  for (let i = 0; i < m.d.length; i += m.ch * 97) sample.push(Math.max(m.d[i], m.d[i + 1], m.d[i + 2]));
  sample.sort((a, b) => a - b);
  const max = sample[Math.floor(sample.length * 0.9998)];
  const out = Buffer.alloc(m.w * m.h * 3);
  let sum = 0, area = 0;
  for (let y = 0; y < m.h; y++) {
    const sy = cal.flip ? m.h - 1 - y : y, c = Math.cos(((y + 0.5) / m.h - 0.5) * Math.PI);
    for (let x = 0; x < m.w; x++) {
      const i = (sy * m.w + x) * m.ch, o = (y * m.w + x) * 3;
      for (let j = 0; j < 3; j++) out[o + j] = Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, m.d[i + j]) / max)));
      if (!(x & 7)) { sum += lum(m, i) * c; area += c; }
    }
  }
  const src = { raw: { width: m.w, height: m.h, channels: 3 } };
  await Promise.all([[8192, '8k'], [4096, '4k'], [2048, '2k']].map(([w, n]) =>
    sharp(out, { ...src, ...big }).resize(w).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toFile(pub(`textures/milkyway_${n}.jpg`))));
  const info = { maxLuminance: max * scale, meanLuminance: (sum / area) * scale, encoding: 'sqrt', ...cal };
  await writeFile(pub('data/milkyway.json'), JSON.stringify(info, null, 1));
  console.log(`  Milky Way: mean ${info.meanLuminance.toExponential(2)} cd/m2, max ${info.maxLuminance.toExponential(2)} cd/m2`);
}

// ---------- surface maps ----------
const lin = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

async function map(s) {
  const meta = await sharp(raw(s.file), big).metadata();
  const alpha = s.type === 'png';
  const sizes = s.out === 'saturn_ring' ? [[Math.min(8192, meta.width), '8k'], [2048, '2k']]
    : [[2048, '2k'], ...(meta.width > 2048 ? [[Math.min(8192, meta.width), '8k']] : [])];
  // One decode of the source, then resize from pixels.
  const top = Math.max(...sizes.map((z) => z[0]));
  let p = sharp(raw(s.file), big);
  if (meta.depth === 'ushort') p = p.toColourspace('srgb');
  if (!alpha) p = p.removeAlpha();
  const base = await p.resize({ width: top, height: s.out === 'saturn_ring' ? 1 : top / 2, fit: 'fill' }).raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  const rawIn = { raw: { width: base.info.width, height: base.info.height, channels: base.info.channels } };
  const ext = alpha ? 'png' : 'jpg';
  await Promise.all(sizes.map(([w, n]) => {
    const r = sharp(base.data, { ...rawIn, ...big }).resize({ width: w, height: s.out === 'saturn_ring' ? 1 : w / 2, fit: 'fill' });
    return (alpha ? r.png() : r.jpeg({ quality: 91, chromaSubsampling: s.out.includes('normal') ? '4:4:4' : '4:2:0' })).toFile(pub(`textures/${s.out}_${n}.${ext}`));
  }));
  // Area-weighted mean reflectance of the map, so each world can be scaled to its measured albedo.
  const { data, info } = await sharp(base.data, { ...rawIn, ...big }).resize({ width: 512, height: s.out === 'saturn_ring' ? 1 : 256, fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const sum = [0, 0, 0]; let a = 0;
  for (let y = 0; y < info.height; y++) {
    const c = Math.cos(((y + 0.5) / info.height - 0.5) * Math.PI);
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      for (let j = 0; j < 3; j++) sum[j] += lin[data[i + (info.channels < 3 ? 0 : j)]] * c;
      a += c;
    }
  }
  console.log(`  ${s.out}: ${meta.width}x${meta.height} -> ${sizes.map((z) => z[0]).join(', ')}`);
  return [s.out, { source: [meta.width, meta.height], sizes: Object.fromEntries(sizes.map(([w, n]) => [n, w])), ext, meanLinear: sum.map((v) => +(v / a).toFixed(5)) }];
}

// Moon slopes from LOLA elevation. Samples are 0.5 m steps; x = east slope, y = north slope.
async function moonNormals(s) {
  const { data, info } = await sharp(raw(s.file), big).toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info, d = new Uint16Array(data.buffer, data.byteOffset, data.length / 2);
  const R = 1737400, dy = (Math.PI * R) / h, out = Buffer.alloc(w * h * 3);
  const at = (x, y) => d[(Math.min(h - 1, Math.max(0, y)) * w + ((x + w) % w)) * ch] * 0.5;
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < h; y++) {
    const dx = dy * Math.max(0.02, Math.cos(((y + 0.5) / h - 0.5) * Math.PI));
    for (let x = 0; x < w; x++) {
      const v = at(x, y); if (v < lo) lo = v; if (v > hi) hi = v;
      const e = (at(x + 1, y) - at(x - 1, y)) / (2 * dx), n = (at(x, y - 1) - at(x, y + 1)) / (2 * dy), l = Math.hypot(e, n, 1), o = (y * w + x) * 3;
      out[o] = Math.round(127.5 * (1 - e / l)); out[o + 1] = Math.round(127.5 * (1 - n / l)); out[o + 2] = Math.round(127.5 * (1 + 1 / l));
    }
  }
  const range = (hi - lo) / 1000;
  if (range < 15 || range > 25) throw new Error(`Moon elevation range is ${range.toFixed(1)} km; expected about 20 km`);
  const src = { raw: { width: w, height: h, channels: 3 } };
  await Promise.all([[w, '8k'], [2048, '2k']].map(([z, n]) => sharp(out, src).resize(z).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toFile(pub(`textures/moon_normal_${n}.jpg`))));
  console.log(`  moon_normal: ${w}x${h}, elevation range ${range.toFixed(1)} km`);
  return ['moon_normal', { source: [w, h], sizes: { '2k': 2048, '8k': w }, ext: 'jpg', elevationRangeKm: range }];
}

export async function convertAll() {
  await mkdir(pub('data'), { recursive: true });
  await mkdir(pub('textures'), { recursive: true });
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  const want = (n) => !only || only.includes(n);
  const sky = async () => {
    const all = await loadHyg();
    if (want('stars')) await stars(all);
    if (want('milkyway')) await milkyWay(all);
  };
  const maps = async () => {
    const queue = SOURCES.filter((s) => s.out && want(s.out)), done = [];
    // Two at a time: some sources are over 200 megapixels.
    await Promise.all([0, 1].map(async () => {
      for (let s; (s = queue.shift());) done.push(await (s.height ? moonNormals(s) : map(s)).catch((e) => { throw new Error(`raw/${s.file}: ${e.message}`); }));
    }));
    let old = {};
    if (only) try { old = JSON.parse(await readFile(pub('data/textures.json'), 'utf8')); } catch { /* first run */ }
    if (done.length) await writeFile(pub('data/textures.json'), JSON.stringify({ ...old, ...Object.fromEntries(done.sort()) }, null, 1));
  };
  await Promise.all([sky(), maps()]);
  if (!only) await (await import('./convert-detail.mjs')).runDetail();
  const credits = SOURCES.map(({ file, url, source, page, licence, note, mission }) => ({ file, url, source, page, licence, note, mission }));
  await writeFile(pub('data/credits.json'), JSON.stringify(credits, null, 1));
  console.log('done');
}
