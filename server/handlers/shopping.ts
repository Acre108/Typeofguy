// Buying from shops, and pets.

import { newUid } from '../../shared/placement';
import { PETS, PET_LIMIT } from '../../shared/pets';
import { petObstacles } from '../pets';
import { isFloorTile } from '../../shared/rooms';
import { SHOP_BY_ID, shopForStock } from '../../shared/shops';
import { seasonAt } from '../../shared/weather';
import type { RoomRecord } from '../../shared/types';
import { buy, takeItem, addItem, toProfile } from '../economy';
import type { Game } from '../game';
import { err, type Client, type LiveRoom, type Group } from '../live';

function transferPet(server: Game, c: Client, room: LiveRoom, pets: NonNullable<RoomRecord['layout']['pets']>, def: string, pickup: boolean) {
  const data = structuredClone(c.user.data);
  if (pickup) addItem(data, def); else takeItem(data, def);
  const record = { ...room.record, layout: { ...room.record.layout, pets } };
  server.store.savePetTransfer(c.user.id, data, record);
  c.user.data = data;
  room.record = record;
  server.saveLayout(room, true);
  server.send(c, { t: 'profile', profile: toProfile(c.user) });
}

export const shoppingHandlers = (server: Game): Group<'pet' | 'shop'> => ({
  'pet.place': (c, { def, x, z }) => {
    const r = server.ownRoom(c), homes = r.record.layout.pets ?? [];
    if (r.record.kind !== 'apartment' || !PETS.has(def)) return err('Pets live in homes');
    if (homes.length >= PET_LIMIT) return err(`${PET_LIMIT} pets already live here, which is the most a home can hold`);
    if (!Number.isInteger(x) || !Number.isInteger(z) || !isFloorTile(r.shape, x, z) ||
        petObstacles(r.shape, r.record.layout).has(x + ',' + z)) return err('Choose an open floor tile away from the door');
    if (!c.user.data.inventory[def]) return err('You do not own that pet');
    const pet = { uid: newUid(), def, x, z };
    transferPet(server, c, r, [...homes, pet], def, false);
    return pet;
  },

  'pet.pickup': (c, { uid }) => {
    const r = server.ownRoom(c), homes = r.record.layout.pets ?? [];
    const pet = homes.find(p => p.uid === uid);
    if (!pet) return err('That pet has gone');
    transferPet(server, c, r, homes.filter(p => p.uid !== uid), pet.def, true);
    return { ok: true };
  },

  'pet.greet': (c, { uid }) => {
    const r = server.currentRoom(c);
    if (!r.pets.motions.has(uid)) return err('That pet has gone');
    server.broadcast(r, { t: 'pet.greet', uid, roomId: r.record.id });
    return { ok: true };
  },

  'shop.buy': (c, { id, kind, shopId }) => {
    const shop = SHOP_BY_ID.get(shopId);
    if (!shop || c.roomId !== shop.roomId) return err('Visit this shop to buy from it');
    if (typeof id !== 'string' || shopForStock({ id, kind }) !== shop) return err('This shop does not stock that item');
    const problem = buy(c.user.data, id, kind, seasonAt(Date.now(), server.weather.hemisphere));
    if (problem) err(problem);
    server.saveUser(c);
    return toProfile(c.user);
  },
});
