# Robot Janitor levels

Levels are data, not code. Each level is one file, `levels/<id>.json`, and `levels/index.json` lists
the levels in play order. The first screen builds its room picker from `levels/index.json` only. A
round starts at the chosen room and continues through the rooms after it in list order.

Check a level with plain Node before you add it:

```sh
node tools/validate-level.mjs levels/<id>.json
```

It prints `ok` and exits with 0, or prints the file and the problem and exits with 1. The rules live
in `src/levels.js`, and the game runs the same checks before it plays a level. A level that fails is
skipped: the game logs `Skipping level <id>: <problem>` in the console and moves on to the next room
in the list. `npm run build` refuses to build when any listed level fails.

## How a room plays

- The robot moves one way at a time (up, down, left, right). Each move uses 1 battery.
- Rolling onto a **dirty tile** (`.`) scrubs it and stops the robot there. The tile becomes washed.
- **Washed floor** is slippery: the robot keeps sliding until the next tile is a wall, a shut door or
  the edge of the room, or until it rolls onto a dirty tile or a mat.
- A **rubber mat** (`=`) always stops the robot. The robot starts on one (`R`).
- **Doors** (`D`) stay shut, and act as walls, until every dirty tile is clean. Rolling into an open door
  finishes the room. That is one task.
- **Coins** lie on tiles. The robot grabs a coin when it passes over it, sliding included. Each coin
  counts once per round; resetting a room does not bring taken coins back.
- The room is lost when the battery is below the dirty tiles left plus one (each move scrubs at most
  one tile and the exit takes one more move), or when no move can reach dirt or an open door. The
  round then spends a retry and resets the room. A round has 3 retries; the next loss ends it.

## `levels/<id>.json`

| Field | Type | Allowed | Meaning |
| --- | --- | --- | --- |
| `id` | text | 1 to 40 characters: lowercase `a-z`, digits `0-9`, single hyphens between them (`^[a-z0-9]+(-[a-z0-9]+)*$`). Must equal the file name without `.json`. | Level id. |
| `name` | text | 1 to 32 characters, not only spaces. | Shown in the picker, the HUD and the "Task done" message. |
| `battery` | whole number | 1 to 400 | Moves the robot may make in this room. Set it to the fewest moves that finish the room plus some slack. |
| `map` | list of text rows | 5 to 12 rows, every row the same width, 5 to 16 characters | The room, one character per tile, see the legend. |
| `coins` | list of `[column, row]` | 0 to 10 pairs of whole numbers counted from 0 at the top left; each on a `.` or `=` tile (not `R`), no duplicates | Coin positions. A coin on a dirty tile is always on the way; a coin on a mat may need a detour. |
| `hint` | text, optional | at most 90 characters | Shown when the room starts. Without it the game shows "Room N: name". |

No other fields are allowed; an unknown field fails the check, so typos do not slip through.

### Map legend

| Character | Tile |
| --- | --- |
| `#` | Wall |
| `.` | Dirty floor (must be scrubbed) |
| `=` | Rubber mat (stops a slide, never dirty) |
| `R` | Robot start, a rubber mat. Exactly one. |
| `D` | Exit door. 1 to 4 per map, each next to at least one floor tile. |
| ` ` (space) | Outside the room; works like a wall and is drawn as background |

More rules: the map needs 1 to 120 dirty tiles, and the outer edge may only hold `#`, `D` or space,
so the robot can never leave the map. The checker also plays the opening position with the game's own
rules, so a room that is lost before the first move is refused:

- At least one of the four tiles next to `R` must be `.` or `=`; otherwise it fails with
  `The robot start has no reachable floor.`
- `battery` must be at least the number of dirty tiles plus one.
- From `R`, some sequence of moves must reach a dirty tile (for example, a start on a mat island that
  touches no dirt fails).

### Complete example: `levels/laundry.json`

```json
{
  "id": "laundry",
  "name": "Laundry",
  "battery": 33,
  "map": [
    "##########",
    "#R...#...#",
    "#.#..=.#.#",
    "#...#....#",
    "#=.....#.#",
    "######D###"
  ],
  "coins": [
    [4, 1],
    [1, 2],
    [8, 2],
    [5, 3],
    [2, 4],
    [6, 4]
  ],
  "hint": "Grey mats stop a slide."
}
```

## `levels/index.json`

```json
{
  "levels": [
    { "id": "supply-closet", "name": "Supply closet" },
    { "id": "mess-hall", "name": "Mess hall" }
  ]
}
```

| Field | Allowed | Meaning |
| --- | --- | --- |
| `levels` | list, at most 50 entries | Play order. |
| `levels[].id` | same rule as a level `id`, no repeats | Names the file `levels/<id>.json`. |
| `levels[].name` | 1 to 32 characters | Shown in the picker before the level file is loaded. Keep it equal to the level's `name`. |

An entry with a bad or repeated id, or a bad name, is left out of the picker and logged.

## Designing a fair level

- Test that it can be finished. Every shipped room was solved by a breadth-first search over
  (robot tile, washed tiles), and its `battery` is the fewest moves plus a slack that shrinks from 9
  moves in room 1 to 4 in room 8.
- Rewards: a coin reports 10 DOITFORIMD to the arcade and a finished room 50, and a round pays at most
  1000. The 8 shipped rooms hold 53 coins and 8 tasks (530 + 400 = 930 for a full run). Keep new
  levels to about 5 to 9 coins.
- Make each room harder than the last: more dirt, longer slides, less battery slack.
