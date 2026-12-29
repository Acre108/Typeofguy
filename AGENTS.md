# Agent directions

Notes for coding agents (Codex, Claude and others) working on Pebble Court. The README explains the game and how to run it.

## Read the topic before you change it

The detail lives in `docs/agents/`. Read the matching document before you start; its rules are as binding as the ones here.

| Before you change | Read |
|---|---|
| A room, home, shop, street or piece of furniture, doors, windows, or outdoor ground | [docs/agents/locations.md](docs/agents/locations.md) |
| The scenery round a room, addresses, a place's map, or butterflies and birds | [docs/agents/backdrops.md](docs/agents/backdrops.md) |
| Plants, seasons, colours or the interface's styles | [docs/agents/looks.md](docs/agents/looks.md) |
| A minigame, a table game, Werewolf or the post | [docs/agents/games.md](docs/agents/games.md) |
| Anything players see, before handing it over | [docs/agents/visual-checks.md](docs/agents/visual-checks.md) |
| Tests | [docs/agents/tests.md](docs/agents/tests.md) |

## Rules that always apply

- **Every location is seen from all four sides.** Players turn the view in 90° steps, so finish the backs and sides of everything, and put a room's walls only on its north and west edges.
- **Saved IDs are permanent:** furniture, materials, styles, colours, garments, finishes, quiz outcomes, postcards and addresses. Never rename, renumber or reuse one.
- **Rules live in tables.** Ask the table (`GROUND`, `BACKDROPS`, `AIR_DOODADS`, `ROLES`), and add a row to it. Don't check a letter or an id by hand.
- **The server decides.** Every request is validated on the server, and game state goes out only through the functions that hide what a player may not see.
- **Colours go through the palette:** `tone()` or `paletteTone()` in the renderer, tokens in `styles.css` in the interface.

## Where code goes

- `shared/` holds the rules and definitions both sides use. It never imports from `client/` or `server/`.
- `server/game.ts` holds the live game: who's connected, which rooms are loaded, and what they're sent. Player requests are handled in `server/handlers/`, one file per topic, and minigames in `server/minigames/`. A new request goes in `shared/protocol.ts` and its topic's handler file.
- `client/src/ui/hud.ts` puts the HUD together from the panels in `client/src/ui/hud/`. A new panel gets its own file there.

## Writing in-game text

Every button, toast, error, blurb, item description and sign follows [docs/house-style.md](docs/house-style.md). In short:
- Warm, plain and a bit wry, for a smart 30-year-old who may never have heard of TPOT. British spelling, sentence case, curly apostrophes.
- True, kind, useful and well-timed. Errors say what happened and what to do.
- At most one community in-joke per screen, never on safety, money or first-run screens, and never naming real people.
- Numbers come from the rules (constants such as `PET_LIMIT` and `KICK_BAN_MINUTES`), never hand-written.

## Writing quizzes

Personality quizzes live in `shared/personas/` and trivia in `server/data/trivia/`. Every new or edited quiz must meet the style guide in section 4 of [docs/plan-quizzes.md](docs/plan-quizzes.md). In short:
- Write for a smart 30-year-old: plain and warm, never pretentious or babyish.
- Personality answers describe behaviour, not the result's imagery: no snow in the Winter answer. Every option is a fair pick, with no obviously better answer.
- Trivia is pub-quiz hard, with believable wrong answers and checked facts.
- Run the review steps in section 4d before handing a quiz over.
- List every new quiz in the plans before handing it over: a row with its quality and rewards ratings in section 2 of `docs/plan-quizzes.md` (or its trivia table), and its keepsakes in `docs/plan-quiz-rewards.md`. Update the counts at the top of both. A quiz that isn't listed hasn't been reviewed.

Outcome IDs are permanent. If a quiz feeds Kiki & Bouba or Wordcel vs Shape Rotator (`shared/quizCombinations.ts`), check the vote table in section 3 of the plan whenever an outcome's meaning changes.

## Tests

- **Keep old saves loading.** Treat saved IDs (furniture, materials, styles, colours, garments, finishes, quiz outcomes) as permanent. When you add a field to a saved record, give it a default for records that don't have it. `tests/saves.test.ts` fails if an ID in `legacySave()` disappears. Don't regenerate the fixture to make that test pass.
- Test rules, not content. Work out prices, bonuses and counts from the definitions, and don't hard-code a number that changes whenever someone moves a bench.
- A test should be able to fail. Before relying on a new one, break the code it guards, check that the test fails, then put the code back.

## Working alongside other agents

Several agents often share this working tree at once. Re-read a file before editing it, and never revert changes you didn't make. When you change a shared file (`world.ts`, `game.ts`, `types.ts`, `hud.ts`), tell any other active sessions what you added.
