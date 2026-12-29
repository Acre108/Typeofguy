// A home's name and who can visit.

import type { Access } from '../../../../shared/types';
import { net } from '../../net';
import { state } from '../../state';
import { btn, h, icon, modal, NO_AUTOFILL, toast } from '../dom';

export function openRoomSettings() {
  const r = state.room;
  if (!r || !state.isOwner) return;
  const name = h('input', { ...NO_AUTOFILL, name: 'room-name', value: r.name, maxLength: 32, 'aria-label': 'Room name' }) as HTMLInputElement;
  let access: Access = r.access;
  const opts: [Access, string, string][] = [
    ['open', 'Open', 'Anyone can drop by'],
    ['friends', 'Friends only', 'Only your friends can come in'],
    ['locked', 'Locked', 'Nobody but you'],
  ];
  const choices = h('div', { class: 'stack tight' }, ...opts.map(([a, label, sub]) => h('button', {
    class: `choice ${a === access ? 'on' : ''}`, dataset: { a },
    onclick: () => { access = a; choices.querySelectorAll('.choice').forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.a === a)); },
  }, icon(a === 'locked' ? 'lock' : a === 'friends' ? 'users' : 'door', 20), h('span', null, h('b', null, label), h('small', null, sub)))));
  const body = h('div', { class: 'stack' }, h('label', { class: 'field' }, h('span', null, 'Name'), name), h('div', { class: 'field' }, h('span', null, 'Who can visit'), choices));
  const m = modal('Room settings', body);
  body.append(h('div', { class: 'row end' }, btn('Cancel', () => m.close(), 'ghost'), btn('Save', async () => {
    try { await net.request('room.settings', { name: name.value, access }); m.close(); toast('Saved', 'good'); } catch (e) { toast((e as Error).message, 'warn'); }
  }, 'primary')));
}
