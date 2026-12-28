// Do labels stay on things while the camera moves? A pretend camera turns
// around in a real photo, so the right answer is known for every frame.
import assert from 'node:assert/strict';
import test from 'node:test';
import { brightness, find, sharpness } from '../src/track/features.js';
import { move, movement, nudge, pairUp } from '../src/track/match.js';
import { MOST_VIEWS, Scout, Tracker } from '../src/track/tracker.js';
import { H, W, middle, random, shoot, truth } from './helpers.mjs';

const see = (cam, angle = 0) => find(shoot(cam), W, H, { angle });
const inside = (p) => p && p[0] > 0 && p[1] > 0 && p[0] < W && p[1] < H;

/** How far off, in pixels of a 384-wide picture, spots land when camera a's picture is laid over camera b's. */
function off(a, b) {
  const p = see(a), q = see(b), m = movement(p, q, pairUp(p, q)); if (!m) return null;
  const errors = []; for (const x of [40, 120, 190, 260, 340]) for (const y of [40, 108, 180]) { const t = truth(a, b, x, y); if (inside(t)) { const s = move(m.H, x, y); errors.push(Math.hypot(s[0] - t[0], s[1] - t[1])); } }
  return middle(errors);
}

for (const [name, a, b, most] of [
  ['a small turn', { yaw: 0 }, { yaw: 0.08 }, 0.3],
  ['half a picture to the side', { yaw: -0.6 }, { yaw: -0.15 }, 1],
  ['a tilted camera', { yaw: 0.1 }, { yaw: 0.2, roll: 0.14 }, 0.8],
  ['a step closer', { yaw: 0.1 }, { yaw: 0.1, fov: 45 }, 0.8],
  ['a grainy webcam', { yaw: 0.1, noise: 8, seed: 3 }, { yaw: 0.3, noise: 8, seed: 7 }, 1],
  ['a dark room', { yaw: 0.1 }, { yaw: 0.3, light: 0.35, noise: 4 }, 1],
  ['a shaky hand', { yaw: 0.1 }, { yaw: 0.2, blur: 0.03 }, 3],
]) test(`finds the same spots again: ${name}`, () => { const e = off(a, b); assert.ok(e !== null && e < most, `${e} px off`); });

test('two different corners of the room are not mistaken for each other', () => {
  for (const [a, b] of [[-1.1, 0.3], [-0.6, 0.9], [0, 1.1]]) { const p = see({ yaw: a }), q = see({ yaw: b }); assert.equal(movement(p, q, pairUp(p, q), { least: 22 }), null, `${a} and ${b}`); }
});

// one slow pan by hand, tremor and grain included
const FPS = 12, TIME = 9;
const hand = (t) => ({ yaw: -1.05 + 2.1 * (0.5 - 0.5 * Math.cos(Math.PI * t / TIME)) + 0.006 * Math.sin(t * 9) + 0.003 * Math.sin(t * 23), pitch: -0.17 + 0.05 * Math.sin(t * 0.9) + 0.005 * Math.sin(t * 11), roll: 0.05 * Math.sin(t * 0.7), noise: 4, blur: 0.004, seed: 1 + (t * 1000 | 0) });
let views, cams;
test('a pan across the room gives a handful of pictures that overlap', () => {
  const scout = new Scout(); cams = [];
  for (let i = 0; i < FPS * TIME; i++) { const c = hand(i / FPS), g = shoot(c); if (scout.offer(find(g, W, H, { angle: scout.tracker.tilt }), sharpness(g, W, H), brightness(g)).take) cams.push(c); }
  views = scout.tracker.views;
  assert.ok(views.length >= 4 && views.length <= MOST_VIEWS, `${views.length} pictures`);
  assert.ok(cams[0].yaw < -0.95 && cams.at(-1).yaw > 0.6, 'covers the room from one end to the other');
  for (let i = 1; i < views.length; i++) assert.ok(scout.tracker.links[i][i - 1]?.direct, `picture ${i} is not joined to the one before`);
});

test('on the way back every label is where it belongs', () => {
  const t = new Tracker(views), spots = cams.flatMap((_, v) => [90, 200, 300].flatMap((x) => [70, 150].map((y) => ({ v, x, y })))), errors = []; let lost = 0, frames = 0;
  for (let i = 0; i < FPS * 7; i++) {
    const c = hand(TIME - i / FPS * TIME / 7); frames++;
    if (!t.frame(see(c, t.tilt))) { lost++; continue; }
    spots.forEach((s, id) => { const right = truth(cams[s.v], c, s.x, s.y); if (!inside(right)) return; const p = t.where(id, s.v, s.x, s.y); errors.push(p ? Math.hypot(p[0] - right[0], p[1] - right[1]) : 99); });
  }
  errors.sort((a, b) => a - b); const mid = middle(errors), most = errors[errors.length * 0.95 | 0];
  assert.ok(errors.length > 500 && lost <= frames * 0.05, `lost in ${lost} of ${frames} frames`);
  assert.ok(mid < 0.5 && most < 1.5, `${mid.toFixed(2)} px off in the middle, ${most.toFixed(2)} for the worst 5%`);
});

test('says so when it is lost, and finds its way back', () => {
  const t = new Tracker([see({ yaw: -0.3 }), see({ yaw: 0.1 })]), wall = find(new Uint8Array(W * H).fill(90), W, H);
  assert.equal(t.frame(see({ yaw: -0.25 })), true); assert.ok(t.where(0, 0, 190, 100));
  for (let i = 0; i < 3; i++) assert.equal(t.frame(wall), false);
  assert.equal(t.where(0, 0, 190, 100), null);
  let back = false; for (let i = 0; i < 4 && !back; i++) back = t.frame(see({ yaw: 0.12 }));
  assert.ok(back); const p = t.where(1, 1, 190, 100), q = truth({ yaw: 0.1 }, { yaw: 0.12 }, 190, 100);
  assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 1);
});

test('pictures that hardly overlap stay joined, because the camera was followed in between', () => {
  const scout = new Scout(), at = [-0.5, 0.48], a = { yaw: at[0] }, b = { yaw: at[1] };
  scout.keep(see(a)); for (let y = at[0] + 0.05; y < at[1]; y += 0.05) assert.ok(scout.tracker.frame(see({ yaw: y })));
  const last = see(b); assert.ok(scout.tracker.frame(last)); scout.keep(last);
  assert.equal(movement(last, scout.tracker.views[0], pairUp(last, scout.tracker.views[0]), { least: 22 }), null, 'this test needs pictures that cannot be matched directly');
  const t = new Tracker(scout.tracker.views); assert.ok(t.frame(see(b)));
  const p = t.where(0, 0, 360, 110), q = truth(a, b, 360, 110); assert.ok(p && Math.hypot(p[0] - q[0], p[1] - q[1]) < 4, `${p} instead of ${q}`);
});

test('things in front move more than the wall, and their labels go with them', () => {
  const r = random(9), flat = [1, 0, 6, 0, 1, 0, 0, 0, 1], n = 90, a = { x: [], y: [] }, b = { x: [], y: [] }, pairs = [];
  for (let i = 0; i < n; i++) { const near = i < 25, x = near ? 180 + r() * 50 : r() * W, y = near ? 80 + r() * 50 : r() * H; a.x.push(x); a.y.push(y); b.x.push(x + 6 + (near ? 9 : 0)); b.y.push(y); pairs.push([i, i]); }
  const mug = nudge(a, b, pairs, flat, 205, 105), wall = nudge(a, b, pairs, flat, 40, 180);
  assert.ok(Math.abs(mug[0] - 9) < 2.5, `the mug moved ${mug[0]} instead of 9`); assert.ok(Math.abs(wall[0]) < 1.5);
});

// walking sideways: a box close by slides past the room behind it
const [BW, BH] = [96, 84], patch = shoot({ yaw: -0.95, pitch: -0.3, fov: 40 });
function walk(i, box = true) {
  const g = shoot({ yaw: -0.2 + i * 0.004, noise: 3, seed: i + 1 }), left = Math.round(230 - i * 2.4), top = 96;
  if (box) for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const X = left + x; if (X >= 0 && X < W) g[(top + y) * W + X] = patch[(60 + y) * W + 140 + x]; }
  return { f: find(g, W, H), x: left + BW / 2, y: top + BH / 2 };
}
test('when the camera walks, a label stays on the box in front, not on the wall behind it', () => {
  const start = walk(0), t = new Tracker([start.f]), errors = []; let hidden = 0;
  for (let i = 0; i < 70; i++) { const now = walk(i); assert.ok(t.frame(now.f)); const p = t.where(0, 0, start.x, start.y); if (!p?.[2]) hidden++; else errors.push(Math.hypot(p[0] - now.x, p[1] - now.y)); }
  errors.sort((a, b) => a - b); assert.ok(hidden < 7 && errors[errors.length * 0.95 | 0] < 4, `hidden in ${hidden} frames, ${errors.at(-1).toFixed(1)} px off at worst`);
});

test('a label whose thing is gone admits it', () => {
  const start = walk(0), t = new Tracker([start.f, see({ yaw: 0.05 })]); t.frame(start.f); assert.equal(t.where(0, 0, start.x, start.y)[2], true);
  let sure = true; for (let i = 1; i < 60; i++) { t.frame(see({ yaw: -0.2 + i * 0.008 })); sure = t.where(0, 0, start.x, start.y)?.[2] ?? false; }
  assert.equal(sure, false);
});

test('asks for light, a slower hand, or some actual stuff', () => {
  const offer = (s, g) => s.offer(find(g, W, H), sharpness(g, W, H), brightness(g));
  assert.equal(offer(new Scout(), shoot({ yaw: 0, light: 0.1 })).hint, 'dark');
  assert.equal(offer(new Scout(), new Uint8Array(W * H).fill(120)).hint, 'plain');
  const s = new Scout(); assert.ok(offer(s, shoot({ yaw: -0.4 })).take);
  assert.equal(offer(s, shoot({ yaw: -0.27 })).hint, 'fast');
});
