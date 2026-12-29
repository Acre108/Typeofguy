// Opens the map. On its own so doors can open it without importing the whole HUD.

import { app } from '../app';
import { sfx } from '../audio';
import { state } from '../state';

/** The map of the Commons over the game: visit places and homes, or move house. */
export async function openMap() {
  sfx.click();
  const { showSettle } = await import('./settle');
  showSettle(document.getElementById('app') ?? document.body, {
    current: state.profile?.settlement ?? null,
    overlay: true,
    // After moving house, head straight to the new home.
    onDone: () => { app.goHome(); },
  });
}
