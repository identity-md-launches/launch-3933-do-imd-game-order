// Tiny software stand-in for the Canvas 2D calls src/render.js makes, so Node can draw a frame
// of the game without a browser (used by tools/make-cover.mjs). Antialiased by 4x4 supersampling.
const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export class SoftCanvas {
  constructor(w, h, bg = "#ffffff") {
    this.w = w; this.h = h; this.px = new Uint8Array(w * h * 3);
    const [r, g, b] = hex(bg); this.bg = [r, g, b];
    for (let i = 0; i < w * h; i++) { this.px[i * 3] = r; this.px[i * 3 + 1] = g; this.px[i * 3 + 2] = b; }
    this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.path = []; this.cur = null;
    this.fillStyle = "#000000"; this.strokeStyle = "#000000"; this.lineWidth = 1; this.lineCap = "butt"; this.globalAlpha = 1;
  }
  clearRect() { /* frame is painted fresh by the caller */ }
  save() { this.stack.push({ m: this.m.slice(), a: this.globalAlpha }); }
  restore() { const s = this.stack.pop(); if (s) { this.m = s.m; this.globalAlpha = s.a; } }
  translate(x, y) { const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
  rotate(t) { const [a, b, c, d] = this.m, cs = Math.cos(t), sn = Math.sin(t); this.m[0] = a * cs + c * sn; this.m[1] = b * cs + d * sn; this.m[2] = c * cs - a * sn; this.m[3] = d * cs - b * sn; }
  beginPath() { this.path = []; this.cur = null; }
  moveTo(x, y) { this.cur = [x, y]; }
  lineTo(x, y) { if (this.cur) this.path.push({ k: "seg", a: this.cur, b: [x, y] }); this.cur = [x, y]; }
  arc(x, y, r) { this.path.push({ k: "circle", x, y, r }); }
  roundRect(x, y, w, h, r) { this.path.push({ k: "rrect", x, y, w, h, r: Math.min(r, w / 2, h / 2) }); }
  rect(x, y, w, h) { this.path.push({ k: "rrect", x, y, w, h, r: 0 }); }
  fillRect(x, y, w, h) { this.shape({ k: "rrect", x, y, w, h, r: 0 }, this.fillStyle); }
  fill() { for (const s of this.path) if (s.k !== "seg") this.shape(s, this.fillStyle); }
  stroke() {
    for (const s of this.path) {
      if (s.k === "seg") this.shape({ ...s, lw: this.lineWidth }, this.strokeStyle);
      else if (s.k === "circle") this.shape({ k: "ring", x: s.x, y: s.y, r: s.r, lw: this.lineWidth }, this.strokeStyle);
    }
  }
  inside(s, x, y) {
    if (s.k === "circle") return (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r;
    if (s.k === "ring") { const d = Math.hypot(x - s.x, y - s.y); return Math.abs(d - s.r) <= s.lw / 2; }
    if (s.k === "rrect") {
      if (x < s.x || y < s.y || x > s.x + s.w || y > s.y + s.h) return false;
      const cx = Math.min(Math.max(x, s.x + s.r), s.x + s.w - s.r), cy = Math.min(Math.max(y, s.y + s.r), s.y + s.h - s.r);
      return (x - cx) ** 2 + (y - cy) ** 2 <= s.r * s.r + 1e-9;
    }
    const [ax, ay] = s.a, [bx, by] = s.b, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= (s.lw / 2) ** 2;
  }
  bounds(s) {
    const pts = s.k === "seg" ? [[s.a[0] - s.lw, s.a[1] - s.lw], [s.b[0] + s.lw, s.b[1] + s.lw], [s.a[0] + s.lw, s.a[1] + s.lw], [s.b[0] - s.lw, s.b[1] - s.lw]]
      : s.k === "rrect" ? [[s.x, s.y], [s.x + s.w, s.y + s.h], [s.x + s.w, s.y], [s.x, s.y + s.h]]
      : [[s.x - s.r - (s.lw ?? 0), s.y - s.r - (s.lw ?? 0)], [s.x + s.r + (s.lw ?? 0), s.y + s.r + (s.lw ?? 0)], [s.x - s.r - (s.lw ?? 0), s.y + s.r + (s.lw ?? 0)], [s.x + s.r + (s.lw ?? 0), s.y - s.r - (s.lw ?? 0)]];
    const m = this.m, xs = pts.map(([x, y]) => m[0] * x + m[2] * y + m[4]), ys = pts.map(([x, y]) => m[1] * x + m[3] * y + m[5]);
    return [Math.max(0, Math.floor(Math.min(...xs)) - 1), Math.max(0, Math.floor(Math.min(...ys)) - 1), Math.min(this.w - 1, Math.ceil(Math.max(...xs)) + 1), Math.min(this.h - 1, Math.ceil(Math.max(...ys)) + 1)];
  }
  shape(s, color) {
    const [r, g, b] = hex(color), m = this.m, det = m[0] * m[3] - m[1] * m[2];
    const inv = [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
    const [x0, y0, x1, y1] = this.bounds(s);
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      let hit = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const X = px + (sx + 0.5) / 4 - m[4], Y = py + (sy + 0.5) / 4 - m[5];
        if (this.inside(s, inv[0] * X + inv[2] * Y, inv[1] * X + inv[3] * Y)) hit++;
      }
      if (!hit) continue;
      const a = (hit / 16) * this.globalAlpha, i = (py * this.w + px) * 3, p = this.px;
      p[i] = Math.round(p[i] + (r - p[i]) * a); p[i + 1] = Math.round(p[i + 1] + (g - p[i + 1]) * a); p[i + 2] = Math.round(p[i + 2] + (b - p[i + 2]) * a);
    }
  }
}
