// Looks round worlds from space, with pictures: node tests/visual/tour.mjs folder [address] [world,world] [all]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'shots', site = 'http://localhost:5178', which = 'mercury,venus,earth,moon,mars,jupiter,io,europa,ganymede,callisto,saturn,titan,uranus,neptune,pluto,sun,betelgeuse', every = ''] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] }), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 500)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
await page.goto(`${site}/?quality=low&play`); await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 60000 }); await page.evaluate(() => sim.run(false));
const run = (s) => page.evaluate(async (s) => { for (let t = 0; t < s; t += 0.05) { sim.tick(0.05); if (Math.round(t * 20) % 10 === 0) await new Promise((r) => setTimeout(r, 1)); } }, s);
/** Waits for sharp maps, but not for ever. */
const sharp = async (ms) => { const end = Date.now() + ms; do { await run(0.1); await page.waitForTimeout(150); } while (Date.now() < end && !(await page.evaluate(() => sim.u.settled))); await run(0.2); };
const flight = () => page.evaluate(() => { const s = sim.ship, h = sim.u.whereabouts(s.home); return JSON.stringify([s.home, s.position.offset.map((v, i) => +(v - h.offset[i]).toFixed(4)), s.velocity, s.attitude.toArray(), sim.u.clock.time]); });
for (const id of which.split(',')) {
  await page.evaluate((id) => { const R = sim.u.whereabouts(id), k = { saturn: 3, betelgeuse: 9, sun: 9 }[id] ?? 1.2, b = sim.u.seen.find((s) => s.body.id === id).body, r = b.meanRadius * (1 + k); sim.ship.put({ anchor: R.anchor, offset: [R.offset[0] + r * 0.8, R.offset[1] - r * 0.6, R.offset[2]] }, sim.world); }, id);
  await run(0.1); const before = await flight(); await page.keyboard.press('KeyI'); await run(4); await sharp(1200); await page.screenshot({ path: `${out}/${id}-0.png` });
  const n = await page.evaluate(() => sim.tour?.places.length ?? -1), names = [];
  for (let i = 0; i < n; i++) {
    const t0 = Date.now(); await page.keyboard.press('KeyT'); const took = Date.now() - t0; await run(5);
    // The chosen mark has to be in the middle of the picture, and its ground in daylight.
    names.push(await page.evaluate((took) => { const e = document.querySelector('.tour-dot.on:not(.gone)'), m = e && new DOMMatrix(getComputedStyle(e).transform); return `${e?.textContent ?? 'NOT SEEN'} ${m ? Math.round(Math.hypot(m.e - innerWidth / 2, m.f - innerHeight / 2)) : ''}px${took > 250 ? ` (${took} ms)` : ''}`; }, took));
    if (every || i === 0) { await sharp(1500); await page.screenshot({ path: `${out}/${id}-${i + 1}.png` }); }
  }
  await page.keyboard.press('Escape'); const same = (await flight()) === before; console.log(id, n, same ? 'ship as it was' : `SHIP MOVED ${before} ${await flight()}`, names.join(', '));
  await run(0.1);
}
console.log(errors.length ? [...new Set(errors)].join('\n') : 'no errors'); await browser.close();
