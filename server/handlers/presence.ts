// Being in a room: walking, sitting, talking, emotes and your look.

import { filterText } from '../../shared/filter';
import { findPath } from '../../shared/pathfinding';
import { adjacentBoardTables, seatAt } from '../../shared/placement';
import { CHAT_MAX } from '../../shared/protocol';
import { validGarmentFinishes } from '../../shared/finishes';
import { ownsLook, validLook } from '../../shared/avatar';
import type { ChatMessage } from '../../shared/types';
import { toProfile } from '../economy';
import { limits } from '../ratelimit';
import type { Game } from '../game';
import { err, type LiveRoom, type Handlers } from '../live';

function leaveBoardChair(server: Game, room: LiveRoom, userId: string, chair: [number, number] | null, next?: [number, number] | null) {
  if (!chair || chair.toString() === next?.toString()) return;
  server.departBoardGames(room, userId, false);
}

export const presenceHandlers = (server: Game): Pick<Handlers, 'move' | 'chat' | 'emote' | 'avatar.update'> => ({
  'move': (c, { x, z, sit }) => {
    if (!limits.move.take(`move:${c.user.id}`)) err('Slow down');
    const room = c.locationDraft ?? server.currentRoom(c);
    const preview = room === c.locationDraft;
    const o = room.occupants.get(c.user.id)!;
    const from = server.tileNow(o);
    const layout = room.record.layout;
    const target: [number, number] = [Math.floor(Number(x)), Math.floor(Number(z))];
    let seat: ReturnType<typeof seatAt> = null;
    if (sit) {
      seat = seatAt(layout, target[0], target[1]);
      if (!seat) err('Nowhere to sit there');
    }
    const previous = server.boardChair(o, false);
    const chair = seat ? target : null;
    if (!preview && chair && adjacentBoardTables(room.shape, layout, chair).length) {
      const reserved = server.boardMatches(room.record.id).some(({ match }) => match.phase === 'playing'
        && match.seats.some(player => player.id !== c.user.id && player.chair.toString() === chair.toString()));
      const occupied = [...room.occupants.values()].some(player => {
        if (player === o) return false;
        const other = server.boardChair(player, false);
        return other?.toString() === chair.toString();
      });
      if (occupied || reserved) err('Someone already has that chair');
    }
    const path = findPath(room.shape, server.blocked(room), from, target, !!seat);
    if (!path) err('Can’t get there');
    o.from = from;
    o.path = path!;
    o.start = Date.now();
    o.state = seat ? 'sit' : 'stand';
    o.sit = seat ? { y: seat.y, facing: seat.facing } : undefined;
    if (seat) o.facing = seat.facing;
    const event = { t: 'avatar.move', userId: c.user.id, from, path: path!, start: o.start, sit: o.sit } as const;
    if (preview) server.send(c, event);
    else {
      server.broadcast(room, event);
      leaveBoardChair(server, room, c.user.id, previous, chair);
    }
    return { ok: true as const };
  },

  'chat': (c, { text }) => {
    const room = server.currentRoom(c);
    const raw = String(text ?? '').slice(0, CHAT_MAX);
    if (!raw.trim()) err('Say something first');
    if (!limits.chat.take(`chat:${c.user.id}`)) err('You’re chatting very fast — take a breath');
    const hush = server.werewolf.roomChatBlock(room.record.id, c.user.id);
    if (hush) err(hush);
    const { text: clean } = filterText(raw);
    const message: ChatMessage = { id: `m${++server.msgSeq}`, userId: c.user.id, name: c.user.username, text: clean, ts: Date.now() };
    server.chatLogs.add(room.record.id, message);
    server.broadcast(room, { t: 'chat', message }, (o) => !o.blocked.has(c.user.id) && !c.blocked.has(o.user.id));
    return { ok: true as const };
  },

  'emote': (c, { kind }) => {
    const room = c.locationDraft ?? server.currentRoom(c);
    if (!['wave', 'dance', 'stand'].includes(kind)) err('Unknown emote');
    const o = room.occupants.get(c.user.id)!;
    const previous = server.boardChair(o, false);
    if (kind === 'dance') { o.state = 'dance'; o.sit = undefined; }
    if (kind === 'stand') { o.state = 'stand'; o.sit = undefined; }
    const event = { t: 'avatar.emote', userId: c.user.id, kind } as const;
    if (room === c.locationDraft) server.send(c, event);
    else {
      server.broadcast(room, event);
      if (kind !== 'wave') leaveBoardChair(server, room, c.user.id, previous);
    }
    return { ok: true as const };
  },

  'avatar.update': (c, { avatar }) => {
    if (!validLook(avatar)) err('That look isn’t available');
    if (!ownsLook(avatar, c.user.data.wardrobe ?? [])) err('Earn that garment before wearing it');
    if (!validGarmentFinishes(avatar, c.user.data.finishes ?? [])) err('That garment finish is unavailable');
    c.user.data.avatar = { ...avatar };
    c.user.data.isNew = false;
    server.saveUser(c);
    const room = c.roomId ? server.rooms.get(c.roomId) : null;
    if (room) server.broadcast(room, { t: 'avatar.look', userId: c.user.id, avatar: c.user.data.avatar });
    return toProfile(c.user);
  },
});
