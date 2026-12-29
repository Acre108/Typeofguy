// The sound and weather settings.

import { settings, sfx, updateSettings, type WeatherDetail } from '../../audio';
import { h, modal } from '../dom';

/** Sound effects and weather ambience, each on/off with a volume, plus how much weather to draw. */
export function openSoundSettings() {
  const row = (label: string, sub: string, on: boolean, vol: number, set: (on: boolean, vol: number) => void) => {
    const box = h('input', { type: 'checkbox', checked: on }) as HTMLInputElement;
    const slider = h('input', { type: 'range', min: 0, max: 100, value: Math.round(vol * 100), 'aria-label': `${label} volume`, class: 'grow' }) as HTMLInputElement;
    const apply = () => { set(box.checked, Number(slider.value) / 100); slider.disabled = !box.checked; };
    box.addEventListener('change', () => { apply(); sfx.click(); });
    slider.addEventListener('input', apply);
    slider.addEventListener('change', () => sfx.blip());
    slider.disabled = !on;
    return h('div', { class: 'field' },
      h('label', { class: 'row tight toggle' }, box, h('span', null, h('b', null, label), ' ', h('small', { class: 'muted-text' }, sub))),
      slider);
  };
  const details: [WeatherDetail, string][] = [['full', 'Full'], ['light', 'Light'], ['off', 'Off']];
  const detailRow = h('div', { class: 'row wrap' }, ...details.map(([d, label]) => h('button', {
    class: `chip-btn ${settings.detail === d ? 'on' : ''}`, dataset: { d },
    onclick: () => { updateSettings({ detail: d }); sfx.click(); detailRow.querySelectorAll('.chip-btn').forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.d === d)); },
  }, label)));
  const body = h('div', { class: 'stack' },
    row('Sound effects', 'clicks, pops and chimes', settings.sfx, settings.sfxVolume, (sfxOn, v) => updateSettings({ sfx: sfxOn, sfxVolume: v })),
    row('Weather ambience', 'rain, wind, birds and thunder', settings.ambience, settings.ambienceVolume, (on, v) => updateSettings({ ambience: on, ambienceVolume: v })),
    h('div', { class: 'field' }, h('span', null, 'Weather detail'), detailRow,
      h('small', { class: 'muted-text' }, 'Light draws less rain and snow. Off keeps the sky but skips particles, puddles and cloud shadows.')),
  );
  modal('Sound and weather', body);
}
