// The local server:  npm start
//
// It listens on this computer only. It hands the page its files, and passes
// your pictures to Opus 5.6 when you press the button. Other websites open in
// your browser cannot use it: every request has to come from the page itself.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Friendly, snitch } from './snitch.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const PAGE = /^(index\.html|style\.css|icon\.svg|(src|vendor|sample)\/[\w./-]+)$/; // the only files it gives out
const PICTURE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const BIGGEST = 24e6, MOST = 6;
const SAFE = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
  'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'", 'permissions-policy': 'camera=(self), microphone=()', 'cache-control': 'no-store',
};

/** `ask` can be swapped for a stand-in in tests. */
export function make(ask = snitch()) {
  let working = false;
  const reply = (res, code, body) => res.writeHead(code, { ...SAFE, 'content-type': 'application/json' }).end(JSON.stringify(body));

  async function file(req, res, path) {
    const name = path === '/' ? 'index.html' : path.slice(1), full = normalize(join(ROOT, name));
    if (!PAGE.test(name) || name.includes('..') || !full.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return reply(res, 404, { message: 'Not found' });
    try {
      const s = await stat(full); if (!s.isFile()) throw 0;
      res.writeHead(200, { ...SAFE, 'content-type': TYPES[extname(full)] ?? 'application/octet-stream', 'content-length': s.size });
      if (req.method === 'HEAD') return res.end();
      createReadStream(full).on('error', () => res.destroy()).pipe(res);
    } catch { reply(res, 404, { message: 'Not found' }); }
  }

  async function json(req) {
    const parts = []; let size = 0;
    for await (const p of req) { size += p.length; if (size > BIGGEST) throw new Friendly('Those pictures are too large. Try fewer of them.'); parts.push(p); }
    try { return JSON.parse(Buffer.concat(parts)); } catch { throw new Friendly('That request could not be read.'); }
  }

  /** One look at a room. Sends the answer line by line while it is being written. */
  async function look(req, res) {
    if (working) return reply(res, 409, { message: 'It is already looking at a room. Wait for that one, or stop it.', kind: 'again' });
    working = true;
    const stop = new AbortController(), send = (o) => { if (!res.destroyed) res.write(`${JSON.stringify(o)}\n`); };
    res.on('close', () => stop.abort()); // the page pressed Stop, or was closed
    try {
      const { views } = await json(req), size = (n) => Number.isInteger(n) && n > 0 && n < 5000;
      if (!Array.isArray(views) || !views.length || views.length > MOST || !views.every((v) => PICTURE.test(v?.url ?? '') && size(v.width) && size(v.height))) throw new Friendly('That request could not be read.');
      res.writeHead(200, { ...SAFE, 'content-type': 'application/x-ndjson' });
      send({ step: '' });
      const given = views.map(({ url, width, height }) => ({ url, width, height }));
      send(await ask.look(given, { signal: stop.signal, onText: (text) => send({ text }), onStep: (step) => send({ step }) }));
    } catch (e) {
      const said = e instanceof Friendly ? { message: e.message, kind: e.kind } : { message: 'Something went wrong on this computer. Try again.', kind: 'other' }; // the details could hold the key, so they are not printed
      if (!(e instanceof Friendly)) console.error(`  Unexpected problem: ${e?.name ?? 'Error'} ${e?.code ?? ''}`);
      if (!res.headersSent) return reply(res, 400, said);
      send({ error: said });
    } finally { working = false; if (!res.writableEnded) res.end(); }
  }

  return createServer(async (req, res) => {
    const port = req.socket.localPort, host = req.headers.host;
    // A page on another address can point its own name at this computer. Its
    // requests still carry that name, so only our own names get an answer.
    if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) return reply(res, 403, { message: 'Only this computer can use this page.' });
    const from = req.headers['sec-fetch-site'];
    let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { path = '/?'; }
    if (path.startsWith('/api/')) {
      if (from && from !== 'same-origin') return reply(res, 403, { message: 'Only the page itself can ask for that.' });
      if (req.method === 'GET' && path === '/api/status') return reply(res, 200, { looks: await ask.status() });
      if (req.method === 'POST' && path === '/api/look') {
        if (req.headers.origin !== `http://${host}` || req.headers['x-shelf-snitch'] !== '1') return reply(res, 403, { message: 'Only the page itself can ask for that.' });
        return look(req, res);
      }
      return reply(res, 404, { message: 'Not found' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, { message: 'Not allowed' });
    return file(req, res, path);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const server = make(); let port = Number(process.env.PORT) || 8090, tries = 0;
  server.on('error', (e) => { if (e.code === 'EADDRINUSE' && tries++ < 10) server.listen(++port, '127.0.0.1'); else { console.error(e.message); process.exit(1); } });
  server.on('listening', async () => {
    console.log(`\n  Shelf Snitch is running. Open this in your browser:\n\n    http://localhost:${port}\n`);
    console.log({
      ready: '  Found your API key, so it can look at your own room.',
      'no-key': '  No API key yet. The sample room works without one. For your own room, copy\n  .env.example to .env and put your Anthropic API key in it.',
      'no-install': '  The sample room works. For your own room, stop this, run  npm install  and start again.',
    }[await snitch().status()]);
    console.log('  Press Ctrl+C to stop.\n');
  });
  server.listen(port, '127.0.0.1');
}
