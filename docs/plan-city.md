# Making the city a city

Status: stages 1 and 2 are built (29 December 2026): the layout, and the city's drawing code in its own file. Nothing looks different yet. The open questions are settled (§8).

Pebble Court and Port Schelling share one map (`shared/blockMap.ts`), and every new player starts on it. This plan gives its blocks different shapes, brings Quay Market onto the quay, and makes the view from a balcony cheaper to draw. Nobody's home moves.

## 1. What's wrong now

- **Every block is the same.** Each has four wings, five storeys, flat roofs, the same lawn and a roof terrace in the same place. Only the brick changes, through five colours in a fixed order.
- **The long street fronts are mostly blank.** A north or south wing is 84 wide and its balconies fill the middle 32. The other 62% is brick with no windows.
- **There's nothing to steer by.** Port Schelling is known for its market hall and ferry pier (`shared/settlements.ts`), and neither exists.
- **Quay Market isn't in the city.** It's drawn from its own backdrop row, so you can't see it from the quay, or the city from it.
- **The view is expensive.** Counted just after loading, with a software renderer:

| View | Draw calls a frame | Triangles a frame |
| --- | --- | --- |
| City street balcony | about 1,100–1,400 | 1.0–1.1 million |
| City back balcony, over the Court | 2,000 | 1.3 million |
| The Court | 2,100 | 1.4 million |
| Dunbar balcony, for comparison | 680 | 0.7 million |

On a street balcony the scenery itself is about 390,000 triangles, and most of it is drawn more than once a frame. Railing posts, window frames, glazing bars, sills and handrails are 38% of those triangles, nearly all on balconies within 60 of you: further off, the posts and bars are already left out. The pieces on neighbours' balconies are 341 of the 466 separate objects.

## 2. What stays put

- **Addresses.** Every flat keeps its building, bay, side and floor, and its balcony keeps its place on the map.
- **The bones of a block.** The 98 pitch, the wings' footprints, the 32 yard, the bays and floors 1–4. Anything new goes on the roofs, on the blank stretches, in the yards nobody walks in, or on the water.
- **The Court and the Roof Terrace.** Block 0 keeps its yard, roofline and brick colours.
- **The view rules.** Everything new is finished on all four sides and drops out of the way by the existing rule (`cutSide`).
- **Real neighbours.** A lived-in balcony still shows what its owner has put out.

## 3. The picture to aim for

You step out onto your first balcony. Across the tram street the roofs go up and down: a slate mansard, a corner turret, a flat roof with washing on it. The brick beside the balconies has windows, a few of them lit. The yard behind the next block is somebody's allotment. From the Roof Terrace you look down at the harbour and there's the market on its wharf, striped awnings and all, with the hall's glass roof behind and the ferry tied up at the pier. Tap the map, go to Quay Market, and look back up at the terrace you were just standing on.

## 4. What changes

### 4.1 Blocks with characters

A table of block kinds, `BLOCK_KINDS`, as `GREENS` and `OUTSKIRTS` are for Dunbar. Each row sets a roofline, a corner, a courtyard and a set of brick colours. A block's kind comes from its number, so it's the same for everyone, and is never the same as any block next to it (`blockKind`). Any square of four blocks has one of each.

| Kind | Roofline | Corners | Courtyard |
| --- | --- | --- | --- |
| Court (block 0 only) | flat, as now | plain | the Court |
| Merchants' | slate mansard with dormers | turret on the tram street | paved, with a fountain |
| Warehouse | flat, with a water tower and a sawtooth roof on one wing | loading doors and a hoist | cobbled yard with crates and bikes |
| Garden | flat, with planting | plain, with climbing ivy | allotments and a greenhouse |
| Terrace | pitched slate with chimneys | gable ends | drying lines and a playground |

A mansard or turret is an extra storey of scenery above the flats, so no home changes floor. South wings stay flat where they carry a roof terrace, and only some blocks keep one.

### 4.2 Windows on the blank stretches

The stretches either side of the balconies get windows on every upper floor, in the same rhythm as the flats' own, with some lit after dark. On the tram street, corner stretches can take a painted shop sign or a ghost advert. These are cheap: a window texture on the wall, as the wings' ends already have.

### 4.3 The harbour front

No balcony faces the stretch of quay between x = −67 and x = 1, where the ends of two blocks meet a side street. That's room for the city's landmarks without blocking a resident's view:

- **Quay Market** on a wharf built out from the quay. The street is 23 × 14 and keeps its layout, shops and door. It becomes a spot on the map, as Willow Lane is in Dunbar.
- **The market hall** beside it to the west: a long iron and glass roof, lit from inside in the evening.
- **The ferry pier** running out into the harbour, with the ferry alongside.

From Quay Market you'd see the real quay, the blocks and the Roof Terrace. From the Roof Terrace and the quay flats you'd see the market.

### 4.4 A cheaper view

Do this before adding anything, so there's room for it.

- **Merge the neighbours' pieces.** Join each group's pieces by material, as the walls already are. A lived-in balcony still updates when its owner's things change.
- **Simplify railings and windows sooner.** Within 60, every post and glazing bar is its own box. Keep that for the nearest balconies only, and use a texture of posts and bars for the rest. The flat panels used further off would show at that distance.
- **Skip what can't be seen,** such as the far faces of blocks two streets away.

**Target:** a city street balcony costs no more than a Dunbar balcony does today (680 draw calls, 0.7 million triangles), with everything in this plan built. The back balcony and the Court should at least halve their draw calls.

## 5. Order of work

Each stage can be merged and played on its own. The city is drawn in `client/src/render/cityBlock.ts`, with materials and the cutaway shared with the towns in `backdropKit.ts`. What's in the Court is still drawn by `backdrop.ts`, for the painted Court.

| Stage | What gets built | Done when |
| --- | --- | --- |
| 1. The layout (built) | `BLOCK_KINDS`, the harbour front's places and a record of where every flat's balcony stands. In `shared/blockMap.ts` and its tests; nothing looks different yet | The tests in §6 pass, and fail when broken on purpose |
| 2. Its own file (built) | The city's drawing code moves out of `backdrop.ts`, sharing one copy of the cutaway code with Dunbar's | Every mesh, material and cut is the same as before, in 28 scenes |
| 3. A cheaper view | §4.4 | The counts in §1 are taken again and beat today's by enough to pay for stages 4 and 5 |
| 4. Fronts and roofs | Windows, rooflines and corners (§4.1, §4.2) | Two blocks side by side are easy to tell apart from any balcony |
| 5. Courtyards | The four yards (§4.1) | A back flat in each kind of block has been looked at from all four sides |
| 6. The harbour front | Quay Market on its wharf, the hall and the pier (§4.3) | The market and the Roof Terrace can see each other |

If the work has to stop early, stages 1–4 fix most of what a new player sees first. Stage 6 is the largest.

## 6. Checks

**Tests** (`tests/blockMap.test.ts`):
- No balcony moves: Port Schelling's 400 flats and Pebble Court's first six blocks are compared with a saved record, as Dunbar's homes are (`tests/fixtures/mapped-homes.json`).
- No block has the same kind as the one beside it or across the tram street, and every kind turns up in the blocks where people live.
- Block 0 is always the Court's kind.
- The wharf, hall and pier stand clear of the blocks, the quay and each other, and in front of nobody's balcony.
- Quay Market's shops, doors and saved layout still load.

**By eye:** the four-view check by day, at night and in snow, on a street balcony on each row, a back balcony in each kind of block, the Court, the Roof Terrace and Quay Market. Add a view of each new kind of block to `tests/visual/views.mjs`.

**On a real phone:** the counts above come from a computer. Try a city balcony on a phone before stage 3 and after stage 6.

## 7. Risks

- **Taller roofs could shade the Court or crowd a view.** Keep extra storeys off block 0, and check the sun on neighbouring yards.
- **Quay Market's shops need proper backs,** because the city will see them from behind. Its buildings may also need to grow to the city's scale, as Willow Lane's did.
- **Long-standing residents may notice a new roof or brick colour on their building.** Their flat, balcony and belongings stay as they are.
- **The painted look may change how brick, roofs and water are drawn.** Stages 4–6 should use the shared materials, so they pick it up without extra work.

## 8. Open questions

Settled on 29 December 2026:

1. ~~**Does Quay Market belong beside the Court?**~~ Yes. New players see it early, and it's the only clear stretch of quay near them.
2. ~~**Can you go inside the market hall?**~~ Not for now; we'll come back to it. It's scenery first, built so a door can be added later.
3. ~~**Should existing buildings change colour?**~~ Yes, except block 0.
