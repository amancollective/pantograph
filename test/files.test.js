import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserEngine } from '../scripts/build-engine.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the browser copy of the code is up to date (run "npm run build" if this fails)', () => {
  assert.equal(fs.readFileSync(path.join(root, 'site/shared/engine.js'), 'utf8'), browserEngine());
});

test('the browser copy cleans and converts like the server', () => {
  const window = {};
  new Function('window', 'crypto', 'btoa', fs.readFileSync(path.join(root, 'site/shared/engine.js'), 'utf8'))(window, globalThis.crypto, globalThis.btoa);
  const E = window.PantographEngine;
  const store = new E.Store('demo');
  const c = store.add({ name: 'Card', image: { data: new Uint8Array([1]), type: 'image/png', name: 'x.png' }, framework: 'react', ask: '', answer: { html: '<p class="p-4" onclick="x">Hi</p>', notes: '' } });
  assert.equal(c.versions[0].html, '<p class="p-4">Hi</p>');
  assert.match(E.codeFor('react', c.versions[0].html, c.name).code, /<p className="p-4">Hi<\/p>/);
  assert.equal(E.handle(store, 'GET', '/api/nothing', {}), null);
});

test('the app and the preview build pages without inserting HTML as text', () => {
  for (const f of ['site/app/app.js']) assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(fs.readFileSync(path.join(root, f), 'utf8')), f);
  const preview = fs.readFileSync(path.join(root, 'site/preview.js'), 'utf8');
  assert.match(preview, /DOMParser/);
  assert.ok(!/innerHTML|document\.write/.test(preview));
  assert.match(fs.readFileSync(path.join(root, 'site/app/app.js'), 'utf8'), /sandbox: 'allow-scripts'/);
});
