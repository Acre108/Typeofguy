// The buttons at the top right: pebbles, Kudos, your look, friends, post, sound and signing out.

import { isMuted, onAudioSettings, sfx } from '../../audio';
import { net } from '../../net';
import { state } from '../../state';
import { openAvatarEditor } from '../avatarEditor';
import { btn, confirmBox, h, icon, toast } from '../dom';
import { openPlay, togglePanel } from '../panels';
import { openWorkStand } from '../workStand';
import { installDoormat, openPost } from '../post';
import { openSoundSettings } from './soundSettings';

export function buildTopBar(onLogout: () => void) {
  // Start from the profile we already have; later changes arrive as profile events.
  const pebbles = h('span', { class: 'pebble-count' }, (state.profile?.tokens ?? 0).toLocaleString());
  // Kudos left to give this week, beside the pebbles. Fetched once, refreshed when the
  // allowance comes back on Monday, and kept current by the work stand after each gift.
  const kudosCount = h('span', { class: 'kudos-count' }, '–');
  const kudosCard = h('button', {
    class: 'card pebbles kudos', title: 'Kudos to give this week · resets on Monday',
    onclick: () => {
      sfx.click();
      if (state.room?.kind === 'apartment') openWorkStand();
      else toast('Give Kudos at a neighbour’s work stand, in their home');
    },
  }, icon('kudos', 20), kudosCount);
  let kudosReset: ReturnType<typeof setTimeout> | undefined;
  const fetchKudos = () => net.request('work.kudos', {}).then(k => state.setKudos(k)).catch(() => {});
  state.on('kudos', k => {
    const before = Number(kudosCount.textContent);
    if (Number.isFinite(before) && before !== k.remaining) {
      kudosCard.classList.remove('bump');
      void kudosCard.offsetWidth;
      kudosCard.classList.add('bump');
    }
    kudosCount.textContent = String(k.remaining);
    clearTimeout(kudosReset);
    kudosReset = setTimeout(fetchKudos, Math.max(1000, Math.min(k.resetAt - Date.now() + 1000, 2 ** 31 - 1)));
  });
  void fetchKudos();
  const soundBtn = btn(icon(isMuted() ? 'mute' : 'sound', 20), () => openSoundSettings(), 'icon-btn',
    { 'aria-label': 'Sound and weather settings', title: 'Sound and weather' });
  onAudioSettings(() => soundBtn.replaceChildren(icon(isMuted() ? 'mute' : 'sound', 20)));
  const postBadge = h('span', { class: 'badge' });
  state.on('post', n => { postBadge.textContent = n ? String(n) : ''; });
  installDoormat();
  const top = h('div', { class: 'top-right' },
    h('button', { class: 'card pebbles', title: 'Your pebbles — earn more in Play', onclick: () => { sfx.click(); openPlay(); } }, icon('pebble', 20), pebbles),
    kudosCard,
    btn(icon('shirt', 20), () => openAvatarEditor(), 'icon-btn', { 'aria-label': 'Change your look', title: 'Your look' }),
    btn([icon('users', 20), h('span', { class: 'badge', id: 'friend-badge' })], () => togglePanel('friends'), 'icon-btn', { 'aria-label': 'Friends', title: 'Friends' }),
    btn([icon('envelope', 20), postBadge], () => void openPost(), 'icon-btn', { 'aria-label': 'Your post', title: 'Your post' }),
    soundBtn,
    btn(icon('logout', 20), () => confirmBox('Sign out of Pebble Court?', 'Sign out', onLogout), 'icon-btn', { 'aria-label': 'Sign out', title: 'Sign out' }),
  );
  let lastTokens = -1;
  state.on('profile', (p) => {
    if (lastTokens >= 0 && p.tokens !== lastTokens) {
      pebbles.parentElement!.classList.remove('bump');
      void pebbles.offsetWidth;
      pebbles.parentElement!.classList.add('bump');
    }
    lastTokens = p.tokens;
    pebbles.textContent = p.tokens.toLocaleString();
  });
  return top;
}
