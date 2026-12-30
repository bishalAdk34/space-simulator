/**
 * Places worth a look from space. Names, positions and sizes of ground features come from the USGS / IAU Gazetteer of Planetary
 * Nomenclature (https://planetarynames.wr.usgs.gov/, centre points, latitude north and longitude east). Earth's are ordinary map positions.
 * Clouds have no fixed place, so storms on the giant planets are marked where the game's own still picture shows them.
 */
export interface Sight {
  name: string;
  /** Degrees north and east. */ lat: number; lon: number;
  /** Width, km. Left out where a place has none to speak of. */ size?: number;
  /** Width of ground to show, km, where the size is no guide. */ frame?: number;
  /** Distance from the planet's centre, km, for a place in the rings. Its longitude means nothing. */ ring?: number;
  text: string;
}
const s = (name: string, lat: number, lon: number, size: number | undefined, text: string, more: Partial<Sight> = {}): Sight => ({ name, lat, lon, size, text, ...more });

export const SIGHTS: Record<string, readonly Sight[]> = {
  mercury: [
    s('Caloris Planitia', 31.65, 161.98, 1500, 'One of the largest impact basins anywhere. The ground on the opposite side of Mercury is broken into hills, probably by the same blow.'),
    s('Rachmaninoff', 27.66, 57.37, 305, 'A crater with a second ring inside. The lava on its floor is among the youngest on Mercury.'),
    s('Hokusai', 57.84, 16.65, 114, 'A young crater. Its bright rays reach across much of the planet.'),
    s('Kuiper', -11.34, -31.32, 62, 'One of the brightest spots on Mercury, seen by Mariner 10 as it flew up to the planet in 1974.', { frame: 420 }),
    s('Rembrandt', -32.89, 87.87, 716, 'A huge basin that nobody knew of until MESSENGER flew past in 2008.'),
    s('Enterprise Rupes', -36.54, 76.54, 822, 'One of the longest cliffs on Mercury. The planet shrank as it cooled, and its crust buckled.'),
  ],
  venus: [
    s('Maxwell Montes', 65.2, 3.3, 797, 'The highest mountains on Venus, about 11 km tall. They lie under the clouds: only radar has seen them.'),
    s('Maat Mons', 0.5, -165.4, 395, 'A volcano about 8 km high, under the clouds. Radar pictures from 1991 show a vent that changed shape in months.'),
    s('Venera 13', -7.5, -57, undefined, 'This lander sent colour pictures from the ground in 1982. It lasted 127 minutes in the heat under these clouds.', { frame: 3000 }),
  ],
  earth: [
    s('Mount Everest', 27.99, 86.93, undefined, 'The highest place above the sea, 8,849 m. The Himalaya still rises as India pushes into Asia. Cloud often hides it, as in this picture.', { frame: 900 }),
    s('Grand Canyon', 36.1, -112.1, 446, 'The Colorado River cut it 1.6 km deep. The lowest rocks are almost 2 billion years old.'),
    s('Great Barrier Reef', -18.3, 147.7, 2300, 'The largest structure made by living things.', { frame: 1100 }),
    s('Nile Delta', 30.9, 31.1, 240, 'Green in a desert. After dark it is one of the brightest patches of light on Earth.', { frame: 700 }),
    s('Lake Baikal', 53.5, 108.2, 636, 'The deepest lake, 1,642 m. It holds about a fifth of the world’s unfrozen fresh water on the surface.'),
  ],
  moon: [
    s('Tranquility Base', 0.67, 23.47, undefined, 'On 20 July 1969, Neil Armstrong and Buzz Aldrin landed here, the first people on another world.', { frame: 420 }),
    s('Tycho', -43.3, -11.22, 85, 'About 108 million years old, which is young for the Moon. Its rays reach over much of the near side.'),
    s('Copernicus', 9.62, -20.08, 96, 'A crater with terraced walls and a cluster of peaks in the middle, almost 4 km deep.'),
    s('Aristarchus', 23.73, -47.49, 40, 'The brightest large crater on the Moon. You can sometimes see it from Earth in the unlit part of the disc.', { frame: 240 }),
    s('Mare Imbrium', 34.72, -14.91, 1146, 'A giant impact dug this basin almost 4 billion years ago. Lava filled it later.'),
    s('Mare Orientale', -19.87, -94.67, 294, 'A target of rings about 930 km across, right at the edge as seen from Earth.', { frame: 1100 }),
    s('Tsiolkovskiy', -20.38, 128.97, 184, 'A dark lava floor on the far side. The first pictures of that side, from Luna 3 in 1959, already show it.'),
    s('Shackleton', -89.67, 129.78, 21, 'At the south pole. The Sun never reaches its floor, and there may be ice in the dark.', { frame: 320 }),
  ],
  mars: [
    s('Olympus Mons', 18.65, -133.8, 610, 'The tallest volcano known, about 22 km high. Its slopes are so gentle that you could not see the top from the foot.'),
    s('Valles Marineris', -14.01, -58.59, 3761, 'A crack in the crust as long as the United States is wide.', { frame: 3000 }),
    s('Gale', -5.37, 137.81, 154, 'The rover Curiosity has driven here since 2012, up a mountain of layers laid down partly in an old lake.'),
    s('Jezero', 18.41, 77.69, 48, 'A river once ran into a lake here and left a delta. The rover Perseverance landed in 2021 to collect its rocks.', { frame: 520 }),
    s('Hellas Planitia', -42.43, 70.5, 2299, 'An impact basin more than 7 km deep. The air at the bottom is the thickest on Mars.'),
    s('Syrtis Major', 9.2, 67.1, 1215, 'The first marking ever drawn on another planet, by Christiaan Huygens in 1659. The dark colour is volcanic rock.'),
    s('Ascraeus Mons', 11.92, -104.08, 456, 'The tallest of three volcanoes in a row, about 18 km high.'),
    s('Planum Boreum', 87.32, 54.96, 1000, 'The north polar cap, layers of water ice and dust. In winter dry ice covers it.'),
  ],
  jupiter: [
    s('Great Red Spot', -19.4, -48.2, 16000, 'A storm wider than the Earth. People have watched it for more than 150 years, and it is shrinking.'),
    s('North Equatorial Belt', 13.7, 60, undefined, 'A band of sinking gas, where the bright upper clouds thin out and darker ones show.', { frame: 60000 }),
  ],
  io: [
    s('Loki Patera', 13.01, 51.21, 227, 'The most powerful volcano known. It may be a lake of lava whose crust sinks and forms again.'),
    s('Pele', -18.71, 104.72, undefined, 'Its plume rises about 300 km, and the sulphur falling back paints a red ring more than 1,000 km wide.', { frame: 1500 }),
    s('Prometheus', -1.52, -153.94, 439, 'Its plume was there for Voyager in 1979 and still there for Galileo about twenty years later.'),
    s('Tvashtar Paterae', 62.76, -123.53, 305, 'New Horizons filmed a plume of about 300 km here on its way to Pluto in 2007.'),
    s('Boösaule Montes', -3.75, 90.89, 540, 'Io’s highest mountains, about 17 km tall. They were pushed up, not built by a volcano.'),
  ],
  europa: [
    s('Conamara Chaos', 9.7, 87.3, 144, 'Plates of ice that broke up, drifted and froze in again, a sign of water or warm ice below.', { frame: 420 }),
    s('Pwyll', -25.2, 88.6, 45, 'One of Europa’s youngest craters. It threw clean white ice over more than 1,000 km.', { frame: 500 }),
    s('Tyre', 33.6, -146.6, 149, 'Rings left by an impact that seems to have reached soft ice or water below the shell.', { frame: 600 }),
    s('Thera Macula', -46.7, 178.8, 95, 'A dark patch where the ice has sunk and broken up. A lake may lie inside the shell here.', { frame: 400 }),
  ],
  ganymede: [
    s('Galileo Regio', 45, -127, 4439, 'The largest piece of Ganymede’s old, dark ground, full of craters.', { frame: 3400 }),
    s('Uruk Sulcus', 3.4, -160, 2200, 'Younger, brighter ice, pulled apart into long parallel grooves.', { frame: 1600 }),
    s('Osiris', -38, -166.31, 107, 'A young crater with bright rays of fresh ice.', { frame: 700 }),
    s('Enki Catena', 38.84, -13.86, 160, 'Thirteen craters in a row, probably from a comet that Jupiter’s pull had torn apart.', { frame: 420 }),
    s('Gilgamesh', -62.84, -124.83, 153, 'The youngest large basin on Ganymede.', { frame: 900 }),
  ],
  callisto: [
    s('Valhalla', 14.7, -56, 3000, 'Rings on rings round one old impact. It is among the largest such patterns in the Solar System.'),
    s('Asgard', 32.2, -139.9, 1400, 'The second set of rings, with the young bright crater Burr on its northern side.'),
    s('Gipul Catena', 68.5, -54.2, 641, 'The longest chain of craters on Callisto, left by a comet that came apart.'),
    s('Lofn', -56.5, -22.3, 200, 'A large, bright and fairly young crater near the south pole.', { frame: 700 }),
  ],
  saturn: [
    s('B ring', 0, 0, 25600, 'The brightest and most crowded ring. It is mostly water ice, in pieces from grains to the size of a house.', { ring: 104800 }),
    s('Cassini Division', 0, 0, 4600, 'Not quite empty: thinner ring material fills it. Giovanni Cassini saw this gap in 1675.', { ring: 119900 }),
    s('Encke Gap', 0, 0, 325, 'The little moon Pan circles inside this gap and keeps it clear.', { ring: 133589 }),
    s('North pole', 88, 0, 30000, 'A jet stream with six sides circles this pole. The map in the game is too coarse there to show it.', { frame: 60000 }),
  ],
  titan: [
    s('Huygens landing site', -10.25, 167.7, undefined, 'On 14 January 2005 the probe Huygens landed here on ground of water ice. No craft has landed farther from the Sun.', { frame: 1600 }),
    s('Kraken Mare', 68, 50, 1170, 'The largest sea on Titan, of liquid methane and ethane.'),
    s('Ligeia Mare', 79.7, 112.1, 500, 'The second largest sea, almost pure methane.'),
    s('Xanadu', -15, -100, 3400, 'A bright region of rough, icy hills cut by rivers. It was the first ground made out through the haze.'),
    s('Shangri-La', -10, -165, undefined, 'A dark plain of dunes. The sand is not rock but tar-like grains that fall from the haze.', { frame: 2400 }),
    s('Ontario Lacus', -72, 177, 235, 'The largest lake in the south.', { frame: 800 }),
  ],
  uranus: [s('North pole', 88, 0, undefined, 'Uranus lies on its side, so each pole has 42 years of light, then 42 of dark. When Voyager 2 flew past in 1986 the other pole faced the Sun.', { frame: 36000 })],
  neptune: [s('Great Dark Spot', -16.2, 19.8, 13000, 'A storm about as wide as the Earth, seen by Voyager 2 in 1989. When Hubble looked in 1994 it was gone. The game’s picture still has it.')],
  pluto: [
    s('Sputnik Planitia', 19.51, 178.69, 1492, 'A plain of frozen nitrogen that slowly churns. It has no craters, so its surface is very young.'),
    s('Tenzing Montes', -15.61, 177.38, 283, 'Blocks of water ice, among the highest mountains on Pluto.'),
    s('Wright Mons', -21.36, 173.24, 165, 'A mountain with a deep hole in the middle, most likely a volcano that gave out ice.', { frame: 480 }),
    s('Belton Regio', -9.21, 91.42, 3255, 'Dark red ground along the equator. Sunlight turns methane into the tar that colours it.', { frame: 2200 }),
    s('Tartarus Dorsa', 8.5, -126.91, 850, 'Blades of methane ice hundreds of metres tall, side by side.'),
  ],
};
/** What to say first about worlds whose ground cannot be seen from space. */
export const VEILED: Record<string, string> = {
  venus: 'Clouds hide the ground of Venus completely. The marks show what lies below them.',
  titan: 'Haze hides most of Titan’s ground from the human eye. The marks show what lies below it.',
};
export const sights = (id: string): readonly Sight[] => SIGHTS[id] ?? [];
