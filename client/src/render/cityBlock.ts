// The city's blocks (shared/blockMap.ts), drawn round a room that stands on them: a flat's balcony,
// the Court, the Roof Terrace, or the whole map for looking round it. It only builds; the
// backdrop (backdrop.ts) lights it, blurs it, draws the Court's own contents and puts people and
// trams on its streets.

import * as THREE from 'three';
import {
  BACKDROP_GROUND_HALF, floorOf, buildingSeed, buildingTint, placeBackdrop, STARTER_PLACE, BACKDROPS, BALCONY_DRESSING_REACH, type Address,
  type BackdropDef, type NeighbourBalcony,
} from '../../../shared/backdrops';
import {
  dressingCentre, mapBuilding, balconyOn, BLOCK_BAYS, BLOCK_STOREYS, BLOCK_STREETS, blocksBetween, courtSpot, fromMap, onMap, roofTerraceAt, SIDE_STREET,
  spotBox, TRAM_STREET, upperBox, WING_DEPTH, YARD, type BlockBox, type BlockSpot,
} from '../../../shared/blockMap';
import { COURT_ID, SHAPES, WALL_ROW_HEIGHT } from '../../../shared/rooms';
import { rooftopLayout, rooftopShape } from '../../../shared/rooftop';
import { balconyShape, windowsSeenFrom } from '../../../shared/balcony';
import { homeDesign, HOUSES } from '../../../shared/houses';
import { windowPane } from '../../../shared/windows';
import { GROUND, type GroundKind } from '../../../shared/ground';
import { buildFurniture } from './models';
import { FURNITURE } from '../../../shared/catalogue';
import { footprintCentre } from '../../../shared/placement';
import {
  S, BW, FZ, FACE_PLATE, BLOCK_FACE, PODIUM_TOP, RAIL_OUT, UP, type CutSide, rng, type UV, boxGeo, Kit, plain, leafy, groundMat, litGlass, lampHead,
  facadeMat, type Cut, Cutaway,
} from './backdropKit';

/** What a neighbour might have out on a balcony that the server doesn't send: a seeded few. */
const BALCONY_DOODADS = ['potted-fern', 'monstera', 'wicker-chair', 'potting-bench', 'succulent', 'watering-can', 'lemon-tree', 'box-bush', 'hydrangea', 'balcony-parasol'];

/** The room the city is drawn round, or the whole of it. */
export type CityRoom = 'balcony' | 'court' | 'roof' | 'whole';

/** A strip of street in front of the room that people or vehicles pass along, in its frame. */
export interface LifeBand { z0: number; z1: number; x0: number; x1: number; use: string; ground: GroundKind }

/** The city round a room: its scenery in the room's frame and which groups drop, the Court's
 *  frame where the Court is seen from above, and what passes by in front. */
export interface CityScenery {
  yard: THREE.Group;
  cuts: Cut[];
  courtFrame: THREE.Matrix4 | null;
  life: { def: BackdropDef; bands: LifeBand[]; address: Address } | null;
}

/** The city round a room that's a spot on the block map (shared/blockMap.ts,
 *  docs/plan-place-maps.md §11), `size` wide, deep and high: both rows of blocks round it, the tram
 *  street between them, the quay and the harbour, the side streets and the inland street.
 *
 *  The map is built in its own frame, then turned and moved so the spot is where the room
 *  is. What stands in the way drops by side, as on a town's map (Cutaway in backdropKit.ts). */
export function buildCityBlock(size: { width: number; depth: number; height: number }, def: BackdropDef, address: Address, spot: BlockSpot, kind: CityRoom, neighbours: NeighbourBalcony[]): CityScenery {
  // One city: every building is drawn from the same seeds, by its number on the map, whichever
  // place the room is in, so a wing looks the same from both sides of the street.
  const a: Address = { ...address, place: STARTER_PLACE, building: mapBuilding(address) ?? address.building };
  // The whole block, for looking round it, reaches further.
  const G = BACKDROP_GROUND_HALF, R = kind === 'whole' ? 240 : G + 20, DETAIL = 60;
  const turnAngle = [0, Math.PI / 2, Math.PI, -Math.PI / 2][spot.turn];
  // A point on the map in the room's frame. A spot's corner is where the outside face of its
  // wall is (FZ in the room): a balcony's on its wing's face, the Court's on both its walls'.
  // The Roof Terrace's corner is the room's own, at the back of the roof. The whole block is
  // drawn where it is on the map.
  const ox = kind === 'court' ? FZ : 0, oz = kind === 'roof' || kind === 'whole' ? 0 : kind === 'balcony' ? BLOCK_FACE : FZ;
  const toRoom = (x: number, z: number): [number, number] => { const [rx, rz] = fromMap(spot, x, z); return [rx + ox, rz + oz]; };
  /** A box in the room's frame, on the map. */
  const inRoom = (x0: number, z0: number, x1: number, z1: number) => spotBox(spot, x0 - ox, z0 - oz, x1 - ox, z1 - oz);
  const yard = new THREE.Group();
  yard.rotation.y = turnAngle;
  yard.position.set(-spot.x, -spot.y, -spot.z).applyAxisAngle(UP, turnAngle).add(new THREE.Vector3(ox, 0, oz));
  // Where what stands in front drops to: just under a balcony's floor, the roof under the
  // terrace, the ground round the Court.
  const pivot = kind === 'court' ? 0 : kind === 'roof' ? spot.y - 0.02 : spot.y + PODIUM_TOP;
  const room = { x0: kind === 'court' ? FZ - 0.05 : -0.4, x1: size.width + 0.4, z0: oz - 0.05, z1: size.depth + 0.35 };
  const overlaps = (p: BlockBox, q: BlockBox, m: number) => p.x1 > q.x0 - m && p.x0 < q.x1 + m && p.z1 > q.z0 - m && p.z0 < q.z1 + m;
  /** A long strip less the part of it within `m` of a box: what's left at either end. */
  const outside = (p: BlockBox, q: BlockBox, m: number): BlockBox[] => {
    if (!overlaps(p, q, m)) return [p];
    const alongX = p.x1 - p.x0 >= p.z1 - p.z0;
    const parts = alongX ? [{ ...p, x1: q.x0 - m }, { ...p, x0: q.x1 + m }] : [{ ...p, z1: q.z0 - m }, { ...p, z0: q.z1 + m }];
    return parts.filter((r) => r.x1 - r.x0 > 0.05 && r.z1 - r.z0 > 0.05);
  };
  // The look is the place's own row, so each building is the same colour front and back.
  const look = placeBackdrop(a.place);
  const [cx, cz] = dressingCentre(spot, size.width);
  const nearby = (x0: number, z0: number, x1: number, z1: number) => x1 > cx - R && x0 < cx + R && z1 > cz - R && z0 < cz + R;
  const close = (x0: number, z0: number, x1: number, z1: number) => x1 > cx - DETAIL && x0 < cx + DETAIL && z1 > cz - DETAIL && z0 < cz + DETAIL;
  const ground = new Kit();
  // From a street flat's balcony, the building across the street drops right to the ground when
  // its side faces the camera, so the street in front is clear; everything else on that side
  // drops with it. Elsewhere what drops goes to just under the room's floor (`pivot`).
  const acrossDrops = kind === 'balcony' && (a.side ?? 'street') === 'street';
  const pivotOf = (side: CutSide | null) => (acrossDrops && side === 's' ? 0 : pivot);
  /** How far past the room's front the building across the street can start: past the widest
   *  street and a wing, so the next block's yard and beyond keep to the sight line. */
  const ACROSS = 40;
  // The wing behind ends on the room's wall line, give or take rounding: `edge` counts it as behind.
  const cutaway = new Cutaway({ toRoom, room, floor: spot.y, edge: 0.15, pivotOf, whole: kind === 'whole' });
  /** Which side of the room a piece stands on, if it has to drop when the camera's that side.
   *  A `building` across the street always does, from a street balcony. */
  const cutFor = (b: BlockBox, top: number, building = false): CutSide | null => {
    if (building && acrossDrops && top > 0.05) {
      const { lo } = cutaway.corners(b);
      if (lo.z >= room.z1 - 0.15 && lo.z - room.z1 < ACROSS) return 's';
    }
    return cutaway.side(b, top);
  };
  /** A piece of the scenery, cut by its own place and height, or with what it hangs off
   *  (`withSide`). See Cutaway.piece for `onTop`. */
  const piece = (b: BlockBox, top: number, withSide?: CutSide | null, building = false, onTop = false) => {
    const p = cutaway.piece(b, top, { side: withSide !== undefined ? withSide : cutFor(b, top, building), onTop });
    // A model below where its side drops to stays up, with what's under the cut.
    return { ...p, object: (obj: THREE.Object3D) => (onTop || obj.position.y >= pivotOf(p.side) ? p : cutaway.piece(b, top, { side: null })).object(obj) };
  };
  const sectionCap = (b: BlockBox, side: CutSide | null) => cutaway.sectionCap(b, side);

  const flat = { w: 2, h: 2, ox: 0, oy: 0 };
  const fk = look.facade.kind, trim = look.facade.trim;
  const slab = plain('#cbc3b8', 0.85), metal = plain('#5f6b66', 0.5, 0.4), cap = plain('#e9e1d2', 0.8), ledge = plain(trim, 0.8);
  const roofMat = plain('#8d8781', 0.9), kerb = plain('#c9c2b6', 0.8), rail = plain('#7d7a76', 0.4, 0.6);
  const H = BLOCK_STOREYS * S;
  const tintOf = (b: number) => buildingTint(look, a.place, b >= 0 ? b : 5000 - b);
  const doorOf = (b: number) => look.facade.doors[buildingSeed(a.place, (b >= 0 ? b : 5000 - b) * 5 + 1) % look.facade.doors.length];
  const awnings = ['#b8483e', '#2f6f5e', '#d9a441', '#3e5c8a'];

  // ---- the ground: paving everywhere, the streets, the quay and the harbour.
  const T = BLOCK_STREETS.tram, Q = BLOCK_STREETS.quay, I = BLOCK_STREETS.inland;
  const X0 = cx - R, X1 = cx + R;
  ground.box(groundMat('p'), X0, -1.2, cz - R, X1, -0.01, Q.z1, flat);
  ground.box(groundMat('w'), X0, -1.6, Q.z1, X1, -0.85, cz + R + G, flat);
  ground.box(plain(trim, 0.9), X0, -0.85, Q.z1 - 0.18, X1, 0.12, Q.z1 + 0.02);
  ground.box(groundMat('p'), X0, -1, Q.z0, X1, 0.12, Q.z1 - 0.18, flat);
  /** A street along x: a pavement each side of its road, kerbs, and the road's z range. */
  const streetX = (z0: number, z1: number, pave0: number, pave1: number) => {
    ground.box(groundMat('p'), X0, -1, z0, X1, 0.12, z0 + pave0, flat);
    ground.box(groundMat('c'), X0, -1, z0 + pave0, X1, 0.004, z1 - pave1, flat);
    ground.box(groundMat('p'), X0, -1, z1 - pave1, X1, 0.12, z1, flat);
    for (const z of [z0 + pave0, z1 - pave1]) ground.box(kerb, X0, -0.2, z - 0.1, X1, 0.14, z + 0.1);
  };
  streetX(T.z0, T.z1, TRAM_STREET.far, TRAM_STREET.pavement);
  // The tram's rails down the middle of its road.
  const mid = (BLOCK_STREETS.tramRoad.z0 + BLOCK_STREETS.tramRoad.z1) / 2;
  for (const z of [mid - 0.72, mid + 0.72]) ground.box(rail, X0, 0.004, z - 0.05, X1, 0.03, z + 0.05);
  streetX(I.z0, I.z1, 3, 3);

  // ---- the blocks: both rows, a side street between each pair along a row.
  const lamp = (lx: number, lz: number) => {
    const p = piece({ x0: lx - 0.2, x1: lx + 0.2, z0: lz - 0.2, z1: lz + 0.2 }, 3.4);
    p.box(plain('#3f4a48', 0.5, 0.4), lx - 0.05, 0.12, lz - 0.05, lx + 0.05, 3.1, lz + 0.05);
    p.add(lampHead(), boxGeo(lx - 0.16, 3.1, lz - 0.16, lx + 0.16, 3.42, lz + 0.16));
  };
  for (let x = Math.ceil(X0 / 12) * 12; x < X1; x += 12) {
    lamp(x, T.z1 - 0.7); lamp(x + 6, T.z0 + 0.7); lamp(x, Q.z0 + 0.8);
  }
  const blocks = blocksBetween(X0, X1);
  // The neighbours' balconies: the flats' windows either side of each door, by face, and
  // the things on them.
  const seen = { street: windowsSeenFrom(homeDesign(HOUSES.flat, 'street').shape), back: windowsSeenFrom(homeDesign(HOUSES.flat, 'back').shape) };
  const glass = plain('#4a5a66', 0.25, 0.1), BALCONY_WALL = balconyShape.wallRows * WALL_ROW_HEIGHT;
  const DOODADS = kind === 'whole' ? 70 : BALCONY_DRESSING_REACH;
  const doodads = (building: number, side: 'street' | 'back', bay: number, floor: number) => {
    const r = rng(buildingSeed(a.place, 70000 + building * 401 + bay * 37 + floor * 7 + (side === 'back' ? 3 : 0)));
    const du = balconyShape.door.u, taken = new Set([`${du},0`, `${du},1`]), out: { uid: string; def: string; x: number; z: number; rot: 0 | 1 | 2 | 3; parent?: string }[] = [];
    const n = Math.floor(r() * 4);
    for (let i = 0; i < n * 3 && out.length < n; i++) {
      const def = BALCONY_DOODADS[Math.floor(r() * BALCONY_DOODADS.length)], fd = FURNITURE[def];
      if (!fd || out.some((o) => o.def === def) || (def === 'balcony-parasol' && r() < 0.6)) continue;
      // Out on the balcony, clear of the wall and the way in from the door.
      const [sw, sd] = fd.size, x = Math.floor(r() * (balconyShape.width - sw + 1)), z = 1 + Math.floor(r() * (balconyShape.depth - sd));
      const tiles = Array.from({ length: sw * sd }, (_, k) => `${x + (k % sw)},${z + Math.floor(k / sw)}`);
      if (tiles.some((t) => taken.has(t))) continue;
      tiles.forEach((t) => taken.add(t));
      out.push({ uid: `d${i}`, def, x, z, rot: 0 });
    }
    return out;
  };
  // Where the roof terraces are, so the roofs' parapets and chimneys keep clear of them. Every
  // block has one on its south wing, but a room shows only its own building's: the rest are
  // for walking round the whole block.
  const terraces = blocks.filter((b) => b.homes && (kind === 'whole' || b.wings[2].building === a.building)).map((b) => {
    const spot = roofTerraceAt(b.index);
    return { b, spot, box: spotBox(spot, -0.5, -3.6, rooftopShape.width + 0.5, rooftopShape.depth + 0.5) };
  });
  for (const b of blocks) {
    const yardBox = b.yard;
    // The side street east of the block, from the inland street to the quay.
    const east = b.wings[0].x1, rowZ0 = b.wings[0].z0, rowZ1 = b.wings[2].z1;
    ground.box(groundMat('p'), east, -1, rowZ0, east + 3, 0.12, rowZ1, flat);
    ground.box(groundMat('c'), east + 3, -1, rowZ0, east + SIDE_STREET - 3, 0.004, rowZ1, flat);
    ground.box(groundMat('p'), east + SIDE_STREET - 3, -1, rowZ0, east + SIDE_STREET, 0.12, rowZ1, flat);
    for (const x of [east + 3, east + SIDE_STREET - 3]) ground.box(kerb, x - 0.1, -0.2, rowZ0, x + 0.1, 0.14, rowZ1);
    for (let z = rowZ0 + 6; z < rowZ1; z += 12) { lamp(east + 0.7, z); lamp(east + SIDE_STREET - 0.7, z + 6); }
    // The yard: a lawn with a path across and trees round it. Block 0's is the Court, which fills
    // it wall to wall (the room itself, or drawn by courtBelow from above); lawn shows only in
    // the strips between its hedge and the east and south wings.
    if (b.index === 0) {
      const cs = courtSpot(), courtShape = SHAPES[COURT_ID];
      const cx1 = cs.x - FZ + courtShape.width, cz1 = cs.z - FZ + courtShape.depth;
      if (cx1 < yardBox.x1) ground.box(groundMat('g'), cx1, -0.6, yardBox.z0, yardBox.x1, -0.004, yardBox.z1, flat);
      if (cz1 < yardBox.z1) ground.box(groundMat('g'), yardBox.x0, -0.6, cz1, cx1, -0.004, yardBox.z1, flat);
    } else if (nearby(yardBox.x0, yardBox.z0, yardBox.x1, yardBox.z1)) {
      ground.box(groundMat('g'), yardBox.x0, -0.6, yardBox.z0, yardBox.x1, 0.004, yardBox.z1, flat);
      const pz = (yardBox.z0 + yardBox.z1) / 2;
      ground.box(groundMat('p'), yardBox.x0, -0.5, pz - 1.2, yardBox.x1, 0.01, pz + 1.2, flat);
      const r = rng(buildingSeed(a.place, 7000 + b.index * 13));
      for (let k = 0; k < 5; k++) {
        const tx = yardBox.x0 + 4 + r() * (YARD - 8), tz = yardBox.z0 + 4 + r() * (YARD - 8), h = 3.6 + r() * 0.9;
        if (Math.abs(tz - pz) < 2.4) continue;
        const t = piece({ x0: tx - 1.6, x1: tx + 1.6, z0: tz - 1.6, z1: tz + 1.6 }, h * 0.72 + 1.6);
        t.box(plain('#7a5b44', 0.9), tx - 0.14, 0, tz - 0.14, tx + 0.14, h * 0.55, tz + 0.14);
        const crown = new THREE.IcosahedronGeometry(1.3 + r() * 0.4, 1); crown.scale(1, 1.1, 1); crown.translate(tx, h * 0.72, tz);
        t.add(leafy(['#5e8a4c', '#6f9a58', '#7da35d'][k % 3]), crown, true);
      }
    }
    for (const w of b.wings) {
      if (!nearby(w.x0, w.z0, w.x1, w.z1)) continue;
      const alongX = w.wing === 'n' || w.wing === 's';
      const up = upperBox(w);
      const tint = tintOf(w.building), door = doorOf(w.building);
      const windows = facadeMat(fk, 'window', tint, trim), blank = facadeMat(fk, 'blank', tint, trim);
      const doors = facadeMat(fk, 'door', tint, trim, door, door), shops = facadeMat(fk, 'shop', tint, trim, door, door);
      // Which of its faces look onto the tram street: their ground floors are shops.
      const tramFace = b.row === 'quay' ? (w.wing === 'n' ? 'street' : null) : (w.wing === 's' ? 'street' : null);
      // The wing in lengths of a bay or so, so each drops on its own side of the room.
      const [l0, l1] = alongX ? [w.x0, w.x1] : [w.z0, w.z1];
      const n = Math.max(1, Math.round((l1 - l0) / BW));
      for (let k = 0; k < n; k++) {
        const s0 = l0 + ((l1 - l0) * k) / n, s1 = l0 + ((l1 - l0) * (k + 1)) / n;
        const seg = (bx: BlockBox): BlockBox => (alongX ? { ...bx, x0: s0, x1: s1 } : { ...bx, z0: s0, z1: s1 });
        const foot = seg(w), top = seg(up);
        // The ground floor, the full footprint, with doors or shopfronts on its faces.
        const g = piece(foot, S, undefined, true);
        g.box(blank, foot.x0, 0, foot.z0, foot.x1, S - 0.45, foot.z1);
        g.box(roofMat, foot.x0, S - 0.45, foot.z0, foot.x1, S - 0.4, foot.z1);
        const faceUV = (s: number): UV => ({ w: BW, h: S, ox: s, oy: 0 });
        if (alongX) {
          g.box(tramFace && w.wing === 'n' ? shops : doors, foot.x0, 0, foot.z0 - 0.05, foot.x1, S - 0.6, foot.z0, faceUV(foot.x0));
          g.box(tramFace && w.wing === 's' ? shops : doors, foot.x0, 0, foot.z1, foot.x1, S - 0.6, foot.z1 + 0.05, faceUV(foot.x0));
          for (const z of [foot.z0, foot.z1]) g.box(ledge, foot.x0, S - 0.57, z - 0.06, foot.x1, S - 0.45, z + 0.06);
        } else {
          g.box(doors, foot.x0 - 0.05, 0, foot.z0, foot.x0, S - 0.6, foot.z1, faceUV(0));
          g.box(doors, foot.x1, 0, foot.z0, foot.x1 + 0.05, S - 0.6, foot.z1, faceUV(0));
          for (const x of [foot.x0, foot.x1]) g.box(ledge, x - 0.06, S - 0.57, foot.z0, x + 0.06, S - 0.45, foot.z1);
        }
        // An awning over each shopfront along the tram street.
        if (tramFace) {
          const z = w.wing === 'n' ? foot.z0 : foot.z1, out = w.wing === 'n' ? -1 : 1;
          const awn = new THREE.BoxGeometry(s1 - s0 - 1.2, 0.06, 1.3);
          awn.rotateX(out * 0.35);
          awn.translate((s0 + s1) / 2, S - 0.95, z + out * 0.6);
          g.add(plain(awnings[Math.abs(w.building * 3 + k) % awnings.length], 0.9), awn);
        }
        // The storeys above, set back behind the balconies, and a flat roof behind a parapet.
        // The long faces are plain: every flat's door and windows are drawn at its balcony, so
        // they keep the room's own cadence. The ends have windows all the way up.
        // The roof's surface is just under H, where the Roof Terrace's floor is.
        const u = piece(top, H - 0.02, undefined, true), Hw = H - 0.12;
        u.box(blank, top.x0, S - 0.4, top.z0, top.x1, Hw, top.z1);
        const cellUV = (o: number): UV => ({ w: BW / 2, h: S, ox: o, oy: 0 });
        if (alongX) {
          u.box(blank, top.x0, S - 0.4, top.z0 - FACE_PLATE, top.x1, Hw, top.z0, cellUV(top.x0));
          u.box(blank, top.x0, S - 0.4, top.z1, top.x1, Hw, top.z1 + FACE_PLATE, cellUV(top.x0));
          if (k === 0) u.box(windows, top.x0 - 0.05, S - 0.4, top.z0, top.x0, Hw, top.z1, cellUV(0));
          if (k === n - 1) u.box(windows, top.x1, S - 0.4, top.z0, top.x1 + 0.05, Hw, top.z1, cellUV(0));
        } else {
          u.box(blank, top.x0 - FACE_PLATE, S - 0.4, top.z0, top.x0, Hw, top.z1, cellUV(0));
          u.box(blank, top.x1, S - 0.4, top.z0, top.x1 + FACE_PLATE, Hw, top.z1, cellUV(0));
        }
        u.add(roofMat, boxGeo(top.x0 - 0.05, Hw, top.z0 - 0.05, top.x1 + 0.05, H - 0.02, top.z1 + 0.05), true);
        // A parapet along each long edge, each its own piece, so it drops on its own; on the
        // terrace's roof it stops short of the terrace, whose railing takes its place.
        const strips: BlockBox[] = alongX
          ? [{ ...top, z1: top.z0 + 0.25 }, { ...top, z0: top.z1 - 0.25 }]
          : [{ ...top, x1: top.x0 + 0.25 }, { ...top, x0: top.x1 - 0.25 }];
        for (const strip of strips) for (const part of terraces.reduce((parts, t) => parts.flatMap((q) => outside(q, t.box, 0.7)), [strip])) {
          const pp = piece(part, H + 0.6, undefined, true);
          pp.add(ledge, boxGeo(part.x0, Hw, part.z0, part.x1, H + 0.6, part.z1), true);
        }
        // Now and then a chimney stack on the roof, clear of the terrace.
        const rr = rng(buildingSeed(a.place, 8000 + w.building * 31 + k));
        if (rr() < 0.45) {
          const along = 0.25 + rr() * 0.5, across = 0.25 + rr() * 0.5;
          const sx = top.x0 + (alongX ? along : across) * (top.x1 - top.x0), sz = top.z0 + (alongX ? across : along) * (top.z1 - top.z0);
          const box = { x0: sx - 0.6, x1: sx + 0.6, z0: sz - 0.5, z1: sz + 0.5 };
          if (!terraces.some((t) => overlaps(box, t.box, 0.5))) {
            const c = piece(box, H + 2.4, undefined, true);
            c.box(blank, sx - 0.5, Hw, sz - 0.4, sx + 0.5, H + 1.9, sz + 0.4);
            c.box(ledge, sx - 0.58, H + 1.9, sz - 0.48, sx + 0.58, H + 2.02, sz + 0.48);
            for (const dx of [-0.25, 0.05, 0.3]) { const pot = new THREE.CylinderGeometry(0.09, 0.11, 0.36, 7); pot.translate(sx + dx, H + 2.2, sz); c.add(plain('#b8674a', 0.8), pot, true); }
          }
        }
        if (g.cut) sectionCap(foot, g.side);
        else if (u.cut) sectionCap(top, u.side);
      }
      // The balconies on both faces, a floor at a time, each with its flat's door and windows.
      // On your own face, above your floor, only the door and windows: a balcony would hang
      // over the room. Near ones get their railings' posts; far ones a panel.
      for (const side of ['street', 'back'] as const) for (let bay = 0; bay < BLOCK_BAYS; bay++) for (let floor = 1; floor < BLOCK_STOREYS; floor++) {
        const mineFace = kind === 'balcony' && w.building === a.building && side === (a.side ?? 'street');
        if (mineFace && floor === floorOf(a) && bay === a.bay) continue;
        const wallOnly = mineFace && floor > floorOf(a);
        const bs = balconyOn(w, side, bay, floor);
        const W = balconyShape.width, D = balconyShape.depth + RAIL_OUT, y = bs.y;
        // In the balcony's own frame, as its room is: the building's face at BLOCK_FACE.
        const F = BLOCK_FACE;
        const at = (x0: number, z0: number, x1: number, z1: number) => spotBox(bs, x0, z0 - F, x1, z1 - F);
        const area = at(-0.3, F, W + 0.3, D);
        if (!nearby(area.x0, area.z0, area.x1, area.z1)) continue;
        // It drops with the stretch of wing behind it, so no railing is left hanging in the air;
        // where that stands, by its own height.
        const behind = alongX ? { ...up, x0: area.x0, x1: area.x1 } : { ...up, z0: area.z0, z1: area.z1 };
        const p = piece(area, y + 0.9, cutFor(behind, H, true) ?? cutFor(area, y + 0.9));
        const bx = (m: THREE.Material, r: BlockBox, y0: number, y1: number, uv?: UV) => p.box(m, r.x0, y0, r.z0, r.x1, y1, r.z1, uv);
        if (floor > 1 && !wallOnly) bx(slab, at(-0.3, F, W + 0.3, D), y - 0.2, y);
        const near = close(area.x0, area.z0, area.x1, area.z1);
        // Its wall as the room's is: the glazed door out and the flat's own windows either side
        // of it, where the room has them, on the facade's plain face (0.05 proud of the wing).
        // Some lit after dark, by seed. Close to, with frames, bars and sills.
        {
          const Fw = F + FACE_PLATE, lit = rng(buildingSeed(a.place, 60000 + w.building * 401 + bay * 37 + floor * 7 + (side === 'back' ? 3 : 0)));
          const glassFor = () => (lit() < 0.5 ? litGlass() : glass);
          const du = balconyShape.door.u;
          // With no balcony to step out onto (above yours, on your face), a narrow window where
          // the door would be, as wide as the door and level with the others.
          const list = seen[side];
          const ref = list[0] && windowPane(FURNITURE[list[0].def]);
          if (wallOnly && ref) {
            const cy = y + list[0].v * WALL_ROW_HEIGHT + ref.y, x0 = du + 0.2, x1 = du + 0.8;
            bx(cap, at(x0 - 0.09, Fw, x1 + 0.09, Fw + 0.07), cy - ref.h / 2 - 0.09, cy + ref.h / 2 + 0.09);
            bx(glassFor(), at(x0, Fw, x1, Fw + 0.08), cy - ref.h / 2, cy + ref.h / 2);
            if (near) {
              bx(cap, at(x0, Fw, x1, Fw + 0.1), cy - 0.025, cy + 0.025);
              bx(cap, at(x0 - 0.18, Fw, x1 + 0.18, Fw + 0.16), cy - ref.h / 2 - 0.1, cy - ref.h / 2 - 0.03);
            }
          } else {
            if (near) bx(cap, at(du - 0.02, Fw, du + 1.02, Fw + 0.07), y, y + 2.2);
            bx(plain(doorOf(w.building), 0.7), at(du + 0.08, Fw, du + 0.92, Fw + 0.09), y, y + 2.12);
            bx(glassFor(), at(du + 0.22, Fw, du + 0.78, Fw + 0.1), y + 1.0, y + 1.95);
          }
          if (near && !wallOnly) bx(cap, at(-0.26, Fw, W + 0.26, Fw + 0.08), y + BALCONY_WALL - 0.08, y + BALCONY_WALL);
          for (const sw of list) {
            const pane2 = windowPane(FURNITURE[sw.def]);
            if (!pane2) continue;
            const pw = pane2.w, ph = pane2.h;
            const mid = sw.u + FURNITURE[sw.def].size[0] / 2 + (sw.mirror ? -pane2.x : pane2.x), cy = y + sw.v * WALL_ROW_HEIGHT + pane2.y;
            const g = glassFor();
            if (!near) { bx(cap, at(mid - pw / 2 - 0.09, Fw, mid + pw / 2 + 0.09, Fw + 0.04), cy - ph / 2 - 0.09, cy + ph / 2 + 0.09); bx(g, at(mid - pw / 2, Fw, mid + pw / 2, Fw + 0.06), cy - ph / 2, cy + ph / 2); continue; }
            const pane = { w: pw, h: ph };
            bx(cap, at(mid - pane.w / 2 - 0.09, Fw, mid + pane.w / 2 + 0.09, Fw + 0.07), cy - pane.h / 2 - 0.09, cy + pane.h / 2 + 0.09);
            bx(g, at(mid - pane.w / 2, Fw, mid + pane.w / 2, Fw + 0.08), cy - pane.h / 2, cy + pane.h / 2);
            // The glazing bars, as the room's own windows have them.
            const [cols, rows] = FURNITURE[sw.def].window!.panes;
            for (let i = 1; i < cols; i++) { const gx = mid - pane.w / 2 + (pane.w * i) / cols; bx(cap, at(gx - 0.025, Fw, gx + 0.025, Fw + 0.1), cy - pane.h / 2, cy + pane.h / 2); }
            for (let i = 1; i < rows; i++) { const gy = cy - pane.h / 2 + (pane.h * i) / rows; bx(cap, at(mid - pane.w / 2, Fw, mid + pane.w / 2, Fw + 0.1), gy - 0.025, gy + 0.025); }
            bx(cap, at(mid - pane.w / 2 - 0.18, Fw, mid + pane.w / 2 + 0.18, Fw + 0.16), cy - pane.h / 2 - 0.1, cy - pane.h / 2 - 0.03);
          }
        }
        if (wallOnly) continue;
        if (near) {
          for (let x = -0.25; x <= W + 0.26; x += 0.5) bx(metal, at(x - 0.025, D - 0.06, x + 0.025, D - 0.01), y, y + 0.85);
          for (const x of [-0.25, W + 0.25]) for (let z = 0.5; z < D; z += 0.5) bx(metal, at(x - 0.025, z - 0.025, x + 0.025, z + 0.025), y, y + 0.85);
        } else {
          bx(metal, at(-0.25, D - 0.05, W + 0.25, D - 0.02), y + 0.1, y + 0.8);
          for (const x of [-0.25, W + 0.25]) bx(metal, at(x - 0.02, F, x + 0.02, D), y + 0.1, y + 0.8);
        }
        bx(cap, at(-0.28, D - 0.08, W + 0.28, D + 0.01), y + 0.85, y + 0.9);
        for (const x of [-0.25, W + 0.25]) bx(cap, at(x - 0.03, F, x + 0.03, D), y + 0.85, y + 0.9);
        // A lived-in neighbour's balcony, as they've set it out, bare if they haven't yet (the
        // server sends those close by, and every one round the Court): their pieces at their
        // own places, turned with the balcony.
        const nb = neighbours.find((n) => n.building === w.building && n.side === side && n.bay === bay && n.floor === floor);
        // One nobody lives on, close by, gets a seeded few things, so the balconies aren't all bare.
        const items = nb?.items ?? (Math.hypot((area.x0 + area.x1) / 2 - cx, (area.z0 + area.z1) / 2 - cz) < DOODADS ? doodads(w.building, side, bay, floor) : []);
        for (const it of items) {
          const fd = FURNITURE[it.def];
          if (!fd || fd.kind !== 'floor') continue;
          const parent = it.parent ? items.find((q) => q.uid === it.parent) : undefined;
          const lift = parent ? FURNITURE[parent.def]?.surface ?? 0 : 0;
          const obj = buildFurniture(fd, { shadows: true });
          const [fx, fz] = footprintCentre(fd, it.x, it.z, it.rot);
          const [mx, mz] = onMap(bs, fx, fz - F);
          obj.position.set(mx, y + lift, mz);
          obj.rotation.y = (it.rot * Math.PI) / 2 - [0, Math.PI / 2, Math.PI, -Math.PI / 2][bs.turn];
          p.object(obj);
        }
      }
    }
  }
  // ---- a roof terrace on each block's south wing (roofTerraceAt): decking, beds and lawn laid
  // as the Roof Terrace's, a railing round its open sides and its stair tower behind. Block 0's
  // is the Roof Terrace itself, with its pieces; the others take a different few of the same
  // pieces each. Pieces only close to: further off, the terrace's deck, railing and tower.
  const TW = rooftopShape.width, TD = rooftopShape.depth, furnished = kind === 'whole' ? 130 : DETAIL;
  for (const t of terraces) {
    if (kind === 'roof' && t.b.index === 0) continue; // that one is the room
    if (!nearby(t.box.x0, t.box.z0, t.box.x1, t.box.z1)) continue;
    const sp = t.spot, at = (x0: number, z0: number, x1: number, z1: number) => spotBox(sp, x0, z0, x1, z1);
    const deck = piece(at(-0.3, 0, TW + 0.3, TD + 0.3), H + 0.9, undefined, false, true);
    const bx = (p: ReturnType<typeof piece>, m: THREE.Material, r: BlockBox, y0: number, y1: number, uv?: UV) => p.box(m, r.x0, y0, r.z0, r.x1, y1, r.z1, uv);
    (rooftopShape.ground ?? []).forEach((row, z) => {
      for (let x = 0; x < row.length;) {
        const letter = row[x] as GroundKind;
        let end = x + 1;
        while (end < row.length && row[end] === letter) end++;
        bx(deck, groundMat(letter), at(x, z, end, z + 1), H - 0.1, H + (GROUND[letter]?.raised ?? 0), flat);
        x = end;
      }
    });
    for (let x = -0.27; x <= TW + 0.28; x += 1) bx(deck, metal, at(x - 0.03, TD + 0.24, x + 0.03, TD + 0.3), H, H + 0.85);
    for (const x of [-0.27, TW + 0.27]) for (let z = 0.6; z < TD + 0.27; z += 1) bx(deck, metal, at(x - 0.03, z - 0.03, x + 0.03, z + 0.03), H, H + 0.85);
    bx(deck, cap, at(-0.31, TD + 0.22, TW + 0.31, TD + 0.32), H + 0.82, H + 0.9);
    for (const x of [-0.27, TW + 0.27]) bx(deck, cap, at(x - 0.04, 0, x + 0.04, TD + 0.3), H + 0.82, H + 0.9);
    // The stair tower, with the door out onto the terrace.
    const wing = t.b.wings[2], tower = piece(at(-0.2, -3.6, TW + 0.2, 0.1), H + 3.7, undefined, true, true);
    const tb = at(0, -3.4, TW, 0), tr = at(-0.18, -3.6, TW + 0.18, 0.08), door = at(2.1, 0, 2.9, 0.05);
    bx(tower, facadeMat(fk, 'blank', tintOf(wing.building), trim), tb, H - 0.02, H + 3.5, { w: BW / 2, h: S, ox: 0, oy: 0 });
    tower.add(roofMat, boxGeo(tr.x0, H + 3.5, tr.z0, tr.x1, H + 3.7, tr.z1), true);
    bx(tower, plain(doorOf(wing.building), 0.7), door, H, H + 2.1);
    if (!close(t.box.x0 - furnished + DETAIL, t.box.z0 - furnished + DETAIL, t.box.x1 + furnished - DETAIL, t.box.z1 + furnished - DETAIL)) continue;
    const r = rng(buildingSeed(a.place, 9500 + t.b.index * 17));
    const all = rooftopLayout().items, kept = t.b.index === 0 ? all : all.filter((it) => !it.parent && r() < 0.55);
    for (const it of kept) {
      const fd = FURNITURE[it.def];
      if (!fd || fd.kind !== 'floor') continue;
      const parent = it.parent ? kept.find((q) => q.uid === it.parent) : undefined;
      if (it.parent && !parent) continue;
      const lift = parent ? FURNITURE[parent.def]?.surface ?? 0 : 0;
      const [fx, fz] = footprintCentre(fd, it.x, it.z, it.rot);
      const [mx, mz] = onMap(sp, fx, fz);
      const obj = buildFurniture(fd, { shadows: true });
      obj.position.set(mx, H + lift, mz);
      obj.rotation.y = (it.rot * Math.PI) / 2;
      piece(at(fx - 0.5, fz - 0.5, fx + 0.5, fz + 0.5), H + lift + fd.height, undefined, false, true).object(obj);
    }
  }

  // North of the inland street, the rest of the city: plain blocks, no balconies, to fill the view.
  for (let x = Math.floor(X0 / 15) * 15, i = 0; x < X1; x += 15, i++) {
    const col = Math.round(x / 15);
    const storeys = BLOCK_STOREYS + (buildingSeed(a.place, 9000 + col) % 2);
    const box = { x0: x, x1: x + 15, z0: I.z0 - WING_DEPTH, z1: I.z0 };
    const p = piece(box, storeys * S + 0.12, undefined, true);
    const tint = tintOf(9000 + col);
    p.box(facadeMat(fk, 'window', tint, trim), box.x0, 0, box.z0, box.x1, storeys * S, box.z1, { w: BW / 2, h: S, ox: box.x0, oy: 0 });
    p.add(roofMat, boxGeo(box.x0, storeys * S, box.z0, box.x1, storeys * S + 0.12, box.z1), true);
    if (p.cut) sectionCap(box, p.side);
  }

  // The Roof Terrace's stair tower, behind its wall, the full width of it.
  if (kind === 'roof') {
    const t = inRoom(0, -3.4, size.width, FZ - 0.015), tr = inRoom(-0.18, -3.6, size.width + 0.18, 0.08);
    const tower = piece(t, spot.y + size.height + 0.2);
    const towerTint = tintOf(a.building);
    tower.box(facadeMat(fk, 'blank', towerTint, trim), t.x0, spot.y - 0.02, t.z0, t.x1, spot.y + size.height, t.z1, { w: BW / 2, h: S, ox: 0, oy: 0 });
    tower.add(roofMat, boxGeo(tr.x0, spot.y + size.height, tr.z0, tr.x1, spot.y + size.height + 0.2, tr.z1), true);
  }

  const cuts = cutaway.build(yard, ground);

  // The Court, seen from above (a back balcony over it, or the Roof Terrace), in its own frame:
  // the backdrop draws what's in it.
  let courtFrame: THREE.Matrix4 | null = null;
  if (kind !== 'court') {
    const cs = courtSpot(), [ccx, ccz] = toRoom(cs.x, cs.z);
    if (Math.abs(ccx) < R && Math.abs(ccz) < R) {
      yard.updateMatrix();
      courtFrame = yard.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(cs.x - FZ, 0, cs.z - FZ));
    }
  }
  // The Court is a garden inside the block: nothing passes but its own visitors.
  if (kind === 'court' || kind === 'whole') return { yard, cuts, courtFrame, life: null };

  // Life on the street in front: the tram street's walkers and trams, the quay's walkers and
  // boats, or a quieter side or inland street.
  const bands: LifeBand[] = [];
  const band = (b: BlockBox, use: string, kindOf: GroundKind) => {
    const [ax, az] = toRoom(b.x0, b.z0), [bx, bz] = toRoom(b.x1, b.z1);
    const z0 = Math.min(az, bz), z1 = Math.max(az, bz), x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
    // Only strips running across in front of the room.
    if (x0 > room.x0 || x1 < room.x1 || z0 < room.z1 - 1 || z0 > room.z1 + 40) return;
    bands.push({ z0, z1, x0, x1, use, ground: kindOf });
  };
  band({ x0: X0, x1: X1, z0: T.z1 - TRAM_STREET.pavement, z1: T.z1 }, 'pavement', 'p');
  band({ x0: X0, x1: X1, ...BLOCK_STREETS.tramRoad }, 'road', 'c');
  band({ x0: X0, x1: X1, z0: T.z0, z1: T.z0 + TRAM_STREET.far }, 'pavement', 'p');
  band({ x0: X0, x1: X1, z0: Q.z0, z1: Q.z1 }, 'pavement', 'p');
  band({ x0: X0, x1: X1, z0: Q.z1, z1: Q.z1 + 60 }, 'sea', 'w');
  band({ x0: X0, x1: X1, z0: I.z0, z1: I.z0 + 3 }, 'pavement', 'p');
  band({ x0: X0, x1: X1, z0: I.z1 - 3, z1: I.z1 }, 'pavement', 'p');
  for (const b of blocks) {
    const east = b.wings[0].x1, z0 = b.wings[0].z0, z1 = b.wings[2].z1;
    band({ x0: east, x1: east + 3, z0, z1 }, 'pavement', 'p');
    band({ x0: east + SIDE_STREET - 3, x1: east + SIDE_STREET, z0, z1 }, 'pavement', 'p');
  }
  // What passes: trams on the tram street, boats off the quay, fewer people elsewhere.
  const facing = bands.some((b) => b.use === 'road') ? def : bands.some((b) => b.use === 'sea') ? BACKDROPS.roof : { ...def, life: { walkers: 0.5, vehicle: null } };
  return { yard, cuts, courtFrame, life: { def: facing, bands, address: a } };
}
