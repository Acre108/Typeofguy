// Windows built into homes' walls (RoomShape.windows and outsideWindow). They're fixtures:
// never sold or placed. Each house picks the style that suits its building. The view
// through the glass comes from what that side of the home looks onto (shared/backdrops.ts:
// outlook), so the `view` here is only the fallback.

import type { FurnitureDef } from '../types';
import { B, PAL } from './parts';

export const windowFurniture: FurnitureDef[] = [
  {
    id: 'sash-window', name: 'Sash Window', theme: 'fixtures', kind: 'wall', size: [2, 3], height: 1.5, light: true, price: null,
    window: { view: 'street', panes: [2, 2] },
    desc: 'A tall painted sash window, the city and town kind, with a deep sill.',
    parts: [
      // The painted frame, the glass, and the meeting rail where the two sashes cross.
      B([1.5, 1.42, 0.12], [0, 0.04, 0.0], PAL.white, { role: 'wood', r: 0.04 }),
      B([1.26, 1.18, 0.04], [0, 0.16, 0.05], PAL.daylight, { role: 'glass', t: 'glow' }),
      B([1.3, 0.08, 0.08], [0, 0.71, 0.08], PAL.white, { role: 'wood', r: 0.02 }),
      B([0.05, 1.18, 0.06], [0, 0.16, 0.08], PAL.white, { role: 'wood', r: 0.015 }),
      // A stone sill, standing proud of the wall.
      B([1.72, 0.09, 0.26], [0, -0.02, 0.06], PAL.stone, { role: 'hard', r: 0.03 }),
    ],
  },
  {
    id: 'office-window', name: 'Office Window', theme: 'fixtures', kind: 'wall', size: [2, 3], height: 1.5, light: true, price: null,
    window: { view: 'street', panes: [2, 1] },
    desc: 'A plain double-glazed office window in a grey powder-coated frame, with a vertical blind half drawn.',
    parts: [
      B([1.56, 1.36, 0.1], [0, 0.06, 0.0], '#7d8489', { role: 'metal', r: 0.02 }),
      B([1.4, 1.2, 0.04], [0, 0.14, 0.04], PAL.daylight, { role: 'glass', t: 'glow' }),
      B([0.05, 1.2, 0.06], [0, 0.14, 0.07], '#7d8489', { role: 'metal', r: 0.01 }),
      // The blind's head rail and its slats, drawn back to one side.
      B([1.5, 0.06, 0.06], [0, 1.36, 0.12], '#e4e2dc', { role: 'hard', r: 0.01 }),
      ...Array.from({ length: 5 }, (_, i) => B([0.085, 1.18, 0.012], [-0.66 + i * 0.07, 0.17, 0.13], '#e4e2dc', { role: 'fabric', r: 0, rot: [0, 50, 0] })),
      // A white uPVC sill board inside.
      B([1.66, 0.04, 0.18], [0, 0.04, 0.08], '#f2f1ec', { role: 'hard', r: 0.01 }),
    ],
  },
  {
    id: 'casement-window', name: 'Cottage Casement', theme: 'fixtures', kind: 'wall', size: [2, 3], height: 1.4, light: true, price: null,
    window: { view: 'woods', panes: [2, 2] },
    desc: 'A low cottage casement in a sage green frame, set deep in a thick wall.',
    parts: [
      B([1.56, 1.2, 0.14], [0, 0.18, 0.0], PAL.sage, { role: 'wood', r: 0.05 }),
      B([1.3, 0.96, 0.04], [0, 0.3, 0.06], PAL.daylight, { role: 'glass', t: 'glow' }),
      B([0.07, 0.96, 0.07], [0, 0.3, 0.09], PAL.sage, { role: 'wood', r: 0.02 }),
      B([1.3, 0.06, 0.07], [0, 0.76, 0.09], PAL.sage, { role: 'wood', r: 0.02 }),
      // A deep oak sill, wide enough for a pot.
      B([1.76, 0.1, 0.32], [0, 0.1, 0.08], PAL.oak, { role: 'wood', t: 'wood', r: 0.03 }),
    ],
  },
];
