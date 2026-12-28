import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, type Texture } from 'three';
import { DISPLAY } from '../render/post';

/** Repeatable random numbers, so the ship has the same scratches every time. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const N = 512;
/** Wear of the ship's own paint, one tile = 0.4 m. Red: patches. Green: scratches. Blue: grain. Alpha: rub marks. */
function wearMap(): Texture {
  const rnd = random(7), out = new Uint8Array(N * N * 4), fbm = new Float32Array(N * N);
  for (let o = 0, size = 4, amp = 0.5; o < 6; o++, size *= 2, amp *= 0.55) {
    const g = Float32Array.from({ length: size * size }, rnd);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * size, v = (y / N) * size, i = u | 0, j = v | 0, f = u - i, h = v - j, p = f * f * (3 - 2 * f), q = h * h * (3 - 2 * h), at = (a: number, b: number) => g[(b % size) * size + (a % size)];
      fbm[y * N + x] += amp * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q);
    }
  }
  const c = new OffscreenCanvas(N, N), k = c.getContext('2d', { willReadFrequently: true })!;
  k.fillStyle = '#000'; k.fillRect(0, 0, N, N); k.lineCap = 'round';
  const stroke = (colour: string, width: number, l: number, bend: number) => {
    const x = rnd() * N, y = rnd() * N, a = rnd() * Math.PI, dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    k.strokeStyle = colour; k.lineWidth = width;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { k.beginPath(); k.moveTo(x + ox, y + oy); k.quadraticCurveTo(x + dx / 2 + oy * 0 + ox + (rnd() - 0.5) * bend, y + dy / 2 + oy, x + dx + ox, y + dy + oy); k.stroke(); }
  };
  for (let i = 0; i < 260; i++) stroke(`rgba(255,0,0,${0.15 + 0.6 * rnd() ** 3})`, 0.5 + rnd() * 0.7, 6 + 70 * rnd() ** 2, 0);
  k.globalCompositeOperation = 'lighter'; k.filter = 'blur(5px)';
  for (let i = 0; i < 40; i++) stroke(`rgba(0,0,255,${0.1 + 0.25 * rnd()})`, 5 + rnd() * 16, 20 + 60 * rnd(), 0);
  const d = k.getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) { out[i * 4] = Math.min(255, Math.max(0, (fbm[i] - 0.25) * 2 * 160)); out[i * 4 + 1] = d[i * 4]; out[i * 4 + 2] = rnd() * 255; out[i * 4 + 3] = d[i * 4 + 2]; }
  const t = new DataTexture(out, N, N, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

let shared: Texture | null = null;

/** Makes a material write finished screen colours: the cabin is drawn to an ordinary 8-bit picture. */
export function shown<M extends MeshStandardMaterial>(m: M): M {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${DISPLAY}`).replace('#include <colorspace_fragment>', 'gl_FragColor.rgb = display(gl_FragColor.rgb) + (grain(gl_FragCoord.xy) - 0.5) / 255.0;');
  };
  m.customProgramCacheKey = () => before.toString();
  return m;
}

/** Painted and bare metal with chipped edges, scratches, rub marks and dirt in the corners. */
export function paint(): MeshStandardMaterial {
  const map = (shared ??= wearMap()), m = new MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWear = { value: map };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 face, look; varying vec4 vFace, vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vLook = look;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWear; varying vec4 vFace, vLook;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 wuv = vFace.xy * 2.5 + vec2(vLook.w * 17.0, vLook.w * 31.0);
        vec4 worn = texture2D(uWear, wuv);
        float patch_ = texture2D(uWear, wuv * 0.23 + 0.37).r;
        float rim = min(vFace.z - abs(vFace.x), vFace.w - abs(vFace.y)), use = vLook.z, small = clamp(min(vFace.z, vFace.w) / 0.03, 0.15, 1.0);
        float chip = smoothstep(0.0008, 0.0, rim - (worn.r * 0.75 + worn.b * 0.12 - 0.42) * 0.016 * small * use) * step(0.01, use);
        chip = max(chip, smoothstep(0.22, 0.6, worn.g * (0.4 + use)) * 0.75);
        float dirt = (1.0 - smoothstep(0.0, 0.05, rim)) * 0.45 * small + smoothstep(0.42, 0.8, patch_) * 0.4;
        diffuseColor.rgb *= 1.0 - use * dirt - 0.10 * (worn.b - 0.5) - 0.45 * (worn.r - 0.5) - 0.3 * (patch_ - 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.02, worn.a * use);
        vec3 bare = vec3(0.40, 0.39, 0.37) * (0.75 + 0.5 * worn.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, bare, chip * (1.0 - vLook.x));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(vLook.y + 0.18 * (worn.r - 0.5) - 0.22 * worn.a * use, 0.38, chip), 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.45 * max(vLook.x, chip);'); // kept below 1: the cabin has no mirror image to reflect
  };
  return shown(m);
}

/** Fine scratches and smears in the window. Red and green: direction, blue: scratch, alpha: smear. One tile = 0.5 m. */
export function scratches(): Texture {
  const size = 1024, rnd = random(23), c = new OffscreenCanvas(size, size), k = c.getContext('2d', { willReadFrequently: true })!, s = new OffscreenCanvas(size, size), q = s.getContext('2d', { willReadFrequently: true })!;
  k.fillStyle = 'rgb(128,128,0)'; k.fillRect(0, 0, size, size); q.fillStyle = '#000'; q.fillRect(0, 0, size, size);
  const line = (x: number, y: number, a: number, l: number, turn: number, w: number, bright: number) => {
    for (let t = 0; t < l; t += 6) {
      const nx = x + Math.cos(a) * 6, ny = y + Math.sin(a) * 6, f = Math.sin((Math.PI * (t + 3)) / l);
      k.strokeStyle = `rgba(${128 + 127 * Math.cos(2 * a)},${128 - 127 * Math.sin(2 * a)},255,${bright * f})`; k.lineWidth = w; // canvas y runs down, map y up
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { if (x + ox < -8 || x + ox > size + 8 || y + oy < -8 || y + oy > size + 8) continue; k.beginPath(); k.moveTo(x + ox, y + oy); k.lineTo(nx + ox, ny + oy); k.stroke(); }
      x = nx; y = ny; a += turn;
    }
  };
  for (let i = 0; i < 1500; i++) line(rnd() * size, rnd() * size, rnd() * 6.283, 12 + 160 * rnd() ** 3, (rnd() - 0.5) * 0.05, 0.6 + 0.5 * rnd(), 0.12 + 0.5 * rnd() ** 3);
  for (let i = 0; i < 9; i++) line(rnd() * size, rnd() * size, rnd() * 6.283, 200 + 300 * rnd(), (rnd() - 0.5) * 0.02, 1.4, 0.9);
  q.filter = 'blur(14px)'; q.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) { q.strokeStyle = `rgba(255,255,255,${0.05 + 0.18 * rnd()})`; q.lineWidth = 8 + 40 * rnd(); q.beginPath(); const x = rnd() * size, y = rnd() * size; q.moveTo(x, y); q.quadraticCurveTo(x + 80 * rnd(), y + 60 * rnd(), x + 200 * (rnd() - 0.3), y + 90 * (rnd() - 0.3)); q.stroke(); }
  q.filter = 'none';
  for (let i = 0; i < 900; i++) { q.fillStyle = `rgba(255,255,255,${0.2 + 0.5 * rnd()})`; q.beginPath(); q.arc(rnd() * size, rnd() * size, 0.4 + 0.9 * rnd() ** 4, 0, 7); q.fill(); }
  const a = k.getImageData(0, 0, size, size).data, b = q.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, o = ((size - 1 - y) * size + x) * 4; out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = b[i]; }
  const t = new DataTexture(out, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function canvasTexture(c: OffscreenCanvas): CanvasTexture {
  const t = new CanvasTexture(c as unknown as HTMLCanvasElement);
  t.colorSpace = 'srgb'; t.anisotropy = 4;
  return t;
}
