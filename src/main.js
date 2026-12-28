// The page: sample room, scanning, asking, looking around, and the report.
import { Friendly, helper, look } from './ask.js';
import { tidy, tidyThing } from './answer.js';
import { tape } from './draw/tape.js';
import { Stage } from './draw/stage.js';
import { canRecord, record, save } from './record.js';
import { card, el, showReport } from './report.js';
import { click, setSound, soundOn, wake } from './sound.js';
import { camera, clip, comb } from './sources/film.js';
import { Photos, openPhoto } from './sources/photos.js';
import { Room } from './sources/room.js';
import { MOST_VIEWS } from './track/tracker.js';

const $ = (id) => document.getElementById(id), PANELS = ['home', 'scan', 'busy', 'look'];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let stage, room, source, at = 'home', views = [], result = null, sample = null, picked = null, recording = null, asking = null, busySince = 0, note = '', job = 0;

const show = (name) => { at = name; document.body.dataset.at = name; for (const p of PANELS) $(p).hidden = p !== name; $('report').hidden = true; measure(); };
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// ---------------------------------------------------------------- drawing
let taken = [], free = null, eye = null;
function measure() {
  if (!stage) return;
  const { w, h } = stage, p = PANELS.map($).find((e) => !e.hidden)?.getBoundingClientRect();
  free = { x: 0, y: 58, w, h: h - 58 }; taken = p ? [{ x: p.x, y: p.y, w: p.width, h: p.height }] : [];
  eye = p && p.right < w * 0.62 ? [(p.right + w) / 2, h * 0.55] : p ? [w / 2, 58 + (p.y - 58) * 0.5] : [w / 2, h / 2];
  if (p && at !== 'home' && w > 900) eye = [w / 2, h * 0.52];
}

let before = 0, moved = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000 || 0.016); before = now;
  if (!source || !$('report').hidden) return;
  source.tick(dt);
  if (at === 'scan' && source.live) scanFrame();
  const things = stage.things ?? [], spots = things.map((t, id) => source.spot(t, id));
  stage.draw((g, s) => source.paint(g, s), spots, dt, { free, taken, eye });
  if (at === 'busy') $('busy-title').textContent = things.length ? `${many(things.length, 'thing')} so far` : 'Having a good look';
  // step aside when the panel covers the very thing it talks about
  const s = at === 'look' && picked !== null && spots[picked], t = taken[0];
  if (s && t && stage.w > 900 && now - moved > 900 && s.x > t.x - 10 && s.x < t.x + t.w + 10 && s.y > t.y - 30) { moved = now; $('look').classList.toggle('right'); measure(); }
  edges(things, spots);
}

/** Buttons on the edges say how many labels are further along. */
function edges(things, spots) {
  const sides = { '-1': [], 1: [] };
  if (at === 'look') things.forEach((t, id) => { const s = spots[id]; if (s && s.x > 0 && s.x < stage.w) return; const d = s ? (s.x < 0 ? -1 : 1) : source.side(t, id); if (d) sides[d].push(id); });
  for (const [id, d, arrow] of [['edge-left', -1, '←'], ['edge-right', 1, '→']]) {
    const n = sides[d].length, b = $(id); b.hidden = !n; if (!n) continue;
    const text = d < 0 ? `${arrow} ${n} more` : `${n} more ${arrow}`; if (b.textContent !== text) b.textContent = text;
    b.disabled = !source.face; b.next = d < 0 ? sides[d].at(-1) : sides[d][0];
  }
}

// ---------------------------------------------------------------- places
function toHome() {
  leave(); source = room; room.held = calm; result = sample.result; views = sample.views; note = ''; stage.clear(); stage.use(result.things); pick(null); show('home');
}
function leave() { job++; asking?.abort(); asking = null; if (recording) stopRecording(); if (source !== room) source?.stop(); }

function toLook() {
  $('look').classList.remove('right'); pick(null); show('look');
  const own = result !== sample.result;
  $('look-title').textContent = own ? `${many(result.things.length, 'label')} on your stuff` : 'Drag to look around';
  $('look-line').textContent = !own ? 'Press a label to hear the whole story.' : source.live ? 'Walk around with the camera. The labels stay where they belong. Press one to hear the whole story.' : source.many > 1 ? `Press a label to hear the whole story. There are ${source.many} pictures.` : 'Press a label to hear the whole story.';
  $('again').textContent = own ? 'Start over' : 'Do my own room'; $('record').hidden = !canRecord(); measure();
}

function pick(id) {
  picked = id; stage.lit = id ?? undefined; $('look-one').hidden = id === null; $('look-all').hidden = id !== null;
  if (id !== null) { const t = result.things[id]; $('one-thing').textContent = `${t.thing[0]}${t.thing.slice(1).toLowerCase()}`; $('one-roast').textContent = t.roast; $('one-habit').textContent = t.habit; }
  measure();
}
function go(id) { const t = result.things[id]; source.face?.(t.box, t.view); pick(id); }

// ---------------------------------------------------------------- scanning
function slots() { $('slots').replaceChildren(...Array.from({ length: MOST_VIEWS }, (_, i) => { const li = el('li'), v = views[i]; if (v) { li.className = 'got'; li.append(small(v)); } return li; })); $('scan-done').disabled = !views.length; }
function small(v) { const c = el('canvas', { width: 160, height: 120 }), k = Math.max(160 / v.width, 120 / v.height); c.getContext('2d').drawImage(v.image, (160 - v.width * k) / 2, (120 - v.height * k) / 2, v.width * k, v.height * k); return c; }
function got(v) {
  views = source.views; const li = $('slots').children[views.length - 1]; li.className = 'got'; li.replaceChildren(small(v)); $('scan-done').disabled = false;
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); click(true);
}
const HINTS = { dark: 'Too dark to see anything. Turn a light on.', fast: 'Slower. I want to see everything.', plain: 'Nothing here but wall. Find me some stuff.' };
let told = '', toldAt = 0;
function scanFrame() {
  if (!source.fresh) return; source.fresh = false;
  const v = source.scan(); if (v) got(v);
  const n = source.views.length, text = HINTS[source.hint] ?? (n ? `${many(n, 'picture')} of up to ${MOST_VIEWS}. Keep going until I've seen it all.` : 'Hold it steady for a second.');
  if (text !== told && performance.now() - toldAt > 900) { told = text; toldAt = performance.now(); $('scan-hint').textContent = text; }
  if (source.scout.full) finishScan();
}
async function finishScan() { if (at !== 'scan') return; show('look'); $('look').hidden = true; await confirm(); }

async function ready() {
  const s = await helper(); if (s === 'ready') return true;
  for (const d of $('needs').querySelectorAll('[data-for]')) d.hidden = d.dataset.for !== s;
  return new Promise((ok) => {
    const d = $('needs'); let yes = false;
    $('needs-again').onclick = async () => { const n = await helper(); if (n === 'ready') { yes = true; d.close(); } else for (const e of d.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== n; };
    d.onclose = () => ok(yes); d.showModal();
  });
}

async function startCamera() {
  if (!await ready()) return;
  leave(); const mine = job; stage.clear(); views = []; told = '';
  try { const f = await camera(); if (mine !== job) return f.stop(); source = f; } catch (e) {
    toHome(); return oops(e?.name === 'NotAllowedError' ? 'The browser did not let this page use the camera. Allow it for this page and try again, or open a video instead.' : 'No camera could be opened. If another program is using it, close that first. You can also open a video or photos.');
  }
  show('scan'); $('scan-title').textContent = 'Pan slowly across the room'; $('scan-hint').textContent = 'Hold it steady for a second.'; $('scan-done').hidden = false; slots();
}

async function openFiles(files) {
  const list = [...files]; if (!list.length) return;
  const json = list.find((f) => /\.json$/i.test(f.name)), film = list.find((f) => f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(f.name));
  if (json) return openReport(json);
  if (!await ready()) return;
  leave(); const mine = job; stage.clear(); views = [];
  if (film) {
    try { const f = await clip(film); if (mine !== job) return f.stop(); source = f; } catch { toHome(); return oops('This browser could not open that video. An MP4 works best. iPhone videos often open in Safari, or you can export them as "Most Compatible".'); }
    show('scan'); $('scan-title').textContent = 'Going through your video'; $('scan-hint').textContent = 'Picking the sharpest pictures. This takes a few seconds.'; $('scan-done').hidden = true; slots();
    await comb(source, got, () => mine === job); if (mine !== job) return;
    return finishScan();
  }
  const pics = (await Promise.all(list.slice(0, MOST_VIEWS).map(openPhoto))).filter(Boolean); if (mine !== job) return;
  if (!pics.length) { toHome(); return oops('This browser could not open those pictures. JPG, PNG and WebP work best.'); }
  views = pics; source = new Photos(views); at = 'scan'; finishScan();
}

// ---------------------------------------------------------------- asking
/** Shows exactly what would be sent. Things can be covered up or taken out first. */
function confirm() {
  const list = $('sheet'), d = $('check'), mine = job;
  const draw = () => {
    list.replaceChildren(...views.map((v, i) => {
      const k = Math.min(1, 640 / v.width), c = el('canvas', { width: v.width * k, height: v.height * k }), g = c.getContext('2d'); let from = null;
      const paint = () => g.drawImage(v.image, 0, 0, c.width, c.height), spot = (e) => { const b = c.getBoundingClientRect(); return [(e.clientX - b.x) / b.width * v.width, (e.clientY - b.y) / b.height * v.height]; };
      const area = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
      paint(); c.setAttribute('aria-label', `Picture ${i + 1}. Drag to cover something up.`);
      c.onpointerdown = (e) => { from = spot(e); c.setPointerCapture(e.pointerId); };
      c.onpointermove = (e) => { if (!from) return; paint(); g.fillStyle = '#17181a'; g.fillRect(...area(from, spot(e)).map((n) => n * k)); };
      c.onpointerup = (e) => { if (!from) return; const a = area(from, spot(e)); from = null; if (a[2] > 6 && a[3] > 6) { const q = v.image.getContext('2d'); q.fillStyle = '#17181a'; q.fillRect(...a); } paint(); };
      c.onpointercancel = () => { from = null; paint(); };
      return el('li', {}, c, el('button', { type: 'button', textContent: 'Take it out', hidden: views.length < 2, onclick: () => { views.splice(i, 1); draw(); } }));
    }));
  };
  draw();
  return new Promise((ok) => {
    let yes = false; $('check-go').onclick = () => { yes = true; d.close(); }; $('check-stop').onclick = () => d.close();
    d.onclose = async () => { list.replaceChildren(); ok(); if (mine !== job) return; if (yes) await tell(); else toHome(); };
    d.showModal();
  });
}

async function tell() {
  const mine = job, things = []; asking = new AbortController(); if (source.follow) source.follow(views); else source.go?.(0);
  if (!source.live) source.video?.play().catch(() => {});
  stage.clear(); stage.use(things); show('busy'); $('busy-line').textContent = 'The pictures are on their way to Opus 5.6.'; busySince = performance.now();
  try {
    const sent = views.map((v) => ({ url: v.image.toDataURL('image/jpeg', 0.86), width: v.width, height: v.height }));
    const said = await look(sent, {
      signal: asking.signal,
      onStep: (s) => { if (mine === job) $('busy-line').textContent = s; },
      onThing: (t) => { const x = mine === job && things.length < 14 && tidyThing(t, views); if (x) { things.push(x); stage.use(things); } },
    });
    if (mine !== job) return;
    const r = tidy(said.answer, views); if (r.status !== 'ok') throw new Friendly(r.verdict || 'There was not enough to see in those pictures. Try again with more light.', 'nothing');
    result = r; stage.use(r.things); note = said.cost ? `Opus 5.6 looked at ${many(views.length, 'picture')}. That used about $${said.cost.toFixed(2)} of your API credit.` : ''; toLook();
  } catch (e) { if (mine !== job) return; const stopped = e?.kind === 'stopped'; toHome(); if (!stopped) oops(e instanceof Friendly ? e.message : 'Something went wrong on this page. Try again.'); } finally { if (mine === job) asking = null; }
}

// ---------------------------------------------------------------- report
function openReportPage() { showReport(result, views, { note: note || (result === sample.result ? 'This is the sample room. Claude wrote its report while this project was being built.' : '') }); $('report').hidden = false; $('report').scrollTop = 0; $('verdict').focus({ preventScroll: true }); if (recording) stopRecording(); }
const flat = (v) => { if (v.image.toDataURL) return v.image.toDataURL('image/jpeg', 0.86); const c = el('canvas', { width: v.width, height: v.height }); c.getContext('2d').drawImage(v.image, 0, 0); return c.toDataURL('image/jpeg', 0.86); };
function saveReport() { save(new Blob([JSON.stringify({ app: 'shelf-snitch', version: 1, views: views.map((v) => ({ url: flat(v), width: v.width, height: v.height })), answer: { status: 'ok', person_in_view: result.person, things: result.things, verdict: result.verdict, alibi: result.alibi, plan: result.plan } })], { type: 'application/json' }), 'shelf-snitch-report.json'); }
async function openReport(file) {
  try {
    const d = JSON.parse(await file.text()); if (d.app !== 'shelf-snitch' || !Array.isArray(d.views) || !d.views.length || d.views.length > MOST_VIEWS) throw 0;
    const v = await Promise.all(d.views.map(async ({ url }) => { if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(url)) throw 0; const i = el('img', { src: url }); await i.decode(); return { image: i, width: i.naturalWidth, height: i.naturalHeight }; }));
    const r = tidy(d.answer, v); if (r.status !== 'ok') throw 0;
    leave(); views = v; result = r; note = ''; source = new Photos(v); stage.clear(); stage.use(r.things); toLook();
  } catch { oops('That file is not a Shelf Snitch report.'); }
}

function oops(text) { $('oops-text').textContent = text; if (!$('oops').open) $('oops').showModal(); }
async function stopRecording() { const r = recording; recording = null; $('record').textContent = 'Record a video'; $('record').classList.remove('on'); const { blob, ext } = await r.stop(); if (blob.size) save(blob, `shelf-snitch.${ext}`); }

// ---------------------------------------------------------------- hands
function hands() {
  const c = $('stage'); let down = null, last = null, v = 0;
  c.onpointerdown = (e) => { down = last = [e.clientX, e.clientY, performance.now()]; v = 0; c.setPointerCapture(e.pointerId); wake(); };
  c.onpointermove = (e) => {
    if (!down) { c.classList.toggle('over', at === 'look' && stage.at(e.clientX, e.clientY) !== null); return; }
    const now = performance.now(), dx = e.clientX - last[0], dy = e.clientY - last[1]; if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) { source.drag?.(dx, dy); v = dx / Math.max(1, now - last[2]) * 1000; } last = [e.clientX, e.clientY, now];
  };
  c.onpointerup = (e) => { if (!down) return; const still = Math.hypot(e.clientX - down[0], e.clientY - down[1]) <= 5, quick = performance.now() - last[2] < 60; down = null; if (still) { if (at === 'home') return toLook(); if (at === 'look') pick(stage.at(e.clientX, e.clientY)); } else if (quick) source.let?.(v); };
  c.onpointercancel = () => { down = null; };
  c.onkeydown = (e) => { const d = { ArrowLeft: 60, ArrowRight: -60 }[e.key]; if (d) { source.drag?.(d, 0); e.preventDefault(); } };
  $('film').onclick = () => { wake(); startCamera(); };
  $('open').onclick = () => { wake(); $('file').click(); };
  $('file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; openFiles(f); };
  $('sample').onclick = () => { wake(); toLook(); };
  $('scan-done').onclick = finishScan; $('scan-stop').onclick = toHome; $('busy-stop').onclick = () => asking?.abort();
  $('report-open').onclick = openReportPage; $('report-close').onclick = () => { $('report').hidden = true; $('report-open').focus(); };
  const step = (d) => { const n = result.things.length; go(picked === null ? (d > 0 ? 0 : n - 1) : (picked + d + n) % n); }; $('next').onclick = () => step(1); $('prev').onclick = () => step(-1);
  for (const id of ['edge-left', 'edge-right']) $(id).onclick = (e) => { const t = result.things[e.currentTarget.next]; if (t) source.face?.(t.box, t.view); };
  $('again').onclick = () => (result === sample.result ? startCamera() : toHome());
  $('record').onclick = () => { wake(); if (recording) return stopRecording(); recording = record($('stage')); $('record').textContent = 'Stop and save'; $('record').classList.add('on'); };
  $('sound').onclick = () => { wake(); setSound(!soundOn()); $('sound').textContent = soundOn() ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', soundOn()); };
  $('about-open').onclick = () => $('about').showModal();
  $('save-card').onclick = async () => save(await card(result, views), 'shelf-snitch.png'); $('save-file').onclick = saveReport;
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('report').hidden && !document.querySelector('dialog[open]')) $('report-close').click(); });
  let over = 0; const files = (e) => e.dataTransfer?.types.includes('Files');
  addEventListener('dragenter', (e) => { if (files(e)) { over++; $('drop').hidden = false; } }); addEventListener('dragleave', (e) => { if (files(e) && --over <= 0) { over = 0; $('drop').hidden = true; } });
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); over = 0; $('drop').hidden = true; if (!document.querySelector('dialog[open]') && e.dataTransfer?.files.length) openFiles(e.dataTransfer.files); });
  new ResizeObserver(() => { stage.resize(); measure(); }).observe(c);
}

async function start() {
  await document.fonts.load('600 20px Rubik').catch(() => {});
  const { picture, answer } = await (await fetch('sample/room.json')).json(), image = el('img', { src: picture.url }); await image.decode();
  views = [{ image, width: picture.width, height: picture.height }]; sample = { views, result: tidy(answer, views) };
  stage = new Stage($('stage')); stage.onLetter = click; room = new Room(image, picture);
  const m = tape('SHELF SNITCH', 'black', 68), mark = el('canvas', { width: m.width, height: m.height }); mark.getContext('2d').drawImage(m, 0, 0); $('mark').append(mark);
  hands(); toHome(); $('slow').remove(); requestAnimationFrame(frame);
}
start();
