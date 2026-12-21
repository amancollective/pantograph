import test from 'node:test';
import assert from 'node:assert/strict';
import { start, fakeClaude, KEY, PNG } from './helpers.js';
import { staticFile, PREVIEW_CSP } from '../server.mjs';

test('without a password, only this computer can use it', async () => {
  const s = await start();
  try {
    assert.equal((await s.api('GET', '/api/state')).status, 200);
    assert.equal((await s.api('GET', '/api/state', undefined, { 'X-Forwarded-For': '203.0.113.9' })).status, 401);
    assert.equal((await s.api('PUT', '/api/settings', {}, { 'X-Pantograph': '' })).status, 403);
  } finally { await s.close(); }
});

test('with a password, you sign in first', async () => {
  const s = await start({ env: { PANTOGRAPH_PASSWORD: 'a long password' } });
  try {
    assert.equal((await s.api('GET', '/api/state')).status, 401);
    assert.equal((await s.api('POST', '/api/login', { password: 'a long password' })).status, 200);
    assert.equal((await s.api('GET', '/api/state')).status, 200);
  } finally { await s.close(); }
});

test('a screenshot becomes code; a change makes a new version; your own edit does too', async () => {
  const claude = fakeClaude((body) => {
    const text = body.messages[0].content[1].text;
    if (/The change: make the button indigo/.test(text)) return { name: 'Pricing card', html: '<div class="rounded-2xl bg-white p-8"><p class="text-4xl">$24</p><button class="mt-8 w-full bg-indigo-600 text-white">Get started</button></div>', notes: '' };
    return { name: 'Pricing card', html: '```html\n<div class="rounded-2xl bg-white p-8" onclick="x()"><p class="text-4xl">$24</p><button class="mt-8 w-full">Get started</button><script>alert(1)</script></div>\n```', notes: 'The font looked like Inter.' };
  });
  const s = await start({ env: { PANTOGRAPH_AI_KEY: KEY }, fetch: claude.fetch });
  try {
    const r = await s.api('POST', '/api/convert', PNG, { 'X-Filename': encodeURIComponent('pricing card.png'), 'X-Framework': 'vue', 'X-Notes': encodeURIComponent('Use a white card') });
    assert.equal(r.status, 201);
    const c = r.data.conversions[0];
    assert.equal(c.name, 'Pricing card');
    assert.equal(c.framework, 'vue');
    assert.equal(c.versions.length, 1);
    assert.ok(!/onclick|script/.test(c.versions[0].html), 'unsafe parts removed');
    assert.deepEqual(c.versions[0].removed.sort(), ['<script>', 'onclick=']);
    assert.equal(c.versions[0].notes, 'The font looked like Inter.');
    const sent = claude.calls[0].body;
    assert.equal(sent.model, 'claude-opus-5-5');
    assert.equal(sent.messages[0].content[0].type, 'image');
    assert.equal(sent.messages[0].content[0].source.media_type, 'image/png');
    assert.match(sent.messages[0].content[1].text, /Use a white card/);
    assert.match(sent.system, /Tailwind/);
    assert.equal(JSON.stringify(r.data).includes(KEY), false, 'the key never goes to the browser');
    const img = await s.api('GET', `/api/conversions/${c.id}/image`);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.deepEqual(img.data, PNG);
    const v2 = await s.api('POST', `/api/conversions/${c.id}/refine`, { ask: 'make the button indigo' });
    assert.equal(v2.status, 201);
    const c2 = v2.data.conversions[0];
    assert.equal(c2.versions.length, 2);
    assert.match(c2.versions[1].html, /bg-indigo-600/);
    assert.match(claude.calls[1].body.messages[0].content[1].text, /The HTML:\n<div class="rounded-2xl/);
    const v3 = await s.api('POST', `/api/conversions/${c.id}/html`, { html: '<p class="p-4">Edited <a href="javascript:x">here</a></p>' });
    assert.equal(v3.data.conversions[0].versions[2].html, '<p class="p-4">Edited <a>here</a></p>');
    assert.equal(v3.data.conversions[0].versions[2].by, 'you');
    const back = await s.api('PUT', `/api/conversions/${c.id}`, { current: 1, framework: 'react', name: 'Plan card' });
    assert.equal(back.data.conversions[0].current, 0);
    assert.equal(back.data.conversions[0].name, 'Plan card');
    assert.equal((await s.api('DELETE', `/api/conversions/${c.id}`)).data.conversions.length, 0);
  } finally { await s.close(); }
});

test('the AI\'s problems come back as plain messages', async () => {
  const s = await start({ fetch: fakeClaude(undefined, { stop: 'max_tokens' }).fetch });
  try {
    const none = await s.api('POST', '/api/convert', PNG, { 'X-Filename': 'a.png' });
    assert.match(none.data.error, /Add an API key/);
    await s.api('PUT', '/api/settings', { ai: { key: KEY } });
    assert.match((await s.api('POST', '/api/convert', PNG, { 'X-Filename': 'a.png' })).data.error, /cut off/);
    assert.match((await s.api('POST', '/api/convert', PNG, { 'X-Filename': 'a.pdf' })).data.error, /PNG, JPG/);
    assert.equal((await s.api('PUT', '/api/settings', { framework: 'angular' })).status, 400);
  } finally { await s.close(); }
});

test('the preview page runs in its own locked-down page', () => {
  assert.ok(staticFile('/preview.html'));
  assert.equal(staticFile('/../server.mjs'), null);
  assert.equal(staticFile('/data/config.json'), null);
  assert.match(PREVIEW_CSP, /default-src 'none'/);
  assert.ok(!/connect-src/.test(PREVIEW_CSP), 'the preview can\'t send anything anywhere');
});
