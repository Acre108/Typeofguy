import { FURNITURE } from '../../../shared/catalogue';
import { groundAtTile } from '../../../shared/ground';
import { cells } from '../../../shared/placement';
import { doorways } from '../../../shared/rooms';
import type { PlacedItem, RoomShape } from '../../../shared/types';

export function randomStream(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export interface Sprig {
  x: number; y: number; z: number;
  kind: 'grass' | 'flower' | 'crop' | 'rush';
  size: number;
  tint: number;
  angle: number;
}

/** All positions are local to the Court, even when seen from a rotated balcony. */
export function courtPlanting(shape: RoomShape, items: readonly PlacedItem[]) {
  const reserved = new Set<number>();
  for (const item of items) {
    const def = FURNITURE[item.def];
    if (!def || item.parent) continue;
    for (const [x, z] of cells(def, item.x, item.z, item.rot)) reserved.add(z * shape.width + x);
  }
  for (const { x, z } of doorways(shape)) {
    reserved.add(z * shape.width + x);
  }
  const plants: Sprig[] = [];
  for (let z = 0; z < shape.depth; z++) for (let x = 0; x < shape.width; x++) {
    const ground = groundAtTile(shape, x, z);
    if (!ground || reserved.has(z * shape.width + x)) continue;
    const random = randomStream(Math.imul(x + 19, 73856093) ^ Math.imul(z + 73, 19349663));
    const add = (kind: Sprig['kind'], u: number, v: number, size: number, tint = random()) =>
      plants.push({ x: x + u, y: ground.raised ?? 0, z: z + v, kind, size, tint, angle: random() * Math.PI * 2 });
    if (ground.detail === 'vegetables') {
      for (const u of [.25, .75]) for (const v of [.25, .75]) {
        add('crop', u + random() * .06 - .03, v, .17 + random() * .05, (x % 3) / 3);
      }
    } else if (ground.detail === 'flowers' || ground.detail === 'meadow') {
      // Group colours in drifts. Leave some meadow clear between the flowers.
      const bed = ground.detail === 'flowers';
      const tint = .5 + .48 * Math.sin(x * 1.37 + z * .83);
      const count = bed ? 12 : 3 + Math.floor(random() * 8);
      for (let i = 0; i < count; i++) {
        const bloom = random() < (bed ? .7 : .36);
        add(bloom ? 'flower' : 'grass', .15 + .7 * random(), .15 + .7 * random(),
          (bed ? .16 : .09) + random() * .13, random() < .8 ? tint : random());
      }
    } else if (ground.grows || ground.detail === 'gravel') {
      const shore = [[1,0], [-1,0], [0,1], [0,-1]].find(([dx,dz]) => {
        const water = groundAtTile(shape, x + dx, z + dz)?.water;
        return water && !water.stones;
      });
      if (shore && random() < .7) {
        const [dx, dz] = shore;
        for (let i = 0; i < 6; i++) {
          const offset = random() * .6 - .3;
          add('rush', .5 + .38 * dx + offset * dz, .5 + .38 * dz + offset * dx, .16 + .19 * random());
        }
      } else if (ground.grows && random() < .42) {
        const u = .22 + random() * .56, v = .22 + random() * .56;
        for (let i = 0; i < 3; i++) add('grass', u + .12 * random(), v + .12 * random(), .045 + random() * .06);
      }
    }
  }
  return plants;
}
