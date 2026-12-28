// Saves JPL Horizons reference values for the tests. Usage: node scripts/fetch-horizons.mjs
import { writeFile } from 'node:fs/promises';
// Horizons returns rows in time order, so keep these ascending.
const TIMES = ['2015-07-14 12:00', '2024-04-08 18:00', '2026-12-28 12:00'];
const BODIES = { mercury: 199, venus: 299, earth: 399, moon: 301, mars: 499, jupiter: 599, io: 501, europa: 502, ganymede: 503, callisto: 504, saturn: 699, titan: 606, uranus: 799, neptune: 899, pluto: 999 };
const api = async (p) => {
  const q = new URLSearchParams({ format: 'json', OBJ_DATA: "'NO'", MAKE_EPHEM: "'YES'", ...p });
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`);
    if (r.ok) { const t = (await r.json()).result; if (t.includes('$$SOE')) return t.split('$$SOE')[1].split('$$EOE')[0].trim().split('\n'); }
    await new Promise((s) => setTimeout(s, 800 * (i + 1)));
  }
  throw new Error(`Horizons failed for ${p.COMMAND}`);
};
const tlist = TIMES.map((t) => `'${t}'`).join(' ');
const out = Object.fromEntries(TIMES.map((t) => [t, { position: {}, moonIllumination: 0 }]));
const jobs = Object.entries(BODIES).map(([id, n]) => async () => {
  const rows = await api({ COMMAND: `'${n}'`, EPHEM_TYPE: "'VECTORS'", CENTER: "'500@10'", TLIST: tlist, TIME_TYPE: "'UT'", REF_PLANE: "'FRAME'", OUT_UNITS: "'KM-S'", VEC_TABLE: "'1'", CSV_FORMAT: "'YES'" });
  rows.forEach((r, i) => { out[TIMES[i]].position[id] = r.split(',').slice(2, 5).map(Number); });
});
jobs.push(async () => {
  const rows = await api({ COMMAND: "'301'", EPHEM_TYPE: "'OBSERVER'", CENTER: "'500@399'", TLIST: tlist, QUANTITIES: "'10'", CSV_FORMAT: "'YES'" });
  rows.forEach((r, i) => { out[TIMES[i]].moonIllumination = Number(r.split(',').map((s) => s.trim()).filter(Boolean).at(-1)); });
});
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j(); }));
await writeFile(new URL('../tests/fixtures/horizons.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(TIMES.map((t) => `${t} moon ${out[t].moonIllumination}% bodies ${Object.keys(out[t].position).length}`).join('\n'));
