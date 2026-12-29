import type { BodyData } from '../data/bodies';
import { CLOSE_CALL } from './globe';
import { CloseGround, GROUND_GLSL, SOILS } from './ground';
import { datum, OVER, Surface, SURFACE_GLSL, type Depth, type Light, type Shared } from './surface';

/** Height of the cloud tops, km: the surface seen from space. */
export const VENUS_CLOUDS = 65;
/**
 * Light under the clouds, as the Venera landers met it: no Sun to be seen, a few per cent of its light coming from the whole sky, and that
 * orange, because thick air and cloud hold back the blue. Air 90 times as heavy as Earth's hides everything beyond a few kilometres.
 */
const MURK = /* glsl */ `
  uniform float uHigh;
  float gate() { return smoothstep(44.0, 64.0, uHigh); } // 0 below the clouds, 1 at their tops
  /** Light falling on level ground, lux. */
  vec3 under(vec3 up) { return mix(vec3(0.052, 0.031, 0.0115), vec3(0.8, 0.77, 0.68), gate()) * uLux * (smoothstep(-0.3, 0.4, dot(up, uSun)) + 2.0e-5); }
  vec3 sky(vec3 d, vec3 up) { return under(up) / PI * mix(0.6, 1.1, smoothstep(-0.1, 1.0, dot(d, up))) * (1.0 + 0.35 * pow(max(dot(d, uSun), 0.0), 3.0)); }
  float clear_(float km) { return exp(-km * mix(0.3, 6.0, smoothstep(44.0, 50.0, uHigh))); }
  const vec3 BASALT = vec3(0.13, 0.115, 0.1);`;
const FRAGMENT = /* glsl */ `
  vec3 gLean = vec3(0.0); float gTone = 1.0, gShade = 1.0;
  ${GROUND_GLSL}
  ${MURK}
  void main() {
    if (hidden()) discard;
    Hit h = hit(); vec3 d = normalize(vRay), up = -normalize(uCentre);
    ${CLOSE_CALL}
    vec3 l = sky(d, up);
    float solid = h.b > 0.0 ? h.cover : 0.0;
    if (solid > 0.0) {
      vec3 n = normalize(h.n + gLean * 1.6); float open = max(dot(n, normalize(up + 0.8 * uSun)), 0.0);
      l = mix(l, BASALT * gTone * under(up) / PI * (0.25 + 1.1 * open * open), clear_(h.t * length(vRay)) * solid);
    }
    gl_FragColor = vec4(min(l * uExposure, 6.0e4), 1.0);
    writeDepth(solid > 0.0 ? h.t : 1.0e12);
  }`;
const STONE = /* glsl */ `${SURFACE_GLSL}
  ${MURK}
  vec3 stone(vec3 at, vec3 n, vec3 v) {
    vec3 up = -normalize(uCentre); float open = 0.5 + 0.5 * dot(n, normalize(up + 0.8 * uSun));
    return mix(sky(-v, up), BASALT * 1.15 * under(up) / PI * (0.2 + 1.0 * open * open), clear_(length(at) * 0.001));
  }`;

/** Venus from below its clouds. */
export class VenusGround extends Surface {
  constructor(venus: BodyData, shared: Shared, depth: Depth) {
    super({ ...venus, id: 'venus_ground' }, shared, depth);
    this.u.uHigh = { value: 0 };
    this.close = new CloseGround(this.u, STONE, SOILS.venus, this.mode);
    this.pass(FRAGMENT, OVER);
    this.meshes.push(...this.close.meshes);
  }
  refresh(l: Light): void {
    this.update(l); this.u.uHigh.value = this.altitude;
    this.close!.update(l, datum(this.body).equator, () => 0);
  }
}
