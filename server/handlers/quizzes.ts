// Trivia, personality quizzes and the Play menu's "new" marks.

import { avatarShapeForTraits } from '../../shared/quizCombinations';
import { answerQuiz, markPlaySeen, playerQuizResults, previewPersona, quizList, startQuiz, submitPersona } from '../activities';
import { toProfile } from '../economy';
import type { Game } from '../game';
import { err, type Client, type Group } from '../live';

function broadcastTraits(server: Game, c: Client) {
  const room = c.roomId ? server.rooms.get(c.roomId) : null;
  if (!room) return;
  const traits = (c.user.data.traitsPublic ?? true) ? c.user.data.traits ?? {} : {};
  server.broadcast(room, { t: 'avatar.traits', userId: c.user.id, traits, avatarShape: avatarShapeForTraits(c.user.data.traits) });
}

export const quizzesHandlers = (server: Game): Group<'quiz' | 'persona' | 'play'> => ({
  'quiz.list': () => quizList(),

  'quiz.results': (c) => playerQuizResults(server.store, c.user.id),

  'quiz.start': (c, { quizId }) => {
    try { return startQuiz(c.user.id, String(quizId)); } catch (e) { return err((e as Error).message); }
  },

  'quiz.answer': (c, { sessionId, index, choice }) => {
    let res;
    try { res = answerQuiz(c.user.data, c.user.id, String(sessionId), Number(index), Number(choice)); }
    catch (e) { return err((e as Error).message); }
    if (res.done) server.saveUser(c);
    return res;
  },

  'persona.preview': (c, { quizId, answers, month, day }) => {
    try { return previewPersona(c.user.data, String(quizId), Array.isArray(answers) ? answers : undefined, month, day); }
    catch (e) { return err((e as Error).message); }
  },

  'persona.submit': (c, { quizId, answers, month, day, expected }) => {
    const lookBefore = JSON.stringify(c.user.data.avatar);
    const data = structuredClone(c.user.data);
    let res;
    const inputs = [String(quizId), Array.isArray(answers) ? answers : undefined, month, day, Date.now()] as const;
    try {
      if (expected !== undefined && JSON.stringify(previewPersona(c.user.data, ...inputs)) !== expected) {
        return err('Your keepsakes have changed. Preview your result again first.');
      }
      res = submitPersona(data, ...inputs);
    }
    catch (e) { return err((e as Error).message); }
    server.saveQuizRewards(c, data, res.lost);
    server.send(c, { t: 'profile', profile: toProfile(c.user) });
    broadcastTraits(server, c);
    const room = c.roomId ? server.rooms.get(c.roomId) : null;
    if (room && JSON.stringify(c.user.data.avatar) !== lookBefore) {
      server.broadcast(room, { t: 'avatar.look', userId: c.user.id, avatar: c.user.data.avatar });
    }
    return res;
  },

  'play.seen': (c, { ids }) => {
    try { markPlaySeen(c.user.data, ids); } catch (e) { return err((e as Error).message); }
    server.saveUser(c);
    return { ok: true as const };
  },

  'persona.visibility': (c, p) => {
    c.user.data.traitsPublic = !!p.public;
    server.saveUser(c);
    broadcastTraits(server, c);
    return toProfile(c.user);
  },
});
