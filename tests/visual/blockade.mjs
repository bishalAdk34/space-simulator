// Flies the blockade with a simple pilot, one trip or several, and takes pictures. All four take some minutes: node tests/visual/blockade.mjs folder [first trip, 0 to 3] [last trip] [address of the game]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'shots', from = '0', to = from, site = 'http://localhost:5178'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] }), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 600)); }); page.on('pageerror', (e) => errors.push(String(e.stack).slice(0, 600)));
await page.goto(`${site}/?quality=low`); await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 60000 });
await page.click('text=Missions'); await page.click('text=Run the blockade'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/0-menu.png` });
await page.click('text=Set off'); await page.waitForTimeout(1200);
await page.evaluate(() => {
  sim.run(false); const real = sim.input.read.bind(sim.input), r = sim.raid; window.brave = true;
  Object.defineProperty(sim.input, 'fire', { get: () => brave && !!r.lock });
  sim.input.read = (dt) => { // moves aside from whatever is about to hit, otherwise towards the nearest raider
    const c = real(dt); if (!brave || !sim.blockade || sim.blockade.stage !== 'fight') return c; let x = 0, y = 0;
    for (const o of [...r.bolts, ...r.rocks.filter((k) => k.threat), ...r.aliens.filter((a) => a.dive === 'in')]) { const k = -o.z / o.vz; if (k < 0 || k > 0.9) continue; const dx = r.x - o.x - o.vx * k, dy = r.y - o.y - o.vy * k, d = Math.hypot(dx, dy) || 0.01, need = (o.size ?? 1) + 5; if (d < need) { x += dx / d || 1; y += dy / d; } }
    if (!x && !y && !r.lock && r.aliens.length) { x = Math.sign(r.aliens[0].x - r.x); y = Math.sign(r.aliens[0].y - r.y); } return { ...c, push: [x, y, 0] };
  };
});
const fly = async (name, done, most) => { const r = await page.evaluate(async ([done, most]) => {
  const ok = new Function(`return ${done}`); let t = 0, n = 0; const s = performance.now(); for (; t < most && !ok(); n++) { sim.tick(1 / 30); t += 1 / 30; if (n % 20 === 0) await new Promise((r) => setTimeout(r, 1)); }
  const m = sim.blockade; return { ok: !!ok(), took: Math.round(t), frame: +((performance.now() - s) / Math.max(1, n)).toFixed(1), stage: m?.stage, leg: m?.leg, sent: m?.sent, heap: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), textures: sim.u.renderer.info.memory.textures, hits: m?.hits, kills: m?.kills, hull: +sim.ship.hull.sound.toFixed(2), home: sim.ship.home, kmLeft: m && Math.round(sim.ship.nearest.height), say: document.querySelector('#message').textContent, task: document.querySelector('#mission-task').textContent };
}, [done, most]); console.log(name, JSON.stringify(r)); return r; };
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
if (+from) await page.evaluate((leg) => { // straight to a later trip, from the stop before it
  const [home, r, v] = [['mars', 8000, 2.3], ['jupiter', 160000, 28], ['saturn', 240000, 12.5]][leg - 1]; sim.breakOut({ berth: { home, r: [r, 0, 0], v: [0, v, 0], q: [0, 0, 0, 1] }, leg, hits: 0, kills: 0, losses: 0 });
}, +from);
for (let leg = +from; leg <= +to; leg++) {
  await page.keyboard.press('KeyG'); await fly(`${leg} ambush`, `sim.blockade?.stage !== "fly"`, 150);
  if (leg === 0) { await page.keyboard.press('KeyG'); await page.keyboard.press('Tab'); await fly('no way out', 'false', 0.3); if (!(await page.evaluate(() => !!sim.ship.pilot))) errors.push('The autopilot could be stopped in the ambush'); }
  await page.evaluate((v) => sim.view.setView(v), leg % 2 ? 'chase' : 'cockpit');
  await fly(`${leg} wave`, leg === 3 ? 'sim.raid.aliens.some((a) => a.big && a.age > 5)' : `sim.raid.aliens.length > ${leg ? 2 : 1} && sim.raid.aliens.every((a) => a.age > 2) || sim.blockade.stage !== "fight"`, 200); await shot(`${leg + 1}-fight`);
  if (leg === 1 || leg === 2) { await fly(`${leg} dive`, 'sim.raid.aliens.some((a) => a.dive === "in" && a.z > -200) || sim.blockade.stage !== "fight"', 60); await shot(`${leg + 1}-dive`); await fly(`${leg} gunship`, 'sim.raid.aliens.some((a) => a.kind === "gun" && a.age > 4) && sim.raid.bolts.length > 4 || sim.blockade.stage !== "fight"', 90); await shot(`${leg + 1}-gunship`); }
  await fly(`${leg} clear`, 'sim.blockade?.stage !== "fight"', 300); await fly(`${leg} port`, `sim.blockade?.leg !== ${leg}`, 200); await shot(`${leg + 1}-port`);
}
console.log('saved', await page.evaluate(() => localStorage.getItem('solar-flight').match(/"missions":\{[^}]*\}/)?.[0]));
console.log(errors.length ? [...new Set(errors)].join('\n') : 'no errors'); await browser.close();
