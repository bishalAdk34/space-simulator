// Makes public/data/galaxies.bin: 43,000 real galaxies at their places in space, in the same form as stars.bin (distances in Mpc, magnitudes to match).
//   node scripts/galaxies.mjs [table5.tsv]
// Tully 2015 (AJ 149 171), "Galaxy groups: a 2MASS catalog". Redshifts give the distances, averaged over each group.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const COLUMNS = ['PGC', 'MType', 'Kmag', 'Nest', 'Dist', 'R2t', '_RA.icrs', '_DE.icrs'];
const query = `viz-bin/asu-tsv?-source=J/AJ/149/171/table5&-out.max=unlimited&${COLUMNS.map((c) => `-out=${c}`).join('&')}`;
const HOSTS = ['https://vizier.cfa.harvard.edu/', 'https://vizier.cds.unistra.fr/'], raw = new URL('../raw/tully2015.tsv', import.meta.url);
const good = (t) => t.includes('_RA.icrs') && t.length > 1e6;
async function table() {
  if (process.argv[2]) return readFile(process.argv[2], 'utf8');
  const kept = await readFile(raw, 'utf8').catch(() => ''); if (good(kept)) return kept;
  for (const h of HOSTS) try {
    const r = await fetch(h + query, { signal: AbortSignal.timeout(120000) }), t = await r.text(); if (!r.ok || !good(t)) throw new Error(`HTTP ${r.status}, no table`);
    await mkdir(new URL('.', raw), { recursive: true }); await writeFile(raw, t); return t;
  } catch (e) { console.warn(`  ${h}: ${e.message}`); }
  throw new Error('The galaxy catalogue could not be downloaded. Nothing was substituted; the game runs without it.');
}
const lines = (await table()).split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split('\t').map((x) => x.trim())), head = lines[0];
const rows = lines.slice(3).map((x) => Object.fromEntries(head.map((k, i) => [k, x[i]])));

// The catalogue takes the Hubble constant to be 100 km/s/Mpc. The groups of M87 and M104 stand where those two are measured to be.
const HUBBLE = 0.73, MEASURED = new Map([['41361', 16.8], ['42407', 9.55]]);
const near = new Map(rows.filter((r) => MEASURED.has(r.PGC)).map((r) => [r.Nest, MEASURED.get(r.PGC)]));
/** Drawn as real shapes by the game: M31, M33, M51 and its companion, M104, M87, M32, M110, both Magellanic Clouds. */
const DRAWN = new Set(['2557', '5818', '47404', '47413', '42407', '41361', '2555', '2429', '17223', '3085']);
/** Colours V-K and B-V of ordinary galaxies by type, as the catalogue only has infrared light. */
const colour = (t) => (t < -0.5 ? [3.2, 0.93] : t < 3.5 ? [3.0, 0.75] : t < 6.5 ? [2.7, 0.55] : t < 11 ? [2.3, 0.42] : [2.9, 0.7]);
/** Always the same number for the same galaxy, spread like a bell curve. */
const bell = (id) => { let h = (id * 2654435761) >>> 0, s = 0; for (let i = 0; i < 6; i++) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h ^ (h >>> 13)) >>> 0; s += h / 4294967296; } return (s - 3) * Math.SQRT2; };

const out = [];
for (const r of rows) {
  const ra = Number(r['_RA.icrs']) * Math.PI / 180, dec = Number(r['_DE.icrs']) * Math.PI / 180, dist = Number(r.Dist), k = Number(r.Kmag); if (DRAWN.has(r.PGC) || !(dist > 0) || !Number.isFinite(ra + dec + k) || !r.Kmag) continue;
  // A group's members all have its distance; how deep each lies in it is not known, so it is spread as deep as it is wide.
  const mid = near.get(r.Nest) ?? dist / HUBBLE, d = Math.max(mid * 0.5, mid + 0.45 * (Number(r.R2t) || 0) / HUBBLE * bell(Number(r.PGC)));
  const [vk, bv] = colour(Number(r.MType)), mag = k + vk - 5 * Math.log10(d); // the same rule as for stars, with Mpc in place of parsecs
  out.push({ p: [d * Math.cos(dec) * Math.cos(ra), d * Math.cos(dec) * Math.sin(ra), d * Math.sin(dec)], mag: mag + 5, bv });
}
out.sort((a, b) => a.mag - b.mag);
const buf = Buffer.alloc(16 + out.length * 16); buf.write('STR1', 0); buf.writeUInt32LE(out.length, 4); buf.writeUInt32LE(0, 8);
out.forEach(({ p, mag, bv }, i) => { const o = 16 + i * 16; p.forEach((v, j) => buf.writeFloatLE(v, o + j * 4)); buf.writeInt16LE(Math.round(mag * 1000), o + 12); buf.writeInt16LE(Math.round(bv * 1000), o + 14); });
await mkdir(new URL('../public/data/', import.meta.url), { recursive: true }); await writeFile(new URL('../public/data/galaxies.bin', import.meta.url), buf);
console.log(`  galaxies: ${out.length}, ${(buf.length / 1e6).toFixed(1)} MB`);
