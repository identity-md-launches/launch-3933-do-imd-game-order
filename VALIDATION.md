# Validation record

Worker's own record for the Robot Janitor build. It is not an independent certification.

## Scope and assumptions

- Product: one static page (`dist/index.html`) with a title screen, play screen, end screen and leave
  dialog, 8 rooms in `levels/`, the level validator and the cover picture.
- Stack: plain ES modules, CSS and a zero-dependency Node build (`tools/build.mjs`). The default
  Vite + React + TypeScript stack was not used. The build machine's disk had 3.7 to 9 MB free for
  the whole run, so no package (Vite, TypeScript, a browser library) could be installed. The game
  needs none: `package.json` has no dependencies and `package-lock.json` is the matching empty lock.
- Visual direction "Clean and simple" from the brief: light neutral page, flat tiles, one blue accent.
- Rounds: a round starts at the chosen room and runs through the later rooms. 3 retries per round.
  Coins and tasks count once per room per round, so restarts and repeated moves earn nothing extra.

## Commands and results (final source)

| Command | Result |
| --- | --- |
| `npm install --package-lock-only` | "up to date"; lockfile has no packages |
| `npm run check` (node --check on all 7 source and tool files) | exit 0 |
| `npm run validate` | `ok` for all 8 level files |
| `node tools/validate-level.mjs` on 9 broken files (id/file mismatch, unknown field, bad character, two R, coin on a wall, battery 0, ragged row, floor on the edge, 11 coins) | each printed the named problem and exited 1 |
| Breadth-first solver over (robot tile, washed tiles) for every room | all 8 solvable; fewest moves 15, 20, 26, 34, 37, 62, 49, 48; battery set to that plus 9 down to 4 |
| `node tools/make-cover.mjs` | `cover.webp` 1280x800, 23146 bytes; decoded back by an independent decoder written from the VP8L spec: 0 mismatched pixels against the source frame (checked before the last colour change; after it, the decode ran clean) |
| `npm run build` | `built dist/ with 8 levels, 83799 bytes` |
| `grep` for `http` and other `fetch(` calls in `dist/` | none: the only requests are `levels/index.json` and `levels/<id>.json`, relative |
| Typecheck | Not run. TypeScript is not installed and could not be (disk full). Sources carry `// @ts-check` and JSDoc types for a later `tsc --noEmit --allowJs --checkJs` run. |

### Interaction test

`test/scratch/dom-test.mjs` (scratch, not delivered) imports the built `dist/src/main.js` in Node with
a stand-in DOM made from the element ids in `dist/index.html`, a fake clock, and `fetch` reading
`dist/`. It dispatches the same events a player causes: clicks, `keydown`, pointer swipes, the dialog
closing. Results:

- `full`, 35 of 35: title shown first; 8 rooms listed from `levels/index.json`; one click on Start
  shows play and calls `PlayToEarn.start` once; every room cleared from the keyboard in order; the
  end screen says "Station spotless" with coins 53 and tasks 8; `PlayToEarn` totals start 1, coin 53,
  task 8, end 1; best score saved; Play again starts a new round at once (start 2); a pad button and
  a swipe each move the robot; R resets the room, uses a retry and keeps taken coins counted; Escape
  opens the leave dialog; Keep cleaning returns to play; Leave round reports `end` and shows the
  title; M mutes and the choice is stored; no unhandled errors.
- `edge`, 9 of 9, with stubbed level files: an index entry with a bad id is dropped; a broken level
  is skipped (logged) and the next valid room loads; leaving reports `end`; wasting moves triggers
  the "battery too low" dead end, uses each retry, then ends the round with "Round over" and exactly
  one more `end`.
- `nop2e`, 34 of 34: the same full run with `window.PlayToEarn` absent plays identically.

First run: 1 failure, in the test itself (it expected Reset to zero the coin count; the game keeps taken
coins on purpose). The test was corrected; the game was not changed for it.

## Browser checks and the design probe: not performed

No browser can start on this machine. The installed Chromium headless shell fails with
`error while loading shared libraries: libglib-2.0.so.0`, and there is no disk space to add it. So:

- `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` ran (also with
  `IMD_PLAYWRIGHT` set) and produced only a failed `render` check with that launch error. None of
  its 16 measurements were taken. No screenshots exist.
- Not performed: rendered layout at 320, 360, 390 and 1440 wide (overflow, wrapping, the first screen
  at 390), real touch, WebKit/Safari, focus ring visibility, console and resource checks in a page,
  frame rate, audio output, 200% zoom, screen reader, automated accessibility audit.
- What was looked at: `cover.webp`, drawn by the game's own `drawRoom()` through a software canvas
  (`tools/softcanvas.mjs`), shows the room, robot, coins, washed and dirty floor and the door as
  intended. That checks the renderer's drawing, not the page layout.
- Layout claims in DESIGN.md (fits 360 x 640, the two-column play layout from 900px) come from the
  CSS and arithmetic, not from a rendered page.

## Better Interface review

Guide: `.imd/reads/skills/better-interface/REFERENCE.md`, read in its workflow section and the core
principles of all six domains. Applied while building. The review was done on source only; every
"with a browser" check is unperformed for the reason above.

| Domain | Status | Covered | Unperformed |
| --- | --- | --- | --- |
| Accessibility | Checked (source) | Native buttons, radios, fieldset/legend, `dialog`; names on icon buttons and the pad; `aria-pressed` on mute; `:focus-visible` rings; `role="status"` toast for hints, task done, dead ends; reduced-motion guards in CSS and JS; 44px+ targets; one `main` | Keyboard tab walk in a browser, screen reader, audit, zoom |
| Layout | Checked (source) | Name at the leading edge, utilities at the trailing edge; no page scroll (fixed app, `overflow: hidden`); safe-area padding; content-driven breakpoints; pad beside the room on wide and short-landscape screens | Rendered widths, RTL mirror (no localisation in scope) |
| Writing | Checked | Verb buttons (Start, Play again, Choose a room, Reset room, Keep cleaning, Leave round); sentence case; plain dead-end and load-error messages that say what happens next; no em dashes or emoji in UI text | None needed |
| Typography | Checked (source) | 5 sizes (28/20/16/14/12), weights 400/600/700, one system family; line-height 1.1 headings, 1.5 body; `text-wrap` balance/pretty; tabular numbers on every changing value | Rendered wrapping and truncation |
| Colors | Checked (declared pairs measured) | WCAG ratios computed from the token values (`test/scratch/contrast.mjs`): all text pairs 5.56:1 or more; game-art pairs fixed below | Rendered pairs in a page |
| UI | Checked (source) | No border plus shadow on one surface, no cards in cards, no gradient text; named transitions only; inline SVG icons `aria-hidden`; disabled, pressed and hover states (hover gated by `(hover: hover)`); door state by shape and colour | Rendered states |

### Findings and fixes

| # | Sev. | Where | Finding | Fix and recheck |
| --- | --- | --- | --- | --- |
| 1 | Medium | `index.html:36`, `src/style.css:63` | `<main>` wrapped only the play screen, so the title and end screens had no main landmark | One `<main class="main">` now wraps all three screens; interaction tests rerun, all pass |
| 2 | Medium | `src/style.css:236` | The game canvas takes focus (`tabIndex` 0) but had no focus indicator | 3px accent ring inset on `:focus-visible` |
| 3 | Medium | `src/render.js:18`, `:117` | Shut door `#c0473b` on wall `#3d4a5a` was 1.81:1, below 3:1 for meaningful graphics | Door `#ef7a66` (3.29:1); its symbol switched from white (would be 2.75:1) to dark ink (5.98:1) |
| 4 | Medium | `src/render.js:21` | Coin edge `#b57d12` on dirt was 1.78:1 | Edge `#5c3b00`: 5.04:1 on dirt, 3.53:1 on mats, 9.12:1 on washed floor |
| 5 | Low | `src/render.js:19` | Open door `#23935f` on wall was low contrast | `#4cc38a` (4.08:1) with dark chevron (7.42:1) |
| 6 | Low | `src/render.js:41` | `roundRect` is missing in older browsers and would throw on every frame | Falls back to a square `rect` |
| 7 | Low | `tools/make-cover.mjs` | Cover had a green chip that meant nothing | Removed; cover regenerated and viewed |

Open, not fixed:

- Low, `index.html:23`: during play the visible title `h1` is hidden and the header name is a `p`, so
  the play screen has no visible `h1` (its section is labelled "Game").
- Fixed in the revision (was Low, `index.html:64`): the board canvas is now described by text built from
  the room state (`src/main.js:324` `describeBoard`), with a hidden row/column table.
- `index.html:11`: `og:image` is the relative `cover.webp`. Some link unfurlers need an absolute URL,
  and the final host is only known after publication.

## Revision: reviewer findings

Eight findings from an independent review were checked against the shipped code (HEAD `b4d9427`,
extracted to `test/scratch/old`) and against the new source and `dist/`. The test is
`test/scratch/run.mjs` with the stub DOM `test/scratch/dom.mjs` (scratch, not delivered). It loads
`src/main.js` with a fake clock, a `fetch` that logs every URL and can hold a response, a counting
`AudioContext` stub, a counting `PlayToEarn` stub and a stub `dialog` whose `close` event fires
asynchronously, as in browsers. Each scenario runs in its own Node process.

| Scenario | HEAD (old) | New source | New `dist/` |
| --- | --- | --- | --- |
| 1. Fetches before Start; M before any click | 3 failed: `index.json` then `supply-closet.json`, then `command-deck.json` on picking room 8; M twice made 1 AudioContext and 1 oscillator | 9 of 9 | 9 of 9 |
| 2. Room file held 3 s; board text; pagehide then pageshow (persisted) | 3 failed (no loading text, pad and Reset enabled, Battery 0); the test then stopped at the missing board description | 17 of 17 | 17 of 17 |
| 3. Room 8 by the reviewer's 48 moves, Menu opened during "Task done" | 1 failed: dialog still open over "Station spotless" | 6 of 6 | 6 of 6 |
| 4. `blocked.json` listed before room 1 | 3 failed: no warning, round stuck in the blocked room | 3 of 3 | 3 of 3 |

`node tools/validate-level.mjs` on the reviewer's `blocked.json` now prints `The robot start has no
reachable floor.` and exits 1. A map with battery 2 and 5 dirt prints the battery rule and exits 1. All 8
shipped levels still print `ok`. After the changes: `npm run check` exited 0, `npm run validate`
printed `ok` 8 times, `npm run build` printed `built dist/ with 8 levels, 89179 bytes`, and `cmp`
showed `dist/` matches the source.

Fixes, by file:

- `src/levels.js:116`: `checkLevel` rejects an `R` with no `.` or `=` next to it, with the requested
  message. `src/levels.js:143` also runs the game's own `deadEnd` on the opening position, so a start
  that cannot reach dirt, or a battery below the dirt plus one, is refused too. The build, the validator
  and the game all use this check, so play skips such a room.
- `src/main.js:138`, `index.html:41`: the menu shows `cover.webp` and a caption taken from the index entry.
  Room files are fetched only by `loadRoom` after Start.
- `src/main.js:233` `setLoading`: clears the board, shows "Loading room…" in the stage status, shows
  Battery as "–" and disables the pad and Reset until the room is ready or loading fails. Menu stays usable.
- `src/main.js:293`, `:586`: when a win or loss becomes final, the leave dialog closes and Play again
  gets focus. The dialog's close handler does nothing once the screen is no longer play.
- `src/main.js:600`: on `pageshow` with `persisted`, an inactive play screen returns to the room picker
  and refreshes the best score. The single `end` stays on `pagehide`.
- `index.html:39`: the how-to is now one sentence, as the reviewer proposed.
- `src/style.css:296`: in short landscape the toast gets its own 29px row above the board, and the
  canvas fills the space below, so it cannot cover a coin. This was checked against the CSS and its
  numbers only (14px x 1.5 line + 2 x 4px padding). Rendering was not checked, for the reason below.
- `src/main.js:324`, `index.html:65`: the board is labelled "Room board" and described by generated
  text plus a hidden table. Scenario 2 confirms the text changes from "column 2, row 2 … 13 of 13" to
  "column 4, row 2. 11 of 13 dirty tiles left" after two Right moves.
- `src/main.js:568`: M changes the mute state at any time but plays its tone only if a click has
  already unlocked audio. The first Start or speaker click (including Enter or Space on them) stays
  the audio activation.

Still not performed in the revision: the design probe and every rendered check. The probe printed that
Playwright is not installed. The cached Chromium headless shell is missing `libglib-2.0`, `libgobject-2.0`
and `libnspr4`, and the disk has about 3 MB free, so neither can be added. No typecheck was run, because
TypeScript is not installed.

## Completion

Incomplete for the stated scope. The game, levels, validator, cover, documentation and `dist/` export
are delivered. The build, level checks and scripted interaction tests passed. The required rendered
browser checks and the design probe could not run on this machine (missing `libglib-2.0` and no disk
space), and no typecheck could be installed. Those remain unperformed.
