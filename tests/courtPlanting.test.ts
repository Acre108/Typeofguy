import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groundAtTile } from '../shared/ground';
import { courtLayout, SHAPES } from '../shared/rooms';
import { courtPlanting } from '../client/src/render/courtPlanting';
import { shoreDistances, shoreGeometry } from '../client/src/render/pond';

const shape = SHAPES.court;

test('Court planting respects the ground table and keeps crossings clear', () => {
  const plants = courtPlanting(shape, courtLayout().items);
  assert.deepEqual(new Set(plants.map(p => p.kind)), new Set(['crop', 'flower', 'grass', 'rush']));
  for (const plant of plants) {
    const x = Math.floor(plant.x), z = Math.floor(plant.z);
    const g = groundAtTile(shape, x, z);
    assert.ok(g && !g.water);
    assert.equal(plant.y, g.raised ?? 0);
    if (plant.kind === 'crop') assert.equal(g.detail, 'vegetables');
    if (plant.kind === 'flower') assert.ok(g.detail === 'meadow' || g.detail === 'flowers');
    if (plant.kind === 'rush') assert.ok([[1,0], [-1,0], [0,1], [0,-1]].some(([dx,dz]) => {
      const water = groundAtTile(shape, x + dx, z + dz)?.water;
      return water && !water.stones;
    }));
    assert.ok(x !== shape.door.x || z !== shape.door.z);
  }
});

test('placing a chair clears just its own tile without reshuffling the meadow', () => {
  const items = courtLayout().items;
  const before = courtPlanting(shape, items);
  assert.deepEqual(courtPlanting(shape, [...items].reverse()), before);
  const flower = before.find(p => p.kind === 'flower' && groundAtTile(shape, Math.floor(p.x), Math.floor(p.z))?.grows)!;
  const x = Math.floor(flower.x), z = Math.floor(flower.z);
  const after = courtPlanting(shape, [...items, { uid: 'extra', def: 'cafe-chair', x, z, rot: 0 }]);
  assert.ok(after.length < before.length);
  assert.deepEqual(after, before.filter(p => Math.floor(p.x) !== x || Math.floor(p.z) !== z));
});

test('a pond deepens away from its rounded banks, including under stepping stones', () => {
  const pond = { ...shape, width: 5, depth: 5, ground: Array(5).fill('wwoww') };
  const geometry = shoreGeometry(pond);
  const { data, width, height } = shoreDistances(pond, geometry);
  const sample = (x: number, z: number) => data[Math.floor(height * z) * width + Math.floor(width * x)];
  for (const [x,z] of [[.03,.5], [.96,.5], [.5,.03], [.5,.96]]) {
    assert.ok(sample(x,z) < sample(.18,.5));
  }
  assert.ok(sample(.18,.5) < sample(.5,.5));
  geometry.dispose();
});
