// Building and dressing the snowman.

import { coveredTiles } from '../../shared/placement';
import { isFloorTile } from '../../shared/rooms';
import { dress, dressError, SNOWMAN, snowmanDone, type SnowmanSlot } from '../../shared/snowman';
import type { Game } from '../game';
import { err, type LiveRoom, type LiveOccupant, type Group } from '../live';

/** Where a new snowman goes: the open tile beside the builder that best faces the way
 *  they're looking, out in the open (not under cover) and not the doorway. */
function snowmanSpot(server: Game, room: LiveRoom, o: LiveOccupant): [number, number] | null {
  const [x, z] = server.tileNow(o);
  const blocked = server.blocked(room);
  const covered = coveredTiles(room.shape, room.record.layout);
  const door = room.shape.door;
  const ahead: [number, number] = [Math.sin(o.facing), Math.cos(o.facing)];
  const spots = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][])
    .sort((a, b) => (b[0] * ahead[0] + b[1] * ahead[1]) - (a[0] * ahead[0] + a[1] * ahead[1]))
    .map(([dx, dz]): [number, number] => [x + dx, z + dz])
    .filter(([tx, tz]) => isFloorTile(room.shape, tx, tz) && !blocked.has(`${tx},${tz}`) && !covered.has(`${tx},${tz}`) && !(tx === door.x && tz === door.z)
      && ![...room.occupants.values()].some((other) => { const t = server.tileNow(other); return t[0] === tx && t[1] === tz; }));
  return spots[0] ?? null;
}

export const snowmanHandlers = (server: Game): Group<'snowman'> => ({
  'snowman.roll': (c) => {
    const room = server.currentRoom(c);
    if (!room.shape.outdoor) err('Snowmen are built outside');
    const now = Date.now();
    if (now - (server.lastRoll.get(c.user.id) ?? 0) < 1500) err('Catch your breath first');
    if (server.groundNow(now).snow < SNOWMAN.snowToBuild) err('There isn’t enough snow settled yet');
    const o = room.occupants.get(c.user.id)!;
    let s = server.snowmen.get(room.record.id);
    if (s && snowmanDone(s)) err('This snowman is finished. Dress it instead.');
    if (!s) {
      const spot = snowmanSpot(server, room, o);
      if (!spot) err('Find an open patch of snow first');
      const [x, z] = spot!, [px, pz] = server.tileNow(o);
      // It faces whoever started it.
      s = { x, z, facing: Math.atan2(px - x, pz - z), rolls: 0, builders: [], outfit: {}, melt: 0 };
      server.snowmen.set(room.record.id, s);
    }
    server.lastRoll.set(c.user.id, now);
    s.rolls += 1;
    if (!s.builders.includes(c.user.username)) s.builders.push(c.user.username);
    server.broadcast(room, { t: 'snowman', roomId: room.record.id, snowman: s });
    if (snowmanDone(s)) server.systemChat(room, `A snowman stands in ${room.record.name}, built by ${s.builders.join(', ')}.`);
    return s;
  },

  'snowman.dress': (c, { slot, garment }) => {
    const room = server.currentRoom(c);
    const s = server.snowmen.get(room.record.id);
    if (!s) err('There is no snowman here');
    if (!snowmanDone(s!)) err('Finish building it first');
    const problem = dressError(slot as SnowmanSlot, garment ?? null, c.user.data.wardrobe ?? []);
    if (problem) err(problem);
    s!.outfit = dress(s!.outfit, slot as SnowmanSlot, garment ?? null, c.user.data.avatar);
    server.broadcast(room, { t: 'snowman', roomId: room.record.id, snowman: s! });
    return s!;
  },
});
