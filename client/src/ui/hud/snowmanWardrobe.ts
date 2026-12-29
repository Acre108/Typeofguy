// Dressing the snowman.

import { sfx } from '../../audio';
import { net } from '../../net';
import { state } from '../../state';
import { h, modal, toast } from '../dom';
import { SNOWMAN_SLOTS, snowmanDone, type SnowmanSlot } from '../../../../shared/snowman';
import { canWear, GARMENTS } from '../../../../shared/clothing';

/** Dress the snowman with clothes you've unlocked: one row per slot, "None" to take a piece
 *  off. Everyone in the room sees the change. Free tops and bottoms go on in your colours. */
export function openSnowmanWardrobe() {
  const body = h('div', { class: 'stack' });
  // However it closes (button, Escape, backdrop), stop listening for snowman changes.
  let off = () => {};
  const m = modal('Dress the snowman', body, { onClose: () => off() });
  const draw = () => {
    const s = state.snowman;
    if (!s || !snowmanDone(s)) { m.close(); return; }
    const wardrobe = state.profile?.wardrobe ?? [];
    const put = async (slot: SnowmanSlot, garment: string | null) => {
      sfx.click();
      try { await net.request('snowman.dress', { slot, garment }); } catch (e) { toast((e as Error).message, 'warn'); }
    };
    const LABEL: Record<SnowmanSlot, string> = { top: 'Top', bottom: 'Bottoms', hat: 'Hat', neck: 'Neckwear', umbrella: 'Umbrella' };
    body.replaceChildren(
      h('p', { class: 'muted-text' }, `Built by ${s.builders.join(', ')}. Lend it anything you’ve unlocked.`),
      ...SNOWMAN_SLOTS.map((slot) => {
        const mine = GARMENTS.filter((g) => g.slot === slot && canWear(g, wardrobe));
        return h('div', { class: 'field' }, h('span', null, LABEL[slot]),
          h('div', { class: 'row wrap tight' },
            h('button', { class: `chip-btn ${s.outfit[slot] ? '' : 'on'}`, onclick: () => put(slot, null) }, 'None'),
            ...mine.map((g) => h('button', { class: `chip-btn ${s.outfit[slot] === g.id ? 'on' : ''}`, onclick: () => put(slot, g.id) }, g.name))));
      }));
  };
  draw();
  off = state.on('snowman', draw);
}
