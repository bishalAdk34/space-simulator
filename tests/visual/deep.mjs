// Pictures of black holes and galaxies, and how long a frame takes: node tests/visual/deep.mjs folder [name,name] [quality]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'shots', which = '', quality = 'medium'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
/** Where the camera is: body, distance in its radii, degrees above the plane of its disc or gas, degrees round it, field of view, and how far to look past it. */
const SHOTS = {
  sgra: ['sgra', 15, 60, 0, 60], 'sgra-edge': ['sgra', 15, 6, 40, 60], 'sgra-near': ['sgra', 5, 12, 200, 75], 'm87hole-earth': ['m87hole', 15, 73, 0, 60], 'm87hole-edge': ['m87hole', 18, 9, 120, 60], 'sgra-far': ['sgra', 400, 30, 0, 60],
  gaiabh1: ['gaiabh1', 250, 20, 0, 60], 'gaiabh1-ring': ['gaiabh1', 250, 'star', 0, 30], 'gaiabh1-near': ['gaiabh1', 8, 10, 60, 75],
  milkyway: ['milkyway', 2.5, 62, 20, 60], 'milkyway-low': ['milkyway', 1.6, 14, 200, 60], 'milkyway-edge': ['milkyway', 2.5, 1, 90, 60], andromeda: ['andromeda', 2.5, 'sun', 0, 60], 'andromeda-over': ['andromeda', 2.2, 70, 0, 60], lmc: ['lmc', 2.5, 'sun', 0, 60], triangulum: ['triangulum', 2.5, 'sun', 0, 60], whirlpool: ['whirlpool', 2.5, 'sun', 0, 60], sombrero: ['sombrero', 2.5, 'sun', 0, 60], 'sombrero-over': ['sombrero', 2.3, 35, 0, 60], m87: ['m87', 2.5, 'sun', 0, 60],
};
const names = which ? which.split(',') : Object.keys(SHOTS);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] }), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 900)); }); page.on('pageerror', (e) => errors.push(String(e.stack).slice(0, 900)));
await page.goto(`http://localhost:5178/?quality=${quality}&play`); await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 45000 }); await page.evaluate(() => { sim.run(false); sim.bare(true); document.querySelectorAll('.hud').forEach((e) => { e.style.display = 'none'; }); });
await page.evaluate(async () => { const { u } = sim; u.far.prepare(); for (let i = 0; i < 40 && !u.far.field; i++) await new Promise((r) => setTimeout(r, 50)); });
for (const n of names) {
  const ms = await page.evaluate(async ([id, d, lat, lon, fov]) => {
    const { u } = sim, V = { add: (a, b) => a.map((x, i) => x + b[i]), mul: (a, s) => a.map((x) => x * s), unit: (a) => a.map((x) => x / Math.hypot(...a)), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
    const p = u.whereabouts(id), b = [...u.galaxy.of(id).bodies].find((k) => k.id === id), z = b.axes?.z ?? b.gas?.axis ?? [0, 0, 1], x = V.unit(V.cross(z, Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), y = V.cross(z, x), r = Math.PI / 180; let dir, up = z;
    if (lat === 'sun') { dir = V.unit(V.mul(p.anchor, -1)); up = [0, 0, 1]; } else if (lat === 'star') { const s = u.whereabouts('bh1star').offset; dir = V.unit(V.add(V.mul(V.unit(s), -1), V.mul(V.unit(V.cross(s, z)), 0.012))); }
    else dir = V.add(V.mul(V.add(V.mul(x, Math.cos(lon * r)), V.mul(y, Math.sin(lon * r))), Math.cos(lat * r)), V.mul(z, Math.sin(lat * r)));
    sim.zoom(fov); u.glowing = 1; u.position = sim.at(V.add(p.offset, V.mul(dir, d * b.equatorialRadius)), p.anchor); u.look(V.mul(dir, -1), up); u.render(0.016); u.render(Infinity); u.render(Infinity);
    const gl = u.renderer.getContext(), px = new Uint8Array(4), t = performance.now(), N = 12; for (let i = 0; i < N; i++) { u.render(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t) / N;
  }, SHOTS[n]);
  await page.screenshot({ path: `${out}/${n}.png` }); console.log(n.padEnd(16), `${ms.toFixed(1)} ms a frame`);
}
console.log(errors.length ? [...new Set(errors)].join('\n') : 'no errors'); await browser.close();
