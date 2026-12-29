// Chat: the log, the message box and the emotes beside it.

import { FURNITURE } from '../../../../shared/catalogue';
import { CHAT_LOG_KEEP, CHAT_MAX } from '../../../../shared/protocol';
import type { ChatMessage } from '../../../../shared/types';
import { openReport } from '../report';
import { app } from '../../app';
import { sfx } from '../../audio';
import { net } from '../../net';
import { state } from '../../state';
import { btn, h, icon, NO_AUTOFILL, toast } from '../dom';
import { showBubble } from './avatarTags';
import { openPlayerCard } from './playerCard';

export function buildChat() {
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-label': 'Chat' });
  const logHead = h('div', { class: 'chat-head' });
  const logWrap = h('div', { class: 'card chat-panel' }, logHead, log);
  const input = h('input', { ...NO_AUTOFILL, name: 'chat-message', class: 'chat-input', maxLength: CHAT_MAX, placeholder: 'You can just say things…', 'aria-label': 'Chat message', enterKeyHint: 'send' }) as HTMLInputElement;
  const send = async () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try { await net.request('chat', { text }); } catch (e) { toast((e as Error).message, 'warn'); input.value = text; }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') send();
    if (e.key === 'Escape') input.blur();
    e.stopPropagation();
  });
  const emote = (kind: 'wave' | 'dance' | 'stand') => net.request('emote', { kind }).catch((e) => toast(e.message, 'warn'));
  const chatbar = h('div', { class: 'chatbar card' },
    btn(icon('chat', 20), () => logWrap.classList.toggle('open'), 'icon-btn ghost', { 'aria-label': 'Show chat log', title: 'Chat log' }),
    input,
    btn(icon('send', 20), send, 'icon-btn primary', { 'aria-label': 'Send' }),
    h('span', { class: 'divider' }),
    btn(icon('wave', 20), () => emote('wave'), 'icon-btn ghost', { 'aria-label': 'Wave', title: 'Wave' }),
    btn(icon('music', 20), () => emote('dance'), 'icon-btn ghost', { 'aria-label': 'Dance', title: 'Dance' }),
    btn(icon('seat', 20), () => sitNearest(), 'icon-btn ghost', { 'aria-label': 'Sit', title: 'Sit on the nearest seat' }),
  );

  const emptyLine = () => h('div', { class: 'chat-empty' }, 'Nobody’s said anything here lately.');
  const addLine = (m: ChatMessage) => {
    if (!m.system && state.hidden(m.userId)) return;
    log.querySelector('.chat-empty')?.remove();
    const said = new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const line = h('div', { class: `chat-line ${m.system ? 'system' : ''}`, title: said },
      m.system ? null : h('button', { class: 'chat-name', onclick: () => openPlayerCard(m.userId, m.name) }, m.name),
      h('span', { class: 'chat-text' }, m.text),
      m.system || m.userId === state.you ? null : h('button', {
        class: 'chat-report', title: 'Report this message', 'aria-label': 'Report this message',
        onclick: () => openReport(m.userId, m.name, m),
      }, icon('flag', 14)));
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    log.append(line);
    while (log.children.length > CHAT_LOG_KEEP) log.firstChild!.remove();
    if (atBottom) log.scrollTop = log.scrollHeight;
  };
  // Each location has its own log: arriving, you see what's been said there lately.
  const showLog = (messages: ChatMessage[]) => {
    logHead.textContent = state.room ? `Chat in ${state.room.name}` : 'Chat';
    log.replaceChildren(emptyLine());
    for (const m of messages) addLine(m);
    log.scrollTop = log.scrollHeight;
  };
  state.on('chatLog', showLog);
  state.on('meta', (room) => { logHead.textContent = `Chat in ${room.name}`; });
  showLog(state.chat);
  state.on('chat', (m) => {
    addLine(m);
    if (!m.system && !state.hidden(m.userId)) { showBubble(m); if (m.userId !== state.you) sfx.blip(); }
  });
  return { logWrap, chatbar, log, input, addLine };
}

function sitNearest() {
  const me = app.world.avatarTile(state.you);
  const layout = state.room?.layout;
  if (!me || !layout) return;
  let best: [number, number] | null = null, bestD = Infinity;
  for (const it of layout.items) {
    const def = FURNITURE[it.def];
    if (!def?.seat || it.parent) continue;
    const [w, d] = it.rot % 2 ? [def.size[1], def.size[0]] : def.size;
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
      const dist = Math.hypot(it.x + i - me[0], it.z + j - me[1]);
      if (dist < bestD) { bestD = dist; best = [it.x + i, it.z + j]; }
    }
  }
  if (!best) return toast('No seats here yet', 'info');
  net.request('move', { x: best[0], z: best[1], sit: true }).catch((e) => toast(e.message, 'warn'));
}
