/** Layout of public/baked/rifle.bin, shared by the bake and the loader. */
export const RIFLE_MAGIC = 0x52464c31;
/** Surface finish, stored per vertex, so that one shader serves every hard part. */
export const FINISH = { blued: 0, steel: 1, brass: 2, scope: 3, rubber: 4, horn: 5, wood: 6, /** French grey: case-hardened steel with the colours polished back */ grey: 7 } as const;
export interface RiflePart { name: string; group: 'body' | 'bolt' | 'magazine' | 'trigger'; wood: boolean; verts: number; index: number }
