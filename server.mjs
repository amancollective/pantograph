// Runs Pantograph.
//   /app/          the app: drop in a screenshot, get the code, ask for changes
// Settings:
//   PORT, HOST               where to listen (default 127.0.0.1:8080; set HOST=0.0.0.0 on a server)
//   PANTOGRAPH_PASSWORD      your password (needed when not on your own computer)
//   PANTOGRAPH_AI_KEY        your Claude or OpenAI API key (or enter it in Settings)
//   PANTOGRAPH_AI_PROVIDER   anthropic (default) or openai
//   PANTOGRAPH_AI_MODEL      a model name, if you want a different one from the default
//   PANTOGRAPH_DATA_DIR      where everything is kept (default ./data)
//   PANTOGRAPH_TRUST_PROXY   set to 1 behind a proxy such as Render's
//   PANTOGRAPH_SECRET        signs sign-in cookies (made and kept in the data folder if not set)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store, InputError } from './src/store.js';
import { askModel, AiError, IMAGE_TYPES, MAX_IMAGE } from './src/ai.js';
import { appState, handle } from './src/api.js';
import { sameText, loadSecret, sessions, readCookie, sessionCookie, limiter, COOKIE } from './src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
// The preview page runs in a sandbox with no access to the app, and may load Tailwind's browser build.
export const PREVIEW_CSP = "default-src 'none'; script-src 'self' https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const LOOPBACK = (ip) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

export function staticFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.endsWith('/')) rel += 'index.html';
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length || !['app', 'shared', 'fonts', 'logo.svg', 'favicon.svg', 'index.html', 'docs.css', 'example.png', 'preview.html', 'preview.js', 'examples'].includes(parts[0])) return null;
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return null;
  const file = path.join(SITE, ...parts);
  return file.startsWith(SITE + path.sep) ? file : null;
}

export function createServer({ env = process.env, dataDir, log = console.log, now = () => Date.now(), fetch: doFetch = fetch } = {}) {
  const dir = dataDir ?? env.PANTOGRAPH_DATA_DIR ?? path.join(here, 'data');
  const store = new Store(dir, { now });
  const password = env.PANTOGRAPH_PASSWORD || '';
  const trustProxy = env.PANTOGRAPH_TRUST_PROXY === '1';
  const auth = sessions(loadSecret(env, dir), { now });
  const version = crypto.createHash('sha256').update(password).digest('hex').slice(0, 12);
  const loginLimit = limiter({ max: 10, windowMs: 15 * 60e3, now });
  const ai = () => {
    const s = store.settings.ai;
    const key = env.PANTOGRAPH_AI_KEY || s.key;
    return { provider: env.PANTOGRAPH_AI_PROVIDER || s.provider, model: env.PANTOGRAPH_AI_MODEL || s.model, key, fetch: doFetch, apiBase: env.PANTOGRAPH_AI_BASE || undefined };
  };

  const send = (res, status, data, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(JSON.stringify(data));
  };
  const redirect = (res, to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
  const remoteOf = (req) => (trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress : req.socket.remoteAddress);
  const signedIn = (req) => {
    const s = auth.read(readCookie(req.headers.cookie, COOKIE));
    if (s?.who === 'owner' && password && s.version === version) return true;
    return !password && LOOPBACK(remoteOf(req)) && !(req.headers['x-forwarded-for'] && !trustProxy);
  };
  async function readBody(req, max = 400000) {
    const chunks = [];
    let total = 0;
    for await (const c of req) { total += c.length; if (total > max) throw new InputError(max >= MAX_IMAGE ? 'Screenshots can be up to 8 MB.' : 'That\'s too big.'); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  async function readJson(req) {
    const b = await readBody(req);
    try { return JSON.parse(b.toString('utf8') || '{}'); } catch { throw new InputError("The request isn't valid JSON."); }
  }
  const header = (req, name, max = 500) => { try { return decodeURIComponent(String(req.headers[name] ?? '')).slice(0, max); } catch { throw new InputError('That request can\'t be read.'); } };
  const state = () => appState(store, { aiKey: env.PANTOGRAPH_AI_KEY || undefined, aiKeyFromServer: Boolean(env.PANTOGRAPH_AI_KEY), aiProvider: env.PANTOGRAPH_AI_PROVIDER || undefined, passwordSet: Boolean(password) });
  const askAi = async (input) => { try { return await askModel(ai(), input); } catch (e) { if (e instanceof AiError) throw new InputError(e.message); throw e; } };

  async function routes(req, res, url) {
    const method = req.method;
    const route = url.pathname.replace(/\/+$/, '');
    let m;
    if (route === '/api/login' && method === 'POST') {
      if (req.headers['x-pantograph'] !== '1') return send(res, 403, { error: 'Sign in from the app.' });
      if (!loginLimit.take(remoteOf(req))) return send(res, 429, { error: 'Too many tries. Wait 15 minutes and try again.' });
      const b = await readJson(req);
      if (!password || !sameText(String(b.password ?? ''), password)) return send(res, 401, { error: password ? 'That password isn\'t right.' : 'Set PANTOGRAPH_PASSWORD to sign in from another computer.' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(auth.make('owner', version), { secure: trustProxy || req.socket.encrypted, days: 30 }) });
    }
    if (route === '/api/logout' && method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', {}) });
    if (!signedIn(req)) return send(res, 401, { error: 'Please sign in.', passwordSet: Boolean(password) });
    if (method !== 'GET' && req.headers['x-pantograph'] !== '1') return send(res, 403, { error: 'Changes must come from the app.' });

    if (route === '/api/state' && method === 'GET') return send(res, 200, state());
    if (route === '/api/convert' && method === 'POST') {
      const name = header(req, 'x-filename', 200);
      const type = IMAGE_TYPES[path.extname(name).toLowerCase()];
      if (!type) throw new InputError('Screenshots can be PNG, JPG, WebP or GIF.');
      const data = await readBody(req, MAX_IMAGE);
      if (!data.length) throw new InputError('That file is empty.');
      const framework = header(req, 'x-framework', 20);
      const ask = header(req, 'x-notes', 500);
      const answer = await askAi({ image: { data, type }, ask });
      const c = store.add({ name: answer.name, image: { data, type, name }, framework, ask, answer });
      return send(res, 201, { ...state(), id: c.id });
    }
    if ((m = route.match(/^\/api\/conversions\/([a-f0-9]{12})\/refine$/)) && method === 'POST') {
      const c = store.get(m[1]);
      const b = await readJson(req);
      const ask = String(b.ask ?? '').trim().slice(0, 1000);
      if (!ask) throw new InputError('Say what to change.');
      const answer = await askAi({ image: { data: fs.readFileSync(store.imagePath(c.id)), type: c.image.type }, ask, previous: c.versions[c.current].html });
      store.addVersion(c.id, { ask, answer, by: 'ai' });
      return send(res, 201, state());
    }
    if ((m = route.match(/^\/api\/conversions\/([a-f0-9]{12})\/image$/)) && method === 'GET') {
      const c = store.get(m[1]);
      res.writeHead(200, { 'Content-Type': c.image.type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
      return fs.createReadStream(store.imagePath(c.id)).pipe(res);
    }
    const r = handle(store, method, route, method === 'GET' || method === 'DELETE' ? {} : await readJson(req));
    if (r) return send(res, r.status, { ...state(), ...r.data });
    return send(res, 404, { error: 'Not found.' });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (url.pathname.startsWith('/api/')) return await routes(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      if (url.pathname === '/' || url.pathname === '/app') return redirect(res, '/app/');
      const file = staticFile(url.pathname);
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found.'); }
      const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
      if (file.endsWith('.html')) headers['Content-Security-Policy'] = path.basename(file) === 'preview.html' ? PREVIEW_CSP : CSP;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      const status = e instanceof InputError ? 400 : 500;
      if (status === 500) log(e);
      if (res.headersSent) return res.end();
      send(res, status, { error: status === 500 ? 'Something went wrong.' : e.message });
    }
  });
  Object.assign(server, { store, password });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  let server;
  try { server = createServer(); } catch (e) { console.error(e.message); process.exit(1); }
  server.requestTimeout = 0; // a conversion can take a few minutes
  server.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`Pantograph is running at http://localhost:${port}/app/`);
    if (!server.password) console.log('  No PANTOGRAPH_PASSWORD set, so it only works from this computer.');
  });
  process.on('SIGTERM', () => process.exit(0));
  process.on('SIGINT', () => process.exit(0));
}
