import * as THREE from 'three';
import { groundAtTile } from '../../../shared/ground';
import type { RoomShape } from '../../../shared/types';
import { materialFor } from './models';
import { outdoorMaterial } from './weather';

/** Two flat, rounded stones on each stepping-stone tile (water marked `stones` in
 *  shared/ground.ts), laid in a slight zigzag so a row of them reads as a crossing. They
 *  take the outdoor wet and snow like any other low surface. */
export function steppingStones(shape: RoomShape) {
  const geo = new THREE.CylinderGeometry(0.5, 0.54, 1, 14);
  const mats = ['#cfc6b8', '#bdb3a4', '#d9d1c4'].map((c) => outdoorMaterial(materialFor({ c, role: 'hard' })));
  const g = new THREE.Group();
  for (let z = 0; z < shape.depth; z++) for (let x = 0; x < shape.width; x++) {
    if (!groundAtTile(shape, x, z)?.water?.stones) continue;
    for (let i = 0; i < 2; i++) {
      // A fixed scatter per tile, so the stones are the same from every view and visit.
      const h = Math.abs(Math.sin(x * 91.7 + z * 37.3 + i * 13.1) * 43758.5453) % 1;
      const stone = new THREE.Mesh(geo, mats[Math.floor(h * mats.length)]);
      const r = 0.36 + h * 0.06;
      stone.scale.set(r, 0.07, r * (0.85 + h * 0.2));
      stone.position.set(x + 0.3 + i * 0.42 + (h - 0.5) * 0.08, 0.035, z + 0.5 + (i ? -0.12 : 0.12) + (h - 0.5) * 0.1);
      stone.rotation.y = h * 6;
      stone.castShadow = true; stone.receiveShadow = true;
      g.add(stone);
    }
  }
  g.traverse((o) => { o.userData.noPick = true; });
  return g;
}
