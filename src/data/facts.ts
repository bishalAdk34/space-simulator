import { body } from './bodies';

/** One striking thing about a place: a few big words, then the rest of the sentence. */
export type Fact = readonly [big: string, rest: string];

/** Shown on reaching a place. Everything here is taken from the logbook, where the sources are named; every number must stand there too. */
const FACTS: Record<string, readonly Fact[]> = {
  sun: [['99.8%', 'of all the mass in the Solar System is right here.'], ['4.3 million tonnes', 'of matter turn into light here every second.']],
  mercury: [['176 days', 'from one sunrise to the next. That is two whole years here.'], ['430 °C', 'by day, then −180 °C at night.'], ['47 km/s', 'round the Sun, faster than any other planet.']],
  venus: [['464 °C', 'at the ground, hot enough to melt lead.'], ['West', 'is where the Sun rises. Venus turns backwards.'], ['92 bar', 'of air presses on the ground. The clouds are sulphuric acid.']],
  earth: [['Life', 'is known in one place only. This is it.'], ['71%', 'of it is ocean, 3.6 km deep on average.']],
  moon: [['4.2 billion years', 'ago, lava began to fill the dark plains you see.'], ['382 kg', 'of this rock and soil went home with the Apollo crews.']],
  mars: [['3,870 km', 'of canyon. Valles Marineris is up to 9.3 km deep.'], ['40 minutes', 'is all that a day here has over a day on Earth.']],
  jupiter: [['9.9 hours', 'is a whole day here, the shortest of any planet.'], ['500 km', 'below the cloud tops: that is how deep the Great Red Spot goes.']],
  io: [['Hundreds', 'of volcanoes. No other world is as volcanic.'], ['New ground', 'is always being made here. Lava fills in the craters.']],
  europa: [['Twice', 'as much water as all of Earth’s may lie under this ice.'], ['15 to 25 km', 'of ice seems to float on a hidden ocean.']],
  ganymede: [['Largest', 'moon in the Solar System. It is bigger than Mercury.'], ['150 km', 'of ice may hide an ocean about 100 km thick.']],
  callisto: [['4 billion years', 'of craters. Nothing inside has reshaped this moon.'], ['Oldest', 'surface in the Solar System, and the most heavily cratered.']],
  saturn: [['10 m', 'is about how thin the main rings are. They are ice and rock.'], ['30,000 km', 'across: a jet stream with six sides circles the north pole.']],
  titan: [['−179 °C', 'at the ground, and it rains methane.'], ['Water ice', 'is the ground here. The rivers and seas are methane.']],
  uranus: [['97.8°', 'of tilt. The whole planet lies on its side.'], ['13 rings', 'circle it, all of them faint.']],
  neptune: [['2,000 km/h', 'and more: that is how fast the wind blows here.'], ['900 times', 'weaker sunlight than on Earth. It took four hours to get here.']],
  pluto: [['3 km', 'is how high the mountains rise. They are blocks of water ice.'], ['153 hours', 'for one turn. Its moon Charon takes exactly as long to go round.']],
  rigil: [['79.8 years', 'for this star and its partner to circle each other.'], ['Cassiopeia', 'has an extra bright star from here: our own Sun.']],
  toliman: [['Half', 'as bright as our Sun, and more orange than its partner.']],
  proxima: [['11.2 days', 'is a year on the planet that circles this star. Nobody knows what it looks like.'], ['Nearest', 'star to the Sun, with about a thousandth of its light.']],
  sirius: [['Brightest', 'star in Earth’s night sky, and you are beside it.'], ['50.1 years', 'for a dead star, Sirius B, to go round it once.']],
  siriusb: [['Smaller', 'than Earth, yet heavier than the Sun.'], ['126 million years', 'ago or so, a star died here. This is the core it left.']],
  betelgeuse: [['416 days', 'or so for this star to swell and shrink once.'], ['16.5 to 19', 'times the mass of the Sun.']],
  alcyone: [['Seven Sisters', 'is the cluster around you. This is its brightest star.'], ['Spinning', 'so fast that it has thrown a disc of gas around itself.']],
  s2: [['7,600 km/s', 'and more, as it swings past the black hole. No other star has taught us as much about gravity.'], ['16 years', 'for one trip round four million Suns that nobody can see.']],
  bh1star: [['185.6 days', 'for one trip round something dark. The wobble gave the black hole away.']],
  gaiabh1: [['1,560 light years', 'from home: the nearest black hole known when it was found.'], ['Torn apart', 'is how a ship ends that goes closer. The small ones are the dangerous ones.']],
  sgra: [['4.3 million', 'Suns, crushed into the middle of our galaxy.'], ['2.6 times', 'as wide as the horizon: so large is the shadow. Light that passes too close is caught.']],
  m87hole: [['First', 'black hole ever pictured, in 2019. All the planets’ paths would fit inside.'], ['Gentle', 'is the tide here. You could cross the horizon and feel nothing.']],
  milkyway: [['230 million years', 'for the Sun to go round once. You are the first to see this view.'], ['100 to 400 billion', 'stars. One of them is the Sun.']],
  lmc: [['1987', 'is when a star blew up here, the nearest supernova in almost 400 years.']],
  andromeda: [['2.48 million years', 'is how long its light travels to Earth.'], ['110 km/s', 'is how fast it is coming towards us.']],
  triangulum: [['1,500 light years', 'is the width of one cloud here where stars are born.']],
  whirlpool: [['1845', 'is when Lord Rosse saw the first spiral in the sky. It was this one.']],
  sombrero: [['800 billion', 'Suns, most of them old, in a ball round a thin disc.']],
  m87: [['Several trillion', 'stars, in the middle of a whole cluster of galaxies.'], ['15,000', 'balls of stars swarm round it. The Milky Way has about 150.']],
};
export const facts = (id: string): readonly Fact[] => FACTS[id] ?? [];

const told = new Map<string, number>();
/** The next fact about a place, so that landing tells something new after the arrival. */
export function nextFact(id: string): Fact | null { const all = facts(id), i = told.get(id) ?? 0; told.set(id, i + 1); return all.length ? all[i % all.length] : null; }

/** What someone of 70 kg would seem to weigh on the ground, kg. */
export function weight(id: string): number { const b = body(id); return (70 * b.gm * 1000) / b.meanRadius ** 2 / 9.80665; }

/** The words with their number part of the way there, `k` from 0 to 1. Ranges and plain words stand as they are. */
export function counted(big: string, k: number): string {
  const all = big.match(/[\d,.]*\d/g); if (k >= 1 || all?.length !== 1) return big;
  const n = all[0], places = n.split('.')[1]?.length ?? 0;
  return big.replace(n, (Number(n.replace(/,/g, '')) * k).toLocaleString('en', { minimumFractionDigits: places, maximumFractionDigits: places }));
}
