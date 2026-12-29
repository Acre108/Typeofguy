// Debug → Edit a location: drafting and publishing a shared place's layout.

import { reachableFloor } from '../../shared/pathfinding';
import { blockedTiles } from '../../shared/placement';
import { doorways, isFloorTile, PUBLIC_LAYOUTS, PUBLIC_PLACE } from '../../shared/rooms';
import { SHOP_BY_ROOM, SHOP_COUNTER_TILE } from '../../shared/shops';
import { SETTLEMENT } from '../../shared/settlements';
import { commonRoomIdFor } from '../../shared/commonRoom';
import { STARTER_PLACE } from '../../shared/backdrops';
import type { RoomLayout, RoomRecord } from '../../shared/types';
import { writeLocationLayout } from '../locationLayouts';
import type { Game } from '../game';
import { err, type LiveRoom, type Group } from '../live';

function locationEditable(server: Game, record: RoomRecord) {
  return record.kind === 'public' && !record.ownerId &&
    (Object.hasOwn(PUBLIC_LAYOUTS, record.id) || commonRoomIdFor(record.address?.place ?? '') === record.id);
}

function checkLocationRoutes(server: Game, room: LiveRoom, layout: RoomLayout) {
  const blocked = blockedTiles(room.shape, layout);
  const { x, z } = room.shape.door;
  const start: [number, number] = [x, z];
  const reachable = reachableFloor(room.shape, blocked, start);
  const targets = doorways(room.shape).map((door): [number, number] => [door.x, door.z]);
  if (SHOP_BY_ROOM.has(room.record.id)) targets.push([SHOP_COUNTER_TILE.x, SHOP_COUNTER_TILE.z + 1]);
  if (targets.some(tile => !reachable.has(tile.join(',')))) err('Keep a clear route between the doors and the shop counter');
  for (let z = 0; z < room.shape.depth; z++) for (let x = 0; x < room.shape.width; x++) {
    const key = `${x},${z}`;
    if (isFloorTile(room.shape, x, z) && !blocked.has(key) && !reachable.has(key)) {
      err(`Keep a clear route to tile (${x}, ${z}) before saving.`);
    }
  }
  const before = blockedTiles(room.shape, room.record.layout);
  for (const occupant of room.occupants.values()) {
    const tile = server.tileNow(occupant).join(',');
    if (blocked.has(tile) && !before.has(tile)) err('Someone is standing where a new piece goes');
  }
}

export const locationsHandlers = (server: Game): Group<'debug'> => ({
  'debug.locations': c => {
    if (!server.locationEditor(c)) return null;
    return server.store.allRooms().filter(record => locationEditable(server, record)).map(record => ({
      id: record.id, name: record.name,
      place: SETTLEMENT[PUBLIC_PLACE[record.id] ?? record.address?.place ?? STARTER_PLACE]?.name ?? '',
    }));
  },

  'debug.editLocation': (c, { roomId }) => {
    if (!server.locationEditor(c)) return err('Only Acre can edit locations');
    const record = typeof roomId === 'string' ? server.store.room(roomId) : null;
    if (!record || !locationEditable(server, record)) return err('Choose a shared location');
    const snapshot = server.enter(c, record.id);
    const live = server.currentRoom(c);
    const occupant = structuredClone(live.occupants.get(c.user.id)!);
    c.locationDraft = { ...live, record: structuredClone(live.record), occupants: new Map([[c.user.id, occupant]]) };
    return { ...snapshot, room: c.locationDraft.record };
  },

  'debug.saveLocation': (c, { roomId }) => {
    if (!server.locationEditor(c)) return err('Only Acre can edit locations');
    const live = server.currentRoom(c), draft = c.locationDraft;
    if (!draft || roomId !== live.record.id || roomId !== draft.record.id) return err('Open this location in the editor first');
    checkLocationRoutes(server, live, draft.record.layout);
    const { pets: _pets, ...design } = draft.record.layout;
    let path: string;
    try { path = writeLocationLayout(server.locationFolder, live.record.id, design); }
    catch (error) {
      console.error('[location layout]', error);
      return err('Could not save the location to the project folder. Your draft is still open.');
    }
    live.record.layout = { ...design, pets: live.record.layout.pets };
    try {
      server.store.saveRoom(live.record);
      server.pendingLocationSaves.delete(live.record.id);
    } catch (error) {
      console.error('[location database sync]', error);
      server.pendingLocationSaves.set(live.record.id, live.record);
    }
    c.locationDraft = undefined;
    server.saveLayout(live, true);
    server.send(c, { t: 'avatar.position', occupant: server.occupantView(live, live.occupants.get(c.user.id)!) });
    return { path };
  },
});
