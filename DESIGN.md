# Robot Janitor design

Clean and simple: a light station-grey page, white surfaces without borders or shadows for data,
one blue accent shared by the robot and the primary action, and flat, readable game tiles. Values
below are taken from `src/style.css` and `src/render.js`.

## Color tokens (`src/style.css`, `:root`)

| Token | Value | Role |
| --- | --- | --- |
| `--bg` | `#eef2f6` | Page background, disabled button fill |
| `--surface` | `#ffffff` | Buttons, HUD stats, end summary, room preview, dialog |
| `--ink` | `#17202b` | Text; toast background |
| `--ink-muted` | `#4b5768` | Secondary text, HUD labels, disabled text |
| `--line` | `#ccd5df` | Button borders, meter track, disabled primary fill |
| `--accent` | `#2563d0` | Primary button, chosen room, battery meter, focus ring |
| `--accent-hover` | `#1d50ad` | Primary button hover |
| `--accent-ink` | `#ffffff` | Text on accent |
| `--danger` | `#b3261e` | Low battery value and meter |
| `--coin` | `#f2b632` | Coin gold (declared for reference; the canvas uses the palette below) |

Measured text contrast (WCAG formula on the declared pairs): ink on page 14.61:1, muted on page
6.52:1, muted on white 7.34:1, white on accent 5.56:1, white on ink 16.43:1, danger on white 6.54:1.

### Game palette (`src/render.js`, `PALETTE`)

| Name | Value | Use |
| --- | --- | --- |
| `wall` / `wallTop` | `#3d4a5a` / `#56657a` | Walls with a lighter top edge |
| `dirt` / `speck` | `#cdb48a` / `#9c7f52` | Dirty floor with fixed specks |
| `washed` / `glint` | `#e6f6fd` / `#b9e3f5` | Washed, slippery floor with two glint strokes |
| `mat` / `matLine` | `#8f9aa6` / `#7a8591` | Rubber mat with grip ridges |
| `doorShut` / `doorOpen` | `#ef7a66` / `#4cc38a` | Door panel; dark bar when shut, dark chevron when open (shape and color both mark the state) |
| `coin` / `coinEdge` | `#f2b632` / `#5c3b00` | Coin face and edge |
| `robot` / `robotDark` | `#2563d0` / `#1a4797` | Robot body, brush strip, antenna |
| `face` / `eye` | `#ffffff` / `#10223f` | Face plate, eyes, door symbols |

Non-text pairs: shut door on wall 3.29:1, open door on wall 4.08:1, door symbol on door 5.98 and
7.42:1, coin edge on dirt 5.04:1, on mat 3.53:1, robot on washed floor 5.02:1.

## Typography

System UI stack: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`.
No web fonts. Weights 400, 600 (labels, buttons) and 700 (headings, values). Root smoothing set once.

| Token | Size | Used for |
| --- | --- | --- |
| `--fs-display` | 28px | `h1` title, end screen `h2` (line-height 1.1, letter-spacing -0.02em, `text-wrap: balance`) |
| `--fs-title` | 20px | Start button, dialog heading, end summary values |
| `--fs-body` | 16px | Body, buttons, header name, HUD values (line-height 1.5) |
| `--fs-small` | 14px | Notes, captions, legends, end summary labels, toast |
| `--fs-tiny` | 12px | HUD stat labels |

Changing numbers (HUD, best score, summary, room numbers) use `font-variant-numeric: tabular-nums`.

## Spacing, size and shape

Spacing steps `--space-1..5`: 4, 8, 12, 16, 24px. Screen gutters 16px. Radius 12px for the preview and
dialog (`--radius`), 8px for buttons, stats and the toast (`--radius-small`). Controls are at least
`--control` 44px square; the pad buttons are 56 x 52px (48 x 44px in short landscape). One shadow,
`--shadow`, only on the dialog, which has no border.

## Components

- **Header** (`.top`): game name at the leading edge during play, utilities at the trailing edge: sound
  toggle (`.icon-btn`, `aria-pressed`, speaker with waves or a cross) and Menu (play only).
- **Button** (`.btn`): white, 1px `--line` border, 600 weight; `.btn-primary` is accent-filled. Hover
  only on hover-capable pointers, 1px press nudge, 3px accent focus ring with 2px offset.
- **Title screen** (`.screen.title`): `h1`, one-sentence lede, a preview picture (`cover.webp`,
  `object-fit: contain`) with a caption naming the chosen room from `levels/index.json`, room
  picker, full-width Start, a note with best score and the controls. The menu fetches no room file.
- **Room picker** (`.rooms` fieldset, `.room-grid`): native radio inputs drawn as numbered 44px tiles;
  each has a hidden ": room name" for screen readers; the chosen one is accent-filled.
- **HUD** (`.hud`): room number and name, then five stats on white tiles (Battery with a meter, Coins,
  Tasks, Score, Retries). Battery turns `--danger` when it is within 4 moves of the dirt left.
- **Stage** (`.stage`): the room canvas, scaled to fit whole tiles, focusable, with `touch-action:
  none` for swipes. A **toast** (`role="status"`) shows hints, task done, dead-end and reset messages.
  The canvas is labelled "Room board" and described by a visually hidden summary (robot position,
  dirt left, battery, door state, coin positions, where each of the four moves ends) plus a hidden
  table of every tile by row and column. Both are rebuilt with the HUD after every move.
- **Loading state** (`.play.loading`): while a room file loads, the board is cleared, the toast says
  "Loading room…", Battery shows "–" in muted ink, and the pad and Reset are disabled. Menu stays usable.
- **Controls** (`.controls`): Reset room button and a four-button direction pad (`role="group"`,
  each button labelled "Move up" and so on).
- **End screen** (`.screen.end`): result heading, one line of what happened, a four-tile summary
  (Score, Best, Coins, Tasks), Play again (primary) and Choose a room.
- **Leave dialog** (`dialog.dialog`): native modal; "Keep cleaning" is focused first; Escape keeps
  playing; "Leave round" ends the round.

## Responsive behavior

- The app is a fixed full-window column (`.app`, `position: fixed; inset: 0`) with safe-area padding;
  `html` and `body` never scroll. Title and end screens scroll inside themselves only if the window
  is shorter than their content.
- Title and end screens are one centered column, max 560px. The preview picture flexes between 150
  and 340px tall, so the name, sentence, picker and Start fit a 360 x 640 phone.
- Play, narrow: HUD on top (the stats wrap below the room name when space runs out), room canvas
  fills the remaining height, Reset and the pad sit underneath for thumbs.
- Play, at least 900px wide and 520px tall: a two-column grid; the pad and Reset move to the right of
  the room so the room gets the full height. Max width 1100px.
- Short landscape (height 519px or less): same two-column play layout with a smaller pad and a
  tighter header; the title screen splits into two columns with the preview on the left. The stage
  becomes a grid: the toast sits in its own reserved row (one line, 29px, kept when it fades) above
  the board, so the message never covers a tile or coin. On other layouts the toast floats over the
  top of the board.
- The room is drawn at device pixel ratio (capped at 2) and re-fit on every frame, so resizing and
  rotating keep whole tiles.

## Motion and sound

The robot glides along its path (80ms plus 55ms per tile, at most 520ms) and tilts while sliding;
coins bob; grabbing a coin shows a ring and sparks; scrubbing shows blue droplets. With
`prefers-reduced-motion: reduce`, moves take 60ms, nothing bobs or tilts, there are no particles,
and CSS transitions are off. Transitions name their properties; there is no `transition: all`.
All sound is synthesised in `src/audio.js`: step, scrub, slide, bump, coin, door open, room clear,
fail and win. The mute choice is stored in `localStorage`.
