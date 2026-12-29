// Opens the running game (npm run dev) in installed Edge, on the real GPU, and saves pictures and measurements.
//   node tests/visual/shots.mjs [name ...]
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const OUT = new URL('../../shots/', import.meta.url);
await mkdir(OUT, { recursive: true });
const want = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 600)); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5178/?quality=high&play');
await page.waitForFunction(() => window.sim, null, { timeout: 40000 }).catch(async () => { console.log(await page.textContent('#message'), errors); process.exit(1); });
await page.evaluate(() => {
  sim.run(false); sim.bare(true); document.querySelectorAll('.hud').forEach((e) => { e.style.display = 'none'; });
  document.querySelectorAll('#info,#help').forEach((e) => { e.style.display = 'none'; });
  const { u } = sim;
  const V = window.V = { add: (a, b) => a.map((x, i) => x + b[i]), sub: (a, b) => a.map((x, i) => x - b[i]), mul: (a, s) => a.map((x) => x * s), unit: (a) => a.map((x) => x / Math.hypot(...a)) };
  window.radec = (h, d) => { const r = h * Math.PI / 12, e = d * Math.PI / 180; return [Math.cos(e) * Math.cos(r), Math.cos(e) * Math.sin(r), Math.sin(e)]; };
  window.cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  window.at = (iso) => u.clock.jump(Date.parse(iso));
  window.far = (anchor) => { u.position = sim.at([40 * 1.496e8, 0, 0], anchor); u.look(V.mul(V.add(anchor, u.position.offset), -1)); };
  /** Stand over a longitude and latitude, facing north (or towards the Sun), looking `tilt` radians up. */
  window.over2 = (id, h, lon, lat, tilt, sunward) => { const a = u.states.get(id).axes, r = Math.PI / 180, c = Math.cos(lat * r), up = [0, 1, 2].map((i) => a.x[i] * c * Math.cos(lon * r) + a.y[i] * c * Math.sin(lon * r) + a.z[i] * Math.sin(lat * r)), g = sunward ? V.unit(V.sub(sim.place('sun'), sim.place(id))) : a.z, dot = g.reduce((s, v, i) => s + v * up[i], 0), f = V.unit(V.sub(g, V.mul(up, dot))); sim.stand(id, up, h); u.look(V.add(V.mul(f, Math.cos(tilt)), V.mul(up, Math.sin(tilt))), up); };
  /** A whole body: `phase` degrees from the Sun direction, `lat` degrees above its equator, `side` 1 or -1, filling `size` of the frame's height. */
  window.body = (id, phase, lat, size = 0.75, side = 1, fov = 20) => { const c = sim.place(id), a = u.states.get(id).axes, s = V.unit(V.sub(sim.place('sun'), c)), b = u.seen.find((q) => q.body.id === id).body, dt = (p, q) => p.reduce((t, v, i) => t + v * q[i], 0), r = Math.PI / 180, e = V.unit(V.sub(s, V.mul(a.z, dt(s, a.z)))), n = cross(a.z, e), l = phase * r * side, d = V.add(V.mul(V.add(V.mul(e, Math.cos(l)), V.mul(n, Math.sin(l))), Math.cos(lat * r)), V.mul(a.z, Math.sin(lat * r))), D = b.equatorialRadius / Math.sin(Math.atan(size * Math.tan(fov * r / 2))); sim.zoom(fov); u.position = sim.at(V.add(c, V.mul(d, D))); u.look(V.mul(d, -1), a.z); };
  /** A star, `size` of the frame's height, seen from the side the Sun is on unless `from` says otherwise. */
  window.sunlike = (id, size = 0.5, fov = 40, from) => { sim.zoom(fov); const p = u.whereabouts(id), R = sim.STARS.find((s) => s.id === id).equatorialRadius, d = V.unit(from ?? V.mul(p.anchor, -1)), D = R / Math.sin(Math.atan(size * Math.tan(fov * Math.PI / 360))); u.position = sim.at(V.add(p.offset, V.mul(d, D)), p.anchor); u.look(V.mul(d, -1)); };
  // Reads linear exposed light from the float buffer.
  window.read = () => { const t = u.target, w = t.width, h = t.height, b = new Uint16Array(w * h * 4); u.renderer.readRenderTargetPixels(t, 0, 0, w, h, b); const f = (x) => { const e = (x >> 10) & 31, m = x & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24; }; return { w, h, at: (x, y) => { const i = ((h - 1 - y) * w + x) * 4; return [f(b[i]), f(b[i + 1]), f(b[i + 2])]; } }; };
  // A place in Earth's shadow, looking away from the Sun: the clean night sky.
  window.dark = () => { const e = sim.place('earth'); u.position = sim.at(V.add(e, V.mul(V.unit(e), 9000))); };
});
const SHOTS = {
  orion: () => { dark(); sim.zoom(40); sim.u.look(radec(5.55, 0)); },
  bigdipper: () => { dark(); sim.zoom(40); sim.u.look(radec(12.4, 56)); },
  milkyway: () => { sim.u.position = sim.at(V.mul(radec(17.76, -29), 6e9)); sim.zoom(70); sim.u.look(radec(17.76, -29)); },
  sunrise: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.views.Digit1(); },
  orbit: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.views.Digit2(); },
  earth: () => { at('1972-12-07T10:39:00Z'); sim.zoom(30); sim.over('earth', 29000, 0.45, 2.6); },
  glint: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.along('earth', 1500, 0.9, 0.0, -0.75, 0); },
  limb: () => { at('2026-12-28T12:00:00Z'); sim.zoom(12); sim.along('earth', 408, 1.2, 1.2, -0.34, 0.5); },
  night: () => { at('2026-12-28T20:00:00Z'); sim.zoom(50); over2('earth', 408, 10, 45, -0.75); },
  moon: () => { at('2026-12-28T12:00:00Z'); sim.zoom(35); sim.over('moon', 6000, 1.3, 3.3); },
  fullmoon: () => { at('2026-12-24T01:00:00Z'); sim.u.position = sim.at(sim.place('earth')); sim.u.position = sim.at(V.add(sim.place('earth'), V.mul(V.unit(V.sub(sim.place('moon'), sim.place('earth'))), 9000))); sim.zoom(0.7); sim.u.look(V.sub(sim.place('moon'), sim.u.position.offset), sim.u.states.get('moon').axes.z); },
  moon100: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.views.Digit5(); },
  moon1km: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); over2('moon', 1, 3.6, 26.1, -0.1, true); },
  earthrise: () => { at('1968-12-24T16:39:00Z'); sim.zoom(20); const m = sim.place('moon'), e = V.unit(V.sub(sim.place('earth'), m)), z = sim.u.states.get('moon').axes.z, k = V.unit(cross(z, e)), dip = Math.acos(1737.4 / 1847.4), ang = Math.PI / 2 + dip - 0.075, up = V.add(V.mul(e, Math.cos(ang)), V.mul(k, Math.sin(ang))); sim.stand('moon', up, 110); sim.u.look(V.sub(e, V.mul(up, 0.05)), up); },
  sun: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.views.Digit6(); },
  eclipse: () => { at('2024-04-08T18:20:00Z'); sim.zoom(30); sim.over('earth', 29000, 0.25, 1.0); },
  totality: () => { at('2024-04-08T18:18:00Z'); sim.zoom(4); const s = sim.place('sun'), m = sim.place('moon'), d = V.unit(V.sub(m, s)); sim.u.position = sim.at(V.add(m, V.mul(d, 352000))); sim.u.look(V.mul(d, -1)); },
  lunareclipse: () => { at('2025-03-14T06:59:00Z'); sim.zoom(0.8); const e = sim.place('earth'), m = sim.place('moon'), d = V.unit(V.sub(m, e)); sim.u.position = sim.at(V.add(e, V.mul(d, 9000))); sim.u.look(d, sim.u.states.get('moon').axes.z); },
  earthshine: () => { at('2026-12-12T18:00:00Z'); sim.zoom(0.8); const e = sim.place('earth'), d = V.unit(V.sub(sim.place('moon'), e)); sim.u.position = sim.at(V.add(e, V.mul(d, 9000))); sim.u.look(d, sim.u.states.get('moon').axes.z); sim.u.manualExposure = 2.0; },
  mercury: () => { at('2026-12-28T12:00:00Z'); body('mercury', 60, 5); },
  venus: () => { at('2026-12-28T12:00:00Z'); body('venus', 50, 5); },
  mars: () => { at('2026-12-28T12:00:00Z'); body('mars', 30, 5); },
  marslimb: () => { at('2026-12-28T12:00:00Z'); sim.zoom(40); sim.along('mars', 300, 1.35, 0.5, -0.38, 0.4); },
  jupiter: () => { at('2026-12-28T12:00:00Z'); body('jupiter', 25, 0); },
  jupiternear: () => { at('2026-12-28T12:00:00Z'); body('jupiter', 40, -22, 2.6); },
  io: () => { at('2026-12-28T12:00:00Z'); body('io', 25, 5); },
  europa: () => { at('2026-12-28T12:00:00Z'); body('europa', 25, 5); },
  ganymede: () => { at('2026-12-28T12:00:00Z'); body('ganymede', 25, 5); },
  callisto: () => { at('2026-12-28T12:00:00Z'); body('callisto', 25, 5); },
  saturn: () => { at('2016-04-25T12:00:00Z'); body('saturn', 60, 30, 0.38); },
  saturnback: () => { at('2013-07-19T21:27:00Z'); body('saturn', 178, -17.6, 0.38); },
  saturndark: () => { at('2016-04-25T12:00:00Z'); body('saturn', 50, -25, 0.38); },
  rings: () => { at('2016-04-25T12:00:00Z'); body('saturn', 100, 14, 1.4, -1); },
  titan: () => { at('2026-12-28T12:00:00Z'); body('titan', 60, 5); },
  titanback: () => { at('2026-12-28T12:00:00Z'); body('titan', 155, 5); },
  uranus: () => { at('2026-12-28T12:00:00Z'); body('uranus', 20, 60); },
  neptune: () => { at('2026-12-28T12:00:00Z'); body('neptune', 20, -20); },
  pluto: () => { at('2015-07-14T11:50:00Z'); body('pluto', 15, 35); },
  plutoback: () => { at('2015-07-14T11:50:00Z'); body('pluto', 165, 10, 0.9); },
  // The next time a large moon's shadow falls near the middle of Jupiter.
  moonshadow: () => { const { u } = sim, t0 = Date.parse('2026-12-28T00:00:00Z'); for (let i = 0; i < 400; i++) { u.clock.jump(t0 + i * 1.8e6); const j = sim.place('jupiter'), s = V.unit(j); if (['io', 'europa', 'ganymede'].some((m) => { const r = V.sub(sim.place(m), j), k = r.reduce((q, v, n) => q + v * s[n], 0); return k < 0 && Math.hypot(...V.sub(r, V.mul(s, k))) < 45000; })) break; } console.log(new Date(u.clock.ms ?? 0)); body('jupiter', 12, 2); },
  jupiternight: () => { at('2026-12-28T12:00:00Z'); body('io', 150, 5); },
  europalow: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.along('europa', 120, 0.9, 0.5, -0.5, 0.5); },
  iolow: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.along('io', 200, 0.9, 2, -0.5, 0.5); },
  marslow: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.along('mars', 400, 0.8, 2.2, -0.5, 0.5); },
  mercurylow: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.along('mercury', 300, 1.3, 1, -0.4, 0.5); },
  saturnlow: () => { at('2026-12-28T12:00:00Z'); body('saturn', 50, -4, 1.9, 1, 60); },
  // What the autopilot leaves you with: the real cockpit, in orbit.
  saturncabin: () => { at('2026-12-28T12:00:00Z'); sim.bare(false); body('saturn', 50, -12, 0.6, 1, 60); },
  titanlow: () => { at('2026-12-28T12:00:00Z'); sim.zoom(50); sim.along('titan', 700, 1.3, 1, -0.45, 0.5); },
  alphacen: () => { sim.zoom(50); far(sim.star('Rigil Kentaurus')); },
  rigil: () => { sunlike('rigil', 0.5); },
  toliman: () => { sunlike('toliman', 0.5); },
  proxima: () => { sunlike('proxima', 0.5); },
  sirius: () => { sunlike('sirius', 0.5); },
  siriusb: () => { sunlike('siriusb', 0.5); },
  betelgeuse: () => { sunlike('betelgeuse', 0.7); },
  alcyone: () => { sunlike('alcyone', 0.4); },
  pair: () => { sim.zoom(50); const a = sim.u.whereabouts('rigil'), b = sim.u.whereabouts('toliman'), d = V.unit(V.sub(b.offset, a.offset)), n = V.unit(cross(d, [0, 0, 1])); sim.u.position = sim.at(V.add(a.offset, V.add(V.mul(d, -2.4e7), V.mul(n, 6e6))), a.anchor); sim.u.look(V.sub(b.offset, sim.u.position.offset)); },
  siriuspair: () => { sim.zoom(30); const a = sim.u.whereabouts('sirius'), b = sim.u.whereabouts('siriusb'), d = V.unit(V.sub(a.offset, b.offset)), n = V.unit(cross(d, [0, 0, 1])); sim.u.position = sim.at(V.add(b.offset, V.add(V.mul(d, -5e4), V.mul(n, 9e3))), a.anchor); sim.u.look(V.sub(a.offset, sim.u.position.offset)); },
  homesun: () => { const p = sim.u.whereabouts('rigil'); sim.zoom(50); sim.u.position = sim.at([4e9, 0, 6e9], p.anchor); sim.u.look(V.mul(p.anchor, -1)); },
  pleiades: () => { dark(); sim.zoom(4); sim.u.look(radec(3.783, 24.1)); },
  pleiadesin: () => { const p = sim.u.whereabouts('alcyone'); sim.zoom(75); sim.u.position = sim.at(V.mul(V.unit(p.anchor), -9.4607e13 * 12), p.anchor); sim.u.look(p.anchor); },
  orion10ly: () => { sim.zoom(40); sim.u.position = sim.at([0, 0, 0], V.mul(radec(5.55, 0), 9.4607e13)); sim.u.look(radec(5.55, 0)); },
};
for (const [name, f] of Object.entries(SHOTS)) {
  if (want.length && !want.includes(name)) continue;
  await page.evaluate(`(async () => { sim.u.manualExposure = null; (${f})(); const t = performance.now(); sim.u.render(Infinity);
    do { await new Promise((r) => setTimeout(r, 16)); sim.u.render(0.016); } while ((!sim.u.settled || performance.now() - t < 600) && performance.now() - t < 14000); if (!sim.u.settled) console.warn('${name}: still loading'); })()`);
  // Read back in the same task as the draw; the canvas is cleared after it is shown.
  const url = await page.evaluate(() => { sim.u.render(Infinity); return document.querySelector('canvas').toDataURL('image/png'); });
  await writeFile(new URL(`${name}.png`, OUT), Buffer.from(url.split(',')[1], 'base64'));
  await page.evaluate(() => { sim.u.manualExposure = null; sim.bare(true); });
  console.log(name, 'exposure', (await page.evaluate(() => sim.u.exposure)).toExponential(2));
}
if (!want.length || want.includes('measure')) {
  console.log(JSON.stringify(await page.evaluate(() => {
    const { u } = sim, out = {}, V = window.V;
    const gl = u.renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    out.gpu = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL); out.reversedDepth = u.renderer.capabilities.reversedDepthBuffer;
    // 1. Width of the Sun measured from drawn pixels.
    const sunWidth = (from, fov) => {
      const p = sim.place(from), d = V.unit(p); u.position = sim.at(V.add(p, V.mul(d, -0.0001))); sim.zoom(fov); u.look(V.mul(d, -1));
      // stand at the planet's centre with the planet hidden
      const g = u.globes.get(from).meshes; g.forEach((m) => { m.material.visible = false; });
      u.manualExposure = 1e-10; u.render(0); g.forEach((m) => { m.material.visible = true; }); u.manualExposure = null;
      const r = read(); let n = 0; const mid = r.at(r.w >> 1, r.h >> 1)[1];
      let area = 0; for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const v = r.at(x, y)[1]; if (v > mid * 0.1) { area++; } }
      n = 2 * Math.sqrt(area / Math.PI);
      return 2 * Math.atan(n / 2 * u.pixel) * 180 / Math.PI;
    };
    out.sunFromEarthDeg = sunWidth('earth', 1); out.sunFromNeptuneDeg = sunWidth('neptune', 0.05);
    // 2. Star pixel positions against the projection of their catalogue directions.
    dark(); sim.zoom(40); u.look(radec(5.55, 0)); u.render(Infinity);
    const r = read(); out.starErrorPx = {};
    for (const n of ['Betelgeuse', 'Rigel', 'Bellatrix', 'Alnilam', 'Saiph']) {
      const e = u.project(sim.star(n)), X = Math.round(e.x), Y = Math.round(e.y); let s = 0, sx = 0, sy = 0;
      for (let y = Y - 4; y <= Y + 4; y++) for (let x = X - 4; x <= X + 4; x++) { const v = r.at(x, y)[1]; if (v > 0.05) { s += v; sx += v * (x + 0.5); sy += v * (y + 0.5); } }
      out.starErrorPx[n] = +Math.hypot(sx / s - e.x, sy / s - e.y).toFixed(3);
    }
    // 3. Jitter: the same view drawn after moving a hair. A steady picture changes hardly at all.
    const diff = (step) => { u.manualExposure = u.exposure; u.render(0); const a = read(); u.position = { anchor: u.position.anchor, offset: V.add(u.position.offset, step) }; u.render(0); const b = read(); let m = 0, t = 0, c = 0; for (let y = 0; y < a.h; y += 3) for (let x = 0; x < a.w; x += 3) { const d = Math.abs(a.at(x, y)[1] - b.at(x, y)[1]); m = Math.max(m, d); t += d; c++; } u.manualExposure = null; return { max: +m.toFixed(4), mean: +(t / c).toExponential(2) }; };
    sim.zoom(50); over2('moon', 1, 3.6, 26.1, -0.1, true); u.render(Infinity); out.jitterMoon1km_move10cm = diff([1e-4, 0, 0]);
    u.position = sim.at([1e6, 0, 0], V.mul(radec(5.55, 0), 9.4607e13)); u.look(radec(5.55, 0)); u.render(Infinity); out.jitter10ly_move1km = diff([1, 0, 0]);
    // 4. Frame cost, forced to finish on the GPU each time.
    const time = (f) => { f(); u.render(Infinity); const px = new Uint8Array(4), g = u.renderer.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < 40; i++) { u.render(0.016); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); } return +((performance.now() - t) / 40).toFixed(2); };
    out.msPerFrame1080p = { sky: time(() => { dark(); sim.zoom(70); u.look(radec(17.76, -29)); }), moon1km: time(() => { sim.zoom(50); over2('moon', 1, 3.6, 26.1, -0.1, true); }), sunrise: time(() => sim.views.Digit1()), orbit: time(() => sim.views.Digit2()), wholeEarth: time(() => sim.views.Digit3()) };
    return out;
  }), null, 1));
}
console.log(errors.length ? `PAGE ERRORS\n${[...new Set(errors)].join('\n')}` : 'no page errors');
await browser.close();
