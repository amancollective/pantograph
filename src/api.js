/* The app's JSON API, apart from sign-in, images and the AI. The server uses it, and so does the
   demo on GitHub Pages, which runs this same code in the browser with a pretend disk. */
import { InputError } from './store.js';

const R = (s) => new RegExp(`^${s.replace(/:id/g, '([a-f0-9]{12})')}$`);

export function appState(store, extra = {}) {
  const s = store.settings;
  const key = extra.aiKey ?? s.ai.key;
  return {
    conversions: store.conversions,
    settings: { framework: s.framework, previewCdn: s.previewCdn, ai: { provider: extra.aiProvider ?? s.ai.provider, model: s.ai.model, hasKey: Boolean(key), keyFromServer: Boolean(extra.aiKeyFromServer) } },
    setup: { passwordSet: Boolean(extra.passwordSet), demo: Boolean(extra.demo) },
  };
}

/** Runs one API call. Returns { status, data }, or null if no route matches. */
export function handle(store, method, route, body) {
  let m;
  const is = (verb, pattern) => method === verb && (m = route.match(R(pattern)));
  const ok = (status = 200, data = {}) => ({ status, data });
  const b = body ?? {};
  if (is('PUT', '/api/settings')) { store.setSettings(b); return ok(); }
  if (is('PUT', '/api/conversions/:id')) { store.update(m[1], b); return ok(); }
  if (is('DELETE', '/api/conversions/:id')) { store.remove(m[1]); return ok(); }
  if (is('POST', '/api/conversions/:id/html')) {
    if (typeof b.html !== 'string' || b.html.length > 300000) throw new InputError('Paste the HTML, up to 300 KB.');
    store.addVersion(m[1], { ask: 'Edited by hand', answer: { html: b.html, notes: '' }, by: 'you' });
    return ok(201);
  }
  return null;
}

export { InputError };
