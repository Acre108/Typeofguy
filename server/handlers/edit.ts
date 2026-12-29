// Decorating: placing, moving and picking up furniture, finishes, floors and walls.

import { FURNITURE, MATERIALS } from '../../shared/catalogue';
import { positionAlong } from '../../shared/pathfinding';
import { checkFloor, checkWall, childrenOf, fixedLocationItem, newUid, relocateChildren, seatAt } from '../../shared/placement';
import { WALK_SPEED } from '../../shared/protocol';
import { snowmanInTheWay } from '../../shared/snowman';
import { FINISHES, fitsFurniture } from '../../shared/finishes';
import type { PlacedItem, RoomLayout, Rot } from '../../shared/types';
import { takeItem, addItem, toProfile } from '../economy';
import { limits } from '../ratelimit';
import type { Game } from '../game';
import { err, type Client, type LiveRoom, type Group } from '../live';

function editRoom(server: Game, c: Client) {
  return c.locationDraft?.record.id === c.roomId && server.locationEditor(c) ? c.locationDraft : server.ownRoom(c);
}

function saveEdit(server: Game, c: Client, room: LiveRoom) {
  if (room !== c.locationDraft) { server.saveLayout(room); return; }
  server.send(c, { t: 'room.layout', roomId: room.record.id, layout: room.record.layout, pets: [...room.pets.motions.values()] });
  const occupant = room.occupants.get(c.user.id)!;
  const position = positionAlong(occupant.from, occupant.path, WALK_SPEED, Date.now() - occupant.start);
  const goal = occupant.path.at(-1) ?? occupant.from;
  const seat = occupant.state === 'sit' ? seatAt(room.record.layout, ...goal) : null;
  const blocked = server.blocked(room);
  const changedSeat = occupant.state === 'sit' && (!seat || seat.y !== occupant.sit?.y || seat.facing !== occupant.sit?.facing);
  const at = position.tile.join(',');
  const next = position.done ? occupant.path.length : occupant.path.findIndex(tile => tile.join(',') === position.next?.join(','));
  const blockedRoute = occupant.path.slice(next).some(tile => blocked.has(tile.join(',')) && !(tile === goal && seat));
  // A piece can be moved onto a preview route, or moved out from under the editor.
  if (changedSeat || blockedRoute || (blocked.has(at) && (!position.done || !seat))) {
    occupant.from = blocked.has(at) ? [room.shape.door.x, room.shape.door.z] : position.tile;
    occupant.path = [];
    occupant.state = 'stand';
    occupant.sit = undefined;
    server.send(c, { t: 'avatar.position', occupant: server.occupantView(room, occupant) });
  }
}

function saveFurnitureTransfer(server: Game, c: Client, room: LiveRoom, layout: RoomLayout, pieces: readonly { def: string }[], pickup: boolean) {
  const record = { ...room.record, layout };
  if (room === c.locationDraft) {
    room.record = record;
    saveEdit(server, c, room);
    return;
  }
  const data = structuredClone(c.user.data);
  for (const { def } of pieces) {
    if (pickup) addItem(data, def);
    else takeItem(data, def);
  }
  server.store.saveUserWithRoom(c.user.id, data, record);
  c.user.data = data;
  room.record = record;
  server.send(c, { t: 'profile', profile: toProfile(c.user) });
  server.saveLayout(room, true);
}

function checkFinish(server: Game, c: Client, defId: string, id: string) {
  const finish = FINISHES.get(id);
  if (!finish || !c.user.data.finishes?.includes(id)) return err('Earn that finish first');
  if (!fitsFurniture(finish, FURNITURE[defId])) err('That finish does not fit this item');
}

function findItem(server: Game, room: LiveRoom, uid: string): PlacedItem {
  const it = room.record.layout.items.find((i) => i.uid === uid);
  if (!it) err('That item has gone');
  return it!;
}

export const editHandlers = (server: Game): Group<'edit'> => ({
  'edit.place': (c, p) => {
    if (!limits.edit.take(`edit:${c.user.id}`)) err('Slow down');
    const room = editRoom(server, c);
    const draft = room === c.locationDraft;
    const def = FURNITURE[p.def];
    if (!Object.hasOwn(FURNITURE, p.def) || (!draft && !c.user.data.inventory[p.def])) err('You don’t have one of those to place');
    if (draft && p.art !== undefined) err('Personal artwork belongs in your home');
    const cand = { def: p.def, x: p.x, z: p.z, rot: p.rot, parent: p.parent || undefined };
    const check = checkFloor(room.shape, room.record.layout, cand);
    if (check.ok && snowmanInTheWay(server.snowmen.get(room.record.id), def!, p.x, p.z, p.rot as Rot, cand.parent)) err('The snowman is standing there');
    if (!check.ok) err(check.reason);
    if (p.finish !== undefined) checkFinish(server, c, p.def, p.finish);
    const art = p.art === undefined ? undefined : server.publishableArt(c.user.id, p.art, p.def);
    const item: PlacedItem = { uid: newUid(), def: p.def, x: p.x, z: p.z, rot: p.rot as Rot };
    if (art) item.art = art;
    if (p.finish) item.finish = p.finish;
    if (cand.parent) item.parent = cand.parent;
    const layout = room.record.layout;
    saveFurnitureTransfer(server, c, room, { ...layout, items: [...layout.items, item] }, [item], false);
    return item;
  },

  'edit.move': (c, p) => {
    if (!limits.edit.take(`edit:${c.user.id}`)) err('Slow down');
    const room = editRoom(server, c);
    if (room === c.locationDraft && fixedLocationItem(room.shape, p.uid)) err('This fixture is part of the location');
    const layout = room.record.layout;
    const it = findItem(server, room, p.uid);
    const cand = { def: it.def, x: p.x, z: p.z, rot: p.rot, parent: p.parent || undefined };
    const check = checkFloor(room.shape, layout, cand, it.uid);
    if (check.ok && snowmanInTheWay(server.snowmen.get(room.record.id), FURNITURE[it.def], p.x, p.z, p.rot as Rot, cand.parent)) err('The snowman is standing there');
    if (!check.ok) err(check.reason);
    const moved = relocateChildren(layout, it, { x: p.x, z: p.z, rot: p.rot as Rot });
    for (const ch of moved) Object.assign(layout.items.find((i) => i.uid === ch.uid)!, ch);
    it.x = p.x; it.z = p.z; it.rot = p.rot as Rot;
    if (cand.parent) it.parent = cand.parent; else delete it.parent;
    saveEdit(server, c, room);
    return it;
  },

  'edit.pickup': (c, { uid }) => {
    const room = editRoom(server, c);
    if (room === c.locationDraft && fixedLocationItem(room.shape, uid)) err('This fixture is part of the location');
    const layout = room.record.layout;
    const it = findItem(server, room, uid);
    const gone = [it, ...childrenOf(layout, it.uid)];
    saveFurnitureTransfer(server, c, room, { ...layout, items: layout.items.filter((i) => !gone.includes(i)) }, gone, true);
    return { ok: true as const };
  },

  'edit.wallPlace': (c, p) => {
    if (!limits.edit.take(`edit:${c.user.id}`)) err('Slow down');
    const room = editRoom(server, c);
    const draft = room === c.locationDraft;
    if (!Object.hasOwn(FURNITURE, p.def) || (!draft && !c.user.data.inventory[p.def])) err('You don’t have one of those to place');
    if (draft && p.art !== undefined) err('Personal artwork belongs in your home');
    const check = checkWall(room.shape, room.record.layout, p, undefined, server.balconyWindows(room.record.id));
    if (!check.ok) err(check.reason);
    if (p.finish !== undefined) checkFinish(server, c, p.def, p.finish);
    const art = p.art === undefined ? undefined : server.publishableArt(c.user.id, p.art, p.def);
    const item = { uid: newUid(), def: p.def, finish: p.finish, wall: p.wall, u: p.u, v: p.v };
    if (art) Object.assign(item, { art });
    const layout = room.record.layout;
    saveFurnitureTransfer(server, c, room, { ...layout, wallItems: [...layout.wallItems, item] }, [item], false);
    return item;
  },

  'edit.wallMove': (c, p) => {
    if (!limits.edit.take(`edit:${c.user.id}`)) err('Slow down');
    const room = editRoom(server, c);
    const it = room.record.layout.wallItems.find((w) => w.uid === p.uid);
    if (!it) err('That item has gone');
    const check = checkWall(room.shape, room.record.layout, { def: it!.def, wall: p.wall, u: p.u, v: p.v }, it!.uid, server.balconyWindows(room.record.id));
    if (!check.ok) err(check.reason);
    Object.assign(it!, { wall: p.wall, u: p.u, v: p.v });
    saveEdit(server, c, room);
    return it!;
  },

  'edit.wallPickup': (c, { uid }) => {
    const room = editRoom(server, c);
    const it = room.record.layout.wallItems.find((w) => w.uid === uid);
    if (!it) err('That item has gone');
    const layout = room.record.layout;
    saveFurnitureTransfer(server, c, room, { ...layout, wallItems: layout.wallItems.filter((w) => w !== it) }, [it!], true);
    return { ok: true as const };
  },

  'edit.finish': (c, { uid, finish }) => {
    const room = editRoom(server, c);
    if (room === c.locationDraft && fixedLocationItem(room.shape, uid)) err('This fixture is part of the location');
    const { items, wallItems } = room.record.layout;
    const item = items.find(i => i.uid === uid) ?? wallItems.find(i => i.uid === uid);
    if (!item) return err('That item has gone');
    if (finish === null) delete item.finish;
    else {
      checkFinish(server, c, item.def, finish);
      item.finish = finish;
    }
    saveEdit(server, c, room);
    return { ok: true as const };
  },

  'edit.material': (c, { surface, material }) => {
    const room = editRoom(server, c);
    // Outdoors the ground and the outside wall come with the place.
    if (room.shape.outdoor) err('Floors and wallpaper are for indoors');
    const m = MATERIALS[material];
    if (!m || m.surface !== surface) err('That material does not fit there');
    if (room !== c.locationDraft && !c.user.data.materials.includes(material)) err('You don’t own that material yet');
    room.record.layout[surface] = material;
    saveEdit(server, c, room);
    return { ok: true as const };
  },
});
