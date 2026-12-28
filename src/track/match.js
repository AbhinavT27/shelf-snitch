// Pairs up the points of two pictures, then finds the one camera movement
// that explains most of the pairs. The movement is a homography: nine numbers
// that say where any spot in one picture lands in the other.

const count = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };

/**
 * Pairs [i, j] of points that look alike in a and b. With `guess` (where a's
 * points should land in b) only nearby points are compared, which is quicker
 * and makes fewer mistakes.
 */
export function pairUp(a, b, { guess = null, near = 40, worst = 70, ratio = 0.82 } = {}) {
  const A = a.bits, B = b.bits, out = [];
  const backBest = new Int32Array(b.n).fill(999), backWho = new Int32Array(b.n).fill(-1);
  for (let i = 0; i < a.n; i++) {
    let px = 0, py = 0;
    if (guess) { [px, py] = move(guess, a.x[i], a.y[i]); if (!(px > -near && py > -near && px < b.w + near && py < b.h + near)) continue; }
    let best = 999, next = 999, who = -1; const p = i * 8;
    for (let j = 0; j < b.n; j++) {
      if (guess && (Math.abs(b.x[j] - px) > near || Math.abs(b.y[j] - py) > near)) continue;
      const q = j * 8;
      let d = count(A[p] ^ B[q]) + count(A[p + 1] ^ B[q + 1]) + count(A[p + 2] ^ B[q + 2]);
      if (d > next) continue;
      d += count(A[p + 3] ^ B[q + 3]) + count(A[p + 4] ^ B[q + 4]) + count(A[p + 5] ^ B[q + 5]) + count(A[p + 6] ^ B[q + 6]) + count(A[p + 7] ^ B[q + 7]);
      if (d < best) {
        // the same corner found at two sizes is not a rival
        if (who < 0 || Math.abs(b.x[j] - b.x[who]) > 3 || Math.abs(b.y[j] - b.y[who]) > 3) next = best;
        best = d; who = j;
      } else if (d < next && (Math.abs(b.x[j] - b.x[who]) > 3 || Math.abs(b.y[j] - b.y[who]) > 3)) next = d;
    }
    if (who < 0 || best > worst || best > ratio * next) continue;
    if (best < backBest[who]) { backBest[who] = best; backWho[who] = i; }
  }
  for (let j = 0; j < b.n; j++) if (backWho[j] >= 0) out.push([backWho[j], j]);
  return out;
}

/** Where (x, y) lands. */
export function move(H, x, y) { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; }

/** First b, then a. */
export function join(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
  const k = o[8] || 1e-12; return o.map((v) => v / k);
}
export function undo(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C || 1e-12;
  const o = [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / D);
  return o.map((v) => v / (o[8] || 1e-12));
}
export const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Solves an n by n system in place. Null when it has no single answer. */
function solve(M, v, n) {
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r * n + c]) > Math.abs(M[p * n + c])) p = r;
    if (Math.abs(M[p * n + c]) < 1e-10) return null;
    if (p !== c) { for (let k = c; k < n; k++) { const t = M[c * n + k]; M[c * n + k] = M[p * n + k]; M[p * n + k] = t; } const t = v[c]; v[c] = v[p]; v[p] = t; }
    for (let r = c + 1; r < n; r++) { const f = M[r * n + c] / M[c * n + c]; if (f) { for (let k = c; k < n; k++) M[r * n + k] -= f * M[c * n + k]; v[r] -= f * v[c]; } }
  }
  for (let r = n - 1; r >= 0; r--) { for (let k = r + 1; k < n; k++) v[r] -= M[r * n + k] * v[k]; v[r] /= M[r * n + r]; }
  return v;
}

/** The movement that best fits the chosen pairs, by least squares. Works in units of about 1 to stay accurate. */
function fit(a, b, pairs, chosen, S = 200) {
  const M = new Float64Array(64), v = new Float64Array(8), row = new Float64Array(8);
  const add = (t) => { for (let r = 0; r < 8; r++) if (row[r]) { for (let c = 0; c < 8; c++) M[r * 8 + c] += row[r] * row[c]; v[r] += row[r] * t; } };
  for (const n of chosen) {
    const [i, j] = pairs[n], x = a.x[i] / S - 1, y = a.y[i] / S - 0.5, X = b.x[j] / S - 1, Y = b.y[j] / S - 0.5;
    row.set([x, y, 1, 0, 0, 0, -x * X, -y * X]); add(X);
    row.set([0, 0, 0, x, y, 1, -x * Y, -y * Y]); add(Y);
  }
  const h = solve(M, v, 8); if (!h) return null;
  const T = [1 / S, 0, -1, 0, 1 / S, -0.5, 0, 0, 1], U = [S, 0, S, 0, S, S / 2, 0, 0, 1];
  return join(U, join([...h, 1], T));
}

/** A real camera cannot fold a picture over, or squash it flat. */
function sane(H, w, h) {
  const p = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => [...move(H, x, y), H[6] * x + H[7] * y + H[8]]);
  if (p.some((q) => q[2] < 0.25 || q[2] > 4)) return false;
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [p[i], p[(i + 1) % 4], p[(i + 2) % 4]];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const k = area / 2 / (w * h);
  return k > 0.12 && k < 8;
}

/**
 * Tries random sets of four pairs and keeps the movement most pairs agree
 * with. Gives { H, inliers }, or null when nothing convincing is there.
 */
export function movement(a, b, pairs, { slack = 3, tries = 260, least = 14 } = {}) {
  const n = pairs.length; if (n < least) return null;
  let s = 7919 + n * 31; const pick = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; };
  const agree = (H, r) => {
    const out = [], rr = r * r;
    for (let k = 0; k < n; k++) {
      const [i, j] = pairs[k], x = a.x[i], y = a.y[i], w = H[6] * x + H[7] * y + H[8];
      if (w <= 0) continue;
      const dx = (H[0] * x + H[1] * y + H[2]) / w - b.x[j], dy = (H[3] * x + H[4] * y + H[5]) / w - b.y[j];
      if (dx * dx + dy * dy < rr) out.push(k);
    }
    return out;
  };
  let best = [], H = null, left = tries;
  for (let t = 0; t < left; t++) {
    const four = new Set([pick(), pick(), pick(), pick()]); if (four.size < 4) continue;
    const g = fit(a, b, pairs, four); if (!g || !sane(g, a.w, a.h)) continue;
    const ok = agree(g, slack);
    if (ok.length > best.length) { best = ok; H = g; const p = (ok.length / n) ** 4; left = Math.min(tries, t + 1 + Math.ceil(Math.log(0.005) / Math.log(1 - Math.min(0.9999, p) + 1e-9))); }
  }
  if (best.length < least) return null;
  for (let k = 0; k < 3; k++) { const g = fit(a, b, pairs, best); if (!g || !sane(g, a.w, a.h)) break; const ok = agree(g, slack); if (ok.length < best.length * 0.9) break; H = g; best = ok; }
  return best.length >= least && best.length > n * 0.2 ? { H, inliers: best.map((k) => pairs[k]) } : null;
}

/** The displacement most neighbours agree on, those close by counting most. `e` holds [dx, dy, distance]. Null when they do not agree. */
function agree(e, soft, least) {
  let best = null, most = 0;
  const pull = e.map(([, , r]) => Math.exp(-((r / soft) ** 2)));
  for (const [x, y] of e) {
    let n = 0, w = 0, sx = 0, sy = 0;
    e.forEach(([p, q], k) => { if ((p - x) ** 2 + (q - y) ** 2 < 16) { n++; w += pull[k]; sx += p * pull[k]; sy += q * pull[k]; } });
    if (n >= least && w > most) { most = w; best = { x: sx / w, y: sy / w, n, w }; }
  }
  return best;
}

/**
 * Things nearer than the wall slide past it when the camera moves sideways, so
 * one movement cannot be right for everything. This looks at how the points
 * close to one spot really moved, and says how far off the spot is.
 */
export function nudge(a, b, pairs, H, x, y, { reach = 46, most = 26 } = {}) {
  const e = [];
  for (const [i, j] of pairs) {
    const r = Math.hypot(a.x[i] - x, a.y[i] - y); if (r > reach) continue;
    const [px, py] = move(H, a.x[i], a.y[i]), ex = b.x[j] - px, ey = b.y[j] - py;
    if (Math.abs(ex) < most && Math.abs(ey) < most) e.push([ex, ey, r]);
  }
  const d = agree(e, reach * 0.55, 4); return d ? [d.x, d.y] : [0, 0];
}

/** The part of a picture's points that lies around one spot. */
export function around(a, x, y, reach) {
  const pick = []; for (let i = 0; i < a.n; i++) if (Math.hypot(a.x[i] - x, a.y[i] - y) < reach) pick.push(i);
  const bits = new Int32Array(pick.length * 8); pick.forEach((i, k) => bits.set(a.bits.subarray(i * 8, i * 8 + 8), k * 8));
  return { n: pick.length, x: Float32Array.from(pick, (i) => a.x[i]), y: Float32Array.from(pick, (i) => a.y[i]), bits, w: a.w, h: a.h, cx: x, cy: y, reach };
}

/** Finds what lies around one spot again in picture b, near (X, Y). `turn` says how the first picture is stretched there. Gives { x, y, n } or null. */
export function again(part, b, X, Y, [p, q, r, s], near) {
  const guess = [p, q, X - p * part.cx - q * part.cy, r, s, Y - r * part.cx - s * part.cy, 0, 0, 1];
  const e = pairUp(part, b, { guess, near, ratio: 0.86 }).map(([i, j]) => { const [u, v] = move(guess, part.x[i], part.y[i]); return [b.x[j] - u, b.y[j] - v, Math.hypot(part.x[i] - part.cx, part.y[i] - part.cy)]; });
  const d = agree(e, part.reach * 0.6, 5); return d && { x: X + d.x, y: Y + d.y, n: d.n, w: d.w };
}
