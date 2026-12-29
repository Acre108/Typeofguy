# What each test file covers

Part of the [agent directions](../../AGENTS.md). File paths here start from the project's root.

- Tests live in `tests/*.test.ts`:
  - `rules`: catalogue, placement, economy and quizzes
  - `rooms`: shapes, doors and links, corridors, houses' gardens and stairs, Common Rooms, and `fitLayout`
  - `weather`
  - `minigames`
  - `pets`
  - `wardrobe`
  - `finishes`
  - `settlements`: resident caps, moving in, and addresses
  - `saves`: old saves still load, sign-in settles each player's rewards, and old homes get addresses
  - `backdrops`: the backdrop table, addresses and street life
  - `placeMaps`: maps of places, their houses and the spots on them
  - `blockMap`: the city's blocks, their kinds, the harbour front, and that no flat's balcony ever moves
  - `daytime`, `renderStyle`
  - `fit`: how things fit on screen, by rule: every door's leaf fills its frame and linings (`doorModel`), a balcony's wall is flush with its facade (`BLOCK_FACE`, `FACE_PLATE`), and nothing round a room left standing hides its floor from any of the four views (`cutSide`, `cutDrops`, against `cameraDirection`'s real sight lines). Build scenery cuts through `cutSide` and doors through `doorModel`, so the tests see them
  - `palette`: dusk partners, skin, and interface contrast
- Shared fixtures are in `tests/helpers.ts`. Use them rather than writing new ones:
  - `emptyLayout`, `testUser` and `addPlayer` for rooms and saved players
  - `signIn` to connect a player to a `Game` over a fake socket
  - `legacySave` for a real save from before the content expansion
  - `assertUniqueIds`
