// @ts-check
import { checkIndex, checkLevel } from "./levels.js";
import { createRoom, move, deadEnd, simulate, T, DIR_LIST } from "./room.js";
import { drawRoom, layout } from "./render.js";
import { sfx, unlock, setMuted, isMuted, isUnlocked } from "./audio.js";

/** @typedef {import("./levels.js").Level} Level */
/** @typedef {import("./levels.js").IndexEntry} IndexEntry */
/** @typedef {import("./room.js").Dir} Dir */
/** @typedef {import("./room.js").Room} Room */
/** @typedef {import("./render.js").Particle} Particle */

const BEST_KEY = "robot-janitor.best";
const MUTE_KEY = "robot-janitor.muted";
const POINTS = { scrub: 10, coin: 25, room: 100, battery: 5 };
const RETRIES = 3;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** @param {string} id */
const el = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const ui = {
  brand: el("brand"), sound: el("sound"), menu: el("menu"),
  title: el("title"), caption: el("room-caption"),
  rooms: /** @type {HTMLFieldSetElement} */ (el("rooms")), roomList: el("room-list"),
  start: /** @type {HTMLButtonElement} */ (el("start")), bestTitle: el("best-title"),
  play: el("play"), stage: el("stage"), canvas: /** @type {HTMLCanvasElement} */ (el("game")), toast: el("toast"),
  hudRoom: el("hud-room"), hudName: el("hud-name"), hudBattery: el("hud-battery"), hudMeter: el("hud-meter"),
  hudCoins: el("hud-coins"), hudTasks: el("hud-tasks"), hudScore: el("hud-score"), hudRetries: el("hud-retries"),
  reset: /** @type {HTMLButtonElement} */ (el("reset")),
  pad: /** @type {HTMLButtonElement[]} */ (Array.from(document.querySelectorAll(".pad-btn"))),
  boardDesc: el("board-desc"), boardHead: el("board-head"), boardBody: el("board-body"),
  end: el("end"), endTitle: el("end-title"), endText: el("end-text"),
  endScore: el("end-score"), endBest: el("end-best"), endCoins: el("end-coins"), endTasks: el("end-tasks"),
  again: el("again"), toTitle: el("to-title"),
  leave: /** @type {HTMLDialogElement} */ (el("leave")),
};

// The arcade adds window.PlayToEarn on its own page. Everywhere else it is missing and the game plays the same.
const earn = {
  start: () => { try { /** @type {any} */ (window).PlayToEarn?.start(); } catch (e) { console.warn(e); } },
  coin: () => { try { /** @type {any} */ (window).PlayToEarn?.coin(); } catch (e) { console.warn(e); } },
  task: () => { try { /** @type {any} */ (window).PlayToEarn?.task(); } catch (e) { console.warn(e); } },
  end: () => { try { /** @type {any} */ (window).PlayToEarn?.end(); } catch (e) { console.warn(e); } },
};

const store = {
  /** @param {string} k */ get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  /** @param {string} k @param {string} v */ set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } },
};

/** @type {IndexEntry[]} */
let entries = [];
/** @type {Map<string, Promise<Level | null>>} */
const levelCache = new Map();
let selected = 0;
/** @type {"loading" | "title" | "play" | "end"} */
let screen = "loading";
let best = Number(store.get(BEST_KEY)) || 0;

/**
 * @typedef {{ startIdx: number, idx: number, banked: number, roomPoints: number, coins: number, tasks: number,
 *   retries: number, taken: Set<number>, active: boolean, level: Level | null }} Round
 */
/** @type {Round | null} */
let round = null;
/** @type {Room | null} */
let room = null;
/** @type {null | { fromX: number, fromY: number, path: [number, number][], t0: number, dur: number, res: NonNullable<ReturnType<typeof move>> }} */
let anim = null;
/** @type {Dir | null} */
let queued = null;
/** @type {Particle[]} */
let particles = [];
let facing = 0;
let busy = false;
let toastTimer = 0;

// ---------- Levels ----------

/** @param {number} i */
function getLevel(i) {
  const e = entries[i];
  let p = levelCache.get(e.id);
  if (!p) {
    p = fetch(`levels/${e.id}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => {
        const res = checkLevel(data, e.id);
        if (res.ok) return res.level;
        console.warn(`Skipping level ${e.id}: ${res.error}`);
        return null;
      })
      .catch((err) => { console.warn(`Skipping level ${e.id}: ${err.message}`); return null; });
    levelCache.set(e.id, p);
  }
  return p;
}

async function loadIndex() {
  try {
    const r = await fetch("levels/index.json");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { entries: list, dropped } = checkIndex(await r.json());
    dropped.forEach((d) => console.warn(`levels/index.json: ${d}`));
    entries = list;
  } catch (err) {
    console.warn(err);
  }
  if (!entries.length) {
    ui.caption.textContent = "Unable to load the rooms. Reload the page to try again.";
    return;
  }
  ui.roomList.replaceChildren(...entries.map((e, i) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "room";
    input.value = String(i);
    input.checked = i === 0;
    input.addEventListener("change", () => selectRoom(i));
    const span = document.createElement("span");
    span.textContent = String(i + 1);
    const sr = document.createElement("i");
    sr.className = "sr";
    sr.textContent = `: ${e.name}`;
    label.append(input, span);
    span.append(sr);
    return label;
  }));
  ui.rooms.disabled = false;
  ui.start.disabled = false;
  screen = "title";
  selectRoom(0);
}

// The menu reads only levels/index.json. Room files are fetched by loadRoom() after Start.
/** @param {number} i */
function selectRoom(i) {
  selected = i;
  ui.caption.textContent = `Room ${i + 1}: ${entries[i].name}`;
}

/** @param {HTMLCanvasElement} canvas */
function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

// ---------- Screens ----------

/** @param {"title" | "play" | "end"} name */
function show(name) {
  screen = name;
  ui.title.hidden = name !== "title";
  ui.play.hidden = name !== "play";
  ui.end.hidden = name !== "end";
  ui.brand.hidden = name === "title";
  ui.menu.hidden = name !== "play";
}

function showTitle() {
  show("title");
  ui.bestTitle.textContent = String(best);
  const checked = /** @type {HTMLInputElement | null} */ (ui.roomList.querySelector("input:checked"));
  (checked ?? ui.start).focus();
}

function startRound() {
  if (!entries.length) return;
  unlock();
  sfx.click();
  if (round?.active) finishRound("left");
  round = { startIdx: selected, idx: selected, banked: 0, roomPoints: 0, coins: 0, tasks: 0, retries: RETRIES, taken: new Set(), active: true, level: null };
  earn.start();
  show("play");
  loadRoom(selected);
}

/** @param {number} i */
async function loadRoom(i) {
  if (!round) return;
  busy = true;
  anim = null;
  queued = null;
  particles = [];
  room = null;
  setLoading(true, i);
  const r = round;
  let idx = i;
  /** @type {Level | null} */
  let level = null;
  while (idx < entries.length) {
    level = await getLevel(idx);
    if (level) break;
    idx++;
  }
  if (round !== r || !r.active) return;
  if (!level) {
    setLoading(false);
    finishRound(r.tasks > 0 ? "won" : "lost", r.tasks > 0 ? "" : "No playable rooms are left after this one.");
    return;
  }
  r.idx = idx;
  r.level = level;
  r.taken = new Set();
  r.roomPoints = 0;
  room = createRoom(level);
  facing = 0;
  ui.hudRoom.textContent = `Room ${idx + 1}`;
  ui.hudName.textContent = level.name;
  setLoading(false);
  updateHud();
  toast(level.hint ?? `Room ${idx + 1}: ${level.name}`, 3200);
  busy = false;
  ui.canvas.focus({ preventScroll: true });
}

/**
 * While a room file loads: empty board, "Loading room…" in the stage status, no battery value,
 * movement and Reset disabled. Menu stays usable.
 * @param {boolean} on @param {number} [i] index of the room being loaded
 */
function setLoading(on, i = 0) {
  ui.play.classList.toggle("loading", on);
  ui.pad.forEach((b) => { b.disabled = on; });
  if (!on) return;
  ui.reset.disabled = true;
  const c = fitCanvas(ui.canvas);
  if (c) c.ctx.clearRect(0, 0, c.w, c.h);
  ui.hudRoom.textContent = `Room ${i + 1}`;
  ui.hudName.textContent = entries[i]?.name ?? "";
  ui.hudBattery.textContent = "–";
  ui.hudMeter.style.transform = "scaleX(0)";
  ui.hudBattery.closest(".battery")?.classList.remove("low");
  if (round) {
    ui.hudCoins.textContent = String(round.coins);
    ui.hudTasks.textContent = String(round.tasks);
    ui.hudScore.textContent = String(round.banked + round.roomPoints);
    ui.hudRetries.textContent = String(round.retries);
  }
  ui.boardDesc.textContent = "Loading room…";
  ui.boardHead.replaceChildren();
  ui.boardBody.replaceChildren();
  toast("Loading room…", 0);
}

function resetRoom() {
  if (!round?.level) return;
  room = createRoom(round.level, round.taken);
  round.roomPoints = round.taken.size * POINTS.coin;
  anim = null;
  queued = null;
  updateHud();
}

/**
 * @param {"won" | "lost" | "left"} kind
 * @param {string} [why]
 */
function finishRound(kind, why = "") {
  if (!round || !round.active) return;
  round.active = false;
  busy = false;
  anim = null;
  earn.end();
  const score = round.banked + round.roomPoints;
  const newBest = score > best;
  if (newBest) {
    best = score;
    store.set(BEST_KEY, String(best));
  }
  if (kind === "left") return;
  ui.endTitle.textContent = kind === "won" ? "Station spotless" : "Round over";
  const rooms = round.tasks === 1 ? "1 room" : `${round.tasks} rooms`;
  ui.endText.textContent = kind === "won"
    ? `You cleaned ${rooms} and reached the end of the station.${newBest ? " New best score." : ""}`
    : `${why} You cleaned ${rooms}.${newBest ? " New best score." : ""}`;
  ui.endScore.textContent = String(score);
  ui.endBest.textContent = String(best);
  ui.endCoins.textContent = String(round.coins);
  ui.endTasks.textContent = String(round.tasks);
  // The result is final: a leave question no longer applies, so it must not cover the results.
  if (ui.leave.open) ui.leave.close("stay");
  show("end");
  if (kind === "won") sfx.win();
  ui.again.focus();
}

function updateHud() {
  if (!round || !room) return;
  ui.hudBattery.textContent = String(room.battery);
  ui.hudMeter.style.transform = `scaleX(${room.battery / room.batteryMax})`;
  ui.hudBattery.closest(".battery")?.classList.toggle("low", room.battery < room.dirtLeft + 4);
  ui.hudCoins.textContent = String(round.coins);
  ui.hudTasks.textContent = String(round.tasks);
  ui.hudScore.textContent = String(round.banked + round.roomPoints);
  ui.hudRetries.textContent = String(round.retries);
  ui.reset.disabled = round.retries <= 0;
  describeBoard();
}

/** @param {number} k */
function tileText(k) {
  if (!room) return "";
  const t = room.grid[k];
  let s = t === T.WALL ? "wall" : t === T.DIRT ? "dirt" : t === T.WASHED ? "washed floor" : t === T.MAT ? "mat"
    : t === T.DOOR ? (room.dirtLeft > 0 ? "door, shut" : "door, open") : "outside";
  if (room.coins.has(k)) s += ", coin";
  if (k === room.y * room.w + room.x) s = `robot on ${s}`;
  return s;
}

/** Text version of the board for screen readers, built from the same state as the HUD. */
function describeBoard() {
  if (!room) return;
  const r = room;
  const where = (/** @type {number} */ x, /** @type {number} */ y) => `column ${x + 1}, row ${y + 1}`;
  const moves = DIR_LIST.map((d) => {
    const sim = simulate(r, d);
    if (!sim) return `${d}: blocked`;
    const end = tileText(sim.y * r.w + sim.x);
    return sim.path.length > 1 ? `${d}: slides ${sim.path.length} tiles to ${where(sim.x, sim.y)}, ${end}` : `${d}: ${end}`;
  });
  const coins = [...r.coins].map((k) => where(k % r.w, Math.floor(k / r.w)));
  ui.boardDesc.textContent = [
    `Robot at ${where(r.x, r.y)}.`,
    `${r.dirtLeft} of ${r.dirtTotal} dirty tiles left. Battery ${r.battery}.`,
    `Door ${r.dirtLeft > 0 ? "shut" : "open"}.`,
    coins.length ? `Coins at ${coins.join("; ")}.` : "No coins left.",
    `Moves: ${moves.join("; ")}.`,
  ].join(" ");
  const th = (/** @type {string} */ text, /** @type {string} */ scope) => {
    const c = document.createElement("th");
    c.scope = scope;
    c.textContent = text;
    return c;
  };
  ui.boardHead.replaceChildren(th("Row", "col"), ...Array.from({ length: r.w }, (_, x) => th(`Column ${x + 1}`, "col")));
  ui.boardBody.replaceChildren(...Array.from({ length: r.h }, (_, y) => {
    const tr = document.createElement("tr");
    tr.append(th(`Row ${y + 1}`, "row"));
    for (let x = 0; x < r.w; x++) {
      const td = document.createElement("td");
      td.textContent = tileText(y * r.w + x);
      tr.append(td);
    }
    return tr;
  }));
}

/** @param {string} text @param {number} [ms] how long to show it; 0 keeps it until the next message */
function toast(text, ms = 2200) {
  ui.toast.textContent = text;
  ui.toast.classList.add("show");
  clearTimeout(toastTimer);
  if (ms > 0) toastTimer = window.setTimeout(() => ui.toast.classList.remove("show"), ms);
}

// ---------- Moves ----------

/** @param {Dir} dir */
function tryMove(dir) {
  if (screen !== "play" || busy || !room || !round?.active) return;
  if (anim) { queued = dir; return; }
  unlock();
  const fromX = room.x;
  const fromY = room.y;
  if (dir === "left") facing = -1;
  else if (dir === "right") facing = 1;
  else facing = 0;
  const res = move(room, dir);
  if (!res) { sfx.bump(); return; }
  for (const k of res.coins) {
    round.coins++;
    round.taken.add(k);
    round.roomPoints += POINTS.coin;
    earn.coin();
    sfx.coin();
    burst(k % room.w + 0.5, Math.floor(k / room.w) + 0.5, "#f2b632", true);
  }
  if (res.path.length > 1) sfx.slide(res.path.length);
  else if (res.scrub) sfx.scrub();
  else sfx.step();
  const fast = reducedMotion.matches;
  anim = { fromX, fromY, path: res.path, t0: performance.now(), dur: fast ? 60 : Math.min(520, 80 + res.path.length * 55), res };
  updateHud();
}

/** @param {NonNullable<ReturnType<typeof move>>} res */
function afterMove(res) {
  if (!room || !round) return;
  if (res.scrub) {
    round.roomPoints += POINTS.scrub;
    burst(res.x + 0.5, res.y + 0.5, "#7cc8ea", false);
    if (room.dirtLeft === 0) {
      sfx.doorOpen();
      toast("Floor clean. The door is open.");
    }
  }
  updateHud();
  if (res.exit) return roomCleared();
  const why = deadEnd(room);
  if (why) return roomFailed(why);
  if (queued) {
    const d = queued;
    queued = null;
    tryMove(d);
  }
}

function roomCleared() {
  if (!round || !room) return;
  busy = true;
  queued = null;
  const bonus = POINTS.room + room.battery * POINTS.battery;
  round.tasks++;
  earn.task();
  round.banked += round.roomPoints + bonus;
  round.roomPoints = 0;
  sfx.clear();
  toast(`Task done: ${round.level?.name} is clean. Bonus ${bonus}.`, 1600);
  updateHud();
  const next = round.idx + 1;
  const r = round;
  setTimeout(() => {
    if (round !== r || !r.active) return;
    if (next < entries.length) loadRoom(next);
    else finishRound("won");
  }, 1400);
}

/** @param {"battery" | "stuck"} why */
function roomFailed(why) {
  if (!round) return;
  busy = true;
  queued = null;
  sfx.fail();
  const msg = why === "battery" ? "The battery is too low to finish this room." : "Stuck. The robot cannot reach the dirt that is left.";
  const r = round;
  if (r.retries > 0) {
    r.retries--;
    toast(`${msg} Using a retry.`, 2400);
    updateHud();
    setTimeout(() => {
      if (round !== r || !r.active) return;
      resetRoom();
      busy = false;
    }, 1500);
  } else {
    toast(msg, 2000);
    setTimeout(() => { if (round === r) finishRound("lost", msg); }, 1300);
  }
}

function manualReset() {
  if (screen !== "play" || busy || !round || round.retries <= 0) return;
  round.retries--;
  resetRoom();
  sfx.click();
  toast("Room reset. Coins you took stay taken.");
}

/** @param {number} x @param {number} y @param {string} color @param {boolean} ring */
function burst(x, y, color, ring) {
  if (reducedMotion.matches) return;
  if (ring) particles.push({ x, y, vx: 0, vy: 0, life: 0.45, max: 0.45, color, size: 0, ring: true });
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.5;
    const s = 1.2 + Math.random() * 1.4;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, max: 0.5, color, size: 0.05 + Math.random() * 0.04 });
  }
}

// ---------- Frame loop ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (screen === "play" && room) {
    let rx = room.x;
    let ry = room.y;
    let tilt = 0;
    if (anim) {
      const t = Math.min(1, (now - anim.t0) / anim.dur);
      const pts = [[anim.fromX, anim.fromY], ...anim.path];
      const f = t * (pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(f));
      const u = f - i;
      rx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u;
      ry = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u;
      if (anim.path.length > 1 && !reducedMotion.matches) tilt = Math.sin(t * Math.PI) * 0.18 * (facing || 1);
      if (t >= 1) {
        const res = anim.res;
        anim = null;
        rx = room.x;
        ry = room.y;
        afterMove(res);
      }
    }
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
    const c = fitCanvas(ui.canvas);
    if (c && room) drawRoom(c.ctx, room, { width: c.w, height: c.h, robotX: rx, robotY: ry, facing, time: now, particles, still: reducedMotion.matches, tilt });
  }
  requestAnimationFrame(frame);
}

// ---------- Input ----------

/** @type {Record<string, Dir>} */
const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right" };

window.addEventListener("keydown", (e) => {
  if (ui.leave.open || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "m" || e.key === "M") { toggleMute(true); return; }
  if (screen !== "play") return;
  const dir = KEYS[e.key];
  if (dir) { e.preventDefault(); tryMove(dir); return; }
  if (e.key === "r" || e.key === "R") { manualReset(); return; }
  if (e.key === "Escape") { e.preventDefault(); askLeave(); }
});

/** @type {{ x: number, y: number, id: number } | null} */
let press = null;
ui.canvas.addEventListener("pointerdown", (e) => {
  press = { x: e.clientX, y: e.clientY, id: e.pointerId };
  ui.canvas.setPointerCapture(e.pointerId);
});
ui.canvas.addEventListener("pointercancel", () => { press = null; });
ui.canvas.addEventListener("pointerup", (e) => {
  if (!press || press.id !== e.pointerId || !room) return;
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  press = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
    tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
    return;
  }
  // A tap moves toward the tapped tile.
  const rect = ui.canvas.getBoundingClientRect();
  const { ts, ox, oy } = layout(room, rect.width, rect.height);
  const tx = (e.clientX - rect.left - ox) / ts - (room.x + 0.5);
  const ty = (e.clientY - rect.top - oy) / ts - (room.y + 0.5);
  if (Math.max(Math.abs(tx), Math.abs(ty)) < 0.5) return;
  tryMove(Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? "right" : "left") : (ty > 0 ? "down" : "up"));
});

document.querySelectorAll(".pad-btn").forEach((b) => {
  b.addEventListener("click", () => tryMove(/** @type {Dir} */ (/** @type {HTMLElement} */ (b).dataset.dir)));
});

/** @param {boolean} [fromKey] the M shortcut: never the first sound, so it plays only once a click has unlocked audio */
function toggleMute(fromKey = false) {
  setMuted(!isMuted());
  store.set(MUTE_KEY, isMuted() ? "1" : "0");
  ui.sound.setAttribute("aria-pressed", String(isMuted()));
  if (isMuted()) return;
  if (!fromKey) unlock();
  if (isUnlocked()) sfx.click();
}

function askLeave() {
  if (screen !== "play") return;
  ui.leave.returnValue = "";
  ui.leave.showModal();
}

ui.sound.addEventListener("click", () => toggleMute());
ui.menu.addEventListener("click", askLeave);
ui.leave.addEventListener("close", () => {
  if (screen !== "play") return; // the round already ended and its results are showing
  if (ui.leave.returnValue === "leave") {
    finishRound("left");
    showTitle();
  } else {
    ui.canvas.focus({ preventScroll: true });
  }
});
ui.start.addEventListener("click", startRound);
ui.again.addEventListener("click", () => { selected = round?.startIdx ?? selected; startRound(); });
ui.toTitle.addEventListener("click", () => { sfx.click(); showTitle(); });
ui.reset.addEventListener("click", manualReset);
window.addEventListener("pagehide", () => { if (round?.active) finishRound("left"); });
// Back from the back-forward cache: a round reported as ended at pagehide cannot take moves, so return to the picker.
window.addEventListener("pageshow", (e) => {
  if (!e.persisted || screen !== "play" || round?.active) return;
  if (ui.leave.open) ui.leave.close("stay");
  showTitle();
});

ui.canvas.tabIndex = 0;
setMuted(store.get(MUTE_KEY) === "1");
ui.sound.setAttribute("aria-pressed", String(isMuted()));
ui.bestTitle.textContent = String(best);
requestAnimationFrame(frame);
loadIndex();

// Read-only hook for automated play tests.
Object.defineProperty(window, "__robotJanitor", {
  value: Object.freeze({ state: () => ({ screen, busy, animating: !!anim, room: room && { x: room.x, y: room.y, dirtLeft: room.dirtLeft, battery: room.battery }, round: round && { coins: round.coins, tasks: round.tasks, retries: round.retries, idx: round.idx, active: round.active } }) }),
});
