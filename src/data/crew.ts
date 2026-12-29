/** A figure for the pilot's seat. Any rigged one will do: see scripts/crew.mjs. */
export interface Pilot { id: string; name: string; file: string; by: string; page: string; licence: string; /** What was changed, for the credits. */ note: string }
export const PILOTS: readonly Pilot[] = [
  { id: 'classic', name: 'White suit', file: '/crew/pilot.glb', by: 'Javi_DaviYT', page: 'https://sketchfab.com/3d-models/astronaut-287589e324b942b8be57dbd6c539b2ab', licence: 'CC BY 4.0', note: 'Backpack left off, animations removed, textures made smaller, movement made for this game.' },
  { id: 'jungle-jim', name: 'White and orange suit', file: '/crew/jungle-jim.glb', by: 'Jungle Jim', page: 'https://sketchfab.com/3d-models/astronaut-by-jungle-jim-c775a977606a4e4e990afe783c6bc845', licence: 'CC BY 4.0', note: 'Skeleton added, arms and legs made longer, backpack left off, movement made for this game.' },
];
export const pilot = (id: string): Pilot => PILOTS.find((p) => p.id === id) ?? PILOTS[0];
/** Parts that would not fit between back and seat. */
export const WITHOUT = /bagpack|backpack/i;
