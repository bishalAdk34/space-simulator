import { BufferAttribute, BufferGeometry, Mesh, type ShaderMaterial } from 'three';

/** One triangle that covers the whole screen; its shader works out what each pixel looks at. */
export function fullScreen(material: ShaderMaterial): Mesh {
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new Mesh(g, material);
  m.frustumCulled = false;
  return m;
}

/** GLSL: samples an equirectangular map without a seam where longitude wraps. */
export const EQUIRECT = /* glsl */ `
  vec4 equirect(sampler2D map, vec2 uv) {
    float a = fract(uv.x), b = fract(uv.x + 0.5) - 0.5;
    vec2 da = vec2(dFdx(a), dFdy(a)), db = vec2(dFdx(b), dFdy(b));
    vec2 du = dot(da, da) < dot(db, db) ? da : db;
    return textureGrad(map, uv, vec2(du.x, dFdx(uv.y)), vec2(du.y, dFdy(uv.y)));
  }`;
