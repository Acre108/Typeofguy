// Name tags and speech bubbles, drawn over the avatars they belong to.

import type { ChatMessage } from '../../../../shared/types';
import { app } from '../../app';
import { state } from '../../state';
import { h } from '../dom';

const overlay = h('div', { class: 'overlay' });
const bubbles = new Map<string, HTMLElement>(); // userId → stack element
const tags = new Map<string, HTMLElement>();

export function buildAvatarOverlay() {
  state.on('muted', () => { for (const [id, el] of tags) el.classList.toggle('muted', state.hidden(id)); });
  return overlay;
}

export function addTag(id: string, name: string) {
  if (tags.has(id)) return;
  const el = h('div', { class: `name-tag ${id === state.you ? 'me' : ''} ${state.hidden(id) ? 'muted' : ''}` }, name);
  overlay.append(el);
  tags.set(id, el);
}

/** Takes a player's tag and bubbles away. Returns the name on the tag, if they had one. */
export function removeTag(id: string) {
  const name = tags.get(id)?.textContent;
  tags.get(id)?.remove(); tags.delete(id);
  bubbles.get(id)?.remove(); bubbles.delete(id);
  return name;
}

export function clearTags() {
  for (const el of bubbles.values()) el.remove();
  bubbles.clear();
  for (const el of tags.values()) el.remove();
  tags.clear();
}

export function showBubble(m: ChatMessage) {
  let stack = bubbles.get(m.userId);
  if (!stack) {
    stack = h('div', { class: 'bubble-stack' });
    overlay.append(stack);
    bubbles.set(m.userId, stack);
  }
  const b = h('div', { class: 'bubble' }, h('b', null, m.name), ' ', m.text);
  stack.append(b);
  while (stack.children.length > 3) stack.firstChild!.remove();
  setTimeout(() => b.classList.add('fade'), 7000);
  setTimeout(() => b.remove(), 7600);
}

/** Moves every tag and bubble to its avatar. Runs every frame. */
export function placeTags() {
  for (const [id, el] of tags) {
    const p = app.world.avatarScreen(id);
    if (!p) { el.style.display = 'none'; continue; }
    el.style.display = '';
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    const stack = bubbles.get(id);
    if (stack) stack.style.transform = `translate(${p.x}px, ${p.y - 22}px) translate(-50%, -100%)`;
  }
}
