// Decorating: the drawer of things to place, the toolbar over a selected piece, and the placing hint.

import { PET_LIMIT, PETS } from '../../../../shared/pets';
import { FINISH_LIST, fitsFurniture } from '../../../../shared/finishes';
import { finishPicker, furnitureFinishRoles } from '../finishPicker';
import { FURNITURE, FURNITURE_LIST, MATERIALS_LIST } from '../../../../shared/catalogue';
import { app } from '../../app';
import { sfx } from '../../audio';
import { allowedHere } from '../../../../shared/placement';
import { net } from '../../net';
import { observeThumbnails, thumbInto } from '../../render/thumbs';
import { state } from '../../state';
import { btn, h, icon, NO_AUTOFILL, toast } from '../dom';
import { openCatalogue } from '../panels';
import { SHOP_COUNTER } from '../../../../shared/shops';
import { ART_DISPLAY } from '../../../../shared/creative';
import { openPixelPaint } from '../pixelPaint';

export function buildDecorate() {
  const drawer = h('aside', { class: 'card drawer', 'aria-label': 'Decorate' });
  let drawerTab: 'items' | 'floor' | 'wall' | 'pets' = 'items';
  let locationFurnitureQuery = '';
  let savingLocation = false;
  const toolbar = h('div', { class: 'item-toolbar card' });
  const placingHint = h('div', { class: 'placing-hint card' });

  let stopDrawerThumbnails: (() => void) | undefined;
  function renderDrawer() {
    stopDrawerThumbnails?.();
    if (state.mode !== 'edit') { drawer.classList.remove('open'); return; }
    drawer.classList.add('open');
    const p = state.profile!;
    const location = state.editingLocation ? state.room : null;
    // Outdoors the ground and outside wall come with the place; pets live in the home.
    const shape = state.shape;
    const tabList = shape?.outdoor ? (['items'] as const) : location ? (['items', 'floor', 'wall'] as const) : (['items', 'floor', 'wall', 'pets'] as const);
    if (!(tabList as readonly string[]).includes(drawerTab)) drawerTab = 'items';
    const tabs = h('div', { class: 'tabs' },
      ...tabList.map((t) => h('button', {
        class: `tab ${drawerTab === t ? 'on' : ''}`, onclick: () => { sfx.click(); drawerTab = t; renderDrawer(); },
      }, { items: 'Furniture', floor: 'Floor', wall: 'Walls', pets: 'Pets' }[t])));
    let body: HTMLElement;
    if (drawerTab === 'pets') {
      const homes = state.room?.layout.pets ?? [];
      body = h('div', { class: 'stack' },
        ...Array.from(PETS.values()).filter(pet => p.inventory[pet.id]).map(pet =>
          btn(`Place ${pet.name} (${p.inventory[pet.id]} available)`, () => app.ctrl.startPlacing(pet.id), 'small')),
        ...homes.map(pet => btn(`Store ${PETS.get(pet.def)?.name} at home tile (${pet.x + 1}, ${pet.z + 1})`, async () => {
          try { await net.request('pet.pickup', { uid: pet.uid }); }
          catch (error) { toast((error as Error).message, 'warn'); }
        }, 'small ghost')),
        btn('Browse pets', () => openCatalogue('pets'), 'small'));
    } else if (drawerTab === 'items' && location) {
      const search = h('input', { ...NO_AUTOFILL, type: 'search', value: locationFurnitureQuery, placeholder: 'Find furniture', 'aria-label': 'Find furniture' });
      const grid = h('div', { class: 'grid inv-grid' });
      const draw = () => {
        stopDrawerThumbnails?.();
        const query = locationFurnitureQuery.toLowerCase().trim();
        const pieces = FURNITURE_LIST.filter(def => !def.window && !def.boughtBack &&
          def.id !== SHOP_COUNTER && (!shape || allowedHere(shape, def)) &&
          `${def.name} ${def.theme}`.toLowerCase().includes(query));
        grid.replaceChildren(...pieces.map(def => h('button', {
          class: `tile ${app.ctrl.placing?.def === def.id && !app.ctrl.placing.moving ? 'on' : ''}`,
          title: def.name, onclick: () => app.ctrl.startPlacing(def.id), type: 'button',
        }, h('img', { class: 'thumb', draggable: false, dataset: { furniture: def.id }, alt: '' }),
        h('span', { class: 'tile-name' }, def.name))));
        if (!pieces.length) grid.textContent = 'No matching furniture';
        const scroll = grid.closest<HTMLElement>('.drawer-body');
        if (scroll) stopDrawerThumbnails = observeThumbnails(scroll);
      };
      search.addEventListener('input', () => { locationFurnitureQuery = search.value; draw(); });
      draw();
      body = h('div', { class: 'stack' }, search, grid);
    } else if (drawerTab === 'items') {
      // A balcony only takes some shelves (garden and weather pieces).
      const owned = Object.entries(p.inventory).filter(([id, n]) => n > 0 && !PETS.has(id) && (!shape || !FURNITURE[id] || allowedHere(shape, FURNITURE[id])));
      const held = Object.entries(p.inventory).some(([id, n]) => n > 0 && !PETS.has(id));
      body = !owned.length && held && shape?.decorThemes
        ? h('div', { class: 'empty' }, h('p', null, `Only ${shape.decorThemes.join(' and ')} pieces fit out here.`), btn('Browse the Greenhouse', () => openCatalogue('garden'), 'primary'))
        : owned.length
        ? h('div', { class: 'grid inv-grid' }, ...owned.map(([id, n]) => {
          const img = h('img', { class: 'thumb', draggable: false }) as HTMLImageElement;
          thumbInto(img, id);
          const active = app.ctrl.placing?.def === id && !app.ctrl.placing.moving;
          return h('button', { class: `tile ${active ? 'on' : ''}`, title: FURNITURE[id]?.name, onclick: () => { app.ctrl.startPlacing(id); renderDrawer(); } },
            img, h('span', { class: 'tile-name' }, FURNITURE[id]?.name ?? id), h('span', { class: 'count' }, `×${n}`));
        }))
        : h('div', { class: 'empty' }, h('p', null, 'Everything you own is out on display.'), btn('Browse the catalogue', () => openCatalogue(), 'primary'));
    } else {
      const surface = drawerTab;
      const current = state.room?.layout[surface];
      body = h('div', { class: 'grid mat-grid' }, ...MATERIALS_LIST.filter((m) => m.surface === surface).map((m) => {
        const owns = !!location || p.materials.includes(m.id);
        return h('button', {
          class: `tile mat ${current === m.id ? 'on' : ''} ${owns ? '' : 'locked'}`, title: m.name,
          onclick: () => owns ? app.ctrl.applyMaterial(surface, m.id).then(renderDrawer) : openCatalogue('materials'),
        }, h('img', { class: 'swatch', dataset: { material: m.id }, alt: '' }), h('span', { class: 'tile-name' }, m.name),
        owns ? null : h('span', { class: 'count' }, m.price === null ? 'Earn' : `${m.price}`));
      }));
    }
    drawer.replaceChildren(
      h('div', { class: `drawer-head${location ? ' wrap' : ''}` }, h('h2', null, location ? 'Location draft' : 'Decorate'),
        btn([icon('undo', 18), 'Undo'], () => app.ctrl.undo(), 'small ghost', { disabled: !app.ctrl.canUndo, title: 'Undo (Ctrl+Z)' }),
        location ? btn('Discard', () => { if (!savingLocation) void app.goTo(location.id); }, 'small ghost', { disabled: savingLocation }) : null,
        location ? btn('Save to project', async () => {
          if (savingLocation) return;
          savingLocation = true;
          renderDrawer();
          try {
            const { path } = await net.request('debug.saveLocation', { roomId: location.id });
            if (state.room?.id === location.id) {
              state.editingLocation = false;
              state.setMode('walk');
            }
            toast(`Saved ${path}`, 'good');
          } catch (error) { toast((error as Error).message, 'warn'); }
          finally { savingLocation = false; renderDrawer(); }
        }, 'small primary', { disabled: savingLocation }) : btn([icon('check', 18), 'Done'], () => state.setMode('walk'), 'small primary')),
      tabs, ...(!shape?.outdoor && !location ? [btn('Pixel Paint', () => openPixelPaint(), 'small ghost')] : []), h('div', { class: 'drawer-body' }, body),
      h('div', { class: 'hint' }, location ? 'Preview draft lets you walk around and try the furniture. Save to project publishes your changes.' : drawerTab === 'pets' ? `Choose a pet, then click an open floor tile for its home. Up to ${PET_LIMIT} pets can live here.` : 'Click an item to place it. Click placed items to move, turn or store them. Small things can stand on tables.'),
    );
    if (drawerTab !== 'items' || location) stopDrawerThumbnails = observeThumbnails(drawer.querySelector<HTMLElement>('.drawer-body')!);
  }

  function renderToolbar() {
    const c = app.ctrl;
    if (state.mode === 'edit' && c.placing) {
      const def = FURNITURE[c.placing.def];
      placingHint.replaceChildren(...[
        h('span', null, h('b', null, def?.name ?? PETS.get(c.placing.def)?.name ?? ''), def?.kind === 'wall' ? ' — point at a wall' : ' — click a green spot'),
        def?.kind === 'floor' ? btn([icon('turn', 18), 'Turn'], () => c.rotate(), 'small', { title: 'Rotate (R)' }) : null,
        btn('Cancel', () => c.cancelPlacing(), 'small ghost', { title: 'Esc' })].filter((x): x is HTMLElement => !!x));
      placingHint.classList.add('show');
    } else placingHint.classList.remove('show');

    if (state.mode === 'edit' && c.selected && !c.placing) {
      const l = state.room!.layout;
      const it = c.selected.wall ? l.wallItems.find((w) => w.uid === c.selected!.uid) : l.items.find((i) => i.uid === c.selected!.uid);
      const def = it && FURNITURE[it.def];
      toolbar.replaceChildren(...[
        h('span', { class: 'toolbar-name' }, def?.name ?? ''),
        btn([icon('move', 18), 'Move'], () => c.startMoving(), 'small'),
        c.selected.wall ? null : btn([icon('turn', 18), 'Turn'], () => c.rotate(), 'small', { title: 'R' }),
        !state.editingLocation && it && Object.values<string>(ART_DISPLAY).includes(it.def) ? btn('Choose artwork', () => openPixelPaint(it.uid), 'small') : null,
        it && def ? finishPicker('Finishes', FINISH_LIST.filter(f => state.profile!.finishes?.includes(f.id) && fitsFurniture(f, def)), it.finish, id => c.applyFinish(id), furnitureFinishRoles(def)) : null,
        btn([icon('box', 18), state.editingLocation ? 'Remove' : 'Store'], () => c.pickupSelected(), 'small warn', { title: 'Delete' })].filter((x): x is HTMLElement => !!x));
      toolbar.classList.add('show');
    } else toolbar.classList.remove('show');
  }

  app.ctrl.onChange = () => { renderToolbar(); if (state.mode === 'edit') renderDrawer(); };

  state.on('mode', (m) => {
    document.body.classList.toggle('editing', m === 'edit');
    renderDrawer();
    renderToolbar();
  });
  state.on('profile', () => { if (state.mode === 'edit') { renderDrawer(); renderToolbar(); } });

  /** Keeps the toolbar over the selected piece. Runs every frame. */
  const follow = () => {
    if (toolbar.classList.contains('show') && app.ctrl.selected) {
      const p = app.world.itemScreen(app.ctrl.selected.uid);
      if (p) toolbar.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -110%)`;
    }
  };
  return { drawer, toolbar, placingHint, follow };
}
