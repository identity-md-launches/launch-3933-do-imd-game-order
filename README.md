# Robot Janitor

A tiny robot cleans a space station. Roll onto every dirty tile to scrub it, then roll out through
the door. Washed floor is slippery, so the robot slides until something stops it: plan your path
before you get stuck.

It is one static page with plain ES modules and relative URLs, no server and no network requests
beyond its own files. It works at a gateway subpath or under any folder.

## How to play

- **Goal:** scrub every dirty (brown) tile in the room. The red door turns green, then roll into it.
  Each finished room is a task; the next room is harder.
- **Slippery floor:** on washed (pale blue) floor the robot slides until it hits a wall, rolls onto
  dirt, or stops on a grey rubber mat.
- **Coins** lie on the floor. Roll or slide over them to grab them.
- **Battery:** every move uses 1. If the battery cannot cover the dirt left, or no move can reach dirt,
  the room is lost and a retry resets it. A round has 3 retries; losing with none left ends the round.
- **Score:** 10 per tile scrubbed, 25 per coin, 100 per room, plus 5 per battery left when you exit.
  Your best score is kept in this browser (`localStorage`).

## Controls

| Action | Keyboard | Mouse | Touch |
| --- | --- | --- | --- |
| Move | Arrow keys or W A S D | Click a tile in the direction to move, or the on-screen pad | Swipe on the room, tap toward a tile, or the pad |
| Reset room (uses a retry) | R | Reset room button | Reset room button |
| Mute or unmute | M | Speaker button, top right | Speaker button |
| Leave the round | Escape, then Leave round | Menu button, then Leave round | Menu button |
| Start, play again | Tab to the button, Enter | Start / Play again | Start / Play again |

Sound effects are made in code with Web Audio. Nothing plays before your first click: pressing M
before that changes the setting silently. With a screen reader, focus the room board: its description
names the robot's tile, the dirt left, the door, the coins and where each move ends, and a hidden
table lists every tile by row and column.

## Install, preview and rebuild

Needs Node 18 or newer. There are no package dependencies: the build is a small Node script.

```sh
npm install            # nothing to download; keeps package-lock.json in step
npm run build          # checks every level, then writes the static site to dist/
npm run preview        # serves dist/ at http://127.0.0.1:4173/ (Ctrl+C to stop)
```

Other scripts:

```sh
npm run check          # syntax-checks every source and tool file with node --check
npm run validate       # runs tools/validate-level.mjs on every levels/*.json file
node tools/validate-level.mjs levels/laundry.json   # check one level: prints ok, exit 0
node tools/make-cover.mjs                           # redraws cover.webp (1280x800) from a real room
```

`dist/` is committed and is what gets published. Rebuild it after any change to `index.html`,
`src/`, `levels/`, `favicon.svg` or `cover.webp`.

## Project layout

| Path | What |
| --- | --- |
| `index.html` | The page: title screen, play screen, end screen, leave dialog |
| `src/main.js` | Screens, input, rounds, scoring, PlayToEarn reports |
| `src/room.js` | Room rules (moves, sliding, scrubbing, coins, dead-end check); no DOM |
| `src/levels.js` | Level and index checks, shared by the game and the validator |
| `src/render.js` | Canvas drawing of rooms and the robot |
| `src/audio.js` | Sound effects synthesised with Web Audio |
| `src/style.css` | Layout and design tokens (see DESIGN.md) |
| `levels/` | `index.json` plus one JSON file per room (see LEVELS.md) |
| `tools/` | Build, validator, preview server, cover generator |
| `cover.webp`, `favicon.svg` | Arcade list picture and icon |
| `dist/` | Production export |

## Play to earn

The arcade that shows this game may put a `window.PlayToEarn` object on the page. The game calls
`window.PlayToEarn?.start()` when a round starts (also on Play again), `coin()` for each coin grabbed,
`task()` for each room finished, and `end()` once when a round ends: won, lost, left with the Menu
button, or the page closed. Without the object the game plays the same. The game holds no money, no
address and shows no token amounts. Coins count once per round (a reset does not respawn them) and
each room's task once, so repeating a move or waiting earns nothing. A full run of the 8 rooms holds
53 coins and 8 tasks.

## Validation

Results, the Better Interface review and limitations are in [VALIDATION.md](VALIDATION.md). In short:
the build, the level validator, syntax checks and a scripted play-through of every room (run against
`dist/` in Node with a stand-in DOM) passed, and a revision test covers the eight reviewer findings (see VALIDATION.md). No browser could start on the build machine, so rendered
checks (screenshots, the design probe, real touch and WebKit) were not performed.

## License

MIT, see [LICENSE](LICENSE). All art, sound, names and rooms are original to this project.
