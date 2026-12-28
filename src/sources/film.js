// A moving picture: the camera, or a video clip. Every frame is searched, so
// labels stay on things, and while scanning the best frames become views.
import { WIDTH, brightness, find, grey, sharpness } from '../track/features.js';
import { Scout, Tracker } from '../track/tracker.js';

const VIEW = 1568, BIG = 1600;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export class Film {
  /** video: a playing <video>. `live` is true for a camera. */
  constructor(video, live) {
    this.video = video; this.live = live; this.w = video.videoWidth; this.h = video.videoHeight;
    const k = Math.min(1, BIG / Math.max(this.w, this.h)); this.shown = canvas(Math.round(this.w * k), Math.round(this.h * k));
    this.small = canvas(WIDTH, Math.round(WIDTH * this.h / this.w)); this.pen = this.small.getContext('2d', { willReadFrequently: true });
    this.views = []; this.scout = new Scout(); this.tracker = null; this.new = true; this.hint = null;
    const watch = () => { this.new = true; if (!this.gone) video.requestVideoFrameCallback?.(watch); };
    this.told = !!video.requestVideoFrameCallback; if (this.told) video.requestVideoFrameCallback(watch);
  }

  read(tilt) {
    const { width: w, height: h } = this.small; this.pen.drawImage(this.video, 0, 0, w, h);
    const g = grey(this.pen.getImageData(0, 0, w, h).data);
    return { g, f: find(g, w, h, { angle: tilt }) };
  }

  /** Looks at the current frame while scanning. Returns the view it kept, if it kept one. */
  scan() {
    const { g, f } = this.read(this.scout.tracker.tilt), { width: w, height: h } = this.small;
    const { take, hint } = this.scout.offer(f, sharpness(g, w, h), brightness(g)); this.hint = hint;
    return take ? this.keep() : null;
  }

  /** Keeps the current frame, whatever the scout thinks of it. */
  force() { const { f } = this.read(0); this.scout.keep(f); return this.keep(); }

  keep() {
    const k = Math.min(1, VIEW / Math.max(this.w, this.h)), c = canvas(Math.round(this.w * k), Math.round(this.h * k)); c.getContext('2d').drawImage(this.video, 0, 0, c.width, c.height);
    const view = { width: c.width, height: c.height, image: c, features: this.scout.tracker.views.at(-1) }; this.views.push(view); return view;
  }

  /** From here on, follow these views. */
  follow(views) { this.views = views; this.tracker = new Tracker(views.map((v) => v.features)); this.k = views.map((v) => WIDTH / v.width); }

  tick() {
    if (this.told ? !this.new : this.video.currentTime === this.at) return;
    this.new = false; this.at = this.video.currentTime;
    this.shown.getContext('2d').drawImage(this.video, 0, 0, this.shown.width, this.shown.height);
    if (this.tracker) this.sees = this.tracker.frame(this.read(this.tracker.tilt).f);
    this.fresh = true; this.places = new Map();
  }

  paint(g, stage) { this.fit = stage.fill(this.w, this.h); const { s, x, y } = this.fit; g.drawImage(this.shown, x, y, this.w * s, this.h * s); }

  spot(t, id) {
    if (!this.tracker || !this.sees || !this.fit) return null;
    if (!this.places.has(id)) {
      const k = this.k[t.view], [a, b, c, d] = t.box.map((n) => n * k), p = this.tracker.where(id, t.view, (a + c) / 2, (b + d) / 2);
      this.places.set(id, p && [p[0], p[1], c - a, d - b, p[2]]);
    }
    const p = this.places.get(id); if (!p?.[4]) return null; // better no label than one on the wrong thing
    const { s, x, y } = this.fit, z = this.w / WIDTH * s; return { x: x + p[0] * z, y: y + p[1] * z, w: p[2] * z, h: p[3] * z };
  }
  side(t, id) {
    const p = this.places?.get(id); if (p) return p[0] < 0 ? -1 : p[0] > WIDTH ? 1 : 0;
    if (!this.sees || this.tracker.main < 0) return 0; return Math.sign(t.view - this.tracker.main) * this.way;
  }
  /** Which way the views run: 1 when later views are further right. */
  get way() { const l = this.views.length > 1 && this.tracker.link(1, 0); return l && l[2] < 0 ? -1 : 1; }

  stop() { this.gone = true; const { src } = this.video; this.video.pause(); this.video.srcObject?.getTracks().forEach((t) => t.stop()); this.video.srcObject = null; if (src) { this.video.removeAttribute('src'); this.video.load(); URL.revokeObjectURL(src); } }
}

const until = (el, good, bad = 'error') => new Promise((ok, no) => { el.addEventListener(good, ok, { once: true }); el.addEventListener(bad, () => no(new Error(bad)), { once: true }); });
const blank = () => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; return v; };

export async function camera() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
  const v = blank(); v.srcObject = stream; const ready = until(v, 'loadeddata'); await v.play(); if (v.readyState < 2) await ready;
  return new Film(v, true);
}

/** Opens a video file. */
export async function clip(file) {
  const v = blank(); v.preload = 'auto'; v.src = URL.createObjectURL(file); await until(v, 'loadeddata');
  return new Film(v, false);
}

/** Plays the first minute of a clip quickly and picks the views. onView is called for each one. */
export async function comb(film, onView, alive = () => true) {
  const v = film.video, long = Math.min(Number.isFinite(v.duration) ? v.duration : 60, 60);
  let pace = 1.5; v.currentTime = 0; v.playbackRate = pace; await v.play();
  await new Promise((done) => {
    const look = () => {
      if (!alive() || film.scout.full || v.ended || v.currentTime >= long) return done();
      requestAnimationFrame(look); film.tick(); if (!film.fresh) return;
      film.fresh = false; const view = film.scan(); if (view) onView(view);
      // faster while little moves, slower when frames start to skip past each other
      const { moved } = film.scout.tracker, next = Math.max(0.5, Math.min(4, pace * (moved > 14 ? 0.8 : moved < 8 ? 1.08 : 1)));
      if (Math.abs(next - pace) > 0.01) v.playbackRate = pace = next;
    };
    look();
  });
  if (!alive()) return;
  if (!film.views.length) onView(film.force());
  v.pause(); v.playbackRate = 1; v.loop = true; v.currentTime = 0;
}
