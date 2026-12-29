# Locations, homes and ground

Part of the [agent directions](../../AGENTS.md). File paths here start from the project's root.

## Build every location to be seen from all four sides

Players turn the view in 90° steps (Q/E or the side buttons), so every room, outdoor area and piece of furniture is seen from all four sides. A location isn't finished until all four views read well.

How the renderer copes (`client/src/render/world.ts`):

- **Walls** drop to a short stub when they face the camera (`updateWallVisibility`). Whether a wall is cut depends only on its axis. The renderer assumes the inside faces +z for an x-axis wall and +x for a z-axis wall.
- **Tall outdoor items** fade to see-through when they stand between the camera and the point it's looking at, or in front of the player's own avatar (`updateOccluders`). This applies only outdoors, and only to items whose `height` is 1.8 or more. Clicks pass through faded items.
- **Indoor furniture** never fades. Flats rely on their walls instead.
- **Back walls** close the open sides of indoor rooms (`buildBackWalls`). Every floor edge without a real wall gets one: the south and east sides, and the inside of an L-shaped room's notch. They're scenery: they take the room's wallpaper and trim but hold no wall items and can't be clicked. They follow the same cut rule facing the other way, so they stand only when the view is turned to put them at the back. Outdoor shapes don't get them. The ones along the room's outer south and east edges can take doors (`wall: 's'` or `'e'`) and windows. On an outside side (rule 9) with no windows listed, they get windows spaced clear of corners, interior walls and doors. Upstairs, the stairwell counts as part of the room, so it isn't walled in.
- **Interior walls** (`partitions`) drop to a stub while they stand between the camera and any character, and stand back up about half a second after (`updatePartitions`). This works from all four views.
- **Backdrops** (the out-of-focus building and street round a balcony, `client/src/render/backdrop.ts`) drop by side, as walls do. When the camera is north, everything above the balcony's floor on that side drops to a floor-plan section. When it's south, the row across the way drops to its ground floor if it's tall enough to hide the balcony. See [backdrops.md](backdrops.md).

Rules that follow from this:

1. **Put walls only on the north and west edges.** An x-axis wall goes at `z: 0` and a z-axis wall at `x: 0`. A wall anywhere else blocks the view instead of cutting away. The `room shapes follow the rotation rules` test in `tests/rooms.test.ts` enforces it. Indoors, the south and east sides are closed by back walls (above), and a door or window can go in those along the room's outer edge: give it `wall: 's'` or `'e'`. `doorFrame` and `doorTile` (`shared/rooms.ts`) place a door on any side; use them, not a wall lookup.
2. **Close the open edges with something low.** Use a hedge, fence or the diorama base's lip, not a wall. The Court's hedge (`setRoom`) is the example to follow. Set `edge: 'railing'` for a waist-high railing instead, as the Roof Terrace and balconies do. Every side without a wall gets one, the west included. Open edges come to the front when the view turns.
3. **Make buildings and big structures furniture.** Floor items with an accurate `height` let the fade work. Set `height` to the model's real top, roof and chimney included. An under-reported height means the building never fades and hides the player.
4. **Model all four sides.** Give buildings finished backs and sides, roofs on every face, and no flat cardboard fronts. Don't rely on something visible from one side only, such as a sign's text, to tell players anything.
5. **Keep tall pieces indoors near the back walls.** Indoor furniture never fades, so an item taller than about 1.8 in the middle of a flat hides things in two of the four views.
6. **Large areas need a camera that follows the player.** Set `followPlayer: true` on the shape, as Willow Lane does, so the camera follows the player and panning reaches every corner from every view.
7. **Split a location into rooms with `partitions`, not `walls`.** The Lantern House (`shared/lanternHouse.ts`) is the example to follow.
   - A partition sits on a grid line and lists its doorway slots in `doors`.
   - It blocks walking except at those doorways (`wallBetween`), and furniture can't straddle it.
   - Keep the tiles on both sides of each doorway clear.
   - Name the rooms in `areas`. Each area can have its own `floor`, and the room card shows which room the player is in.
8. **Outdoor shapes need ground data.** Set `outdoor: true` and give every row of `ground` the shape's full width. Build `mask` with `groundMask(ground)`, so water and planting beds are drawn but nobody walks on them. The letters and their rules come from `shared/ground.ts` (see "Outdoor ground lives in one table" below). Up high, set `wind` above 1 for a windier place. Use `decorThemes` to limit which shelves an owner can place, as balconies do.
9. **Indoor shapes say which sides face outdoors.** List them in `outside` (`'n'`, `'w'`, `'s'`, `'e'`). The other sides back onto neighbours or the rest of the building. A balcony door must be on an outside side, and the tests check that every indoor shape lists its outside sides.
   - **Windows are part of the building, not furniture.** Players can't buy, place or move them: window pieces are fixtures, and `checkWall` refuses them. Copies players owned from before are bought back for their old price (`boughtBack`), from the inventory at sign-in and from the walls when the room loads (`fitLayout`).
   - Put windows in the shape's `windows`, each on an outside side: in a real wall, or in the back wall along the south or east edge. Those in real walls are kept clear like doors (`wallFixtures`). With none listed for a south or east side, its back wall is glazed automatically.
   - A window seen from outside, lit as if somebody's home (the Court's Flat Window), marks its glow part `afterDark`: dark glass by day, lit after dusk, with the city's windows.
   - Every window uses `outsideWindow` unless it names its own `def`. Pick the style that suits the building: `sash-window` in the city and towns, `casement-window` for cottages, the Cabin Window for farms, portholes by the sea.
   - **What a window shows** comes from `faces`, which says whether each outside side looks onto the street or the back. The place's backdrop row turns that into a view (`views`, `outlook` in `shared/backdrops.ts`): the street opposite, gardens and roofs, the sea, or woods and fields.
   - Windows in the wall a balcony hangs off show from the balcony, in its wall, as outside windows that glow after dark (`windowsSeenFrom` in `shared/balcony.ts`). The balcony keeps those slots clear too. A north wall reads mirrored from outside, so a window just west of the door inside is just east of it outside.
   - Give each home a window beside its balcony door, within the balcony's width. The tests check that one shows.
10. **Homes are several rooms, joined by doors that say where they lead.** See "Homes, corridors and gardens" below.

An outdoor exit that continues into scenery can use a `threshold` on its doorway. Set the edge side and the width of the ground line, keep the exit tile clear, and leave a corresponding gap in the hedge or railing. The village high streets (`shared/village.ts`) use these at the ends of the road.

Each high-street frontage gets a distinct interior ID and a paired `building` and `street` link. Keep the walking tile outside the model's doorway clear. Add or update the room's furnishings in `shared/villageInteriors.ts`. These rooms open from the street rather than having separate map pins.

Give each retail furniture piece, paid material, pet or shop garment one stock entry in `shared/shops.ts`. Prices, availability and reward sources stay in the catalogue definitions. A shop needs a public interior linked from its street and a reachable Shop Counter.

Acre can save a shared location's furniture and materials from **Debug → Edit a location**. Its JSON in `server/data/location-layouts/` takes precedence over the seeded furniture and materials when the server starts. Keep the JSON with the project and check it when a change to the code moves doors, alters the shape or changes the default furniture.

Define the shop's façade windows in `shared/furniture/village.ts` so the inside and outside use the same bays. Give each floor visible on the façade a furnished room and link two-storey shops through the stairs. Give each shop a named keeper in `shared/shops.ts` and keep their tile behind the counter clear. The counter (`SHOP_COUNTER_TILE`) stands beside the entrance, not in front of it.

### Checking a new location

- **Furniture:** open `/?showroom&theme=<theme>` and press Q/E through all four views.
- **Rooms:** walk in, and press the rotate button four times from the door and from the middle. With interior walls, also stand just behind each wall. Each time, check that:
  - the player stays visible
  - nothing tall is left solid in front of them
  - walls facing the camera are stubs
  - no unfinished back faces or bare edges show
- Register a new shared space in `PUBLIC_LAYOUTS` (`shared/rooms.ts`). The server seeds it from that list, and `tests/rooms.test.ts` automatically checks that:
  - every fixed piece and wall item fits
  - every material exists
  - the door tile is open
  - every open tile can be reached from the door

  The same file checks the shape rules for every room: rule 1, ground data, water and beds off the walkable mask, and areas that don't overlap.
- Run `npm test`, and `npm run visual` (see [visual-checks.md](visual-checks.md)).

## Homes, corridors and gardens

A home is a set of rooms (`docs/plan-homes.md`):
- **City flats** (`shared/houses.ts: flat`) are one bay wide, on any floor from the first to the one under the roof (`floorsIn`, `Address.floor`; missing means the second). New players start in one in Pebble Court's own block (`STARTER_PLACE`, `hasFlats`); the old starter studio is retired, and a home saved with it becomes a flat when it loads (`RETIRED_SHAPES`). A street flat has its front door north onto the corridor and its balcony south over the street; a back flat (`HouseDef.back`) is the other way round, over the inside of the block. A home's `address.side` says which, and its shape follows it (`shapeForSide`).
- **Corridors** (`shared/corridor.ts`) are shared by the flats on a floor: one per floor of each city building (`corridor:<place>:<building>:<floor>`), made on first use, owned by nobody. Each flat's door is in line with that flat's front door, with the home's name on a plate. A locked home's door stays shut. The lift at the end opens the "where to?" panel, which lists the building's other floors first.
- **Houses** have a front door north (`to: 'out'`, the "where to?" panel), a glazed back door south to their garden or yard (`HouseDef.garden`), and stairs up the west wall to an upstairs (`HouseDef.upstairs`) on the same footprint. A terraced house keeps a balcony, off its upstairs.
- **The Common Room** (`shared/commonRoom.ts`) is each place's social space, made when the server starts. It's on the "where to?" panel and on the map. Each takes its place's floor and walls and a few local pieces (`LOCAL`: a stove in a village, a clock in a market town, a lighthouse lamp by the sea); rooms saved before that trade the shared pieces in once.

How the pieces fit:
- **Doors say where they lead.** Every door in a shape has a `to` (`DoorTo`): `out`, `lift`, `corridor`, `flat`, `balcony`, `garden`, `home`, `upstairs` or `downstairs`. `doorways(shape)` lists the front door and `doors`. The server turns each into a room for this home and player (`linksFor` in `server/game.ts`) and sends them with the room (`RoomSnapshot.links`, `shared/links.ts`). The HUD's buttons, clicks on doors, `useLink` and `walkThrough` (`client/src/ui/doorway.ts`) and the arrival door (`arrivalDoor`) all read the links. Add a new kind of door by adding it to `DoorTo` and to `linksFor`, not by checking room ids in the client.
- **A home's other rooms** (`annexOf`, `annexIdFor` in `shared/balcony.ts`) are its balcony, garden and upstairs. Each is owned with the home, visited on its terms, hidden from the directory, made the first time anyone goes in (`newAnnex`), takes the home's address, and is packed up by `rehouse`.
- **Stairs** are a shape's `stairs` (`{ x, z, dir }`, the tile in front and the way they climb) plus a door with `wall: 'stairs'`. Downstairs they block their three tiles. Upstairs, `down: true` makes the same tiles a stairwell open to the floor below, and you arrive on the landing beyond the top step (`stairLanding`). Keep the stairs against a real wall: they're tall, and they drop with it.
- **Gardens** are outdoor shapes with `backdrop: 'garden'`: a ground-level backdrop (`level: 'ground'`) with the house behind and the neighbours' gardens either side. A place's row names its garden view in `garden`, and the garden borrows the place's bays and facade.
- **Redesigning a room is safe.** `fitLayout` places every saved piece again, in order, whenever a room loads. Anything that no longer fits goes back to the owner's inventory, with whatever stood on it. So when a shape changes, check the old layout still loads (`a home saved before its redesign...` in `tests/rooms.test.ts`); there's no migration to write.
- **Previewing.** In the showroom: `&house=home-flat-back`, `&house=corridor`, `&house=common-room`, `&house=upstairs-cottage`, `&house=garden-cottage&place=thistle-end`, and `&house=balcony&place=marrowgate&side=back` for a back balcony.

## Outdoor ground lives in one table

Every kind of outdoor ground is a row in `GROUND` in `shared/ground.ts`. Grass, meadow, cobbles, flagstones, gravel, dirt, decking, sand, water, stepping stones, flower beds and vegetable patches are all there. Each row sets the rules:
- whether people can walk on it
- how often puddles gather
- whether grass and insects grow there
- whether it's water, and whether that water has stepping stones
- whether its soil is drawn raised

The mask, the renderer and the weather all read these rules. Never check a ground letter by hand. Ask the table, with `groundAtTile(shape, x, z)` or `GROUND[letter]`.

- **Laying out an area.** Write its `ground` rows in letters from the table, and set `mask: groundMask(ground)`. Don't list walkable letters yourself.
- **Adding a kind.** It takes three steps:
  1. Add its letter to `GroundKind`.
  2. Add a row to `GROUND`.
  3. Add a texture recipe to `groundTexture` in `client/src/render/textures.ts`. The build fails if a kind has no recipe.
- **What the tests check.** `tests/rooms.test.ts`:
  - checks the table's rules: only water with stepping stones is walkable, puddles only form where people walk, and raised soil isn't walked on
  - checks every area's letters and mask against the table
  - fails if a kind isn't laid out in any area, so put each new kind somewhere
