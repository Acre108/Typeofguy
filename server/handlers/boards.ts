// Reversi, Go and Chess at a table.

import { FURNITURE } from '../../shared/catalogue';
import { boardTableTile } from '../../shared/placement';
import { BOARD_GAMES } from '../../shared/commonRoom';
import type { PlacedItem } from '../../shared/types';
import { chessView, goView } from '../minigames';
import type { BoardGameId, BoardLocation, TableAction } from '../../shared/boardGame';
import { MINIGAME_BY_ID } from '../../shared/minigames';
import type { Game } from '../game';
import { err, type Client, type LiveRoom, type Group } from '../live';

/** A table action for `game`, refused while the table holds another game, or the player has a seat at one. */
function boardAction(server: Game, game: BoardGameId, c: Client, location: BoardLocation, action: unknown) {
  const { room, table } = boardLocation(server, c, location);
  if (!action || typeof action !== 'object') err(`Choose a ${MINIGAME_BY_ID[game].title} action`);
  const { chair, tile } = requireBoardChair(server, room, table, c.user.id);
  const others = BOARD_GAMES.filter(other => other !== game);
  for (const other of others) {
    const match = server.tables(other).get(location);
    if (match && match.phase !== 'finished') err(`This table is playing ${MINIGAME_BY_ID[other].title}`);
  }
  const match = server.tables(game).act(location, c.user, action as TableAction, chair, tile,
    (id, at) => boardOpponentPresent(server, room, table, id, at),
    id => server.clients.get(id)?.user ?? server.store.userById(id), id => others.some(other => server.tables(other).hasSeat(id)));
  if (match && match.phase !== 'finished') for (const other of others) server.tables(other).clearFinished(location);
  return match;
}

function boardLocation(server: Game, c: Client, location: BoardLocation) {
  const room = location.roomId === c.roomId && server.rooms.get(location.roomId);
  const table = room && room.record.layout.items.find(item => item.uid === location.tableId && FURNITURE[item.def]?.table);
  if (!room || !table) return err('That table is unavailable');
  return { room, table };
}

function requireBoardChair(server: Game, room: LiveRoom, table: PlacedItem, userId: string) {
  const chair = server.boardChair(room.occupants.get(userId));
  const tile = chair && boardTableTile(room.shape, room.record.layout, table, chair);
  if (!chair || !tile) return err('Sit next to this table first');
  return { chair, tile };
}

function boardOpponentPresent(server: Game, room: LiveRoom, table: PlacedItem, userId: string, expected: [number, number]) {
  const chair = server.boardChair(room.occupants.get(userId));
  return !!chair && chair.toString() === expected.toString() && !!boardTableTile(room.shape, room.record.layout, table, chair);
}

export const boardsHandlers = (server: Game): Group<'reversi' | 'go' | 'chess'> => ({
  'reversi.resume': c => server.reversi.resumeRoom(c.user.id),

  'reversi.table': (c, { roomId, tableId }) => {
    const location = { roomId, tableId };
    boardLocation(server, c, location);
    return server.reversi.get(location);
  },

  'reversi.action': (c, { roomId, tableId, action }) =>
    boardAction(server, 'reversi', c, { roomId, tableId }, action) as ReturnType<typeof server.reversi.get>,

  'go.resume': c => server.go.resumeRoom(c.user.id),

  'go.table': (c, { roomId, tableId }) => {
    const location = { roomId, tableId };
    boardLocation(server, c, location);
    return goView(server.go.get(location));
  },

  'go.action': (c, { roomId, tableId, action }) =>
    goView(boardAction(server, 'go', c, { roomId, tableId }, action) as ReturnType<typeof server.go.get>),

  'chess.resume': c => server.chess.resumeRoom(c.user.id),

  'chess.table': (c, { roomId, tableId }) => {
    const location = { roomId, tableId };
    boardLocation(server, c, location);
    return chessView(server.chess.get(location));
  },

  'chess.action': (c, { roomId, tableId, action }) =>
    chessView(boardAction(server, 'chess', c, { roomId, tableId }, action) as ReturnType<typeof server.chess.get>),
});
