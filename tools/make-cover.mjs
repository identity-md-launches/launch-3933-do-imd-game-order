#!/usr/bin/env node
// Draws cover.webp (1280x800): a real frame of play in the Laundry room, made with the game's own
// level file, room rules and renderer. Runs in plain Node: node tools/make-cover.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { checkLevel } from "../src/levels.js";
import { createRoom, move } from "../src/room.js";
import { drawRoom, PALETTE } from "../src/render.js";
import { SoftCanvas } from "./softcanvas.mjs";
import { encodeWebP } from "./webp.mjs";

const W = 1280, H = 800;
const res = checkLevel(JSON.parse(readFileSync(new URL("../levels/laundry.json", import.meta.url), "utf8")), "laundry");
if (!res.ok) throw new Error(res.error);
const room = createRoom(res.level);
// First moves of a winning line: some floor washed, coins left to grab.
for (const d of ["down", "down", "up", "right", "right", "right", "down", "left", "down", "left", "down", "right", "right"]) move(room, d);

const c = new SoftCanvas(W, H, "#eef2f6");
// HUD strip, as in the game: battery meter and coin chip on white tiles.
c.fillStyle = "#ffffff";
c.beginPath(); c.roundRect(64, 48, 360, 64, 12); c.roundRect(440, 48, 160, 64, 12); c.fill();
c.fillStyle = "#ccd5df"; c.beginPath(); c.roundRect(88, 74, 312, 12, 6); c.fill();
c.fillStyle = PALETTE.robot; c.beginPath(); c.roundRect(88, 74, 312 * room.battery / room.batteryMax, 12, 6); c.fill();
c.fillStyle = PALETTE.coinEdge; c.beginPath(); c.arc(520, 80, 18); c.fill();
c.fillStyle = PALETTE.coin; c.beginPath(); c.arc(520, 80, 14); c.fill();
// The room.
c.save(); c.translate(64, 136);
drawRoom(/** @type {any} */ (c), room, { width: W - 128, height: H - 136 - 48, facing: 1, still: true });
c.restore();

const webp = encodeWebP(c.px, W, H);
writeFileSync(new URL("../cover.webp", import.meta.url), webp);
writeFileSync(process.env.COVER_RGB ?? "/dev/null", c.px);
console.log(`cover.webp ${W}x${H}, ${webp.length} bytes`);
