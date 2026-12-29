# Painted outdoors for Pebble Court

Use [Shadeland](https://github.com/xikhar/shadeland) as the basis for generating landscape detail and painting the world in Three.js. Keep Pebble Court's maps, editable rooms, camera and multiplayer rules. Start with the Court, then carry the same treatment through the streets and countryside and into the rooms.

## Trying Phase 1

Open [the painted Court](http://localhost:5173/?showroom&house=court&painted=1) with the Vite client running. The Court showroom has three comparison buttons. **Original** uses the existing game materials. **Painted surfaces** adds the brush washes, path edges, foliage, brickwork and wood. **Finished** adds a small colour lift and paper grain to those materials. Q and E turn the view and the wheel zooms. Click a path to walk.

For fixed comparisons use `/?showroom&house=court&still`, adding `&painted=1&finish=0` for the surfaces or `&painted=1` for the finished preview. Add `&turn=1`, `2` or `3` to compare another angle. The still view stops animating after it settles. Each comparison reloads the showroom from the URL.

The preview treats matching materials throughout the Court so they continue past the lobby. The pond, other plants, people and distant buildings still use their existing artwork. The preview does not change saved layouts or the game's style preference. The brush sampler in `client/src/render/paintedCourt.ts` uses Shadeland's approach to layered marks. Its source revision and licence are in `client/src/render/Shadeland-LICENSE.txt`.

## 1. The picture to aim for

Compare [Shadeland's painting](https://github.com/xikhar/shadeland/blob/main/screenshot.jpg) with the local approved `court-0` view. Imagine the tree beside the lobby casting a cool, broken shadow across warm cobbles. Its crown has a dark centre and loose sprays of yellow-green leaves catching the light. The grass has long patches of different greens, with a few strokes of taller grass against the wall. Individual stones disappear in places under the wash. The little figure on the path is still the first thing you notice.

Keep the red brick, clipped box, plum shadows and lamplight. Reserve the strongest warm lights for occupied windows and lamps at dusk. In the distance let adjoining blocks merge into cooler, lighter shapes, with enough contrast to recognise the same garden from a balcony. Aim for a temperate town painted with Shadeland's brushes.

## 2. What to adapt

| Shadeland source | Pebble Court use |
| --- | --- |
| [Brush functions](https://github.com/xikhar/shadeland/blob/main/src/core/chunks.js) and [texture generation](https://github.com/xikhar/shadeland/blob/main/src/core/textures.js) | Generate one shared set of dab, pigment edge, bristle and noise textures. Sample at several scales, fading fine marks as they shrink. Anchor ground strokes to the map and moving objects' strokes to their own surfaces. |
| [Terrain](https://github.com/xikhar/shadeland/blob/main/src/render/terrain.js) and [scatter](https://github.com/xikhar/shadeland/blob/main/src/world/scatter.js) | Use continuous fields for colour, cover and material boundaries. Place detail in seeded families around open spaces. Keep high relief for distant banks, hills and cliffs. |
| [Trees](https://github.com/xikhar/shadeland/blob/main/src/props/trees.js) and [grass](https://github.com/xikhar/shadeland/blob/main/src/props/grass.js) | Give each canopy a shaded core and a broken fringe of leaf clusters. Batch tufts and flower sprays. Reduce these to painted masses in the distance. |
| [Water](https://github.com/xikhar/shadeland/blob/main/src/water/water.js) | Use shore distance to control colour and motion. Separate still ponds, flowing streams and exposed coasts. |
| [Finishing passes](https://github.com/xikhar/shadeland/blob/main/src/render/post.js) | Try atmospheric washes, selective coloured lines and faint paper grain after the materials work. Keep lettering and interface elements sharp. |

Shadeland owns its WebGL 2 context and works in display colours. Port small shader functions into Three.js, convert colour at a defined boundary and check swatches against the reference before tuning lighting. Keep the existing shadow, cutaway and backdrop passes. Avoid bringing in the island editor, a second render loop or a requirement for floating-point render targets. Record the upstream revision and include the [MIT notice](https://github.com/xikhar/shadeland/blob/main/LICENSE) with any adapted source.

## 3. How an outside area grows

1. **Lay out the place.** Keep `shared/blockMap.ts`, `shared/placeMaps.ts`, room shapes and saved layouts authoritative. For a new area, lay out entrances, connected routes, plots and water first. Derive walkability with `groundMask` and validate reachability before adding detail. Give each place a small planting and surface recipe, starting with the formal Court and a wild meadow.
2. **Build a continuous surface.** In a new client outdoor module, read `GROUND` and neighbouring tiles into a cached texture holding material blends, distance to water and growing cover. Use broad seeded patches across many tiles. Feather grass against gravel, keep kerbs and masonry deliberate, and confine painted banks to the actual shore. Keep walking, furniture and door thresholds level.
3. **Compose the planting.** Mark open lawns, view corridors and protected footprints. Place groups of low plants near edges, damp ground and tree bases, with gaps between groups. Reject candidates on paths, steps, doors, furniture and interaction spaces. Re-evaluate affected patches when furniture moves. Anything tall or blocking belongs in the shared layout with a real height and the existing fade rules.
4. **Make different views agree.** Seed each group from a stable place or room identifier, map coordinates and layer. Use the room's spot and rotation to sample the same patch from the Court, balcony and map explorer. Generate with a border of neighbouring cells, then keep only the group's owning cell. Camera turns, loading order and detail settings must never reshuffle the garden.
5. **Respond to the day.** Use existing daylight, season, wind and weather inputs. Change pigment and leaf cover without moving the trees. Keep bare branches in winter, wet stone in rain and wind in the grasses. Respect `role: 'natural'`, deciduous flags and the palette helpers.

## 4. Delivery order

| Milestone | Deliverable and review |
| --- | --- |
| 1. Lobby comparison | Add a proposed showroom-only `&painted=1` switch, isolated cache keys and a shared paint material. Use the same camera, date and layout as `/?showroom&house=court&still`. Paint lawn, path, one tree, bench and brick wall together. Compare current, painted surfaces alone, then surfaces with finishing effects. Proceed when the scene reads as painted with the finishing effects off. |
| 2. Whole Court | Extend the generator to the meadow, vegetable beds and gravel seating. Build on the rounded shore in `client/src/render/pond.ts`. Add pale shallows, deeper green washes and broken sky reflections. Keep stepping stones clear. Review the big pond from both banks and the Court from a back balcony. |
| 3. Prove reuse | Apply the same generator to Willow Lane and its surrounding fields. Compare a shop entrance, a hedged garden and a field boundary. Test a fresh seed on a new preview area to prove that the recipe produces varied, reachable layouts. Reserve wave crests and foam for a coastal preview. |
| 4. Bring the game together | Carry the brush scale and light treatment to roofs, façades, interiors, wood, cloth and furniture. Review a continuous walk from the Court through the lobby to a flat and balcony. Then soften avatar clothing and hair, preserving faces, skin tones, gilding and individual silhouettes. Keep the interface crisp. |
| 5. Roll out | Compare with Classic and Low-poly across the same views. Decide whether painted becomes the default after visual and performance review. Retain the existing looks and a fallback if shader compilation fails. |

## 5. Checks before rollout

- Add deterministic tests for stable seeds, patch boundaries, clear entrances, unchanged masks and agreement between room and map coordinates. Check old saves and edited locations. No generated decoration needs to be saved or sent.
- Extend `tests/visual/views.mjs` beyond the current Court turns 0 and 2. Capture all four turns, a close pond view, a balcony, summer noon, rainy dusk and winter. Run `npm test`, `npm run build` and `npm run visual`. Inspect each new baseline before approving it.
- Walk, rotate and zoom in real time. Look for crawling marks, flickering leaves, repeated patterns, seams, halos around faded objects and clicks intercepted by decorative plants. Check the avatar behind a tree and at the door.
- Measure frame time, draw calls, GPU memory estimates and room entry time against Classic on the same hardware and resolution. Use the lobby, full Court and map explorer. Proposed first budget is at most 20% extra frame time at the 95th percentile. On slower devices remove the extra contour pass and reduce leaf density first. Preserve the broad painted colours at every setting.
