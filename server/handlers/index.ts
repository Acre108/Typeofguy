// Every player request, by topic. Each file handles one kind of request, acting on the live
// game it's given (server/game.ts); the types make sure no request is left without a handler.
// Minigames without a table (memory.*, chimes.*) live in server/minigames.

import type { Game } from '../game';
import type { Handlers } from '../live';
import type { GameOp } from '../minigames';
import { boardsHandlers } from './boards';
import { creativeHandlers } from './creative';
import { editHandlers } from './edit';
import { locationsHandlers } from './locations';
import { postHandlers } from './post';
import { presenceHandlers } from './presence';
import { quizzesHandlers } from './quizzes';
import { roomsHandlers } from './rooms';
import { settleHandlers } from './settle';
import { shoppingHandlers } from './shopping';
import { snowmanHandlers } from './snowman';
import { socialHandlers } from './social';
import { werewolfHandlers } from './werewolf';

export const requestHandlers = (server: Game): Omit<Handlers, GameOp> => ({
  ...creativeHandlers(server),
  ...roomsHandlers(server),
  ...locationsHandlers(server),
  ...presenceHandlers(server),
  ...snowmanHandlers(server),
  ...settleHandlers(server),
  ...editHandlers(server),
  ...shoppingHandlers(server),
  ...quizzesHandlers(server),
  ...werewolfHandlers(server),
  ...postHandlers(server),
  ...boardsHandlers(server),
  ...socialHandlers(server),
});
