// @ts-check
// Canvas drawing for rooms. Flat shapes, a light palette and one blue robot.
import { T } from "./room.js";

/** @typedef {import("./room.js").Room} Room */
/** @typedef {{ x: number, y: number, vx: number, vy: number, life: number, max: number, color: string, size: number, ring?: boolean }} Particle */

export const PALETTE = {
  void: "#dde3ea",
  wall: "#3d4a5a",
  wallTop: "#56657a",
  dirt: "#cdb48a",
  speck: "#9c7f52",
  washed: "#e6f6fd",
  glint: "#b9e3f5",
  mat: "#8f9aa6",
  matLine: "#7a8591",
  doorShut: "#ef7a66",
  doorOpen: "#4cc38a",
  coin: "#f2b632",
  coinEdge: "#5c3b00",
  robot: "#2563d0",
  robotDark: "#1a4797",
  face: "#ffffff",
  eye: "#10223f",
};

/** Small deterministic hash so dirt specks stay put between frames. */
function hash(n) {
  n = (n ^ 61) ^ (n >>> 16);
  n = (n + (n << 3)) | 0;
  n = n ^ (n >>> 4);
  n = Math.imul(n, 0x27d4eb2d);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}

/** @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
function rr(c, x, y, w, h, r) {
  c.beginPath();
  // Older browsers lack roundRect; square corners keep the game playable there.
  if (typeof c.roundRect === "function") c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
}

/**
 * Fit the room inside a box.
 * @param {Room} room @param {number} width @param {number} height
 */
export function layout(room, width, height) {
  const ts = Math.max(8, Math.floor(Math.min(width / room.w, height / room.h)));
  return { ts, ox: Math.floor((width - ts * room.w) / 2), oy: Math.floor((height - ts * room.h) / 2) };
}

/**
 * @param {CanvasRenderingContext2D} c
 * @param {Room} room
 * @param {{ width: number, height: number, robotX?: number, robotY?: number, facing?: number, time?: number, particles?: Particle[], still?: boolean, tilt?: number }} o
 */
export function drawRoom(c, room, o) {
  const { ts, ox, oy } = layout(room, o.width, o.height);
  const time = o.still ? 0 : o.time ?? 0;
  c.clearRect(0, 0, o.width, o.height);
  const open = room.dirtLeft === 0;
  for (let y = 0; y < room.h; y++) {
    for (let x = 0; x < room.w; x++) {
      const k = y * room.w + x;
      const t = room.grid[k];
      const px = ox + x * ts;
      const py = oy + y * ts;
      if (t === T.VOID) continue;
      if (t === T.WALL) {
        c.fillStyle = PALETTE.wall;
        c.fillRect(px, py, ts, ts);
        c.fillStyle = PALETTE.wallTop;
        c.fillRect(px, py, ts, Math.max(2, ts * 0.12));
        continue;
      }
      if (t === T.DIRT) {
        c.fillStyle = PALETTE.dirt;
        c.fillRect(px, py, ts, ts);
        c.fillStyle = PALETTE.speck;
        for (let i = 0; i < 5; i++) {
          const sx = hash(k * 13 + i) * 0.8 + 0.1;
          const sy = hash(k * 29 + i * 7) * 0.8 + 0.1;
          c.beginPath();
          c.arc(px + sx * ts, py + sy * ts, ts * (0.04 + hash(k + i * 3) * 0.05), 0, Math.PI * 2);
          c.fill();
        }
      } else if (t === T.WASHED) {
        c.fillStyle = PALETTE.washed;
        c.fillRect(px, py, ts, ts);
        c.strokeStyle = PALETTE.glint;
        c.lineWidth = Math.max(1, ts * 0.06);
        c.beginPath();
        c.moveTo(px + ts * 0.2, py + ts * 0.55);
        c.lineTo(px + ts * 0.45, py + ts * 0.3);
        c.moveTo(px + ts * 0.5, py + ts * 0.8);
        c.lineTo(px + ts * 0.8, py + ts * 0.5);
        c.stroke();
      } else if (t === T.MAT) {
        c.fillStyle = PALETTE.mat;
        c.fillRect(px, py, ts, ts);
        c.strokeStyle = PALETTE.matLine;
        c.lineWidth = Math.max(1, ts * 0.05);
        c.beginPath();
        for (let i = 1; i < 4; i++) {
          c.moveTo(px + (ts * i) / 4, py + ts * 0.15);
          c.lineTo(px + (ts * i) / 4, py + ts * 0.85);
        }
        c.stroke();
      } else if (t === T.DOOR) {
        c.fillStyle = PALETTE.wall;
        c.fillRect(px, py, ts, ts);
        c.fillStyle = open ? PALETTE.doorOpen : PALETTE.doorShut;
        rr(c, px + ts * 0.1, py + ts * 0.1, ts * 0.8, ts * 0.8, ts * 0.12);
        c.fill();
        c.strokeStyle = PALETTE.eye;
        c.lineWidth = Math.max(1.5, ts * 0.08);
        c.lineCap = "round";
        c.beginPath();
        if (open) {
          // Chevron: the way out.
          c.moveTo(px + ts * 0.38, py + ts * 0.3);
          c.lineTo(px + ts * 0.62, py + ts * 0.5);
          c.lineTo(px + ts * 0.38, py + ts * 0.7);
        } else {
          // Bar: locked until every tile is clean.
          c.moveTo(px + ts * 0.3, py + ts * 0.5);
          c.lineTo(px + ts * 0.7, py + ts * 0.5);
        }
        c.stroke();
      }
    }
  }

  // Coins, with a slow bob unless motion is reduced.
  for (const k of room.coins) {
    const x = k % room.w;
    const y = Math.floor(k / room.w);
    const bob = o.still ? 0 : Math.sin(time / 300 + k) * ts * 0.04;
    const cx = ox + (x + 0.5) * ts;
    const cy = oy + (y + 0.5) * ts + bob;
    c.fillStyle = PALETTE.coinEdge;
    c.beginPath();
    c.arc(cx, cy, ts * 0.27, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = PALETTE.coin;
    c.beginPath();
    c.arc(cx, cy, ts * 0.21, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fff6d8";
    c.beginPath();
    c.arc(cx - ts * 0.07, cy - ts * 0.07, ts * 0.06, 0, Math.PI * 2);
    c.fill();
  }

  drawRobot(c, ox + ((o.robotX ?? room.x) + 0.5) * ts, oy + ((o.robotY ?? room.y) + 0.5) * ts, ts, o.facing ?? 0, o.tilt ?? 0);

  for (const p of o.particles ?? []) {
    const a = Math.max(0, p.life / p.max);
    c.globalAlpha = a;
    if (p.ring) {
      c.strokeStyle = p.color;
      c.lineWidth = Math.max(1.5, ts * 0.06);
      c.beginPath();
      c.arc(ox + p.x * ts, oy + p.y * ts, ts * (0.3 + (1 - a) * 0.5), 0, Math.PI * 2);
      c.stroke();
    } else {
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(ox + p.x * ts, oy + p.y * ts, ts * p.size, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.globalAlpha = 1;
  return { ts, ox, oy };
}

/**
 * @param {CanvasRenderingContext2D} c @param {number} cx @param {number} cy @param {number} ts
 * @param {number} facing -1 left, 1 right, 0 front @param {number} tilt
 */
function drawRobot(c, cx, cy, ts, facing, tilt) {
  c.save();
  c.translate(cx, cy);
  c.rotate(tilt);
  const s = ts * 0.78;
  // Brush strip
  c.fillStyle = PALETTE.robotDark;
  rr(c, -s * 0.42, s * 0.26, s * 0.84, s * 0.16, s * 0.08);
  c.fill();
  // Body
  c.fillStyle = PALETTE.robot;
  rr(c, -s * 0.4, -s * 0.36, s * 0.8, s * 0.68, s * 0.2);
  c.fill();
  // Antenna
  c.strokeStyle = PALETTE.robotDark;
  c.lineWidth = Math.max(1, s * 0.06);
  c.beginPath();
  c.moveTo(0, -s * 0.36);
  c.lineTo(0, -s * 0.5);
  c.stroke();
  c.fillStyle = PALETTE.coin;
  c.beginPath();
  c.arc(0, -s * 0.52, s * 0.07, 0, Math.PI * 2);
  c.fill();
  // Face plate and eyes
  c.fillStyle = PALETTE.face;
  rr(c, -s * 0.28, -s * 0.22, s * 0.56, s * 0.32, s * 0.12);
  c.fill();
  c.fillStyle = PALETTE.eye;
  const ex = facing * s * 0.07;
  c.beginPath();
  c.arc(-s * 0.11 + ex, -s * 0.06, s * 0.055, 0, Math.PI * 2);
  c.arc(s * 0.11 + ex, -s * 0.06, s * 0.055, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
