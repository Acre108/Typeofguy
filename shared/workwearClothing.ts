import { B, C } from './furniture/parts';
/** Safety yellow, as the office's kit hooks have it (SAFETY in shared/furniture/office.ts). */
const hiVis = '#d6e03a';

// Workwear from Braken Court (the MI7 project), sold all year at Promenade Outfitters.
const fabric = { role: 'fabric' } as const;
const reflective = '#d9dcde';
const workShirt = '#2f3d4b';

export const workwearGarments = [
  {
    id: 'hi-vis-vest', name: 'Hi-Vis Vest', slot: 'top', recipe: 'tee', availability: { shop: 70, seasons: ['spring', 'summer', 'autumn', 'winter'], label: 'Sold all year at Promenade Outfitters' },
    desc: 'Safety yellow over a navy work shirt, with reflective bands and a radio on the chest.',
    // Safety yellow over a navy work shirt: the sleeves are the shirt's.
    color: hiVis, sideColors: [workShirt, workShirt],
    parts: [
      // Two reflective bands round the body and braces over the shoulders, front and back.
      ...[0.29, 0.37].map(y => C([0.312, 0.035, 0.278], [0, y, 0], reflective, fabric)),
      ...[-1, 1].flatMap(side => [0.129, -0.129].map(z => B([0.035, 0.2, 0.012], [side * 0.075, 0.37, z], reflective, fabric))),
      B([0.012, 0.3, 0.01], [0, 0.25, 0.132], '#9aa22a', fabric),
      // A radio clipped to the chest.
      B([0.05, 0.08, 0.025], [0.07, 0.44, 0.13], '#24292c', { role: 'hard' }),
    ],
  },
] as const;
