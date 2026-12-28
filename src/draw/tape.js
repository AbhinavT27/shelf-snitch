// Embossed label tape, the kind that comes out of a label maker with a dial:
// glossy plastic, and letters that turn white where the plastic was stretched.

export const COLOURS = { black: ['#2b2d31', '#141518'], red: ['#d9293a', '#a90f20'], blue: ['#2461c4', '#123f8d'], green: ['#16895a', '#0a5c3a'] };
export const byGuilt = (g) => ['blue', 'green', 'red'][g - 1] ?? 'blue';

const CELL = 0.6, PAD = 0.42; // in tape heights
export const tapeWidth = (text, h) => (text.length * CELL + PAD * 2) * h;

const made = new Map();
/** One strip of tape as a picture, ready to draw. `h` is its height in real pixels. */
export function tape(text, colour, h) {
  h = Math.round(h); const key = `${text}|${colour}|${h}`, old = made.get(key); if (old) return old;
  if (made.size > 400) made.clear();
  const c = document.createElement('canvas'), w = Math.ceil(tapeWidth(text, h)); c.width = w; c.height = h;
  const g = c.getContext('2d'), [light, dark] = COLOURS[colour];
  const base = g.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, light); base.addColorStop(0.5, light); base.addColorStop(1, dark);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  // the shine along the top edge, and the thickness along the bottom one
  g.fillStyle = 'rgb(255 255 255 / .2)'; g.fillRect(0, h * 0.05, w, Math.max(1, h * 0.05));
  g.fillStyle = 'rgb(0 0 0 / .3)'; g.fillRect(0, h * 0.94, w, h * 0.06);
  g.font = `600 ${h * 0.66}px Rubik, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  let s = 7; for (const ch of text) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  [...text].forEach((ch, i) => {
    const x = (PAD + (i + 0.5) * CELL) * h, y = h * 0.735 + (rnd() - 0.5) * h * 0.03, wide = g.measureText(ch).width, fit = Math.min(1, (CELL * 0.94 * h) / wide);
    g.save(); g.translate(x, y); g.scale(fit, 1);
    g.fillStyle = 'rgb(0 0 0 / .45)'; g.fillText(ch, 0, h * 0.045);
    // stretched plastic goes milky around the letter first
    g.shadowColor = 'rgb(255 255 255 / .55)'; g.shadowBlur = h * 0.1;
    g.fillStyle = `rgb(255 255 255 / ${0.86 + rnd() * 0.12})`; g.fillText(ch, 0, 0);
    g.restore();
  });
  made.set(key, c); return c;
}

/** The snipped end: how far each strip sticks out differs a little, always the same way for the same words. */
export const wobble = (n) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
