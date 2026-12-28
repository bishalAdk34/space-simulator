import { BufferAttribute, BufferGeometry, DataTexture, FloatType, HalfFloatType, LinearFilter, Mesh, RedFormat, RepeatWrapping, ShaderMaterial, Vector3, DataUtils, type Texture } from 'three';
import type { BodyData } from '../data/bodies';
import { cross, unit, type V3 } from '../math/vec';
import { MOON_GLSL } from '../sim/moonlight';
import { OVER, Surface, SURFACE_GLSL, type Depth, type Light, type Shared } from './surface';
import { TILES_GLSL, TileWindow } from './tiles';

const SHADE = /* glsl */ `
  uniform sampler2D uMap, uSlope, uTiles, uTilesReady, uSlopeTiles, uSlopeReady;
  uniform vec4 uTilesFrame, uSlopeFrame;
  uniform float uScale;
  ${TILES_GLSL}
  ${MOON_GLSL}
  /** Light leaving the ground at unit position p towards v (both body axes). */
  vec3 moon(vec3 p, vec3 v) {
    vec2 uv = mapUv(p), dx, dy; mapGrad(uv, dx, dy);
    float w;
    vec3 colour = textureGrad(uMap, uv, dx, dy).rgb;
    vec4 fine = tile(uTiles, uTilesReady, uTilesFrame, uv, dx, dy, w);
    colour = mix(colour, fine.rgb, w) * uScale;
    vec2 s = textureGrad(uSlope, uv, dx, dy).rg;
    fine = tile(uSlopeTiles, uSlopeReady, uSlopeFrame, uv, dx, dy, w);
    s = mix(s, fine.rg, w) * 2.0 - 1.0;
    vec3 east = normalize(vec3(-p.y, p.x, 1e-9)), north = cross(p, east), n = normalize(s.x * east + s.y * north + sqrt(max(1.0 - dot(s, s), 0.0025)) * p);
    float mu = max(dot(n, v), 0.02), up = dot(p, uSun), mu0 = max(dot(n, uSun), 0.0) * smoothstep(-0.03, 0.03, up); // peaks past the terminator still catch the Sun
    float seen = sunVisible(p * uR);
    vec3 l = vec3(uLux * seen * moonGround(mu0, mu, dot(v, uSun)));
    // Inside Earth's shadow the only light is sunlight bent through Earth's air: about 10 magnitudes
    // down, coppery in the middle and paler towards the edge, where light passes higher through the air.
    if (seen < 1.0) l += uLux * (1.0 - seen) * mix(vec3(3.6e-4, 1.25e-4, 6.5e-5), vec3(8.0e-5, 1.9e-5, 7.0e-6), sqrt(umbraDepth(p * uR))) * step(0.0, up) * mu0;
    // Earthshine.
    l += uFillLux * vec3(0.92, 1.0, 1.18) * moonGround(max(dot(n, uFill), 0.0), mu, dot(v, uFill));
    return colour * l / PI;
  }`;

/** Elevation of the Moon from LOLA, kept on the CPU too so that altitude means height above real ground. */
export class MoonHeights {
  constructor(readonly km: Float32Array, readonly width: number, readonly height: number) {}

  static async load(url: string): Promise<MoonHeights> {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Missing ${url}. Run: npm run assets`);
    const raw = new Uint16Array(await r.arrayBuffer()), width = 4096, height = 2048, km = new Float32Array(width * height);
    if (raw.length !== km.length) throw new Error(`${url} is damaged. Run: npm run assets`);
    for (let i = 0; i < km.length; ) { // half metres, offset 10 km; in small parts so that no frame is held up
      for (const end = i + (1 << 20); i < end; i++) km[i] = (raw[i] - 20000) / 2000;
      await new Promise((f) => setTimeout(f, 0));
    }
    return new MoonHeights(km, width, height);
  }

  /** Height above the 1737.4 km sphere at map position u, v (v = 0 at the south pole). */
  at(u: number, v: number): number {
    const { width: w, height: h, km } = this, x = (((u % 1) + 1) % 1) * w - 0.5, y = Math.min(h - 1.001, Math.max(0, (1 - v) * h - 0.5)), i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j;
    const a = (i + w) % w, b = (i + 1) % w;
    return (km[j * w + a] * (1 - p) + km[j * w + b] * p) * (1 - q) + (km[(j + 1) * w + a] * (1 - p) + km[(j + 1) * w + b] * p) * q;
  }
}

const RINGS = 220, SPOKES = 640, TERRAIN_TOP = 450; // km

export class MoonSurface extends Surface {
  private readonly tiles: TileWindow;
  private readonly slopes: TileWindow;
  private terrain: Mesh | null = null;
  private heights: MoonHeights | null = null;
  private readonly disc: Mesh;

  constructor(body: BodyData, map: Texture, slope: Texture, scale: number, shared: Shared, depth: Depth, anisotropy: number) {
    super(body, shared, depth);
    this.tiles = new TileWindow('/data/moon.tiles', 4, true, anisotropy);
    this.slopes = new TileWindow('/data/moon_normal.tiles', 2, false, anisotropy);
    Object.assign(this.u, {
      uMap: { value: map }, uSlope: { value: slope }, uScale: { value: scale },
      uTiles: this.tiles.uniforms.map, uTilesReady: this.tiles.uniforms.ready, uTilesFrame: this.tiles.uniforms.frame,
      uSlopeTiles: this.slopes.uniforms.map, uSlopeReady: this.slopes.uniforms.ready, uSlopeFrame: this.slopes.uniforms.frame,
    });
    this.disc = this.pass(/* glsl */ `${SHADE}
      void main() {
        if (hidden()) discard;
        Hit h = hit();
        vec3 l = moon(h.p, -normalize(vRay));
        if (h.cover <= 0.0) discard;
        gl_FragColor = vec4(min(l * uExposure, 6.0e4), 1.0) * h.cover;
        writeDepth(h.t);
      }`, OVER);
  }

  setMap(t: Texture): void { this.swap('uMap', t); }
  setSlope(t: Texture): void { this.swap('uSlope', t); }
  get idle(): boolean { return this.tiles.idle && this.slopes.idle; }
  get hasTerrain(): boolean { return !!this.terrain; }
  /** Height of the ground below the camera, km. */
  get ground(): number { const [u, v] = this.below; return this.heights?.at(u, v) ?? 0; }

  setHeights(h: MoonHeights, linearFloat: boolean): void {
    this.heights = h;
    const t = linearFloat ? new DataTexture(h.km, h.width, h.height, RedFormat, FloatType)
      : new DataTexture(Uint16Array.from(h.km, (v) => DataUtils.toHalfFloat(v)), h.width, h.height, RedFormat, HalfFloatType);
    t.minFilter = t.magFilter = LinearFilter; t.wrapS = RepeatWrapping; t.needsUpdate = true;
    Object.assign(this.u, { uHeight: { value: t }, uUp: { value: new Vector3() }, uEast: { value: new Vector3() }, uNorth: { value: new Vector3() }, uAlt: { value: 1 }, uSpan: { value: 1 }, uRelief: { value: 1 } });
    // Rings of ground around the point below the camera, close together near it, reaching past the horizon.
    const p = new Float32Array((RINGS + 1) * SPOKES * 3), index = new Uint32Array(RINGS * SPOKES * 6);
    let q = 0;
    for (let r = 0; r <= RINGS; r++) for (let s = 0; s < SPOKES; s++) {
      const o = (r * SPOKES + s) * 3, a = (2 * Math.PI * (s + (r & 1) * 0.5)) / SPOKES;
      p[o] = Math.cos(a); p[o + 1] = Math.sin(a); p[o + 2] = (Math.exp((5 * r) / RINGS) - 1) / (Math.exp(5) - 1);
      if (r < RINGS) { const n = (s + 1) % SPOKES, A = r * SPOKES + s, B = r * SPOKES + n, C = A + SPOKES, D = B + SPOKES; index.set([A, C, B, B, C, D], q); q += 6; }
    }
    const g = new BufferGeometry().setAttribute('position', new BufferAttribute(p, 3)).setIndex(new BufferAttribute(index, 1));
    this.terrain = new Mesh(g, new ShaderMaterial({
      uniforms: this.u, defines: { DEPTH: 0 },
      vertexShader: /* glsl */ `
        uniform sampler2D uHeight;
        uniform mat3 uAxes;
        uniform vec3 uUp, uEast, uNorth;
        uniform float uAlt, uSpan, uRelief, uR;
        varying vec3 vP, vRay;
        void main() {
          float a = position.z * uSpan, s = sin(a), half_ = sin(0.5 * a);
          vec3 side = uEast * position.x + uNorth * position.y;
          vP = uUp * cos(a) + side * s;
          vec2 uv = vec2(atan(vP.y, vP.x) / 6.28318531 + 0.5, 0.5 - asin(clamp(vP.z, -1.0, 1.0)) / 3.14159265);
          float h = textureLod(uHeight, uv, 0.0).r * uRelief;
          // Offsets from the camera, built from small numbers so that nothing is lost to rounding.
          vRay = uUp * (h - uAlt - (uR + h) * 2.0 * half_ * half_) + side * (uR + h) * s;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (transpose(uAxes) * vRay), 1.0);
        }`,
      fragmentShader: /* glsl */ `${SURFACE_GLSL}\n${SHADE}
        varying vec3 vP;
        void main() { if (hidden()) discard; gl_FragColor = vec4(min(moon(normalize(vP), -normalize(vRay)) * uExposure, 6.0e4), 1.0); }`,
      side: 2,
    }));
    this.terrain.frustumCulled = false;
    this.meshes.push(this.terrain);
  }

  refresh(l: Light, renderer: Parameters<TileWindow['update']>[0]): void {
    this.update(l);
    const close = !!this.terrain && this.altitude < TERRAIN_TOP;
    this.disc.visible = !close;
    if (this.terrain) this.terrain.visible = close;
    if (this.altitude < 6000) { const [u, v] = this.below; this.tiles.update(renderer, u, v); this.slopes.update(renderer, u, v); }
    if (!close) return;
    const up = this.local, east = unit(cross([0, 0, 1], up)), north = cross(up, east) as V3, set = (k: string, v: V3) => (this.u[k].value as Vector3).set(...v);
    set('uUp', up); set('uEast', east); set('uNorth', north);
    const R = this.body.meanRadius;
    this.u.uAlt.value = this.altitude;
    this.u.uSpan.value = Math.acos(R / (R + Math.max(0.5, this.altitude + 9))) + Math.acos(R / (R + 10.8)); // down to the horizon, then as far as the tallest peak can still show
    this.u.uRelief.value = 1 - Math.min(1, Math.max(0, (this.altitude - 250) / (TERRAIN_TOP - 250)));
  }
}
