// Minimal lossless WebP (VP8L) encoder for opaque RGB images: no transforms, no color cache,
// one prefix-code group, LZ77 copies from the pixel to the left or the row above.
class Bits {
  constructor() { this.buf = []; this.acc = 0; this.n = 0; }
  put(v, n) { for (let i = 0; i < n; i++) { this.acc |= ((v >>> i) & 1) << this.n; if (++this.n === 8) { this.buf.push(this.acc); this.acc = 0; this.n = 0; } } }
  bytes() { if (this.n) this.buf.push(this.acc); return Uint8Array.from(this.buf); }
}

/** Huffman code lengths limited to `limit` bits. */
export function lengths(freq, limit) {
  let f = freq.slice();
  for (;;) {
    const nodes = []; f.forEach((c, s) => { if (c > 0) nodes.push({ c, s }); });
    const len = new Array(freq.length).fill(0);
    if (nodes.length === 1) { len[nodes[0].s] = 1; return len; }
    const heap = nodes.map((n) => ({ c: n.c, leaves: [n.s] }));
    while (heap.length > 1) {
      heap.sort((a, b) => a.c - b.c);
      const a = heap.shift(), b = heap.shift();
      for (const s of [...a.leaves, ...b.leaves]) len[s]++;
      heap.push({ c: a.c + b.c, leaves: [...a.leaves, ...b.leaves] });
    }
    if (Math.max(...len) <= limit) return len;
    f = f.map((c) => (c > 0 ? Math.max(1, c >> 1) + 1 : 0));
  }
}

/** Canonical codes, bit-reversed for an LSB-first stream. */
export function codes(len) {
  const max = Math.max(0, ...len), count = new Array(max + 1).fill(0), next = new Array(max + 2).fill(0);
  len.forEach((l) => { if (l) count[l]++; });
  let code = 0;
  for (let b = 1; b <= max; b++) { code = (code + count[b - 1]) << 1; next[b] = code; }
  return len.map((l) => { if (!l) return 0; let c = next[l]++, r = 0; for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; } return r; });
}

const ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

function writeCode(bw, freq) {
  const used = freq.map((c, s) => (c > 0 ? s : -1)).filter((s) => s >= 0);
  if (used.length <= 1) {
    const s = used[0] ?? 0;
    bw.put(1, 1); bw.put(0, 1);
    if (s < 2) { bw.put(0, 1); bw.put(s, 1); } else { bw.put(1, 1); bw.put(s, 8); }
    return { len: freq.map(() => 0), code: freq.map(() => 0) };
  }
  const len = lengths(freq, 15);
  const clFreq = new Array(19).fill(0);
  len.forEach((l) => clFreq[l]++);
  if (clFreq.filter((c) => c > 0).length < 2) clFreq[clFreq[0] ? 1 : 0]++;
  const clLen = lengths(clFreq, 7), clCode = codes(clLen);
  bw.put(0, 1);
  bw.put(19 - 4, 4);
  for (const s of ORDER) bw.put(clLen[s], 3);
  bw.put(0, 1);
  for (const l of len) bw.put(clCode[l], clLen[l]);
  return { len, code: codes(len) };
}

function prefix(v) {
  const d = v - 1;
  if (d < 4) return { p: d, n: 0, x: 0 };
  const h = 31 - Math.clz32(d), second = (d >> (h - 1)) & 1;
  return { p: 2 * h + second, n: h - 1, x: d & ((1 << (h - 1)) - 1) };
}

/** @param {Uint8Array} rgb @param {number} w @param {number} h */
export function encodeWebP(rgb, w, h) {
  const px = new Uint32Array(w * h);
  for (let i = 0; i < w * h; i++) px[i] = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2];
  const ops = [];
  for (let i = 0; i < px.length;) {
    let best = 0, code = 0;
    for (const [dist, dc] of [[w, 1], [1, 2]]) {
      if (i < dist) continue;
      let n = 0; while (n < 4096 && i + n < px.length && px[i + n] === px[i + n - dist]) n++;
      if (n > best) { best = n; code = dc; }
    }
    if (best >= 3) { ops.push({ len: best, code }); i += best; } else { ops.push({ lit: px[i] }); i++; }
  }
  const G = new Array(280).fill(0), R = new Array(256).fill(0), B = new Array(256).fill(0), A = new Array(256).fill(0), D = new Array(40).fill(0);
  for (const o of ops) {
    if (o.lit !== undefined) { G[(o.lit >> 8) & 255]++; R[(o.lit >> 16) & 255]++; B[o.lit & 255]++; A[255]++; }
    else { G[256 + prefix(o.len).p]++; D[prefix(o.code).p]++; }
  }
  const bw = new Bits();
  bw.put(0x2f, 8); bw.put(w - 1, 14); bw.put(h - 1, 14); bw.put(0, 1); bw.put(0, 3);
  bw.put(0, 1); // no transforms
  bw.put(0, 1); // no color cache
  bw.put(0, 1); // no meta prefix codes
  const cg = writeCode(bw, G), cr = writeCode(bw, R), cb = writeCode(bw, B), ca = writeCode(bw, A), cd = writeCode(bw, D);
  for (const o of ops) {
    if (o.lit !== undefined) {
      const g = (o.lit >> 8) & 255, r = (o.lit >> 16) & 255, b = o.lit & 255;
      bw.put(cg.code[g], cg.len[g]); bw.put(cr.code[r], cr.len[r]); bw.put(cb.code[b], cb.len[b]); bw.put(ca.code[255], ca.len[255]);
    } else {
      const L = prefix(o.len), s = 256 + L.p; bw.put(cg.code[s], cg.len[s]); bw.put(L.x, L.n);
      const Dp = prefix(o.code); bw.put(cd.code[Dp.p], cd.len[Dp.p]); bw.put(Dp.x, Dp.n);
    }
  }
  const data = bw.bytes();
  const pad = data.length & 1;
  const out = new Uint8Array(20 + data.length + pad);
  const dv = new DataView(out.buffer);
  out.set([82, 73, 70, 70], 0); dv.setUint32(4, 12 + data.length + pad, true);
  out.set([87, 69, 66, 80, 86, 80, 56, 76], 8); dv.setUint32(16, data.length, true);
  out.set(data, 20);
  return out;
}
