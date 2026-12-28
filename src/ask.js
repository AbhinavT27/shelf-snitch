// Hands the pictures to the small server on this computer, which shows them to
// Opus 5.6. The API key stays with the server. This page never sees it.
import { reader } from './answer.js';

/** An error whose message can be shown as it is. */
export class Friendly extends Error {
  constructor(message, kind = 'other') { super(message); this.kind = kind; }
}

/** Whether it can look at your own room: 'ready', 'no-key', 'no-install', or 'copy' when no local server is behind the page. */
export async function helper() {
  try {
    const { looks } = await (await fetch('api/status', { cache: 'no-store' })).json();
    return ['ready', 'no-key', 'no-install'].includes(looks) ? looks : 'copy';
  } catch { return 'copy'; }
}

const lost = (e) => (e?.name === 'AbortError' ? new Friendly('Stopped.', 'stopped') : new Friendly('The program on this computer stopped answering. Start it again with npm start.', 'again'));

/** views: [{ url, width, height }]. onThing gets each label as soon as it is written. */
export async function look(views, { onStep = () => {}, onThing = () => {}, signal } = {}) {
  let r;
  try { r = await fetch('api/look', { method: 'POST', headers: { 'content-type': 'application/json', 'x-shelf-snitch': '1' }, body: JSON.stringify({ views }), signal }); } catch (e) { throw lost(e); }
  if (!r.ok) { const said = await r.json().catch(() => ({})); throw new Friendly(said.message ?? 'The program on this computer did not answer. Is it still running?', said.kind); }
  const read = r.body.getReader(), decode = new TextDecoder(), things = reader(onThing);
  let rest = '', done = null;
  const line = (text) => {
    const m = JSON.parse(text);
    if (m.step) onStep(m.step); else if (m.text) things(m.text); else if (m.answer) done = m; else if (m.error) throw new Friendly(m.error.message, m.error.kind);
  };
  try {
    for (;;) {
      const { done: end, value } = await read.read();
      rest += decode.decode(value, { stream: !end });
      const lines = rest.split('\n'); rest = lines.pop();
      for (const l of lines) if (l) line(l);
      if (end) break;
    }
  } catch (e) { throw e instanceof Friendly ? e : lost(e); }
  if (!done) throw new Friendly('The program on this computer stopped before it had an answer. Try again.', 'again');
  return done;
}
