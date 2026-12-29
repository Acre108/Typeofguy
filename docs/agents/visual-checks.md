# Visual checks

Part of the [agent directions](../../AGENTS.md). File paths here start from the project's root.

`npm run visual` renders a fixed set of views (`tests/visual/views.mjs`) and compares each with its approved copy in `tests/visual/baseline/`. Run it before handing over any change to how things look, and after any change to the renderer, a backdrop, a map or a shape.
- **It's self-contained.** It starts its own Vite and a headless Edge or Chrome, with the software renderer, so the pictures match from run to run. Set `VISUAL_BROWSER` to choose a browser. Each view takes about half a minute.
- **Pictures are held still.** Every view opens with `&still` (`client/src/still.ts`): a virtual clock that moves one frame per frame, seeded dice, 11:00 on midsummer's day in clear weather unless the query says otherwise, and the room stops drawing after a fixed number of frames. Use `&still` in a preview by hand too, to see exactly what the check sees.
- **Reading the result.** `tests/visual/out/report.html` lists what changed, with this run, the approved copy and the changed pixels in red side by side, then every other view, so it doubles as a contact sheet. Exits 1 if anything changed or has no baseline.
- **Baselines stay on this machine.** `tests/visual/baseline/` and `out/` are ignored by git (they're about 10 MB, and every approval would add to the history), so the agents sharing this working tree share them, but a fresh clone starts with none: run `npm run visual`, look through the report and approve the lot. To do: decide whether to keep them somewhere shared, or clean them up for good.
- **Approving.** When a change is meant, look at the report, then `npm run visual -- --update <names>` copies the last run's pictures over the baselines. Never approve a change you haven't looked at, and say in your hand-over which views you approved and why.
- **Run a few.** `npm run visual -- city-balcony court` runs the views whose names start with those.
- **Reports come with a link.** The debug menu's "Copy a link to this view" (`client/src/ui/viewLink.ts`) copies a showroom address for what's on screen: the room with its own layout (`&layout=`, packed by `shared/layoutLink.ts`), its address, the side it's turned to, the time, season and weather. Add `&still` to it to see exactly what the visual check would.
- **Adding a view.** Add a row to `views.mjs` when a new kind of place or a new renderer path goes in, with the sides that matter (`&turn=1`…`3`), run it, look at it and approve it. Keep names stable.
- Something that animates or rolls a dice without the clock or `Math.random` (a timer, a `requestAnimationFrame` timestamp) will make its view differ between runs: read the time from `performance.now()` or `Date.now()` instead.
