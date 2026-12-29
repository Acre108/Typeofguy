// Choosing a place to live, and moving house.

import { layoutItemCounts } from '../../shared/rooms';
import { SETTLEMENT, settleError, type SettlementDef } from '../../shared/settlements';
import { homeDesign, HOUSES } from '../../shared/houses';
import { ANNEX_KINDS, annexIdFor, balconyLayout } from '../../shared/balcony';
import type { RoomLayout, RoomRecord } from '../../shared/types';
import { takeItem, addItem, toProfile, giveBack } from '../economy';
import { limits } from '../ratelimit';
import type { Game } from '../game';
import { err, type Client, type Group } from '../live';

/** Move a player to a settlement and into its kind of house. Everything in the old home
 *  goes back to their inventory, and the new house is laid out with its default furniture.
 *  That furniture is a gift only the first time they live in that kind of house; after
 *  that it's laid out from what they own. The new home gets an address on its new street,
 *  and so a fresh balcony there: what stood on the old one goes back to the inventory too.
 *  Player, home and balcony are saved together. */
function rehouse(server: Game, c: Client, place: SettlementDef) {
  const data = structuredClone(c.user.data);
  data.settlement = place.id;
  const old = server.store.room(data.apartmentId);
  if (!old) { c.user.data = data; server.saveUser(c); return; }
  const address = server.nextAddress(place.id, old.id);
  // A flat on the back of the block is laid out the other way round.
  const kind = HOUSES[place.house];
  const house = { ...kind, ...homeDesign(kind, address.side) };
  // Everything in the old home and its other rooms (balcony, garden, upstairs) is packed up.
  const annexIds = ANNEX_KINDS.map((k) => annexIdFor(old.id, k));
  const oldAnnexes = annexIds.map((id) => server.rooms.get(id)?.record ?? server.store.room(id));
  for (const room of [old, ...oldAnnexes]) {
    if (!room) continue;
    for (const it of [...room.layout.items, ...room.layout.wallItems, ...(room.layout.pets ?? [])]) giveBack(data, it.def);
  }
  const fresh = house.layout();
  const freshUp = kind.upstairs?.layout();
  data.furnished ??= [];
  if (!data.furnished.includes(house.id)) {
    data.furnished.push(house.id);
    for (const l of [fresh, freshUp]) if (l) for (const [def, n] of Object.entries(layoutItemCounts({ ...l, floor: '', wall: '' }))) addItem(data, def, n);
  }
  // Lay out what they own, in order, so a piece is placed only if what it stands on was.
  const layOut = (l: Pick<RoomLayout, 'items' | 'wallItems'>) => {
    const placed = new Set<string>();
    return {
      items: l.items.filter((it) => (!it.parent || placed.has(it.parent)) && takeItem(data, it.def) && placed.add(it.uid)),
      wallItems: l.wallItems.filter((it) => takeItem(data, it.def)),
    };
  };
  const { items, wallItems } = layOut(fresh);
  for (const m of [place.floor, place.wall]) if (!data.materials.includes(m)) data.materials.push(m);
  const defaultName = new RegExp(`^${c.user.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'s (flat|house|cottage|farmhouse)$`);
  const record: RoomRecord = {
    ...old, shape: house.shape.id,
    name: defaultName.test(old.name) ? `${c.user.username}'s ${house.word}` : old.name,
    layout: { floor: place.floor, wall: place.wall, items, wallItems, pets: [] },
    address,
  };
  // The other rooms start again: a bare balcony and garden at the new address, and the new
  // house's upstairs laid out like its ground floor. Ones the new home doesn't have are
  // left bare, and made again if they're ever needed.
  const annexes: RoomRecord[] = [];
  const removed: string[] = [];
  ANNEX_KINDS.forEach((k, i) => {
    const was = oldAnnexes[i];
    const shape = server.annexShape(record, k);
    if (!shape) {
      if (was) removed.push(was.id);
      return;
    }
    const layout = k === 'upstairs' && freshUp
      ? { floor: place.floor, wall: place.wall, ...layOut(freshUp), pets: [] }
      : { ...balconyLayout(), ...(k === 'upstairs' ? { floor: place.floor, wall: place.wall } : {}) };
    if (was) annexes.push({ ...was, shape: shape.id, layout, address });
    else if (k === 'upstairs' && shape) {
      annexes.push({ id: annexIdFor(old.id, k), kind: k, ownerId: old.ownerId, ownerName: old.ownerName, name: `${old.ownerName}'s upstairs`, shape: shape.id, access: old.access, createdAt: Date.now(), layout, address });
    }
  });
  server.store.saveHomeChange(c.user.id, data, [record, ...annexes], removed);
  c.user.data = data;
  // Anyone inside the old home or any of its rooms, owner included, is sent off: the rooms
  // they knew are gone.
  for (const id of [record.id, ...annexIds]) {
    const live = server.rooms.get(id);
    if (!live) continue;
    for (const uid of [...live.occupants.keys()]) {
      const o = server.clients.get(uid);
      if (!o) continue;
      server.leaveRoom(o);
      server.send(o, { t: 'room.closed', roomId: id, text: o === c ? `Welcome to your new ${house.word}!` : `${c.user.username} has moved house.` });
    }
    server.rooms.delete(id);
    server.chatLogs.clear(id);
  }
  server.send(c, { t: 'profile', profile: toProfile(c.user) });
}

export const settleHandlers = (server: Game): Group<'settle'> => ({
  'settle.list': () => server.store.settlementCounts(),

  'settle.choose': (c, { id }) => {
    if (!limits.social.take(`settle:${c.user.id}`)) err('Slow down');
    const key = String(id);
    // Counting and saving run in one synchronous step, so two players can't both take the last home.
    const problem = settleError(key, server.store.settlementCounts(), c.user.data.settlement);
    if (problem) err(problem);
    rehouse(server, c, SETTLEMENT[key]);
    return { profile: toProfile(c.user), counts: server.store.settlementCounts() };
  },
});
