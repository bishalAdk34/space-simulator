import { AdditiveBlending, CustomBlending, SrcColorFactor, ZeroFactor, type Texture } from 'three';
import type { BodyData } from '../data/bodies';
import { EARTH_AIR } from '../sim/atmosphere';
import { airGlsl, airUniforms, marchGlsl, veilGlsl } from './air';
import { CloseGround, GROUND_GLSL, SOILS } from './ground';
import { CLOSE_CALL } from './globe';
import { datum, Surface, SURFACE_GLSL, type Depth, type Light, type Shared } from './surface';
import { HILLSIDE } from './terrain';
import { PHOTO_GLSL, PHOTO_ROWS, Photos } from './photos';
import { PACKED_TILES_GLSL, TILES_GLSL, TileWindow } from './tiles';

const AIR = airGlsl(EARTH_AIR);

const LIGHT = /* glsl */ `${AIR}
  ${marchGlsl(EARTH_AIR)}
  uniform sampler2D uDay, uNight, uClouds, uWater, uDayTiles, uDayReady, uCloudTiles, uCloudReady, uNightTiles;
  uniform vec4 uNightReady[16]; // not a texture: with the photos there are 16, as many as every card takes
  uniform vec4 uDayFrame, uCloudFrame, uNightFrame;
  uniform float uDayScale;
  uniform bool uFineClouds;
  ${TILES_GLSL}
  ${PACKED_TILES_GLSL}
  const float CLOUD_KM = 6.0; // typical mid-level cloud top
  uniform float uOver; // 0 once the ship is below the clouds, which are painted flat and part for it
  vec3 gLean = vec3(0.0); float gTone = 1.0, gShade = 1.0;
  ${GROUND_GLSL}
  #ifdef HILLS
    ${HILLSIDE}
    ${PHOTO_GLSL}
  #endif

  float cloud(vec2 uv, vec2 dx, vec2 dy, float blur) {
    float c = 0.0, w = 0.0;
    if (uFineClouds) c = tile(uCloudTiles, uCloudReady, uCloudFrame, uv, dx * blur, dy * blur, w).r;
    if (w < 1.0) c = mix(textureGrad(uClouds, uv, dx * blur, dy * blur).r, c, w);
    return uOver * clamp((c - 0.06) / 0.80, 0.0, 1.0); // the map's faint grey is haze already counted in the air
  }

  void main() {
    if (hidden()) discard;
    Hit h = hit();
    float la = sqrt(h.a), tc = h.b / la, low = h.miss - uR, H2 = (uR + TOP - h.miss) * (uR + TOP + h.miss);
    // Map lookups come before any early exit, so that derivatives stay valid.
    vec3 d = vRay / la;
    vec2 uv = mapUv(h.p), dx, dy; mapGrad(uv, dx, dy);
    float down = max(-dot(h.p, d), 0.04), over = max(CLOUD_KM - h.high, 0.0);
    vec2 cv = mapUv(h.p * uR - d * over / down), cx, cy; mapGrad(cv, cx, cy);
    if (H2 <= 0.0) discard;
    float H = sqrt(H2);
    if (tc + H <= 0.0) discard;

    ${CLOSE_CALL}
    vec3 ground = vec3(0.0);
    if (h.cover > 0.0) {
      float wd, mu0 = dot(h.n, uSun), seen = sunVisible(h.p * uR);
      vec3 day = vec3(0.0), fine = tile(uDayTiles, uDayReady, uDayFrame, uv, dx, dy, wd).rgb;
      if (wd < 1.0) day = textureGrad(uDay, uv, dx, dy).rgb;
      day = mix(day, fine, wd);
      #ifdef HILLS
        if (uPhotoOn > 0.5) {
          vec2 off = fromHere(h.p), px = dFdx(off), py = dFdy(off);
          vec4 all = photo(0, off, px, py, ${PHOTO_ROWS[0]}, 0.0), mid = photo(1, off, px, py, ${PHOTO_ROWS[1]}, 0.0), near = photo(2, off, px, py, ${PHOTO_ROWS[2]}, 0.0);
          if (all.a > 0.0) {
            vec3 wide = photo(0, off, px, py, ${PHOTO_ROWS[0]}, 5.0).rgb, sharp = mix(mix(all.rgb, mid.rgb, mid.a), near.rgb, near.a); // 5 halvings: about the 5 km of a point of the map
            // Brightness is the map's. So is the hue where the photo is overexposed, as over deserts; elsewhere the photo keeps most of its own, or roofs in a forest would be green.
            vec3 far = textureLod(uDay, uv, 0.0).rgb, eye = vec3(0.2126, 0.7152, 0.0722); float lost = smoothstep(0.4, 0.8, max(wide.r, max(wide.g, wide.b)));
            vec3 gain = mix(vec3(dot(far, eye) / max(dot(wide, eye), 0.015)), far / max(wide, 0.015), mix(0.25, 1.0, lost));
            day = mix(day, min(sharp * min(gain, 4.0), 1.0), all.a);
          }
        }
      #endif
      // Coastlines at 500 m: Blue Marble paints open water one dark blue, so the tiles themselves say where water is.
      float water = mu0 < -0.1 ? 0.0 : textureGrad(uWater, uv, dx, dy).r, blue = 1.0 - smoothstep(0.012, 0.05, day.r + 0.4 * day.g);
      if (wd > 0.0 && blue > 0.0 && mu0 > -0.1) water = mix(water, blue * smoothstep(0.02, 0.4, textureGrad(uWater, uv, dx * 4.0 + vec2(1e-3, 0.0), dy * 4.0 + vec2(0.0, 2e-3)).r), wd);
      float snow = smoothstep(0.3, 0.6, day.g); // lies smoother than soil
      vec3 albedo = day * uDayScale * mix(pow(gTone, 2.0 - 1.5 * snow), 1.0, water), n_ = h.n;
      #ifdef HILLS
        n_ = mix(hillside(h.p, h.n, uv), h.n, water);
      #endif
      n_ = normalize(n_ + gLean * (1.0 - 0.7 * max(water, snow)));
      // Sunlight that reaches the ground, and the colour of the sky above it.
      vec3 direct = uLux * seen * sunUp(h.high, mu0) * through(h.high, mu0), sky = uLux * seen * texture2D(uSky, vec2(muX(mu0), 0.5)).rgb;
      // Shadow of the cloud that lies towards the Sun.
      vec3 toSun = h.p * uR + uSun * min(over / max(mu0, 0.05), 90.0);
      float shadow = mu0 < 0.0 ? 1.0 : 1.0 - 0.8 * cloud(mapUv(toSun), dx, dy, 1.5);
      vec3 E = direct * gShade * max(dot(n_, uSun), 0.0);
      ground = albedo * (E * shadow + sky) / PI;
      // Sea: mirror of the Sun broken up by waves. Slope variance for a 6 m/s wind from Cox & Munk 1954.
      if (water > 0.01) {
        vec3 v = -d, m = normalize(v + uSun);
        float nv = max(dot(h.n, v), 0.03), nl = max(mu0, 0.0), nm = max(dot(n_, m), 1e-3), s2 = 0.003 + 0.00512 * 6.0, k = nm * nm;
        float D = exp((k - 1.0) / (k * s2)) / (PI * s2 * k * k), F = 0.02 + 0.98 * pow(1.0 - max(dot(v, m), 0.0), 5.0), Fs = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * 0.6;
        float mask = D * F / (4.0 * nv * max(nl, 0.05) + 0.02) * min(1.0, 2.0 * nm * min(nv, nl) / max(dot(v, m), 1e-3));
        ground += water * (direct * nl * shadow * mask + sky * Fs / PI);
      }
      float c = cloud(cv, cx, cy, 1.0), muc = dot(normalize(h.p * uR - d * over / down), uSun);
      vec3 sunC = uLux * seen * sunUp(CLOUD_KM, muc) * through(CLOUD_KM, muc) * max(muc, 0.0);
      vec3 white = 0.8 * (sunC + sky) / PI;
      // City lights: warm, brightest cores about 2 cd/m^2 as VIIRS sees them from orbit. Hidden by cloud.
      float n = 0.0, wn;
      if (mu0 < 0.1) { // drowned out by day
        n = tile(uNightTiles, uNightReady, uNightFrame, uv, dx, dy, wn).r;
        if (wn < 1.0) n = mix(textureGrad(uNight, uv, dx, dy).r, n, wn);
        n = max(0.0, n - 0.03);
      }
      vec3 city = pow(n, 2.4) * 2.0 * vec3(1.28, 0.97, 0.58);
      ground = mix(ground + city * (1.0 - 0.8 * c), white + city * 0.15 * c, c);
      ground += mix(albedo, vec3(0.8), c) * uFillLux * max(dot(h.n, uFill), 0.0) * 0.8 / PI; // moonlight
    }

    bool solid = h.solid;
    vec3 thr, air;
    march(h, d, tc, H, solid, thr, air);
    vec3 l = ground * h.cover * thr + air * uLux;
    // Airglow: oxygen shining green by itself about 95 km up, some 250 rayleigh seen from below. A thin line on the night limb.
    float inner = sqrt(max(0.0, (uR + 92.0 - h.miss) * (uR + 92.0 + h.miss)));
    if (length(uCentre) > uR + TOP) l += (H - inner) * (solid ? 1.0 : 2.0) * 6.0e-6 * vec3(0.55, 1.2, 0.45);
    gl_FragColor = vec4(min(l * uExposure, 6.0e4), 1.0);
    #ifdef HILLS
      meshDepth();
    #else
      writeDepth(solid ? h.t : 1.0e12);
    #endif
  }`;

/** A stone on Earth, the colour of the ground it lies on. */
const STONE = /* glsl */ `${SURFACE_GLSL}
  ${AIR}
  uniform sampler2D uDay; uniform float uDayScale;
  vec3 stone(vec3 at, vec3 n, vec3 v) {
    vec3 p = normalize(at * vec3(1.0, 1.0, uSquash) - uCentre); float mu0 = dot(p, uSun);
    vec3 direct = uLux * sunVisible(p * uR) * sunUp(0.0, mu0) * through(0.0, mu0), sky = uLux * texture2D(uSky, vec2(muX(mu0), 0.5)).rgb;
    vec3 c = textureLod(uDay, mapUv(p), 0.0).rgb * uDayScale; c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), 0.6) * 0.9 + 0.03;
    return c * (direct * max(dot(n, uSun), 0.0) + sky * (1.0 + 0.5 * dot(n, p))) / PI;
  }`;

export interface EarthMaps { day: Texture; night: Texture; clouds: Texture; water: Texture }

export class EarthSurface extends Surface {
  private readonly day: TileWindow;
  private readonly cloud: TileWindow | null;
  private readonly night: TileWindow;
  readonly photos: Photos;

  constructor(body: BodyData, maps: EarthMaps, fineClouds: boolean, shared: Shared, depth: Depth, anisotropy: number, linearFloat: boolean, steps: number) {
    super(body, shared, depth);
    this.day = new TileWindow('/data/earth_day.tiles', 4, true, anisotropy);
    this.cloud = fineClouds ? new TileWindow('/data/earth_clouds.tiles', 1, false, anisotropy) : null;
    this.night = new TileWindow('/data/earth_night.tiles', 1, false, anisotropy);
    this.photos = new Photos(anisotropy);
    const c = this.cloud ?? this.day;
    Object.assign(this.u, {
      ...airUniforms(EARTH_AIR, linearFloat),
      uDay: { value: maps.day }, uNight: { value: maps.night }, uClouds: { value: maps.clouds }, uWater: { value: maps.water },
      // Blue Marble is processed for looks. This brings the Sahara to its measured reflectance of about 0.4 and fresh snow to 0.8.
      uDayScale: { value: 0.9 }, uOver: { value: 1 }, uFineClouds: { value: fineClouds },
      uNightTiles: this.night.uniforms.map, uNightReady: this.night.uniforms.packed, uNightFrame: this.night.uniforms.frame,
      uDayTiles: this.day.uniforms.map, uDayReady: this.day.uniforms.ready, uDayFrame: this.day.uniforms.frame,
      ...this.photos.uniforms,
      uCloudTiles: c.uniforms.map, uCloudReady: c.uniforms.ready, uCloudFrame: c.uniforms.frame,
    });
    this.pass(veilGlsl(EARTH_AIR), { blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor });
    this.close = new CloseGround(this.u, STONE, SOILS.earth, this.mode);
    this.skin = { fragment: LIGHT, defines: { STEPS: steps } };
    this.pass(LIGHT, { blending: AdditiveBlending, depthWrite: true }, this.skin.defines);
    this.meshes.push(...this.close.meshes);
  }

  setMaps(m: Partial<EarthMaps>): void {
    if (m.day) this.swap('uDay', m.day);
    if (m.night) this.swap('uNight', m.night);
    if (m.clouds) this.swap('uClouds', m.clouds);
    if (m.water) this.swap('uWater', m.water);
  }
  get idle(): boolean { return this.day.idle && this.night.idle && (this.cloud?.idle ?? true) && this.photos.idle; }

  refresh(l: Light, renderer: Parameters<TileWindow['update']>[0]): void {
    this.update(l); this.hills(); this.close!.update(l, datum(this.body).equator, (d) => this.heightAt(d));
    this.u.uOver.value = Math.min(1, Math.max(0, (this.altitude - Math.max(0, this.ground - this.level) - 4) / 12));
    if (this.altitude < 9000) { const [u, v] = this.below; this.day.update(renderer, u, v); this.night.update(renderer, u, v); this.cloud?.update(renderer, u, v); this.photos.update(renderer, u, v, this.altitude - Math.max(0, this.ground - this.level)); }
  }
}
