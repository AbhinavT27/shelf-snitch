// Reads the answer while it is still being written, and tidies it so that one
// odd value cannot break the page.

/** Picks finished things out of the answer as it arrives, so labels can go up one by one. */
export function reader(onThing) {
  let text = '', at = -1;
  return (more) => {
    text += more;
    if (at < 0) { const m = /"things"\s*:\s*\[/.exec(text); if (!m) return; at = m.index + m[0].length; }
    for (;;) {
      let i = at;
      while (i < text.length && text[i] !== '{') { if (text[i] === ']') return; i++; }
      let deep = 0, quoted = false, j = i;
      for (; j < text.length; j++) {
        const c = text[j];
        if (quoted) { if (c === '\\') j++; else if (c === '"') quoted = false; continue; }
        if (c === '"') quoted = true; else if (c === '{') deep++; else if (c === '}' && --deep === 0) break;
      }
      if (j >= text.length) return;
      try { onThing(JSON.parse(text.slice(i, j + 1))); } catch { /* the whole answer is read again at the end */ }
      at = j + 1;
    }
  };
}

const line = (v, most) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= most) return s;
  const cut = s.slice(0, most - 1), space = cut.lastIndexOf(' ');
  return `${(space > most * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, '')}…`;
};

/** Only what a label maker can punch. */
export function punch(v, most) {
  const s = String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-')
    .toUpperCase().replace(/[^A-Z0-9 .,!?'&-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length <= most) return s;
  const cut = s.slice(0, most + 1), space = cut.lastIndexOf(' ');
  return (space > most * 0.5 ? cut.slice(0, space) : s.slice(0, most)).replace(/[ ,&-]+$/, '');
}

/** One thing, checked against the pictures it talks about. Null when it cannot be shown. */
export function tidyThing(t, views) {
  const v = views[t?.view]; if (!v || !Array.isArray(t.box) || t.box.length !== 4 || !t.box.every(Number.isFinite)) return null;
  const clamp = (n, m) => Math.max(0, Math.min(m, n)), [a, b, c, d] = t.box;
  const box = [clamp(Math.min(a, c), v.width), clamp(Math.min(b, d), v.height), clamp(Math.max(a, c), v.width), clamp(Math.max(b, d), v.height)];
  if (box[2] - box[0] < 4 || box[3] - box[1] < 4) return null;
  const thing = punch(t.thing, 22), tape = punch(t.tape, 44); if (!thing || !tape) return null;
  return { view: t.view, box, thing, tape, roast: line(t.roast, 300), habit: line(t.habit, 90), guilt: [1, 2, 3].includes(t.guilt) ? t.guilt : 1 };
}

/** The whole answer. Numbers in the plan are matched up again if a thing had to be dropped. */
export function tidy(answer, views) {
  const things = [], where = new Map();
  (Array.isArray(answer?.things) ? answer.things : []).slice(0, 14).forEach((t, i) => { const x = tidyThing(t, views); if (x) { where.set(i, things.length); things.push(x); } });
  const plan = (Array.isArray(answer?.plan) ? answer.plan : []).slice(0, 3).map((p) => ({
    do: line(p?.do, 130), minutes: Math.round(Math.max(1, Math.min(120, Number(p?.minutes) || 5))),
    clears: [...new Set((Array.isArray(p?.clears) ? p.clears : []).map((n) => where.get(n)).filter((n) => n !== undefined))],
  })).filter((p) => p.do);
  return { status: answer?.status === 'ok' && things.length ? 'ok' : 'nothing', person: answer?.person_in_view === true, things, verdict: line(answer?.verdict, 140), alibi: line(answer?.alibi, 220), plan };
}

/** Lines of tape, each at most `most` letters. Breaks after a full stop where it can, and keeps the lines about as long as each other. */
export function strips(text, most = 18) {
  const words = text.split(' ').filter(Boolean).flatMap((w) => w.match(new RegExp(`.{1,${most}}`, 'g')));
  let best = null;
  const lines = Math.max(1, Math.ceil(words.join(' ').length / most));
  const go = (from, done, cost) => {
    if (best && cost >= best.cost) return;
    if (from === words.length) { best = { done, cost }; return; }
    if (done.length > lines + 1) return;
    let line = '';
    for (let i = from; i < words.length; i++) {
      line += (line ? ' ' : '') + words[i]; if (line.length > most) break;
      const last = i === words.length - 1, neat = /[.!?]$/.test(line) ? -30 : /,$/.test(line) ? -12 : /^(A|AN|THE|OF|TO|IN|ON|IS|AND|OR|YOUR|ITS)$/.test(words[i]) ? 25 : 0;
      go(i + 1, [...done, line], cost + 60 + ((most - line.length) ** 2) * 0.35 + (last ? 0 : neat) + 0.001);
    }
  };
  go(0, [], 0); return best?.done ?? words;
}
