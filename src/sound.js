// The clicks of a label maker, made on the spot. No sound files.
let ctx = null, out = null, on = true, last = 0;

export function wake() {
  if (!ctx) { try { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination); } catch { return; } }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export const setSound = (v) => { on = v; };
export const soundOn = () => on;
/** The same sound for a recording. */
export function tap() { if (!ctx) return null; const d = ctx.createMediaStreamDestination(); out.connect(d); return { stream: d.stream, off: () => out.disconnect(d) }; }

export function click(end = false) {
  if (!on || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime; if (!end && t - last < 0.028) return; last = t;
  const long = end ? 0.09 : 0.022, n = Math.ceil(ctx.sampleRate * long), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * (end ? 5 : 7));
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b;
  f.type = 'bandpass'; f.frequency.value = end ? 900 : 2300 + Math.random() * 700; f.Q.value = end ? 0.8 : 2.2; g.gain.value = end ? 0.9 : 0.5;
  s.connect(f).connect(g).connect(out); s.start();
}
