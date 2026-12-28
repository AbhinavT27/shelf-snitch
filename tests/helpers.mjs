// A pretend camera in a real photo of a room. The photo is a wide sweep, so
// turning the camera gives the same picture a real camera would, and the
// tests know exactly where everything should be.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { WIDTH } from '../src/track/features.js';

/** Reads a plain 8-bit grey PNG. */
function png(path) {
  const b = readFileSync(path), w = b.readUInt32BE(16), h = b.readUInt32BE(20), parts = [];
  for (let at = 8; at < b.length;) { const n = b.readUInt32BE(at); if (b.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + n)); at += n + 12; }
  const raw = inflateSync(Buffer.concat(parts)), g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (w + 1)];
    for (let x = 0; x < w; x++) {
      const v = raw[y * (w + 1) + 1 + x], a = x ? g[y * w + x - 1] : 0, u = y ? g[(y - 1) * w + x] : 0, c = x && y ? g[(y - 1) * w + x - 1] : 0, p = a + u - c;
      const best = Math.abs(p - a) <= Math.abs(p - u) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - u) <= Math.abs(p - c) ? u : c;
      g[y * w + x] = v + [0, a, u, (a + u) >> 1, best][kind];
    }
  }
  return { g, w, h };
}
export const room = png(new URL('./room-grey.png', import.meta.url));
const FP = room.w * 1250 / 3840;
export const W = WIDTH, H = 216;

export const random = (s = 1) => () => { s = (s * 48271) % 2147483647; return s / 2147483647; };

/** What the camera sees. yaw, pitch and roll in radians, fov in degrees. `noise`, `light` and `blur` make it worse on purpose. */
export function shoot({ yaw = 0, pitch = -0.12, roll = 0, fov = 62, noise = 0, light = 1, blur = 0, seed = 1 } = {}) {
  const out = new Float32Array(W * H), n = blur ? 7 : 1;
  for (let k = 0; k < n; k++) {
    const see = eye({ yaw: yaw + (n > 1 ? (k / (n - 1) - 0.5) * blur : 0), pitch, roll, fov });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [u, v] = see(x, y); let c = 0;
      if (u >= 0 && v >= 0 && u < room.w - 1 && v < room.h - 1) { const a = u | 0, b = v | 0, s = u - a, t = v - b, i = b * room.w + a; c = (room.g[i] * (1 - s) + room.g[i + 1] * s) * (1 - t) + (room.g[i + room.w] * (1 - s) + room.g[i + room.w + 1] * s) * t; }
      out[y * W + x] += c / n;
    }
  }
  const r = random(seed), g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, out[i] * light + (noise ? (r() + r() + r() + r() - 2) * noise * 1.73 : 0)));
  return g;
}
const lens = (fov) => W / 2 / Math.tan(fov * Math.PI / 360);
const turn = ({ yaw = 0, pitch = -0.12, roll = 0 }) => {
  const [a, b, c, d, e, f] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  return ([x, y, z]) => { [x, y] = [x * e - y * f, x * f + y * e]; [y, z] = [y * c - z * d, y * d + z * c]; return [x * a + z * b, y, -x * b + z * a]; };
};
function eye(cam) {
  const f = lens(cam.fov ?? 62), t = turn(cam);
  return (x, y) => { const p = t([x - W / 2, y - H / 2, f]), r = Math.hypot(p[0], p[2]); return [room.w / 2 + FP * Math.atan2(p[0], p[2]), room.h / 2 + FP * p[1] / r]; };
}
/** Where a spot in camera a's picture shows up in camera b's. The right answer, to compare with. */
export function truth(a, b, x, y) {
  const p = turn(a)([x - W / 2, y - H / 2, lens(a.fov ?? 62)]), t = turn(b), f = lens(b.fov ?? 62);
  const [i, j, k] = [t([1, 0, 0]), t([0, 1, 0]), t([0, 0, 1])], dot = (u) => u[0] * p[0] + u[1] * p[1] + u[2] * p[2], z = dot(k);
  return z > 0 ? [W / 2 + f * dot(i) / z, H / 2 + f * dot(j) / z] : null;
}
export const middle = (v) => [...v].sort((p, q) => p - q)[v.length >> 1];
