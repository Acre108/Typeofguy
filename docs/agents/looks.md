# Natural parts and colours

Part of the [agent directions](../../AGENTS.md). File paths here start from the project's root.

## Natural parts stay rounded

The low-poly style facets every part except natural ones. Give `role: 'natural'` to each part that grows or comes from the ground: leaves, stems, trunks, branches, flowers, fruit and soil.

- **Mark parts, not whole items.** A pot, planter box or vase is made, not grown, so it keeps its own role and gets faceted. Only the plant in it is natural.
- **Use the helpers.** `fronds()` (`shared/furniture/parts.ts`) and the Court's `flowers()` set the role for you.
- **Leave out imitations.** Embroidered, printed or carved plants are fabric, paper or wood. The Meadow Mat's daisies are an example.
- **The test checks foliage.** A test in `tests/finishes.test.ts` fails if a part with `t: 'leaf'` isn't natural. It doesn't catch trunks, flowers or fruit, so mark those yourself.
- **Finishes skip natural parts.** Never add `'natural'` to a finish's `roles`.
- **Check it in the showroom.** Open `/?showroom&style=lowpoly` and turn the item through all four views. The plant should read as soft against the faceted furniture.
- **Leaves turn with the real seasons outdoors.** Mark a tree or bush `deciduous: true` if it drops its leaves, as the plane tree, silver birch, bramble and hydrangea do (`shared/furniture/trees.ts`). Its `t: 'leaf'` parts then go orange in autumn and bare in winter. Other leafy outdoor items, such as the Scots pine, holly and box, are evergreen and shift only slightly. Indoor plants stay green. The colours live in `SEASON_LOOK` in `shared/seasons.ts`. Preview a date with `?date=YYYY-MM-DD`.

## Colours go through the palette

The game draws in the Lamplight & Plum palette (`docs/plan-palette.md`, `shared/palette.ts`). The renderer applies it to saved colours at draw time.

- **In the renderer,** draw catalogue and scenery colours through `tone()` (parts and materials) or `paletteTone()` (avatars, finishes, backdrop), both in `client/src/render/style.ts`. A raw hex handed straight to a material skips the palette.
- **In the interface,** use the tokens in `styles.css`. Add new tokens to `:root` and add new text colour pairs to the 4.5:1 contrast check in `tests/palette.test.ts`.
- **Skin is never remapped,** and neither are the gilded colours (`GILDED`).
- **A dusk colourway for one item** goes in `DUSK_ITEM_COLOURS`, which swaps part colours by item id. The starter sofa and rug and the Upper Jhana chapel use it.
- **The gilded tier** (gold leaf and lapis on vellum, the `.gilded` class) is for rare things only: minigame prizes, quiz results and the chapel. Keep it rare.
- **Microcopy** may carry one community in-joke per screen at most, and it has to read fine to someone who doesn't get it.
