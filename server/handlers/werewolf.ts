// Werewolf requests. The rules are in shared/werewolf.ts, the games in server/werewolf.ts.

import { filterText } from '../../shared/filter';
import { COMMON_ROOM_SHAPE_ID } from '../../shared/commonRoom';
import { limits } from '../ratelimit';
import { isPhalla, isWerewolfSetup, minWerewolfPlayers, SLOW_DAY_LENGTHS, viewFor, WEREWOLF_CHANNELS, type WerewolfGame } from '../../shared/werewolf';
import { COURT_ID } from '../../shared/rooms';
import { ROOFTOP_ID } from '../../shared/rooftop';
import type { Game } from '../game';
import { err, type Client, type LiveRoom, type Group } from '../live';

function werewolfGame(server: Game, id: unknown): WerewolfGame {
  return server.werewolf.get(String(id)) ?? err('That game has been cleared away');
}

function werewolfAction(server: Game, c: Client, id: string, revision: number | undefined, apply: (game: WerewolfGame) => void) {
  const game = werewolfGame(server, id);
  if (revision !== undefined && revision !== game.revision) return { ...viewFor(game, c.user.id), stale: true as const };
  apply(game);
  return viewFor(game, c.user.id);
}

/** Games are hosted in your own home, or a shared room made for gathering. */
function werewolfHostError(server: Game, c: Client, room: LiveRoom): string | null {
  const r = room.record;
  if (r.ownerId === c.user.id) return null;
  if (r.kind === 'public' && (r.shape === COMMON_ROOM_SHAPE_ID || r.id === COURT_ID || r.id === ROOFTOP_ID)) return null;
  return r.ownerId ? 'Only the owner can host a game here. Try your own home, or a Common Room.' : 'Host Werewolf in your home, a Common Room, the Court or the Roof Terrace.';
}

export const werewolfHandlers = (server: Game): Group<'werewolf'> => ({
  'werewolf.list': c => {
    const here = c.roomId ? server.werewolf.inRoom(c.roomId) : null;
    const mine = server.werewolf.gamesOf(c.user.id).filter(g => g.id !== here?.id).map(g => viewFor(g, c.user.id));
    return {
      here: here ? viewFor(here, c.user.id) : null, mine,
      wins: c.user.data.werewolfWins ?? 0, correctGuesses: c.user.data.werewolfCorrectGuesses ?? 0,
    };
  },

  'werewolf.destinations': c => {
    const friends = new Set(server.store.friendIds(c.user.id));
    const blockedBy = new Set(server.store.blockedBy(c.user.id));
    return server.werewolf.liveGames().flatMap(game => {
      const room = server.rooms.get(game.roomId)?.record ?? server.store.room(game.roomId);
      if (!room || room.id === c.roomId || server.visitError(c, room, blockedBy, friends)) return [];
      if (game.players.some(p => c.blocked.has(p.id) || blockedBy.has(p.id))) return [];
      const { id, roomId, speed, phase } = viewFor(game, c.user.id);
      return [{ id, roomId, roomName: room.name, speed, phase }];
    }).sort((a, b) => Number(b.phase === 'lobby') - Number(a.phase === 'lobby') || a.roomName.localeCompare(b.roomName));
  },

  'werewolf.view': (c, { id }) => server.werewolf.view(String(id), c.user.id),

  'werewolf.host': (c, { speed, setup = 'classic', revealRoles, duskMinute, slowDayHours, weekdaysOnly }) => {
    const room = server.currentRoom(c);
    const why = werewolfHostError(server, c, room);
    if (why) err(why);
    if (speed !== 'evening' && speed !== 'slow') err('Choose an evening game or a slow one');
    if (!isWerewolfSetup(setup)) err('Choose a Werewolf setup');
    if (slowDayHours !== undefined && !SLOW_DAY_LENGTHS.includes(slowDayHours)) err('Choose one of the listed day lengths');
    if (isPhalla(setup) && room.shape.capacity < minWerewolfPlayers(setup)) err('Host this setup in a room with more seats.');
    const game = server.werewolf.host({
      roomId: room.record.id, roomName: room.record.name, host: { id: c.user.id, name: c.user.username }, speed, setup,
      ...(isPhalla(setup) ? { seatLimit: room.shape.capacity } : {}),
      revealRoles: revealRoles !== false, duskMinute: Number.isFinite(duskMinute) ? Number(duskMinute) : undefined,
      slowDayHours, weekdaysOnly: weekdaysOnly === true,
    });
    return viewFor(game, c.user.id);
  },

  'werewolf.join': (c, { id, revision }) => werewolfAction(server, c, id, revision, game => {
    if (c.roomId !== game.roomId) err(`Go to ${game.roomName} to join this game`);
    // A game where one player can't see another's messages doesn't work.
    if (game.players.some(p => c.blocked.has(p.id) || server.store.blocked(p.id).includes(c.user.id))) {
      err('There’s a block between you and someone in this game, so you can’t join it');
    }
    server.werewolf.join(game.id, { id: c.user.id, name: c.user.username });
  }),

  'werewolf.leave': (c, { id, revision }) => werewolfAction(server, c, id, revision, game => server.werewolf.leave(game.id, c.user.id)),

  'werewolf.start': (c, { id, revision }) => werewolfAction(server, c, id, revision, game => server.werewolf.start(game.id, c.user.id)),

  'werewolf.vote': (c, { id, revision, target }) => werewolfAction(server, c, id, revision, game => server.werewolf.vote(game.id, c.user.id, String(target))),

  'werewolf.order': (c, { id, revision, target, secondTarget }) => werewolfAction(server, c, id, revision, game => {
    server.werewolf.order(game.id, c.user.id, target === null ? null : String(target), undefined, secondTarget === undefined ? undefined : String(secondTarget));
  }),

  'werewolf.mafia': (c, { id, revision, target }) => werewolfAction(server, c, id, revision, game => {
    server.werewolf.mafiaOrder(game.id, c.user.id, target === null ? null : String(target));
  }),

  'werewolf.bet': (c, { id, revision, target, role }) => werewolfAction(server, c, id, revision, game => {
    server.werewolf.bet(game.id, c.user.id, String(target), role);
  }),

  'werewolf.end': (c, { id, revision }) => werewolfAction(server, c, id, revision, game => server.werewolf.end(game.id, c.user.id)),

  'werewolf.say': (c, { id, channel, text, actionId }) => {
    const game = werewolfGame(server, id);
    if (!limits.chat.take(`chat:${c.user.id}`)) err('You’re chatting very fast — take a breath');
    if (!WEREWOLF_CHANNELS.includes(channel)) err('Choose a channel');
    if (actionId !== undefined && (typeof actionId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(actionId))) err('Invalid message request');
    server.werewolf.say(game.id, { id: c.user.id, name: c.user.username }, channel, filterText(String(text ?? '')).text, undefined, actionId);
    return { ok: true as const };
  },

  'werewolf.messages': (c, { id, channel }) => server.werewolf.messages(werewolfGame(server, id).id, c.user.id, channel),
});
