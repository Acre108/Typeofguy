import type { MaterialDef } from '../types';

// Modern British floors and a wall from Braken Court (the MI7 project). Each names its recipe
// in client/src/render/textures.ts.
export const officeMaterials: MaterialDef[] = [
  { id: 'site-emulsion', name: 'Warm White Emulsion', surface: 'wall', theme: 'office', price: 70, pattern: 'emulsion', colors: ['#ebe7df', '#e2ddd3'] },
  { id: 'site-grey-oak-lvt', name: 'Grey Oak Vinyl Planks', surface: 'floor', theme: 'office', price: 100, pattern: 'lvt', colors: ['#b8aea2', '#a99f93', '#c3baaf'] },
  { id: 'site-warm-oak-lvt', name: 'Warm Oak Vinyl Planks', surface: 'floor', theme: 'office', price: 100, pattern: 'lvt', colors: ['#b08d6a', '#a9875f', '#b8946f'] },
  { id: 'site-safety-vinyl', name: 'Grey Safety Vinyl', surface: 'floor', theme: 'office', price: 80, pattern: 'safety', colors: ['#b3b4ae', '#d3d4cf', '#85867f'] },
  { id: 'site-lobby-vinyl', name: 'Warm Grey Safety Vinyl', surface: 'floor', theme: 'office', price: 80, pattern: 'safety', colors: ['#a8a39a', '#c9c5bc', '#7d7870'] },
  { id: 'site-corridor-carpet', name: 'Charcoal Carpet Tiles', surface: 'floor', theme: 'office', price: 85, pattern: 'carpet-tiles', colors: ['#7d8387', '#81878b', '#797f83'] },
  { id: 'site-office-carpet', name: 'Grey-Blue Carpet Tiles', surface: 'floor', theme: 'office', price: 85, pattern: 'carpet-tiles', colors: ['#7d8896', '#818c9a', '#798492'] },
  { id: 'site-suite-carpet', name: 'Oatmeal Carpet Tiles', surface: 'floor', theme: 'office', price: 85, pattern: 'carpet-tiles', colors: ['#a69d91', '#aaa195', '#a29a8e'] },
  { id: 'site-barrier-mat', name: 'Barrier Matting', surface: 'floor', theme: 'office', price: 70, pattern: 'matting', colors: ['#6c7073', '#777b7e'] },
  { id: 'site-tarmac', name: 'Tarmac', surface: 'floor', theme: 'office', price: 75, pattern: 'tarmac', colors: ['#6a6d70', '#75787a', '#606366'] },
  { id: 'site-block-paving', name: 'Brindle Block Paving', surface: 'floor', theme: 'office', price: 95, pattern: 'block-paving', colors: ['#8d7566', '#a08777', '#776358'] },
  { id: 'site-wet-room-tiles', name: 'Anti-Slip Wet Room Tiles', surface: 'floor', theme: 'office', price: 95, pattern: 'wet-tiles', colors: ['#9fb0b2', '#b3c2c3', '#7e8f92'] },
  { id: 'site-garage-concrete', name: 'Sealed Concrete', surface: 'floor', theme: 'office', price: 75, pattern: 'concrete', colors: ['#9a9b97', '#a7a8a3', '#7f807c'] },
];
