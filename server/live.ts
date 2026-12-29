// What the running game holds for each connected player and loaded room, and the shape of a
// request handler. Shared by server/game.ts and server/handlers.

import type { WebSocket } from 'ws';
import type { Op, Requests } from '../shared/protocol';
import { RoomPets } from './pets';
import type { Occupant, RoomRecord, RoomShape } from '../shared/types';
import type { UserRow } from './store';

export class GameError extends Error {}
export const err = (msg: string): never => { throw new GameError(msg); };

export interface Client {
  ws: WebSocket;
  user: UserRow;
  roomId: string | null;
  blocked: Set<string>;
  corridorLinks?: string;
  /** Out on a balcony over the Court: the people last sent, so a change goes out once. */
  courtPeople?: string;
  locationDraft?: LiveRoom;
}

export interface LiveOccupant {
  userId: string;
  from: [number, number];
  path: [number, number][];
  start: number;
  facing: number;
  state: Occupant['state'];
  sit?: { y: number; facing: number };
}

export interface LiveRoom {
  pets: RoomPets;
  record: RoomRecord;
  shape: RoomShape;
  occupants: Map<string, LiveOccupant>;
}

export type Handler<O extends Op> = (c: Client, p: Requests[O][0]) => Requests[O][1] | Promise<Requests[O][1]>;

/** A handler for every request. */
export type Handlers = { [O in Op]: Handler<O> };
/** The handlers for every request that starts with one of these words, such as 'pet' for 'pet.place'. */
export type Group<P extends string> = { [O in Extract<Op, `${P}.${string}`>]: Handler<O> };
