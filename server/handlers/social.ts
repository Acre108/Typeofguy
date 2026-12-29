// Guestbooks, friends, blocking, reports and kicks.

import { filterText } from '../../shared/filter';
import { GUESTBOOK_MAX, KICK_BAN_MINUTES } from '../../shared/protocol';
import { limits } from '../ratelimit';
import type { Game } from '../game';
import { err, type Client, type LiveRoom, type Group } from '../live';

const POST_COLOURS = ['#fff3c4', '#ffd9cf', '#d8efd0', '#d6e8f7', '#e8dcf5', '#fbe0e8'];

function notice(server: Game, c: Client, text: string, tone: 'info' | 'good' | 'warn' = 'info') {
  server.send(c, { t: 'notice', text, tone });
}

function eject(server: Game, room: LiveRoom, target: Client, by: string) {
  server.bans.set(`${server.gateRecord(room.record).id}:${target.user.id}`, Date.now() + KICK_BAN_MINUTES * 60 * 1000);
  server.leaveRoom(target);
  server.send(target, { t: 'kicked', by, roomName: room.record.name });
  server.systemChat(room, `${target.user.username} was asked to leave.`);
}

export const socialHandlers = (server: Game): Group<'guestbook' | 'friends' | 'safety'> => ({
  'guestbook.list': (c, { roomId }) => {
    const room = server.store.room(String(roomId));
    if (!room || !server.supportsRoom(room.id)) return err('That room does not exist');
    const reason = server.visitError(c, room);
    if (reason) err(reason);
    const posts = server.store.posts(room!.id);
    const blockedBy = new Set(server.store.blockedBy(c.user.id));
    return posts.filter((p) => !c.blocked.has(p.authorId) && !blockedBy.has(p.authorId));
  },

  'guestbook.post': (c, { roomId, text, colour }) => {
    const room = server.loadRoom(String(roomId));
    if (!room) err('That room does not exist');
    const reason = server.visitError(c, room!.record);
    if (reason && room!.record.ownerId !== c.user.id) err(reason);
    const raw = String(text ?? '').trim().slice(0, GUESTBOOK_MAX);
    if (raw.length < 2) err('Write a little more first');
    if (!limits.guestbook.take(`gb:${c.user.id}`)) err('You can leave another note in a moment');
    const post = server.store.addPost({
      roomId: room!.record.id, authorId: c.user.id, authorName: c.user.username, text: filterText(raw).text,
      colour: POST_COLOURS.includes(colour) ? colour : POST_COLOURS[0], createdAt: Date.now(),
    });
    server.broadcast(room!, { t: 'guestbook.new', post }, (o) => !o.blocked.has(c.user.id) && !c.blocked.has(o.user.id) && !server.visitError(o, room!.record));
    const owner = room!.record.ownerId ? server.clients.get(room!.record.ownerId) : null;
    if (owner && owner !== c && owner.roomId !== room!.record.id && !c.blocked.has(owner.user.id)) notice(server, owner, `${c.user.username} left a note in your guestbook`);
    if (room!.occupants.size === 0) server.rooms.delete(room!.record.id);
    return post;
  },

  'guestbook.delete': (c, { postId }) => {
    const post = server.store.post(Number(postId));
    if (!post) err('That note has already gone');
    const room = server.store.room(post!.roomId);
    if (post!.authorId !== c.user.id && room?.ownerId !== c.user.id) err('Only the owner or the author can remove a note');
    server.store.deletePost(post!.id);
    const live = server.rooms.get(post!.roomId);
    if (live) server.broadcast(live, { t: 'guestbook.deleted', postId: post!.id, roomId: post!.roomId });
    return { ok: true as const };
  },

  'friends.list': (c) => {
    const ids = server.store.friendIds(c.user.id);
    const names = server.store.usernames([...ids, ...server.store.incoming(c.user.id), ...server.store.outgoing(c.user.id)]);
    const friends = ids.map((id) => {
      const fc = server.clients.get(id);
      const room = fc?.roomId ? server.rooms.get(fc.roomId) : null;
      return { userId: id, username: names[id] ?? '?', online: !!fc, roomId: room?.record.id ?? null, roomName: room?.record.name ?? null };
    }).sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username));
    return {
      friends,
      incoming: server.store.incoming(c.user.id).map((id) => ({ userId: id, username: names[id] ?? '?' })),
      outgoing: server.store.outgoing(c.user.id).map((id) => ({ userId: id, username: names[id] ?? '?' })),
    };
  },

  'friends.request': (c, { username }) => {
    if (!limits.social.take(`social:${c.user.id}`)) err('Slow down a little');
    const target = server.store.userByName(String(username ?? '').trim());
    if (!target) err('Nobody by that name lives here');
    if (target!.id === c.user.id) err('You’re already your own best friend');
    if (server.store.areFriends(c.user.id, target!.id)) return { ok: true as const, message: `You and ${target!.username} are already friends` };
    if (server.store.blocked(target!.id).includes(c.user.id)) return { ok: true as const, message: 'Request sent' };
    const tc = server.clients.get(target!.id);
    if (server.store.hasRequest(target!.id, c.user.id)) {
      server.store.addFriendship(c.user.id, target!.id);
      if (tc) { server.send(tc, { t: 'friends.changed' }); notice(server, tc, `${c.user.username} accepted your friend request`, 'good'); }
      return { ok: true as const, message: `You and ${target!.username} are now friends` };
    }
    server.store.addRequest(c.user.id, target!.id);
    if (tc) { server.send(tc, { t: 'friends.changed' }); notice(server, tc, `${c.user.username} sent you a friend request`); }
    return { ok: true as const, message: 'Request sent' };
  },

  'friends.respond': (c, { userId, accept }) => {
    if (!server.store.hasRequest(String(userId), c.user.id)) err('That request has gone');
    if (accept) server.store.addFriendship(c.user.id, String(userId));
    else server.store.deleteRequest(String(userId), c.user.id);
    const other = server.clients.get(String(userId));
    if (other) {
      server.send(other, { t: 'friends.changed' });
      if (accept) notice(server, other, `${c.user.username} accepted your friend request`, 'good');
    }
    return { ok: true as const };
  },

  'friends.remove': (c, { userId }) => {
    server.store.removeFriendship(c.user.id, String(userId));
    server.store.deleteRequest(c.user.id, String(userId));
    const other = server.clients.get(String(userId));
    if (other) server.send(other, { t: 'friends.changed' });
    return { ok: true as const };
  },

  'safety.block': (c, { userId }) => {
    const id = String(userId);
    if (id === c.user.id) err('You can’t block yourself');
    if (!server.store.userById(id)) err('That player couldn’t be found');
    server.store.block(c.user.id, id);
    server.store.removeFriendship(c.user.id, id);
    server.store.deleteRequest(id, c.user.id);
    c.blocked.add(id);
    // A blocked player is removed from your apartment straight away.
    const target = server.clients.get(id);
    const room = target?.roomId ? server.rooms.get(target.roomId) : null;
    if (room && target && room.record.ownerId === c.user.id) eject(server, room, target, c.user.username);
    if (c.roomId && server.rooms.get(c.roomId)?.record.ownerId === id) {
      const roomId = c.roomId;
      server.leaveRoom(c);
      server.send(c, { t: 'room.closed', roomId, text: 'You’ve left their home.' });
    }
    for (const client of [c, target]) if (client) {
      server.send(client, { t: 'post', unread: server.werewolf.post.unread(client.user.id) });
    }
    return { blocked: [...c.blocked] };
  },

  'safety.unblock': (c, { userId }) => {
    const id = String(userId);
    server.store.unblock(c.user.id, id);
    c.blocked.delete(id);
    for (const client of [c, server.clients.get(id)]) if (client) {
      server.send(client, { t: 'post', unread: server.werewolf.post.unread(client.user.id) });
    }
    return { blocked: [...c.blocked] };
  },

  'safety.report': (c, { userId, reason, messageId, text }) => {
    if (!limits.social.take(`social:${c.user.id}`)) err('Slow down a little');
    const target = server.store.userById(String(userId));
    if (!target) err('That player couldn’t be found');
    server.store.report({
      reporterId: c.user.id, targetId: target!.id, roomId: c.roomId, reason: String(reason ?? 'other').slice(0, 40),
      messageId: messageId ? String(messageId).slice(0, 20) : undefined, text: text ? String(text).slice(0, 300) : undefined,
    });
    console.log(`[report] ${c.user.username} reported ${target!.username}: ${reason}${text ? ` — "${text}"` : ''}`);
    return { ok: true as const };
  },

  'safety.kick': (c, { userId }) => {
    const room = server.ownRoom(c);
    const target = server.clients.get(String(userId));
    if (!target || target.roomId !== room.record.id) err('They’re not here');
    if (target!.user.id === c.user.id) err('You can’t kick yourself out');
    eject(server, room, target!, c.user.username);
    return { ok: true as const };
  },
});
