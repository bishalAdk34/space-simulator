import { readFileSync } from 'node:fs';
import { parseStars, type StarName } from '../../src/data/stars';
import { Galaxy } from '../../src/sim/galaxy';

const file = readFileSync('public/data/stars.bin');
export const cat = parseStars(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
export const names: StarName[] = JSON.parse(readFileSync('public/data/star-names.json', 'utf8'));
export const galaxy = new Galaxy(cat, names);
