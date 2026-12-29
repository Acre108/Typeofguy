// Letters, postcards, pinboards and email notices.

import { PIN_LIMIT, PINBOARD, pinNote } from '../../shared/post';
import type { Game } from '../game';
import { err, type Group } from '../live';

export const postHandlers = (server: Game): Group<'post'> => ({
  'post.list': c => server.werewolf.post.list(c.user.id),

  'post.email.status': c => server.werewolfMail.status(c.user.id),

  'post.email.begin': (c, { address }) => server.werewolfMail.begin(c.user.id, String(address ?? '')),

  'post.email.confirm': (c, { code }) => server.werewolfMail.confirm(c.user.id, String(code ?? '')),

  'post.email.disable': c => server.werewolfMail.disable(c.user.id),

  'post.read': (c, { id }) => {
    server.werewolf.post.read(c.user.id, String(id), Date.now());
    return { unread: server.werewolf.post.unread(c.user.id) };
  },

  'post.send': (c, { to, subject, text, card }) => {
    // The daily limits in the post office keep letters in check (shared/post.ts).
    const name = String(to ?? '').trim();
    const row = server.store.db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(name) as { id: string } | undefined;
    const target = row ? server.store.userById(row.id) : null;
    if (!target) err(name ? `There’s nobody here called ${name}. Check the spelling?` : 'Who’s it to?');
    if (target!.id === c.user.id) err('You can’t post a letter to yourself');
    // A block either way stops letters both ways, without saying who blocked whom.
    if (c.blocked.has(target!.id) || server.store.blocked(target!.id).includes(c.user.id)) err(`You can’t send post to ${target!.username}`);
    server.werewolf.post.send({ id: c.user.id, name: c.user.username }, target!.id, { subject: String(subject ?? ''), text: String(text ?? ''), card: card ? String(card) : undefined }, Date.now());
    const reader = server.clients.get(target!.id);
    if (reader) server.send(reader, { t: 'post', unread: server.werewolf.post.unread(target!.id), arrived: 1, from: c.user.username });
    return { ok: true as const, to: target!.username };
  },

  'post.pin': (c, { id, uid }) => {
    const room = server.ownRoom(c);
    const board = room.record.layout.wallItems.find(item => item.uid === uid && item.def === PINBOARD);
    if (!board) err('Put up a pinboard in this room first');
    const letter = server.werewolf.post.letter(c.user.id, String(id));
    if (!letter) err('That letter isn’t in your post any more');
    const pins = board!.pins ??= [];
    if (pins.some(pin => pin.id === letter!.id)) err('That’s already on the board');
    if (pins.length >= PIN_LIMIT) err(`The board is full: it holds ${PIN_LIMIT}. Take one down first.`);
    pins.push(pinNote(letter!));
    server.saveLayout(room);
    return { ok: true as const };
  },

  'post.unpin': (c, { id, uid }) => {
    const room = server.ownRoom(c);
    const board = room.record.layout.wallItems.find(item => item.uid === uid && item.def === PINBOARD);
    if (!board?.pins?.some(pin => pin.id === id)) err('That isn’t on the board any more');
    board!.pins = board!.pins!.filter(pin => pin.id !== id);
    if (!board!.pins.length) delete board!.pins;
    server.saveLayout(room);
    return { ok: true as const };
  },

  'post.discard': (c, { id }) => {
    server.werewolf.post.discard(c.user.id, String(id));
    return { unread: server.werewolf.post.unread(c.user.id) };
  },
});
