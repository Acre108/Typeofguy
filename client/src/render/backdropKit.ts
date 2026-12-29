// What every backdrop is built with (backdrop.ts, cityBlock.ts): its materials and painted
// facades, the kit that merges geometry by material, and the cutaway that keeps scenery from
// standing between the camera and the room.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BAY_WIDTH, STOREY_HEIGHT } from '../../../shared/backdrops';
import { ELEVATION } from '../../../shared/camera';
import { GROUND, type GroundKind } from '../../../shared/ground';
import { facadeTexture, groundTexture } from './textures';
import { outdoorMaterial } from './weather';
import { GROUND_TINT, paletteTone, styleKey } from './style';

export const S = STOREY_HEIGHT;
export const BW = BAY_WIDTH;
/** The front of the home's building: the outside face of the balcony's wall. */
export const FZ = -0.22;
/** On the city's block map, a balcony's wall is set into its wing: the face of the wing's plain
 *  plate (FACE_PLATE proud of the wing) stands just behind the wall's inside, so the room's wall
 *  reads as part of the facade, not stuck on, and the plate never covers the room's own door or
 *  windows, which stand just in front of the wall. */
export const FACE_PLATE = 0.05;
export const BLOCK_FACE = -FACE_PLATE - 0.003;
/** Slope of the camera's line of sight across the ground in the diagonal views: something
 *  `d` tiles away (in x or z) can stand this many times `d` above the balcony's floor
 *  without hiding any of it. */
export const SIGHT = Math.tan(ELEVATION) * Math.SQRT2;
/** How tall a dropped building's walls stay, round its section. */
export const STUB = 0.14;
/** The flat roof of the storeys under the terraces, just below the terrace slabs. */
export const PODIUM_TOP = -0.45;
/** How far a balcony's railing stands out past its last row of tiles (World's railings). */
export const RAIL_OUT = 0.27;
export const UP = new THREE.Vector3(0, 1, 0);
/** Near scenery shares the room's depth buffer so overlaps follow the camera. */
export const OCCLUDE_LAYER = 1;

/** A group that drops when its side of the room faces the camera. North and south drop on the
 *  camera's north-south lean; east and west (the Court's side wings) on its east-west lean. */
export type CutSide = 'n' | 's' | 'e' | 'w';

/** The room's footprint, in its own frame, with a little margin. */
export interface RoomEdges { x0: number; x1: number; z0: number; z1: number }

/** Which side of the room a piece of scenery stands on, if it can stand between the camera and
 *  the room's floor, so it has to drop when the camera's that side; null if it never can.
 *  `lo` and `hi` are its footprint's corners in the room's frame, `above` how far its top is
 *  above the room's floor. Something `gap` from the room can stand up to SIGHT × gap (less a
 *  margin) before it hides the floor's edge from one of the four views. A piece ending within
 *  `edge` of the room's footprint counts as just outside it. tests/fit.test.ts checks the rule
 *  against the camera's real sight lines. */
export function cutSide(lo: { x: number; z: number }, hi: { x: number; z: number }, above: number, room: RoomEdges, edge = 0.05): CutSide | null {
  if (above <= 0.05) return null;
  let side: CutSide, gap: number;
  if (hi.z <= room.z0 + edge) { side = 'n'; gap = Math.max(0, room.z0 - hi.z); }
  else if (lo.z >= room.z1 - edge) { side = 's'; gap = Math.max(0, lo.z - room.z1); }
  else if (lo.x >= room.x1 - edge) { side = 'e'; gap = Math.max(0, lo.x - room.x1); }
  else if (hi.x <= room.x0 + edge) { side = 'w'; gap = Math.max(0, room.x0 - hi.x); }
  else {
    // Overlapping the room's edge (a tree's crown, say): the side its middle stands on.
    const mx = (lo.x + hi.x) / 2, mz = (lo.z + hi.z) / 2;
    side = mz >= room.z1 ? 's' : mx >= room.x1 ? 'e' : mx <= room.x0 ? 'w' : 'n';
    gap = 0;
  }
  return above > SIGHT * gap - 0.5 ? side : null;
}

/** Whether what stands on `side` drops with the camera at `az`: the walls' rule
 *  (World.updateWallVisibility), by side. */
export function cutDrops(side: CutSide, az: number): boolean {
  const dz = Math.cos(az), dx = Math.sin(az);
  const lean = side === 'n' ? -dz : side === 's' ? dz : side === 'w' ? -dx : dx;
  return lean > 0.05;
}
/** A group that drops when its side faces the camera, down to `pivot`. Walls go in `body`
 *  (they squash to a stub), roofs in `roof` (they hide), and the section caps that show
 *  once it's down in `caps`. */
export interface CutKit { side: CutSide; pivot: number; body: Kit; roof: Kit; caps: Kit }

// ---------------------------------------------------------------- helpers

export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Geo = THREE.BufferGeometry;
/** Texture coordinates in world units: `w` across, `h` up (from `oy`), `ox` along x. Faces
 *  looking up or down map x and z. */
export interface UV { w: number; h: number; ox: number; oy: number; flipGroundZ?: boolean }
export const PLAIN: UV = { w: 1, h: 1, ox: 0, oy: 0 };

export function worldUV(g: Geo, uv: UV) {
  const p = g.attributes.position, n = g.attributes.normal;
  const out = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny > 0.6) { out[i * 2] = x / uv.w; out[i * 2 + 1] = (uv.flipGroundZ ? -z : z) / uv.w; }
    else if (nz >= nx) { out[i * 2] = (x - uv.ox) / uv.w; out[i * 2 + 1] = (y - uv.oy) / uv.h; }
    else { out[i * 2] = z / uv.w; out[i * 2 + 1] = (y - uv.oy) / uv.h; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(out, 2));
}

export function boxGeo(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Geo {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).toNonIndexed();
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** A pitched roof with its ridge along x: eaves at height `y`, front at `zf`, back at `zb`. */
export function gableGeo(x0: number, x1: number, y: number, zf: number, zb: number, h: number): Geo {
  const zm = (zf + zb) / 2, top = y + h;
  const P = (x: number, yy: number, z: number) => [x, yy, z];
  const tri = (a: number[], b: number[], c: number[]) => [...a, ...b, ...c];
  const f0 = P(x0, y, zf), f1 = P(x1, y, zf), b0 = P(x0, y, zb), b1 = P(x1, y, zb), r0 = P(x0, top, zm), r1 = P(x1, top, zm);
  const s = zf > zb ? 1 : -1; // keep faces wound outwards whichever way the roof faces
  const pos = s > 0
    ? [...tri(f0, f1, r1), ...tri(f0, r1, r0), ...tri(b1, b0, r0), ...tri(b1, r0, r1), ...tri(b0, f0, r0), ...tri(f1, b1, r1)]
    : [...tri(f1, f0, r0), ...tri(f1, r0, r1), ...tri(b0, b1, r1), ...tri(b0, r1, r0), ...tri(f0, b0, r0), ...tri(b1, f1, r1)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Geometry gathered by material, merged into one mesh per material at the end. */
export class Kit {
  private parts = new Map<THREE.Material, Geo[]>();
  add(m: THREE.Material, g: Geo, uv: UV = PLAIN) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    worldUV(geo, uv);
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    let list = this.parts.get(m);
    if (!list) this.parts.set(m, list = []);
    list.push(geo);
  }
  box(m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, uv?: UV) {
    this.add(m, boxGeo(x0, y0, z0, x1, y1, z1), uv);
  }
  build(offsetY = 0): THREE.Group {
    const g = new THREE.Group();
    for (const [m, list] of this.parts) {
      const merged = mergeGeometries(list);
      for (const geo of list) geo.dispose();
      if (!merged) continue;
      if (offsetY) merged.translate(0, -offsetY, 0);
      const mesh = new THREE.Mesh(merged, m);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    g.position.y = offsetY;
    this.parts.clear();
    return g;
  }
}

// ---------------------------------------------------------------- materials
// Made once and kept: rebuilding a backdrop for every room shouldn't grow the shader cache.

export const GLOW = { uLit: { value: 0 }, uGlow: { value: 0 } };
export const matCache = new Map<string, THREE.Material>();
export function mat(key: string, make: () => THREE.Material): THREE.Material {
  // Ground and façade textures depend on the render style.
  key = `${key}|${styleKey()}`;
  let m = matCache.get(key);
  if (!m) matCache.set(key, m = make());
  return m;
}
// Colours go through the display palette (docs/plan-palette.md); the cache key has the style.
export const plain = (c: string, rough = 0.85, metal = 0) => mat(`plain|${c}|${rough}|${metal}`, () =>
  outdoorMaterial(new THREE.MeshStandardMaterial({ color: paletteTone(c), roughness: rough, metalness: metal })));
export const leafy = (c: string, foliage: 'deciduous' | 'evergreen' = 'deciduous') => mat(`leaf|${c}|${foliage}`, () =>
  outdoorMaterial(new THREE.MeshStandardMaterial({ color: paletteTone(c), roughness: 0.9 }), false, foliage));
export const groundMat = (k: GroundKind) => mat(`ground|${k}`, () => {
  if (GROUND[k].water) return new THREE.MeshStandardMaterial({ color: '#5f93a8', roughness: 0.18, metalness: 0.05 });
  const t = groundTexture(k).clone();
  t.needsUpdate = true;
  return outdoorMaterial(new THREE.MeshStandardMaterial({ map: t, color: GROUND_TINT, roughness: 0.95 }), false, GROUND[k].grows ? 'grass' : undefined);
});
/** A flat's window glass in Pebble Court's block, lit warm from inside after dark (GLOW.uGlow). */
export const litGlass = () => mat('lit-glass', () => {
  const m = new THREE.MeshStandardMaterial({ color: '#4a5a66', emissive: '#ffc982', roughness: 0.3 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = GLOW.uGlow;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.9 * uGlow;');
  };
  m.customProgramCacheKey = () => 'backdrop-lit-glass';
  return m;
});
/** A lamp head: glows warm after dark (GLOW.uGlow). */
export const lampHead = () => mat('lamp-head', () => {
  const m = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd58a', roughness: 0.4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = GLOW.uGlow;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.15 + 2.6 * uGlow;');
  };
  m.customProgramCacheKey = () => 'backdrop-lamp';
  return m;
});

// Facade cells: one window (half a bay wide, a storey tall), a ground floor bay with its
// door, a shopfront, or blank wall. Each is painted onto a canvas in the building's colour,
// with a glow mask for the glass that lights some windows after dark.
export type Cell = 'window' | 'door' | 'shop' | 'blank';
export const texCache = new Map<string, { map: THREE.Texture; glow: THREE.Texture }>();
export function plasterCanvas(x: CanvasRenderingContext2D, w: number, h: number, tint: string, seed: number) {
  x.fillStyle = tint; x.fillRect(0, 0, w, h);
  const r = rng(seed);
  for (let i = 0; i < w * h / 40; i++) {
    x.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
    x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}
export function cellTextures(kind: 'brick' | 'render', cell: Cell, tint: string, trim: string, door: string, accent: string) {
  const key = `${kind}|${cell}|${tint}|${trim}|${door}|${accent}|${styleKey()}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const widthUnits = cell === 'door' || cell === 'shop' ? BW : BW / 2;
  const U = 36; // pixels per world unit
  const W = Math.round(widthUnits * U), H = Math.round(S * U);
  const [c, x] = canvas2d(W, H), [g, gx] = canvas2d(W, H);
  gx.fillStyle = '#000'; gx.fillRect(0, 0, W, H);
  if (kind === 'brick') {
    const img = facadeTexture().image as CanvasImageSource;
    for (let yy = 0; yy < H; yy += U) for (let xx = 0; xx < W; xx += U) x.drawImage(img, xx, yy, U, U);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'source-over';
  } else plasterCanvas(x, W, H, tint, key.length * 131);
  // y is measured up from the floor of the storey, in world units.
  const rect = (ctx: CanvasRenderingContext2D, col: string, ux: number, uy: number, uw: number, uh: number) => {
    ctx.fillStyle = col; ctx.fillRect(Math.round(ux * U), Math.round(H - (uy + uh) * U), Math.round(uw * U), Math.round(uh * U));
  };
  const glass = (ux: number, uy: number, uw: number, uh: number, bars = true) => {
    rect(x, trim, ux - 0.1, uy - 0.1, uw + 0.2, uh + 0.2);
    const gr = x.createLinearGradient(0, H - (uy + uh) * U, 0, H - uy * U);
    gr.addColorStop(0, '#6f8597'); gr.addColorStop(1, '#2c3845');
    x.fillStyle = gr; x.fillRect(ux * U, H - (uy + uh) * U, uw * U, uh * U);
    if (bars) { rect(x, trim, ux + uw / 2 - 0.035, uy, 0.07, uh); rect(x, trim, ux, uy + uh * 0.55, uw, 0.06); }
    rect(gx, '#fff', ux, uy, uw, uh);
    if (bars) { rect(gx, '#000', ux + uw / 2 - 0.035, uy, 0.07, uh); rect(gx, '#000', ux, uy + uh * 0.55, uw, 0.06); }
  };
  const lintel = (ux: number, uy: number, uw: number) => {
    if (kind === 'brick') rect(x, 'rgba(70,30,20,0.35)', ux - 0.15, uy, uw + 0.3, 0.22);
    else rect(x, 'rgba(255,255,255,0.5)', ux - 0.15, uy, uw + 0.3, 0.14);
  };
  if (cell === 'window') {
    const w = 1.3, h = 1.75, sx = (widthUnits - w) / 2;
    glass(sx, 0.95, w, h);
    lintel(sx, 0.95 + h + 0.1, w);
    rect(x, trim, sx - 0.2, 0.75, w + 0.4, 0.12); // sill
  } else if (cell === 'door') {
    // A front door with a fanlight and a step on the left, a window on the right.
    rect(x, trim, 1.0, 0, 1.5, 2.65);
    rect(x, door, 1.15, 0.12, 1.2, 2.1);
    rect(x, 'rgba(255,255,255,0.18)', 1.3, 0.3, 0.38, 0.75); rect(x, 'rgba(255,255,255,0.18)', 1.82, 0.3, 0.38, 0.75);
    rect(x, 'rgba(255,255,255,0.18)', 1.3, 1.25, 0.38, 0.75); rect(x, 'rgba(255,255,255,0.18)', 1.82, 1.25, 0.38, 0.75);
    glass(1.2, 2.28, 1.1, 0.3, false);
    rect(x, '#b9b2a6', 0.85, 0, 1.8, 0.12);
    glass(5.0, 0.8, 1.9, 1.75);
    lintel(5.0, 2.65, 1.9);
  } else if (cell === 'shop') {
    rect(x, accent, 0, 2.35, BW, 0.6); // fascia
    rect(x, 'rgba(255,255,255,0.75)', 1.4, 2.53, BW - 2.8, 0.24); // its lettering, blurred to a stripe
    rect(x, trim, 0.25, 0, BW - 0.5, 2.3);
    glass(0.5, 0.45, 5.2, 1.75);
    rect(x, door, 6.3, 0.05, 1.2, 2.15);
    glass(6.45, 1.35, 0.9, 0.7, false);
  }
  const t = { map: new THREE.CanvasTexture(c), glow: new THREE.CanvasTexture(g) };
  for (const tex of [t.map, t.glow]) { tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4; }
  texCache.set(key, t);
  return t;
}
export function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

/** Facade material: the painted cells, with some windows lit after dark. Which ones is a
 *  hash of the cell and the wall it's on, so the pattern is fixed but not regular. */
export function facadeMat(kind: 'brick' | 'render', cell: Cell, tint: string, trim: string, door = '#3b3b3b', accent = '#2f5d50') {
  return mat(`facade|${kind}|${cell}|${tint}|${trim}|${door}|${accent}`, () => {
    const t = cellTextures(kind, cell, tint, trim, door, accent);
    const m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.glow, emissive: '#ffc982', roughness: 0.92 });
    const across = cell === 'door' || cell === 'shop' ? 2 : 1;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uLit = GLOW.uLit;
      sh.uniforms.uGlow = GLOW.uGlow;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBdWorld;\nvarying vec3 vBdNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBdWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvBdNormal = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uLit;\nuniform float uGlow;\nvarying vec3 vBdWorld;\nvarying vec3 vBdNormal;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 bdCell = vec3(floor(vEmissiveMapUv * vec2(${across}.0, 1.0)), floor(dot(vBdWorld, vBdNormal) * 2.0 + 0.5));
          float bdH = fract(sin(dot(bdCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          totalEmissiveRadiance *= step(bdH, uLit) * (0.55 + 0.45 * fract(bdH * 17.31)) * uGlow;`);
    };
    m.customProgramCacheKey = () => `backdrop-facade-${across}-${styleKey()}`;
    return m;
  });
}

/** A soft round pool of lamplight on the ground, faded in after dark. */
export let poolTex: THREE.Texture | null = null;
export const poolMat = () => mat('pool', () => {
  if (!poolTex) {
    const [c, x] = canvas2d(64, 64);
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,214,150,0.9)'); g.addColorStop(1, 'rgba(255,214,150,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    poolTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false });
}) as THREE.MeshBasicMaterial;

/** What a dropped building shows on top: a floor plan, one bay per repeat, with the walls
 *  between flats and rooms drawn in, like a doll's house with its upper floors lifted off. */
export const sectionMat = () => mat('section', () => {
  const [c, x] = canvas2d(128, 128);
  x.fillStyle = '#e6dac6'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(150,120,90,0.12)';
  for (let i = 0; i < 128; i += 9) x.fillRect(0, i, 128, 1); // floorboards
  x.fillStyle = '#8f7e6b';
  x.fillRect(0, 0, 6, 128); // the wall between two flats
  x.fillRect(0, 0, 128, 5); // the spine wall, front rooms from back
  x.fillRect(64, 0, 4, 46); x.fillRect(64, 70, 4, 58); // a room wall, with its doorway
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
});

// ---------------------------------------------------------------- the cutaway
// Seen from all four sides, by rule: each piece of a map's scenery is sorted by where it stands
// from the room, and drops when that side faces the camera if it's taller above the room's floor
// than the sight line allows at its distance (cutSide). What drops goes down to `pivot`, where a
// floor-plan cap shows. Towns (Backdrop.buildMap) and the city (cityBlock.ts) both use this.

/** An area on a map. */
export interface Area { x0: number; x1: number; z0: number; z1: number }
/** A group that's dropped or raised as the camera turns (Backdrop.update). */
export interface Cut { side: CutSide; body: THREE.Group; roof: THREE.Group; stub: number; cut: number }

export interface CutawayFrame {
  /** A point on the map, in the room's frame. */
  toRoom: (x: number, z: number) => [number, number];
  /** The room's footprint in its own frame, and its floor's height on the map. */
  room: RoomEdges;
  floor: number;
  /** How near a piece can end to the room's footprint and still count as outside it (cutSide). */
  edge?: number;
  /** The height on the map each side drops to. */
  pivotOf: (side: CutSide | null) => number;
  /** The whole map, for looking round it: nothing drops. */
  whole: boolean;
}

export class Cutaway {
  /** What never drops, and the caps on what's been cut. */
  readonly lower = new Kit();
  readonly caps = new Kit();
  private kits: Partial<Record<CutSide, { body: Kit; roof: Kit; top: number }>> = {};
  private objects: { side: CutSide | null; obj: THREE.Object3D; onTop: boolean }[] = [];
  constructor(private frame: CutawayFrame) {}

  /** An area on the map as the room sees it: its corners in the room's frame. */
  corners(b: Area) {
    const [ax, az] = this.frame.toRoom(b.x0, b.z0), [bx, bz] = this.frame.toRoom(b.x1, b.z1);
    return { lo: { x: Math.min(ax, bx), z: Math.min(az, bz) }, hi: { x: Math.max(ax, bx), z: Math.max(az, bz) } };
  }

  /** Which side of the room a piece as tall as `top` stands on, if it has to drop when the
   *  camera's that side: null if it never stands in the way. */
  side(b: Area, top: number): CutSide | null {
    if (this.frame.whole) return null;
    const { lo, hi } = this.corners(b);
    return cutSide(lo, hi, top - this.frame.floor, this.frame.room, this.frame.edge);
  }

  /** Something to build: its boxes go below the cut, or into its side's dropping group, and so
   *  do whole models. It's cut by its own place and height, or by `side` where that's given.
   *  One `onTop` of a roof (a roof terrace and what's on it) goes altogether when it's cut, with
   *  the roof, rather than squashing down to the section. */
  piece(b: Area, top: number, { side = this.side(b, top), onTop = false }: { side?: CutSide | null; onTop?: boolean } = {}) {
    const kit = side ? (this.kits[side] ??= { body: new Kit(), roof: new Kit(), top: 0 }) : null;
    if (kit) kit.top = Math.max(kit.top, top);
    const { lower, objects } = this, pivot = this.frame.pivotOf(side);
    return {
      cut: !!kit,
      side,
      /** A whole model, standing at its own height. */
      object: (obj: THREE.Object3D) => { objects.push({ side, obj, onTop }); },
      box: (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, uv?: UV) => {
        if (kit && onTop) kit.roof.box(m, x0, y0, z0, x1, y1, z1, uv);
        else if (!kit || y1 <= pivot) lower.box(m, x0, y0, z0, x1, y1, z1, uv);
        else if (y0 >= pivot) kit.body.box(m, x0, y0, z0, x1, y1, z1, uv);
        else { lower.box(m, x0, y0, z0, x1, pivot, z1, uv); kit.body.box(m, x0, pivot, z0, x1, y1, z1, uv); }
      },
      add: (m: THREE.Material, g: Geo, roof = false) => (kit ? (roof ? kit.roof : kit.body) : lower).add(m, g),
    };
  }

  /** The floor plan that shows on top of a building once it's down. */
  sectionCap(b: Area, side: CutSide | null) {
    const y = this.frame.pivotOf(side) + STUB;
    this.caps.box(sectionMat(), b.x0 + 0.03, y, Math.min(b.z0, b.z1) + 0.03, b.x1 - 0.03, y + 0.02, Math.max(b.z0, b.z1) - 0.03, { w: BW, h: 1, ox: 0, oy: 0 });
  }

  /** Merges it all into `yard` after the map's `ground`, and returns the groups that drop.
   *  Models that never drop go in `loose` if it's given, or in with the rest of what stays up. */
  build(yard: THREE.Group, ground: Kit, loose?: THREE.Group): Cut[] {
    const occlude = (g: THREE.Object3D) => g.traverse((o) => o.layers.enable(OCCLUDE_LAYER));
    yard.add(ground.build(), this.caps.build());
    const lower = this.lower.build();
    yard.add(lower);
    const cuts: Partial<Record<CutSide, Cut>> = {};
    for (const [side, kit] of Object.entries(this.kits) as [CutSide, { body: Kit; roof: Kit; top: number }][]) {
      const pivot = this.frame.pivotOf(side), body = kit.body.build(pivot), roof = kit.roof.build(pivot);
      yard.add(body, roof);
      cuts[side] = { side, body, roof, stub: STUB / Math.max(0.5, kit.top - pivot), cut: 1 };
    }
    for (const { side, obj, onTop } of this.objects) {
      const cut = side && cuts[side], into = cut && (onTop ? cut.roof : cut.body);
      if (into) { obj.position.y -= into.position.y; into.add(obj); } else (loose ?? lower).add(obj);
    }
    occlude(lower);
    const all = Object.values(cuts) as Cut[];
    for (const c of all) { occlude(c.body); occlude(c.roof); }
    return all;
  }
}
