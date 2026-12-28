// The report page, and the picture you can save of it.
import { tape } from './draw/tape.js';
import { Stage, drawLabel, layout } from './draw/stage.js';

const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/** The part of a view that shows one thing with some room around it. */
function crop(view, box, ratio) {
  const w = (box[2] - box[0]) * 1.5, h = (box[3] - box[1]) * 1.5, least = view.height * 0.34;
  let H = Math.max(h, w / ratio, least), W = H * ratio;
  const k = Math.min(1, view.width / W, view.height / H); W *= k; H *= k;
  const at = (mid, size, all) => Math.max(0, Math.min(all - size, mid - size / 2));
  return [at((box[0] + box[2]) / 2, W, view.width), at((box[1] + box[3]) / 2, H, view.height), W, H];
}

export function showReport(result, views, { note = '' } = {}) {
  $('verdict').textContent = result.verdict; $('person').hidden = !result.person; $('alibi').textContent = result.alibi; $('fine').textContent = note;
  $('things').replaceChildren(...[...result.things].sort((a, b) => b.guilt - a.guilt).map((t) => {
    const shot = el('canvas', { className: 'shot', width: 640, height: 480 }), tag = el('canvas', { className: 'tag' }), l = layout(t, 30), k = 2;
    shot.getContext('2d').drawImage(views[t.view].image, ...crop(views[t.view], t.box, 4 / 3), 0, 0, 640, 480);
    tag.width = (l.w + 12) * k; tag.height = (l.h + 12) * k; tag.style.width = `${l.w + 12}px`;
    const g = tag.getContext('2d'); g.scale(k, k); g.translate(6, 4); g.scaleUp = k; drawLabel(g, l, 30);
    shot.setAttribute('role', 'img'); shot.setAttribute('aria-label', `${t.thing}: ${t.tape}`);
    return el('li', {}, el('figure', {}, shot, tag), el('p', { textContent: t.roast }), el('p', { textContent: t.habit && `Habit: ${t.habit[0].toLowerCase()}${t.habit.slice(1)}` }));
  }));
  $('plan').replaceChildren(...result.plan.map((p) => el('li', {}, el('label', {}, el('input', { type: 'checkbox' }), el('span', { textContent: p.do }), el('b', { textContent: `${p.minutes} min` })))));
}

/** The piece of a picture, `ratio` wide, that holds the most damning things. */
function best(views, things, ratio) {
  let top = null;
  views.forEach((v, n) => {
    const H = Math.min(v.height, v.width / ratio), W = H * ratio, mine = things.filter((t) => t.view === n);
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 4; j++) {
      const x = (v.width - W) * i / 24, y = (v.height - H) * j / 4, m = W * 0.07;
      const held = mine.filter((t) => { const a = (t.box[0] + t.box[2]) / 2, b = (t.box[1] + t.box[3]) / 2; return a > x + m && a < x + W - m && b > y + m && b < y + H - m; });
      const score = held.reduce((s, t) => s + 1 + t.guilt * 0.4, 0); if (!top || score > top.score) top = { score, view: v, x, y, W, H, held };
    }
  });
  return top;
}

function wrap(g, text, most) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && g.measureText(next).width > most) { lines.push(line); line = w; } else line = next; }
  return [...lines, line];
}
/** The same number of lines, but about as long as each other, so no word is left alone at the end. */
function even(g, text, most) {
  const n = wrap(g, text, most).length; let least = 0, enough = most;
  while (enough - least > 4) { const m = (least + enough) / 2, l = wrap(g, text, m); if (l.length <= n && l.every((s) => g.measureText(s).width <= m)) enough = m; else least = m; }
  return wrap(g, text, enough);
}

/** A 1080 by 1350 picture: the verdict, and the room with its labels. */
export async function card(result, views) {
  await document.fonts.load('800 40px Rubik'); const W = 1080, H = 1350, c = el('canvas', { width: W, height: H }), g = c.getContext('2d');
  g.fillStyle = '#ffd21f'; g.fillRect(0, 0, W, H); g.fillStyle = '#17181a'; g.textBaseline = 'alphabetic';
  let size = 84, lines; do { size -= 4; g.font = `800 ${size}px Rubik, sans-serif`; if ('letterSpacing' in g) g.letterSpacing = `${-size * 0.03}px`; lines = wrap(g, result.verdict, W - 112); } while (lines.length * size * 1.02 > 330 && size > 40);
  lines = even(g, result.verdict, W - 112);
  lines.forEach((l, i) => g.fillText(l, 56, 62 + size * 0.8 + i * size * 1.02));
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  const top = Math.round(62 + lines.length * size * 1.02 + 34), w = W, h = H - top - 104, part = best(views, result.things, w / h);
  const pic = el('canvas'), stage = new Stage(pic, { w, h, k: 1 }); stage.size = 41;
  const held = [...part.held].sort((a, b) => b.guilt - a.guilt).slice(0, 5); stage.use(held);
  const k = w / part.W, spots = held.map((t) => ({ x: ((t.box[0] + t.box[2]) / 2 - part.x) * k, y: ((t.box[1] + t.box[3]) / 2 - part.y) * k, w: (t.box[2] - t.box[0]) * k, h: (t.box[3] - t.box[1]) * k }));
  for (let i = 0; i < 12; i++) stage.draw((q) => q.drawImage(part.view.image, part.x, part.y, part.W, part.H, 0, 0, w, h), spots, 1, { all: true, free: { x: 14, y: 14, w: w - 28, h: h - 28 } });
  g.drawImage(pic, 0, top);
  const mark = tape('SHELF SNITCH', 'black', 52); g.drawImage(mark, 56, H - 78);
  g.font = '500 30px Rubik, sans-serif'; g.textAlign = 'right'; g.fillText(`${result.things.length} labels, no mercy`, W - 56, H - 41);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
