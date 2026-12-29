import * as THREE from 'three';
import type { Sprig } from './courtPlanting';
import { tone } from './style';
import { outdoorMaterial, type Foliage } from './weather';

// A bent diamond for each blade, leaf or petal. All the Court's plants share
// three draws so the number of blooms doesn't become a draw-call budget.
class Strokes {
  private positions: number[] = [];
  private colours: number[] = [];

  stroke(p: Sprig, angle: number, start: number, rise: number, reach: number, width: number, colour: THREE.Color) {
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const x = p.x, y = p.y + start, z = p.z;
    const mx = x + dx * reach * .42, mz = z + dz * reach * .42;
    const my = y + rise * .76 + reach * .12;
    const left = [mx - dz * width, my, mz + dx * width];
    const right = [mx + dz * width, my, mz - dx * width];
    this.positions.push(x, y, z, ...left, ...right, ...right, ...left, x + dx * reach, y + rise, z + dz * reach);
    for (const k of [.52, .94, .84, .84, .94, 1.18]) this.colours.push(colour.r * k, colour.g * k, colour.b * k);
  }

  mesh(foliage?: Foliage) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    geo.computeVertexNormals();
    const mat = outdoorMaterial(new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: .96,
    }), false, foliage);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.userData.noPick = true;
    return mesh;
  }
}

export function sprigMeshes(plants: Sprig[]) {
  const leaves = new Strokes(), petals = new Strokes(), crops = new Strokes();
  const palette = (hex: string[]) => hex.map(c => new THREE.Color(tone(c)));
  const greens = palette(['#55826d', '#87a457', '#acc36d']);
  const blooms = palette(['#f9edcb', '#f1b445', '#dc7565', '#9c90ca']);
  const heads = palette(['#709b81', '#9ab758', '#627e53']);
  for (const p of plants) {
    const h = p.size;
    if (p.kind === 'crop') {
      const colour = heads[Math.floor(p.tint * heads.length)];
      for (let i = 0; i < 10; i++) {
        crops.stroke(p, p.angle + i * 2.4, 0, h * (.38 + i * .07), h * (.91 - i * .07), h * .29, colour);
      }
      continue;
    }
    const green = greens[Math.floor(p.tint * greens.length)];
    for (let i = 0; i < 5; i++) {
      leaves.stroke(p, p.angle + i * 2.4, 0, h * (.56 + i * .11), h * (.36 - i * .08), h * .08, green);
    }
    if (p.kind !== 'flower') continue;
    const colour = blooms[Math.floor(p.tint * blooms.length)];
    for (let i = 0; i < 5; i++) petals.stroke(p, p.angle + i * 1.257, h * .96, h * .09, h * .26, h * .11, colour);
  }
  return [leaves.mesh('grass'), petals.mesh(), crops.mesh('crop')];
}
