// Every downloaded asset: where it comes from, what file type it must be, and its licence.
// The credits screen is generated from this list. Nothing here is procedural.
const SSS = 'https://www.solarsystemscope.com/textures/download/';
const SVS = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/';
const USGS = 'https://planetarymaps.usgs.gov/mosaic/';

const sssCredit = {
  source: 'Solar System Scope textures (INOVE), based on NASA imagery',
  page: 'https://www.solarsystemscope.com/textures/',
  licence: 'CC BY 4.0',
  note: 'The authors tune colours, and fill areas no spacecraft has mapped with matching terrain.',
};
const usgsCredit = { source: 'USGS Astrogeology / NASA', page: 'https://astrogeology.usgs.gov/', licence: 'Public domain' };
const moonCredit = {
  source: 'NASA SVS CGI Moon Kit (LRO WAC colour, LOLA elevation)',
  page: 'https://svs.gsfc.nasa.gov/4720', licence: 'Public domain (NASA)',
};
const skyCredit = {
  source: 'NASA/GSFC SVS Deep Star Maps 2020 (Hipparcos-2, Tycho-2, Gaia DR2)',
  page: 'https://svs.gsfc.nasa.gov/4851', licence: 'Public domain (NASA); Gaia DR2: ESA/Gaia/DPAC',
};

const sss = (file, type, out) => ({ file: `sss_${file}`, url: SSS + file, type, out, ...sssCredit });
const usgs = (file, out, mission) => ({ file, url: USGS + file, type: 'tif', out, ...usgsCredit, mission });

const BMNG = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/december/';
const bmngCredit = { source: 'NASA Blue Marble Next Generation, December 2004 (Terra MODIS), Reto Stockli, NASA Earth Observatory', page: 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/', licence: 'Public domain (NASA)' };
const NIGHT = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/';
const GRID = ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2'];

const cloudCredit = { source: 'NASA Blue Marble clouds, 29 July 2001 composite (Terra MODIS), Reto Stockli', page: 'https://visibleearth.nasa.gov/images/57747/blue-marble-clouds', licence: 'Public domain (NASA)', note: 'Fetched from the Internet Archive copy, because the original NASA host was not answering.' };
const nightCredit = { source: 'NASA Black Marble 2016 (Suomi NPP VIIRS), Joshua Stevens, Miguel Roman', page: 'https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/', licence: 'Public domain (NASA)' };
const sunCredit = { source: 'NASA/SDO and the HMI science team, flattened continuum images', page: 'https://sdo.gsfc.nasa.gov/', licence: 'Public domain (NASA)', note: 'One image a day over a full solar rotation, joined into a map. The 7% nearest the poles was tilted out of sight and is filled with plain quiet Sun.' };
const ARCHIVE = 'https://web.archive.org/web/2020id_/https://eoimages.gsfc.nasa.gov/images/imagerecords/57000/57747/';
/** One solar rotation of daily images. Move SUN_FROM to refresh the sunspots. */
const SUN_FROM = Date.UTC(2026, 10, 30, 12);
export const SUN_DAYS = Array.from({ length: 27 }, (_, i) => {
  const d = new Date(SUN_FROM + i * 864e5), [y, m, day] = d.toISOString().slice(0, 10).split('-');
  return { time: d.toISOString(), file: `sdo_${y}${m}${day}.jpg`, url: `https://sdo.gsfc.nasa.gov/assets/img/browse/${y}/${m}/${day}/${y}${m}${day}_120000_4096_HMIIF.jpg` };
});

/** out: name in public/textures. Colour maps are written at 2K, and 8K where the source allows. */
export const SOURCES = [
  ...['E', 'W'].map((h) => ({ file: `cloud_${h}.png`, url: `${ARCHIVE}cloud.${h}.2001210.21600x21600.png`, type: 'png', ...cloudCredit })),
  ...GRID.map((g) => ({ file: `night_2016_${g}.jpg`, url: `${NIGHT}BlackMarble_2016_${g}_gray.jpg`, type: 'jpg', ...nightCredit })),
  { file: 'BlackMarble_2016_3km_gray.jpg', url: 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_3km_gray.jpg', type: 'jpg', out: 'earth_night', ...nightCredit },
  ...SUN_DAYS.map(({ file, url }) => ({ file, url, type: 'jpg', ...sunCredit })),
  ...GRID.map((g) => ({ file: `bmng_200412_${g}.jpg`, url: `${BMNG}world.200412.3x21600x21600.${g}.jpg`, type: 'jpg', ...bmngCredit })),
  { file: 'lroc_color_poles.tif', url: `${SVS}a004700/a004720/lroc_color_poles.tif`, type: 'tif', ...moonCredit },
  { file: 'ldem_64_uint.tif', url: `${SVS}a004700/a004720/ldem_64_uint.tif`, type: 'tif', ...moonCredit },
  {
    file: 'hygdata_v42.csv.gz', url: 'https://www.astronexus.com/downloads/catalogs/hygdata_v42.csv.gz', type: 'gz',
    source: 'HYG Database v4.2, David Nash (Hipparcos, Yale Bright Star, Gliese)',
    page: 'https://www.astronexus.com/projects/hyg', licence: 'CC BY-SA 4.0',
  },
  { file: 'milkyway_2020_8k.exr', url: `${SVS}a004800/a004851/milkyway_2020_8k.exr`, type: 'exr', ...skyCredit },
  { file: 'milkyway_2020_4k.exr', url: `${SVS}a004800/a004851/milkyway_2020_4k.exr`, type: 'exr', ...skyCredit },
  { file: 'starmap_2020_4k.exr', url: `${SVS}a004800/a004851/starmap_2020_4k.exr`, type: 'exr', ...skyCredit },
  // Solar System Scope's Sun map is left out: it is false-colour artwork, not the visible surface.
  sss('8k_mercury.jpg', 'jpg', 'mercury'),
  sss('4k_venus_atmosphere.jpg', 'jpg', 'venus'),
  sss('8k_earth_specular_map.tif', 'tif', 'earth_water'),
  sss('8k_earth_clouds.jpg', 'jpg', 'earth_clouds'), // replaced by the sharper NASA clouds once those are converted
  sss('8k_mars.jpg', 'jpg', 'mars'),
  sss('8k_jupiter.jpg', 'jpg', 'jupiter'),
  sss('8k_saturn.jpg', 'jpg', 'saturn'),
  sss('8k_saturn_ring_alpha.png', 'png', 'saturn_ring'),
  sss('2k_uranus.jpg', 'jpg', 'uranus'),
  sss('2k_neptune.jpg', 'jpg', 'neptune'),
  { file: 'lroc_color_poles_8k.tif', url: `${SVS}a004700/a004720/lroc_color_poles_8k.tif`, type: 'tif', out: 'moon', ...moonCredit },
  { file: 'ldem_16_uint.tif', url: `${SVS}a004700/a004720/ldem_16_uint.tif`, type: 'tif', out: 'moon_height', height: true, ...moonCredit },
  usgs('Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif', 'io', 'Galileo SSI, Voyager'),
  usgs('Europa_Voyager_GalileoSSI_global_mosaic_500m.tif', 'europa', 'Voyager, Galileo SSI'),
  usgs('Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif', 'ganymede', 'Voyager, Galileo SSI'),
  usgs('Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif', 'callisto', 'Voyager, Galileo SSI'),
  // Heights, for hills close by and relief along the day-night line. Turned into height files and slope maps by convert-detail.mjs.
  { file: 'megt90n000eb.img', url: 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img', type: 'raw', bytes: 33177600, source: 'NASA PDS, Mars Global Surveyor MOLA gridded topography, 16 pixels per degree', page: 'https://pds-geosciences.wustl.edu/missions/mgs/megdr.html', licence: 'Public domain (NASA)', mission: 'Mars Global Surveyor' },
  { file: 'ETOPO_2022_v1_60s_N90W180_surface.tif', url: 'https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif', type: 'tif', source: 'NOAA National Centers for Environmental Information, ETOPO 2022 global relief model, 60 arc-seconds, ice surface', page: 'https://www.ncei.noaa.gov/products/etopo-global-relief-model', licence: 'Public domain (NOAA)' },
  { ...usgs('Mercury_Messenger_USGS_DEM_Global_665m_v2.tif', undefined, 'MESSENGER') },
  usgs('Titan_ISS_P19658_Mosaic_Global_4km.tif', 'titan', 'Cassini ISS'),
  {
    file: 'PIA11707.jpg', url: 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia11/pia11707/PIA11707.jpg',
    type: 'jpg', out: 'pluto', source: 'NASA / JHUAPL / SwRI, New Horizons global colour map (PIA11707)',
    page: 'https://science.nasa.gov/photojournal/', licence: 'Public domain (NASA)', mission: 'New Horizons MVIC/LORRI',
    note: 'Black areas in the south were in winter darkness during the 2015 flyby and have never been imaged.',
  },
];
