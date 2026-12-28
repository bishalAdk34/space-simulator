import { AdditiveBlending, ShaderMaterial, Vector3, type Mesh, type Texture } from 'three';
import type { BodyData } from '../data/bodies';
import type { V3 } from '../math/vec';
import { edgeDarkening } from '../sim/photometry';
import { fullScreen } from './screen';
import { OVER, Surface, type Depth, type Shared } from './surface';

export class SunSurface extends Surface {
  constructor(body: BodyData, map: Texture, quiet: number, shared: Shared, depth: Depth) {
    super(body, shared, depth);
    Object.assign(this.u, { uMap: { value: map }, uQuiet: { value: quiet } });
    // Corona: Baumbach-Allen formula for its average brightness by distance, in units of the disc centre.
    // Only seen when something hides the disc; a million times fainter than the Sun itself.
    this.pass(/* glsl */ `
      void main() {
        Hit h = hit();
        float r = h.miss / uR;
        if (h.b <= 0.0 || r > 12.0) discard;
        r = max(r, 1.0);
        float k = 1.0e-6 * (0.0532 * pow(r, -2.5) + 1.425 * pow(r, -7.0) + 2.565 * pow(r, -17.0));
        gl_FragColor = vec4(vec3(k * uLux / 0.8 * uExposure), 1.0);
      }`, { blending: AdditiveBlending });
    // Limb darkening by colour, linear law: Allen's Astrophysical Quantities, about 0.5 red, 0.6 green, 0.75 blue.
    this.pass(/* glsl */ `
      uniform sampler2D uMap;
      uniform float uQuiet;
      void main() {
        Hit h = hit();
        if (h.cover <= 0.0) discard;
        const vec3 LIMB = vec3(0.50, 0.60, 0.75);
        float mu = clamp(h.root / (uR * sqrt(h.a)), 0.0, 1.0);
        vec3 l = uLux * (1.0 - LIMB * (1.0 - mu)) / (1.0 - LIMB.g / 3.0) * equirect(uMap, mapUv(h.p)).r / uQuiet;
        gl_FragColor = vec4(min(l * uExposure, 6.0e4), 1.0) * h.cover;
        writeDepth(h.t);
      }`, OVER);
  }
  setMap(t: Texture): void { this.swap('uMap', t); }
}

/** A star other than the Sun: measured size, brightness and temperature on an even disc. `cells` adds convection patterns, which are an artist's impression. */
export class StarSurface extends Surface {
  constructor(body: BodyData, colour: V3, teff: number, cells: number, shared: Shared, depth: Depth) {
    super(body, shared, depth);
    Object.assign(this.u, { uColour: { value: new Vector3(...colour) }, uLimb: { value: new Vector3(...edgeDarkening(teff)) } });
    this.pass(/* glsl */ `
      uniform vec3 uColour, uLimb;
      #ifdef CELLS
        float spot(vec3 c) { return fract(sin(dot(c, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        /** Soft lumps, -1 to 1. */
        float lump(vec3 p) {
          vec3 c = floor(p), f = p - c; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          vec4 a = vec4(spot(c), spot(c + vec3(1, 0, 0)), spot(c + vec3(0, 1, 0)), spot(c + vec3(1, 1, 0))), b = vec4(spot(c + vec3(0, 0, 1)), spot(c + vec3(1, 0, 1)), spot(c + vec3(0, 1, 1)), spot(c + vec3(1, 1, 1)));
          vec4 z = mix(a, b, f.z); vec2 y = mix(z.xy, z.zw, f.y); return mix(y.x, y.y, f.x) * 2.0 - 1.0;
        }
      #endif
      void main() {
        Hit h = hit();
        if (h.cover <= 0.0) discard;
        float mu = clamp(h.root / (uR * sqrt(h.a)), 0.0, 1.0);
        vec3 l = uLux * uColour * (1.0 - uLimb * (1.0 - mu)) / (1.0 - uLimb.g / 3.0);
        #ifdef CELLS
          vec3 q = h.p * 1.35 + vec3(4.3, 1.7, 8.9), w = vec3(lump(q * 1.7), lump(q * 1.7 + 19.0), lump(q * 1.7 + 37.0));
          float t = 1.5 * lump(q + 0.35 * w) + 0.5 * lump(q * 2.9 + 0.5 * w) + 0.22 * lump(q * 7.0 + w) - 0.5;
          l *= smoothstep(0.0, 0.5, mu); // a red supergiant thins out slowly and has no sharp edge
          l *= exp(t * vec3(0.6, 0.85, 1.2)); // hotter is brighter, and most so in blue
        #endif
        gl_FragColor = vec4(min(l * uExposure, 6.0e4), 1.0) * h.cover;
        writeDepth(h.t);
      }`, OVER, cells ? { CELLS: 1 } : {});
  }
}

/** Sunlight spread by the window and lens: a tight glow round the Sun, as in photographs from orbit. No streaks or ghosts. */
export class Glare {
  readonly mesh: Mesh;
  readonly u = { uDir: { value: new Vector3() }, uLight: { value: new Vector3() }, uExposure: { value: 1 } };
  constructor(shared: Shared) {
    this.u.uExposure = shared.uExposure;
    this.mesh = fullScreen(new ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */ `varying vec3 vRay; void main() { vRay = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0); gl_Position = vec4(position.xy, 0.5, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uDir, uLight; // view space; lux reaching the lens
        uniform float uExposure;
        varying vec3 vRay;
        void main() {
          vec3 r = normalize(vRay);
          float a = degrees(atan(length(cross(r, uDir)), dot(r, uDir)));
          gl_FragColor = vec4(uLight * uExposure * 0.08 / ((a * a + 0.05) * (1.0 + a * a / 16.0)), 1.0); // cd/m^2 per lux
        }`,
      transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    }));
  }
}
