import type { FurnitureDef } from '../types';
import { B, C } from './parts';

// Desks, a printer and a lounge sofa from Braken Court (the MI7 project's duty office), sold in
// Pebble Court's shops (shared/shops.ts). The rest of that office is in office.ts.

const equipment = '#667278', steel = '#8e999d', laminate = '#c9bca6';
const desk = [
  ...[-.83, .83].flatMap(x => [-.34, .34].map(z => B([.06, .71, .06], [x, 0, z], steel))),
  B([1.92, .05, .85], [0, .71, 0], laminate),
  B([1.76, .05, .04], [0, .55, -.29], equipment),
];

export function officeLaptop(x: number, y: number, z: number, faces: 1 | -1) {
  return [
    B([.40, .022, .27], [x, y, z], equipment, { r: .008 }),
    B([.32, .004, .12], [x, y + .022, z - faces * .025], '#5e666b', { r: .002 }),
    B([.12, .004, .05], [x, y + .022, z + faces * .077], '#6d7c82', { r: .002 }),
    B([.40, .25, .019], [x, y + .026, z - faces * .125], equipment, { rot: [-faces * 13, 0, 0], r: .009 }),
    B([.365, .213, .005], [x, y + .043, z - faces * .116], '#527a8b', { rot: [-faces * 13, 0, 0], role: 'glass', r: .002 }),
  ];
}

export const dutyOfficeFurniture: FurnitureDef[] = [
  {
    id: 'duty-workstation', name: 'Department Workstation', kind: 'floor', theme: 'office',
    size: [2, 1], height: 1.37, price: 160,
    desc: 'A laminate desk with two monitors, a phone and case paperwork.',
    parts: [
      ...desk,
      ...[-.41, .22].flatMap(x => [
        B([.58, .35, .05], [x, .99, -.17], equipment),
        B([.53, .29, .014], [x, 1.02, -.138], '#4a7179'),
        B([.08, .2, .07], [x, .79, -.18], steel),
        B([.23, .025, .18], [x, .76, -.18], equipment),
      ]),
      B([.4, .023, .145], [-.14, .76, .21], equipment),
      B([.07, .035, .105], [.16, .76, .23], equipment),
      B([.17, .045, .27], [.65, .76, .03], equipment),
      B([.12, .028, .19], [.68, .805, .02], '#738087'),
      B([.25, .018, .33], [-.67, .76, .14], '#e9e6d9'),
      B([.22, .56, .36], [.63, 0, -.17], '#7c8a91'),
    ],
  },
  {
    id: 'duty-laptop-station', name: 'Laptop Workstation', kind: 'floor', theme: 'office',
    size: [2, 1], height: 1.06, price: 140,
    desc: 'An open laptop and case notes on a laminate desk.',
    parts: [
      ...desk,
      ...officeLaptop(.5, .76, .27, 1),
      B([.31, .022, .31], [.06, .76, .19], '#e9e6d9', { r: .005 }),
      B([.16, .07, .25], [-.55, .76, .05], equipment),
    ],
  },
  {
    id: 'duty-printer', name: 'Department Printer', kind: 'floor', theme: 'office',
    size: [2, 1], height: 1.32, price: 130,
    desc: 'A shared printer with a control panel and an output tray.',
    parts: [
      B([1.84, .7, .85], [0, 0, 0], steel),
      B([1.56, .36, .69], [0, .7, 0], '#e0e4e1'),
      B([1.45, .13, .67], [0, 1.08, -.01], equipment),
      B([.8, .09, .04], [-.12, .91, .35], equipment),
      B([.46, .01, .18], [-.1, .92, .4], '#f5f4ed'),
      B([.16, .04, .19], [.61, 1.21, .17], '#66868c'),
    ],
  },
];

const upholstery = '#7a857f', cushion = '#8f9994', oakFoot = '#a9875f';
export const brakenFurniture: FurnitureDef[] = [
  {
    id: 'site-lounge-sofa', name: 'Lounge Sofa', kind: 'floor', theme: 'office',
    size: [2, 1], height: 0.9, seat: 0.52, price: 150,
    desc: 'A square-armed contract two-seater in wipe-clean grey-green weave.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => C([0.06, 0.1, 0.06], [sx * 0.84, 0, sz * 0.3], oakFoot, { role: 'wood' }))),
      B([1.92, 0.3, 0.84], [0, 0.1, 0.02], upholstery, { role: 'fabric', t: 'fabric', r: 0.04 }),
      B([1.92, 0.5, 0.22], [0, 0.4, -0.29], upholstery, { role: 'fabric', t: 'fabric', r: 0.04 }),
      ...[-1, 1].map(sx => B([0.18, 0.28, 0.84], [sx * 0.87, 0.4, 0.02], upholstery, { role: 'fabric', t: 'fabric', r: 0.04 })),
      ...[-1, 1].map(sx => B([0.76, 0.12, 0.6], [sx * 0.39, 0.4, 0.08], cushion, { role: 'fabric', t: 'fabric', r: 0.04 })),
    ],
  },
];
