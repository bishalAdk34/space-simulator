import { FloatType, NearestFilter, OrthographicCamera, Scene, ShaderMaterial, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { FILTER_FROM, meter, SUN_FACE, type Lit } from '../sim/exposure';
import { fullScreen } from './screen';

const W = 48, H = 27;

/** Reads the finished picture back at thumbnail size, so exposure follows what is really on screen. */
export class LightMeter {
  private readonly target = new WebGLRenderTarget(W, H, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly data = new Float32Array(W * H * 4);
  /** Light from outside that falls on the cabin, lux. */
  indoors = 0;
  /** On foot outside: what stands about is drawn as bright as it should look, whatever the exposure, so only the world behind it is judged. */
  outside = false;
  /**
   * The cabin counts only as far as it is lit from outside. Its displays follow the exposure, so judging by them
   * would make the eye chase itself, and keep the filter on beside a star.
   */
  private readonly count = { value: 1 }; private readonly hides = { value: 1 };
  private pending = false;
  goal = 1e-5;
  /** The sky is opened up by a rule of its own out here, so only the light on the ship is judged. */
  blind = false; private readonly sees = { value: 1 };
  /** Luminance of the star nearby, cd/m^2. */
  face = SUN_FACE;

  constructor(picture: Texture, cabin: { value: Texture | null }) {
    this.scene.add(fullScreen(new ShaderMaterial({
      uniforms: { uScene: { value: picture }, uCabin: cabin, uCount: this.count, uHides: this.hides, uSees: this.sees },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.5, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uScene, uCabin; uniform float uCount, uHides, uSees; varying vec2 vUv;
        // Undoes what the cabin did for the screen. Anything burnt out counts as 2.4 times display white.
        vec3 light(vec3 c) { c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); float m = max(c.r, max(c.g, c.b)); return m <= 0.6 ? c : c / m * (0.6 - 0.4 * log(max(1.0 - m, 0.0045) / 0.4)); }
        void main() {
          float s = 0.0, m = 0.0; vec2 c = 1.0 / vec2(${W}.0, ${H}.0);
          for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) {
            vec2 p = vUv + (vec2(x, y) - 2.0) / 5.0 * c; vec4 k = texture2D(uCabin, p);
            vec3 v = texture2D(uScene, p).rgb * (1.0 - k.a * uHides) * uSees + light(k.rgb) * uCount;
            float l = dot(v, vec3(0.2126, 0.7152, 0.0722)); s += l; m = max(m, l);
          }
          gl_FragColor = vec4(s / 25.0, m, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    })));
  }

  private read(exposure: number): void {
    const lit: Lit[] = [];
    for (let i = 0; i < W * H; i++) {
      const mean = this.data[i * 4], max = this.data[i * 4 + 1];
      // A cell holding part of the Sun is split into Sun and surroundings, so a small Sun is not averaged away.
      if (max / exposure > this.face / 16) { const part = Math.min(1, mean / max); lit.push({ solidAngle: part, luminance: max / exposure }); } else {
        // Patchy light, such as a city, is judged partly by its brightest streets so they keep their colour. Lone stars do not count.
        lit.push({ solidAngle: 1, luminance: (mean > max * 0.12 ? Math.max(mean, max * 0.4) : mean) / exposure });
      }
    }
    this.goal = meter(W * H, lit, this.face);
  }

  /** `now` waits for the answer; otherwise it arrives a frame or two later without stalling. */
  update(renderer: WebGLRenderer, exposure: number, now: boolean): void {
    if (this.pending && !now) return;
    this.sees.value = this.blind ? 0 : 1; this.hides.value = this.outside ? 0 : 1; this.count.value = this.outside || exposure < FILTER_FROM ? 0 : Math.min(1, this.indoors / 0.05);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    if (now) { renderer.readRenderTargetPixels(this.target, 0, 0, W, H, this.data); this.read(exposure); return; }
    this.pending = true;
    renderer.readRenderTargetPixelsAsync(this.target, 0, 0, W, H, this.data).then(() => this.read(exposure)).catch(() => undefined).finally(() => { this.pending = false; });
  }
}
