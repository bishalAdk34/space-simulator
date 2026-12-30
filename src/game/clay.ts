import { BoxGeometry, type BufferGeometry, CapsuleGeometry, CylinderGeometry, Euler, LatheGeometry, Matrix4, Quaternion, ShaderMaterial, SphereGeometry, type Texture, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DISPLAY } from '../render/post';
import { SKIN } from './saucer';
import { paint } from './scene';

/** Shapes and the one material that everything on Titan's ground is made of: painted parts, lit by the orange sky, that fade into its haze. */
export const spin = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(sx, sy, sz));
export class Clay {
  private readonly parts: BufferGeometry[] = [];
  add(g: BufferGeometry, m: Matrix4, colour: number, glow = 0): this { this.parts.push(paint(g.applyMatrix4(m), colour, glow)); return this; }
  ball(r: number, m: Matrix4, colour: number, glow = 0, fine = 16): this { return this.add(new SphereGeometry(r, fine, Math.ceil(fine * 0.7)), m, colour, glow); }
  pill(r: number, l: number, m: Matrix4, colour: number, glow = 0): this { return this.add(new CapsuleGeometry(r, l, 5, 12), m, colour, glow); }
  tube(top: number, bottom: number, h: number, m: Matrix4, colour: number, glow = 0, sides = 14): this { return this.add(new CylinderGeometry(top, bottom, h, sides), m, colour, glow); }
  box(w: number, h: number, d: number, m: Matrix4, colour: number, glow = 0): this { return this.add(new BoxGeometry(w, h, d), m, colour, glow); }
  turned(p: [number, number][], m: Matrix4, colour: number, glow = 0, sides = 36): this { return this.add(new LatheGeometry(p.map(([r, y]) => new Vector2(r, y)), sides), m, colour, glow); }
  done(): BufferGeometry { return mergeGeometries(this.parts)!; }
}

/** `uSun` and `uEye` are in the station's own axes. `uFog` is what the haze looks like on the screen. */
export const AIR = { uSun: { value: new Vector3(0.3, 0.8, 0.4) }, uEye: { value: new Vector3() }, uFog: { value: new Vector3(0.36, 0.23, 0.1) }, uClear: { value: 420 }, uTime: { value: 0 } };
/** Bends a shape by a table of poses: `aPose` holds two rows, which may lie between two moments, and how much of the second to show. */
const BEND = /* glsl */ `uniform sampler2D uPoses; attribute vec3 aPose; attribute vec4 skinIndex, skinWeight;
  mat4 rowOf(int y) { mat4 m = mat4(0.0); for (int i = 0; i < 4; i++) { float w = skinWeight[i]; if (w <= 0.0) continue; int x = int(skinIndex[i] + 0.5) * 3; m[0] += w * texelFetch(uPoses, ivec2(x, y), 0); m[1] += w * texelFetch(uPoses, ivec2(x + 1, y), 0); m[2] += w * texelFetch(uPoses, ivec2(x + 2, y), 0); } return m; }
  mat4 poseAt(float r) { int y = int(r); float k = fract(r); mat4 m = rowOf(y); return k > 0.0 ? m * (1.0 - k) + rowOf(y + 1) * k : m; }
  void bend(inout vec3 p, inout vec3 n) { mat4 m = aPose.z >= 1.0 ? poseAt(aPose.y) : aPose.z <= 0.0 ? poseAt(aPose.x) : poseAt(aPose.x) * (1.0 - aPose.z) + poseAt(aPose.y) * aPose.z; p = (vec4(p, 1.0) * m).xyz; n = (vec4(n, 0.0) * m).xyz; }`;
/** With a `skin` the colours come from that picture instead of the paint. */
export function clay(rough = false, skin?: Texture, poses?: Texture): ShaderMaterial {
  return new ShaderMaterial({ uniforms: skin ? { ...AIR, uSkin: { value: skin }, uPoses: { value: poses } } : AIR, side: skin ? 0 : 2,
    vertexShader: /* glsl */ `${poses ? BEND : ''} ${skin ? 'varying vec2 vSkin;' : 'attribute vec4 aPaint;'} varying vec4 vPaint; varying vec3 vN, vAt, vTint; varying float vFar;
      void main() {
        vec3 at = position, up = normal; ${poses ? 'bend(at, up);' : ''} mat4 m = mat4(1.0); vTint = vec3(1.0);
        #ifdef USE_INSTANCING
          m = instanceMatrix;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        ${skin ? 'vSkin = uv; vPaint = vec4(0.0);' : 'vPaint = aPaint;'} vec4 p = m * vec4(at, 1.0); vAt = p.xyz; mat3 t = mat3(m); vN = t * (up / vec3(dot(t[0], t[0]), dot(t[1], t[1]), dot(t[2], t[2]))); vec4 v = modelViewMatrix * p; vFar = length(v.xyz); gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `${DISPLAY} ${skin ? SKIN : ''} uniform vec3 uSun, uEye, uFog; uniform float uClear, uTime; varying vec4 vPaint; varying vec3 vN, vAt, vTint; varying float vFar;
      float dice(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float lump(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(dice(i), dice(i + e.yxx), f.x), mix(dice(i + e.xyx), dice(i + e.yyx), f.x), f.y), mix(mix(dice(i + e.xxy), dice(i + e.yxy), f.x), mix(dice(i + e.xyy), dice(i + e.yyy), f.x), f.y), f.z); }
      void main() {
        vec3 n = normalize(vN), v = normalize(uEye - vAt), c = ${skin ? 'texture2D(uSkin, vSkin).rgb' : 'vPaint.rgb'} * ${skin ? 'vTint' : 'mix(vec3(1.0), vTint, step(0.12, max(vPaint.r, max(vPaint.g, vPaint.b))))'}; if (dot(n, v) < 0.0) n = -n;
        ${rough ? 'float w = lump(vAt * 0.7) * 0.5 + lump(vAt * 2.6) * 0.3 + lump(vAt * 11.0) * 0.2; c *= 0.55 + 0.8 * w; c = mix(vec3(0.16, 0.09, 0.04), c, smoothstep(-0.4, 2.2, vAt.y + w * 1.6));' : ''}
        // Light comes from all over the sky, most from where the Sun is, and a little back from the ground.
        vec3 sky = mix(vec3(0.20, 0.115, 0.055), vec3(1.0, 0.72, 0.42), 0.5 + 0.5 * n.y) * 0.95 + vec3(1.0, 0.78, 0.5) * 0.85 * max(dot(n, uSun), 0.0);
        vec3 light = c * sky + vec3(1.0, 0.75, 0.45) * (pow(max(dot(n, normalize(uSun + v)), 0.0), 30.0) * 0.18 + pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.12);
        ${skin ? 'light = mix(light, c * 1.8, glowing(c));' : 'if (vPaint.a > 0.0) light = vPaint.rgb * vPaint.a;'}
        gl_FragColor = vec4(mix(uFog, display(light), exp(-vFar / uClear * (vPaint.a > 0.0 ? 0.5 : 1.0))), 1.0);
      }` });
}
