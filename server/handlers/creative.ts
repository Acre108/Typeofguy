// The work stand and Pixel Paint: cards, Kudos, drawings and their moderation.

import { randomUUID } from 'node:crypto';
import { ART_DISPLAY, validPixels, workUrl, type PixelArt } from '../../shared/creative';
import { filterText } from '../../shared/filter';
import type { RoomRecord } from '../../shared/types';
import { addItem, toProfile } from '../economy';
import { limits } from '../ratelimit';
import type { Game } from '../game';
import { err, type Client, type LiveRoom, type Group } from '../live';

function creativeRoom(server: Game, c: Client, id: string, ownerOnly = false) {
  const room = server.currentRoom(c);
  if (room.record.id !== id || !room.record.ownerId) return err('Visit the home first');
  const owner = room.record.ownerId;
  if (ownerOnly && owner !== c.user.id) return err('Only the resident can change this');
  const reason = server.visitError(c, room.record);
  if (reason || c.blocked.has(owner)) return err(reason ?? 'This home is unavailable');
  return { room, owner };
}

function workRoom(server: Game, c: Client, id: string, ownerOnly = false) {
  const view = creativeRoom(server, c, id, ownerOnly);
  if (view.room.record.kind !== 'apartment') return err('The work stand is in the main home');
  return view;
}

function readStand(server: Game, c: Client, room: LiveRoom, owner: string) {
  return server.store.creative.stand(c.user.id, owner, room.record.ownerName, server.moderator(c));
}

function workChanged(server: Game, room: LiveRoom) {
  server.broadcast(room, { t: 'work.changed', roomId: room.record.id });
}

function creativeWrite(server: Game, c: Client) {
  if (!limits.edit.take(`creative:${c.user.id}`)) err('Slow down');
}

function reportCreative(server: Game, c: Client, room: LiveRoom, owner: string, reason: string, revision: string, evidence: unknown) {
  if (c.user.id === owner) return err('This is your own work');
  if (!limits.social.take(`creative-report:${c.user.id}`)) return err('Try again in a moment');
  server.store.report({ reporterId: c.user.id, targetId: owner, roomId: room.record.id,
    reason, messageId: revision, text: JSON.stringify(evidence) });
  return { ok: true as const };
}

/** Delete a design (no `removed`), or take down a moderated revision of it (`removed`), clearing it from every display. */
function clearArt(server: Game, owner: string, id: string, removed?: PixelArt) {
  const matches = (art: { id: string; revision: string }) => art.id === id && (!removed || art.revision === removed.revision);
  const changed: RoomRecord[] = [];
  server.store.creative.transaction(() => {
    if (!removed) server.store.creative.deleteDesign(owner, id);
    else server.store.creative.removeRevision(owner, removed);
    const featured = server.store.creative.cards(owner).find(card => card.id === 'art');
    if (featured?.id === 'art' && matches(featured.art)) server.store.creative.setCard(owner, 'art', null);
    for (const record of server.store.allRooms()) {
      if (record.ownerId !== owner) continue;
      const displays = [...record.layout.items, ...record.layout.wallItems].filter(item => item.art && matches(item.art));
      if (!displays.length) continue;
      for (const item of displays) delete item.art;
      server.store.saveRoom(record);
      changed.push(record);
    }
  });
  for (const record of changed) {
    const live = server.rooms.get(record.id);
    if (live) {
      live.record.layout = record.layout;
      server.saveLayout(live, true);
    }
  }
  const home = server.store.userById(owner)?.data.apartmentId;
  const liveHome = home && server.rooms.get(home);
  if (liveHome) workChanged(server, liveHome);
}

export const creativeHandlers = (server: Game): Group<'work' | 'paint'> => ({
  'work.read': (c, { roomId }) => {
    const { room, owner } = workRoom(server, c, roomId);
    return readStand(server, c, room, owner);
  },

  'work.kudos': c => server.store.creative.allowance(c.user.id),

  'work.link': (c, { roomId, provider, input, caption }) => {
    const { room, owner } = workRoom(server, c, roomId, true);
    creativeWrite(server, c);
    if (provider !== 'twitter' && provider !== 'substack') return err('Choose a supported site');
    if (input === '') server.store.creative.setCard(owner, provider, null);
    else {
      if (server.store.creative.suspended(owner)) return err('Posting at this stand is suspended');
      const url = workUrl(provider, input);
      if (!url || typeof caption !== 'string' || caption.length > 160) return err('Enter a supported profile or publication and a short caption');
      server.store.creative.setCard(owner, provider, { id: provider, revision: randomUUID(), url, caption: filterText(caption.trim()).text });
    }
    workChanged(server, room);
    return readStand(server, c, room, owner);
  },

  'work.feature': (c, { roomId, id, revision }) => {
    const { room, owner } = workRoom(server, c, roomId, true);
    creativeWrite(server, c);
    if (id === null) server.store.creative.setCard(owner, 'art', null);
    else {
      if (server.store.creative.suspended(owner)) return err('Posting at this stand is suspended');
      const art = server.publishableArt(owner, { id, revision: revision ?? '' });
      server.store.creative.setCard(owner, 'art', { id: 'art', revision: randomUUID(), art });
    }
    workChanged(server, room);
    return readStand(server, c, room, owner);
  },

  'work.give': (c, { roomId, card, revision, requestId }) => {
    const { room, owner } = workRoom(server, c, roomId);
    creativeWrite(server, c);
    if (typeof requestId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(requestId)) return err('Invalid gift request');
    const problem = server.store.creative.give(c.user.id, owner, card, revision, requestId);
    if (problem) return err(problem);
    const maker = server.clients.get(owner);
    if (maker?.roomId === room.record.id) server.send(maker, { t: 'work.changed', roomId });
    return readStand(server, c, room, owner);
  },

  'work.redeem': (c, { roomId }) => {
    const { room, owner } = workRoom(server, c, roomId, true);
    creativeWrite(server, c);
    if (!server.store.creative.redeem(owner)) return err('You need more earned Kudos');
    if (!room.record.layout.standBrass) {
      room.record.layout.standBrass = true;
      server.saveLayout(room);
    }
    return readStand(server, c, room, owner);
  },

  'work.report': (c, { roomId, card, revision }) => {
    const { room, owner } = workRoom(server, c, roomId);
    const evidence = server.store.creative.cards(owner).find(entry => entry.id === card && entry.revision === revision);
    if (!evidence) return err('That card has changed');
    return reportCreative(server, c, room, owner, 'work-card', revision, evidence);
  },

  'work.moderate': (c, { roomId, card, revision, suspend }) => {
    if (!server.moderator(c)) return err('Moderator access required');
    const { room, owner } = workRoom(server, c, roomId);
    const entry = server.store.creative.cards(owner).find(entry => entry.id === card && entry.revision === revision);
    if (!entry) return err('That card has changed');
    if (suspend === true) server.store.creative.transaction(() => server.store.creative.suspend(owner));
    else if (entry.id === 'art') clearArt(server, owner, entry.art.id, entry.art);
    else server.store.creative.setCard(owner, card, null);
    workChanged(server, room);
    return readStand(server, c, room, owner);
  },

  'paint.list': c => server.store.creative.designs(c.user.id),

  'paint.canModerate': c => server.moderator(c),

  'paint.save': (c, { id, expected, kind, title, pixels }) => {
    creativeWrite(server, c);
    if (!validPixels(kind, pixels) || typeof title !== 'string' || title.length > 48
      || (id !== undefined && typeof id !== 'string')) return err('Invalid drawing');
    const art = server.store.creative.saveDesign(c.user.id, {
      version: 1, kind, title: filterText(title.trim()).text || (kind === 'picture' ? 'Picture' : 'Pattern'), pixels,
    }, id, expected);
    return art ?? err(id ? 'This draft changed elsewhere. Save as a copy to keep these edits.' : 'Your design library is full');
  },

  'paint.delete': (c, { id, revision }) => {
    creativeWrite(server, c);
    const art = typeof id === 'string' ? server.store.creative.design(c.user.id, id) : undefined;
    if (!art || art.revision !== revision) return err('That design has changed');
    clearArt(server, c.user.id, id);
    return { ok: true };
  },

  'paint.supplies': c => {
    if (!c.user.data.paintSupplies) {
      const data = structuredClone(c.user.data);
      data.paintSupplies = true;
      for (const def of Object.values(ART_DISPLAY)) addItem(data, def);
      server.store.saveUserData(c.user.id, data);
      c.user.data = data;
      server.send(c, { t: 'profile', profile: toProfile(c.user) });
    }
    return toProfile(c.user);
  },

  'paint.display': (c, { roomId, uid, id, revision }) => {
    creativeWrite(server, c);
    const { room, owner } = creativeRoom(server, c, roomId, true);
    const item = [...room.record.layout.items, ...room.record.layout.wallItems].find(item => item.uid === uid);
    if (!item || !Object.values<string>(ART_DISPLAY).includes(item.def)) return err('Place a Pixel Frame or Pixel Rug first');
    if (id === null) delete item.art;
    else {
      item.art = server.publishableArt(owner, { id, revision: revision ?? '' }, item.def);
    }
    server.saveLayout(room);
    return { ok: true };
  },

  'paint.report': (c, { roomId, uid, revision }) => {
    const { room, owner } = creativeRoom(server, c, roomId);
    const art = [...room.record.layout.items, ...room.record.layout.wallItems].find(item => item.uid === uid)?.art;
    if (!art || art.revision !== revision) return err('That display has changed');
    return reportCreative(server, c, room, owner, 'pixel-display', revision, art);
  },

  'paint.moderate': (c, { roomId, uid, revision }) => {
    if (!server.moderator(c)) return err('Moderator access required');
    const { room, owner } = creativeRoom(server, c, roomId);
    const art = [...room.record.layout.items, ...room.record.layout.wallItems].find(item => item.uid === uid)?.art;
    if (!art || art.revision !== revision) return err('That display has changed');
    clearArt(server, owner, art.id, art);
    return { ok: true };
  },
});
