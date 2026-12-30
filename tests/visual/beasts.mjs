// The invaders' beasts in the streets, close up and in a fight: node tests/visual/beasts.mjs folder [address]
import { chromium } from 'playwright';
const [out = 'shots', site = 'http://localhost:5178'] = process.argv.slice(2), b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = [];
p.on('pageerror', (e) => errs.push(String(e.stack))); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 500)); });
await p.goto(`${site}/?quality=low&play`); await p.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 45000 });
const run = (s) => p.evaluate(async (s) => { for (let i = 0; i < s * 60; i++) { sim.tick(1 / 60); if (i % 30 === 0) await new Promise((r) => setTimeout(r, 1)); } }, s), shot = (n) => p.screenshot({ path: `${out}/b-${n}.png` });
await p.evaluate(() => { sim.run(false); sim.assault(); sim.view.setView('chase'); }); await p.waitForFunction(() => sim.war.pack, null, { timeout: 20000 }); await run(11); await p.keyboard.press('KeyE'); await run(1);
// One beast on open ground, held where it is wanted.
const pose = (set, away, side = 0) => p.evaluate(([set, away, side]) => { const g = sim.ground, h = g.hero; g.drops = []; g.walkers = g.walkers.slice(0, 1); Object.assign(h, { x: 60, z: 85, yaw: 0, pitch: -0.12, life: 1 }); g.walkers.push({ kind: 'foe', beast: true, x: 60 + side, y: 0, z: 85 - away, vy: 0, yaw: Math.PI, pace: 0, went: 0, life: 9, hurt: 0, down: 0, wait: 9, burst: 0, aim: null, goal: null, own: 0.4, ...set }); }, [set, away, side]);
await pose({}, 4.5, 1); await run(0.4); await shot('wait'); await pose({}, 14); await run(0.9); await shot('run'); await pose({ wait: 0 }, 2.3); await run(0.38); await shot('bite');
await pose({ yaw: 1.5, down: 0.01 }, 5, 1); await run(1.2); await shot('dead');
await p.evaluate(() => { const g = sim.ground; Object.assign(g.hero, { x: 0, z: 60, life: 1, pitch: 0 }); g.walkers = g.walkers.filter((w) => w.kind !== 'foe'); g.wave = 0; });
let seen = 0; for (let i = 0; i < 40 && seen < 2; i++) { await run(0.5); seen = await p.evaluate(() => { const g = sim.ground, f = g.walkers.filter((w) => w.beast && !w.down && !w.y); g.hero.life = 1; if (f[0]) { const h = g.hero; h.yaw = Math.atan2(h.x - f[0].x, h.z - f[0].z); } return f.length; }); } await run(0.4); await shot('fight');
console.log(await p.evaluate(() => { const f = sim.ground.walkers.filter((w) => w.kind === 'foe'); let t = performance.now(); for (let i = 0; i < 120; i++) sim.tick(1 / 60); return { beasts: f.filter((w) => w.beast).length, invaders: f.filter((w) => !w.beast).length, msPerFrame: +((performance.now() - t) / 120).toFixed(2) }; }));
console.log(errs.length ? [...new Set(errs)].join('\n') : 'no errors'); await b.close();
