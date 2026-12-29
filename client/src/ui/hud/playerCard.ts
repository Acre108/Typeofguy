// The card you see when you click a player: their quiz results, and friend, letter, mute, report and block.

import { KICK_BAN_MINUTES } from '../../../../shared/protocol';
import { openReport } from '../report';
import { net } from '../../net';
import { state } from '../../state';
import { openAvatarEditor } from '../avatarEditor';
import { btn, confirmBox, h, icon, modal, toast } from '../dom';
import { openPlay } from '../panels';
import { outcomeLabel, PERSONA_QUIZZES } from '../../../../shared/personality';
import { writeLetter } from '../post';

export function openPlayerCard(userId: string, name: string) {
  const me = userId === state.you;
  const body = h('div', { class: 'stack player-card' });
  const m = modal(name, body);
  if (me) {
    const p = state.profile!;
    const toggle = h('label', { class: 'row tight toggle' },
      h('input', { type: 'checkbox', checked: p.traitsPublic, onchange: async (e: Event) => {
        try { await net.request('persona.visibility', { public: (e.target as HTMLInputElement).checked }); }
        catch (err) { toast((err as Error).message, 'warn'); }
      } }),
      h('span', null, 'Show quiz results on my player card'));
    body.append(h('p', null, "That’s you. Looking good."), traitList(p.traits ?? {}),
      Object.keys(p.traits ?? {}).length ? toggle : btn([icon('star', 18), 'Take a personality quiz'], () => { m.close(); openPlay('personality'); }, 'ghost'),
      btn([icon('shirt', 18), 'Change your look'], () => { m.close(); openAvatarEditor(); }, 'primary'));
    return;
  }
  body.append(traitList(state.occupants.get(userId)?.traits ?? {}));
  const muted = state.muted.has(userId);
  const blocked = state.blocked.has(userId);
  body.append(
    h('div', { class: 'row wrap' },
      btn([icon('heart', 18), 'Add friend'], async () => {
        try { const r = await net.request('friends.request', { username: name }); toast(r.message, 'good'); } catch (e) { toast((e as Error).message, 'warn'); }
      }, 'primary'),
      blocked ? null : btn([icon('envelope', 18), 'Send a letter'], () => { m.close(); void writeLetter(name); }),
      btn([icon(muted ? 'sound' : 'mute', 18), muted ? 'Unmute' : 'Mute'], () => {
        state.toggleMute(userId);
        toast(state.muted.has(userId) ? `${name} is muted — you won’t see their chat` : `${name} is unmuted`);
        m.close();
      }),
    ),
    h('div', { class: 'row wrap' },
      btn([icon('flag', 18), 'Report'], () => { m.close(); openReport(userId, name); }, 'ghost'),
      blocked
        ? btn('Unblock', async () => { const r = await net.request('safety.unblock', { userId }); state.blocked = new Set(r.blocked); state.emit('muted', state.muted); m.close(); toast(`${name} is unblocked`); }, 'ghost')
        : btn('Block', () => confirmBox(`Block ${name}? You won’t see each other’s chat or notes, and they can’t visit your home.`, 'Block', async () => {
          const r = await net.request('safety.block', { userId });
          state.blocked = new Set(r.blocked);
          state.emit('muted', state.muted);
          m.close();
          toast(`${name} is blocked`);
        }), 'ghost warn-text'),
      state.isOwner ? btn([icon('door', 18), 'Ask to leave'], () => confirmBox(`Ask ${name} to leave your home? They won’t be able to come back for ${KICK_BAN_MINUTES} minutes.`, 'Ask to leave', async () => {
        try { await net.request('safety.kick', { userId }); m.close(); } catch (e) { toast((e as Error).message, 'warn'); }
      }), 'ghost warn-text') : null,
    ),
  );
}

/** A player's personality results as small chips, in catalogue order. */
function traitList(traits: Record<string, string>): Node {
  const shown = PERSONA_QUIZZES.filter((q) => traits[q.id]);
  if (!shown.length) return document.createTextNode('');
  return h('div', { class: 'trait-list' }, ...shown.map((q) => h('div', { class: 'trait-chip', style: { '--theme': q.colour } as any, title: q.outcomes[traits[q.id]]?.blurb ?? '' },
    h('small', null, q.title), h('b', null, outcomeLabel(q.id, traits[q.id])))));
}
