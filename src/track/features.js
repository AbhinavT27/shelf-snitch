// Finds points worth following in a small grey picture, and gives each one a
// 256-bit fingerprint so the same point can be found again in another picture.
//
// The corner test is FAST-9 and the fingerprint is BRIEF: 256 yes-or-no
// questions of the form "is this spot brighter than that one?".

export const WIDTH = 384; // every picture is shrunk to this width before it is searched
const LEVELS = [1, 0.72, 0.52]; // three sizes, so stepping closer does not lose the match
const SHARE = [0.52, 0.29, 0.19];
const REACH = 13; // how far the questions look from the point
const EDGE = REACH + 3;

// The 256 questions: the same made-up but fixed pattern everywhere.
const PAIRS = (() => {
  let s = 0x2f6e2b1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const spot = () => { for (;;) { const v = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd()) * 5.4; if (Math.abs(v) <= REACH - 3) return v; } };
  return Float32Array.from({ length: 1024 }, spot);
})();
// The same pattern turned in steps of 6 degrees, for a camera held at a tilt.
const STEP = Math.PI / 30, turned = new Map();
function pattern(angle, w) {
  const n = Math.round(angle / STEP), key = `${n}/${w}`;
  if (!turned.has(key)) {
    const c = Math.cos(n * STEP), t = Math.sin(n * STEP), out = new Int32Array(512);
    for (let i = 0; i < 512; i++) { const x = PAIRS[i * 2], y = PAIRS[i * 2 + 1]; out[i] = Math.round(x * t + y * c) * w + Math.round(x * c - y * t); }
    turned.set(key, out);
  }
  return turned.get(key);
}

/** RGBA pixels -> one grey byte each. */
export function grey(rgba, out = new Uint8Array(rgba.length >> 2)) {
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

function shrink(src, w, h, W, H) {
  const out = new Uint8Array(W * H), kx = w / W, ky = h / H;
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1.001, Math.max(0, (y + 0.5) * ky - 0.5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1.001, Math.max(0, (x + 0.5) * kx - 0.5)), x0 = fx | 0, tx = fx - x0, i = y0 * w + x0;
      out[y * W + x] = (src[i] * (1 - tx) + src[i + 1] * tx) * (1 - ty) + (src[i + w] * (1 - tx) + src[i + w + 1] * tx) * ty;
    }
  }
  return out;
}

/** 5 by 5 average, so that one noisy pixel cannot flip an answer. */
function soften(src, w, h) {
  const mid = new Uint16Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const r = y * w; let s = src[r] * 3 + src[r + 1] + src[r + 2];
    for (let x = 0; x < w; x++) { mid[r + x] = s; s += src[r + Math.min(w - 1, x + 3)] - src[r + Math.max(0, x - 2)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = mid[x] * 3 + mid[x + w] + mid[x + 2 * w];
    for (let y = 0; y < h; y++) { out[y * w + x] = s / 25; s += mid[Math.min(h - 1, y + 3) * w + x] - mid[Math.max(0, y - 2) * w + x]; }
  }
  return out;
}

const RING = [[0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3]];

// For each of the 65,536 ways a ring can be lit: are nine in a row lit?
const NINE = (() => {
  const t = new Uint8Array(65536);
  for (let m = 0; m < 65536; m++) { let v = m | (m << 16), r = v; for (let k = 1; k < 9; k++) r &= v >>> k; t[m] = (r & 0xffff) ? 1 : 0; }
  return t;
})();

/** Corners as [x, y, strength], strongest few of every small tile so they cover the whole picture. */
function corners(g, w, h, want) {
  const o = Int32Array.from(RING, ([x, y]) => y * w + x), score = new Int32Array(w * h), T = 9;
  const n = o[0], e = o[4], s8 = o[8], q = o[12];
  for (let y = EDGE; y < h - EDGE; y++) for (let x = EDGE, i = y * w + x; x < w - EDGE; x++, i++) {
    const c = g[i], hi = c + T, lo = c - T, a = g[i + n], b = g[i + s8], d = g[i + e], f = g[i + q];
    // nine in a row must take in one of each opposite pair
    const up = (a > hi || b > hi) && (d > hi || f > hi), dn = (a < lo || b < lo) && (d < lo || f < lo);
    if (!up && !dn) continue;
    let mu = 0, md = 0, su = 0, sd = 0;
    for (let k = 0; k < 16; k++) {
      const v = g[i + o[k]];
      if (v > hi) { mu |= 1 << k; su += v - hi; } else if (v < lo) { md |= 1 << k; sd += lo - v; }
    }
    if (NINE[mu]) score[i] = su;
    if (NINE[md] && sd > score[i]) score[i] = sd;
  }
  const tile = 24, cols = Math.ceil(w / tile), rows = Math.ceil(h / tile), tiles = Array.from({ length: cols * rows }, () => []);
  for (let y = EDGE; y < h - EDGE; y++) for (let x = EDGE, i = y * w + x; x < w - EDGE; x++, i++) {
    const s = score[i];
    if (!s || s < score[i - 1] || s < score[i - w] || s < score[i - w - 1] || s < score[i - w + 1] || s <= score[i + 1] || s <= score[i + w] || s <= score[i + w + 1] || s <= score[i + w - 1]) continue;
    // a little finer than a pixel
    const sx = score[i - 1] + score[i + 1] + s, sy = score[i - w] + score[i + w] + s;
    tiles[((y / tile) | 0) * cols + ((x / tile) | 0)].push([x + (score[i + 1] - score[i - 1]) / sx, y + (score[i + w] - score[i - w]) / sy, s, i]);
  }
  for (const t of tiles) t.sort((p, q) => q[2] - p[2]);
  const out = [];
  for (let rank = 0; out.length < want; rank++) {
    const round = tiles.map((t) => t[rank]).filter(Boolean).sort((p, q) => q[2] - p[2]);
    if (!round.length) break;
    out.push(...round.slice(0, want - out.length));
  }
  return out;
}

/**
 * Everything worth following in one grey picture that is WIDTH wide.
 * `angle` is how far the camera is tilted, when that is known.
 */
export function find(g, w, h, { want = 520, angle = 0 } = {}) {
  const xs = [], ys = [], bits = [];
  LEVELS.forEach((k, n) => {
    const W = Math.round(w * k), H = Math.round(h * k), small = k === 1 ? g : shrink(g, w, h, W, H);
    const soft = soften(small, W, H), ask = pattern(angle, W);
    for (const [x, y, , i] of corners(small, W, H, Math.round(want * SHARE[n]))) {
      xs.push((x + 0.5) * w / W - 0.5); ys.push((y + 0.5) * h / H - 0.5);
      for (let word = 0; word < 8; word++) {
        let v = 0;
        for (let b = 0; b < 32; b++) { const q = (word * 32 + b) * 2; if (soft[i + ask[q]] < soft[i + ask[q + 1]]) v |= 1 << b; }
        bits.push(v);
      }
    }
  });
  return { n: xs.length, x: Float32Array.from(xs), y: Float32Array.from(ys), bits: Int32Array.from(bits), w, h };
}

/** How sharp a picture is: how strongly neighbours differ. Only compare pictures of the same size. */
export function sharpness(g, w, h) {
  let sum = 0, sq = 0, n = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1, i = y * w + 1; x < w - 1; x += 2, i += 2) {
    const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; sum += v; sq += v * v; n++;
  }
  return sq / n - (sum / n) ** 2;
}

/** Average brightness, 0 to 255. */
export function brightness(g) { let s = 0; for (let i = 0; i < g.length; i += 7) s += g[i]; return s / Math.ceil(g.length / 7); }
