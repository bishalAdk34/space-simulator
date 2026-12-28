/** Part of the Sun's disc left showing behind another body. All arguments are angles in radians. */
export function sunVisible(sun: number, other: number, apart: number): number {
  if (apart >= sun + other) return 1;
  if (apart <= Math.abs(other - sun)) return other >= sun ? 0 : 1 - (other / sun) ** 2;
  const x = (apart * apart + sun * sun - other * other) / (2 * apart), y = Math.sqrt(Math.max(0, sun * sun - x * x));
  const covered = sun * sun * Math.acos(x / sun) + other * other * Math.acos((apart - x) / other) - apart * y;
  return 1 - covered / (Math.PI * sun * sun);
}

/** The same in GLSL. uShade: positions (km, body axes) and radii of up to two bodies that could block the Sun. */
export const SHADOW_GLSL = /* glsl */ `
  uniform vec4 uShade[2];
  uniform vec4 uSunPos; // km in body axes, radius
  float sunVisible(vec3 p) {
    vec3 s = uSunPos.xyz - p;
    float ds = length(s), rs = uSunPos.w / ds, seen = 1.0;
    for (int i = 0; i < 2; i++) {
      if (uShade[i].w <= 0.0) continue;
      vec3 o = uShade[i].xyz - p;
      float d = length(o), ro = asin(min(1.0, uShade[i].w / d));
      float apart = asin(clamp(length(cross(o / d, s / ds)), 0.0, 1.0));
      if (dot(o, s) < 0.0 || d > ds || apart >= rs + ro) continue;
      if (apart <= abs(ro - rs)) { seen *= ro >= rs ? 0.0 : 1.0 - ro * ro / (rs * rs); continue; }
      float x = (apart * apart + rs * rs - ro * ro) / (2.0 * apart), y = sqrt(max(0.0, rs * rs - x * x));
      seen *= 1.0 - (rs * rs * acos(clamp(x / rs, -1.0, 1.0)) + ro * ro * acos(clamp((apart - x) / ro, -1.0, 1.0)) - apart * y) / (3.14159265 * rs * rs);
    }
    return clamp(seen, 0.0, 1.0);
  }
  /** How deep inside the first body's shadow: 0 at the edge of the umbra, 1 at its centre. */
  float umbraDepth(vec3 p) {
    vec3 o = uShade[0].xyz - p;
    float d = length(o);
    return 1.0 - clamp(length(cross(o / d, normalize(uSunPos.xyz - p))) / (uShade[0].w / d), 0.0, 1.0);
  }`;
