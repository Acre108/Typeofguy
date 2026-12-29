// Live game state: connected players, loaded rooms, presence, movement, chat,
// editing and the social features. Every request is validated here.

import type { WebSocket } from 'ws';
import { ART_DISPLAY, type ArtRevision } from '../shared/creative';
import { FURNITURE } from '../shared/catalogue';
import { findPath, positionAlong, reachableFloor } from '../shared/pathfinding';
import { blockedTiles, boardTableTile, cells, checkFloor, checkWall, seatAt } from '../shared/placement';
import { WALK_SPEED, type RoomSnapshot, type ServerEvent } from '../shared/protocol';
import { RoomPets } from './pets';
import { doorFor, doorFrame, doorways, PUBLIC_ADDRESS, PUBLIC_LAYOUTS, SHAPES, COURT_ID } from '../shared/rooms';
import { groundAt, NO_GROUND, weatherAt, weatherMix, weatherSlotAt, type GroundState, type WeatherOptions } from '../shared/weather';
import { SNOWMAN, type SnowmanState } from '../shared/snowman';
import { avatarShapeForTraits } from '../shared/quizCombinations';
import { SETTLEMENT, SETTLEMENTS, type SettlementDef } from '../shared/settlements';
import { houseOfShape, PLOT_GARDENS, shapeForSide } from '../shared/houses';
import { houseAt, placeMap } from '../shared/placeMaps';
import { arrivalDoor, LINK_LABEL, PANEL, type Link } from '../shared/links';
import { CORRIDOR_SHAPE_ID, corridorAddress, corridorIdFor, corridorLayout } from '../shared/corridor';
import { BOARD_GAMES, COMMON_ROOM_SHAPE_ID, commonRoomIdFor, commonRoomLayout, commonRoomShape, gameTableFurniture, LOCAL_SLOTS } from '../shared/commonRoom';
import { ANNEX_KINDS, annexIdFor, annexOf, balconyHome, balconyIdFor, balconyLayout, balconyShape, windowsSeenFrom, type AnnexKind, type SeenWindow } from '../shared/balcony';
import { BACKDROPS, BALCONY_DRESSING_REACH, BAY_WIDTH, floorOf, floorsIn, freeAddress, hasFlats, overlooksCourt, placeBackdrop, sameAddress, STARTER_PLACE, type Address, type BackdropId, type CourtFigure, type CourtView, type NeighbourBalcony } from '../shared/backdrops';
import type { ChatMessage, Occupant, PlacedItem, RoomLayout, RoomRecord, RoomShape } from '../shared/types';
import { releaseQuiz, seedPlaySeen, settleRewards, stripKeepsakes, sweepQuizzes, type LostKeepsakes } from './activities';
import { ChatLogs } from './chatLog';
import { BoardGameError, chessTables, GAME_HANDLERS, GAME_OPS, goTables, releasePlayer, reversiTables, sweepSessions, type BoardTables, type GameOp, type Player } from './minigames';
import type { BoardGameId, RoomBoards, TableMatch } from '../shared/boardGame';
import { MINIGAME_BY_ID } from '../shared/minigames';
import { addItem, toProfile, giveBack, buyBack } from './economy';
import { limits } from './ratelimit';
import type { Store, UserRow } from './store';
import { defaultLocationFolder, readLocationLayout } from './locationLayouts';
import { WerewolfHall } from './werewolf';
import { werewolfMailFromEnv, type WerewolfMail } from './werewolfMail';
import { PostError } from './post';
import { channelsFor, WerewolfError, type WerewolfGame } from '../shared/werewolf';
import { ROOFTOP_ID } from '../shared/rooftop';
import { balconyAt, balconyCentre, CITY_PLACES, dressingCentre, mapBuilding, onBlockMap, sharedSpot } from '../shared/blockMap';
import { requestHandlers } from './handlers';
import { type Client, type LiveRoom, err, type Handler, GameError, type LiveOccupant, type Handlers } from './live';

export class Game {
  clients = new Map<string, Client>();
  rooms = new Map<string, LiveRoom>();
  /** `${roomId}:${userId}` → time a kick expires. */
  bans = new Map<string, number>();
  msgSeq = 0;
  /** Each location's recent chat, sent with the room on arrival (server/chatLog.ts). */
  readonly chatLogs = new ChatLogs();
  /** Hooks run once a second with the live (occupied) rooms. Weather uses it; pets can too. */
  readonly onTick: ((now: number, rooms: Map<string, LiveRoom>) => void)[] = [];
  private ticker: ReturnType<typeof setInterval>;
  reversi: ReturnType<typeof reversiTables>;
  go: ReturnType<typeof goTables>;
  chess: ReturnType<typeof chessTables>;
  /** Werewolf games and the post (server/werewolf.ts). */
  readonly werewolf: WerewolfHall;
  readonly werewolfMail: WerewolfMail;
  private weatherSince = 0;
  private nextStrike = 0;
  /** The project file is already committed. Retry its SQLite copy while the server is up. */
  pendingLocationSaves = new Map<string, RoomRecord>();
  /** One snowman per outdoor room while the snow lasts (shared/snowman.ts). Not saved. */
  snowmen = new Map<string, SnowmanState>();
  lastRoll = new Map<string, number>();
  private groundCache = { at: 0, ground: NO_GROUND as GroundState };
  /** The settled snow and so on right now (replayed from the forecast, cached for 15 s).
   *  Tests replace it to make it snow. */
  groundNow = (now: number): GroundState => {
    if (now - this.groundCache.at > 15_000) this.groundCache = { at: now, ground: groundAt(now, this.weather) };
    return this.groundCache.ground;
  };

  constructor(readonly store: Store, readonly weather: WeatherOptions = { seed: 'pebble-court' },
    readonly locationFolder = defaultLocationFolder) {
    const changed = (game: BoardGameId) => (roomId: string, winner?: UserRow) => {
      const event = `${game}.changed` as const;
      if (winner) {
        const player = this.clients.get(winner.id);
        if (player) {
          this.send(player, { t: 'profile', profile: toProfile(winner) });
          this.send(player, { t: 'notice', text: `You earned the ${FURNITURE[MINIGAME_BY_ID[game].prize]?.name ?? MINIGAME_BY_ID[game].title} for your first win!`, tone: 'good' });
        }
      }
      const room = this.rooms.get(roomId);
      if (room) {
        this.broadcast(room, { t: event, roomId });
        this.pushBoards(room);
      }
    };
    this.reversi = reversiTables(store, changed('reversi'));
    this.go = goTables(store, changed('go'));
    this.chess = chessTables(store, changed('chess'));
    this.onTick.push(now => { for (const game of BOARD_GAMES) this[game].sweep(now); });
    this.werewolfMail = werewolfMailFromEnv(store);
    this.werewolf = new WerewolfHall(store, {
      changed: game => this.werewolfChanged(game),
      message: (game, channel) => {
        for (const c of this.werewolfAudience(game)) if (channelsFor(game, c.user.id).read.includes(channel)) {
          this.send(c, { t: 'werewolf.message', id: game.id, channel });
        }
      },
      posted: ids => {
        for (const id of ids) {
          const c = this.clients.get(id);
          if (c) this.send(c, { t: 'post', unread: this.werewolf.post.unread(id), arrived: 1 });
        }
      },
      queueMail: (ids, now) => this.werewolfMail.enqueue(ids, now),
      rewarded: (user, reward) => {
        const c = this.clients.get(user.id);
        if (!c) return;
        this.send(c, { t: 'profile', profile: toProfile(user) });
        this.send(c, { t: 'reward', reward });
      },
      user: id => this.clients.get(id)?.user ?? this.store.userById(id),
      presentIn: roomId => new Set([...(this.rooms.get(roomId)?.occupants.keys() ?? [])].filter(id => this.clients.has(id))),
    });
    this.onTick.push(now => this.werewolf.tick(now));
    this.onTick.push(now => { void this.werewolfMail.flush(now).catch(error => console.error('[Werewolf mail queue]', error)); });
    for (const [id, layout] of Object.entries(PUBLIC_LAYOUTS)) this.ensurePublicRoom(id, layout);
    for (const s of SETTLEMENTS) this.ensureCommonRoom(s);
    this.assignAddresses();
    this.onTick.push((now) => this.weatherTick(now));
    this.onTick.push((now) => sweepSessions(now)); // release minigames whose player went quiet
    this.onTick.push(sweepQuizzes);
    this.onTick.push((now) => this.snowmanTick(now));
    this.onTick.push(() => {
      for (const [id, record] of this.pendingLocationSaves) {
        try {
          this.store.saveRoom(this.rooms.get(id)?.record ?? record);
          this.pendingLocationSaves.delete(id);
        } catch {
          // The project file still holds the published layout. Try again on the next tick.
        }
      }
    });
    this.onTick.push(() => {
      const homeAt = this.corridorHomes();
      for (const c of this.clients.values()) {
        const room = c.roomId ? this.rooms.get(c.roomId) : undefined;
        if (room?.record.kind !== 'corridor') continue;
        const links = this.linksFor(c, room, homeAt);
        const key = JSON.stringify(links);
        if (c.corridorLinks === key) continue;
        c.corridorLinks = key;
        this.send(c, { t: 'room.links', roomId: room.record.id, links });
      }
    });
    // Out on a balcony over the Court, you see who's down there as they come and go.
    this.onTick.push(() => {
      let people: CourtFigure[] | null = null;
      for (const c of this.clients.values()) {
        const room = c.roomId ? this.rooms.get(c.roomId) : undefined;
        if (!room || !this.overCourt(room.record)) continue;
        people ??= this.courtPeople();
        const seen = people.filter((p) => !c.blocked.has(p.id));
        const key = JSON.stringify(seen);
        if (c.courtPeople === key) continue;
        c.courtPeople = key;
        this.send(c, { t: 'court.people', roomId: room.record.id, people: seen });
      }
    });
    this.onTick.push((now, rooms) => {
      for (const r of rooms.values()) if (r.occupants.size) r.pets.update(r.shape, r.record.layout, now, false, motion =>
        this.broadcast(r, { t: motion.path.length ? 'pet.move' : 'pet.idle', roomId: r.record.id, motion }));
    });
    this.ticker = setInterval(() => {
      const now = Date.now();
      for (const fn of this.onTick) {
        try { fn(now, this.rooms); } catch (e) { console.error('[tick]', e); }
      }
    }, 1000);
    this.ticker.unref?.();
    let chatSwept = 0;
    this.onTick.push((now) => { if (now - chatSwept >= 60_000) { chatSwept = now; this.chatLogs.sweep(now); } });
  }

  stop() { clearInterval(this.ticker); }

  /** Every place's Common Room, the social space its residents share (shared/commonRoom.ts). */
  private ensureCommonRoom(place: SettlementDef) {
    const id = commonRoomIdFor(place.id);
    const saved = this.store.room(id);
    const designed = readLocationLayout(this.locationFolder, id, commonRoomShape);
    if (saved) {
      if (designed === null) return;
      if (designed) {
        this.store.saveRoom({ ...saved, layout: { ...designed, pets: saved.layout.pets } });
        return;
      }
      const retired = new Set(['cr-brass-lantern-6-3', 'cr-reversi-board-6-3', 'cr-go-board-6-6', 'cr-stump-table-6-3', 'cr-stump-table-6-6']);
      const items = saved.layout.items.filter(item => !retired.has(item.uid));
      let changed = items.length !== saved.layout.items.length;
      saved.layout.items = items;
      for (const item of gameTableFurniture()) {
        if (saved.layout.items.some(existing => existing.uid === item.uid)) continue;
        if (!checkFloor(commonRoomShape, saved.layout, item).ok) continue;
        saved.layout.items.push(item);
        changed = true;
      }
      // Rooms made before each place had its own touches trade the shared pieces for the
      // place's, once, and take its floor and walls if they still had the shared ones.
      const fresh = commonRoomLayout(place);
      const freshUids = new Set([...fresh.items, ...fresh.wallItems].map(item => item.uid));
      const stale = new Set(LOCAL_SLOTS.filter(uid => !freshUids.has(uid)
        && [...saved.layout.items, ...saved.layout.wallItems].some(item => item.uid === uid)));
      if (stale.size) {
        saved.layout.items = saved.layout.items.filter(item => !stale.has(item.uid));
        saved.layout.wallItems = saved.layout.wallItems.filter(item => !stale.has(item.uid));
        for (const item of fresh.items) {
          if (saved.layout.items.some(existing => existing.uid === item.uid)) continue;
          if (checkFloor(commonRoomShape, saved.layout, item).ok) saved.layout.items.push(item);
        }
        for (const item of fresh.wallItems) {
          if (saved.layout.wallItems.some(existing => existing.uid === item.uid)) continue;
          if (checkWall(commonRoomShape, saved.layout, item).ok) saved.layout.wallItems.push(item);
        }
        if (saved.layout.floor === 'oak-planks') saved.layout.floor = fresh.floor;
        if (saved.layout.wall === 'buttermilk-plaster') saved.layout.wall = fresh.wall;
        changed = true;
      }
      if (changed) this.store.saveRoom(saved);
      return;
    }
    this.store.saveRoom({
      id, kind: 'public', ownerId: null, ownerName: 'Everyone', name: `${place.name} Common Room`,
      shape: COMMON_ROOM_SHAPE_ID, access: 'open', layout: designed ?? commonRoomLayout(place), createdAt: Date.now(),
      address: { place: place.id, building: 0, bay: 0 },
    });
  }

  private ensurePublicRoom(id: string, layout: () => RoomRecord['layout']) {
    // Nobody owns a shared place, so its layout and address come from the code each start:
    // a redesign reaches every server.
    const was = this.store.room(id);
    const override = readLocationLayout(this.locationFolder, id, SHAPES[id]);
    const designed = override === null ? was?.layout ?? layout() : override ?? layout();
    if (was) {
      const fresh = { ...was, layout: { ...designed, pets: was.layout.pets }, ...(PUBLIC_ADDRESS[id] ? { address: PUBLIC_ADDRESS[id] } : {}) };
      if (JSON.stringify(fresh) !== JSON.stringify(was)) this.store.saveRoom(fresh);
      return;
    }
    this.store.saveRoom({
      id, kind: 'public', ownerId: null, ownerName: 'Everyone', name: SHAPES[id].name,
      shape: id, access: 'open', layout: designed, createdAt: Date.now(),
      ...(PUBLIC_ADDRESS[id] ? { address: PUBLIC_ADDRESS[id] } : {}),
    });
  }

  // ------------------------------------------------------------ weather
  private broadcastAll(ev: ServerEvent) {
    const json = JSON.stringify(ev);
    for (const c of this.clients.values()) if (c.ws.readyState === c.ws.OPEN) c.ws.send(json);
  }

  private weatherTick(now: number) {
    const w = weatherSlotAt(now, this.weather);
    if (w.since !== this.weatherSince) {
      const first = this.weatherSince === 0;
      this.weatherSince = w.since;
      if (!first) this.broadcastAll({ t: 'weather', weather: weatherAt(now, this.weather) });
    }
    // Lightning every 15–50 s while a storm is properly under way. Everyone hears the
    // thunder (muffled indoors); only outdoor rooms show the flash.
    const storm = weatherMix(w, now).storm ?? 0;
    if (storm < 0.5) { this.nextStrike = 0; return; }
    if (!this.nextStrike) this.nextStrike = now + 8000 + Math.random() * 20000;
    if (now >= this.nextStrike) {
      this.nextStrike = now + 15000 + Math.random() * 35000;
      this.broadcastAll({ t: 'weather.strike', at: now, distance: 0.2 + Math.random() * 0.8 });
    }
  }

  // ------------------------------------------------------------ connections
  connect(ws: WebSocket, user: UserRow) {
    const old = this.clients.get(user.id);
    if (old) {
      this.leaveRoom(old, true);
      releasePlayer(user.id);
      releaseQuiz(user.id);
      old.ws.close(4000, 'Signed in elsewhere');
    }
    const c: Client = { ws, user, roomId: null, blocked: new Set(this.store.blocked(user.id)) };
    // Make sure the player has every reward their results earn, including ones added since they
    // last played, and nothing from a result they no longer hold.
    const data = structuredClone(user.data);
    const { reward, lost } = settleRewards(data);
    const lostAny = lost.items.length + lost.garments.length + lost.finishes.length > 0;
    const earnedAny = [reward.items, reward.materials, reward.garments, reward.finishes, reward.bonusItems].some(list => list?.length);
    // Windows the player bought when they were furniture are bought back.
    const boughtBack = buyBack(data);
    try {
      if (seedPlaySeen(data) || earnedAny || lostAny || boughtBack) this.saveQuizRewards(c, data, lost);
    } catch (error) {
      console.error('Could not save quiz rewards at sign-in', error);
      ws.close(1011, 'Could not save player data');
      return;
    }
    this.clients.set(user.id, c);
    this.send(c, { t: 'welcome', profile: toProfile(user), blocked: [...c.blocked], serverTime: Date.now() });
    const unread = this.werewolf.post.unread(user.id);
    this.send(c, { t: 'post', unread });
    if (unread) this.send(c, { t: 'notice', text: unread === 1 ? 'A letter is waiting for you. Open your post from the envelope.' : `${unread} letters are waiting for you. Open your post from the envelope.`, tone: 'info' });
    if (boughtBack) this.send(c, { t: 'notice', text: `Windows are part of the building now. The ones you had were bought back for ${boughtBack} pebbles.`, tone: 'good' });

    ws.on('message', async (raw) => {
      let id = 0;
      try {
        const msg = JSON.parse(String(raw));
        id = Number(msg.id) || 0;
        if (this.clients.get(user.id) !== c) err('Signed in elsewhere');
        if (!limits.any.take(`any:${user.id}`)) err('Slow down a little');
        const op = String(msg.op);
        // Own properties only, so names like "constructor" can't reach inherited functions.
        if (!Object.hasOwn(this.handlers, op)) err('Unknown request');
        const handler = (this.handlers as Record<string, Handler<any>>)[op];
        const data = await handler(c, msg.p ?? {});
        ws.send(JSON.stringify({ t: 'res', id, ok: true, data }));
      } catch (e) {
        const expected = e instanceof GameError || e instanceof BoardGameError || e instanceof WerewolfError || e instanceof PostError;
        if (!expected) console.error('[game]', e);
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ t: 'res', id, ok: false, error: expected ? e.message : 'Something went wrong' }));
      }
    });
    ws.on('close', () => {
      if (this.clients.get(user.id) !== c) return;
      releasePlayer(user.id); // games in progress are abandoned, unpaid
      releaseQuiz(user.id);
      this.leaveRoom(c, true);
      this.clients.delete(user.id);
    });
  }

  send(c: Client, ev: ServerEvent) {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(ev));
  }

  broadcast(room: LiveRoom, ev: ServerEvent, filter?: (c: Client) => boolean) {
    const json = JSON.stringify(ev);
    for (const uid of room.occupants.keys()) {
      const c = this.clients.get(uid);
      if (c && (!filter || filter(c)) && c.ws.readyState === c.ws.OPEN) c.ws.send(json);
    }
  }

  /** Each minigame request goes to its game's module, acting for the connected player. */
  private minigameHandlers(): { [O in GameOp]: Handler<O> } {
    const out: Record<string, Handler<any>> = {};
    for (const op of GAME_OPS) {
      out[op] = (c, params) => {
        const player: Player = {
          userId: c.user.id,
          data: c.user.data,
          save: (data = c.user.data) => {
            this.store.saveUserData(c.user.id, data);
            c.user.data = data;
            this.send(c, { t: 'profile', profile: toProfile(c.user) });
          },
        };
        try { return (GAME_HANDLERS[op] as (p: Player, params: unknown) => unknown)(player, params); }
        catch (e) { return err((e as Error).message); }
      };
    }
    return out as { [O in GameOp]: Handler<O> };
  }

  saveUser(c: Client, pushProfile = true) {
    this.store.saveUserData(c.user.id, c.user.data);
    if (pushProfile) this.send(c, { t: 'profile', profile: toProfile(c.user) });
  }

  // ------------------------------------------------------------ rooms
  loadRoom(id: string): LiveRoom | null {
    if (!this.supportsRoom(id)) return null;
    let room = this.rooms.get(id);
    if (room) return room;
    const record = this.pendingLocationSaves.get(id) ?? this.store.room(id) ?? this.newAnnex(id) ?? this.newCorridor(id);
    if (!record) return null;
    this.settleAddress(record);
    this.settleGarden(record);
    const shape = SHAPES[record.shape];
    if (!shape) return null;
    this.fitLayout(record, shape);
    if (record.kind === 'apartment' && record.ownerId && this.store.creative.brass(record.ownerId)) record.layout.standBrass = true;
    this.retireBalcony(record);
    room = { record, shape, occupants: new Map(), pets: new RoomPets() };
    room.pets.update(shape, record.layout, Date.now(), true, () => {});
    this.rooms.set(id, room);
    return room;
  }

  supportsRoom(id: string): boolean {
    const annex = annexOf(id);
    if (!annex) return true;
    const home = this.rooms.get(annex.home)?.record ?? this.store.room(annex.home);
    return !!home && home.kind === 'apartment' && !!this.annexShape(home, annex.kind);
  }

  // ------------------------------------------------------------ addresses
  // Every home has a place on its street (shared/backdrops.ts), which its balcony looks out
  // from. No two homes in a place share one; moving house gives a new one.

  /** Give homes saved before addresses existed theirs, oldest first, so long-standing
   *  residents get the low numbers. */
  private assignAddresses() {
    const homes = this.store.allRooms().filter((r) => r.kind === 'apartment' && !r.address)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    if (!homes.length) return;
    const places = this.store.settlementsOf(homes.flatMap((h) => (h.ownerId ? [h.ownerId] : [])));
    const taken = new Map<string, Address[]>();
    for (const home of homes) {
      const place = (home.ownerId && places[home.ownerId]) || STARTER_PLACE;
      let list = taken.get(place);
      if (!list) taken.set(place, list = this.store.addressesIn(place).map((t) => t.address));
      home.address = freeAddress(place, list);
      home.shape = shapeForSide(home.shape, home.address.side);
      list.push(home.address);
      this.store.saveRoom(home);
    }
  }

  /** The lowest free address in a place, ignoring the home `except` (which is leaving it). */
  nextAddress(place: string, except?: string): Address {
    return freeAddress(place, this.store.addressesIn(place).filter((t) => t.id !== except).map((t) => t.address));
  }

  /** Make sure a home has its address, and a balcony its home's. Live records are updated
   *  in place, so a later save of the room keeps it. */
  private settleAddress(record: RoomRecord) {
    if (record.kind === 'apartment' && !record.address) {
      const place = (record.ownerId && this.store.settlementsOf([record.ownerId])[record.ownerId]) || STARTER_PLACE;
      record.address = this.nextAddress(place, record.id);
      record.shape = shapeForSide(record.shape, record.address.side);
      this.store.saveRoom(record);
    } else if (record.kind === 'apartment' && record.shape !== shapeForSide(record.shape, record.address?.side)) {
      // A flat faces the side of the block its address is on.
      record.shape = shapeForSide(record.shape, record.address?.side);
      this.store.saveRoom(record);
    } else if (annexOf(record.id)) {
      const homeId = annexOf(record.id)!.home;
      const home = homeId ? this.rooms.get(homeId)?.record ?? this.store.room(homeId) : null;
      if (!home) return;
      this.settleAddress(home);
      if (!sameAddress(home.address, record.address)) {
        record.address = home.address;
        this.store.saveRoom(record);
      }
    }
  }

  /** Make a saved room fit its shape as it is now. Rooms change: doors and windows get built,
   *  houses are redesigned, partitions move. Every piece is placed again in order, parents
   *  before what stands on them, with the same rules as placing it by hand. Whatever no
   *  longer fits goes back to the owner's inventory, with anything standing on it. Pieces no
   *  longer sold, such as windows placed when they were furniture, are bought back
   *  (economy.ts: giveBack). A shared room has no owner, so its pieces just go. */
  private fitLayout(record: RoomRecord, shape: RoomShape) {
    const extra = this.balconyWindows(record.id);
    const { items, wallItems } = record.layout;
    const placed: RoomLayout = { ...record.layout, items: [], wallItems: [] };
    const moved: { def: string }[] = [];
    // Floor pieces: a piece goes in once what it stands on has, or goes if that went.
    let pending = [...items];
    while (pending.length) {
      const next: PlacedItem[] = [];
      for (const it of pending) {
        if (it.parent && !placed.items.some((p) => p.uid === it.parent)) {
          if (pending.some((p) => p.uid === it.parent)) next.push(it);
          else moved.push(it);
          continue;
        }
        if (checkFloor(shape, placed, it).ok) placed.items.push(it);
        else moved.push(it);
      }
      if (next.length === pending.length) { moved.push(...next); break; }
      pending = next;
    }
    for (const it of wallItems) {
      if (checkWall(shape, placed, it, undefined, extra).ok) placed.wallItems.push(it);
      else moved.push(it);
    }
    if (!moved.length) return;
    record.layout = placed;
    const owner = record.ownerId ? this.clients.get(record.ownerId) : undefined;
    const row = owner || !record.ownerId ? null : this.store.userById(record.ownerId);
    const data = structuredClone(owner?.user.data ?? row?.data);
    if (!data || !record.ownerId) { this.store.saveRoom(record); return; }
    const pebbles = moved.reduce((sum, it) => sum + giveBack(data, it.def), 0);
    this.store.saveUserWithRoom(record.ownerId, data, record);
    if (!owner) return;
    owner.user.data = data;
    this.send(owner, { t: 'profile', profile: toProfile(owner.user) });
    const back = moved.length - moved.filter((it) => FURNITURE[it.def]?.boughtBack !== undefined).length;
    if (back) this.send(owner, { t: 'notice', text: `Your home has changed: ${back === 1 ? 'a piece that no longer fits is' : `${back} pieces that no longer fit are`} back in your inventory.`, tone: 'info' });
    if (pebbles) this.send(owner, { t: 'notice', text: `Windows are part of the building now. Yours were bought back for ${pebbles} pebbles.`, tone: 'good' });
  }

  /** A city building's corridor, made the first time anyone needs it. Only places whose homes
   *  are flats have them. Nobody owns it. */
  private newCorridor(id: string): RoomRecord | null {
    const at = corridorAddress(id);
    if (!at || !hasFlats(at.place) || !floorsIn(at.place).includes(at.floor)) return null;
    const street = Object.hasOwn(SETTLEMENT, at.place) ? SETTLEMENT[at.place].name : 'Pebble Court';
    const record: RoomRecord = {
      id, kind: 'corridor', ownerId: null, ownerName: 'Residents', name: `${street}, No. ${at.building + 1} · Floor ${at.floor}`,
      shape: CORRIDOR_SHAPE_ID, access: 'open', layout: corridorLayout(), createdAt: Date.now(),
      address: { place: at.place, building: at.building, bay: 0, floor: at.floor },
    };
    this.store.saveRoom(record);
    return record;
  }

  /** Share address and room reads for one corridor refresh. Access is still checked per visitor. */
  private corridorHomes() {
    const places = new Map<string, Map<string, string>>();
    const homes = new Map<string, RoomRecord | null>();
    const key = (a: Address) => `${a.building}:${floorOf(a)}:${a.side ?? 'street'}:${a.bay}`;
    return (address: Address): RoomRecord | null => {
      let index = places.get(address.place);
      if (!index) {
        index = new Map();
        for (const { id, address: homeAddress } of this.store.addressesIn(address.place)) {
          const slot = key(homeAddress);
          if (!index.has(slot)) index.set(slot, id);
        }
        places.set(address.place, index);
      }
      const id = index.get(key(address));
      if (!id) return null;
      if (!homes.has(id)) homes.set(id, this.rooms.get(id)?.record ?? this.store.room(id));
      return homes.get(id) ?? null;
    };
  }

  /** May this player go into a home? The same rules as accessError, short of loading it. */
  private homeOpenTo(c: Client, r: RoomRecord): boolean {
    return this.visitError(c, r) === null;
  }

  /** Every home has a balcony, made the first time anyone steps out onto it. */
  private newAnnex(id: string): RoomRecord | null {
    const annex = annexOf(id);
    const home = annex ? this.rooms.get(annex.home)?.record ?? this.store.room(annex.home) : null;
    if (!annex || !home || home.kind !== 'apartment' || !home.ownerId) return null;
    const shape = this.annexShape(home, annex.kind);
    if (!shape) return null;
    const name = annex.kind === 'balcony' ? 'balcony' : annex.kind === 'upstairs' ? 'upstairs' : shape.name.toLowerCase();
    const record: RoomRecord = {
      id, kind: annex.kind, ownerId: home.ownerId, ownerName: home.ownerName, name: `${home.ownerName}'s ${name}`,
      shape: shape.id, access: home.access, createdAt: Date.now(), ...(home.address ? { address: home.address } : {}),
      // What's indoors upstairs takes the home's floor and walls; outdoors starts bare.
      layout: annex.kind === 'upstairs' ? { floor: home.layout.floor, wall: home.layout.wall, items: [], wallItems: [] } : balconyLayout(),
    };
    this.store.saveRoom(record);
    return record;
  }

  /** A garden made before its place was mapped, or before its house moved, takes the shape of its
   *  plot. Anything that no longer fits goes back to its owner (fitLayout). */
  private settleGarden(record: RoomRecord) {
    const annex = annexOf(record.id);
    if (annex?.kind !== 'garden') return;
    const home = this.rooms.get(annex.home)?.record ?? this.store.room(annex.home);
    const shape = home && this.annexShape(home, 'garden');
    if (!shape || shape.id === record.shape) return;
    record.shape = shape.id;
    this.store.saveRoom(record);
  }

  /** The shape of a home's balcony, garden or upstairs, or null if it has none: a house has a
   *  garden and an upstairs, a flat a balcony, a terraced house a balcony off its upstairs. */
  annexShape(home: RoomRecord, kind: AnnexKind): RoomShape | null {
    const house = houseOfShape(home.shape);
    if (kind === 'garden') {
      // On a place's map, a garden fills its house's plot (shared/placeMaps.ts).
      const map = house?.garden && home.address ? placeMap(home.address.place) : null;
      const plot = map ? houseAt(map, home.address!) : null;
      return plot ? PLOT_GARDENS[plot.size] : house?.garden ?? null;
    }
    if (kind === 'upstairs') return house?.upstairs?.shape ?? null;
    // Every home has a balcony but the houses that gave theirs up for a garden (and the starter studio has one without a door).
    if (!house) return balconyShape;
    return [house.shape, house.back?.shape, house.upstairs?.shape].some((s) => s && doorFor(s, 'balcony')) ? balconyShape : null;
  }

  /** Cottages and farmhouses gave up their balconies for a garden: anything left on one goes
   *  back to the owner's inventory, once. */
  private retireBalcony(home: RoomRecord) {
    if (home.kind !== 'apartment' || !home.ownerId || this.annexShape(home, 'balcony')) return;
    const id = balconyIdFor(home.id);
    const balcony = this.rooms.get(id)?.record ?? this.store.room(id);
    if (!balcony || !(balcony.layout.items.length + balcony.layout.wallItems.length)) return;
    const owner = this.clients.get(home.ownerId);
    const data = structuredClone(owner?.user.data ?? this.store.userById(home.ownerId)?.data);
    if (!data) return;
    for (const it of [...balcony.layout.items, ...balcony.layout.wallItems]) giveBack(data, it.def);
    balcony.layout = balconyLayout();
    this.store.saveUserWithRoom(home.ownerId, data, balcony);
    if (!owner) return;
    owner.user.data = data;
    this.send(owner, { t: 'profile', profile: toProfile(owner.user) });
    this.send(owner, { t: 'notice', text: 'Your home has a garden now. What was on your balcony is back in your inventory.', tone: 'info' });
  }

  // ------------------------------------------------------------ werewolf

  /** Who hears that a game changed: its players wherever they are, and everyone in its room. */
  private werewolfAudience(game: WerewolfGame): Client[] {
    const ids = new Set(game.players.map(p => p.id));
    for (const id of this.rooms.get(game.roomId)?.occupants.keys() ?? []) ids.add(id);
    return [...ids].map(id => this.clients.get(id)).filter((c): c is Client => !!c);
  }

  private werewolfChanged(game: WerewolfGame) {
    for (const c of this.werewolfAudience(game)) this.send(c, { t: 'werewolf.changed', id: game.id, roomId: game.roomId, revision: game.revision });
  }

  currentRoom(c: Client): LiveRoom {
    const room = c.roomId ? this.rooms.get(c.roomId) : null;
    if (!room) err('Step into a room first');
    return room!;
  }

  ownRoom(c: Client): LiveRoom {
    const room = this.currentRoom(c);
    if (room.record.ownerId !== c.user.id) err('Only the owner can decorate');
    return room;
  }

  locationEditor(c: Client) {
    return c.user.username.toLowerCase() === 'acre';
  }

  moderator(c: Client) {
    return (process.env.CREATIVE_MODERATORS ?? '').split(',').map(id => id.trim()).includes(c.user.id);
  }

  publishableArt(owner: string, ref: ArtRevision | undefined, def?: string) {
    const art = ref && typeof ref.id === 'string' ? this.store.creative.design(owner, ref.id) : undefined;
    if (!art || art.revision !== ref?.revision || (def && ART_DISPLAY[art.kind] !== def)) return err('Choose a saved design that fits this display');
    if (this.store.creative.removed(owner, art)) return err('A moderator removed this design, so it can’t go on display');
    return art;
  }

  private accessError(c: Client, room: LiveRoom): string | null {
    const reason = this.visitError(c, room.record);
    if (reason) return reason;
    if (room.record.ownerId !== c.user.id && !room.occupants.has(c.user.id) && room.occupants.size >= room.shape.capacity) return 'That room is full';
    return null;
  }

  visitError(c: Client, record: RoomRecord, blockedBy?: Set<string>, friends?: Set<string>): string | null {
    const r = this.gateRecord(record);
    if (r.ownerId === c.user.id) return null;
    if (r.ownerId && (c.blocked.has(r.ownerId) || (blockedBy ? blockedBy.has(r.ownerId) : this.store.blocked(r.ownerId).includes(c.user.id)))) {
      return 'You can’t visit this home';
    }
    // Being asked to leave a home or its balcony keeps you out of both for a while.
    const ban = this.bans.get(`${r.id}:${c.user.id}`) ?? 0;
    if (ban > Date.now()) return 'You were asked to leave. Try again a bit later.';
    if (r.access === 'locked') return `${r.ownerName}’s home is locked`;
    if (r.access === 'friends' && (!r.ownerId || !(friends ? friends.has(r.ownerId) : this.store.areFriends(r.ownerId, c.user.id)))) return `${r.ownerName}’s home is friends only`;
    return null;
  }

  occupantView(room: LiveRoom, o: LiveOccupant): Occupant {
    const u = this.clients.get(o.userId)?.user;
    const now = Date.now();
    const pos = positionAlong(o.from, o.path, WALK_SPEED, now - o.start);
    return {
      userId: o.userId, name: u?.username ?? '?', avatar: u!.data.avatar,
      avatarShape: avatarShapeForTraits(u?.data.traits),
      x: pos.done ? pos.tile[0] : o.from[0], z: pos.done ? pos.tile[1] : o.from[1],
      path: pos.done ? [] : o.path, pathStart: o.start, facing: o.facing, state: o.state, sitY: o.sit?.y,
      traits: u && (u.data.traitsPublic ?? true) ? u.data.traits ?? {} : {},
    };
  }

  tileNow(o: LiveOccupant): [number, number] {
    const pos = positionAlong(o.from, o.path, WALK_SPEED, Date.now() - o.start);
    return pos.done ? pos.tile : pos.next!;
  }

  boardChair(o: LiveOccupant | undefined, settled = true) {
    if (o?.state !== 'sit' || !o.sit) return null;
    if (settled && !positionAlong(o.from, o.path, WALK_SPEED, Date.now() - o.start).done) return null;
    return o.path.at(-1) ?? o.from;
  }

  /** Any game's tables, typed for what they share. */
  tables(game: BoardGameId) {
    return this[game] as unknown as BoardTables<TableMatch<unknown>, { kind: string; id: string; revision: number }>;
  }

  boardMatches(roomId: string) {
    return BOARD_GAMES.flatMap(game => this.tables(game).inRoom(roomId).map(match => ({ game, match })));
  }

  private roomBoards(room: LiveRoom): RoomBoards {
    const boards = new Map<string, RoomBoards[number]>();
    for (const { game, match } of this.boardMatches(room.record.id)) {
      if (!room.record.layout.items.some(item => item.uid === match.tableId)) continue;
      if (match.phase === 'finished' && (boards.has(match.tableId) || !match.seats.some(seat =>
        this.boardChair(room.occupants.get(seat.id), false)?.toString() === seat.chair.toString()))) continue;
      boards.set(match.tableId, {
        game, tableId: match.tableId, board: match.board as RoomBoards[number]['board'], tile: match.tile, phase: match.phase,
        chairs: match.seats.map(seat => seat.chair),
      });
    }
    return [...boards.values()];
  }

  private pushBoards(room: LiveRoom) {
    this.broadcast(room, { t: 'boardGames', roomId: room.record.id, boards: this.roomBoards(room) });
  }

  departBoardGames(room: LiveRoom, userId: string, disconnected: boolean) {
    const matches = this.boardMatches(room.record.id).filter(({ match }) => match.seats.some(seat => seat.id === userId));
    for (const { game, match } of matches) this.tables(game).depart(match, userId, disconnected);
    if (matches.length) this.pushBoards(room);
  }

  /** Tiles nobody can walk onto: furniture, plus the room's snowman. */
  blocked(room: LiveRoom): Set<string> {
    const tiles = blockedTiles(room.shape, room.record.layout);
    const s = this.snowmen.get(room.record.id);
    if (s) tiles.add(`${s.x},${s.z}`);
    return tiles;
  }

  // ------------------------------------------------------------ snowmen
  /** Once the settled snow thaws, snowmen melt away over SNOWMAN.meltSeconds. Rooms see
   *  each step of the melt, and the snowman's end. */
  private snowmanTick(now: number) {
    if (!this.snowmen.size) return;
    const thawing = this.groundNow(now).snow < SNOWMAN.meltBelow;
    for (const [roomId, s] of this.snowmen) {
      const before = s.melt;
      s.melt = thawing ? Math.min(1, s.melt + 1 / SNOWMAN.meltSeconds) : Math.max(0, s.melt - 0.5 / SNOWMAN.meltSeconds);
      const live = this.rooms.get(roomId);
      if (s.melt >= 1) {
        this.snowmen.delete(roomId);
        if (live) {
          this.broadcast(live, { t: 'snowman', roomId, snowman: null });
          this.systemChat(live, 'The snowman has melted away.');
        }
      } else if (live && Math.floor(before * 20) !== Math.floor(s.melt * 20)) {
        this.broadcast(live, { t: 'snowman', roomId, snowman: s });
      }
    }
  }

  leaveRoom(c: Client, disconnected = false) {
    c.locationDraft = undefined;
    if (!c.roomId) return;
    const room = this.rooms.get(c.roomId);
    c.roomId = null;
    if (!room) return;
    room.occupants.delete(c.user.id);
    this.departBoardGames(room, c.user.id, disconnected);
    this.broadcast(room, { t: 'presence.leave', userId: c.user.id });
    if (room.occupants.size === 0) this.rooms.delete(room.record.id);
  }

  enter(c: Client, roomId: string): RoomSnapshot {
    const room = this.loadRoom(roomId);
    if (!room) err('That room does not exist');
    const blockedReason = this.accessError(c, room!);
    if (blockedReason) err(blockedReason);
    const cameFrom = c.roomId;
    if (c.roomId !== roomId) this.leaveRoom(c);
    const r = room!;
    // You come in through the door that leads back where you came from, or the front door.
    const links = this.linksFor(c, r);
    c.corridorLinks = r.record.kind === 'corridor' ? JSON.stringify(links) : undefined;
    const door = arrivalDoor(links, cameFrom, r.shape.door);
    const occ: LiveOccupant = { userId: c.user.id, from: [door.x, door.z], path: [], start: Date.now(), facing: 0, state: 'stand' };
    // Step one tile in from the door so arrivals don't stack in the doorway.
    const f = doorFrame(r.shape, door);
    const inward: [number, number] = [door.x + f.nx, door.z + f.nz];
    const blocked = this.blocked(r);
    const reserved = new Set<string>();
    for (const other of r.occupants.values()) {
      if (other.userId === c.user.id) continue;
      const position = positionAlong(other.from, other.path, WALK_SPEED, Date.now() - other.start);
      reserved.add(position.tile.join(','));
      if (position.next) reserved.add(position.next.join(','));
      reserved.add((other.path.at(-1) ?? other.from).join(','));
    }
    let step = reserved.has(inward.join(',')) ? null : findPath(r.shape, blocked, occ.from, inward);
    if (!step?.length) {
      const free = [...reachableFloor(r.shape, blocked, occ.from)].find(([tile]) => tile !== occ.from.join(',') && !reserved.has(tile));
      if (free) step = findPath(r.shape, blocked, occ.from, free[1]);
    }
    if (step) occ.path = step;
    r.occupants.set(c.user.id, occ);
    c.roomId = r.record.id;
    for (const { game, match } of this.boardMatches(roomId)) {
      if (match.phase === 'playing') {
        const tile = match.seats.find(seat => seat.id === c.user.id)?.chair;
        if (!tile) continue;
        this.tables(game).sweep(Date.now());
        if (this.tables(game).get(match)?.phase !== 'playing') continue;
        const seat = seatAt(r.record.layout, ...tile);
        const table = r.record.layout.items.find(item => item.uid === match.tableId);
        if (!seat || !table || !boardTableTile(r.shape, r.record.layout, table, tile)) {
          this.tables(game).depart(match, c.user.id, false);
          continue;
        }
        Object.assign(occ, { from: tile, path: [], state: 'sit', facing: seat.facing, sit: { y: seat.y, facing: seat.facing } });
        this.tables(game).arrive(match, c.user.id);
      }
    }
    this.broadcast(r, { t: 'presence.join', occupant: this.occupantView(r, occ) }, (o) => o !== c);
    const visible = [...r.occupants.values()].map((o) => this.occupantView(r, o));
    const overCourt = this.overCourt(r.record);
    const court = overCourt ? this.courtView() : undefined;
    if (court) {
      court.people = court.people.filter((p) => !c.blocked.has(p.id));
      c.courtPeople = JSON.stringify(court.people);
    }
    return { room: r.record, pets: [...r.pets.motions.values()], occupants: visible, you: c.user.id, serverTime: Date.now(), weather: weatherAt(Date.now(), this.weather), snowman: this.snowmen.get(r.record.id) ?? null, windows: this.balconyWindows(r.record.id), links, werewolf: this.werewolf.inRoom(r.record.id)?.id ?? null,
      boardGames: this.roomBoards(r),
      chat: this.chatFor(c, r.record.id),
      ...this.neighbourBalconies(c, r, overCourt),
      ...(court ? { court } : {}) };
  }

  /** Does this room look down into the Court: a back flat's balcony in one of its wings, or the
   *  Roof Terrace on top of its south wing? */
  private overCourt(record: RoomRecord): boolean {
    return record.id === ROOFTOP_ID || (annexOf(record.id)?.kind === 'balcony' && overlooksCourt(record.address));
  }

  /** The lived-in neighbours a room sees, each as its owner has set it out (none yet if they
   *  haven't). A balcony nobody lives on isn't sent, so it gets seeded dressing; nor is your own,
   *  which is the room itself, nor anyone's you've blocked or who's blocked you.
   *  - On the city's block map (Pebble Court and Port Schelling): the balconies near enough to
   *    show their pieces (`BALCONY_DRESSING_REACH`), in either place, by their building on the map;
   *    and from the Court or over it, every one round the Court.
   *  - In a place drawn from a row: a balcony's or garden's neighbours along its row, on the same
   *    side and floor, near enough. Mapped places aren't done yet. */
  private neighbourBalconies(c: Client, r: LiveRoom, overCourt: boolean): { neighbours?: NeighbourBalcony[] } {
    const from = r.record, annex = annexOf(from.id), here = from.address;
    if (!here) return {};
    let blockedBy: Set<string> | undefined;
    const out: NeighbourBalcony[] = [];
    const lived = (test: (address: Address) => boolean, kind: 'balcony' | 'garden', places = [here.place], building = (a: Address) => a.building) => {
      for (const place of places) for (const { id, address, ownerId } of this.store.addressesIn(place)) {
        if (sameAddress(address, here) || id === annex?.home || !test(address)) continue;
        if (ownerId && ownerId !== c.user.id && (c.blocked.has(ownerId) || (blockedBy ??= new Set(this.store.blockedBy(c.user.id))).has(ownerId))) continue;
        const roomId = annexIdFor(id, kind);
        const room = this.rooms.get(roomId)?.record ?? this.store.room(roomId);
        out.push({ building: building(address), side: address.side ?? 'street', bay: address.bay, floor: floorOf(address), items: room?.layout.items.slice(0, 40) ?? [] });
      }
      return { neighbours: out };
    };
    const spot = annex?.kind === 'balcony' ? balconyAt(here) : sharedSpot(from.id);
    if (spot) {
      const court = overCourt || !!(r.shape.backdrop && BACKDROPS[r.shape.backdrop as BackdropId]?.enclosed);
      const [cx, cz] = dressingCentre(spot, r.shape.width);
      return lived((address) => {
        const at = balconyAt(address);
        if (!at) return false;
        const [bx, bz] = balconyCentre(at, balconyShape.width, balconyShape.depth);
        return (court && overlooksCourt(address)) || Math.hypot(bx - cx, bz - cz) <= BALCONY_DRESSING_REACH + 2;
      }, 'balcony', [...CITY_PLACES], (a) => mapBuilding(a)!); // one city: either place, by its building on the map
    }
    if ((annex?.kind !== 'balcony' && annex?.kind !== 'garden') || onBlockMap(here) || placeMap(here.place)) return {};
    // Along the row, a bay at a time: side streets only add to the gap, so this never leaves out
    // one the renderer would draw near enough.
    const bays = placeBackdrop(here.place).baysPerBuilding, along = (a: Address) => a.building * bays + a.bay;
    return lived((address) => (address.side ?? 'street') === (here.side ?? 'street') && floorOf(address) === floorOf(here)
      && Math.abs(along(address) - along(here)) * BAY_WIDTH <= BALCONY_DRESSING_REACH + BAY_WIDTH, annex.kind);
  }

  /** The Court as a balcony above it sees it: its pieces, and who's in it. */
  private courtView(): CourtView | undefined {
    const court = this.rooms.get(COURT_ID)?.record ?? this.store.room(COURT_ID);
    if (!court) return undefined;
    return { items: court.layout.items, people: this.courtPeople() };
  }

  /** Who's in the Court now: the tile each stands on (or is stepping onto), facing which way. */
  private courtPeople(): CourtFigure[] {
    const room = this.rooms.get(COURT_ID);
    if (!room) return [];
    const out: CourtFigure[] = [];
    for (const o of room.occupants.values()) {
      const u = this.clients.get(o.userId)?.user;
      if (!u) continue;
      const [x, z] = this.tileNow(o);
      out.push({ id: o.userId, avatar: u.data.avatar, shape: avatarShapeForTraits(u.data.traits), x, z, facing: o.facing,
        ...(o.state === 'sit' && o.sit ? { sitY: o.sit.y } : {}) });
    }
    return out;
  }

  /** Where this room's doors lead, for this player (shared/links.ts). */
  linksFor(c: Client, r: LiveRoom, homeAt?: ReturnType<Game['corridorHomes']>): Link[] {
    const out: Link[] = [];
    const home = r.record.kind === 'apartment' ? r.record.id : annexOf(r.record.id)?.home ?? null;
    for (const door of doorways(r.shape)) {
      const kind = door.to ?? (r.record.kind === 'apartment' ? 'out' : null);
      if (!kind) continue;
      const link = (to: string, label = LINK_LABEL[kind], locked = false) => out.push({ door, to, kind, label, ...(locked ? { locked } : {}) });
      if (kind === 'out' || kind === 'lift') link(PANEL, door.threshold ? 'Leave street' : LINK_LABEL[kind]);
      else if ((kind === 'building' || kind === 'street') && door.target) {
        const target = SHAPES[door.target];
        if (target) link(target.id, kind === 'building' ? target.name : `Back to ${target.name}`);
      }
      else if ((kind === 'upstairs' || kind === 'downstairs') && door.target && SHAPES[door.target]) link(door.target);
      else if (kind === 'balcony' && home) link(balconyIdFor(home));
      else if ((kind === 'garden' || kind === 'upstairs') && home) link(annexIdFor(home, kind));
      else if (kind === 'downstairs' && home) link(home);
      else if (kind === 'home' && home) link(this.balconyDoorRoom(r.record, home));
      else if (kind === 'corridor' && r.record.address) link(corridorIdFor(r.record.address));
      else if (kind === 'flat' && door.flat && r.record.address) {
        // A corridor's door opens into whoever lives in that bay, on their terms. An empty
        // flat's door stays shut.
        const at = r.record.address;
        homeAt ??= this.corridorHomes();
        const flat = homeAt({ place: at.place, building: at.building, bay: door.flat.bay, floor: floorOf(at), side: door.flat.side });
        if (flat) link(flat.id, flat.name, !this.homeOpenTo(c, flat));
      }
    }
    return out;
  }

  /** Back in from a balcony or garden: into the room whose door it is (a terraced house's
   *  balcony is off its upstairs). */
  private balconyDoorRoom(record: RoomRecord, home: string): string {
    if (annexOf(record.id)?.kind !== 'balcony') return home;
    const homeRec = this.rooms.get(home)?.record ?? this.store.room(home);
    const up = homeRec && houseOfShape(homeRec.shape)?.upstairs?.shape;
    return up && doorFor(up, 'balcony') && !doorFor(SHAPES[homeRec.shape], 'balcony') ? annexIdFor(home, 'upstairs') : home;
  }

  /** A balcony's view of its home's windows, in the wall behind it: those of the floor its
   *  door is on. Empty for other rooms. */
  balconyWindows(roomId: string): SeenWindow[] {
    const homeId = balconyHome(roomId);
    const home = homeId ? this.rooms.get(homeId)?.record ?? this.store.room(homeId) : null;
    if (!home || !SHAPES[home.shape]) return [];
    const up = houseOfShape(home.shape)?.upstairs?.shape;
    return windowsSeenFrom(up && !doorFor(SHAPES[home.shape], 'balcony') ? up : SHAPES[home.shape]);
  }

  saveLayout(room: LiveRoom, persisted = false) {
    if (!persisted) this.store.saveRoom(room.record);
    room.pets.update(room.shape, room.record.layout, Date.now(), true, () => {});
    this.broadcast(room, { t: 'room.layout', roomId: room.record.id, layout: room.record.layout, pets: [...room.pets.motions.values()] });
    // Anyone sitting on furniture that moved stands up.
    for (const o of room.occupants.values()) {
      if (o.state !== 'sit') continue;
      const [x, z] = this.tileNow(o);
      if (!seatAt(room.record.layout, x, z)) {
        o.state = 'stand'; o.sit = undefined;
        this.broadcast(room, { t: 'avatar.emote', userId: o.userId, kind: 'stand' });
      }
    }
    for (const { game, match } of this.boardMatches(room.record.id)) {
      if (match.phase === 'finished') continue;
      const table = room.record.layout.items.find(item => item.uid === match.tableId);
      if (table && cells(FURNITURE[table.def], table.x, table.z, table.rot).some(tile => tile.toString() === match.tile.toString())
        && match.seats.every(({ chair }) => seatAt(room.record.layout, ...chair) && boardTableTile(room.shape, room.record.layout, table, chair))) continue;
      for (const seat of match.seats) this.tables(game).depart(match, seat.id, false);
    }
    this.pushBoards(room);
  }

  /** Commit the result, rewards, returned decorations and affected rooms together. */
  saveQuizRewards(c: Client, data: Client['user']['data'], lost: LostKeepsakes) {
    const rooms: RoomRecord[] = [];
    if (lost.items.length || lost.finishes.length) {
      for (const id of [data.apartmentId, ...ANNEX_KINDS.map(kind => annexIdFor(data.apartmentId, kind))]) {
        const record = this.rooms.get(id)?.record ?? this.store.room(id);
        if (!record) continue;
        const layout = structuredClone(record.layout);
        const { returned, changed } = stripKeepsakes(layout, lost);
        if (!changed) continue;
        for (const def of returned) addItem(data, def);
        rooms.push({ ...record, layout });
      }
    }
    if (rooms.length) this.store.saveHomeChange(c.user.id, data, rooms, []);
    else this.store.saveUserData(c.user.id, data);
    c.user.data = data;
    for (const record of rooms) {
      const live = this.rooms.get(record.id);
      if (!live) continue;
      live.record = record;
      this.saveLayout(live, true);
    }
  }

  /** The record whose rules decide who may come in: a balcony follows its home's. */
  gateRecord(record: RoomRecord): RoomRecord {
    const home = annexOf(record.id)?.home;
    if (!home) return record;
    return this.rooms.get(home)?.record ?? this.store.room(home) ?? record;
  }

  /** The room's chat log as this player may see it: nothing from anyone blocked either way. */
  private chatFor(c: Client, roomId: string): ChatMessage[] {
    let blockedBy: Set<string> | undefined;
    return this.chatLogs.recent(roomId, Date.now(), (id) => c.blocked.has(id) || (blockedBy ??= new Set(this.store.blockedBy(c.user.id))).has(id));
  }

  systemChat(room: LiveRoom, text: string) {
    const message: ChatMessage = { id: `s${++this.msgSeq}`, userId: '', name: '', text, ts: Date.now(), system: true };
    this.chatLogs.add(room.record.id, message);
    this.broadcast(room, { t: 'chat', message });
  }

  // ------------------------------------------------------------ handlers
  handlers: Handlers = { ...requestHandlers(this), ...this.minigameHandlers() };

}
