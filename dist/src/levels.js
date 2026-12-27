// @ts-check
// Level rules shared by the game (browser) and tools/validate-level.mjs (Node).
// Keep this file free of browser and Node APIs so both can import it.
import { createRoom, deadEnd } from "./room.js";

/**
 * @typedef {{ id: string, name: string, battery: number, map: string[], coins: [number, number][], hint?: string }} Level
 * @typedef {{ id: string, name: string }} IndexEntry
 */

export const LIMITS = Object.freeze({
  idPattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  idMax: 40,
  nameMax: 32,
  hintMax: 90,
  minWidth: 5,
  maxWidth: 16,
  minHeight: 5,
  maxHeight: 12,
  minBattery: 1,
  maxBattery: 400,
  maxCoins: 10,
  maxDoors: 4,
  minDirt: 1,
  maxDirt: 120,
  maxLevels: 50,
});

/** Map characters and what they mean. */
export const TILE_CHARS = Object.freeze({
  "#": "wall",
  ".": "dirty floor",
  "=": "rubber mat",
  R: "robot start (a rubber mat)",
  D: "exit door",
  " ": "outside the room (works like a wall)",
});

const FIELDS = ["id", "name", "battery", "map", "coins", "hint"];

/** @param {unknown} v */
const isInt = (v) => typeof v === "number" && Number.isInteger(v);

/**
 * Check one parsed level file.
 * @param {unknown} data parsed JSON
 * @param {string} [expectedId] id the file name says it has
 * @returns {{ ok: true, level: Level } | { ok: false, error: string }}
 */
export function checkLevel(data, expectedId) {
  const fail = (/** @type {string} */ error) => ({ ok: /** @type {false} */ (false), error });
  if (!data || typeof data !== "object" || Array.isArray(data)) return fail("the file must hold one JSON object");
  const d = /** @type {Record<string, unknown>} */ (data);
  for (const key of Object.keys(d)) {
    if (!FIELDS.includes(key)) return fail(`unknown field "${key}" (allowed: ${FIELDS.join(", ")})`);
  }
  if (typeof d.id !== "string" || !LIMITS.idPattern.test(d.id) || d.id.length > LIMITS.idMax) {
    return fail(`"id" must be 1-${LIMITS.idMax} lowercase letters, digits and single hyphens`);
  }
  if (expectedId !== undefined && d.id !== expectedId) return fail(`"id" is "${d.id}" but the file is named ${expectedId}.json`);
  if (typeof d.name !== "string" || d.name.trim().length === 0 || d.name.length > LIMITS.nameMax) {
    return fail(`"name" must be text of 1-${LIMITS.nameMax} characters`);
  }
  if (!isInt(d.battery) || /** @type {number} */ (d.battery) < LIMITS.minBattery || /** @type {number} */ (d.battery) > LIMITS.maxBattery) {
    return fail(`"battery" must be a whole number from ${LIMITS.minBattery} to ${LIMITS.maxBattery}`);
  }
  if (d.hint !== undefined && (typeof d.hint !== "string" || d.hint.length > LIMITS.hintMax)) {
    return fail(`"hint" must be text of at most ${LIMITS.hintMax} characters`);
  }

  const map = d.map;
  if (!Array.isArray(map) || map.length < LIMITS.minHeight || map.length > LIMITS.maxHeight) {
    return fail(`"map" must be a list of ${LIMITS.minHeight}-${LIMITS.maxHeight} rows`);
  }
  if (!map.every((r) => typeof r === "string")) return fail(`every "map" row must be text`);
  const rows = /** @type {string[]} */ (map);
  const width = rows[0].length;
  if (width < LIMITS.minWidth || width > LIMITS.maxWidth) return fail(`"map" rows must be ${LIMITS.minWidth}-${LIMITS.maxWidth} characters wide`);
  const height = rows.length;
  let robots = 0;
  let doors = 0;
  let dirt = 0;
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    if (row.length !== width) return fail(`"map" row ${y + 1} is ${row.length} wide; every row must be ${width} wide`);
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (!(ch in TILE_CHARS)) return fail(`"map" row ${y + 1} column ${x + 1} has "${ch}"; use only # . = R D and space`);
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      if (edge && (ch === "." || ch === "=" || ch === "R")) {
        return fail(`"map" row ${y + 1} column ${x + 1} is floor on the outer edge; the edge may hold only #, D or space`);
      }
      if (ch === "R") robots++;
      if (ch === "D") doors++;
      if (ch === ".") dirt++;
    }
  }
  if (robots !== 1) return fail(`"map" must have exactly one R (found ${robots})`);
  if (doors < 1 || doors > LIMITS.maxDoors) return fail(`"map" must have 1-${LIMITS.maxDoors} doors D (found ${doors})`);
  if (dirt < LIMITS.minDirt || dirt > LIMITS.maxDirt) return fail(`"map" must have ${LIMITS.minDirt}-${LIMITS.maxDirt} dirty tiles (found ${dirt})`);
  const floor = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && y >= 0 && x < width && y < height && ".=R".includes(rows[y][x]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rows[y][x] === "D" && !floor(x - 1, y) && !floor(x + 1, y) && !floor(x, y - 1) && !floor(x, y + 1)) {
        return fail(`the door at row ${y + 1} column ${x + 1} has no floor next to it`);
      }
    }
  }

  // The robot needs at least one tile it can roll onto at the start: a dirty tile or a mat.
  // R is never on the edge, so its four neighbours are inside the map.
  const ry = rows.findIndex((r) => r.includes("R"));
  const rx = rows[ry].indexOf("R");
  const roll = (/** @type {number} */ x, /** @type {number} */ y) => ".=".includes(rows[y][x]);
  if (!roll(rx - 1, ry) && !roll(rx + 1, ry) && !roll(rx, ry - 1) && !roll(rx, ry + 1)) {
    return fail("The robot start has no reachable floor.");
  }

  const coins = d.coins;
  if (!Array.isArray(coins) || coins.length > LIMITS.maxCoins) return fail(`"coins" must be a list of at most ${LIMITS.maxCoins} [column, row] pairs`);
  const seen = new Set();
  for (const c of coins) {
    if (!Array.isArray(c) || c.length !== 2 || !isInt(c[0]) || !isInt(c[1])) return fail(`each coin must be [column, row] with whole numbers counted from 0`);
    const [x, y] = c;
    if (x < 0 || y < 0 || x >= width || y >= height) return fail(`coin [${x}, ${y}] is outside the map`);
    const ch = rows[y][x];
    if (ch !== "." && ch !== "=") return fail(`coin [${x}, ${y}] sits on "${ch}"; coins go on dirty floor (.) or a mat (=)`);
    const key = `${x},${y}`;
    if (seen.has(key)) return fail(`coin [${x}, ${y}] is listed twice`);
    seen.add(key);
  }

  /** @type {Level} */
  const level = {
    id: d.id,
    name: d.name.trim(),
    battery: /** @type {number} */ (d.battery),
    map: rows.slice(),
    coins: /** @type {[number, number][]} */ (coins.map((c) => [c[0], c[1]])),
  };
  if (typeof d.hint === "string") level.hint = d.hint;
  // Play the opening position with the game's own rules: a room that is lost before the first move is refused.
  const why = deadEnd(createRoom(level));
  if (why === "battery") return fail(`"battery" must be at least the dirty tiles plus one (${dirt + 1}) to finish this map`);
  if (why === "stuck") return fail("the robot cannot reach any dirty tile from its start");
  return { ok: true, level };
}

/**
 * Check levels/index.json. Entries that break the rules are dropped, not fatal.
 * @param {unknown} data
 * @returns {{ entries: IndexEntry[], dropped: string[] }}
 */
export function checkIndex(data) {
  /** @type {IndexEntry[]} */
  const entries = [];
  /** @type {string[]} */
  const dropped = [];
  const list = data && typeof data === "object" && !Array.isArray(data) ? /** @type {Record<string, unknown>} */ (data).levels : undefined;
  if (!Array.isArray(list)) return { entries, dropped: ["index.json must be an object with a \"levels\" list"] };
  const ids = new Set();
  for (const item of list.slice(0, LIMITS.maxLevels)) {
    const e = /** @type {Record<string, unknown>} */ (item ?? {});
    if (typeof e.id !== "string" || !LIMITS.idPattern.test(e.id) || e.id.length > LIMITS.idMax || ids.has(e.id)) {
      dropped.push(`bad or repeated id: ${JSON.stringify(e.id)}`);
      continue;
    }
    if (typeof e.name !== "string" || e.name.trim().length === 0 || e.name.length > LIMITS.nameMax) {
      dropped.push(`${e.id}: name must be 1-${LIMITS.nameMax} characters`);
      continue;
    }
    ids.add(e.id);
    entries.push({ id: e.id, name: e.name.trim() });
  }
  return { entries, dropped };
}
