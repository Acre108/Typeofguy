// A public-sector office, fitted out: task chairs, a briefing table, an incident board and
// screen, radios on charge, a tea point, lockers and a kit wall of hi-vis and hard hats,
// box files, the bins, and the fire point. Made for Braken Court's district office (the MI7
// project) and sold here on the Office & Workshop shelf. Floor pieces face +z; wall pieces
// stand out from the wall along +z.

import type { FurnitureDef, Part } from '../types';
import { officeLaptop } from './dutyOffice';
import { B, C } from './parts';

/** Safety colours: hi-vis yellow and orange, fire-exit green, extinguisher red. */
export const SAFETY = { hiVis: '#d6e03a', hiVisOrange: '#e8742a', exit: '#1f8a4c', fire: '#c8322b' } as const;

const steel = '#8f989c', darkSteel = '#6d7579', charcoal = '#6f767b', laminate = '#cfc9bd', white = '#f1f1ee';
const castor = (x: number, z: number): Part => C([0.05, 0.05, 0.05], [x, 0, z], '#5d6265', { role: 'hard' });

/** Five spokes on castors, round a gas lift: a task chair's base. */
const starBase = (): Part[] => [0, 72, 144, 216, 288].flatMap(a => {
  const s = Math.sin(a * Math.PI / 180), c = Math.cos(a * Math.PI / 180);
  return [B([0.05, 0.04, 0.3], [s * 0.15, 0.05, c * 0.15], darkSteel, { role: 'metal', rot: [0, a, 0], r: 0.01 }), castor(s * 0.29, c * 0.29)];
});

const hiVis = (x: number, colour: string): Part[] => [
  // Two front panels with a V between them, on shoulder straps that leave the armholes open.
  ...[-1, 1].flatMap(side => [
    B([0.225, 0.56, 0.05], [x + side * 0.12, 0.56, 0.06], colour, { role: 'fabric', t: 'fabric', r: 0.03 }),
    B([0.07, 0.12, 0.05], [x + side * 0.16, 1.1, 0.06], colour, { role: 'fabric', t: 'fabric', r: 0.02 }),
    // Two reflective strips round the body.
    ...[0.7, 0.88].map(y => B([0.23, 0.045, 0.055], [x + side * 0.12, y, 0.065], '#c9cdd0', { role: 'fabric', r: 0.01 })),
  ]),
  B([0.36, 0.03, 0.03], [x, 1.2, 0.04], darkSteel, { role: 'metal' }),
  B([0.03, 0.12, 0.05], [x, 1.18, 0.05], darkSteel, { role: 'metal' }),
];

export const officeFurniture: FurnitureDef[] = [
  {
    id: 'office-shower', name: 'Staff Shower', theme: 'office', kind: 'floor', size: [1, 1], height: 2.15, price: 90,
    desc: 'A staff shower with a privacy screen, mixer and non-slip tray.',
    parts: [
      B([.92, .08, .92], [0, 0, 0], white, { role: 'hard' }),
      B([.92, 2.12, .045], [0, 0, -.43], '#cecfcb', { role: 'hard' }),
      B([.05, 1.98, .83], [-.42, .08, 0], '#a5c0c2', { role: 'hard' }),
      B([.035, 1.98, .035], [-.42, .08, .415], steel, { role: 'metal' }),
      B([.03, .92, .03], [.02, 1.1, -.38], steel, { role: 'metal' }),
      B([.13, .027, .22], [.02, 2.02, -.28], steel, { role: 'metal' }),
      B([.17, .045, .065], [.02, 1.12, -.35], steel, { role: 'metal' }),
    ],
  },
  {
    id: 'task-chair', name: 'Task Chair', theme: 'office', kind: 'floor', size: [1, 1], height: 1.06, seat: 0.49, price: 70,
    desc: 'A swivel office chair on castors, in charcoal mesh and fabric, with fixed arms.',
    parts: [
      ...starBase(),
      C([0.05, 0.34, 0.05], [0, 0.08, 0], steel, { role: 'metal' }),
      B([0.48, 0.09, 0.46], [0, 0.42, 0.02], charcoal, { role: 'fabric', t: 'fabric', r: 0.04 }),
      B([0.06, 0.24, 0.04], [0, 0.44, -0.23], darkSteel, { role: 'metal' }),
      B([0.44, 0.48, 0.06], [0, 0.6, -0.24], charcoal, { role: 'fabric', t: 'weave', r: 0.05, rot: [-8, 0, 0] }),
      ...[-1, 1].flatMap(sx => [
        B([0.04, 0.16, 0.04], [sx * 0.25, 0.5, 0], darkSteel, { role: 'metal' }),
        B([0.06, 0.035, 0.26], [sx * 0.25, 0.66, 0], '#64696e', { role: 'hard', r: 0.015 }),
      ]),
    ],
  },
  {
    id: 'briefing-table', name: 'Briefing Table', theme: 'office', kind: 'floor', size: [2, 1], height: 0.76, surface: 0.74, table: true, price: 100,
    desc: 'A plain laminate meeting table on steel legs, with a conference phone in the middle.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => C([0.05, 0.7, 0.05], [sx * 0.86, 0, sz * 0.36], steel, { role: 'metal' }))),
      B([1.92, 0.04, 0.9], [0, 0.7, 0], laminate, { role: 'hard', r: 0.015 }),
      C([0.2, 0.035, 0.2], [0, 0.74, 0], '#616569', { role: 'hard' }),
      B([0.22, 0.004, 0.3], [-0.55, 0.74, 0.1], '#f4f2ec', { role: 'hard', r: 0 }),
      B([0.22, 0.004, 0.3], [0.5, 0.74, -0.12], '#f4f2ec', { role: 'hard', r: 0, rot: [0, 12, 0] }),
    ],
  },
  {
    id: 'incident-whiteboard', name: 'Incident Whiteboard', theme: 'office', kind: 'floor', size: [2, 1], height: 1.9, price: 90,
    desc: 'A mobile whiteboard ruled into a log: times, actions and owners, in three colours of marker.',
    parts: [
      ...[-1, 1].flatMap(sx => [
        B([0.06, 0.04, 0.52], [sx * 0.92, 0.04, 0], darkSteel, { role: 'metal' }),
        castor(sx * 0.92, 0.22), castor(sx * 0.92, -0.22),
        C([0.04, 1.82, 0.04], [sx * 0.92, 0.08, 0], steel, { role: 'metal' }),
      ]),
      B([1.84, 1.1, 0.04], [0, 0.72, 0], '#f5f6f3', { role: 'hard', r: 0.01 }),
      B([1.78, 1.04, 0.004], [0, 0.75, 0.022], '#f5f6f3', { role: 'hard', t: 'marker-board', c2: '#2d5aa0', r: 0 }),
      B([1.88, 0.04, 0.06], [0, 1.8, 0], '#c3c8ca', { role: 'metal', r: 0.01 }),
      B([1.88, 0.04, 0.06], [0, 0.7, 0], '#c3c8ca', { role: 'metal', r: 0.01 }),
      B([1.1, 0.03, 0.08], [0, 0.74, 0.05], '#c3c8ca', { role: 'metal', r: 0.01 }),
      ...['#5f5f5f', '#2d5aa0', '#c0392b'].map((colour, i) => C([0.025, 0.13, 0.025], [-0.3 + i * 0.12, 0.7175, 0.06], colour, { role: 'hard', rot: [0, 0, 90] })),
    ],
  },
  {
    id: 'incident-screen', name: 'Incident Screen', theme: 'office', kind: 'floor', size: [2, 1], height: 1.78, price: 170,
    desc: 'A big display on a stand, showing the district map with live incidents pinned to it.',
    parts: [
      B([0.9, 0.05, 0.5], [0, 0, 0], darkSteel, { role: 'metal', r: 0.02 }),
      B([0.12, 1.1, 0.08], [0, 0.05, -0.08], darkSteel, { role: 'metal' }),
      B([0.5, 0.03, 0.32], [0, 0.6, 0], darkSteel, { role: 'metal' }),
      B([0.34, 0.025, 0.24], [0, 0.63, 0.02], '#646a6e', { role: 'hard' }),
      B([1.74, 1.0, 0.07], [0, 0.76, -0.03], '#5b6064', { role: 'hard', r: 0.02 }),
      B([1.64, 0.9, 0.01], [0, 0.81, 0.01], '#607278', { role: 'hard', t: 'flood-map', c2: '#4f93ad', r: 0 }),
    ],
  },
  {
    id: 'radio-charger', name: 'Radio Charging Station', theme: 'office', kind: 'floor', size: [1, 1], height: 1.12, price: 75,
    desc: 'Six handheld radios charging on a rack, green lights for the ready ones, on a steel cabinet.',
    parts: [
      B([0.8, 0.86, 0.5], [0, 0, 0], '#9aa3a6', { role: 'metal', r: 0.02 }),
      B([0.01, 0.7, 0.005], [0, 0.08, 0.252], darkSteel, { role: 'metal' }),
      B([0.72, 0.08, 0.26], [0, 0.86, -0.04], '#64696e', { role: 'hard', r: 0.02 }),
      ...[-0.3, -0.18, -0.06, 0.06, 0.18, 0.3].flatMap((x, i): Part[] => [
        B([0.08, 0.17, 0.05], [x, 0.93, -0.04], '#606569', { role: 'hard', r: 0.015 }),
        C([0.015, 0.1, 0.015], [x + 0.02, 1.1, -0.04], '#595e60', { role: 'hard' }),
        B([0.025, 0.014, 0.012], [x, 0.9, 0.09], i < 5 ? '#6fd36a' : '#e0a33a', { role: 'hard', r: 0 }),
      ]),
    ],
  },
  {
    id: 'water-cooler', name: 'Water Cooler', theme: 'office', kind: 'floor', size: [1, 1], height: 1.4, price: 60,
    desc: 'A bottled water cooler, hot and cold, with a stack of paper cups on the side.',
    parts: [
      B([0.34, 0.96, 0.34], [0, 0, 0], '#eceeec', { role: 'hard', r: 0.03 }),
      B([0.24, 0.12, 0.06], [0, 0.56, 0.18], '#7a8186', { role: 'hard', r: 0.02 }),
      B([0.04, 0.04, 0.04], [-0.05, 0.7, 0.19], '#2f6aa8', { role: 'hard' }),
      B([0.04, 0.04, 0.04], [0.05, 0.7, 0.19], '#c0392b', { role: 'hard' }),
      C([0.28, 0.42, 0.28], [0, 0.96, 0], '#a7cde4', { role: 'glass' }),
      C([0.07, 0.26, 0.07], [0.21, 0.5, 0.1], '#f5f5f2', { role: 'hard' }),
    ],
  },
  {
    id: 'tea-point', name: 'Tea Point', theme: 'office', kind: 'floor', size: [2, 1], height: 1.24, price: 120,
    desc: 'White kitchen units with an oak-effect worktop: a sink, a kettle, a microwave, and the office mugs.',
    parts: [
      B([1.86, 0.08, 0.56], [0, 0, -0.01], '#797e82', { role: 'hard' }),
      B([1.9, 0.82, 0.6], [0, 0.08, 0], white, { role: 'hard', r: 0.01 }),
      ...[-0.32, 0.32].map(x => B([0.012, 0.74, 0.005], [x, 0.12, 0.302], '#b9bcba', { role: 'hard', r: 0 })),
      ...[-0.4, 0.24, 0.4].map(x => B([0.016, 0.12, 0.02], [x, 0.68, 0.31], steel, { role: 'metal' })),
      B([1.96, 0.36, 0.02], [0, 0.95, -0.31], '#e9ebe8', { role: 'hard', t: 'terrazzo', c2: '#d6d9d6', r: 0 }),
      B([1.96, 0.05, 0.64], [0, 0.9, 0], '#b39370', { role: 'wood', t: 'wood', r: 0.01 }),
      B([0.5, 0.012, 0.38], [-0.45, 0.945, 0], '#c4c8ca', { role: 'metal', r: 0.02 }),
      C([0.03, 0.22, 0.03], [-0.45, 0.95, -0.24], steel, { role: 'metal' }),
      C([0.15, 0.22, 0.15], [0.2, 0.95, 0.08], '#e8e9e7', { role: 'hard', taper: 0.85 }),
      B([0.48, 0.28, 0.36], [0.62, 0.95, -0.06], '#d9dbd9', { role: 'hard', r: 0.02 }),
      B([0.3, 0.18, 0.01], [0.56, 1.0, 0.125], '#64696e', { role: 'glass', r: 0 }),
      ...[[-0.05, '#2f6aa8'], [0.04, '#f2f1ec'], [0.12, '#8b2e2e']].map(([x, colour]) => C([0.07, 0.09, 0.07], [x as number, 0.95, 0.18], colour as string, { role: 'hard' })),
    ],
  },
  {
    id: 'recycling-bins', name: 'Recycling Bins', theme: 'office', kind: 'floor', size: [1, 1], height: 0.68, price: 35,
    desc: 'A blue bin for mixed recycling and a grey one for everything else, with labels on the lids.',
    parts: [-1, 1].flatMap(side => {
      const colour = side < 0 ? '#2f6aa8' : '#848b8f';
      return [
        B([0.36, 0.6, 0.42], [side * 0.2, 0, 0], colour, { role: 'hard', r: 0.03 }),
        B([0.38, 0.06, 0.44], [side * 0.2, 0.6, 0], colour, { role: 'hard', r: 0.02 }),
        B([0.2, 0.12, 0.005], [side * 0.2, 0.34, 0.212], '#f4f2ec', { role: 'hard', r: 0 }),
      ];
    }),
  },
  {
    id: 'confidential-waste', name: 'Confidential Waste Console', theme: 'office', kind: 'floor', size: [1, 1], height: 0.86, price: 45,
    desc: 'A locked grey console with a slot in the top, collected and shredded off site.',
    parts: [
      B([0.52, 0.82, 0.52], [0, 0, 0], '#727a7f', { role: 'hard', r: 0.02 }),
      B([0.3, 0.012, 0.04], [0, 0.82, 0], '#111416', { role: 'hard', r: 0 }),
      B([0.3, 0.1, 0.006], [0, 0.6, 0.262], '#b3302b', { role: 'hard', r: 0 }),
      C([0.04, 0.02, 0.04], [0.16, 0.7, 0.26], steel, { role: 'metal', rot: [90, 0, 0] }),
    ],
  },
  {
    id: 'office-shredder', name: 'Shredder', theme: 'office', kind: 'floor', size: [1, 1], height: 0.7, price: 40,
    desc: 'A cross-cut shredder on its own bin, half full, with a green ready light.',
    parts: [
      B([0.42, 0.55, 0.3], [0, 0, 0], '#656a6e', { role: 'hard', r: 0.02 }),
      B([0.44, 0.13, 0.32], [0, 0.55, 0], '#6f777b', { role: 'hard', r: 0.02 }),
      B([0.3, 0.008, 0.02], [0, 0.68, 0], '#0d0f10', { role: 'hard', r: 0 }),
      B([0.02, 0.012, 0.02], [0.16, 0.68, 0.1], '#6fd36a', { role: 'hard', r: 0 }),
    ],
  },
  {
    id: 'box-file-shelving', name: 'Box File Shelving', theme: 'office', kind: 'floor', size: [2, 1], height: 2.0, surface: 2.0, price: 140,
    desc: 'Grey steel shelving loaded with lever-arch box files in navy, maroon, green and black.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => B([0.04, 2.0, 0.04], [sx * 0.93, 0, sz * 0.2], steel, { role: 'metal' }))),
      ...[0.08, 0.56, 1.04, 1.52, 1.97].map(y => B([1.9, 0.03, 0.44], [0, y, 0], steel, { role: 'metal', r: 0.005 })),
      ...[0.11, 0.59, 1.07, 1.55].flatMap((y, row) => Array.from({ length: 11 }, (_, i): Part => {
        const colours = ['#33507a', '#8b2e2e', '#2f5d4a', '#65696d', '#33507a', '#918e86'];
        return B([0.075, 0.32, 0.3], [(i - 5) * 0.145 + (row % 2 ? 0.015 : -0.015), y, 0.04], colours[(i + row * 2) % colours.length], { role: 'hard', r: 0.01 });
      })),
    ],
  },
  {
    id: 'staff-lockers', name: 'Staff Lockers', theme: 'office', kind: 'floor', size: [2, 1], height: 1.85, price: 120,
    desc: 'A bank of eight grey steel lockers, numbered, with vents and keyed locks.',
    parts: [
      B([1.86, 0.05, 0.44], [0, 0, 0], darkSteel, { role: 'metal' }),
      B([1.9, 1.8, 0.48], [0, 0.05, 0], '#a7adb0', { role: 'metal', r: 0.01 }),
      ...[-0.71, -0.24, 0.24, 0.71].flatMap(x => [0.1, 0.98].flatMap((y): Part[] => [
        B([0.44, 0.84, 0.012], [x, y, 0.245], '#b7bdc0', { role: 'metal', r: 0.005 }),
        ...[0.62, 0.68, 0.74].map(v => B([0.22, 0.02, 0.006], [x, y + v, 0.254], '#737a7e', { role: 'metal', r: 0 })),
        B([0.08, 0.04, 0.006], [x, y + 0.5, 0.254], '#f4f2ec', { role: 'hard', r: 0 }),
        C([0.03, 0.02, 0.03], [x + 0.16, y + 0.4, 0.255], darkSteel, { role: 'metal', rot: [90, 0, 0] }),
      ])),
    ],
  },
  {
    id: 'waiting-chairs', name: 'Linked Waiting Chairs', theme: 'office', kind: 'floor', size: [2, 1], height: 0.84, seat: 0.48, price: 80,
    desc: 'Two upholstered seats on a steel beam, the kind every public building has by the door.',
    parts: [
      ...[-1, 1].map(sx => B([0.05, 0.4, 0.42], [sx * 0.86, 0, 0], darkSteel, { role: 'metal' })),
      B([1.8, 0.05, 0.06], [0, 0.36, 0], darkSteel, { role: 'metal' }),
      ...[-0.5, 0.5].flatMap(x => [
        B([0.78, 0.07, 0.46], [x, 0.41, 0.03], '#4b5e6c', { role: 'fabric', t: 'fabric', r: 0.03 }),
        B([0.78, 0.36, 0.05], [x, 0.5, -0.2], '#4b5e6c', { role: 'fabric', t: 'fabric', r: 0.03, rot: [-6, 0, 0] }),
      ]),
    ],
  },
  {
    // The visitor stands at the front (+z), at the raised ledge; whoever's on reception sits
    // behind, at desk height, facing them over it. The end by the way in is lowered to desk
    // height, for wheelchair users, as the Equality Act expects, with the hearing loop sign by it.
    id: 'reception-counter', name: 'Reception Counter', theme: 'office', kind: 'floor', size: [2, 1], height: 1.3, price: 160,
    desc: 'A pale grey reception counter with a lowered oak-effect ledge, a signing-in book, a bell, hand gel, and a staff laptop.',
    parts: [
      // Front panel: full height, then lowered for the last 60 cm; a kick plate along both.
      B([1.36, 1.06, 0.05], [-0.3, 0.04, 0.4], '#d9d8d2', { role: 'hard', r: 0.01 }),
      B([0.6, 0.68, 0.05], [0.68, 0.04, 0.4], '#d9d8d2', { role: 'hard', r: 0.01 }),
      B([1.9, 0.08, 0.04], [0, 0, 0.41], darkSteel, { role: 'metal', r: 0.005 }),
      B([1.38, 0.04, 0.32], [-0.3, 1.1, 0.35], '#b39370', { role: 'wood', t: 'wood', r: 0.01 }),
      B([0.04, 0.38, 0.05], [0.4, 0.72, 0.4], '#d9d8d2', { role: 'hard', r: 0.005 }),
      B([0.6, 0.04, 0.36], [0.68, 0.72, 0.3], '#b39370', { role: 'wood', t: 'wood', r: 0.01 }),
      // The hearing loop sign: a white ear on blue.
      B([0.11, 0.11, 0.004], [0.2, 0.8, 0.426], '#1d5fa8', { role: 'hard', r: 0 }),
      B([0.04, 0.06, 0.004], [0.2, 0.825, 0.429], '#f4f4f0', { role: 'hard', r: 0.01 }),
      // The staff side: ends, a desk-height worktop and a modesty shelf for the bags.
      ...[-1, 1].map(sx => B([0.04, 0.72, 0.84], [sx * 0.96, 0, -0.04], '#d9d8d2', { role: 'hard', r: 0.01 })),
      B([1.92, 0.035, 0.8], [0, 0.72, -0.06], laminate, { role: 'hard', r: 0.01 }),
      B([1.86, 0.02, 0.3], [0, 0.2, 0.22], '#c4c3bc', { role: 'hard', r: 0 }),
      ...officeLaptop(-.45, .755, -.24, -1),
      B([0.18, 0.06, 0.2], [0.2, 0.755, -0.16], '#616569', { role: 'hard', r: 0.02 }),
      // On the ledge: the signing-in book, open, its pen lying across it, a bell and the gel.
      B([0.36, 0.015, 0.24], [-0.68, 1.14, 0.36], '#f4f2ec', { role: 'hard', r: 0 }),
      B([0.014, 0.018, 0.24], [-0.68, 1.14, 0.36], '#2c4a63', { role: 'hard', r: 0 }),
      C([0.012, 0.13, 0.012], [-0.56, 1.162, 0.36], '#5d6265', { role: 'hard', rot: [90, 0, 30] }),
      C([0.09, 0.015, 0.09], [-0.2, 1.14, 0.4], darkSteel, { role: 'metal' }),
      C([0.07, 0.04, 0.07], [-0.2, 1.155, 0.4], '#c9cdd0', { role: 'metal', taper: 0.5 }),
      C([0.065, 0.15, 0.065], [0.18, 1.14, 0.38], '#eef0ee', { role: 'hard' }),
      C([0.025, 0.035, 0.025], [0.18, 1.29, 0.38], darkSteel, { role: 'hard' }),
    ],
  },
  {
    id: 'filing-cabinet', name: 'Filing Cabinet', theme: 'office', kind: 'floor', size: [1, 1], height: 1.32, surface: 1.32, price: 65,
    desc: 'A grey steel four-drawer filing cabinet with a lock at the top, its labels in little brass frames.',
    parts: [
      B([0.5, 1.32, 0.62], [0, 0, 0], '#9aa1a4', { role: 'metal', r: 0.01 }),
      ...[0.06, 0.38, 0.7, 1.02].flatMap((y): Part[] => [
        B([0.46, 0.29, 0.01], [0, y, 0.31], '#a9b0b3', { role: 'metal', r: 0.005 }),
        B([0.18, 0.025, 0.03], [0, y + 0.14, 0.325], darkSteel, { role: 'metal', r: 0.01 }),
        B([0.1, 0.05, 0.006], [0, y + 0.2, 0.318], '#f4f2ec', { role: 'hard', r: 0 }),
      ]),
      C([0.03, 0.02, 0.03], [0.16, 1.27, 0.32], darkSteel, { role: 'metal', rot: [90, 0, 0] }),
    ],
  },
  // Wall pieces.
  {
    id: 'fire-alarm-call-point', name: 'Fire Alarm Call Point', theme: 'office', kind: 'wall', size: [1, 1], height: 0.4, price: 20,
    desc: 'The red box by the door: break the glass, and the whole building hears it.',
    parts: [
      B([0.14, 0.14, 0.05], [0, 0.28, 0.025], SAFETY.fire, { role: 'hard', r: 0.01 }),
      B([0.09, 0.09, 0.006], [0, 0.305, 0.053], '#f4f2ec', { role: 'glass', r: 0 }),
      B([0.05, 0.012, 0.004], [0, 0.345, 0.057], SAFETY.fire, { role: 'hard', r: 0 }),
    ],
  },
  {
    id: 'first-aid-box', name: 'First Aid Box', theme: 'office', kind: 'wall', size: [1, 1], height: 0.45, price: 30,
    desc: 'A green first-aid box with a white cross, and the name of the trained first aider beside it.',
    parts: [
      B([0.36, 0.28, 0.12], [0, 0.1, 0.06], SAFETY.exit, { role: 'hard', r: 0.02 }),
      B([0.12, 0.035, 0.006], [0, 0.222, 0.122], '#f6f6f2', { role: 'hard', r: 0 }),
      B([0.035, 0.12, 0.006], [0, 0.18, 0.122], '#f6f6f2', { role: 'hard', r: 0 }),
      B([0.14, 0.1, 0.004], [0.27, 0.2, 0.004], '#f4f2ec', { role: 'hard', r: 0 }),
    ],
  },
  {
    id: 'panel-radiator', name: 'Panel Radiator', theme: 'office', kind: 'wall', size: [2, 1], height: 0.5, price: 45,
    desc: 'A white double-panel radiator with a thermostatic valve, under the window where it always is.',
    parts: [
      B([1.4, 0.42, 0.04], [0, 0.06, 0.06], '#f2f1ec', { role: 'metal', t: 'stripe', c2: '#e3e2dc', r: 0.01 }),
      B([1.4, 0.42, 0.03], [0, 0.06, 0.1], '#f2f1ec', { role: 'metal', r: 0.01 }),
      ...[-0.6, 0.6].map(x => B([0.03, 0.06, 0.06], [x, 0.36, 0.03], '#f2f1ec', { role: 'metal' })),
      C([0.04, 0.08, 0.04], [0.76, 0.02, 0.08], '#f2f1ec', { role: 'metal' }),
    ],
  },
  {
    id: 'district-map', name: 'District Map', theme: 'office', kind: 'wall', size: [3, 3], height: 1.5, price: 90,
    desc: 'A framed map of the district, its estates and flood zones, stuck with coloured pins.',
    parts: [
      B([2.8, 1.4, 0.04], [0, 0.05, 0], '#676c70', { role: 'hard', r: 0.01 }),
      B([2.68, 1.28, 0.01], [0, 0.11, 0.025], '#ece8dc', { role: 'hard', t: 'flood-map', c2: '#5b9fc4', r: 0 }),
      ...[[-0.9, 0.9, '#c0392b'], [-0.2, 0.5, '#2d5aa0'], [0.4, 1.0, '#c0392b'], [0.95, 0.4, '#e0a33a'], [-0.6, 0.3, '#2f5d4a']]
        .map(([x, y, colour]) => C([0.035, 0.035, 0.035], [x as number, y as number, 0.04], colour as string, { role: 'hard' })),
    ],
  },
  {
    id: 'notice-board', name: 'Notice Board', theme: 'office', kind: 'wall', size: [2, 2], height: 1.0, price: 50,
    desc: 'A cork board in an aluminium frame: the fire drill, the union rep, a leaving card and the rota.',
    parts: [
      B([1.6, 0.9, 0.04], [0, 0.05, 0], '#b9bfc2', { role: 'metal', r: 0.01 }),
      B([1.52, 0.82, 0.01], [0, 0.09, 0.025], '#b98d5f', { role: 'hard', t: 'notices', c2: '#f4f2ea', r: 0 }),
    ],
  },
  {
    id: 'office-clock', name: 'Office Clock', theme: 'office', kind: 'wall', size: [1, 1], height: 0.45, price: 35,
    desc: 'A plain round wall clock with a black rim, a white face and a red second hand.',
    parts: [
      C([0.36, 0.05, 0.36], [0, 0.225, 0], '#5f6367', { role: 'hard', rot: [90, 0, 0] }),
      C([0.31, 0.02, 0.31], [0, 0.24, 0.02], '#f6f6f2', { role: 'hard', rot: [90, 0, 0] }),
      B([0.012, 0.12, 0.006], [0, 0.25, 0.04], '#595e60', { role: 'hard', r: 0 }),
      B([0.08, 0.016, 0.006], [0.04, 0.242, 0.042], '#595e60', { role: 'hard', r: 0 }),
      B([0.006, 0.13, 0.004], [0, 0.2, 0.046], '#c0392b', { role: 'hard', r: 0, rot: [0, 0, 35] }),
    ],
  },
  {
    id: 'fire-point', name: 'Fire Point', theme: 'office', kind: 'wall', size: [1, 3], height: 1.4, price: 45,
    desc: 'A red extinguisher on its wall bracket, under its sign and the blue Fire Action notice.',
    parts: [
      B([0.5, 1.24, 0.02], [0, 0.1, 0], '#f2f1ec', { role: 'hard', r: 0 }),
      B([0.34, 0.44, 0.006], [0, 0.78, 0.013], '#2f5fa3', { role: 'hard', r: 0 }),
      ...[0.82, 0.88, 0.94, 1.0, 1.06].map((y, i) => B([i ? 0.26 : 0.18, 0.016, 0.004], [i ? 0 : -0.04, y, 0.017], '#f4f2ec', { role: 'hard', r: 0 })),
      B([0.28, 0.06, 0.004], [0, 1.12, 0.017], '#f4f2ec', { role: 'hard', r: 0 }),
      B([0.2, 0.2, 0.006], [0, 1.24, 0.013], SAFETY.fire, { role: 'hard', r: 0 }),
      B([0.06, 0.1, 0.05], [0, 0.6, 0.03], darkSteel, { role: 'metal' }),
      C([0.16, 0.5, 0.16], [0, 0.12, 0.12], SAFETY.fire, { role: 'metal', r: 0.05 }),
      B([0.17, 0.06, 0.006], [0, 0.4, 0.2], '#5f5f5f', { role: 'hard', r: 0 }),
      C([0.05, 0.06, 0.05], [0, 0.62, 0.12], darkSteel, { role: 'metal' }),
      B([0.12, 0.025, 0.03], [0.04, 0.69, 0.12], '#5f5f5f', { role: 'hard' }),
    ],
  },
  {
    id: 'fire-exit-sign', name: 'Fire Exit Sign', theme: 'office', kind: 'wall', size: [1, 1], height: 0.4, price: 25,
    desc: 'The green sign over every way out: a white figure running for a door, and an arrow.',
    parts: [
      B([0.9, 0.28, 0.03], [0, 0.1, 0], SAFETY.exit, { role: 'hard', r: 0.01 }),
      // The door: two jambs and a head.
      ...([[-0.24, 0.14, 0.02, 0.2], [-0.38, 0.14, 0.02, 0.2], [-0.31, 0.32, 0.16, 0.02]] as const)
        .map(([x, y, w, h]) => B([w, h, 0.004], [x, y, 0.017], '#f6f6f2', { role: 'hard', r: 0 })),
      // The figure, mid-stride towards it.
      { s: 'sphere', size: [0.045, 0.045, 0.01], at: [-0.1, 0.3, 0.017], c: '#f6f6f2', role: 'hard' },
      B([0.028, 0.08, 0.004], [-0.08, 0.2, 0.017], '#f6f6f2', { role: 'hard', r: 0, rot: [0, 0, 20] }),
      B([0.02, 0.075, 0.004], [-0.05, 0.135, 0.017], '#f6f6f2', { role: 'hard', r: 0, rot: [0, 0, -35] }),
      B([0.02, 0.075, 0.004], [-0.12, 0.135, 0.017], '#f6f6f2', { role: 'hard', r: 0, rot: [0, 0, 40] }),
      B([0.07, 0.016, 0.004], [-0.08, 0.25, 0.017], '#f6f6f2', { role: 'hard', r: 0, rot: [0, 0, -15] }),
      // The arrow, pointing the same way as the figure runs.
      B([0.2, 0.03, 0.004], [0.26, 0.225, 0.017], '#f6f6f2', { role: 'hard', r: 0 }),
      B([0.09, 0.03, 0.004], [0.18, 0.255, 0.017], '#f6f6f2', { role: 'hard', r: 0, rot: [0, 0, 40] }),
      B([0.09, 0.03, 0.004], [0.18, 0.195, 0.017], '#f6f6f2', { role: 'hard', r: 0, rot: [0, 0, -40] }),
    ],
  },
  {
    id: 'kit-hooks', name: 'Field Kit Hooks', theme: 'office', kind: 'wall', size: [2, 3], height: 1.65, price: 85,
    desc: 'Hi-vis vests on a row of hooks, with hard hats on the shelf above, ready for a callout.',
    parts: [
      B([1.8, 0.03, 0.28], [0, 1.4, 0.13], '#c9c5bc', { role: 'hard', r: 0.01 }),
      B([1.8, 0.07, 0.03], [0, 1.24, 0.01], '#c9c5bc', { role: 'hard', r: 0.01 }),
      ...hiVis(-0.55, SAFETY.hiVis), ...hiVis(0, SAFETY.hiVis), ...hiVis(0.55, SAFETY.hiVisOrange),
      ...[-0.45, 0.25].flatMap(x => [
        C([0.34, 0.015, 0.36], [x, 1.43, 0.15], '#f2f2ee', { role: 'hard' }),
        C([0.25, 0.09, 0.29], [x, 1.44, 0.13], '#f2f2ee', { role: 'hard', taper: 0.92 }),
        { s: 'sphere' as const, size: [0.24, 0.2, 0.28] as [number, number, number], at: [x, 1.43, 0.13] as [number, number, number], c: '#f2f2ee', role: 'hard' as const },
        B([0.02, 0.05, 0.27], [x, 1.6, 0.13], '#e4e4df', { role: 'hard', r: 0.01 }),
      ]),
    ],
  },
  // ---- The service wing: the equipment locker room, the changing room and showers, and the garage.
  {
    id: 'locker-bench', name: 'Changing Bench', theme: 'office', kind: 'floor', size: [2, 1], height: 0.46, seat: 0.44, price: 60,
    desc: 'Three oak slats on a steel frame, for sitting on while you pull your boots on.',
    parts: [
      ...[-1, 1].map(sx => B([0.05, 0.4, 0.36], [sx * 0.85, 0, 0], darkSteel, { role: 'metal', r: 0.01 })),
      B([1.74, 0.04, 0.04], [0, 0.12, 0], darkSteel, { role: 'metal', r: 0.01 }),
      ...[-0.13, 0, 0.13].map(z => B([1.9, 0.035, 0.11], [0, 0.4, z], '#b39370', { role: 'wood', t: 'wood', r: 0.01 })),
    ],
  },
  {
    id: 'wash-basins', name: 'Twin Washbasins', theme: 'office', kind: 'floor', size: [2, 1], height: 1.95, price: 95,
    desc: 'Two basins set in a pale vanity unit, with a long mirror above and soap between them.',
    parts: [
      B([1.84, 0.06, 0.42], [0, 0, -0.27], darkSteel, { role: 'hard', r: 0.005 }),
      B([1.88, 0.76, 0.46], [0, 0.06, -0.25], '#d9d8d2', { role: 'hard', r: 0.01 }),
      ...[-0.46, 0.46].map(x => B([0.012, 0.68, 0.005], [x, 0.1, -0.017], '#b9bcba', { role: 'hard', r: 0 })),
      B([1.92, 0.05, 0.52], [0, 0.82, -0.23], '#e9ebe8', { role: 'hard', t: 'terrazzo', c2: '#d6d9d6', r: 0.01 }),
      B([1.92, 0.28, 0.02], [0, 0.87, -0.49], '#e2e5e3', { role: 'hard', r: 0 }),
      ...[-0.46, 0.46].flatMap((x): Part[] => [
        C([0.4, 0.05, 0.32], [x, 0.84, -0.2], '#f6f6f2', { role: 'hard' }),
        C([0.32, 0.01, 0.24], [x, 0.885, -0.2], '#d3d9da', { role: 'hard' }),
        C([0.03, 0.17, 0.03], [x, 0.87, -0.42], steel, { role: 'metal' }),
        B([0.03, 0.03, 0.12], [x, 1.01, -0.37], steel, { role: 'metal', r: 0.01 }),
      ]),
      B([0.09, 0.16, 0.07], [0, 0.87, -0.43], '#f1f1ee', { role: 'hard', r: 0.02 }),
      B([1.86, 0.86, 0.012], [0, 1.07, -0.495], steel, { role: 'metal', r: 0.005 }),
      B([1.8, 0.8, 0.02], [0, 1.1, -0.48], '#c9dadd', { role: 'glass', r: 0 }),
    ],
  },
  {
    id: 'towel-rail', name: 'Heated Towel Rail', theme: 'office', kind: 'floor', size: [1, 1], height: 1.2, price: 50,
    desc: 'A chrome ladder rail, warm to the touch, with a white towel and a blue one drying on it.',
    parts: [
      ...[-0.25, 0.25].flatMap(x => [
        B([0.06, 0.05, 0.14], [x, 0, -0.3], '#c3c8ca', { role: 'metal', r: 0.01 }),
        C([0.035, 1.12, 0.035], [x, 0.05, -0.3], '#d7dcdd', { role: 'metal' }),
      ]),
      ...[0.3, 0.46, 0.62, 0.78, 0.94, 1.1].map(y => B([0.5, 0.025, 0.025], [0, y, -0.3], '#d7dcdd', { role: 'metal', r: 0.01 })),
      B([0.42, 0.52, 0.03], [-0.03, 0.43, -0.26], '#f2efe6', { role: 'fabric', t: 'fabric', r: 0.02 }),
      B([0.42, 0.52, 0.03], [-0.03, 0.43, -0.34], '#f2efe6', { role: 'fabric', t: 'fabric', r: 0.02 }),
      B([0.36, 0.38, 0.03], [0.05, 0.73, -0.25], '#5f8fa8', { role: 'fabric', t: 'fabric', r: 0.02 }),
    ],
  },
  {
    id: 'laundry-hamper', name: 'Towel Trolley', theme: 'office', kind: 'floor', size: [1, 1], height: 0.96, price: 45,
    desc: 'A canvas laundry trolley on castors, heaped with used towels for the Friday collection.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].flatMap(sz => [
        castor(sx * 0.24, sz * 0.19),
        C([0.025, 0.8, 0.025], [sx * 0.28, 0.04, sz * 0.23], steel, { role: 'metal' }),
      ])),
      B([0.56, 0.03, 0.46], [0, 0.14, 0], darkSteel, { role: 'metal', r: 0.005 }),
      B([0.55, 0.64, 0.45], [0, 0.17, 0], '#657785', { role: 'fabric', t: 'fabric', r: 0.03 }),
      B([0.6, 0.03, 0.5], [0, 0.81, 0], steel, { role: 'metal', r: 0.01 }),
      B([0.5, 0.11, 0.4], [0, 0.8, 0], '#f2efe6', { role: 'fabric', t: 'fabric', r: 0.05 }),
      B([0.3, 0.07, 0.26], [0.06, 0.89, -0.04], '#e6e2d6', { role: 'fabric', t: 'fabric', r: 0.03 }),
    ],
  },
  {
    id: 'kit-shelving', name: 'Field Kit Shelving', theme: 'office', kind: 'floor', size: [2, 1], height: 2.0, price: 140,
    desc: 'Steel shelving of field kit in labelled crates: grab bags, first aid, torches, hard hats and barrier tape.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => B([0.04, 2.0, 0.04], [sx * 0.93, 0, sz * 0.2], steel, { role: 'metal' }))),
      ...[0.08, 0.56, 1.04, 1.52, 1.97].map(y => B([1.9, 0.03, 0.44], [0, y, 0], steel, { role: 'metal', r: 0.005 })),
      // Bottom: two crates of spares and a coiled hose.
      ...[-0.55, 0.55].flatMap(x => [
        B([0.55, 0.3, 0.38], [x, 0.11, 0.02], '#65696d', { role: 'hard', r: 0.02 }),
        B([0.2, 0.06, 0.005], [x, 0.28, 0.212], '#f4f2ec', { role: 'hard', r: 0 }),
      ]),
      C([0.3, 0.13, 0.3], [0, 0.11, 0.02], '#c8a43a', { role: 'hard' }),
      // First aid, an orange grab bag and torches on charge.
      B([0.4, 0.24, 0.3], [-0.55, 0.59, 0.04], '#2f7d4a', { role: 'fabric', t: 'fabric', r: 0.04 }),
      B([0.1, 0.03, 0.005], [-0.55, 0.72, 0.192], white, { role: 'hard', r: 0 }),
      B([0.03, 0.1, 0.005], [-0.55, 0.685, 0.192], white, { role: 'hard', r: 0 }),
      B([0.45, 0.26, 0.3], [0.02, 0.59, 0.04], SAFETY.hiVisOrange, { role: 'fabric', t: 'fabric', r: 0.04 }),
      ...[0.45, 0.57, 0.69].map(x => C([0.06, 0.22, 0.06], [x, 0.59, 0.08], '#606569', { role: 'hard' })),
      // Hard hats, brims and all.
      ...[-0.55, 0, 0.55].flatMap((x): Part[] => [
        C([0.3, 0.015, 0.33], [x, 1.07, 0.02], white, { role: 'hard' }),
        { s: 'sphere', size: [0.24, 0.2, 0.28], at: [x, 1.07, 0.02], c: white, role: 'hard' },
      ]),
      // Top: blue crates and rolls of barrier tape.
      ...[-0.55, 0.55].map(x => B([0.55, 0.28, 0.38], [x, 1.55, 0.02], '#2f6aa8', { role: 'hard', r: 0.02 })),
      C([0.14, 0.1, 0.14], [-0.05, 1.55, 0.05], '#d8c82e', { role: 'hard' }),
      C([0.14, 0.1, 0.14], [0.1, 1.55, 0.05], '#c8322b', { role: 'hard' }),
    ],
  },
  {
    id: 'boot-rack', name: 'Boot and Wader Rack', theme: 'office', kind: 'floor', size: [2, 1], height: 1.0, price: 75,
    desc: 'A drip tray of wellies and a rail of chest waders, rinsed after the last flooded call.',
    parts: [
      B([1.9, 0.05, 0.5], [0, 0, 0], darkSteel, { role: 'metal', r: 0.01 }),
      ...[-0.92, 0.92].map(x => B([0.04, 0.95, 0.04], [x, 0.05, -0.2], steel, { role: 'metal' })),
      B([1.88, 0.04, 0.04], [0, 0.95, -0.2], steel, { role: 'metal' }),
      // Two pairs of chest waders hanging from the rail by their braces.
      ...[-0.45, 0.45].flatMap(x => [
        B([0.38, 0.58, 0.06], [x, 0.35, -0.17], '#4a5a3a', { role: 'fabric', t: 'fabric', r: 0.04 }),
        ...[-0.12, 0.12].map(dx => B([0.03, 0.04, 0.03], [x + dx, 0.93, -0.17], darkSteel, { role: 'fabric' })),
      ]),
      // Five pairs of wellies, toes out.
      ...[-0.76, -0.38, 0, 0.38, 0.76].flatMap((x, i) => {
        const rubber = ['#1f3a2e', '#606569', '#22344a'][i % 3];
        return [-0.065, 0.065].flatMap(dx => [
          B([0.11, 0.36, 0.13], [x + dx, 0.05, 0.04], rubber, { role: 'hard', r: 0.03 }),
          B([0.11, 0.08, 0.24], [x + dx, 0.05, 0.1], rubber, { role: 'hard', r: 0.03 }),
        ]);
      }),
    ],
  },
  {
    id: 'charging-locker', name: 'Charging Cabinet', theme: 'office', kind: 'floor', size: [1, 1], height: 1.6, price: 90,
    desc: 'A ventilated steel cabinet where torches, meters and spare batteries charge behind a glass door.',
    parts: [
      B([0.6, 1.55, 0.5], [0, 0, -0.02], '#c7ccce', { role: 'metal', r: 0.01 }),
      ...[0.42, 0.8, 1.18].flatMap((y, row): Part[] => [
        B([0.52, 0.02, 0.42], [0, y, -0.02], darkSteel, { role: 'metal', r: 0 }),
        ...[-0.16, 0, 0.16].flatMap((x, i): Part[] => [
          C([0.06, 0.2, 0.06], [x, y + 0.02, 0], row === 1 ? '#e0a33a' : '#606569', { role: 'hard' }),
          B([0.02, 0.015, 0.01], [x, y + 0.03, 0.2], (row + i) % 4 ? '#6fd36a' : '#e0a33a', { role: 'hard', r: 0 }),
        ]),
      ]),
      B([0.52, 1.24, 0.01], [0, 0.2, 0.235], '#8caeb4', { role: 'glass', r: 0 }),
      B([0.03, 0.2, 0.03], [0.22, 0.75, 0.25], darkSteel, { role: 'metal', r: 0.01 }),
      ...[1.47, 1.5].map(y => B([0.4, 0.012, 0.006], [0, y, 0.233], '#7d8487', { role: 'metal', r: 0 })),
      B([0.18, 0.07, 0.005], [0, 0.08, 0.233], '#e8c22a', { role: 'hard', r: 0 }),
    ],
  },
  {
    id: 'sign-out-board', name: 'Kit Sign-Out Board', theme: 'office', kind: 'wall', size: [2, 2], height: 1.0, price: 55,
    desc: 'A magnetic board ruled into a grid: every meter, torch and radio, and who has it out.',
    parts: [
      B([1.7, 0.92, 0.04], [0, 0.04, 0], '#b9bfc2', { role: 'metal', r: 0.01 }),
      B([1.62, 0.84, 0.01], [0, 0.08, 0.025], '#f5f6f3', { role: 'hard', t: 'marker-board', c2: '#2f6aa8', r: 0 }),
      ...[0.2, 0.36, 0.52, 0.68].flatMap((y, row) => [-0.5, -0.1, 0.3].filter((_, i) => (row + i) % 3 !== 1)
        .map(x => B([0.14, 0.07, 0.012], [x, y, 0.033], ['#d6e03a', '#e8742a', '#6fae6a'][(row + 1) % 3], { role: 'hard', r: 0 }))),
      B([0.5, 0.025, 0.06], [0.45, 0.04, 0.05], '#c3c8ca', { role: 'metal', r: 0.01 }),
    ],
  },
  {
    id: 'garage-workbench', name: 'Workbench and Tool Board', theme: 'office', kind: 'floor', size: [2, 1], height: 1.9, price: 130,
    desc: 'A beech-topped bench with a vice, a red toolbox and a pegboard of outlined tools behind it.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => B([0.06, 0.86, 0.06], [sx * 0.9, 0, sz * 0.24], darkSteel, { role: 'metal', r: 0.01 }))),
      B([1.86, 0.03, 0.5], [0, 0.18, 0], steel, { role: 'metal', r: 0.005 }),
      ...[-0.4, 0.05].map(x => B([0.3, 0.42, 0.16], [x, 0.21, 0], '#3f6b3a', { role: 'hard', r: 0.03 })),
      B([1.96, 0.06, 0.6], [0, 0.86, 0], '#c9a876', { role: 'wood', t: 'wood', r: 0.01 }),
      B([1.9, 0.95, 0.03], [0, 0.95, -0.28], '#c9b28a', { role: 'hard', r: 0.005 }),
      // Tools on the pegboard: a saw, spanners, a hammer and screwdrivers.
      B([0.48, 0.13, 0.01], [-0.55, 1.6, -0.26], '#a9b0b3', { role: 'metal', r: 0 }),
      ...[-0.08, 0.02, 0.12].map((x, i) => B([0.03, 0.22 + i * 0.04, 0.012], [x, 1.25, -0.26], '#8f989c', { role: 'metal', r: 0 })),
      B([0.04, 0.3, 0.02], [0.4, 1.3, -0.26], '#8a6248', { role: 'wood', r: 0 }),
      B([0.14, 0.05, 0.03], [0.4, 1.58, -0.26], darkSteel, { role: 'metal', r: 0.01 }),
      ...[0.6, 0.68, 0.76].map((x, i) => B([0.025, 0.2, 0.02], [x, 1.18, -0.26], ['#c8322b', '#e0a33a', '#2f6aa8'][i], { role: 'hard', r: 0.005 })),
      B([0.16, 0.12, 0.14], [0.75, 0.92, 0.22], '#2f6aa8', { role: 'metal', r: 0.01 }),
      B([0.44, 0.2, 0.22], [-0.5, 0.92, 0.05], SAFETY.fire, { role: 'hard', r: 0.02 }),
    ],
  },
  {
    id: 'tool-chest', name: 'Tool Chest', theme: 'office', kind: 'floor', size: [1, 1], height: 1.25, price: 95,
    desc: 'A red roll cab of drawers on castors, a cordless drill left out on its rubber mat.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => castor(sx * 0.28, sz * 0.18))),
      B([0.68, 0.96, 0.46], [0, 0.07, 0], '#b8322b', { role: 'metal', r: 0.01 }),
      ...[0.12, 0.3, 0.48, 0.66, 0.84].flatMap((y): Part[] => [
        B([0.62, 0.15, 0.01], [0, y, 0.232], '#c63a31', { role: 'metal', r: 0.005 }),
        B([0.5, 0.02, 0.03], [0, y + 0.11, 0.245], steel, { role: 'metal', r: 0.005 }),
      ]),
      B([0.7, 0.02, 0.48], [0, 1.03, 0], '#616569', { role: 'hard', r: 0 }),
      B([0.08, 0.18, 0.22], [0.18, 1.05, 0], '#e0a33a', { role: 'hard', r: 0.02 }),
    ],
  },
  {
    id: 'spill-kit', name: 'Spill Kit', theme: 'office', kind: 'floor', size: [1, 1], height: 0.95, price: 40,
    desc: 'A yellow bin of absorbent pads, socks and bags for oil, diesel or anything worse.',
    parts: [
      castor(-0.2, -0.22), castor(0.2, -0.22),
      B([0.5, 0.8, 0.55], [0, 0.05, 0], '#e8c22a', { role: 'hard', r: 0.03 }),
      B([0.54, 0.07, 0.6], [0, 0.85, 0], '#e8c22a', { role: 'hard', r: 0.02 }),
      B([0.3, 0.16, 0.005], [0, 0.52, 0.278], white, { role: 'hard', r: 0 }),
      B([0.22, 0.03, 0.006], [0, 0.6, 0.281], '#5d6265', { role: 'hard', r: 0 }),
      B([0.16, 0.025, 0.006], [0, 0.55, 0.281], '#5d6265', { role: 'hard', r: 0 }),
    ],
  },
  {
    id: 'traffic-cones', name: 'Stacked Traffic Cones', theme: 'office', kind: 'floor', size: [1, 1], height: 0.82, price: 30,
    desc: 'Two stacks of road cones with their reflective collars, for closing off a forecourt.',
    parts: [-0.2, 0.2].flatMap((x, i): Part[] => {
      const h = i ? 0.74 : 0.8;
      return [
        B([0.38, 0.04, 0.38], [x, 0, i ? 0.1 : -0.1], '#5d6265', { role: 'hard', r: 0.01 }),
        { s: 'cone', size: [0.3, h, 0.3], at: [x, 0.04, i ? 0.1 : -0.1], c: SAFETY.hiVisOrange, role: 'hard' },
        C([0.17, 0.07, 0.17], [x, 0.04 + h * 0.42, i ? 0.1 : -0.1], '#e8e9e7', { role: 'hard', taper: 0.8 }),
      ];
    }),
  },
  {
    id: 'stores-racking', name: 'Stores Racking', theme: 'office', kind: 'floor', size: [2, 1], height: 2.1, price: 150,
    desc: 'Orange and blue pallet racking: sandbags, flood barriers, water containers and a spare wheel.',
    parts: [
      ...[-1, 1].flatMap(sx => [-1, 1].map(sz => B([0.06, 2.1, 0.06], [sx * 0.92, 0, sz * 0.2], '#2f5f9a', { role: 'metal', r: 0.01 }))),
      ...[0.06, 0.9, 1.7].map(y => B([1.9, 0.08, 0.06], [0, y, 0.2], SAFETY.hiVisOrange, { role: 'metal', r: 0.01 })),
      ...[0.06, 0.9, 1.7].map(y => B([1.86, 0.03, 0.44], [0, y + 0.05, 0], '#a9b0b3', { role: 'metal', r: 0 })),
      // Sandbags, stacked brick-fashion.
      ...[0, 1, 2].flatMap(row => [-0.6, -0.15, 0.3].map(x => B([0.4, 0.13, 0.3], [x + (row % 2) * 0.15, 0.14 + row * 0.13, 0], '#b49a6a', { role: 'fabric', t: 'fabric', r: 0.05 }))),
      // Flood barrier boards and blue water containers.
      ...[-0.7, -0.6, -0.5].map(x => B([0.06, 0.62, 0.4], [x, 0.98, 0], '#65696d', { role: 'hard', r: 0.01 })),
      ...[-0.05, 0.3, 0.65].map(x => B([0.28, 0.38, 0.22], [x, 0.98, 0.02], '#2f6aa8', { role: 'hard', r: 0.04 })),
      // A spare wheel and a crate on top.
      C([0.6, 0.2, 0.6], [-0.4, 1.78, 0], '#5d6265', { role: 'hard' }),
      C([0.36, 0.21, 0.36], [-0.4, 1.78, 0], '#aeb8bb', { role: 'metal' }),
      B([0.6, 0.3, 0.38], [0.5, 1.78, 0.02], '#65696d', { role: 'hard', r: 0.02 }),
    ],
  },
];
