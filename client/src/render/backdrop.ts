// Backdrops on screen: the rest of the building around a balcony, the street two storeys
// below and the town beyond, drawn out of focus (see shared/backdrops.ts for the table and
// docs/plan-backdrops.md for the plan).
//
// This file has the scene, the blur, the towns, the rows and the lanes, and what moves in them.
// The city's blocks are in cityBlock.ts, and what they're all built with is in backdropKit.ts.
//
// How it's drawn. The backdrop has its own scene, lit to match the room. Each frame it
// needs redrawing, it renders at half resolution into a target with a depth texture. Two
// blur passes (across, then down) soften it, more the further each pixel is from the room,
// worked out from the depth. The result is laid on the screen first, and the room is
// drawn over it as usual, so the diorama stays sharp. When nothing moves, the blurred
// image is reused.
//
// Seen from all four sides: anything above the balcony's floor that could stand between
// the camera and the balcony is in a cut group, and drops down when its side faces the
// camera, as walls do. Everything else is kept low enough (or far enough) never to get in
// the way, which `safeTop` checks as the scenery is built.

import * as THREE from 'three';
import {
  BACKDROP_GROUND_HALF, BAY_START, BALCONY_STOREY, GARDEN_LANE_DROP, STREET_LEVEL, floorOf, buildingSeed, buildingStoreys, buildingTint, overlooksCourt,
  placeBackdrop, sideStreetAfter, streetLife, NEIGHBOUR_DRESSING_TOP, type Address, type BackdropDef, type CourtFigure, type CourtView,
  type NeighbourBalcony,
} from '../../../shared/backdrops';
import { balconyAt, onCityMap, courtSpot, rooftopSpot, type BlockSpot } from '../../../shared/blockMap';
import { COURT_ID, SHAPES } from '../../../shared/rooms';
import { balconyShape } from '../../../shared/balcony';
import {
  gardenTree, GRAZERS, HEDGEROW, HEDGEROW_HEIGHT, MAP_LANE_Y, MAP_TREES, OUTSKIRTS, placeMap, PLOT_GARDEN_SHORT, SLAB_MARGIN, SPOT_INSET, spotFor,
  treeHeight, type GreenThing, type GreenThingKind, type MapSpot, type MapTree, type PlaceMap,
} from '../../../shared/placeMaps';
import { PAL } from '../../../shared/furniture/parts';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WALK_SPEED } from '../../../shared/protocol';
import { GROUND, type GroundKind } from '../../../shared/ground';
import type { WeatherFx } from '../../../shared/weather';
import { groundTexture } from './textures';
import { outdoorMaterial } from './weather';
import type { PaintedCourt } from './paintedCourt';
import { Pond } from './pond';
import { steppingStones } from './steppingStones';
import { BackdropWeather } from './backdropWeather';
import { makeGrazer, updateGrazers, type Grazer } from './grazers';
import { paletteTone } from './style';
import { AvatarModel } from './avatar';
import { passerbyLook } from './ambientPeople';
import { settings } from '../audio';
import { buildFurniture } from './models';
import { FURNITURE } from '../../../shared/catalogue';
import { dims, footprintCentre } from '../../../shared/placement';
import type { PlacedItem } from '../../../shared/types';
import { VILLAGE_STREETS, villageLayout, WILLOW_LANE_PAVEMENT } from '../../../shared/village';
import {
  S, BW, FZ, SIGHT, STUB, PODIUM_TOP, OCCLUDE_LAYER, type CutSide, cutDrops, type CutKit, rng, type UV, boxGeo, gableGeo, Kit, GLOW, mat, plain, leafy,
  groundMat, lampHead, plasterCanvas, canvas2d, facadeMat, poolMat, sectionMat, type Cut, Cutaway,
} from './backdropKit';
import { buildCityBlock, type CityRoom } from './cityBlock';

/** Debug menu: draw the backdrop blurred (as players see it), sharp (to check the geometry) or not at all. */
export const backdropDebug = { mode: 'blurred' as 'blurred' | 'sharp' | 'off' };
/** How finely the backdrop is drawn for each weather-detail setting: it's out of focus, so a
 *  lower resolution mostly shows as a softer blur. With detail off the street stays empty. */
const SCALE = { full: 0.5, light: 0.34, off: 0.34 } as const;

/** How far round the room the backdrop's sun casts shadows, and how far off it stands. */
const SHADOW_REACH = 32;
const SUN_DISTANCE = 90;
/** Gardens meet the outside face of the room's playable wall, at z = 0. */
const GARDEN_FRONT = 0;
/** How far along the street the scenery is built, each way. */
const LATERAL = 90;
/** The low hedge round a garden, as round the playable one (World: the room's hedge). */
const HEDGE_W = 0.42, HEDGE_H = 0.55;
/** The street's height below the room's floor for the backdrop being built. */
let STREET = STREET_LEVEL;
/** Most people out walking at once, and how far along the street they go each way. */
const WALKERS = 16;
const WALK_SPAN = 34;

// ---------------------------------------------------------------- blur passes

const QUAD_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** One direction of the blur. Each pixel's radius grows with its distance from the room
 *  (rebuilt in world space from the depth), so near walls stay crisper than the far street. */
const BLUR_FRAG = /* glsl */`
  uniform sampler2D tColor; uniform sampler2D tDepth;
  uniform vec2 uStep; uniform mat4 uInvViewProj;
  uniform vec3 uBoxMin; uniform vec3 uBoxMax;
  uniform float uBase; uniform float uPerUnit; uniform float uMaxPx; uniform float uPxPerUnit;
  varying vec2 vUv;
  float radius(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    if (d >= 0.9999) return uMaxPx; // open sky: as soft as anything
    vec4 w = uInvViewProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec3 p = w.xyz / w.w;
    vec3 q = max(max(uBoxMin - p, p - uBoxMax), 0.0);
    return min(uMaxPx, (uBase + length(q) * uPerUnit) * uPxPerUnit);
  }
  void main() {
    float r = radius(vUv);
    vec4 sum = vec4(0.0); float wsum = 0.0;
    for (int i = -6; i <= 6; i++) {
      float f = float(i) / 6.0;
      float wt = exp(-f * f * 2.2);
      sum += texture2D(tColor, vUv + uStep * f * r) * wt;
      wsum += wt;
    }
    gl_FragColor = sum / wsum;
  }`;
/** Lay the blurred backdrop on the screen. The target holds light-linear, premultiplied
 *  colour; tone mapping and the output colour space are applied here, as the room's own
 *  materials get them. */
const COMPOSITE_FRAG = /* glsl */`
  uniform sampler2D tColor; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tColor, vUv);
    if (c.a < 0.003) discard;
    gl_FragColor = vec4(c.rgb / c.a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
  }`;

// ---------------------------------------------------------------- street life

interface Mover { obj: THREE.Object3D; x: number; z: number; dir: number; speed: number; wait: number; span: number; lanes: number[] }
/** An animal wandering its field on a map: where it is and where it's heading (in the map's
 *  frame), how fast it ambles, how long it'll graze before moving on, and the patch it keeps to. */

// ---------------------------------------------------------------- the backdrop

interface Building { b: number; x0: number; x1: number; storeys: number; tint: string; door: string }

export class Backdrop {
  /** True while the current room has a backdrop. */
  active = false;
  private scene = new THREE.Scene();
  private root = new THREE.Group();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private fog = new THREE.Fog('#ffffff', 60, 200);
  /** Pieces that drop on the camera's side: north (your building above the balcony) and
   *  south (the row across the way, above its ground floor). */
  private cuts: Cut[] = [];
  /** Set when the scenery is rebuilt: the first frame puts the cuts straight where they belong,
   *  as the room's walls are, rather than lowering a wing in front of the room as it opens. */
  private settleCuts = true;
  private roomMin = new THREE.Vector3();
  private roomMax = new THREE.Vector3();
  /** The terrace slab under the room, and the room's size: the neighbours' terraces copy them. */
  private base = new THREE.Box3();
  private room = { width: 6, depth: 4, height: 3 };
  /** Where the storeys under the terraces end and the street begins. */
  private front = 4.9;
  private depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });

  // street life
  /** Each walker keeps to its own stretch of pavement or lane (`lo` to `hi`). At an end out of
   *  view (`openLo`, `openHi`) they walk off and someone new comes on later; at an end in view
   *  (where the lane stops at a hedge, say) they turn round. */
  private walkers: { model: AvatarModel; x: number; y: number; z: number; dir: number; speed: number; nearGarden: boolean; lo: number; hi: number; openLo: boolean; openHi: boolean; nextArrival?: number }[] = [];
  /** The walkers' models, kept out of `root` so clearing it doesn't dispose their shared parts. */
  private walkerGroup = new THREE.Group();
  private walkerFrame = { dt: 0, time: 0, shown: 0, umbrella: false };
  private precipitation = new BackdropWeather();
  private streetY = STREET_LEVEL;
  private movers: Mover[] = [];
  private grazers: Grazer[] = [];
  /** From a balcony over the Court: the people down in it, each walking to where the server
   *  last said they are (setCourtPeople). Kept out of `root`, like the walkers. */
  private overCourt = false;
  private people = new Map<string, { model: AvatarModel; x: number; z: number; tx: number; tz: number; facing: number; sitY?: number; look: string }>();
  private peopleGroup = new THREE.Group();
  private peopleFrame = { dt: 0, time: 0, umbrella: false };
  private def: BackdropDef | null = null;
  private dummy = new THREE.Object3D();

  // drawing
  private rt: THREE.WebGLRenderTarget;
  private blurA: THREE.WebGLRenderTarget;
  private blurB: THREE.WebGLRenderTarget;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private blurMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private lastCam = new Float32Array(32);
  private lastDraw = -Infinity;
  private moving = true;
  private lastMode = backdropDebug.mode;
  private size = new THREE.Vector2();
  /** A balcony on the city's block map: the wing's own facade stands right behind the room's wall,
   *  so the room draws its wall as the facade (World: depth and shadows only), not a panel of its
   *  own that could never match the brick round it. */
  facadeIsWall = false;
  courtPaint?: PaintedCourt;
  courtPond?: Pond;

  constructor() {
    this.scene.add(this.hemi, this.sun, this.sun.target, this.root, this.walkerGroup, this.peopleGroup, this.precipitation.group);
    // The sun casts shadows round the room (full detail only): balconies, railings and slabs on
    // the facade, and the buildings on the street, so the scenery isn't lit flat.
    const sc = this.sun.shadow.camera;
    sc.left = -SHADOW_REACH; sc.right = SHADOW_REACH; sc.top = SHADOW_REACH; sc.bottom = -SHADOW_REACH; sc.near = 1; sc.far = 2 * SUN_DISTANCE;
    sc.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.05;
    this.scene.fog = this.fog;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4) });
    this.blurA = new THREE.WebGLRenderTarget(4, 4, opts);
    this.blurB = new THREE.WebGLRenderTarget(4, 4, opts);
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: null }, tDepth: { value: this.rt.depthTexture }, uStep: { value: new THREE.Vector2() },
        uInvViewProj: { value: new THREE.Matrix4() }, uBoxMin: { value: this.roomMin }, uBoxMax: { value: this.roomMax },
        uBase: { value: 0.03 }, uPerUnit: { value: 0.011 }, uMaxPx: { value: 9 }, uPxPerUnit: { value: 30 },
      },
    });
    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, fragmentShader: COMPOSITE_FRAG, depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: this.blurB.texture } },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  // ------------------------------------------------------------ building
  clear() {
    this.courtPaint?.clearPlants();
    this.courtPond?.mesh.removeFromParent();
    this.courtPond?.dispose();
    this.courtPond = undefined;
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.root.clear();
    this.cuts = [];
    this.settleCuts = true;
    this.facadeIsWall = false;
    for (const { model } of this.walkers) model.dispose();
    this.walkers = []; this.walkerGroup.clear();
    this.walkerFrame.dt = 0;
    this.movers = [];
    this.grazers = [];
    for (const p of this.people.values()) p.model.dispose();
    this.people.clear(); this.peopleGroup.clear();
    this.overCourt = false;
    this.def = null;
    this.active = false;
  }

  /** Build the scenery for a room `width` × `depth` with walls `height` tall. */
  /** Build the scenery for a room `width` × `depth` with walls `height` tall, whose terrace
   *  slab (the diorama's base) is `base`. The storeys below it step forward to the slab's
   *  front edge, so the terrace is their roof, and the neighbours' terraces match it exactly. */
  build(def: BackdropDef, address: Address, room: { width: number; depth: number; height: number; base: THREE.Box3 }, neighbours: NeighbourBalcony[] = [], court?: CourtView) {
    this.clear();
    this.def = def;
    this.active = true;
    this.moving = true;
    this.base.copy(room.base);
    this.room = room;
    this.front = room.base.max.z;
    this.roomMin.set(room.base.min.x, room.base.min.y, room.base.min.z);
    this.roomMax.set(room.base.max.x, room.height, room.base.max.z);
    const ground = def.level === 'ground';
    // The city is one map (shared/blockMap.ts): the Court is a spot in block 0's yard, the Roof
    // Terrace one on its south wing's roof, and every flat's balcony, in Pebble Court's block or in
    // Port Schelling's, one on its wing's face.
    const blockKind = !onCityMap(address.place) ? null : def.level === 'roof' ? 'roof'
      : def.enclosed && !overlooksCourt(address) ? 'court' : ground || def.level !== undefined ? null : 'balcony';
    const onBlock = blockKind === 'roof' ? rooftopSpot() : blockKind === 'court' ? courtSpot() : blockKind ? balconyAt(address) : null;
    this.streetY = STREET = onBlock ? -onBlock.y
      : def.enclosed || def.level === 'lane' ? 0 : def.level === 'roof' ? -def.storeys * S
      : ground ? -GARDEN_LANE_DROP : -floorOf(address) * S;
    this.facadeIsWall = blockKind === 'balcony' && !!onBlock;
    if (blockKind && onBlock) return this.buildBlock(def, address, onBlock, blockKind, neighbours, court);
    // A place with a map: the room is a spot on it (docs/plan-place-maps.md). A high street
    // that stands on its place's map is drawn round by the town, in the place's own style.
    const map = placeMap(address.place);
    const high = def.level === 'lane' && map?.street ? VILLAGE_STREETS.find((s) => s.id === map.street!.id) : undefined;
    if (map?.street && high && high.shape.width === room.width && high.shape.depth === room.depth) {
      const nobody = { ...map.houses[0], index: -1, x0: NaN, x1: NaN };
      return this.buildMap(placeBackdrop(address.place), map, { house: nobody, facing: 1, x0: map.street.x, wall: map.street.z, y: 0 }, true, false, true);
    }
    if (def.level === 'lane') return this.buildLane(def, address);
    const spot = map && spotFor(map, address, ground ? 'garden' : 'balcony');
    if (map && spot) return this.buildMap(def, map, spot, ground);
    const fixed = new Kit();
    // Your row: everything that stands right round the terrace, so it also goes into the
    // room's depth (see `occlude`) and the room tucks in behind it where it should.
    const near = new Kit();
    const cutKits: CutKit[] = [];
    const cutKit = (side: 'n' | 's', pivot: number, caps = fixed) => {
      let k = cutKits.find((c) => c.side === side && c.pivot === pivot);
      if (!k) cutKits.push(k = { side, pivot, body: new Kit(), roof: new Kit(), caps });
      return k;
    };
    // At ground level the room is a garden behind its house: the whole house drops when the
    // camera is north, down to its floor plan, and the neighbours have gardens, not terraces.
    const north = cutKit('n', ground ? 0 : PODIUM_TOP, near);
    const r = rng(buildingSeed(address.place, address.building) * 7 + address.bay + 1);

    // Ground: the bands from the front of the lower storeys outwards, and a wide base beyond.
    let z = this.front;
    const bandAt: { z0: number; z1: number; use: string; ground: GroundKind }[] = [];
    for (const band of def.bands) { bandAt.push({ z0: z, z1: z + band.depth, use: band.use, ground: band.ground }); z += band.depth; }
    const across = z;
    const baseKind: GroundKind = def.bands.some((b) => b.use === 'sea') ? 'w' : def.bands.some((b) => b.use === 'field') ? 'g' : 'p';
    const groundY = (use: string) => STREET + (use === 'pavement' ? 0.12 : use === 'beach' ? -0.45 : use === 'sea' ? -0.85 : 0);
    fixed.box(groundMat(baseKind), -BACKDROP_GROUND_HALF, STREET - 1.2, -BACKDROP_GROUND_HALF, BACKDROP_GROUND_HALF, groundY(baseKind === 'w' ? 'sea' : 'road') - 0.01, BACKDROP_GROUND_HALF, { w: 2, h: 2, ox: 0, oy: 0 });
    for (const b of bandAt) {
      const z1 = b.use === 'sea' ? BACKDROP_GROUND_HALF : b.z1;
      fixed.box(groundMat(b.ground), -BACKDROP_GROUND_HALF, STREET - 1, b.z0, BACKDROP_GROUND_HALF, groundY(b.use), z1, { w: 2, h: 2, ox: 0, oy: 0 });
    }
    // Kerbs where a pavement meets the road.
    const kerb = plain('#c9c2b6', 0.8);
    for (let i = 0; i < bandAt.length - 1; i++) {
      const a = bandAt[i], b = bandAt[i + 1];
      if ((a.use === 'pavement') !== (b.use === 'pavement') && (a.use === 'road' || b.use === 'road')) {
        fixed.box(kerb, -BACKDROP_GROUND_HALF, STREET - 0.2, a.z1 - 0.12, BACKDROP_GROUND_HALF, STREET + 0.14, a.z1 + 0.12);
      }
    }
    // The ground behind the building, under the far rows: as the base.
    fixed.box(groundMat(baseKind === 'w' ? 'p' : baseKind), -BACKDROP_GROUND_HALF, STREET - 1, -BACKDROP_GROUND_HALF, BACKDROP_GROUND_HALF, STREET + 0.005, this.front, { w: 2, h: 2, ox: 0, oy: 0 });

    // Your building and its neighbours along the street, each bay with a terrace on the roof
    // of the storeys below.
    const row = this.row(def, address);
    for (const bd of row) {
      if (ground) {
        near.box(plain('#9c7d5a', 0.95), bd.x0, STREET, GARDEN_FRONT - def.depth, bd.x1, 0, GARDEN_FRONT);
        this.building(north.body, north, def, bd, address, -1, GARDEN_FRONT, { garden: true });
      } else this.building(near, north, def, bd, address, -1, FZ, { podium: this.front });
    }
    // Next door's terraces (or gardens): as their owners set them out where someone lives there
    // (the server sends those near enough), seeded dressing where nobody does.
    const theirs: THREE.Object3D[] = [];
    for (const bd of row) for (let bay = 0; bay < def.baysPerBuilding; bay++) {
      if (bd.b === address.building && bay === address.bay) continue; // that one is yours: the room itself
      const shift = bd.x0 + bay * BW - BAY_START, r2 = rng(buildingSeed(address.place, bd.b) + bay * 977);
      const nb = neighbours.find((n) => n.building === bd.b && n.bay === bay);
      if (ground) this.neighbourGarden(near, north.body, shift, r2, !nb);
      else this.neighbourTerrace(near, north.body, shift, r2, !nb);
      if (nb) theirs.push(...this.neighbourPieces(nb.items, shift));
    }
    const groundTop = STREET + S;
    let southCut = false;

    // Across the way.
    if (def.opposite.kind === 'shops' || def.opposite.kind === 'terrace') {
      const opp = row.map((bd, i) => ({ ...bd, b: 1000 + bd.b, tint: def.opposite.tints[(buildingSeed(address.place, bd.b + 500) + i) % def.opposite.tints.length],
        storeys: def.storeys + (buildingSeed(address.place, bd.b * 3 + 11) % (def.storeysVary + 1)) }));
      // Only what could hide the balcony needs to drop: work it out from the gap.
      const room = this.roomMax.z;
      for (const bd of opp) {
        const top = STREET + bd.storeys * S + (def.facade.roof === 'flat' ? 0.6 : def.depth * 0.38);
        const cut = top > SIGHT * (across - room) - 0.5;
        southCut ||= cut;
        this.building(fixed, cut ? cutKit('s', groundTop) : null, def, bd, address, 1, across, { shops: def.opposite.kind === 'shops' });
      }
    }
    // Rows further off, behind your building and behind the far side, just to fill the view.
    // From the north everything in front drops, so your building's cut isn't left alone; the
    // far side drops only where it has to.
    if (def.bands.every((b) => b.use !== 'field')) {
      const behind = FZ - def.depth - 5.5;
      const back = cutKit('n', groundTop);
      this.farRow(fixed, back, def, address, row, behind, -1, 0);
      this.farRow(fixed, back, def, address, row, behind - def.depth - 6, -1, 1);
      if (def.opposite.kind !== 'none') this.farRow(fixed, southCut ? cutKit('s', groundTop) : null, def, address, row, across + def.depth + 5, 1, 2);
    }

    this.streetThings(fixed, def, address, bandAt, row, r);

    this.root.add(fixed.build());
    const occluders = [near.build()];
    this.root.add(occluders[0]);
    for (const k of cutKits) {
      const body = k.body.build(k.pivot), roof = k.roof.build(k.pivot);
      const box = new THREE.Box3().setFromObject(body);
      const height = Math.max(0.5, box.max.y - k.pivot);
      this.root.add(body, roof);
      this.cuts.push({ side: k.side, body, roof, stub: STUB / height, cut: 1 });
      if (k === north) {
        // Next door's own pieces drop with their terraces.
        for (const obj of theirs) { obj.position.y -= k.pivot; body.add(obj); }
        occluders.push(body, roof);
      }
    }
    for (const g of occluders) g.traverse((o) => o.layers.enable(OCCLUDE_LAYER));
    this.buildLife(def, bandAt, address);
  }

  /** A home's balcony or garden as a spot on its place's map (shared/placeMaps.ts). The map is
   *  built in its own frame, then turned and moved so the spot is where the room is.
   *
   *  Seen from all four sides, by rule: each piece is sorted by where it stands from the room
   *  (behind its wall is north, past its edge south, otherwise east or west), and drops when
   *  its side faces the camera if it's taller above the room's floor than the sight line allows
   *  at its distance. It drops to just under the room's floor (to the ground behind a garden),
   *  where a floor-plan cap shows. */
  private buildMap(def: BackdropDef, map: PlaceMap, spot: MapSpot, garden: boolean, whole = false, street = false) {
    const f = spot.facing;
    // The room's frame: its wall where the spot's wall is; a balcony's sits at the building's
    // front face (FZ), a garden's at the house's back wall (GARDEN_FRONT).
    const wallZ = garden ? GARDEN_FRONT : FZ;
    const O = new THREE.Vector3(spot.x0, spot.y, spot.wall - f * wallZ);
    const toRoom = (x: number, z: number): [number, number] => [f * (x - O.x), f * (z - O.z)];
    const yard = new THREE.Group();
    yard.rotation.y = f > 0 ? 0 : Math.PI;
    yard.position.set(-f * O.x, -O.y, -f * O.z);
    // Where each cut drops to, in the map's frame, and the room's footprint in its own.
    const pivot = O.y + (garden ? 0 : PODIUM_TOP);
    const room = { x0: -0.4, x1: this.room.width + 0.4, z0: wallZ - 0.05, z1: this.room.depth + 0.35 };
    const ground = new Kit();
    const cutaway = new Cutaway({ toRoom, room, floor: O.y, pivotOf: () => pivot, whole });
    // Only what's near the room is built; the explorer builds the lot.
    const R = whole ? 1e4 : BACKDROP_GROUND_HALF + 20;

    const cutFor = (x0: number, z0: number, x1: number, z1: number, top: number) => cutaway.side({ x0, z0, x1, z1 }, top);
    const piece = (x0: number, z0: number, x1: number, z1: number, top: number) => cutaway.piece({ x0, z0, x1, z1 }, top);
    const nearby = (x0: number, z0: number, x1: number, z1: number) => x1 > O.x - R && x0 < O.x + R && z1 > O.z - R && z0 < O.z + R;

    // The ground: grass everywhere, then the streets, side streets, back lanes and greens, and
    // each plot's garden or yard.
    const flat = { w: 2, h: 2, ox: 0, oy: 0 };
    ground.box(groundMat('g'), O.x - R, -1.2, O.z - R, O.x + R, -0.02, O.z + R, flat);
    // Standing on the high street itself, its own ground is the room's: the map's leaves a hole.
    const hole = street && map.street ? { x0: map.street.x, z0: map.street.z, x1: map.street.x + this.room.width, z1: map.street.z + this.room.depth } : null;
    const outside = <B extends { x0: number; x1: number; z0: number; z1: number }>(b: B): B[] => {
      if (!hole || b.x1 <= hole.x0 || b.x0 >= hole.x1 || b.z1 <= hole.z0 || b.z0 >= hole.z1) return [b];
      return [
        { ...b, z1: Math.min(b.z1, hole.z0) }, { ...b, z0: Math.max(b.z0, hole.z1) },
        { ...b, z0: Math.max(b.z0, hole.z0), z1: Math.min(b.z1, hole.z1), x1: Math.min(b.x1, hole.x0) },
        { ...b, z0: Math.max(b.z0, hole.z0), z1: Math.min(b.z1, hole.z1), x0: Math.max(b.x0, hole.x1) },
      ].filter((r) => r.x1 - r.x0 > 0.01 && r.z1 - r.z0 > 0.01);
    };
    for (const band of map.bands) for (const b of outside(band)) {
      if (!nearby(b.x0, b.z0, b.x1, b.z1)) continue;
      // Lanes and tracks sit just over the grass laid under everything, below the gardens.
      const y = b.use === 'pavement' ? 0.12 : b.use === 'lane' || b.use === 'track' ? MAP_LANE_Y : 0.004;
      ground.box(groundMat(b.kind), Math.max(b.x0, O.x - R), -1, Math.max(b.z0, O.z - R), Math.min(b.x1, O.x + R), y, Math.min(b.z1, O.z + R), flat);
    }
    const kind = def.facade.kind, trim = def.facade.trim;
    const slab = plain('#cbc3b8', 0.85), metal = plain('#5f6b66', 0.5, 0.4), cap = plain('#e9e1d2', 0.8);
    const fence = plain('#9a7a55', 0.9), ledge = plain(trim, 0.8), stone = plain('#cfc4ae', 0.9);
    const slate = plain(def.facade.roof === 'tile' ? '#a85f43' : '#5f6872', 0.8);
    const sectionCap = (x0: number, z0: number, x1: number, z1: number) => cutaway.sectionCap({ x0, z0, x1, z1 }, null);
    /** A tree, its trunk and its crown. */
    /** A tree of its kind (shared/placeMaps.ts: MAP_TREES), its crown by the kind's shape.
     *  Trees go whole when their side faces the camera, as roofs do, rather than squashing. */
    const tree = (mt: MapTree) => {
      const def = MAP_TREES[mt.kind], H = treeHeight(mt), R = def.spread * (0.9 + mt.size * 0.2);
      const { x: tx, z: tz } = mt;
      const t = piece(tx - R, tz - R, tx + R, tz + R, H);
      const leaves = leafy(def.leaf, def.deciduous ? 'deciduous' : 'evergreen'), bark = plain(def.trunk, 0.9);
      const blob = (r: number, x: number, y: number, z: number, sy = 1) => {
        const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, sy, 1); g.translate(x, y, z); t.add(leaves, g, true);
      };
      const trunk = (r: number, top: number) => {
        const g = new THREE.CylinderGeometry(r * 0.75, r, top, 7); g.translate(tx, top / 2, tz); t.add(bark, g, true);
      };
      switch (def.crown) {
        case 'broad': // an oak: a thick trunk and a wide, lumpy crown
          trunk(0.24, H * 0.55);
          blob(R * 0.62, tx, H - R * 0.7, tz, 0.85);
          blob(R * 0.5, tx + R * 0.45, H - R * 0.95, tz + R * 0.2, 0.85);
          blob(R * 0.5, tx - R * 0.42, H - R * 0.9, tz - R * 0.25, 0.85);
          blob(R * 0.45, tx + R * 0.1, H - R * 0.85, tz - R * 0.5, 0.85);
          break;
        case 'oval': // a lime or a plane: a tall trunk and a tall rounded crown
          trunk(0.18, H * 0.5);
          blob(R * 0.85, tx, H - R * 1.15, tz, 1.35);
          blob(R * 0.55, tx + R * 0.35, H - R * 1.6, tz - R * 0.3);
          break;
        case 'narrow': // a birch: a pale trunk with dark marks, a slim crown in two lumps
          trunk(0.1, H * 0.75);
          for (const y of [0.3, 0.45, 0.6]) t.add(plain('#3d3a36', 0.9), boxGeo(tx - 0.11, H * y, tz - 0.11, tx + 0.11, H * y + 0.08, tz + 0.11), true);
          blob(R * 0.75, tx, H - R * 1.6, tz, 1.4);
          blob(R * 0.6, tx + R * 0.15, H - R * 0.6, tz - R * 0.1, 1.3);
          break;
        case 'cone': { // a pine or a yew: a dark cone, in two tiers for the tall ones
          const tall = H > 4.6;
          trunk(tall ? 0.14 : 0.18, tall ? H * 0.45 : H * 0.25);
          const tiers = tall ? [[H * 0.35, H * 0.4, R], [H * 0.62, H * 0.38, R * 0.72]] : [[H * 0.15, H * 0.85, R]];
          for (const [y, h, r] of tiers) {
            const g = new THREE.ConeGeometry(r, h, 7); g.translate(tx, y + h / 2, tz); t.add(leaves, g, true);
          }
          break;
        }
        case 'small': // an apple or a cherry: a short trunk, a round crown, fruit or blossom
          trunk(0.12, H * 0.45);
          blob(R * 0.8, tx, H - R * 0.8, tz, 0.9);
          if (def.fruit) for (let k = 0; k < 5; k++) {
            const a = k * 1.26 + mt.size * 3, f = new THREE.IcosahedronGeometry(0.11, 0);
            f.translate(tx + Math.cos(a) * R * 0.72, H - R * 0.8 + ((k % 3) - 1) * 0.3, tz + Math.sin(a) * R * 0.72);
            t.add(plain(def.fruit, 0.7), f, true);
          }
          break;
        case 'weeping': // a willow: a thick trunk, a rounded top, and long fronds hanging down all round
          trunk(0.22, H * 0.6);
          blob(R * 0.62, tx, H - R * 0.55, tz, 0.75);
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2 + mt.size * 2;
            blob(R * 0.34, tx + Math.cos(a) * R * 0.66, H - R * 1.35, tz + Math.sin(a) * R * 0.66, 2.1);
          }
          break;
      }
    };
    /** A length of the low garden hedge, as round your own garden. */
    const hedgeMat = leafy('#80aa66', 'evergreen');
    const hedgeGeo = (x0: number, z0: number, x1: number, z1: number) => {
      const g = new RoundedBoxGeometry(x1 - x0, HEDGE_H, z1 - z0, 2, 0.16);
      g.translate((x0 + x1) / 2, HEDGE_H / 2, (z0 + z1) / 2);
      return g;
    };
    /** Something in a neighbour's garden or a shop's yard (shared/placeMaps.ts: yardThings). */
    const timber = plain('#8a6d52', 0.9), darkTimber = plain('#5d4a3a', 0.9), felt = plain('#4a4f55', 0.85), soil = plain('#6b4f3a', 0.95);
    const greens = leafy('#6f9a58'), clump = leafy('#5e8a4c');
    const cloths = ['#e9e1d2', '#b8483e', '#3e5c8a', '#d9a441', '#8fb0a0', '#c98a9a'];
    const TOPS: Record<GreenThingKind, number> = {
      shed: 2.1, 'washing-line': 1.8, 'veg-beds': 0.5, table: 0.9, 'flower-border': 0.45, compost: 0.9, bins: 1.05, crates: 1.1,
      'climbing-frame': 2.2, 'court-markings': 0.05, 'bike-shelter': 2.1, bandstand: 4.2, memorial: 3.2, bench: 0.95, 'flower-bed': 0.5, bin: 0.85, 'water-butt': 1,
      'field-shelter': 2.4, horse: 1.75, sheep: 0.8, cow: 1.45, trough: 0.6, pavilion: 3.4, 'cricket-square': 0.05, 'field-gate': 1.15, stile: 1.1, footbridge: 1.1, reeds: 1.0,
    };
    /** A grazing animal, its body along the longer side of its box, its head at the end its
     *  `rot` faces: legs, a body, a neck and a head, in its coat's colours. */
    type Boxes = { box: (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => void };
    const animal = (k: Boxes, t: GreenThing, coat: string, head: string, legH: number, bodyH: number, patches = false) => {
      const alongX = t.x1 - t.x0 >= t.z1 - t.z0;
      const rot = ((t.rot ?? 0) % 4 + 4) % 4;
      const ahead = alongX ? (rot === 3 ? -1 : 1) : (rot === 2 ? -1 : 1);
      const [l0, l1, w0, w1] = alongX ? [t.x0, t.x1, t.z0, t.z1] : [t.z0, t.z1, t.x0, t.x1];
      const len = l1 - l0, wid = w1 - w0;
      const b0 = ahead > 0 ? l0 : l0 + len * 0.22, b1 = ahead > 0 ? l1 - len * 0.22 : l1;
      const at = (a0: number, y0: number, c0: number, a1: number, y1: number, c1: number, m: THREE.Material) =>
        alongX ? k.box(m, a0, y0, c0, a1, y1, c1) : k.box(m, c0, y0, a0, c1, y1, a1);
      const fur = plain(coat, 0.95), dark = plain(head, 0.9);
      at(b0, legH, w0, b1, legH + bodyH, w1, fur);
      if (patches) at(b0 + (b1 - b0) * 0.3, legH + bodyH * 0.35, w0 - 0.01, b0 + (b1 - b0) * 0.6, legH + bodyH + 0.01, w1 + 0.01, dark);
      for (const a of [b0 + 0.08, b1 - 0.2]) for (const c of [w0 + 0.06, w1 - 0.18]) at(a, 0, c, a + 0.12, legH, c + 0.12, dark);
      // The neck and head, out past the body at its front end.
      const front = ahead > 0 ? b1 : b0, hl = len * 0.22, mid = (w0 + w1) / 2;
      const [n0, n1] = ahead > 0 ? [front - 0.05, front + hl * 0.5] : [front - hl * 0.5, front + 0.05];
      at(n0, legH + bodyH * 0.6, mid - wid * 0.22, n1, legH + bodyH * 1.25, mid + wid * 0.22, fur);
      const [h0, h1] = ahead > 0 ? [front + hl * 0.35, front + hl] : [front - hl, front - hl * 0.35];
      at(h0, legH + bodyH * 0.85, mid - wid * 0.25, h1, legH + bodyH * 1.35, mid + wid * 0.25, dark);
    };
    /** A horse, sheep or cow, its coat picked by `n`. */
    const beast = (k: Boxes, t: GreenThing, n: number) => {
      if (t.kind === 'horse') animal(k, t, ['#7a4e32', '#5d3a26', '#a8a29a'][Math.abs(n) % 3], '#3d2c22', 0.85, 0.62);
      else if (t.kind === 'sheep') animal(k, t, '#ece6d8', '#3d3a36', 0.3, 0.42);
      else if (n % 2) animal(k, t, '#f2efe8', '#2f2b28', 0.62, 0.72, true);
      else animal(k, t, '#8a5a3c', '#5d3a26', 0.62, 0.72);
    };
    /** An animal that wanders its field: its own model, built facing +x round its middle, moved
     *  and turned every frame (`update`). Only where nothing near it ever has to drop for the
     *  room; anywhere else it stands still, built in with the rest. */
    const grazer = (t: GreenThing, n: number, roam: { x0: number; x1: number; z0: number; z1: number }) => {
      if (cutFor(roam.x0, roam.z0, roam.x1, roam.z1, TOPS[t.kind])) return false;
      const len = Math.max(t.x1 - t.x0, t.z1 - t.z0), wid = Math.min(t.x1 - t.x0, t.z1 - t.z0);
      const kit = new Kit();
      beast(kit, { kind: t.kind, x0: -len / 2, x1: len / 2, z0: -wid / 2, z1: wid / 2, rot: 1 }, n);
      const obj = kit.build();
      obj.traverse((o) => o.layers.enable(OCCLUDE_LAYER));
      const x = (t.x0 + t.x1) / 2, z = (t.z0 + t.z1) / 2;
      const rot = ((t.rot ?? 0) % 4 + 4) % 4, alongX = t.x1 - t.x0 >= t.z1 - t.z0;
      const [hx, hz] = alongX ? [rot === 3 ? -1 : 1, 0] : [0, rot === 2 ? -1 : 1];
      const heading = Math.atan2(-hz, hx);
      obj.position.set(x, 0, z);
      obj.rotation.y = heading;
      yard.add(obj);
      const speed = t.kind === 'horse' ? 0.35 : t.kind === 'cow' ? 0.18 : 0.24;
      this.grazers.push(makeGrazer(obj, roam, len, speed));
      return true;
    };
    const yardThing = (t: GreenThing, n: number) => {
      const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2;
      const k = piece(t.x0, t.z0, t.x1, t.z1, TOPS[t.kind]);
      switch (t.kind) {
        case 'bench': { // the park bench that stands on the high street
          const fd = FURNITURE['park-bench'];
          if (!fd) break;
          const obj = buildFurniture(fd, { shadows: true });
          obj.position.set(cx, 0, cz);
          obj.rotation.y = ((t.rot ?? 0) * Math.PI) / 2;
          k.object(obj);
          break;
        }
        case 'bandstand': { // an eight-sided stand: a stone plinth, posts, and a green roof
          // The plinth and deck are low enough to stay when the posts and roof drop.
          const r = (t.x1 - t.x0) / 2, base = piece(t.x0, t.z0, t.x1, t.z1, 0.56);
          const plinth = new THREE.CylinderGeometry(r, r, 0.5, 8); plinth.translate(cx, 0.25, cz);
          base.add(plain('#d8cfbf', 0.9), plinth);
          const deck = new THREE.CylinderGeometry(r - 0.1, r - 0.1, 0.06, 8); deck.translate(cx, 0.53, cz);
          base.add(timber, deck);
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + Math.PI / 8, px = cx + Math.cos(a) * (r - 0.35), pz = cz + Math.sin(a) * (r - 0.35);
            k.box(plain('#e9e1d2', 0.6), px - 0.06, 0.5, pz - 0.06, px + 0.06, 3.0, pz + 0.06);
            if (i % 2) k.box(plain('#e9e1d2', 0.6), px - 0.04, 0.95, pz - 0.04, px + 0.04, 1.0, pz + 0.04);
          }
          const roof = new THREE.ConeGeometry(r + 0.3, 1.1, 8); roof.rotateY(Math.PI / 8); roof.translate(cx, 3.55, cz);
          k.add(plain('#5f8a76', 0.6, 0.2), roof, true);
          const tip = new THREE.SphereGeometry(0.14, 8, 6); tip.translate(cx, 4.15, cz);
          k.add(plain(PAL.brass, 0.4, 0.6), tip, true);
          break;
        }
        case 'memorial': // a stepped stone plinth and a tall shaft
          k.box(plain('#cfc4ae', 0.9), t.x0, 0, t.z0, t.x1, 0.25, t.z1);
          k.box(plain('#cfc4ae', 0.9), t.x0 + 0.35, 0.25, t.z0 + 0.35, t.x1 - 0.35, 0.5, t.z1 - 0.35);
          k.box(plain('#d8cfbf', 0.9), cx - 0.4, 0.5, cz - 0.4, cx + 0.4, 1.2, cz + 0.4);
          k.box(plain('#d8cfbf', 0.9), cx - 0.22, 1.2, cz - 0.22, cx + 0.22, 3.0, cz + 0.22);
          k.box(plain('#d8cfbf', 0.9), cx - 0.32, 3.0, cz - 0.32, cx + 0.32, 3.2, cz + 0.32);
          break;
        case 'flower-bed': { // a raised bed, edged in stone, full of flowers
          k.box(plain('#cfc4ae', 0.9), t.x0, 0, t.z0, t.x1, 0.18, t.z1);
          k.box(soil, t.x0 + 0.12, 0.18, t.z0 + 0.12, t.x1 - 0.12, 0.2, t.z1 - 0.12);
          const flowers = ['#d9667a', '#f4dc6b', '#e9e1d2', '#a77bc0', '#e8915a'];
          let i = 0;
          for (let x = t.x0 + 0.35; x < t.x1 - 0.2; x += 0.45) for (let z = t.z0 + 0.35; z < t.z1 - 0.2; z += 0.45, i++) {
            k.box(clump, x - 0.18, 0.2, z - 0.18, x + 0.18, 0.36, z + 0.18);
            if ((n + i) % 3 !== 2) k.box(plain(flowers[(Math.abs(n) + i) % flowers.length], 0.8), x - 0.09, 0.36, z - 0.09, x + 0.09, 0.46, z + 0.09);
          }
          break;
        }
        case 'bin':
          k.box(plain('#2f4a3a', 0.6, 0.2), t.x0 + 0.05, 0, t.z0 + 0.05, t.x1 - 0.05, 0.8, t.z1 - 0.05);
          k.box(plain('#2f3437', 0.6), t.x0, 0.8, t.z0, t.x1, 0.85, t.z1);
          break;
        case 'water-butt': {
          const g = new THREE.CylinderGeometry(0.34, 0.3, 0.95, 10); g.translate(cx, 0.48, cz);
          k.add(plain('#3f5a48', 0.6), g);
          break;
        }
        case 'court-markings': { // painted lines on the playground: a court and a hopscotch
          const line = plain('#f4efe3', 0.7), y = 0.012, wl = 0.08;
          k.box(line, t.x0, 0, t.z0, t.x1, y, t.z0 + wl); k.box(line, t.x0, 0, t.z1 - wl, t.x1, y, t.z1);
          k.box(line, t.x0, 0, t.z0, t.x0 + wl, y, t.z1); k.box(line, t.x1 - wl, 0, t.z0, t.x1, y, t.z1);
          k.box(line, cx - wl / 2, 0, t.z0, cx + wl / 2, y, t.z1);
          const ring = new THREE.RingGeometry(0.9, 0.98, 24); ring.rotateX(-Math.PI / 2); ring.translate(cx, y, cz);
          k.add(line, ring);
          break;
        }
        case 'climbing-frame': { // a red frame of bars, a platform, and a slide down one side
          const bar = plain('#b8483e', 0.5, 0.3), w = t.x1 - t.x0;
          for (const x of [t.x0 + 0.1, t.x1 - 0.1]) for (const z of [t.z0 + 0.1, t.z1 - 0.1]) k.box(bar, x - 0.05, 0, z - 0.05, x + 0.05, 2.0, z + 0.05);
          for (const y of [0.7, 1.4, 2.0]) {
            k.box(bar, t.x0 + 0.1, y - 0.04, t.z0 + 0.06, t.x1 - 0.1, y + 0.04, t.z0 + 0.14);
            k.box(bar, t.x0 + 0.1, y - 0.04, t.z1 - 0.14, t.x1 - 0.1, y + 0.04, t.z1 - 0.06);
          }
          k.box(timber, t.x0 + 0.1, 1.2, t.z0 + 0.1, t.x0 + w * 0.55, 1.28, t.z1 - 0.1);
          const slide = new THREE.BoxGeometry(0.6, 0.06, 2.2); slide.rotateX(0.55); slide.translate(t.x1 - 0.5, 0.65, cz);
          k.add(plain('#d9a441', 0.5), slide);
          break;
        }
        case 'bike-shelter': // a lean-to roof on posts, bikes beneath
          for (const x of [t.x0 + 0.1, t.x1 - 0.1]) for (const z of [t.z0 + 0.1, t.z1 - 0.1]) k.box(metal, x - 0.04, 0, z - 0.04, x + 0.04, z === t.z0 + 0.1 ? 2.0 : 1.7, z + 0.04);
          k.add(plain('#cfe0e6', 0.3), boxGeo(t.x0 - 0.1, 1.95, t.z0 - 0.1, t.x1 + 0.1, 2.05, t.z1 + 0.1), true);
          for (let x = t.x0 + 0.5; x < t.x1 - 0.3; x += 0.6) k.box(plain(cloths[Math.abs(Math.round(x * 3 + n)) % cloths.length], 0.6), x - 0.03, 0.2, cz - 0.55, x + 0.03, 0.85, cz + 0.55);
          break;
        case 'shed':
          k.box(timber, t.x0, 0, t.z0, t.x1, 1.85, t.z1);
          k.add(felt, boxGeo(t.x0 - 0.12, 1.85, t.z0 - 0.12, t.x1 + 0.12, 2.0, t.z1 + 0.12), true);
          for (const [a, b] of [[t.z0 - 0.03, t.z0], [t.z1, t.z1 + 0.03]]) {
            k.box(darkTimber, cx - 0.36, 0, a, cx + 0.36, 1.6, b);
            k.box(plain('#cfe0e6', 0.3), t.x1 - 0.7, 1.0, a, t.x1 - 0.25, 1.45, b);
          }
          break;
        case 'washing-line': {
          for (const z of [t.z0 + 0.05, t.z1 - 0.05]) k.box(darkTimber, cx - 0.04, 0, z - 0.04, cx + 0.04, 1.8, z + 0.04);
          k.box(plain('#e9e1d2', 0.6), cx - 0.012, 1.74, t.z0 + 0.05, cx + 0.012, 1.76, t.z1 - 0.05);
          const len = t.z1 - t.z0, count = 2 + (Math.abs(n) % 3);
          for (let i = 0; i < count; i++) {
            const z = t.z0 + len * ((i + 1) / (count + 1)), half = 0.2 + ((n + i) % 3) * 0.08, drop = 0.4 + ((n + i * 2) % 3) * 0.12;
            k.box(plain(cloths[(Math.abs(n) + i) % cloths.length], 0.9), cx - 0.02, 1.74 - drop, z - half, cx + 0.02, 1.74, z + half);
          }
          break;
        }
        case 'veg-beds':
          for (const [a, b] of [[t.x0, cx - 0.3], [cx + 0.3, t.x1]]) {
            k.box(timber, a, 0, t.z0, b, 0.3, t.z1);
            k.box(soil, a + 0.08, 0.3, t.z0 + 0.08, b - 0.08, 0.32, t.z1 - 0.08);
            for (let x = a + 0.35; x < b - 0.2; x += 0.55) k.box(greens, x - 0.15, 0.32, t.z0 + 0.2, x + 0.15, 0.5, t.z1 - 0.2);
          }
          break;
        case 'table':
          k.box(timber, cx - 0.45, 0.68, cz - 0.45, cx + 0.45, 0.74, cz + 0.45);
          k.box(darkTimber, cx - 0.05, 0, cz - 0.05, cx + 0.05, 0.68, cz + 0.05);
          for (const s of [-1, 1]) {
            k.box(timber, cx + s * 0.75 - 0.2, 0.4, cz - 0.2, cx + s * 0.75 + 0.2, 0.45, cz + 0.2);
            k.box(timber, cx + s * 0.95 - 0.03, 0.45, cz - 0.2, cx + s * 0.95 + 0.03, 0.9, cz + 0.2);
            k.box(darkTimber, cx + s * 0.75 - 0.03, 0, cz - 0.03, cx + s * 0.75 + 0.03, 0.4, cz + 0.03);
          }
          break;
        case 'flower-border': {
          k.box(soil, t.x0, 0, t.z0, t.x1, 0.1, t.z1);
          const flowers = ['#d9667a', '#f4dc6b', '#e9e1d2', '#a77bc0', '#e8915a'];
          for (let z = t.z0 + 0.3, i = 0; z < t.z1 - 0.2; z += 0.5, i++) {
            k.box(clump, cx - 0.28, 0.1, z - 0.22, cx + 0.28, 0.32, z + 0.22);
            if ((n + i) % 3 !== 2) k.box(plain(flowers[(Math.abs(n) + i) % flowers.length], 0.8), cx - 0.12, 0.32, z - 0.1, cx + 0.12, 0.44, z + 0.1);
          }
          break;
        }
        case 'compost':
          k.box(darkTimber, t.x0 + 0.05, 0, t.z0 + 0.05, t.x1 - 0.05, 0.85, t.z1 - 0.05);
          k.box(soil, t.x0 + 0.12, 0.85, t.z0 + 0.12, t.x1 - 0.12, 0.88, t.z1 - 0.12);
          break;
        case 'bins':
          for (const [a, b] of [[t.x0 + 0.05, cx - 0.1], [cx + 0.1, t.x1 - 0.05]]) {
            k.box(plain(n % 2 ? '#3f5a48' : '#3f4a5a', 0.7), a, 0, t.z0 + 0.05, b, 0.95, t.z1 - 0.05);
            k.box(plain('#2f3437', 0.7), a - 0.03, 0.95, t.z0 + 0.02, b + 0.03, 1.03, t.z1 - 0.02);
          }
          break;
        case 'crates':
          k.box(timber, t.x0, 0, t.z0, cx - 0.05, 0.5, t.z1);
          k.box(darkTimber, cx + 0.05, 0, t.z0, t.x1, 0.5, t.z1);
          k.box(timber, t.x0 + 0.3, 0.5, t.z0 + 0.1, t.x1 - 0.3, 1.0, t.z1 - 0.1);
          break;
        // ---- out in the country (shared/placeMaps.ts: OUTSKIRTS)
        case 'horse': case 'sheep': case 'cow':
          beast(k, t, n);
          break;
        case 'trough':
          k.box(plain('#8d969b', 0.45, 0.5), t.x0, 0, t.z0, t.x1, 0.55, t.z1);
          k.box(plain('#5f93a8', 0.2), t.x0 + 0.06, 0.55, t.z0 + 0.06, t.x1 - 0.06, 0.56, t.z1 - 0.06);
          break;
        case 'field-shelter': { // a timber shelter, open on the side it faces, under a felt roof
          const rot = ((t.rot ?? 0) % 4 + 4) % 4, W = 0.1, H = 2.2;
          if (rot !== 2) k.box(timber, t.x0, 0, t.z0, t.x1, H, t.z0 + W);
          if (rot !== 0) k.box(timber, t.x0, 0, t.z1 - W, t.x1, H, t.z1);
          if (rot !== 3) k.box(timber, t.x0, 0, t.z0, t.x0 + W, H, t.z1);
          if (rot !== 1) k.box(timber, t.x1 - W, 0, t.z0, t.x1, H, t.z1);
          k.add(felt, boxGeo(t.x0 - 0.2, H, t.z0 - 0.2, t.x1 + 0.2, H + 0.18, t.z1 + 0.2), true);
          break;
        }
        case 'pavilion': { // a small white weatherboarded pavilion with a veranda on its face
          const rot = ((t.rot ?? 0) % 4 + 4) % 4, white = plain('#efe9dc', 0.8), V = 1.1;
          const body = { ...t };
          if (rot === 0) body.z1 -= V; else if (rot === 2) body.z0 += V; else if (rot === 1) body.x1 -= V; else body.x0 += V;
          k.box(white, body.x0, 0, body.z0, body.x1, 2.4, body.z1);
          k.box(timber, t.x0, 0, t.z0, t.x1, 0.2, t.z1);
          for (const [px, pz] of [[t.x0 + 0.1, t.z0 + 0.1], [t.x1 - 0.1, t.z0 + 0.1], [t.x0 + 0.1, t.z1 - 0.1], [t.x1 - 0.1, t.z1 - 0.1]]) k.box(white, px - 0.06, 0.2, pz - 0.06, px + 0.06, 2.4, pz + 0.06);
          k.add(plain('#3f5a48', 0.7), boxGeo(t.x0 - 0.3, 2.4, t.z0 - 0.3, t.x1 + 0.3, 2.62, t.z1 + 0.3), true);
          k.add(plain('#3f5a48', 0.7), boxGeo(cx - 1.2, 2.62, cz - 0.9, cx + 1.2, 2.95, cz + 0.9), true);
          k.add(white, boxGeo(cx - 0.3, 2.95, cz - 0.3, cx + 0.3, 3.4, cz + 0.3), true);
          break;
        }
        case 'cricket-square': {
          k.box(plain('#d8cf9a', 0.95), t.x0, 0, t.z0, t.x1, 0.02, t.z1);
          const line = plain('#f4efe3', 0.7), alongX = t.x1 - t.x0 > t.z1 - t.z0;
          for (const f of [0.12, 0.88]) {
            if (alongX) { const x = t.x0 + (t.x1 - t.x0) * f; k.box(line, x - 0.03, 0.02, t.z0, x + 0.03, 0.03, t.z1); }
            else { const z = t.z0 + (t.z1 - t.z0) * f; k.box(line, t.x0, 0.02, z - 0.03, t.x1, 0.03, z + 0.03); }
          }
          break;
        }
        case 'field-gate': { // a five-bar gate across the gap, on a post at each end
          const alongX = t.x1 - t.x0 >= t.z1 - t.z0, c = alongX ? cz : cx;
          const post = (a: number) => (alongX ? k.box(darkTimber, a - 0.09, 0, c - 0.09, a + 0.09, 1.15, c + 0.09) : k.box(darkTimber, c - 0.09, 0, a - 0.09, c + 0.09, 1.15, a + 0.09));
          const [a0, a1] = alongX ? [t.x0, t.x1] : [t.z0, t.z1];
          post(a0 + 0.09); post(a1 - 0.09);
          for (let i = 0; i < 5; i++) {
            const y = 0.2 + i * 0.2;
            if (alongX) k.box(plain('#b9ab8e', 0.8), a0 + 0.18, y, c - 0.03, a1 - 0.18, y + 0.07, c + 0.03);
            else k.box(plain('#b9ab8e', 0.8), c - 0.03, y, a0 + 0.18, c + 0.03, y + 0.07, a1 - 0.18);
          }
          break;
        }
        case 'stile': { // two posts, a step, and a rail over the top
          const alongX = t.x1 - t.x0 >= t.z1 - t.z0, c = alongX ? cz : cx;
          const [a0, a1] = alongX ? [t.x0, t.x1] : [t.z0, t.z1];
          const bar = (b0: number, y0: number, b1: number, y1: number, w: number) =>
            (alongX ? k.box(darkTimber, b0, y0, c - w, b1, y1, c + w) : k.box(darkTimber, c - w, y0, b0, c + w, y1, b1));
          bar(a0 + 0.1, 0, a0 + 0.26, 1.1, 0.08); bar(a1 - 0.26, 0, a1 - 0.1, 1.1, 0.08);
          bar(a0 + 0.26, 0.38, a1 - 0.26, 0.45, 0.16);
          bar(a0 + 0.26, 0.9, a1 - 0.26, 0.98, 0.04);
          break;
        }
        case 'footbridge': { // a plank deck over the stream with a handrail each side
          const alongX = t.x1 - t.x0 >= t.z1 - t.z0;
          k.box(timber, t.x0, 0.12, t.z0 + 0.2, t.x1, 0.28, t.z1 - 0.2);
          for (const side of [0, 1]) {
            const c = side ? (alongX ? t.z1 - 0.3 : t.x1 - 0.3) : (alongX ? t.z0 + 0.3 : t.x0 + 0.3);
            const [a0, a1] = alongX ? [t.x0, t.x1] : [t.z0, t.z1];
            for (let a = a0 + 0.1; a <= a1 - 0.05; a += 1.2) (alongX ? k.box(darkTimber, a - 0.05, 0.28, c - 0.05, a + 0.05, 1.05, c + 0.05) : k.box(darkTimber, c - 0.05, 0.28, a - 0.05, c + 0.05, 1.05, a + 0.05));
            if (alongX) k.box(darkTimber, a0, 1.0, c - 0.05, a1, 1.08, c + 0.05); else k.box(darkTimber, c - 0.05, 1.0, a0, c + 0.05, 1.08, a1);
          }
          break;
        }
        case 'reeds': { // a clump of reeds, a few with bulrush heads
          const reed = leafy('#7d9a52');
          for (let i = 0; i < 6; i++) {
            const a = i * 1.05 + n, px = cx + Math.cos(a) * 0.18, pz = cz + Math.sin(a) * 0.18, h = 0.65 + ((n + i) % 3) * 0.13;
            k.box(reed, px - 0.025, 0, pz - 0.025, px + 0.025, h, pz + 0.025);
            if (i % 2) k.box(plain('#5d3a26', 0.9), px - 0.04, h - 0.2, pz - 0.04, px + 0.04, h - 0.04, pz + 0.04);
          }
          break;
        }
      }
    };
    /** A street lamp, the town's one kind: the same lamp post as stands on its high street
     *  (shared/furniture/court.ts: lamp-post), its lantern glowing after dark. */
    const iron = plain(PAL.charcoal, 0.5, 0.4);
    const lampPost = (lx: number, lz: number) => {
      const y = 0.12;
      const lamp = piece(lx - 0.2, lz - 0.2, lx + 0.2, lz + 0.2, y + 2.8);
      const cyl = (r0: number, r1: number, h: number, at: number) => { const g = new THREE.CylinderGeometry(r1, r0, h, 8); g.translate(lx, y + at + h / 2, lz); return g; };
      lamp.add(iron, cyl(0.17, 0.136, 0.16, 0));
      lamp.add(iron, cyl(0.045, 0.045, 2.0, 0.14));
      lamp.add(iron, cyl(0.09, 0.09, 0.1, 2.1));
      lamp.add(lampHead(), boxGeo(lx - 0.14, y + 2.2, lz - 0.14, lx + 0.14, y + 2.52, lz + 0.14));
      const capG = new THREE.ConeGeometry(0.21 * Math.SQRT2, 0.22, 4); capG.rotateY(Math.PI / 4); capG.translate(lx, y + 2.61, lz);
      lamp.add(iron, capG);
      const knob = new THREE.SphereGeometry(0.04, 6, 4); knob.translate(lx, y + 2.74, lz);
      lamp.add(plain(PAL.brass, 0.4, 0.6), knob);
    };

    for (const p of map.plots) {
      const back = p.front - p.facing * p.depth;
      if (!nearby(p.x0, Math.min(p.front, p.plotEnd) - 6, p.x1, Math.max(p.front, p.plotEnd) + 6)) continue;
      const mine = p === spot.house;
      const H = p.storeys * S, w = p.x1 - p.x0;
      const out = (z: number, d: number) => z + p.facing * d; // `d` further out from the front
      const brick = facadeMat(kind, 'blank', p.tint, trim), windows = facadeMat(kind, 'window', p.tint, trim);
      const doors = facadeMat(kind, 'door', p.tint, trim, p.door, p.door);
      const panes = Math.max(2, Math.round(w / 3.5));
      const winUV: UV = { w: w / panes, h: S, ox: p.x0, oy: 0 }, doorUV: UV = { w, h: S, ox: p.x0, oy: 0 };
      const roofH = p.depth * 0.38;
      const z0 = Math.min(p.front, back), z1 = Math.max(p.front, back);

      // The garden or yard behind. Gardens are hedged from the neighbours' and from the lane
      // with the same low hedge as your own (World: the room's hedge), which stands in for the
      // hedges round your plot; yards are fenced.
      ground.box(groundMat(p.kind === 'house' ? 'g' : p.kind === 'church' ? 'g' : 'p'), p.x0, -0.6, back, p.x1, 0, p.plotEnd, flat);
      const z0y = Math.min(back, p.plotEnd), z1y = Math.max(back, p.plotEnd);
      if (p.kind === 'house' && back !== p.plotEnd) {
        const yardPiece = piece(p.x0 - HEDGE_W / 2, z0y, p.x1, z1y, HEDGE_H);
        // The hedge on its west side is shared with the plot next door: left out if that's yours.
        const westMine = garden && spot.house.x1 === p.x0 && spot.house.facing === p.facing && spot.house.plotEnd === p.plotEnd;
        if (!(mine && garden) && !westMine) yardPiece.add(hedgeMat, hedgeGeo(p.x0 - HEDGE_W / 2, z0y, p.x0 + HEDGE_W / 2, z1y));
        // The bottom hedge stands where a playable garden's does: just past its last tiles,
        // PLOT_GARDEN_SHORT in from the lane (World: the room's hedge, 0.06 past its tiles).
        const hIn = out(p.plotEnd, PLOT_GARDEN_SHORT - 0.06), hOut = out(p.plotEnd, PLOT_GARDEN_SHORT - 0.06 - HEDGE_W);
        if (!(mine && garden)) yardPiece.add(hedgeMat, hedgeGeo(p.x0 + HEDGE_W / 2, Math.min(hIn, hOut), p.x1 - HEDGE_W / 2, Math.max(hIn, hOut)));
      } else if (p.kind !== 'church' && back !== p.plotEnd) {
        const yardPiece = piece(p.x0, z0y, p.x1, z1y, 1.05);
        yardPiece.box(fence, p.x0 - 0.04, 0, back, p.x0 + 0.04, 1.05, p.plotEnd);
        yardPiece.box(fence, p.x0, 0, out(p.plotEnd, 0.05), p.x1, 1.05, out(p.plotEnd, -0.05));
      }
      const tt = gardenTree(p);
      if (tt && !(mine && garden)) tree(tt);
      if (!(mine && garden)) for (const t of p.things) yardThing(t, p.index * 7 + (p.x0 | 0));

      if (p.kind === 'church') {
        // A churchyard behind a low stone wall: a nave running back from the street, its west
        // tower and spire at the front, and a yew or two.
        const yard = piece(p.x0, z0, p.x1, z1, 0.8);
        yard.box(stone, p.x0, 0, p.front, p.x1, 0.8, out(p.front, -0.3));
        yard.box(stone, p.x0, 0, p.front, p.x0 + 0.3, 0.8, back);
        yard.box(stone, p.x1 - 0.3, 0, p.front, p.x1, 0.8, back);
        const cx = (p.x0 + p.x1) / 2, navW = 7, navH = 6.5, tw = 4.2;
        const nf = out(p.front, -2 - tw), nb = out(back, 2);
        const nave = piece(cx - navW / 2, Math.min(nf, nb), cx + navW / 2, Math.max(nf, nb), navH + navW * 0.75);
        nave.box(stone, cx - navW / 2, 0, nf, cx + navW / 2, navH, nb);
        const roof = gableGeo(Math.min(nf, nb) - 0.3, Math.max(nf, nb) + 0.3, navH, cx + navW / 2 + 0.3, cx - navW / 2 - 0.3, navW * 0.75);
        // gableGeo runs its ridge along x: turn it to run along the nave.
        roof.translate(-(nf + nb) / 2, 0, -cx); roof.rotateY(Math.PI / 2); roof.translate(cx, 0, (nf + nb) / 2);
        nave.add(slate, roof, true);
        for (let k = 0; k < 4; k++) {
          const zz = nf + (nb - nf) * (0.2 + k * 0.2);
          for (const sx of [-1, 1]) nave.box(plain('#4a5560', 0.4), cx + sx * (navW / 2 + 0.02) - 0.03, 2, zz - 0.4, cx + sx * (navW / 2 + 0.02) + 0.03, 4.6, zz + 0.4);
        }
        const tf = out(p.front, -2), tb = out(p.front, -2 - tw), towerH = 13;
        const tower = piece(cx - tw / 2, Math.min(tf, tb), cx + tw / 2, Math.max(tf, tb), towerH + 6);
        tower.box(stone, cx - tw / 2, 0, tf, cx + tw / 2, towerH, tb);
        tower.box(plain('#3d4148', 0.5), cx - 0.6, towerH - 3, out(tf, 0.03), cx + 0.6, towerH - 1.2, out(tf, -0.03));
        const spire = new THREE.ConeGeometry(tw * 0.62, 6, 4); spire.rotateY(Math.PI / 4); spire.translate(cx, towerH + 3, (tf + tb) / 2);
        tower.add(slate, spire, true);
        tree({ kind: p.tree ?? 'yew', x: p.x0 + 2, z: out(back, 3), size: 0.3 });
        tree({ kind: p.tree ?? 'yew', x: p.x1 - 2, z: out(back, 5), size: 0.8 });
        // Headstones in rows either side of the nave.
        const graves = piece(p.x0, z0, p.x1, z1, 0.7);
        for (let k = 0; k < 6; k++) for (const gx of [p.x0 + 1.2, p.x1 - 1.6]) {
          const gz = out(back, 4 + k * 2.2);
          graves.box(plain('#b9b2a6', 0.9), gx, 0, gz - 0.12, gx + 0.5, 0.6, gz + 0.12);
        }
        continue;
      }

      // Every other building: walls all round, its front and back faced with windows.
      const tall = p.kind === 'town-hall' ? 2.4 : roofH + 1.4;
      const body = piece(p.x0, z0, p.x1, z1, H + tall);
      const face = p.kind === 'town-hall' ? facadeMat(kind, 'window', '#efe4cf', trim) : windows;
      const groundFace = p.kind === 'shop' && !p.step ? facadeMat(kind, 'shop', p.tint, trim, p.door, p.door) : p.kind === 'town-hall' ? facadeMat(kind, 'door', '#efe4cf', trim, p.door, p.door) : doors;
      body.box(p.kind === 'town-hall' ? stone : brick, p.x0 + 0.04, 0, back, p.x1 - 0.04, H, p.front);
      body.box(groundFace, p.x0, 0, p.front, p.x1, S, out(p.front, 0.05), doorUV);
      body.box(face, p.x0, S, p.front, p.x1, H, out(p.front, 0.05), winUV);
      body.box(face, p.x0, 0, back, p.x1, H, out(back, -0.05), winUV);
      for (let k = 1; k < p.storeys; k++) body.box(ledge, p.x0, k * S - 0.07, p.front, p.x1, k * S + 0.07, out(p.front, 0.12));
      if (body.cut) sectionCap(p.x0, z0, p.x1, z1);
      if (p.kind === 'town-hall') {
        // A flat roof behind a parapet, a pediment over the door, and a clock turret.
        body.add(plain('#8d8781', 0.9), boxGeo(p.x0, H, z0, p.x1, H + 0.15, z1), true);
        body.add(stone, boxGeo(p.x0 - 0.05, H, p.front, p.x1 + 0.05, H + 0.9, out(p.front, -0.35)), true);
        const cx = (p.x0 + p.x1) / 2;
        body.add(stone, gableGeo(cx - 3.2, cx + 3.2, H + 0.9, out(p.front, 0.1), out(p.front, -0.8), 1.4), true);
        const tz = (p.front + back) / 2;
        body.add(stone, boxGeo(cx - 1.3, H, tz - 1.3, cx + 1.3, H + 3.6, tz + 1.3), true);
        body.add(plain('#f4efe3', 0.6), boxGeo(cx - 0.75, H + 2.1, out(tz, 1.32), cx + 0.75, H + 3.3, out(tz, 1.36)), true);
        const dome = new THREE.ConeGeometry(1.7, 2, 8); dome.translate(cx, H + 4.6, tz);
        body.add(plain('#6f8f86', 0.6, 0.3), dome, true);
        continue;
      }
      body.add(slate, gableGeo(p.x0 - 0.06, p.x1 + 0.06, H, out(p.front, 0.3), out(back, -0.3), roofH), true);
      const zc = (p.front + back) / 2 - p.facing * 0.4;
      body.add(brick, boxGeo(p.x0 - 0.5, H + roofH - 1.1, zc - 0.42, p.x0 + 0.5, H + roofH + 1.2, zc + 0.42), true);
      body.add(ledge, boxGeo(p.x0 - 0.57, H + roofH + 1.2, zc - 0.49, p.x0 + 0.57, H + roofH + 1.32, zc + 0.49), true);
      if (p.kind === 'school') {
        // A bell on the roof, and a playground behind.
        const cx = (p.x0 + p.x1) / 2, ridge = H + roofH, zm = (p.front + back) / 2;
        body.add(stone, boxGeo(cx - 0.5, ridge - 0.4, zm - 0.5, cx + 0.5, ridge + 1.2, zm + 0.5), true);
        body.add(slate, gableGeo(cx - 0.7, cx + 0.7, ridge + 1.2, zm + 0.7, zm - 0.7, 0.7), true);
      }
      // A shop: its awning, over the window.
      if (p.kind === 'shop') {
        const awn = new THREE.BoxGeometry(w - 0.6, 0.06, 1.4);
        awn.rotateX(p.facing > 0 ? 0.35 : -0.35);
        awn.translate((p.x0 + p.x1) / 2, S - 0.55, out(p.front + (p.step ? p.facing * p.step : 0), 0.65));
        const shopPiece = piece(p.x0, z0, p.x1, z1, S);
        shopPiece.add(plain(['#b8483e', '#2f6f5e', '#d9a441', '#3e5c8a'][Math.abs(p.x0 | 0) % 4], 0.9), awn);
      }

      // The ground floor steps forward: a house's under its terrace (the room itself, on your
      // own house), a corner shop's as its shop window.
      if (!p.step) continue;
      const shop = p.kind === 'shop';
      // Exactly under the room's slab: SLAB_MARGIN past its tiles each side (World.buildRoom).
      const near = SPOT_INSET - SLAB_MARGIN.balcony, far = SPOT_INSET + balconyShape.width + SLAB_MARGIN.balcony;
      const [t0, t1] = shop ? [p.x0, p.x1] : p.facing > 0 ? [p.x0 + near, p.x0 + far] : [p.x1 - far, p.x1 - near];
      const tEnd = out(p.front, p.step);
      const step = piece(t0, Math.min(p.front, tEnd), t1, Math.max(p.front, tEnd), mine && !garden ? S - 0.45 : shop ? S : S + 0.9);
      step.box(brick, t0, 0, p.front, t1, S - 0.45, out(tEnd, -0.05));
      step.box(shop ? facadeMat(kind, 'shop', p.tint, trim, p.door, p.door) : doors, t0, 0, out(tEnd, -0.05), t1, S - 0.6, tEnd, { w: t1 - t0, h: S, ox: t0, oy: 0 });
      step.box(ledge, t0 - 0.05, S - 0.57, p.front, t1 + 0.05, S - 0.45, out(tEnd, 0.06));
      if (shop) { step.box(plain('#8d8781', 0.9), t0, S - 0.45, p.front, t1, S - 0.35, tEnd); continue; }
      if (!mine || garden) {
        step.box(slab, t0, S - 0.4, p.front, t1, S, tEnd);
        // A railing along the front and both sides, as on the room's own terrace.
        const rail = out(tEnd, -0.12), H2 = 0.78;
        for (let x = t0 + 0.1; x <= t1 - 0.05; x += 0.5) step.box(metal, x - 0.035, S, rail - 0.035, x + 0.035, S + H2, rail + 0.035);
        step.box(cap, t0 + 0.05, S + H2 - 0.035, rail - 0.035, t1 - 0.05, S + H2 + 0.035, rail + 0.035);
        for (const x of [t0 + 0.1, t1 - 0.1]) step.box(cap, x - 0.035, S + H2 - 0.035, p.front, x + 0.035, S + H2 + 0.035, rail);
      }
    }

    // The high street, as it stands: its own ground and its buildings, trees and stalls.
    const high = !street && map.street && VILLAGE_STREETS.find((s) => s.id === map.street!.id);
    if (high && map.street && nearby(map.street.x, map.street.z, map.street.x + high.shape.width, map.street.z + high.shape.depth)) {
      const { x: hx, z: hz } = map.street;
      (high.shape.ground ?? []).forEach((row, z) => {
        for (let x = 0; x < row.length;) {
          const k = row[x] as GroundKind;
          let end = x + 1;
          while (end < row.length && row[end] === k) end++;
          const g = GROUND[k];
          // Water sits just over the grass laid under everything, or the grass hides it.
          ground.box(groundMat(g?.water ? 'w' : k), hx + x, -0.6, hz + z, hx + end, g?.water ? 0.002 : (g?.raised ?? 0) + 0.006, hz + z + 1, flat);
          x = end;
        }
      });
      // Its buildings are already at the town's scale: a mapped place's high street grows them
      // in the room too (highStreetGrowth in shared/furniture/village.ts).
      for (const it of villageLayout(high).items) {
        const fd = FURNITURE[it.def];
        if (!fd || fd.kind !== 'floor') continue;
        const [cx, cz] = footprintCentre(fd, it.x, it.z, it.rot);
        const [sx, sz] = dims(fd, it.rot);
        const obj = buildFurniture(fd, { shadows: true });
        obj.position.set(hx + cx, 0, hz + cz);
        obj.rotation.y = (it.rot * Math.PI) / 2;
        piece(hx + it.x, hz + it.z, hx + it.x + sx, hz + it.z + sz, fd.height).object(obj);
      }
    }
    for (const [lx, lz] of map.lamps) if (nearby(lx, lz, lx, lz)) lampPost(lx, lz);
    // The green spaces, dressed by their kind (shared/placeMaps.ts: GREENS): their paths just
    // over the grass, their things, and their trees; then the street trees.
    map.greens.forEach((g, gi) => {
      if (!nearby(g.x0, g.z0, g.x1, g.z1)) return;
      for (const pth of g.paths) ground.box(groundMat(pth.kind), pth.x0, -0.6, pth.z0, pth.x1, 0.01, pth.z1, flat);
      g.things.forEach((t, i) => yardThing(t, gi * 31 + i));
      for (const t of g.trees) tree(t);
    });
    for (const t of map.trees) if (nearby(t.x, t.z, t.x, t.z)) tree(t);

    // The country round the town (shared/placeMaps.ts: OUTSKIRTS): each parcel's ground (long
    // grass, crops in rows, a mown pitch), its paths, things and trees; then the hedgerows and
    // their trees, the stream, and the gates, stiles and footbridges. Only what's near is built,
    // and the small things (animals, reeds, gates) only near enough to make out.
    const country = map.country;
    if (country) {
      const DETAIL = 75;
      const close = (b: { x0: number; x1: number; z0: number; z1: number }) =>
        whole || Math.hypot(Math.max(b.x0 - O.x, 0, O.x - b.x1), Math.max(b.z0 - O.z, 0, O.z - b.z1)) < DETAIL;
      const small = new Set<GreenThingKind>(['horse', 'sheep', 'cow', 'trough', 'reeds', 'bench', 'stile', 'field-gate', 'bin', 'water-butt', 'compost', 'veg-beds']);
      const crop = mat('crop', () => outdoorMaterial(new THREE.MeshStandardMaterial({ color: paletteTone('#8f8a62'), roughness: 0.95 }), false, 'crop'));
      const mown = (c: string) => mat(`mown|${c}`, () => outdoorMaterial(new THREE.MeshStandardMaterial({ color: paletteTone(c), roughness: 0.95 }), false, 'grass'));
      country.parcels.forEach((p, pi) => {
        if (!nearby(p.x0, p.z0, p.x1, p.z1)) return;
        const near = close(p), I = HEDGEROW;
        const kindGround = OUTSKIRTS[p.kind].ground;
        if (kindGround !== 'g') ground.box(groundMat(kindGround), p.x0, -0.6, p.z0, p.x1, 0.006, p.z1, flat);
        if (p.kind === 'arable') {
          // Rows along its long way, the season's colour (SEASON_LOOK.crop); far off, just the colour.
          ground.box(soil, p.x0 + I, -0.6, p.z0 + I, p.x1 - I, 0.01, p.z1 - I);
          if (!near) ground.box(crop, p.x0 + I, -0.6, p.z0 + I, p.x1 - I, 0.12, p.z1 - I);
          else if (p.along === 'x') for (let z = p.z0 + I + 0.5; z < p.z1 - I - 0.4; z += 1.1) ground.box(crop, p.x0 + I + 0.4, 0, z, p.x1 - I - 0.4, 0.22, z + 0.6);
          else for (let x = p.x0 + I + 0.5; x < p.x1 - I - 0.4; x += 1.1) ground.box(crop, x, 0, p.z0 + I + 0.4, x + 0.6, 0.22, p.z1 - I - 0.4);
        }
        if (p.kind === 'rec-ground') {
          // Mown in stripes across it.
          const [a, b] = [mown('#86b560'), mown('#9cc672')];
          if (p.along === 'x') for (let x = p.x0 + I, k = 0; x < p.x1 - I; x += 2.5, k++) ground.box(k % 2 ? a : b, x, -0.6, p.z0 + I, Math.min(x + 2.5, p.x1 - I), 0.008, p.z1 - I);
          else for (let z = p.z0 + I, k = 0; z < p.z1 - I; z += 2.5, k++) ground.box(k % 2 ? a : b, p.x0 + I, -0.6, z, p.x1 - I, 0.008, Math.min(z + 2.5, p.z1 - I));
        }
        for (const pth of p.paths) ground.box(groundMat(pth.kind), pth.x0, -0.6, pth.z0, pth.x1, 0.012, pth.z1, flat);
        p.things.forEach((t, i) => {
          if (!near && small.has(t.kind)) return;
          if (GRAZERS.has(t.kind) && p.roam && grazer(t, pi * 31 + i, p.roam)) return;
          yardThing(t, pi * 31 + i);
        });
        for (const t of p.trees) tree(t);
      });
      // Hedgerows: taller and darker than the gardens' hedges, rounded near to, plain boxes far off.
      const hedgerow = leafy('#5f8a4a', 'evergreen');
      for (const h of country.hedgerows) {
        if (!nearby(h.x0, h.z0, h.x1, h.z1)) continue;
        const g = close(h) ? new RoundedBoxGeometry(h.x1 - h.x0, HEDGEROW_HEIGHT, h.z1 - h.z0, 1, 0.2) : new THREE.BoxGeometry(h.x1 - h.x0, HEDGEROW_HEIGHT, h.z1 - h.z0);
        g.translate((h.x0 + h.x1) / 2, HEDGEROW_HEIGHT / 2, (h.z0 + h.z1) / 2);
        piece(h.x0, h.z0, h.x1, h.z1, HEDGEROW_HEIGHT).add(hedgerow, g);
      }
      for (const t of country.trees) if (nearby(t.x, t.z, t.x, t.z)) tree(t);
      // The stream: a ribbon of water down its strip, on a muddy bank a little wider.
      if (country.stream) {
        const { points, width } = country.stream;
        const ribbon = (half: number, y: number) => {
          const pos: number[] = [];
          for (let i = 0; i < points.length - 1; i++) {
            const [ax, az] = points[i], [bx, bz] = points[i + 1];
            if (!nearby(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz))) continue;
            const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * half, nz = (dx / l) * half;
            const A = [ax - nx, y, az - nz], B = [ax + nx, y, az + nz], C = [bx + nx, y, bz + nz], E = [bx - nx, y, bz - nz];
            pos.push(...A, ...B, ...C, ...A, ...C, ...E); // facing up
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          return g;
        };
        const bank = ribbon(width / 2 + 0.45, 0.009), water = ribbon(width / 2, 0.016);
        if (bank.attributes.position.count) { ground.add(groundMat('e'), bank, flat); ground.add(groundMat('w'), water, flat); }
      }
      for (const t of country.things) if (nearby(t.x0, t.z0, t.x1, t.z1) && (close(t) || !small.has(t.kind))) yardThing(t, Math.round(t.x0 * 7 + t.z0));
    }

    this.cuts.push(...cutaway.build(yard, ground, yard));
    this.root.add(yard);

    // The high street has its own walkers.
    if (whole || street) return;
    // Walkers on the room's own pavement out front, or along the back lane behind a garden.
    const bands: { z0: number; z1: number; x0: number; x1: number; use: string; ground: GroundKind }[] = [];
    for (const b of map.bands) {
      const [ax, az] = toRoom(b.x0, b.z0), [bx, bz] = toRoom(b.x1, b.z1);
      const z0 = Math.min(az, bz), z1 = Math.max(az, bz);
      // Running across in front of the room, along its x.
      if (Math.min(ax, bx) > room.x0 || Math.max(ax, bx) < room.x1) continue;
      if (z0 < room.z1 - 1 || z0 > room.z1 + 20) continue;
      if (garden ? b.use === 'lane' : b.use === 'pavement' || b.use === 'road') bands.push({ z0, z1, x0: Math.min(ax, bx), x1: Math.max(ax, bx), use: b.use, ground: b.kind });
    }
    // Behind a garden they walk the back lane, on the map's lane.
    if (garden) this.streetY = MAP_LANE_Y;
    this.buildLife(def, bands, { place: map.place, building: spot.house.index, bay: 0 });
  }

  /** A room on the city's block map (cityBlock.ts), and the Court below where it's in view. */
  private buildBlock(def: BackdropDef, address: Address, spot: BlockSpot, kind: CityRoom, neighbours: NeighbourBalcony[], court?: CourtView) {
    const { yard, cuts, courtFrame, life } = buildCityBlock(this.room, def, address, spot, kind, neighbours);
    this.cuts.push(...cuts);
    this.root.add(yard);
    // The Court, seen from above: its own ground, its hedge, its pieces as they're set out and
    // whoever's in it, in the Court's own frame.
    if (courtFrame) {
      const courtG = new THREE.Group();
      courtFrame.decompose(courtG.position, courtG.quaternion, courtG.scale);
      courtG.updateMatrix();
      this.root.add(courtG);
      if (court) {
        this.peopleGroup.position.copy(courtG.position);
        this.peopleGroup.quaternion.copy(courtG.quaternion);
        this.overCourt = true;
      }
      this.courtBelow(courtG, kind === 'whole' ? Infinity : spot.y, court);
    }
    if (life) this.buildLife(life.def, life.bands, life.address);
  }

  /** The whole of a place's map, sharp and uncut, in daylight, for looking round it (the
   *  showroom's map explorer, /?showroom&map=<place>). Returns the scene to draw. */
  buildWholeMap(def: BackdropDef, map: PlaceMap): THREE.Scene {
    this.clear();
    this.def = def;
    this.room = { width: 6, depth: 4, height: 3 };
    // A spot on no house, at the map's origin, so the map is drawn where it is.
    const nobody = { ...map.houses[0], index: -1 };
    this.buildMap(def, map, { house: nobody, facing: 1, x0: 0, wall: FZ, y: 0 }, false, true);
    this.hemi.color.set('#fff4e6'); this.hemi.groundColor.set('#a08a6c'); this.hemi.intensity = 1.6;
    this.sun.color.set('#fff0d6'); this.sun.intensity = 2.2; this.sun.position.set(30, 60, 20);
    this.scene.fog = null;
    return this.scene;
  }

  /** The whole of Pebble Court's block map (shared/blockMap.ts), sharp and uncut, in daylight,
   *  with the Court as it's set out: the showroom's block explorer, /?showroom&map=pebble-court.
   *  Returns the scene to draw. */
  buildWholeBlock(def: BackdropDef, address: Address, court?: CourtView): THREE.Scene {
    this.clear();
    this.def = def;
    this.room = { width: 6, depth: 4, height: 3 };
    this.buildBlock(def, address, { x: 0, z: 0, turn: 0, y: 0 }, 'whole', [], court);
    this.hemi.color.set('#fff4e6'); this.hemi.groundColor.set('#a08a6c'); this.hemi.intensity = 1.6;
    this.sun.color.set('#fff0d6'); this.sun.intensity = 2.2; this.sun.position.set(30, 60, 20);
    this.scene.fog = null;
    return this.scene;
  }

  /** The buildings of your row, left to right, with a gap at each side street. */
  private row(def: BackdropDef, a: Address): Building[] {
    const width = def.baysPerBuilding * BW;
    const gap = def.buildingsPerBlock === 1 ? 6 : 8;
    const make = (b: number, x0: number): Building => ({
      b, x0, x1: x0 + width, storeys: buildingStoreys(def, a.place, b, a.building),
      tint: buildingTint(def, a.place, b), door: def.facade.doors[buildingSeed(a.place, b * 5 + 1) % def.facade.doors.length],
    });
    const out = [make(a.building, BAY_START - a.bay * BW)];
    for (let b = a.building + 1, x = out[0].x1; x < LATERAL; b++) {
      x += sideStreetAfter(def, b - 1) ? gap : 0;
      const bd = make(b, x); out.push(bd); x = bd.x1;
    }
    for (let b = a.building - 1, x = out[0].x0; x > -LATERAL; b--) {
      x -= sideStreetAfter(def, b) ? gap : 0;
      const bd = make(b, x - width); out.unshift(bd); x = bd.x0;
    }
    return out;
  }

  /** One building. `face` is the way its front looks: -1 for your row (its front faces the
   *  street at +z), 1 for the row across the way (front at `front`, facing back at you).
   *  With `podium`, the storeys below the terraces step forward to it and carry the
   *  terraces on their roof; the storeys above stand back at `front`. */
  private building(lower: Kit, cut: CutKit | null, def: BackdropDef, bd: Building, a: Address, face: -1 | 1, front: number,
    { shops = false, podium, garden = false }: { shops?: boolean; podium?: number; garden?: boolean }) {
    const upper = cut?.body ?? lower;
    const { x0, x1 } = bd;
    const zf = front, zb = face < 0 ? front - def.depth : front + def.depth;
    const [zA, zB] = face < 0 ? [zb, zf] : [zf, zb];
    // The lower storeys reach out to the podium's front, when there is one.
    const lowF = podium ?? zf;
    const [lA, lB] = face < 0 ? [zb, lowF] : [lowF, zb];
    const baseY = garden ? 0 : STREET;
    const top = baseY + bd.storeys * S;
    const kind = def.facade.kind;
    const trim = def.facade.trim;
    const cellUV: UV = { w: BW / 2, h: S, ox: x0, oy: baseY };
    const bayUV: UV = { w: BW, h: S, ox: x0, oy: baseY };
    const accent = def.opposite.awnings.length ? def.opposite.awnings[(bd.b * 7) % def.opposite.awnings.length] : bd.door;
    const ground = facadeMat(kind, shops ? 'shop' : 'door', bd.tint, trim, bd.door, accent);
    const windows = facadeMat(kind, 'window', bd.tint, trim);
    const groundTop = baseY + S;
    // Your row is cut at the podium's roof (behind a garden, at the ground); the far side's at
    // the top of its ground floor.
    const split = garden ? baseY : podium !== undefined ? PODIUM_TOP : groundTop;
    // On the first floor the terraces' roof is lower than the top of the ground floor: the
    // ground floor stops under it.
    const podiumLow = podium !== undefined && split < groundTop;
    if (garden && bd.b === a.building) {
      // The playable garden supplies this stretch of the ground-floor facade and its door.
      // Set the opaque backing behind the frame, leaving the adjacent bays flush with it.
      const start = Math.max(x0, 0), end = Math.min(x1, this.room.width);
      if (x0 < start) lower.box(ground, x0, baseY, lA, start, groundTop, lB, bayUV);
      if (end < x1) lower.box(ground, end, baseY, lA, x1, groundTop, lB, bayUV);
      lower.box(facadeMat(kind, 'blank', bd.tint, trim), start, baseY, lA, end, groundTop, FZ - 0.015, cellUV);
    } else lower.box(ground, x0, baseY, lA, x1, podiumLow ? split : groundTop, lB, bayUV);
    if (split > groundTop) lower.box(windows, x0, groundTop, lA, x1, split, lB, cellUV);
    upper.box(windows, x0, podiumLow ? split : Math.max(split, groundTop), zA, x1, top, zB, cellUV);
    if (podium !== undefined) {
      // The podium's flat roof, between and under the terraces, with a coping along its edge.
      lower.box(plain('#a39d94', 0.9), x0, PODIUM_TOP, zf, x1, this.base.min.y, lowF);
      lower.box(plain(trim, 0.85), x0, PODIUM_TOP - 0.12, lowF - 0.02, x1, PODIUM_TOP + 0.02, lowF + 0.08);
    }
    if (cut) cut.caps.box(sectionMat(), x0 + 0.03, split + STUB, zA + 0.03, x1 - 0.03, split + STUB + 0.02, zB - 0.03, { w: BW, h: 1, ox: 0, oy: 0 });
    // String courses at each floor, and a cornice at the top: ledges that catch the snow.
    const ledge = plain(trim, 0.8);
    const out = (d: number) => (face < 0 ? zf + d : zf - d);
    const outLow = (d: number) => (face < 0 ? lowF + d : lowF - d);
    for (let k = 1; k < bd.storeys; k++) {
      const y = baseY + k * S;
      if (Math.abs(y - split) < 0.6) continue; // the podium's coping, or under the terraces
      const below = y < split;
      (below ? lower : upper).box(ledge, x0, y - 0.07, below ? lowF : zf, x1, y + 0.07, below ? outLow(0.1) : out(0.1));
    }
    if (shops) {
      // Striped awnings over the shopfronts, one per bay.
      for (let i = 0; i < def.baysPerBuilding; i++) {
        const c = def.opposite.awnings[(bd.b + i * 3) % def.opposite.awnings.length];
        const g = new THREE.BoxGeometry(BW - 1.2, 0.06, 1.5);
        g.rotateX(face < 0 ? 0.35 : -0.35);
        g.translate(x0 + i * BW + BW / 2, groundTop - 0.75, out(0.7));
        lower.add(plain(c, 0.9), g);
      }
    }
    // The roof.
    const roofKit = cut?.roof ?? lower;
    if (def.facade.roof === 'flat') {
      roofKit.box(plain('#8d8781', 0.9), x0 + 0.02, top, zA + 0.02, x1 - 0.02, top + 0.12, zB - 0.02);
      roofKit.box(ledge, x0, top, zf, x1, top + 0.6, out(0.35)); // parapet and coping along the front
      roofKit.box(plain(trim, 0.85), x0, top + 0.6, zf, x1, top + 0.72, out(0.4));
    } else {
      const h = def.depth * 0.38;
      const c = def.facade.roof === 'slate' ? '#5f6872' : '#a85f43';
      roofKit.add(plain(c, 0.8), gableGeo(x0 - 0.08, x1 + 0.08, top, out(0.35), face < 0 ? zb - 0.35 : zb + 0.35, h));
    }
    if (def.facade.chimneys) {
      // A stack on each party wall, set back from the front.
      const ridge = def.facade.roof === 'flat' ? top + 0.1 : top + def.depth * 0.38;
      const zc = (zf + zb) / 2 + (face < 0 ? -0.5 : 0.5);
      const brick = facadeMat(kind === 'brick' ? 'brick' : 'render', 'blank', bd.tint, trim);
      roofKit.box(brick, x0 - 0.55, ridge - 1.2, zc - 0.45, x0 + 0.55, ridge + 1.3, zc + 0.45, cellUV);
      roofKit.box(ledge, x0 - 0.62, ridge + 1.3, zc - 0.52, x0 + 0.62, ridge + 1.42, zc + 0.52);
      for (const dx of [-0.3, 0, 0.3]) {
        const pot = new THREE.CylinderGeometry(0.1, 0.12, 0.42, 7);
        pot.translate(x0 + dx, ridge + 1.63, zc);
        roofKit.add(plain('#b8674a', 0.8), pot);
      }
    }
  }

  /** A lived-in neighbour's pieces on their terrace or in their garden, `shift` along the row, at
   *  their own places. Only what fits the room's own size, and stands no taller than
   *  `NEIGHBOUR_DRESSING_TOP`, since it's beside the room and never drops. */
  private neighbourPieces(items: PlacedItem[], shift: number): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const it of items) {
      const fd = FURNITURE[it.def];
      if (!fd || fd.kind !== 'floor') continue;
      const parent = it.parent ? items.find((q) => q.uid === it.parent) : undefined;
      const lift = parent ? FURNITURE[parent.def]?.surface ?? 0 : 0;
      const [sx, sz] = dims(fd, it.rot);
      if (lift + fd.height > NEIGHBOUR_DRESSING_TOP || it.x < 0 || it.z < 0 || it.x + sx > this.room.width || it.z + sz > this.room.depth) continue;
      const obj = buildFurniture(fd, { shadows: true });
      const [cx, cz] = footprintCentre(fd, it.x, it.z, it.rot);
      obj.position.set(cx + shift, lift, cz);
      obj.rotation.y = (it.rot * Math.PI) / 2;
      out.push(obj);
    }
    return out;
  }

  /** A neighbour's terrace: the same slab and railings as yours (World.buildRailings), moved
   *  `shift` along the row, with a few made-up things of theirs if `seeded`. */
  private neighbourTerrace(fixed: Kit, north: Kit, shift: number, r: () => number, seeded = true) {
    const b = this.base, W = this.room.width, D = this.room.depth;
    fixed.box(plain('#cbc3b8', 0.85), b.min.x + shift, b.min.y, b.min.z, b.max.x + shift, 0, b.max.z);
    const metal = plain('#5f6b66', 0.5, 0.4), cap = plain('#e9e1d2', 0.8);
    const H = 0.78;
    // Railings along the front and both sides, where yours run.
    const xw = -0.27 + shift, xe = W + 0.27 + shift, zr = D + 0.27, z0 = FZ + 0.1;
    for (let i = 0; i <= Math.round(xe - xw); i++) { const x = xw + (i * (xe - xw)) / Math.round(xe - xw); north.box(metal, x - 0.035, 0, zr - 0.035, x + 0.035, H, zr + 0.035); }
    for (const x of [xw, xe]) for (let zz = z0; zz < zr; zz += 1) north.box(metal, x - 0.035, 0, zz - 0.035, x + 0.035, H, zz + 0.035);
    north.box(cap, xw - 0.035, H - 0.035, zr - 0.035, xe + 0.035, H + 0.035, zr + 0.035);
    north.box(metal, xw, H * 0.5 - 0.018, zr - 0.018, xe, H * 0.5 + 0.018, zr + 0.018);
    for (const x of [xw, xe]) {
      north.box(cap, x - 0.035, H - 0.035, z0, x + 0.035, H + 0.035, zr);
      north.box(metal, x - 0.018, H * 0.5 - 0.018, z0, x + 0.018, H * 0.5 + 0.018, zr);
    }
    if (!seeded) return;
    const x0 = xw + 0.2, x1 = xe - 0.2;
    // Their things: low, so nothing of theirs ever stands in front of yours.
    const pots = Math.floor(r() * 4);
    for (let i = 0; i < pots; i++) {
      const px = x0 + 0.5 + r() * (x1 - x0 - 1), pz = FZ + 0.5 + r() * 1.2;
      const pot = new THREE.CylinderGeometry(0.22, 0.17, 0.4, 8); pot.translate(px, 0.2, pz);
      north.add(plain('#b9673f', 0.85), pot);
      const leaf = new THREE.IcosahedronGeometry(0.34 + r() * 0.2, 1); leaf.translate(px, 0.62, pz);
      north.add(leafy(['#5e8a4c', '#6f9a58', '#7da35d'][Math.floor(r() * 3)], 'evergreen'), leaf);
    }
    if (r() < 0.45) { // a little table and two chairs
      const tx = x0 + 1.5 + r() * 3, tz = FZ + 2 + r();
      const wood = plain(['#d9c3a0', '#7b8d7a', '#c96f4d'][Math.floor(r() * 3)], 0.8);
      north.box(wood, tx - 0.4, 0.68, tz - 0.4, tx + 0.4, 0.74, tz + 0.4);
      north.box(wood, tx - 0.05, 0, tz - 0.05, tx + 0.05, 0.7, tz + 0.05);
      for (const d of [-0.75, 0.75]) north.box(wood, tx + d - 0.22, 0, tz - 0.22, tx + d + 0.22, 0.85, tz + 0.22);
    } else if (r() < 0.5) { // washing on a rack
      const wx = x0 + 1 + r() * 3, wz = FZ + 1.5;
      north.box(metal, wx, 0, wz, wx + 1.6, 0.05, wz + 0.05);
      for (let i = 0; i < 4; i++) {
        const c = ['#f2f0ea', '#9ec5df', '#f2b8a8', '#e8d27a', '#b9d4a7'][Math.floor(r() * 5)];
        north.box(plain(c, 0.95), wx + i * 0.4, 0.55, wz - 0.02, wx + i * 0.4 + 0.32, 1.05, wz + 0.04);
      }
      north.box(metal, wx, 1.05, wz, wx + 1.6, 1.08, wz + 0.04);
    }
  }

  /** The Court seen from a balcony up its wing: its ground, the hedge along its open edges, its
   *  pieces as they're set out and whoever's in it. A piece that stands taller than the
   *  balcony's floor drops away when its side faces the camera, as the wings do. */
  private courtBelow(yard: THREE.Group, height: number, court?: CourtView) {
    const shape = SHAPES[COURT_ID];
    const kit = new Kit();
    const paint = this.courtPaint;
    // The ground, a run of tiles at a time, each kind as the ground table draws it.
    (shape.ground ?? []).forEach((row, z) => {
      for (let x = 0; x < row.length;) {
        const kind = row[x] as GroundKind;
        let end = x + 1;
        while (end < row.length && row[end] === kind) end++;
        const g = GROUND[kind];
        const surface = paint?.ground(g.water?.under ?? kind) ?? groundMat(g.water ? 'w' : kind);
        kit.box(surface, x, -0.6, z, end, !paint && g.water ? -0.06 : g.raised ?? 0, z + 1, { w: 2, h: 2, ox: 0, oy: 0, flipGroundZ: !!paint });
        if (paint && g.water && !this.courtPond) {
          this.courtPond = new Pond(shape, groundTexture(kind), paint.water);
          yard.add(this.courtPond.mesh, steppingStones(shape));
        }
        if (!paint && g.water?.stones) for (let i = x; i < end; i++) kit.box(plain('#b9b2a6', 0.9), i + 0.22, -0.12, z + 0.22, i + 0.78, 0.04, z + 0.78);
        x = end;
      }
    });
    // The low hedge along its open edges, south and east.
    const hedge = leafy('#80aa66', 'evergreen');
    kit.box(hedge, 0, 0, shape.depth + 0.05, shape.width + 0.45, 0.55, shape.depth + 0.45);
    kit.box(hedge, shape.width + 0.05, 0, 0, shape.width + 0.45, 0.55, shape.depth + 0.05);
    yard.add(kit.build());

    const items = court?.items ?? [];
    paint?.plant(yard, items);
    const tall: Partial<Record<CutSide, THREE.Group>> = {};
    const at = new THREE.Vector3();
    for (const it of items) {
      const fd = FURNITURE[it.def];
      if (!fd || fd.kind !== 'floor') continue;
      const parent = it.parent ? items.find((p) => p.uid === it.parent) : undefined;
      const lift = parent ? FURNITURE[parent.def]?.surface ?? 0 : 0;
      const obj = buildFurniture(fd, { shadows: true });
      paint?.furniture(obj, fd);
      const [cx, cz] = footprintCentre(fd, it.x, it.z, it.rot);
      obj.position.set(cx, lift, cz);
      obj.rotation.y = (it.rot * Math.PI) / 2;
      if (lift + fd.height < height - 0.2) { yard.add(obj); continue; }
      // Tall enough to stand in front of the balcony: it goes when its side faces the camera.
      at.set(cx, 0, cz).applyMatrix4(yard.matrix);
      const dx = at.x - this.room.width / 2, dz = at.z - this.room.depth / 2;
      const side: CutSide = Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? 's' : 'n') : (dx > 0 ? 'e' : 'w');
      let group = tall[side];
      if (!group) {
        group = tall[side] = new THREE.Group();
        yard.add(group);
        this.cuts.push({ side, body: new THREE.Group(), roof: group, stub: 1, cut: 1 });
      }
      group.add(obj);
    }
    this.setCourtPeople(court?.people ?? []);
  }

  /** Who's in the Court below a balcony over it. Newcomers appear where they stand; the rest
   *  walk over to where they are now; anyone who's gone is taken away. */
  setCourtPeople(list: CourtFigure[]) {
    if (!this.overCourt) return;
    const seen = new Set<string>();
    for (const f of list) {
      seen.add(f.id);
      const look = JSON.stringify([f.avatar, f.shape ?? null]);
      let p = this.people.get(f.id);
      if (!p) {
        const model = new AvatarModel(f.avatar, f.shape ?? null);
        this.peopleGroup.add(model.root);
        p = { model, x: f.x, z: f.z, tx: f.x, tz: f.z, facing: f.facing, look };
        this.people.set(f.id, p);
      } else if (p.look !== look) {
        p.model.setLook(f.avatar);
        p.model.setShape(f.shape ?? null);
        p.look = look;
      }
      Object.assign(p, { tx: f.x, tz: f.z, facing: f.facing, sitY: f.sitY });
    }
    for (const [id, p] of this.people) {
      if (seen.has(id)) continue;
      p.model.root.removeFromParent();
      p.model.dispose();
      this.people.delete(id);
    }
    this.moving = true;
  }

  /** Walk the people in the Court towards where they are, at walking pace, between redraws. */
  private drawPeople() {
    const { dt, time, umbrella } = this.peopleFrame;
    this.peopleFrame.dt = 0;
    for (const p of this.people.values()) {
      const dx = p.tx - p.x, dz = p.tz - p.z, dist = Math.hypot(dx, dz);
      const walking = dist > 0.02;
      if (walking) {
        const k = Math.min(1, (WALK_SPEED * dt) / dist);
        p.x += dx * k; p.z += dz * k;
        p.model.root.rotation.y = Math.atan2(dx, dz);
        p.model.setSit(null);
      } else {
        p.model.root.rotation.y = p.facing;
        p.model.setSit(p.sitY ?? null);
      }
      p.model.walking = walking;
      p.model.umbrellaWanted = umbrella;
      p.model.root.position.set(p.x + 0.5, 0, p.z + 0.5);
      p.model.update(dt, time);
    }
  }

  /** Continue the street and pavement past both ends of the playable ground. */
  private buildLane(def: BackdropDef, address: Address) {
    const G = BACKDROP_GROUND_HALF;
    const land = new Kit();
    const uv = { w: 2, h: 2, ox: 0, oy: 0, flipGroundZ: true };
    const { width, depth } = this.room;
    const surround = def.laneSurround;
    land.box(groundMat(surround?.ground ?? 'g'), -G, -1.2, -G, width + G, -0.06, surround?.waterfront ? depth : depth + G, uv);
    if (surround?.waterfront) {
      land.box(groundMat('w'), -G, -1.2, depth, width + G, -.42, depth + G, uv);
      land.box(plain(def.facade.trim, .9), -G, -.85, depth - .16, width + G, -.02, depth + .02);
    }
    let z = WILLOW_LANE_PAVEMENT;
    for (const band of def.bands) {
      const ground = groundMat(band.ground);
      land.box(ground, -G, -0.6, z, 0, -0.008, z + band.depth, uv);
      land.box(ground, this.room.width, -0.6, z, this.room.width + G, -0.008, z + band.depth, uv);
      z += band.depth;
    }
    const r = rng(buildingSeed(address.place, address.building));
    if (def.trees !== 'none') for (const side of (surround?.waterfront ? [-1] : [-1, 1])) for (let x = -G; x < this.room.width + G; x += 12 + r() * 9) {
      const edge = side < 0 ? -12 : this.room.depth + 12;
      const tz = edge + side * r() * 9, h = 2.6 + r() * 2;
      land.box(plain('#7a5b44', 0.9), x - 0.16, -0.06, tz - 0.16, x + 0.16, h * 0.6, tz + 0.16);
      const crown = new THREE.IcosahedronGeometry(1.1 + r() * 0.6, 1);
      crown.translate(x, h * 0.76, tz);
      land.add(leafy('#708b55', 'deciduous'), crown);
    }
    this.root.add(land.build());
  }

  /** A neighbour's garden, behind their house as yours is behind yours: the same lawn and
   *  base, moved `shift` along the row, with a fence along each side and the bottom, and a
   *  shrub or a shed. All of it low, so nothing of theirs stands in front of yours. */
  private neighbourGarden(fixed: Kit, north: Kit, shift: number, r: () => number, seeded = true) {
    const b = this.base, W = this.room.width, D = this.room.depth;
    fixed.box(plain('#9c7d5a', 0.95), b.min.x + shift, b.min.y, b.min.z, b.max.x + shift, -0.02, b.max.z);
    fixed.box(groundMat('g'), b.min.x + shift + 0.05, -0.02, FZ + 0.05, b.max.x + shift - 0.05, 0, b.max.z - 0.05, { w: 2, h: 2, ox: 0, oy: 0 });
    const wood = plain(['#a8865f', '#8c6d4f', '#b59a76'][Math.floor(r() * 3)], 0.9);
    const H = 0.9;
    const xw = -0.27 + shift, xe = W + 0.27 + shift, zr = D + 0.27, z0 = FZ + 0.1;
    // Boards along the bottom and both sides, with a rail on top.
    for (let x = xw; x < xe; x += 0.16) north.box(wood, x, 0, zr - 0.04, x + 0.13, H, zr + 0.04);
    for (const x of [xw, xe]) for (let z = z0; z < zr; z += 0.16) north.box(wood, x - 0.04, 0, z, x + 0.04, H, z + 0.13);
    if (!seeded) return;
    const x0 = xw + 0.4, x1 = xe - 0.4;
    // A shrub or two, low and round.
    const shrubs = 1 + Math.floor(r() * 3);
    for (let i = 0; i < shrubs; i++) {
      const sx = x0 + r() * (x1 - x0), sz = FZ + 1 + r() * (D - 1.5);
      const leaf = new THREE.IcosahedronGeometry(0.35 + r() * 0.25, 1); leaf.scale(1, 0.8, 1); leaf.translate(sx, 0.35, sz);
      north.add(leafy(['#5e8a4c', '#6f9a58', '#7da35d'][Math.floor(r() * 3)], 'deciduous'), leaf);
    }
    if (r() < 0.4) { // a little shed against the fence
      const sx = r() < 0.5 ? x0 + 0.1 : x1 - 1.3, sz = FZ + D - 1.8;
      north.box(wood, sx, 0, sz, sx + 1.2, 0.95, sz + 1.1);
      north.box(plain('#5f6872', 0.8), sx - 0.08, 0.95, sz - 0.08, sx + 1.28, 1.05, sz + 1.18);
    } else if (r() < 0.6) { // washing on a line
      const wx = x0 + 0.5 + r() * 2, wz = FZ + 2;
      north.box(plain('#756d6f', 0.6), wx, 0, wz, wx + 0.05, 1.0, wz + 0.05);
      north.box(plain('#756d6f', 0.6), wx + 2.2, 0, wz, wx + 2.25, 1.0, wz + 0.05);
      for (let i = 0; i < 4; i++) {
        const c = ['#f2f0ea', '#9ec5df', '#f2b8a8', '#e8d27a', '#b9d4a7'][Math.floor(r() * 5)];
        north.box(plain(c, 0.95), wx + 0.2 + i * 0.5, 0.6, wz - 0.02, wx + 0.55 + i * 0.5, 0.98, wz + 0.04);
      }
    }
  }

  /** A plain row of buildings further off. Height is capped so it can't rise into the view of
   *  the balcony from the side it's on. With `cut`, everything above the ground floor drops. */
  private farRow(kit: Kit, cut: CutKit | null, def: BackdropDef, a: Address, row: Building[], zFront: number, face: -1 | 1, tag: number) {
    const groundTop = STREET + S;
    const gap = face < 0 ? -zFront : zFront - this.roomMax.z;
    const maxTop = SIGHT * gap - 1.5;
    for (const bd of row) {
      const seed = buildingSeed(a.place, bd.b * 13 + tag * 101);
      const tint = def.facade.tints[seed % def.facade.tints.length];
      let storeys = def.storeys + (seed % 3) - 1;
      const roofH = def.facade.roof === 'flat' ? 0.7 : (def.depth - 1) * 0.38;
      while (storeys > 2 && STREET + storeys * S + roofH > maxTop) storeys--;
      const top = STREET + storeys * S;
      const zA = face < 0 ? zFront - def.depth + 1 : zFront, zB = face < 0 ? zFront : zFront + def.depth - 1;
      const walls = facadeMat(def.facade.kind, 'window', tint, def.facade.trim);
      const uv = { w: BW / 2, h: S, ox: bd.x0, oy: STREET };
      const body = cut?.body ?? kit, roofs = cut?.roof ?? kit;
      kit.box(walls, bd.x0, STREET, zA, bd.x1, groundTop, zB, uv);
      body.box(walls, bd.x0, groundTop, zA, bd.x1, top, zB, uv);
      if (cut) cut.caps.box(sectionMat(), bd.x0 + 0.03, groundTop + STUB, zA + 0.03, bd.x1 - 0.03, groundTop + STUB + 0.02, zB - 0.03, { w: BW, h: 1, ox: 0, oy: 0 });
      if (def.facade.roof === 'flat') roofs.box(plain('#8d8781', 0.9), bd.x0, top, zA, bd.x1, top + 0.7, zB);
      else roofs.add(plain(def.facade.roof === 'slate' ? '#5f6872' : '#a85f43', 0.8), gableGeo(bd.x0, bd.x1, top, face < 0 ? zB + 0.3 : zA - 0.3, face < 0 ? zA - 0.3 : zB + 0.3, roofH));
    }
  }

  /** Lamps, trees, rails, fences, huts and hedges: whatever this kind of place has. */
  private streetThings(kit: Kit, def: BackdropDef, a: Address, bands: { z0: number; z1: number; use: string; ground: GroundKind }[], row: Building[], r: () => number) {
    const metal = plain('#3d4448', 0.55, 0.3);
    const trunk = plain('#6b5442', 0.95);
    const pools: THREE.Mesh[] = [];
    const lamp = (x: number, z: number, y = STREET + 0.12) => {
      const post = new THREE.CylinderGeometry(0.07, 0.1, 4.2, 7); post.translate(x, y + 2.1, z);
      kit.add(metal, post);
      kit.box(metal, x - 0.06, y + 4.1, z - 0.5, x + 0.06, y + 4.2, z + 0.05);
      const head = new THREE.SphereGeometry(0.24, 10, 8); head.translate(x, y + 3.95, z - 0.45);
      kit.add(lampHead(), head);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), poolMat());
      pool.rotation.x = -Math.PI / 2; pool.position.set(x, y + 0.03, z - 0.4);
      pools.push(pool);
    };
    const tree = (x: number, z: number, y: number, size: number, c = '#6f9a58') => {
      const t = new THREE.CylinderGeometry(0.12 * size, 0.18 * size, 2.4 * size, 7); t.translate(x, y + 1.2 * size, z);
      kit.add(trunk, t);
      const leaves = leafy(c);
      for (const [dx, dy, dz, rad] of [[0, 3.1, 0, 1.35], [0.6, 2.6, 0.3, 0.95], [-0.55, 2.7, -0.2, 1]]) {
        const s = new THREE.IcosahedronGeometry(rad * size, 1); s.translate(x + dx * size, y + dy * size, z + dz * size);
        kit.add(leaves, s);
      }
    };
    const band = (use: string, nth = 0) => bands.filter((b) => b.use === use)[nth];

    if (def.lamps) {
      const p = band('pavement');
      if (p) for (let x = -LATERAL + ((a.building * 5) % 14); x < LATERAL; x += 14) lamp(x, p.z1 - 0.6);
    }
    if (def.tram) {
      const road = band('road');
      if (road) {
        const mid = (road.z0 + road.z1) / 2;
        for (const dz of [-1.6, -0.9, 0.9, 1.6]) kit.box(plain('#6d6a66', 0.6), -BACKDROP_GROUND_HALF, STREET, mid + dz - 0.05, BACKDROP_GROUND_HALF, STREET + 0.03, mid + dz + 0.05);
      }
    }
    if (def.trees === 'street') {
      const far = band('pavement', 1);
      if (far) for (let x = -LATERAL + 4 + ((a.building * 3) % 10); x < LATERAL; x += 10) tree(x + (r() - 0.5) * 2, (far.z0 + far.z1) / 2, STREET + 0.12, 0.9 + r() * 0.25);
    }
    if (def.id === 'back-gardens') {
      // Fenced gardens, yours and the far terrace's, each with a shed, a tree or a washing line.
      const fence = plain('#b39472', 0.95);
      for (const g of bands.filter((b) => b.use === 'garden')) {
        for (const bd of row) {
          kit.box(fence, bd.x0 - 0.05, STREET, g.z0, bd.x0 + 0.05, STREET + 1.05, g.z1);
          const rr = rng(buildingSeed(a.place, bd.b * 17 + Math.round(g.z0)));
          const pick = rr();
          const cx = bd.x0 + 2 + rr() * (bd.x1 - bd.x0 - 4), cz = g.z0 + 1.5 + rr() * (g.z1 - g.z0 - 3);
          if (pick < 0.35) {
            kit.box(plain(['#7f9a6a', '#b88c5a', '#6f8fa6'][Math.floor(rr() * 3)], 0.9), cx - 1, STREET, cz - 0.8, cx + 1, STREET + 1.9, cz + 0.8);
            kit.add(plain('#5e6064', 0.9), gableGeo(cx - 1.1, cx + 1.1, STREET + 1.9, cz + 0.9, cz - 0.9, 0.6));
          } else if (pick < 0.7) tree(cx, cz, STREET, 0.8 + rr() * 0.3, rr() < 0.5 ? '#6f9a58' : '#86a95e');
          else {
            for (const dx of [-2, 2]) kit.box(metal, cx + dx - 0.04, STREET, cz - 0.04, cx + dx + 0.04, STREET + 2, cz + 0.04);
            for (let i = 0; i < 5; i++) {
              const c = ['#f2f0ea', '#9ec5df', '#f2b8a8', '#e8d27a', '#b9d4a7'][Math.floor(rr() * 5)];
              kit.box(plain(c, 0.95), cx - 1.8 + i * 0.75, STREET + 1.3, cz - 0.02, cx - 1.25 + i * 0.75, STREET + 1.95, cz + 0.03);
            }
          }
        }
        kit.box(fence, -LATERAL, STREET, g.z1 - 0.06, LATERAL, STREET + 1.05, g.z1 + 0.06);
        kit.box(fence, -LATERAL, STREET, g.z0 - 0.06, LATERAL, STREET + 1.05, g.z0 + 0.06);
      }
    }
    if (def.id === 'seafront') {
      // A sea wall and railing along the promenade, beach huts on the sand.
      const prom = band('pavement'), beach = band('beach');
      if (prom && beach) {
        kit.box(plain('#c8bfae', 0.9), -BACKDROP_GROUND_HALF, STREET - 0.6, prom.z1 - 0.3, BACKDROP_GROUND_HALF, STREET + 0.12, prom.z1);
        const rail = plain('#e9eef0', 0.6, 0.2);
        for (let x = -LATERAL; x < LATERAL; x += 1.2) kit.box(rail, x - 0.04, STREET + 0.12, prom.z1 - 0.2, x + 0.04, STREET + 1.1, prom.z1 - 0.12);
        kit.box(rail, -LATERAL, STREET + 1.05, prom.z1 - 0.22, LATERAL, STREET + 1.12, prom.z1 - 0.1);
        for (let x = -LATERAL + 3; x < LATERAL; x += 14) lamp(x, prom.z1 - 0.7);
        const huts = ['#e86a5c', '#5aa0c8', '#f2c94c', '#7cc39a', '#f4f1ea', '#c98bd6'];
        const by = STREET - 0.45;
        for (let x = -LATERAL + ((a.building * 7) % 11); x < LATERAL; x += 2.6) {
          if (r() < 0.25) continue;
          const c = huts[Math.floor(r() * huts.length)];
          kit.box(plain(c, 0.85), x, by, beach.z0 + 0.6, x + 1.9, by + 1.7, beach.z0 + 2.4);
          kit.add(plain('#f4f1ea', 0.8), gableGeo(x - 0.1, x + 2.0, by + 1.7, beach.z0 + 2.55, beach.z0 + 0.45, 0.55));
        }
      }
    }
    if (def.id === 'lane-fields') {
      // Picket fences round your gardens, a hedgerow with trees along the lane, hedged fields,
      // a few cottages off in the fields and the hills beyond.
      const garden = band('garden'), lane = band('lane');
      const picket = plain('#f4f1ea', 0.85);
      if (garden) {
        kit.box(picket, -LATERAL, STREET, garden.z1 - 0.2, LATERAL, STREET + 0.9, garden.z1 - 0.12);
        for (const bd of row) {
          kit.box(picket, bd.x0 - 0.04, STREET, garden.z0, bd.x0 + 0.04, STREET + 0.9, garden.z1);
          kit.box(picket, bd.x1 - 0.04, STREET, garden.z0, bd.x1 + 0.04, STREET + 0.9, garden.z1);
          const rr = rng(buildingSeed(a.place, bd.b * 29));
          for (let i = 0; i < 22; i++) {
            const f = new THREE.IcosahedronGeometry(0.1 + rr() * 0.08, 0);
            f.translate(bd.x0 + 0.6 + rr() * (bd.x1 - bd.x0 - 1.2), STREET + 0.25, garden.z0 + 0.5 + rr() * 1.4);
            kit.add(leafy(['#e58fa8', '#f2d06b', '#b39ddb', '#f4f1ea', '#e8775a'][Math.floor(rr() * 5)], 'evergreen'), f);
          }
        }
      }
      if (lane) {
        const hedge = leafy('#5f8a4a', 'evergreen');
        kit.box(hedge, -BACKDROP_GROUND_HALF, STREET, lane.z1, BACKDROP_GROUND_HALF, STREET + 1.3, lane.z1 + 1);
        for (let x = -LATERAL + 5; x < LATERAL; x += 9 + r() * 8) tree(x, lane.z1 + 0.5, STREET, 1.2 + r() * 0.5, r() < 0.5 ? '#6a9450' : '#7aa257');
      }
      for (const f of bands.filter((b) => b.use === 'field')) {
        const hedge = leafy('#5f8a4a', 'evergreen');
        kit.box(hedge, -BACKDROP_GROUND_HALF, STREET, f.z1 - 0.5, BACKDROP_GROUND_HALF, STREET + 1.2, f.z1 + 0.5);
        for (let x = -LATERAL + ((a.building * 11) % 23); x < LATERAL; x += 26 + r() * 10) kit.box(hedge, x - 0.5, STREET, f.z0, x + 0.5, STREET + 1.2, f.z1);
      }
      // Cottages in the fields beyond.
      const last = bands[bands.length - 1];
      const cottage = (x: number, z: number) => {
        const tint = def.opposite.tints[Math.floor(r() * def.opposite.tints.length)];
        kit.box(facadeMat('render', 'window', tint, def.facade.trim), x, STREET, z, x + BW, STREET + 2 * S, z + 6, { w: BW / 2, h: S, ox: x, oy: STREET });
        kit.add(plain('#a85f43', 0.8), gableGeo(x - 0.2, x + BW + 0.2, STREET + 2 * S, z - 0.3, z + 6.3, 2.4));
        kit.box(plain(tint, 0.9), x + BW - 1.4, STREET + 2 * S, z + 2.6, x + BW - 0.6, STREET + 2 * S + 3.4, z + 3.4);
      };
      for (let x = -LATERAL + 10 + r() * 20; x < LATERAL; x += 30 + r() * 25) cottage(x, last.z1 + 4 + r() * 10);
      // The hills: big soft mounds far off.
      for (let x = -BACKDROP_GROUND_HALF; x < BACKDROP_GROUND_HALF; x += 28 + r() * 16) {
        const hill = new THREE.SphereGeometry(1, 16, 10);
        hill.scale(22 + r() * 12, 7 + r() * 6, 14 + r() * 6);
        hill.translate(x, STREET - 1, last.z1 + 30 + r() * 25);
        kit.add(plain(['#7fa462', '#8aae6a', '#71985a'][Math.floor(r() * 3)], 0.95), hill);
      }
    }
    for (const p of pools) this.root.add(p);
  }

  /** Walkers on the pavements and lanes, and whatever drives (or sails) past. */
  private buildLife(def: BackdropDef, bands: { z0: number; z1: number; x0?: number; x1?: number; use: string; ground: GroundKind }[], a: Address) {
    const r = rng(buildingSeed(a.place, a.building) + 4242);
    const lanes = bands.filter((b) => b.use === 'pavement' || b.use === 'lane');
    const count = Math.min(WALKERS, Math.round(def.life.walkers * 12));
    if (count && lanes.length) {
      // The same people as in the rooms: avatars in random looks, walking with the walk cycle,
      // umbrellas and all. Kept to the stretch of street the camera can see.
      for (let i = 0; i < count; i++) {
        const lane = lanes[i % lanes.length];
        const nearGarden = def.level === 'ground' && lane.use === 'lane';
        const z0 = lane.z0 + (nearGarden ? 0.38 : 0.6);
        const z1 = nearGarden ? Math.min(lane.z1 - 0.45, z0 + 0.55) : lane.z1 - 0.6;
        const y = this.streetY + (lane.use === 'pavement' ? 0.12 : 0);
        const model = new AvatarModel(passerbyLook());
        model.walking = true;
        this.walkerGroup.add(model.root);
        // Their stretch: the strip's own length where it ends in view, else out of view either side.
        const end0 = (lane.x0 ?? -Infinity) + 0.6, end1 = (lane.x1 ?? Infinity) - 0.6;
        const lo = Math.max(-WALK_SPAN, end0), hi = Math.min(WALK_SPAN, end1);
        const wanted = nearGarden ? this.room.width / 2 + (Math.random() * 2 - 1) * 12 : (Math.random() * 2 - 1) * WALK_SPAN;
        this.walkers.push({ model, x: Math.min(hi, Math.max(lo, wanted)), y, z: z0 + Math.random() * (z1 - z0), dir: Math.random() < 0.5 ? -1 : 1,
          speed: 0.75 + Math.random() * 0.45, nearGarden, lo, hi, openLo: end0 < -WALK_SPAN, openHi: end1 > WALK_SPAN });
      }
    }
    const lanesOf = (use: string) => bands.filter((b) => b.use === use);
    const add = (obj: THREE.Object3D, lanes: number[], speed: number, span: number, y: number) => {
      obj.position.y = y;
      this.root.add(obj);
      this.movers.push({ obj, x: (r() * 2 - 1) * LATERAL, z: lanes[0], dir: r() < 0.5 ? -1 : 1, speed, wait: r() * 20, span, lanes });
    };
    const boxMesh = (w: number, h: number, d: number, c: string, y = 0, emissive = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), emissive ? lampHead() : plain(c, 0.6));
      m.position.y = y + h / 2;
      return m;
    };
    if (def.life.vehicle === 'tram') {
      const road = lanesOf('road')[0];
      if (road) {
        const mid = (road.z0 + road.z1) / 2;
        for (let k = 0; k < 2; k++) {
          const tram = new THREE.Group();
          for (const dx of [-5, 5]) {
            const car = boxMesh(9.6, 2.5, 2.3, '#e8dcc0', 0.25); car.position.x = dx; tram.add(car);
            const band = boxMesh(9.62, 0.6, 2.32, '#2f6f5e', 0.25); band.position.x = dx; tram.add(band);
            const win = boxMesh(8.6, 0.8, 2.34, '#ffffff', 1.35, true); win.position.x = dx; tram.add(win);
            const roof = boxMesh(9.2, 0.25, 2.0, '#8d8781', 2.75); roof.position.x = dx; tram.add(roof);
          }
          add(tram, [mid - 1.25, mid + 1.25], 6.5, 21, STREET);
        }
      }
    }
    if (def.life.vehicle === 'boat') {
      const sea = lanesOf('sea')[0];
      if (sea) for (let k = 0; k < 4; k++) {
        const boat = new THREE.Group();
        boat.add(boxMesh(3, 0.6, 1.2, ['#c0533f', '#2c5f8a', '#f4f1ea'][k % 3]));
        const sail = new THREE.Mesh(gableGeo(-0.05, 0.05, 0.6, 0.0, -1.4, 2.6), plain('#fbfaf5', 0.9));
        sail.rotation.y = Math.PI / 2; sail.position.x = 0.2;
        boat.add(sail);
        const z = sea.z0 + 6 + k * 7 + r() * 4;
        add(boat, [z], 1.2 + r() * 0.8, 6, STREET - 0.85);
      }
    }
    if (def.life.vehicle === 'tractor') {
      const lane = lanesOf('lane')[0];
      if (lane) {
        const t = new THREE.Group();
        t.add(boxMesh(2.2, 1.0, 1.4, '#c0392b', 0.5));
        t.add(boxMesh(1.0, 1.0, 1.2, '#2f2f35', 1.5));
        add(t, [(lane.z0 + lane.z1) / 2], 2.2, 4, STREET);
      }
    }
    if (def.life.sheep) {
      const field = lanesOf('field')[1] ?? lanesOf('field')[0];
      if (field) {
        const flock = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 1), plain('#f1eee6', 0.95), 26);
        for (let i = 0; i < 26; i++) {
          this.dummy.position.set((r() * 2 - 1) * 50, STREET + 0.5, field.z0 + 1.5 + r() * (field.z1 - field.z0 - 3));
          this.dummy.scale.set(1.3, 0.85, 0.9);
          this.dummy.updateMatrix();
          flock.setMatrixAt(i, this.dummy.matrix);
        }
        this.root.add(flock);
      }
    }
  }

  // ------------------------------------------------------------ per frame
  /** Ease the cut groups, move the street life, and match the room's light and weather. */
  update(dt: number, t: number, az: number, light: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; haze: THREE.Color; day: number; minute: number }, fx: WeatherFx) {
    if (!this.active || !this.def) return;
    // Cuts: the same test the walls use (World.updateWallVisibility), by side.
    let cutsMoving = false;
    for (const c of this.cuts) {
      const want = cutDrops(c.side, az) ? 0 : 1;
      const next = this.settleCuts ? want : c.cut + (want - c.cut) * Math.min(1, dt * 10);
      if (Math.abs(next - c.cut) > 0.0005) cutsMoving = true;
      c.cut = Math.abs(next - want) < 0.002 ? want : next;
      // Walls squash to a low stub round the section cap; roofs go altogether.
      c.body.scale.y = c.roof.scale.y = Math.max(c.stub, c.cut);
      c.roof.visible = c.cut > 0.35;
    }
    if (this.cuts.length) this.settleCuts = false;
    // Light: copy the room's, pointing the same way.
    this.hemi.color.copy(light.hemi.color); this.hemi.groundColor.copy(light.hemi.groundColor); this.hemi.intensity = light.hemi.intensity;
    this.sun.color.copy(light.sun.color); this.sun.intensity = light.sun.intensity; this.sun.shadow.intensity = light.sun.shadow.intensity;
    // Far enough off that its shadow camera takes in the tops of the buildings round the room.
    this.sun.position.copy(light.sun.position).sub(light.sun.target.position).setLength(SUN_DISTANCE);
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = settings.detail === 'full';
    // Haze: the sky's colour, thicker in fog.
    this.fog.color.copy(light.haze);
    this.fog.near = 64 - 6 * fx.fog;
    this.fog.far = 64 + 120 * (1 - Math.min(1, fx.fog)) ** 2 + 22;
    // Windows: lit after dark (fewer in the small hours), a few on a dark day.
    const night = 1 - light.day;
    const smallHours = light.minute > 60 && light.minute < 330;
    GLOW.uGlow.value = THREE.MathUtils.smoothstep(night, 0.15, 0.75) + 0.2 * fx.cloud * light.day;
    GLOW.uLit.value = night > 0.15 ? (smallHours ? 0.18 : 0.55) : 0.25 * fx.cloud;
    poolMat().opacity = 0.55 * night;

    // Walkers stroll, fewer at night and in the rain; umbrellas up in rain and snow.
    // With weather detail off the street stays empty, and the backdrop is redrawn only when the view moves.
    const quiet = settings.detail === 'off';
    const life = quiet ? { walkers: 0, traffic: 0 } : streetLife(light.day, fx);
    if (this.walkers.length) {
      this.walkerFrame.dt = Math.min(0.15, this.walkerFrame.dt + dt);
      this.walkerFrame.time = t;
      this.walkerFrame.shown = Math.round(this.walkers.length * life.walkers);
      this.walkerFrame.umbrella = fx.rain > 0.15 || fx.snow > 0.3;
    }
    this.movers.forEach((m, i) => {
      m.obj.visible = i < Math.ceil(this.movers.length * life.traffic) && m.wait <= 0;
      if (m.wait > 0) { m.wait -= dt; return; }
      m.x += m.dir * m.speed * dt;
      if (Math.abs(m.x) > LATERAL + m.span) {
        // Off the end: wait a while, then come back the other way, in the other lane.
        m.dir = -m.dir as 1 | -1;
        m.x = -m.dir * (LATERAL + m.span);
        m.wait = 8 + Math.random() * 25;
        m.z = m.lanes[m.dir > 0 ? 0 : m.lanes.length - 1];
      }
      m.obj.position.x = m.x;
      m.obj.position.z = m.z;
    });
    this.graze(dt, light.day < 0.15);
    const falling = this.precipitation.update(t, fx, settings.detail, this.room.width, this.room.depth, this.streetY);
    // The people in the Court below are real players, so they stay whatever the detail.
    let peopleMoving = false;
    if (this.people.size) {
      this.peopleFrame.dt = Math.min(0.5, this.peopleFrame.dt + dt);
      this.peopleFrame.time = t;
      this.peopleFrame.umbrella = fx.rain > 0.15 || fx.snow > 0.3;
      for (const p of this.people.values()) peopleMoving ||= Math.abs(p.tx - p.x) + Math.abs(p.tz - p.z) > 0.02;
    }
    this.moving = cutsMoving || falling || peopleMoving || (!quiet && (this.walkers.length > 0 || this.grazers.length > 0 || this.movers.some((m) => m.obj.visible)));
  }

  /** Animals in their fields: graze a while, then amble to another spot in their patch, clear
   *  of the others in it, turning to face the way they go. They lie still after dark (`resting`).
   *  The map explorer calls this too, so its fields move. */
  graze(dt: number, resting = false) {
    updateGrazers(this.grazers, dt, resting);
  }

  /** Hold the walkers' pose between backdrop redraws so the blurred colour and the sharp
   *  depth describe the same silhouette, including any umbrella raised this frame. */
  private drawWalkerPoses() {
    const { dt, time, shown, umbrella } = this.walkerFrame;
    this.walkerFrame.dt = 0;
    this.walkers.forEach((w, i) => {
      w.model.root.visible = i < shown && (w.nextArrival === undefined || time >= w.nextArrival);
      if (!w.model.root.visible) return;
      if (w.nextArrival !== undefined) {
        // Someone new comes on from an end out of view.
        w.nextArrival = undefined;
        w.dir = w.openLo && w.openHi ? (Math.random() < 0.5 ? -1 : 1) : w.openLo ? 1 : -1;
        w.x = w.dir > 0 ? w.lo : w.hi;
        w.speed = 0.75 + Math.random() * 0.45;
        w.model.setLook(passerbyLook());
      }
      w.x += w.dir * w.speed * dt;
      const past = w.x > w.hi ? 'hi' : w.x < w.lo ? 'lo' : null;
      if (past && (past === 'hi' ? w.openHi : w.openLo)) {
        w.nextArrival = time + 4 + Math.random() * 15;
        w.model.root.visible = false;
        return;
      }
      // The end of the lane or pavement, in view: turn round.
      if (past) { w.x = past === 'hi' ? w.hi : w.lo; w.dir = -w.dir; }
      w.model.root.position.set(w.x, w.y, w.z);
      w.model.root.rotation.y = Math.atan2(w.dir, 0);
      w.model.umbrellaWanted = umbrella;
      w.model.update(dt, time);
      if (w.nearGarden) w.model.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material && o.material.visible && o.material.depthWrite && !o.material.transparent) {
          o.layers.enable(OCCLUDE_LAYER);
        }
      });
    });
  }

  /** Draw the backdrop into its targets and blur it, unless nothing has changed since last time. */
  render(renderer: THREE.WebGLRenderer, camera: THREE.OrthographicCamera) {
    if (!this.active || backdropDebug.mode === 'off') return;
    const scale = SCALE[settings.detail];
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(4, Math.round(this.size.x * scale)), h = Math.max(4, Math.round(this.size.y * scale));
    let resized = false;
    if (this.rt.width !== w || this.rt.height !== h) {
      for (const t of [this.rt, this.blurA, this.blurB]) t.setSize(w, h);
      resized = true;
    }
    // Skip the redraw when the camera hasn't moved and nothing on screen is moving, but
    // refresh now and then for the light and weather.
    const now = performance.now();
    const m = camera.matrixWorld.elements, p = camera.projectionMatrix.elements;
    let same = !resized && this.lastMode === backdropDebug.mode;
    this.lastMode = backdropDebug.mode;
    for (let i = 0; i < 16 && same; i++) same = this.lastCam[i] === m[i] && this.lastCam[16 + i] === p[i];
    if (same && now - this.lastDraw < (this.moving ? 60 : 400)) return;
    this.lastCam.set(m, 0); this.lastCam.set(p, 16);
    this.lastDraw = now;
    this.drawWalkerPoses();
    this.drawPeople();

    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearAlpha();
    const prevColour = renderer.getClearColor(new THREE.Color());
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, camera);

    const u = this.blurMat.uniforms;
    u.uInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    const blur = backdropDebug.mode === 'sharp' ? 0 : 1;
    u.uPxPerUnit.value = blur * h / (camera.top - camera.bottom);
    u.uMaxPx.value = blur * 6 * (h / 540);
    this.quad.material = this.blurMat;
    u.tColor.value = this.rt.texture; u.uStep.value.set(1 / w, 0);
    renderer.setRenderTarget(this.blurA); renderer.clear(); renderer.render(this.quadScene, this.quadCam);
    u.tColor.value = this.blurA.texture; u.uStep.value.set(0, 1 / h);
    renderer.setRenderTarget(this.blurB); renderer.clear(); renderer.render(this.quadScene, this.quadCam);
    this.quad.material = this.compositeMat;
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColour, prevClear);
  }

  /** Lay the blurred backdrop on the current target (the screen), under the room. */
  composite(renderer: THREE.WebGLRenderer) {
    if (backdropDebug.mode === 'off') return;
    if (!this.active) return;
    this.quad.material = this.compositeMat;
    renderer.render(this.quadScene, this.quadCam);
  }

  /** Write near scenery's depth (sharp, full size) before drawing the room. A garden walker
   *  can pass in front of the hedge from one view and be hidden by it from the other. */
  occlude(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    if (!this.active || backdropDebug.mode === 'off') return;
    const mask = camera.layers.mask;
    camera.layers.set(OCCLUDE_LAYER);
    this.scene.overrideMaterial = this.depthMat;
    const fog = this.scene.fog;
    this.scene.fog = null;
    renderer.render(this.scene, camera);
    this.scene.fog = fog;
    this.scene.overrideMaterial = null;
    camera.layers.mask = mask;
  }

  /** How the home's own facade looks, so the balcony's wall matches the building. */
  static facadeLook(def: BackdropDef, a: Address): { kind: 'brick' | 'render'; tint: string } {
    return { kind: def.facade.kind, tint: buildingTint(def, a.place, a.building) };
  }
}

/** A smooth painted render for the balcony's wall on a rendered building, tinted by its material. */
let renderTex: THREE.Texture | null = null;
export function renderTexture(): THREE.Texture {
  if (renderTex) return renderTex;
  const [c, x] = canvas2d(128, 128);
  plasterCanvas(x, 128, 128, '#ffffff', 77);
  renderTex = new THREE.CanvasTexture(c);
  renderTex.colorSpace = THREE.SRGBColorSpace;
  renderTex.wrapS = renderTex.wrapT = THREE.RepeatWrapping;
  return renderTex;
}

/** Balconies sit this far up the building (exported for the renderer's base slab). */
export const BALCONY_HEIGHT = BALCONY_STOREY * S;
