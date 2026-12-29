# Minigames, Werewolf and the post

Part of the [agent directions](../../AGENTS.md). File paths here start from the project's root.

## Adding a minigame

Tag table furniture with `table: true` and set `surface` to the real tabletop height. Reversi, Go and Chess can be set out on any tagged table when a player is seated next to its footprint. A new table game adds its id to `BoardGameId` and `BOARD_GAMES` (`shared/commonRoom.ts`); the server checks every other game on the table through that list. Use the tag on tables with a usable playing surface. Shelves and display stands can have a `surface` for decorations without being game tables.

A new game needs three pieces:
1. **A listing in `shared/minigames.ts`.** Give it rules, a `winRule`, and a `card()` that writes the Play text from those rules. Never hand-write numbers into instructions.
2. **A server module in `server/minigames/`,** registered in `index.ts`. Keep its sessions in a `SessionStore`, so the shared lifecycle applies: one live session per player, paid once, swept after expiry, and released on disconnect. Pay through `grant()`.
3. **A screen,** registered in `client/src/games/registry.ts`.

The prize is a keepsake with `source: game('<id>', label)`, and its label quotes the winning threshold. `tests/minigames.test.ts` checks that the listing, the handlers and the prize agree.

## Werewolf and the post

Werewolf is the party game hosted in a room (`docs/plan-werewolf.md`). An evening game plays out in the room in minutes; a slow game gives each day a real 24 hours, takes night orders during the day, and at dusk runs the vote, then the night, then posts everyone a letter.

- **Rules live in `shared/werewolf.ts`.** Roles are rows in `ROLES` (side, night action, team, count, card), and nothing else names a role. Timings are `WEREWOLF_TIMINGS`. The engine functions take `now` and an `rng` and never read the clock themselves, so tests replay games exactly.
- **`viewFor` is the only way game state reaches a client.** It strips roles, orders and the seer's answers the viewer isn't entitled to. Don't send a `WerewolfGame` anywhere else.
- **The server (`server/werewolf.ts`, `WerewolfHall`)** saves each change with its letters and any keepsake in one transaction, runs every game's clock from the once-a-second tick, and catches up on missed deadlines at start-up. `server/game.ts` checks who's asking and where they stand: hosting is for your own home, a Common Room, the Court or the Roof Terrace; joining means being in the room; a block either way keeps two players out of the same game.
- **Evening games use room chat as the village channel.** `roomChatBlock` hushes players at night and once they've left; wolves and the graveyard talk in the panel.
- **The post (`shared/post.ts`, `server/post.ts`)** is general: any feature can send a player a letter. Letters show as a stack on the mat inside your front door (`World.setDoormat`) and open from the envelope on the HUD. Write `{at}` in a line for a time the reader sees in their own zone. Players write to each other too (`post.send`): to any resident by name, within `POST_PER_DAY` and `POST_PER_PERSON_PER_DAY`. A block either way stops letters both ways and hides the blocked writer's letters, and a player letter can be answered, reported or its writer blocked from the letter itself. A letter can be a postcard (`POSTCARDS`: saved ids, never rename one), which holds `POSTCARD_TEXT_MAX`. Owners pin letters and postcards to a Pinboard (`PINBOARD`, sold at the Chapel Lane post office) in their own room: each pin is a copy kept on the wall item (`PlacedWallItem.pins`, up to `PIN_LIMIT`), visitors read it by clicking the board, and `client/src/render/pinboard.ts` draws the notes. `tests/post.test.ts` covers it.
- **In the room,** `client/src/games/werewolfStage.ts` drops night over an evening game's night (`setGameNight`), shows players who've left as see-through figures (`World.setGhosts`), and puts vote tokens over heads.
- **Keepsakes** come with the first counted win and at each total in `WEREWOLF_MILESTONES` (5, 10, 50), counted in `UserData.werewolfWins`. A milestone prize is listed on the game (`MinigameDef.milestones`), and `tests/minigames.test.ts` checks its label quotes its total.
- **What the tests check.** `tests/werewolf.test.ts`: the deal for every size, no leaks through `viewFor`, both speeds' flow, ties and "nobody", the dusk order, private letters and reminders, quiet players, restart catch-up, and the keepsake paying once.
