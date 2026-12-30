import { ShaderMaterial, type Mesh, type Texture } from 'three';
import { EQUIRECT, fullScreen } from './screen';

/** Diffuse Milky Way from NASA's Deep Star Maps, in cd/m^2. The map is already in J2000 axes. */
export function milkyWay(map: Texture, maxLuminance: number, exposure: { value: number }, /** 1 at home, 0 where the sky looks different. */ fade = { value: 1 }): Mesh {
  return fullScreen(new ShaderMaterial({
    uniforms: { uMap: { value: map }, uMax: { value: maxLuminance }, uExposure: exposure, uFade: fade },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vec3 v = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
        vRay = transpose(mat3(viewMatrix)) * v;
        gl_Position = vec4(position.xy, 0.5, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uMax, uExposure, uFade;
      varying vec3 vRay;
      ${EQUIRECT}
      void main() {
        vec3 d = normalize(vRay);
        // Right ascension 0h is at the centre and grows to the left.
        vec2 uv = vec2(0.5 - atan(d.y, d.x) / 6.2831853, 0.5 + asin(clamp(d.z, -1.0, 1.0)) / 3.14159265);
        vec3 c = equirect(uMap, uv).rgb;
        gl_FragColor = vec4(c * c * uMax * uExposure * uFade, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
}
