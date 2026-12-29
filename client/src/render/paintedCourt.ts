import * as THREE from 'three';
import { GROUND, groundAtTile, type GroundKind } from '../../../shared/ground';
import type { FurnitureDef, PlacedItem, RoomShape } from '../../../shared/types';
import { GROUND_TINT, tone } from './style';
import { courtPlanting, randomStream } from './courtPlanting';
import { sprigMeshes } from './courtSprigs';
import { groundTexture } from './textures';
import { outdoorMaterial } from './weather';

// One repeating sheet of brush marks. Red and green carry separate washes,
// blue collects pigment along the rims and in the splits between bristles.
function brushSheet() {
  const random = randomStream(295);
  const canvas = document.createElement('canvas');
  const n = canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808000';
  ctx.fillRect(0, 0, n, n);
  for (let i = 0; i < 1750; i++) {
    const x = random()*n, y = random()*n, angle = random()*2 - 1;
    const w = 5 + 41*random()**2, h = w*(0.18 + random()*0.45);
    const r = Math.floor(random()*256), g = Math.floor(random()*256);
    const path = new Path2D();
    for (let j = 0; j < 20; j++) {
      const a = j*Math.PI/10;
      path.lineTo(Math.cos(a)*w*(0.62+random()*0.46), Math.sin(a)*h*(0.72+random()*0.33));
    }
    path.closePath();
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      if (x+dx < -60 || x+dx > n+60 || y+dy < -60 || y+dy > n+60) continue;
      ctx.save();
      ctx.translate(x+dx, y+dy);
      ctx.rotate(angle);
      ctx.fillStyle = `rgba(${r},${g},0,0.68)`;
      ctx.fill(path);
      ctx.strokeStyle = `rgba(${r},${g},255,0.42)`;
      ctx.stroke(path);
      ctx.clip(path);
      ctx.fillStyle = 'rgba(255,255,200,0.16)';
      ctx.fillRect(-w,-h*0.55,1.6*w,1);
      ctx.fillRect(-w,h*0.36,2*w,0.65);
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Adapted from Shadeland fineDabs (see Shadeland-LICENSE.txt).
// Rotate each finer layer and let it disappear before it can shimmer.
const brush = `
uniform sampler2D brushSheet;
varying vec3 brushPos;
vec3 dabs(vec2 p) {
  vec2 dx = dFdx(p), dy = dFdy(p);
  float px = max(length(dx), length(dy));
  vec3 sum = vec3(0.);
  mat2 turn = mat2(.8,.6,-.6,.8);
  float k = .16;
  for (int i = 0; i < 3; ++i) {
    float weight = 1. - smoothstep(.002, .014, px*k);
    vec3 t = textureGrad(brushSheet, p*k + float(i)*.37, dx*k, dy*k).rgb;
    sum += (t - vec3(.5,.5,.09)) * weight;
    p = turn*p; dx = turn*dx; dy = turn*dy;
    k *= 3.8;
  }
  return sum;
}`;

const groundWash = `
  // Sample across the grid boundary with a broken edge. Only grow into
  // neighbouring paths, never onto raised soil, decking or the pond.
  vec2 q = brushPos.xz + paint.xy*.24;
  vec2 boundary = floor(q+.5);
  vec2 edge = (boundary + clamp((q-boundary)*4.,-.5,.5)) / lawnSize;
  float green = smoothstep(.12,.88,texture2D(lawnMask,edge).r);
  vec3 meadow = mix(sage,straw,clamp(.43 + paint.y*.82,0.,1.));
  vec3 stone = mix(diffuseColor.rgb, limestone, .38);
  diffuseColor.rgb = mix(stone, meadow, green);
`;

type Surface = 'grass' | 'path' | 'brick' | 'wood' | 'leaves' | 'paintwork' | 'soil' | 'gravel' | 'earth';

/** Owned by the single Court showroom, never by a gameplay World. */
export class PaintedCourt {
  private sheet = brushSheet();
  private mask: THREE.DataTexture;
  private crowns = new Map<number, THREE.BufferGeometry>();
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private planting: ReturnType<typeof sprigMeshes> = [];
  private surfaces = new Map<GroundKind, THREE.Material>();
  readonly water = {
    brush: this.sheet, shallow: new THREE.Color(tone('#96cbb3')),
    deep: new THREE.Color(tone('#316e70')), sky: new THREE.Color(tone('#b9deed')),
  };

  constructor(private shape: RoomShape, private finish: boolean) {
    const { width, depth } = shape;
    const data = new Uint8Array(width*depth);
    for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++) {
      const ground = groundAtTile(shape,x,z);
      if (ground?.grows || ground?.water) data[z*width+x] = 255;
    }
    this.mask = new THREE.DataTexture(data,width,depth,THREE.RedFormat);
    this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter;
    this.mask.needsUpdate = true;
  }

  plant(parent: THREE.Group, items: readonly PlacedItem[]) {
    this.clearPlants();
    this.planting = sprigMeshes(courtPlanting(this.shape, items));
    parent.add(...this.planting);
  }

  clearPlants() {
    for (const mesh of this.planting) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.planting = [];
  }

  updatePlants(winter: number, snow: number) {
    const [leaves, flowers, crops] = this.planting;
    if (!flowers) return;
    flowers.visible = winter < .45 && snow < .15;
    crops.visible = winter < .7 && snow < .35;
    leaves.visible = snow < .65;
  }

  ground(kind: GroundKind) {
    let mat = this.surfaces.get(kind);
    if (!mat) {
      const g = GROUND[kind];
      const base = new THREE.MeshStandardMaterial({ map: groundTexture(kind), color: GROUND_TINT, roughness: .95 });
      const surface = g.grows ? 'grass' : g.raised ? 'soil'
        : g.detail === 'earth' || g.detail === 'gravel' ? g.detail : 'path';
      this.paint(base, surface);
      mat = outdoorMaterial(base, false, g.grows ? 'grass' : undefined);
      this.surfaces.set(kind, mat);
    }
    return mat;
  }

  // Apply before outdoorMaterial so seasonal colours, wetness and snow
  // operate on the dry painted pigment, and retain the existing lighting.
  paint(mat: THREE.MeshStandardMaterial, surface: Surface) {
    const ground = surface === 'grass' || surface === 'path' || surface === 'gravel' || surface === 'earth';
    mat.customProgramCacheKey = () => `court-paint|${surface}|${this.finish}`;
    mat.onBeforeCompile = shader => {
      const colour = (hex: string) => ({ value: new THREE.Color(tone(hex)) });
      Object.assign(shader.uniforms, {
        brushSheet: { value: this.sheet }, lawnMask: { value: this.mask },
        lawnSize: { value: new THREE.Vector2(this.mask.image.width,this.mask.image.height) },
        sage: colour('#74af98'), straw: colour('#c4d887'), limestone: colour('#e1cba8'),
      });
      shader.vertexShader = 'varying vec3 brushPos;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nbrushPos = position;');
      shader.fragmentShader = brush + `
        uniform sampler2D lawnMask;
        uniform vec2 lawnSize;
        uniform vec3 sage, straw, limestone;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 paint = dabs(${ground || surface === 'soil' ? 'brushPos.xz' : 'brushPos.xy + brushPos.z*vec2(.73,.46)'});
        ${surface === 'grass' ? 'diffuseColor.rgb = limestone;' : ''}
        ${surface === 'soil' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21,.104,.055),.74);' : ''}
        ${surface === 'earth' ? 'diffuseColor.rgb *= vec3(.92,.72,.58);' : ''}
        ${surface === 'gravel' ? `
          vec2 grit = texture2D(brushSheet, brushPos.xz * 1.8).rg;
          diffuseColor.rgb = mix(diffuseColor.rgb, limestone, .17) * (.68 + grit.r*.57 + grit.g*.19);
        ` : ''}
        ${ground ? groundWash : ''}
        ${surface === 'brick' ? 'diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.58,.28,.19),.33 + paint.y*.29);' : ''}
        ${surface === 'wood' ? 'diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.14,.29,.19),.22);' : ''}
        diffuseColor.rgb *= max(.35, 1. + paint.x*.44 - paint.z*.32);
        diffuseColor.rgb += vec3(.012,.036,.066) * (1. - paint.y);
      `);
      if (this.finish) shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `
        #include <colorspace_fragment>
        float tooth = texture2D(brushSheet, gl_FragCoord.xy/512.).b;
        gl_FragColor.rgb = gl_FragColor.rgb * vec3(.97,.97,.95) + vec3(.043,.04,.055) - .065*tooth;
      `);
    };
    return mat;
  }

  furniture(group: THREE.Group, def: FurnitureDef) {
    if (!['court-tree', 'silver-birch', 'park-bench', 'parasol-table', 'cafe-chair', 'gazebo',
      'scots-pine', 'lemon-tree', 'box-bush', 'planter-box', 'bird-bath'].includes(def.id)) return;
    group.children[0].children.forEach((mesh, i) => {
      if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
      const part = def.parts[i];
      if (!part) return;
      const leaf = part.t === 'leaf' && (def.id === 'court-tree' || def.id === 'silver-birch');
      if (leaf) {
        if (!this.crowns.has(i)) this.crowns.set(i, crown(i));
        mesh.geometry = this.crowns.get(i)!;
        mesh.scale.set(...part.size);
      }
      const base = mesh.material;
      const surface = leaf ? 'leaves' : part.t === 'wood' ? 'wood' : 'paintwork';
      const key = `${base.uuid}|${surface}|${def.id}`;
      let mat = this.materials.get(key);
      if (!mat) {
        mat = this.paint(base.clone(), surface);
        if (leaf) {
          mat.vertexColors = true;
          mat.map = null;
          mat.color.set(tone(def.id === 'silver-birch' ? '#efffc5' : '#ffffff'));
        }
        this.materials.set(key, mat);
      }
      mesh.material = mat;
    });
  }
}

// One mesh per existing leaf part keeps its weather, shadow and fade behaviour.
// Build a dense heart and small overlapping sprays around irregular lobes.
function crown(seed: number) {
  const random = randomStream(713*seed);
  const positions: number[] = [], colours: number[] = [];
  const shade = new THREE.Color(tone('#346b70')), light = new THREE.Color(tone('#b4de8b'));
  const unit = new THREE.IcosahedronGeometry(1,0).getAttribute('position');
  const leaf = new THREE.TetrahedronGeometry(1).getAttribute('position');
  const point = new THREE.Vector3();
  function cluster(centre: THREE.Vector3, size: number, k: number) {
    const colour = shade.clone().lerp(light, THREE.MathUtils.clamp(k,0,1)**2);
    const shape = size < .1 ? leaf : unit;
    for (let i = 0; i < shape.count; i++) {
      point.fromBufferAttribute(shape,i).multiplyScalar(size).add(centre);
      positions.push(point.x,point.y,point.z);
      colours.push(colour.r,colour.g,colour.b);
    }
  }
  const direction = () => {
    const a = random()*2*Math.PI, y = random()*2-1, r = Math.sqrt(1-y*y);
    return new THREE.Vector3(Math.sin(a)*r,y,Math.cos(a)*r);
  };
  cluster(new THREE.Vector3(), .39, .1);
  for (let i = 0; i < 38; i++) {
    const centre = direction().multiplyScalar(.28+random()*.1);
    const size = .105+random()*.065;
    const value = .41 + centre.y*.8 + random()*.3;
    cluster(centre,size,value-.18);
    for (let j = 0; j < 12; j++) {
      const p = direction().multiplyScalar(size).add(centre);
      cluster(p,.028+random()*.049,value+random()*.28-.1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours,3));
  geo.computeVertexNormals();
  return geo;
}
