// The dock along the bottom: Home, Outside, Map, Guestbook, Decorate, Catalogue and Play.

import { app } from '../../app';
import { COURT_ID } from '../../../../shared/rooms';
import { state } from '../../state';
import { btn, h, icon } from '../dom';
import { openCatalogue, openPlay, togglePanel } from '../panels';
import { startPlayAlerts } from '../playAlerts';
import { openMap } from '../openMap';

export function buildDock() {
  const editLabel = h('span', null, 'Decorate');
  const editBtn = btn([icon('brush'), editLabel], () => state.setMode(state.mode === 'edit' ? 'walk' : 'edit'), 'dock-btn accent');
  const refreshEditButton = () => {
    editBtn.style.display = state.canDecorate ? '' : 'none';
    editLabel.textContent = state.editingLocation ? (state.mode === 'edit' ? 'Preview draft' : 'Edit draft') : 'Decorate';
  };
  const playBadge = h('span', { class: 'badge' });
  const dock = h('nav', { class: 'dock', 'aria-label': 'Main' },
    btn([icon('home'), h('span', null, 'Home')], () => { if (state.room?.id !== state.profile?.apartmentId) app.goHome(); else app.world.resetPan(); }, 'dock-btn'),
    btn([icon('tree'), h('span', null, 'Outside')], () => { if (state.room?.id !== COURT_ID) app.goTo(COURT_ID); else app.world.resetPan(); }, 'dock-btn', { title: 'Touch grass' }),
    // The map is how you get about: places to go, friends' homes, and moving house.
    btn([icon('map'), h('span', null, 'Map')], () => openMap(), 'dock-btn'),
    btn([icon('pin'), h('span', null, 'Guestbook')], () => togglePanel('guestbook'), 'dock-btn'),
    editBtn,
    btn([icon('bag'), h('span', null, 'Catalogue')], () => openCatalogue(), 'dock-btn'),
    btn([icon('star'), h('span', null, 'Play'), playBadge], () => openPlay(), 'dock-btn', { 'aria-label': 'Play' }),
  );
  startPlayAlerts(playBadge);
  state.on('mode', (m) => {
    editBtn.classList.toggle('on', m === 'edit');
    refreshEditButton();
  });
  return { el: dock, refreshEditButton };
}
