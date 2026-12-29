// The card at the top left: which room this is, its weather, and the ways on from here.

import type { DoorTo } from '../../../../shared/types';
import { app } from '../../app';
import { sfx } from '../../audio';
import { areaAt, COURT_ID } from '../../../../shared/rooms';
import { ROOFTOP_ID } from '../../../../shared/rooftop';
import { VILLAGE_STREETS } from '../../../../shared/village';
import { VILLAGE_INTERIOR_IDS } from '../../../../shared/villageInteriors';
import { annexOf } from '../../../../shared/balcony';
import { useLink, walkThrough } from '../doorway';
import type { Link } from '../../../../shared/links';
import { forecastLine, WEATHER_LABEL, type WeatherKind } from '../../../../shared/weather';
import { SEASON_LABEL } from '../../../../shared/seasons';
import { net } from '../../net';
import { state } from '../../state';
import { btn, h, icon, toast } from '../dom';
import { SNOWMAN, snowmanDone } from '../../../../shared/snowman';
import { openShop } from '../panels';
import { SHOP_BY_ROOM } from '../../../../shared/shops';
import { seatedBoardTables } from '../../games/boardTable';
import { openTableGames } from '../../games/registry';
import { werewolfStage } from '../../games/werewolfStage';
import { openRoomSettings } from './roomSettings';
import { openSnowmanWardrobe } from './snowmanWardrobe';

const WEATHER_ICON = {
  clear: 'sun', cloudy: 'cloud', breezy: 'wind', drizzle: 'drizzle', rain: 'rain', storm: 'storm', fog: 'fog', snow: 'snow',
} as const satisfies Record<WeatherKind, string>;

export function buildRoomCard(overlay: HTMLElement) {
  const roomName = h('div', { class: 'room-name' });
  const roomOwner = h('div', { class: 'room-owner' });
  const access = h('span', { class: 'chip' });
  const weatherChip = h('span', { class: 'chip weather-chip' });
  const settingsBtn = btn(icon('gear', 18), () => openRoomSettings(), 'icon-btn ghost small', { 'aria-label': 'Room settings', title: 'Room settings' });
  // Where this room leads: a button for each way on (shared/links.ts), or the Court up to
  // the roof and back. A corridor's flat doors are left to their doors.
  const LINK_ICON: Partial<Record<DoorTo, Parameters<typeof icon>[0]>> = { balcony: 'tree', garden: 'tree', home: 'home', upstairs: 'star', downstairs: 'home', lift: 'map', corridor: 'home', out: 'map' };
  const linkTargets = (): { id: string; link?: Link; label: string; icon: Parameters<typeof icon>[0] }[] => {
    const r = state.room;
    if (!r) return [];
    const order: DoorTo[] = ['street', 'balcony', 'garden', 'home', 'upstairs', 'downstairs', 'lift', 'corridor', 'out'];
    const links = order.map((k) => state.links.find((l) => l.kind === k)).filter((l): l is Link => !!l);
    if (links.length) return links.slice(0, 3).map((link) => ({ id: link.to, link, label: link.label, icon: LINK_ICON[link.kind] ?? 'home' }));
    if (r.id === COURT_ID) return [{ id: ROOFTOP_ID, label: 'Up to the roof', icon: 'star' }];
    if (r.id === ROOFTOP_ID) return [{ id: COURT_ID, label: 'Down to the Court', icon: 'tree' }];
    return [];
  };
  const linkBtn = h('span', { class: 'row tight wrap room-links' });
  let nearbyBuilding: Link | undefined;
  const buildingBtn = h('button', { class: 'chip-btn small room-link', type: 'button', hidden: true, onclick: () => {
    if (nearbyBuilding) void useLink(nearbyBuilding);
  } });
  const shopBtn = h('button', { class: 'chip-btn small room-link', type: 'button', hidden: true, onclick: () => openShop() },
    icon('bag', 14), h('span', null, 'Shop'));
  const refreshBuilding = () => {
    const tile = app.world.avatarTile(state.you);
    let distance = 3;
    const trip = state.shopTrip;
    const destination = trip?.shop.street === state.room?.id
      ? state.links.find(link => link.to === trip?.shop.roomId && link.door?.facade) : undefined;
    nearbyBuilding = destination;
    app.world.setShopWaypoint(destination?.door ? [destination.door.x, destination.door.z] : undefined);
    if (!destination && tile) for (const link of state.links) {
      if (!link.door?.facade) continue;
      const steps = Math.abs(tile[0] - link.door.x) + Math.abs(tile[1] - link.door.z);
      if (steps >= distance) continue;
      distance = steps;
      nearbyBuilding = link;
    }
    buildingBtn.hidden = !nearbyBuilding;
    if (nearbyBuilding) {
      const label = `Enter ${nearbyBuilding.label}`;
      if (buildingBtn.textContent !== label) buildingBtn.textContent = label;
    }
  };
  state.on('shopTrip', trip => {
    refreshBuilding();
    if (trip && state.room?.id === trip.shop.street && !buildingBtn.hidden) buildingBtn.focus();
  });
  // The snowman button: build one once the snow has settled outdoors, help roll it, then dress it.
  const snowBtn = h('button', { class: 'chip-btn small room-link', onclick: async () => {
    sfx.click();
    const s = state.snowman;
    if (s && snowmanDone(s)) { openSnowmanWardrobe(); return; }
    try { await net.request('snowman.roll', {}); } catch (e) { toast((e as Error).message, 'warn'); }
  } });
  const refreshSnowman = () => {
    const s = state.snowman;
    const outdoor = !!state.shape?.outdoor;
    const snowy = (app.world?.weather.ground.snow ?? 0) >= SNOWMAN.snowToBuild;
    const label = !outdoor ? null : s ? (snowmanDone(s) ? 'Dress the snowman' : `Roll snow (${s.rolls}/${SNOWMAN.rolls})`) : snowy ? 'Build a snowman' : null;
    snowBtn.style.display = label ? '' : 'none';
    if (label && snowBtn.textContent !== label) snowBtn.replaceChildren(icon('star', 14), h('span', null, label));
  };
  // Seated at a game table: open its board, or get up. Hidden the rest of the time.
  const boardBtn = h('button', { class: 'chip-btn small room-link board-link', type: 'button', hidden: true, onclick: () => {
    sfx.click();
    openTableGames();
  } }, icon('star', 14), h('span', null, 'Board games'));
  const standFromTable = h('button', { class: 'chip-btn small room-link', type: 'button', hidden: true, onclick: () => {
    sfx.click();
    void net.request('emote', { kind: 'stand' }).catch(e => toast(e.message, 'warn'));
  } }, icon('seat', 14), h('span', null, 'Stand up'));
  const refreshBoardSeat = () => {
    boardBtn.hidden = standFromTable.hidden = !seatedBoardTables().length;
  };
  const roomCard = h('div', { class: 'card room-card' },
    h('div', { class: 'brand' }, h('span', { class: 'brand-dot' }), 'Pebble Court'),
    h('div', { class: 'row tight wrap room-title' }, roomName, settingsBtn, access, weatherChip),
    h('div', { class: 'row tight' }, roomOwner),
    h('div', { class: 'row tight wrap' }, linkBtn, buildingBtn, shopBtn, snowBtn, boardBtn, standFromTable, werewolfStage(overlay)));

  // The weather chip: an icon and a word, with a forecast on hover.
  const refreshWeather = () => {
    const w = state.weather;
    if (!w) { weatherChip.style.display = 'none'; return; }
    const now = Date.now() + app.serverOffset;
    const shownKind = now >= w.until ? w.next : w.kind;
    const outdoor = !!state.shape?.outdoor;
    weatherChip.style.display = '';
    weatherChip.replaceChildren(icon(WEATHER_ICON[shownKind], 14),
      h('span', null, outdoor ? WEATHER_LABEL[shownKind] : `${WEATHER_LABEL[shownKind]} outside`));
    // The real season (for the server's hemisphere), then the forecast: "Autumn · Rain soon".
    weatherChip.title = `${SEASON_LABEL[w.season]} · ${forecastLine(w, now)}`;
  };
  state.on('weather', refreshWeather);
  setInterval(refreshWeather, 30000);

  // In a location with several rooms, the card also says which one you're in.
  // What sort of shared place this is, for the line under its name.
  const sharedKind = (id: string, outdoor: boolean) => {
    const street = VILLAGE_STREETS.find((s) => s.id === id);
    if (street) return street.quay ? 'Waterfront' : 'High street';
    if (SHOP_BY_ROOM.has(id)) return 'Shop';
    if (VILLAGE_INTERIOR_IDS.has(id)) return id.endsWith(':upstairs') ? 'Upstairs' : 'On the high street';
    if (id === ROOFTOP_ID) return 'Shared rooftop';
    return outdoor ? 'Shared garden' : 'Shared house';
  };
  const ownerLine = () => {
    const r = state.room!, shape = state.shape;
    // A home's other rooms (balcony, garden or yard, upstairs) are named in the title,
    // so this line says whose home they belong to.
    if (annexOf(r.id) || r.ownerId) return r.ownerId === state.you ? 'Your home' : `${r.ownerName}’s home`;
    if (r.kind === 'corridor') return 'Shared corridor';
    const kind = sharedKind(r.id, !!shape?.outdoor);
    const tile = shape?.areas ? app.world.avatarTile(state.you) : null;
    const area = tile && shape ? areaAt(shape, tile[0], tile[1]) : null;
    return area ? `${kind} · ${area.name}` : kind;
  };
  setInterval(() => {
    if (state.room && state.shape?.areas) { const line = ownerLine(); if (roomOwner.textContent !== line) roomOwner.textContent = line; }
    refreshBoardSeat();
    refreshBuilding();
  }, 400);

  const refresh = () => {
    const r = state.room;
    if (!r) return;
    roomName.textContent = r.name;
    roomName.title = r.name;
    shopBtn.hidden = !SHOP_BY_ROOM.has(r.id);
    roomOwner.textContent = ownerLine();
    access.textContent = { open: 'Open', friends: 'Friends only', locked: 'Locked' }[r.access];
    access.className = `chip access-${r.access}`;
    // A home's other rooms follow its access and settings, so they show neither.
    const annex = !!annexOf(r.id);
    access.style.display = r.ownerId && !annex ? '' : 'none';
    refreshWeather();
    settingsBtn.style.display = state.isOwner && !annex ? '' : 'none';
    // Through a door, you walk through it; elsewhere you just go.
    linkBtn.replaceChildren(...linkTargets().map((to) => h('button', { class: 'chip-btn small room-link', type: 'button', onclick: () => {
      sfx.click(); void (to.link ? useLink(to.link) : walkThrough(to.id));
    } }, icon(to.icon, 14), h('span', null, to.label))));
    refreshSnowman();
    refreshBoardSeat();
    refreshBuilding();
  };
  state.on('snowman', refreshSnowman);
  setInterval(refreshSnowman, 2000);
  return { el: roomCard, refresh };
}
