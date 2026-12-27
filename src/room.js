// @ts-check
// Pure room rules: no DOM, so Node tests and the level solver can use them.

/** @typedef {import("./levels.js").Level} Level */
/** @typedef {"up" | "down" | "left" | "right"} Dir */

export const T = Object.freeze({ VOID: 0, WALL: 1, DIRT: 2, WASHED: 3, MAT: 4, DOOR: 5 });

/** @type {Record<Dir, [number, number]>} */
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** @type {Dir[]} */
export const DIR_LIST = ["up", "down", "left", "right"];

/**
 * @typedef {{
 *   w: number, h: number, grid: Uint8Array, x: number, y: number,
 *   dirtLeft: number, dirtTotal: number, coins: Set<number>,
 *   battery: number, batteryMax: number, level: Level
 * }} Room
 */

/**
 * @param {Level} level
 * @param {Set<number>} [takenCoins] coin cells already collected this round
 * @returns {Room}
 */
export function createRoom(level, takenCoins) {
  const h = level.map.length;
  const w = level.map[0].length;
  const grid = new Uint8Array(w * h);
  let x = 0;
  let y = 0;
  let dirt = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const ch = level.map[j][i];
      const k = j * w + i;
      if (ch === "#") grid[k] = T.WALL;
      else if (ch === ".") { grid[k] = T.DIRT; dirt++; }
      else if (ch === "=") grid[k] = T.MAT;
      else if (ch === "R") { grid[k] = T.MAT; x = i; y = j; }
      else if (ch === "D") grid[k] = T.DOOR;
      else grid[k] = T.VOID;
    }
  }
  const coins = new Set(level.coins.map(([cx, cy]) => cy * w + cx).filter((k) => !takenCoins?.has(k)));
  return { w, h, grid, x, y, dirtLeft: dirt, dirtTotal: dirt, coins, battery: level.battery, batteryMax: level.battery, level };
}

/** @param {Room} room @param {number} x @param {number} y */
export function blocked(room, x, y) {
  if (x < 0 || y < 0 || x >= room.w || y >= room.h) return true;
  const t = room.grid[y * room.w + x];
  return t === T.VOID || t === T.WALL || (t === T.DOOR && room.dirtLeft > 0);
}

/**
 * Where a move in `dir` from (x, y) ends, without changing the room.
 * The robot stops on dirt (and scrubs it), on a mat, at an open door, or when the next tile is blocked.
 * On washed floor it keeps sliding.
 * @param {Room} room @param {Dir} dir @param {number} [x] @param {number} [y]
 * @returns {null | { path: [number, number][], x: number, y: number, scrub: boolean, exit: boolean }}
 */
export function simulate(room, dir, x = room.x, y = room.y) {
  const [dx, dy] = DIRS[dir];
  if (blocked(room, x + dx, y + dy)) return null;
  /** @type {[number, number][]} */
  const path = [];
  let scrub = false;
  let exit = false;
  for (;;) {
    x += dx;
    y += dy;
    path.push([x, y]);
    const t = room.grid[y * room.w + x];
    if (t === T.DOOR) { exit = true; break; }
    if (t === T.DIRT) { scrub = true; break; }
    if (t === T.MAT) break;
    if (blocked(room, x + dx, y + dy)) break;
  }
  return { path, x, y, scrub, exit };
}

/**
 * Apply a move. Costs one battery unit when the robot moves at all.
 * @param {Room} room @param {Dir} dir
 */
export function move(room, dir) {
  const sim = simulate(room, dir);
  if (!sim || room.battery <= 0) return null;
  room.battery -= 1;
  /** @type {number[]} */
  const coins = [];
  for (const [px, py] of sim.path) {
    const k = py * room.w + px;
    if (room.coins.delete(k)) coins.push(k);
  }
  room.x = sim.x;
  room.y = sim.y;
  if (sim.scrub) {
    room.grid[sim.y * room.w + sim.x] = T.WASHED;
    room.dirtLeft -= 1;
  }
  return { ...sim, coins };
}

/**
 * Can the room still be finished? Every move scrubs at most one tile and the exit
 * takes one more move, so the battery must cover that. Then search the positions the
 * robot can reach without scrubbing: if none of them leads onto dirt (or out through an
 * open door), the robot is stuck for good.
 * @param {Room} room
 * @returns {null | "battery" | "stuck"} why the room cannot be finished, or null
 */
export function deadEnd(room) {
  if (room.battery < room.dirtLeft + 1) return "battery";
  const seen = new Set([room.y * room.w + room.x]);
  const queue = [[room.x, room.y]];
  while (queue.length) {
    const [x, y] = /** @type {[number, number]} */ (queue.shift());
    for (const dir of DIR_LIST) {
      const sim = simulate(room, dir, x, y);
      if (!sim) continue;
      if (sim.scrub || sim.exit) return null;
      const k = sim.y * room.w + sim.x;
      if (!seen.has(k)) { seen.add(k); queue.push([sim.x, sim.y]); }
    }
  }
  return "stuck";
}
