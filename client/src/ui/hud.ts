// The in-game HUD: puts the panels in client/src/ui/hud together, and handles people coming
// and going and the keyboard.

import { app } from '../app';
import { sfx } from '../audio';
import { state } from '../state';
import { buildClock } from './clock';
import { h } from './dom';
import { buildRoomCard } from './hud/roomCard';
import { buildTopBar } from './hud/topBar';
import { buildDock } from './hud/dock';
import { buildChat } from './hud/chat';
import { buildViewControls } from './hud/viewControls';
import { buildDecorate } from './hud/decorate';
import { buildAvatarOverlay, addTag, removeTag, clearTags, placeTags } from './hud/avatarTags';
import { openPlayerCard } from './hud/playerCard';

export function buildHud(root: HTMLElement, onLogout: () => void) {
  const overlay = buildAvatarOverlay();
  const roomCard = buildRoomCard(overlay);
  const top = buildTopBar(onLogout);
  const dock = buildDock();
  const chat = buildChat();
  const view = buildViewControls();
  const decorate = buildDecorate();
  const refreshRoom = () => {
    if (!state.room) return;
    roomCard.refresh();
    dock.refreshEditButton();
  };

  // ---------------------------------------------------------------- room changes
  state.on('room', () => {
    refreshRoom();
    clearTags();
    for (const o of state.occupants.values()) addTag(o.userId, o.name);
    chat.log.replaceChildren();
    chat.addLine({ id: 'sys', userId: '', name: '', ts: Date.now(), system: true,
      text: state.isOwner ? 'Welcome home.'
        : !state.room!.ownerId ? `You ${state.shape?.outdoor ? 'stepped out into' : 'wandered into'} ${state.room!.name}.`
        : `You knocked and came into ${state.room!.name}.` });
  });
  state.on('meta', refreshRoom);
  state.on('join', (o) => {
    addTag(o.userId, o.name);
    chat.addLine({ id: 'j', userId: '', name: '', text: `${o.name} came in.`, ts: Date.now(), system: true });
    if (o.userId !== state.you) sfx.pop();
  });
  state.on('leave', (id) => {
    const name = removeTag(id);
    if (name) chat.addLine({ id: 'l', userId: '', name: '', text: `${name} left.`, ts: Date.now(), system: true });
  });

  app.world.onFrame.push(() => {
    placeTags();
    decorate.follow();
  });

  // ---------------------------------------------------------------- keyboard
  window.addEventListener('keydown', (e) => {
    const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
    if (typing || document.querySelector('.modal-back')) return;
    if (e.key === 'Enter') { chat.input.focus(); e.preventDefault(); return; }
    if (e.key === 'q' || e.key === 'Q') app.world.rotateView(-1);
    if (e.key === 'e' || e.key === 'E') app.world.rotateView(1);
    if (e.key === '+' || e.key === '=') app.world.zoomBy(1.2);
    if (e.key === '-' || e.key === '_') app.world.zoomBy(1 / 1.2);
    if (state.mode !== 'edit') return;
    if (e.key === 'r' || e.key === 'R') app.ctrl.rotate();
    if (e.key === 'Escape') { if (!app.ctrl.cancelPlacing()) { if (app.ctrl.selected) app.ctrl.select(null); else state.setMode('walk'); } }
    if ((e.key === 'Delete' || e.key === 'Backspace') && app.ctrl.selected) app.ctrl.pickupSelected();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); app.ctrl.undo(); }
  });

  app.ctrl.onAvatarClick = (id) => {
    const o = state.occupants.get(id);
    if (o) openPlayerCard(id, o.name);
  };

  // The clock sits under the top-right buttons.
  root.append(overlay, h('div', { class: 'top-left' }, roomCard.el), h('div', { class: 'top-right-stack' }, top, buildClock()), view,
    decorate.drawer, decorate.toolbar, decorate.placingHint, h('div', { class: 'bottom' }, chat.logWrap, chat.chatbar, dock.el));
  refreshRoom();
}
