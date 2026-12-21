import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';

export const KEY = 'sk-ant-test-0123456789abcdef';
export const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

/** A pretend Claude API. answer(body) gives what the model "writes". */
export function fakeClaude(answer = () => ({ name: 'Pricing card', html: '<div class="rounded-2xl bg-white p-8"><p class="text-4xl">$24</p><button class="mt-8 w-full">Get started</button></div>', notes: '' }), { stop = 'end_turn', status = 200 } = {}) {
  const calls = [];
  const fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, headers: opts.headers, body });
    const reply = (st, b) => ({ ok: st < 400, status: st, json: async () => b });
    if (opts.headers['x-api-key'] !== KEY) return reply(401, { error: { message: 'invalid x-api-key' } });
    if (status !== 200) return reply(status, { error: { message: 'Overloaded' } });
    return reply(200, { stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(answer(body)) }] });
  };
  return { fetch, calls };
}

export async function start({ env = {}, fetch } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pantograph-'));
  const server = createServer({ env, dataDir, log: () => {}, fetch });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function api(method, url, body, headers = {}) {
    const res = await globalThis.fetch(base + url, {
      method, redirect: 'manual',
      headers: { 'X-Pantograph': '1', ...(body !== undefined ? { 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
  const close = () => new Promise((r) => { server.close(r); server.closeAllConnections(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  return { server, base, api, dataDir, close };
}
