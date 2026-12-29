// Turning and zooming the view, and the low-poly switch.

import { app } from '../../app';
import { lowPoly, setRenderMode } from '../../render/style';
import { btn, h, icon, toast } from '../dom';

export function buildViewControls() {
  const styleBtn = btn(icon('gem', 20), () => {
    setRenderMode(lowPoly() ? 'classic' : 'lowpoly');
    syncStyleBtn();
    app.world.refreshRenderStyle();
    toast(lowPoly() ? 'Low-poly look on (preview)' : 'Classic look', 'info');
  }, 'icon-btn ghost style-toggle', { 'aria-label': 'Low-poly look (preview)' });
  const syncStyleBtn = () => {
    const active = lowPoly();
    styleBtn.classList.toggle('on', active);
    styleBtn.setAttribute('aria-pressed', String(active));
    styleBtn.title = active ? 'Return to the classic look' : 'Try the low-poly look (preview)';
  };
  syncStyleBtn();
  const view = h('div', { class: 'view-controls card' },
    btn(icon('rotL', 20), () => app.world.rotateView(-1), 'icon-btn ghost', { 'aria-label': 'Rotate view left', title: 'Rotate (Q)' }),
    btn(icon('rotR', 20), () => app.world.rotateView(1), 'icon-btn ghost', { 'aria-label': 'Rotate view right', title: 'Rotate (E)' }),
    btn(icon('plus', 20), () => app.world.zoomBy(1.2), 'icon-btn ghost', { 'aria-label': 'Zoom in' }),
    btn(icon('minus', 20), () => app.world.zoomBy(1 / 1.2), 'icon-btn ghost', { 'aria-label': 'Zoom out' }),
    styleBtn,
  );
  return view;
}
