/** A nozzle: x, y, z of its mouth and its radius, in the model's own units. */
export type Nozzle = [number, number, number, number];
export interface Craft {
  id: string; name: string; /** Under /public. */ file: string;
  by: string; page: string; licence: string; /** `page` is empty while it is not known where the model came from. */
  /** The nose points along +z in the file, so it has to be turned about. */ about?: boolean;
  /** Seconds into its animation at which the model stands assembled. */ pose?: number;
  nozzles: Nozzle[];
  /** Mouth of the gun on the right, metres in the ship's axes; the other is its mirror image. */ gun: [number, number, number];
  /** Colour of the exhaust. */ flame?: [number, number, number];
}
/** The first is flown until another is picked. */
export const CRAFT: readonly Craft[] = [
  { id: 'cl505', name: 'CL505', file: '/ships/cl505.glb', by: 'Jungle Jim', page: 'https://sketchfab.com/3d-models/spaceship-cl505-by-jungle-jim-64a7450b7f6e42b98579978ec9e3211f', licence: 'CC BY 4.0', nozzles: [[0.48, 0.6, 1.49, 0.1], [-0.48, 0.6, 1.49, 0.1], [0.165, 0.79, 1.87, 0.05], [-0.165, 0.79, 1.87, 0.05], [0.835, 0.575, 1.79, 0.035], [-0.835, 0.575, 1.79, 0.035]], gun: [2.45, -0.27, 1.5], flame: [1, 0.36, 0.16] },
  { id: 'airfighter', name: 'Airfighter', file: '/ships/airfighter.glb', by: 'Jungle Jim', page: 'https://sketchfab.com/3d-models/futuristic-airfighter-cgpt-14-465f02d3fbb94410bf51a92c5514cd31', licence: 'CC BY 4.0', about: true, nozzles: [[6.35, 0.02, -5.5, 0.48], [-6.35, 0.02, -5.5, 0.48], [0, 0.4, -6.0, 0.38]], gun: [1.28, -0.58, 0.92], flame: [1, 0.42, 0.2] },
  { id: 'sparrow', name: 'Star Sparrow', file: '/ships/sparrow.glb', by: 'Ebal Studios', page: 'https://sketchfab.com/3d-models/star-sparrow-modular-spaceship-28806b168f8043bbb5c1c922f98452c9', licence: 'Sketchfab Standard', about: true, pose: 6.4, nozzles: [[2.17, -0.04, -13.46, 0.27], [-2.17, -0.04, -13.46, 0.27], [0.19, -0.15, -14.95, 0.13], [-0.19, -0.15, -14.95, 0.13]], gun: [2.04, -0.28, 1.12], flame: [0.22, 0.5, 1] },
  { id: 'heron', name: 'Heron', file: '/ships/heron.glb', by: 'a maker not recorded yet', page: '', licence: 'licence to be checked', about: true, nozzles: [[2.49, 2.55, -5.08, 0.33], [-2.49, 2.55, -5.08, 0.33], [2.49, 1.83, -5.08, 0.33], [-2.49, 1.83, -5.08, 0.33]], gun: [0.74, -0.28, -1.67], flame: [0.3, 0.6, 1] },
];
export const craft = (id: string): Craft => CRAFT.find((c) => c.id === id) ?? CRAFT[0];
