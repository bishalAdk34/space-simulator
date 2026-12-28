import { AdditiveBlending, CustomBlending, DataTexture, Vector4, type WebGLRenderer, SrcColorFactor, Vector3, ZeroFactor, type Texture } from 'three';
import type { BodyData } from '../data/bodies';
import { LOOKS, RINGS } from '../data/looks';
import { AIRS } from '../sim/atmosphere';
import { MOON_GLSL } from '../sim/moonlight';
import { airGlsl, airUniforms, marchGlsl, veilGlsl } from './air';
import { TILES_GLSL, TileWindow } from './tiles';
import { OVER, Surface, type Depth, type Light, type Shared } from './surface';

/** Rings as a flat sheet of ice: one scattering of light, seen from the lit or the unlit side. */
const RING = /* glsl */ `
  uniform sampler2D uRing;
  /** Optical depth and colour at a distance from the planet's axis. This power of the map's opacity matches depths measured by Cassini (Colwell et al. 2009). */
  vec4 ringAt(float rho, float wide) {
    float x = (rho - ${RINGS.from.toFixed(1)}) / ${(RINGS.to - RINGS.from).toFixed(1)}, g = wide / ${(RINGS.to - RINGS.from).toFixed(1)};
    if (rho < ${RINGS.inner.toFixed(1)} || rho > ${RINGS.to.toFixed(1)}) return vec4(0.0);
    vec4 t = textureGrad(uRing, vec2(x, 0.5), vec2(g, 0.0), vec2(0.0));
    // The map's hue is unreliable where rings are faint, so it gives brightness only. The slightly red tint is Cassini's (Hedman et al. 2013).
    return vec4(pow(max(t.r, t.g) / max(t.a, 0.05), 2.2) * vec3(1.1, 0.99, 0.8), -log(1.0 - min(pow(t.a, 2.6), 0.97)));
  }`;

const WORLD = /* glsl */ `
  #ifdef TILES
    uniform sampler2D uTiles, uTilesReady;
    uniform vec4 uTilesFrame;
    uniform bool uTilesGrey;
    ${TILES_GLSL}
  #endif
  uniform sampler2D uMap, uSlope;
  uniform vec3 uAlbedo, uMean, uGain;
  uniform float uVivid, uContrast, uRuddy, uLunar, uK, uTurn;
  ${MOON_GLSL}
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  /** Map colour brought to the world's measured brightness and hue. */
  vec3 ground(vec2 uv, vec2 dx, vec2 dy) {
    vec3 c = textureGrad(uMap, uv, dx, dy).rgb;
    #ifdef TILES
      float w; vec4 near = tile(uTiles, uTilesReady, uTilesFrame, uv, dx, dy, w);
      if (uTilesGrey) near.rgb = pow(near.rrr, vec3(2.2)); // stored as one plain channel
      c = mix(c, near.rgb, w);
    #endif
    c += 1e-3;
    vec3 m = uMean + 1e-3;
    float y = dot(c, LUMA), my = dot(m, LUMA), rel = y / my;
    vec3 hue = pow(c / y * my / m, vec3(uVivid)) * pow(vec3(1.16, 0.98, 0.76), vec3(uRuddy * clamp(1.0 - rel, -0.12, 0.8)));
    // No spacecraft has photographed some polar ground, and the maps are black there. It gets the world's plain average, not invented detail.
    return uAlbedo * uGain * mix(vec3(1.0), hue * pow(rel, uContrast), smoothstep(0.03, 0.1, rel));
  }
  /** Brightness of a sunlit patch against a white card facing the Sun. */
  float lit(float mu0, float mu, float cosPhase) {
    float plain = mu0 <= 0.0 ? 0.0 : (uK + 0.5) * pow(mu0, uK) * pow(max(mu, 0.03), uK - 1.0);
    return uLunar <= 0.0 ? plain : mix(plain, moonGround(mu0, max(mu, 0.02), cosPhase), uLunar);
  }
  vec3 bend(vec3 p, vec3 n, vec2 uv, vec2 dx, vec2 dy) {
    #ifdef SLOPE
      vec2 s = textureGrad(uSlope, uv, dx, dy).rg * 2.0 - 1.0;
      vec3 east = normalize(vec3(-p.y, p.x, 1e-9)), north = cross(p, east);
      return normalize(s.x * east + s.y * north + sqrt(max(1.0 - dot(s, s), 0.0025)) * n);
    #else
      return n;
    #endif
  }`;

const SOLID = (ring: boolean) => /* glsl */ `${WORLD}
  ${ring ? RING : ''}
  void main() {
    if (hidden()) discard;
    Hit h = hit();
    vec2 uv = mapUv(h.p), dx, dy; mapGrad(uv, dx, dy); uv.x += uTurn;
    vec3 v = -normalize(vRay * vec3(1.0, 1.0, 1.0 / uSquash)), here = h.p * uR * vec3(1.0, 1.0, 1.0 / uSquash);
    ${ring ? /* glsl */ `
    float tr = uCentre.z / vRay.z, rho = length((tr * vRay - uCentre).xy), wide = fwidth(rho);` : 'if (h.cover <= 0.0) discard;'}
    vec4 globe = vec4(0.0);
    if (h.cover > 0.0) {
      vec3 n = bend(h.p, h.n, uv, dx, dy), c = ground(uv, dx, dy);
      float up = dot(h.n, uSun), seen = sunVisible(here), mu = dot(n, v);
      vec3 l = vec3(uLux * seen * lit(max(dot(n, uSun), 0.0) * smoothstep(-0.03, 0.03, up), mu, dot(v, uSun)));
      ${ring ? /* glsl */ `
      // Shadow of the rings: follow the ray to the Sun until it crosses their plane.
      float back = -here.z / uSun.z;
      if (back > 0.0) {
        float at = length((here + back * uSun).xy), soft = back * 0.00098 / max(abs(uSun.z), 0.05);
        l *= exp(-ringAt(at, max(soft, fwidth(at))).a / max(abs(uSun.z), 0.02));
      }` : ''}
      ${ring ? /* glsl */ `
      // Ringlight on the night side, strongest at middle latitudes: about a tenth of the light falling on the lit face, a fiftieth passing through.
      l += uLux * abs(uSun.z) * (h.n.z * uSun.z > 0.0 ? 0.1 : 0.02) * abs(h.n.z) * sqrt(1.0 - h.n.z * h.n.z) * 2.0 * smoothstep(-1.0, 0.6, up);` : ''}
      l += uFillLux * lit(max(dot(n, uFill), 0.0), mu, dot(v, uFill));
      globe = vec4(c * l / PI, 1.0) * h.cover;
    }
    ${ring ? /* glsl */ `
    vec4 ring = vec4(0.0);
    if (tr > 0.0) {
      vec4 r = ringAt(rho, wide);
      if (r.a > 0.0) {
        float mu0 = max(abs(uSun.z), 0.01), mu = max(abs(v.z), 0.01), a = 1.0 - exp(-r.a / mu);
        bool same = uSun.z * -uCentre.z > 0.0;
        // Reflected or passed through once (Chandrasekhar); ice blocks light the way back most strongly (Dones et al. 1993).
        float once = same ? mu0 / (mu0 + mu) * (1.0 - exp(-r.a * (1.0 / mu0 + 1.0 / mu))) : abs(mu0 - mu) < 1e-3 ? r.a / mu * exp(-r.a / mu) : mu0 / (mu0 - mu) * (exp(-r.a / mu0) - exp(-r.a / mu));
        float phase = 3.6 * pow(max(0.0, 1.0 - acos(clamp(dot(v, uSun), -1.0, 1.0)) / PI), 3.09) + 0.05 + 1.2 * exp((dot(-v, uSun) - 1.0) * 40.0); // dust glows when backlit
        // Shadow of the planet, worked out where the planet is a sphere.
        vec3 p = tr * vRay - uCentre, s = normalize(uSun * vec3(1.0, 1.0, uSquash));
        float along = dot(p, s), miss = length(cross(p, s)), w = max(abs(along) * 0.0005, wide) + 1.0, sunlit = along > 0.0 ? 1.0 : smoothstep(-w, w, miss - uR);
        vec3 l = r.rgb * 4.7 * uLux / PI * phase / 4.0 * once * sunlit * sunVisible(p * vec3(1.0, 1.0, 1.0 / uSquash));
        ring = vec4(l, a);
      }
    }
    bool front = ring.a > 0.0 && (h.cover <= 0.0 || tr < h.t);
    vec4 l = front ? ring + globe * (1.0 - ring.a) : globe + ring * (1.0 - globe.a);
    if (l.a <= 0.0) discard;
    gl_FragColor = vec4(min(l.rgb * uExposure, 6.0e4), l.a);
    writeDepth(front ? tr : h.t);` : /* glsl */ `
    gl_FragColor = vec4(min(globe.rgb * uExposure, 6.0e4), globe.a);
    writeDepth(h.t);`}
  }`;

const AIRY = (id: string) => /* glsl */ `${WORLD}
  ${airGlsl(AIRS[id])}
  ${marchGlsl(AIRS[id])}
  void main() {
    if (hidden()) discard;
    Hit h = hit();
    float la = sqrt(h.a), tc = h.b / la, H2 = (uR + TOP - h.miss) * (uR + TOP + h.miss);
    vec3 d = vRay / la;
    vec2 uv = mapUv(h.p), dx, dy; mapGrad(uv, dx, dy); uv.x += uTurn;
    if (H2 <= 0.0) discard;
    float H = sqrt(H2);
    if (tc + H <= 0.0) discard;
    vec3 l = vec3(0.0), thr, air;
    if (h.cover > 0.0) {
      vec3 n = bend(h.p, h.n, uv, dx, dy), c = ground(uv, dx, dy);
      float mu0 = dot(h.n, uSun), seen = sunVisible(h.p * uR);
      vec3 direct = uLux * seen * sunUp(0.0, mu0) * through(0.0, mu0), sky = uLux * seen * texture2D(uSky, vec2(muX(mu0), 0.5)).rgb;
      l = c * (direct * lit(max(dot(n, uSun), 0.0), dot(n, -d), dot(-d, uSun)) + sky * 1.5 + uFillLux * max(dot(n, uFill), 0.0)) / PI;
    }
    bool solid = h.edge > 0.0 && h.b > 0.0;
    march(h, d, tc, H, solid, thr, air);
    l = l * h.cover * thr + air * uLux;
    gl_FragColor = vec4(min(l * uExposure, 6.0e4), 1.0);
    writeDepth(solid ? h.t : 1.0e12);
  }`;

export interface GlobeMaps { map: Texture; slope?: Texture; ring?: Texture }

/** Every world but the Sun, Earth and the Moon. */
export class Globe extends Surface {
  private near: TileWindow | null = null;
  private readonly blank = new DataTexture(new Uint8Array(4), 1, 1);
  constructor(body: BodyData, maps: GlobeMaps, mean: readonly number[], shared: Shared, depth: Depth, steps: number, linearFloat: boolean) {
    super(body, shared, depth);
    const k = LOOKS[body.id], air = AIRS[body.id];
    Object.assign(this.u, {
      uMap: { value: maps.map }, uSlope: { value: maps.slope ?? null }, uRing: { value: maps.ring ?? null }, uMean: { value: new Vector3(...(k.mean ?? mean)) }, uAlbedo: { value: new Vector3(...k.albedo) }, uGain: { value: new Vector3(...(k.gain ?? [1, 1, 1])) },
      uVivid: { value: k.vivid }, uContrast: { value: k.contrast }, uRuddy: { value: k.ruddy ?? 0 }, uLunar: { value: k.lunar }, uK: { value: k.k }, uTurn: { value: k.turn ?? 0 }, ...(air ? airUniforms(air, linearFloat) : {}),
    });
    const defines: Record<string, number> = maps.slope ? { SLOPE: 1 } : {};
    if (k.tiles) { defines.TILES = 1; this.blank.needsUpdate = true; Object.assign(this.u, { uTilesGrey: { value: k.tiles === 'grey' } }); this.window(null); }
    if (air) {
      this.pass(veilGlsl(air), { blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor });
      this.pass(AIRY(body.id), { blending: AdditiveBlending, depthWrite: true }, { ...defines, STEPS: steps });
    } else this.pass(SOLID(!!maps.ring), OVER, defines);
  }
  private window(w: TileWindow | null): void {
    this.near?.dispose(); this.near = w;
    const v = { uTiles: w?.uniforms.map.value ?? this.blank, uTilesReady: w?.uniforms.ready.value ?? this.blank, uTilesFrame: w?.uniforms.frame.value ?? new Vector4(0, 0, 1, 1) };
    for (const [k, value] of Object.entries(v)) { if (this.u[k]) this.u[k].value = value; else this.u[k] = { value }; }
  }
  get idle(): boolean { return this.near?.idle ?? true; }

  /** Close-up tiles are fetched on approach and let go again on leaving. */
  refresh(l: Light, renderer: WebGLRenderer, anisotropy: number): void {
    this.update(l);
    const { tiles, turn = 0 } = LOOKS[this.body.id], h = this.altitude / this.body.meanRadius;
    if (!tiles) return;
    if (!this.near && h < 1.5) this.window(new TileWindow(`/data/${this.body.id}.tiles`, tiles === 'grey' ? 1 : 4, tiles === true, anisotropy));
    else if (this.near && h > 3) this.window(null);
    if (this.near) { const [u, v] = this.below; this.near.update(renderer, u + turn, v); }
  }

  setMaps(m: Partial<GlobeMaps>): void {
    if (m.map) this.swap('uMap', m.map);
    if (m.slope) this.swap('uSlope', m.slope);
    if (m.ring) this.swap('uRing', m.ring);
  }
}
