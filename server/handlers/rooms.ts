// Going into rooms, the directory, and a room's name and access.

import { filterText } from '../../shared/filter';
import { PUBLIC_PLACE, SHAPES } from '../../shared/rooms';
import { VILLAGE_INTERIOR_IDS } from '../../shared/villageInteriors';
import { commonRoomPlace } from '../../shared/commonRoom';
import { annexOf } from '../../shared/balcony';
import type { Access, DirectoryEntry } from '../../shared/types';
import type { Game } from '../game';
import { err, type Group } from '../live';

export const roomsHandlers = (server: Game): Group<'room'> => ({
  'room.enter': (c, { roomId, via }) => {
    if (via) {
      const source = server.currentRoom(c);
      if (source.record.id !== via.from) return err('You have already left that room');
      const link = server.linksFor(c, source).find((entry) => entry.door?.wall === via.wall && entry.door.u === via.u);
      if (!link || link.to !== roomId || !link.to) return err('That door no longer leads there');
    }
    const snap = server.enter(c, String(roomId));
    c.locationDraft = undefined;
    return snap;
  },

  'room.directory': (c) => {
    const friends = new Set(server.store.friendIds(c.user.id));
    const blockedBy = new Set(server.store.blockedBy(c.user.id));
    // Only homes and shared spaces are listed: a home's other rooms and corridors are
    // reached through a door.
    const rooms = server.store.allRooms().filter((r) => r.kind === 'apartment' || (r.kind === 'public' && !VILLAGE_INTERIOR_IDS.has(r.id)));
    // Each room's place on the region map: a home is where its owner lives.
    const lives = server.store.settlementsOf(rooms.flatMap((r) => (r.ownerId ? [r.ownerId] : [])));
    const out: DirectoryEntry[] = rooms.map((r) => ({
      roomId: r.id, name: r.name, ownerId: r.ownerId, ownerName: r.ownerName, access: r.access,
      occupants: server.rooms.get(r.id)?.occupants.size ?? 0,
      isFriend: !!r.ownerId && friends.has(r.ownerId),
      ownerOnline: !!r.ownerId && server.clients.has(r.ownerId),
      canVisit: !server.visitError(c, r, blockedBy, friends),
      settlement: r.ownerId ? lives[r.ownerId] ?? null : PUBLIC_PLACE[r.id] ?? commonRoomPlace(r.id),
      outdoor: !!SHAPES[r.shape]?.outdoor,
    }));
    // Shared spaces (no owner) are pinned to the top.
    return out.sort((a, b) => Number(!b.ownerId) - Number(!a.ownerId) || b.occupants - a.occupants || Number(b.isFriend) - Number(a.isFriend) || a.name.localeCompare(b.name));
  },

  'room.settings': (c, { name, access }) => {
    const room = server.ownRoom(c);
    if (annexOf(room.record.id)) err('This room follows your home: change its settings from inside');
    if (name !== undefined) {
      const n = String(name).trim().slice(0, 32);
      if (n.length < 2) err('Give your room a name of at least two letters');
      if (filterText(n).flagged) err('That name isn’t allowed. Try another.');
      room.record.name = n;
    }
    if (access !== undefined) {
      if (!(['open', 'friends', 'locked'] as Access[]).includes(access)) err('Unknown setting');
      room.record.access = access;
    }
    server.store.saveRoom(room.record);
    server.broadcast(room, { t: 'room.meta', room: room.record });
    return room.record;
  },
});
