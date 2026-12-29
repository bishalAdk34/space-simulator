import type { Mesh, Texture } from 'three';
import type { BodyData } from '../data/bodies';
import { MOON_GLSL } from '../sim/moonlight';
import { OVER, Surface, SURFACE_GLSL, type Depth, type Light, type Shared } from './surface';
import { CloseGround, GROUND_GLSL, MOON_SOIL } from './ground';
import type { Heights } from './terrain';
import { TILES_GLSL, TileWindow } from './tiles';

const SHADE = /* glsl */ `
  uniform sampler2D uMap, uSlope, uTiles, uTilesReady, uSlopeTiles, uSlopeReady;
  uniform vec4 uTilesFrame, uSlopeFrame;
  uniform float uScale;
  ${TILES_GLSL}
  ${MOON_GLSL}
  /** What the close-up view adds: how the ground leans, how bright its dust is, and how much sunlight the ship lets by. */
  vec3 gLean = vec3(0.0); float gTone = 1.0, gShade = 1.0;
  vec3 lit(vec3 colour, vec3 p, vec3 n, vec3 v);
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
    vec3 east = normalize(vec3(-p.y, p.x, 1e-9)), north = cross(p, east), n = normalize(s.x * east + s.y * north + sqrt(max(1.0 - dot(s, s), 0.0025)) * p + gLean);
    return lit(colour * gTone, p, n, v);
  }
  /** at: km from the eye, body axes. */
  vec3 stone(vec3 at, vec3 n, vec3 v) { vec3 p = normalize(at - uCentre); return lit(textureLod(uMap, mapUv(p), 0.0).rgb * uScale * 1.5, p, n, v); }
  vec3 lit(vec3 colour, vec3 p, vec3 n, vec3 v) {
    float mu = max(dot(n, v), 0.02), up = dot(p, uSun), mu0 = max(dot(n, uSun), 0.0) * smoothstep(-0.03, 0.03, up); // peaks past the terminator still catch the Sun
    float seen = sunVisible(p * uR);
    vec3 l = vec3(uLux * seen * gShade * moonGround(mu0, mu, dot(v, uSun)));
    // Inside Earth's shadow the only light is sunlight bent through Earth's air: about 10 magnitudes
    // down, coppery in the middle and paler towards the edge, where light passes higher through the air.
    if (seen < 1.0) l += uLux * (1.0 - seen) * mix(vec3(3.6e-4, 1.25e-4, 6.5e-5), vec3(8.0e-5, 1.9e-5, 7.0e-6), sqrt(umbraDepth(p * uR))) * step(0.0, up) * mu0;
    // Earthshine.
    l += uFillLux * vec3(0.92, 1.0, 1.18) * moonGround(max(dot(n, uFill), 0.0), mu, dot(v, uFill));
    return colour * l / PI;
  }`;

export class MoonSurface extends Surface {
  private readonly tiles: TileWindow;
  private readonly slopes: TileWindow;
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

  override setHeights(h: Heights): void {
    this.close = new CloseGround(this.u, `${SURFACE_GLSL}\n${SHADE}`, MOON_SOIL, this.mode); this.meshes.push(...this.close.meshes);
    this.skin = { fragment: `${SHADE}\n${GROUND_GLSL}
        void main() { if (hidden()) discard; meshDepth(); closeUp(vRay * 1000.0); gl_FragColor = vec4(min(moon(normalize(vP), -normalize(vRay)) * uExposure, 6.0e4), 1.0); }`, defines: {} };
    super.setHeights(h);
  }

  refresh(l: Light, renderer: Parameters<TileWindow['update']>[0]): void {
    this.update(l);
    this.disc.visible = !this.hills();
    if (this.altitude < 6000) { const [u, v] = this.below; this.tiles.update(renderer, u, v); this.slopes.update(renderer, u, v); }
    this.close?.update(l, this.body.meanRadius, (d) => this.heightAt(d));
  }
}
