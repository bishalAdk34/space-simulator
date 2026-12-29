// Pictures of the ship, inside and out: node tests/visual/ship.mjs [names]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

mkdirSync('shots', { recursive: true });
const SHOTS = {
  dawn: () => { sim.views.Digit1(); sim.board(sim.sunward()); },
  day: () => { sim.views.Digit2(); sim.board(); },
  moon: () => { sim.views.Digit5(); sim.board(); },
  dark: () => { sim.views.Digit5(); const q = sim.u.camera.quaternion.clone(); sim.board(); sim.ship.attitude.copy(q); sim.ship.attitude.multiply(q.clone().set(0.6, 0.1, 0, 0.79).normalize()); sim.view.lampOn = false; },
  lamp: () => { SHOTS.dark(); sim.view.lampOn = true; },
  left: () => { SHOTS.day(); sim.view.head.fixed = true; sim.view.head.yaw = 0.95; sim.view.head.pitch = -0.25; },
  right: () => { SHOTS.day(); sim.view.head.fixed = true; sim.view.head.yaw = -0.95; sim.view.head.pitch = -0.35; },
  up: () => { SHOTS.day(); sim.view.head.fixed = true; sim.view.head.pitch = 0.75; },
  down: () => { SHOTS.day(); sim.view.head.fixed = true; sim.view.head.pitch = -0.4; },
  outside: () => { SHOTS.day(); sim.view.setInside(false); },
  behind: () => { SHOTS.dawn(); sim.view.setInside(false); sim.view.orbit = { yaw: 0.5, pitch: -0.15, distance: 13 }; },
  nose: () => { SHOTS.day(); sim.view.setView('nose'); },
  chase: () => { SHOTS.day(); sim.view.setView('chase'); },
  target: () => { SHOTS.day(); sim.view.setView('target'); },
  front: () => { SHOTS.moon(); sim.view.setInside(false); sim.view.orbit = { yaw: 2.6, pitch: -0.3, distance: 11 }; },
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5178/?play');
await page.waitForFunction(() => window.sim?.u.seen?.length);
await page.evaluate(`window.SHOTS = {${Object.entries(SHOTS).map(([k, f]) => `${k}: ${f}`).join(',')}}; sim.run(false); sim.hud.hidePrompt();`);
for (const n of names) {
  await page.evaluate(async (n) => {
    sim.view.setInside(true); sim.view.lampOn = false; sim.view.head = { yaw: 0, pitch: 0, held: false, fixed: false }; sim.view.orbit = { yaw: 0.65, pitch: -0.22, distance: 13 };
    SHOTS[n](); const t = performance.now(); let k = 0;
    do { sim.tick(k < 8 ? 0.001 : 0.016); if (k++ % 12 === 0) sim.u.render(Infinity); await new Promise((r) => setTimeout(r, 12)); } while ((!sim.u.settled || performance.now() - t < 900) && performance.now() - t < 9000);
    sim.u.render(Infinity); sim.tick(0.001);
  }, n);
  await page.waitForTimeout(700); await page.screenshot({ path: `shots/ship-${n}.png` });
}
console.log([...new Set(errors)].join('\n').slice(0, 3000) || 'no page errors');
await browser.close();
