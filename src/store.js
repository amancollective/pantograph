// Conversions (a screenshot and the versions of its code) and settings, kept in the data folder:
// pantograph.json, config.json for settings and your key, and images/ for the screenshots.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { clean } from './html.js';
import { FRAMEWORKS } from './convert.js';

export class InputError extends Error {}
const newId = () => crypto.randomBytes(6).toString('hex');
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const MAX_VERSIONS = 30;

function writeJson(file, data, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

export const DEFAULT_SETTINGS = { framework: 'react', previewCdn: true, ai: { provider: 'anthropic', key: '', model: '' } };

export class Store {
  constructor(dir, { now = () => Date.now() } = {}) {
    this.dir = dir;
    this.now = now;
    this.imageDir = path.join(dir, 'images');
    fs.mkdirSync(this.imageDir, { recursive: true });
    this.file = path.join(dir, 'pantograph.json');
    this.configFile = path.join(dir, 'config.json');
    this.conversions = readJson(this.file, {}).conversions ?? [];
    const c = readJson(this.configFile, {});
    this.settings = { ...DEFAULT_SETTINGS, ...c, ai: { ...DEFAULT_SETTINGS.ai, ...c.ai } };
  }
  save() { writeJson(this.file, { conversions: this.conversions }); }
  saveConfig() { writeJson(this.configFile, this.settings, 0o600); }
  iso() { return new Date(this.now()).toISOString(); }
  get(id) { const c = this.conversions.find((x) => x.id === id); if (!c) throw new InputError('That screen isn\'t here any more.'); return c; }
  imagePath(id) { return path.join(this.imageDir, this.get(id).id); }

  /** A new screenshot, with the first version of its code. */
  add({ name, image, framework, ask, answer }) {
    const fw = FRAMEWORKS[framework] ? framework : this.settings.framework;
    const c = { id: newId(), name: line(name, 80) || 'Untitled screen', createdAt: this.iso(), updatedAt: this.iso(), framework: fw, image: { type: image.type, size: image.data.length, name: line(image.name, 120) }, versions: [], current: 0 };
    fs.writeFileSync(path.join(this.imageDir, c.id), image.data, { mode: 0o600 });
    this.conversions.unshift(c);
    this.addVersion(c.id, { ask: line(ask, 500), answer, by: 'ai' });
    return c;
  }
  /** Another version: the model's answer to a change, or HTML you edited yourself. */
  addVersion(id, { ask = '', answer, by }) {
    const c = this.get(id);
    const { html, removed } = clean(answer.html);
    if (!html.trim()) throw new InputError(by === 'you' ? 'The HTML is empty.' : 'The AI model sent back no HTML. Try again.');
    c.versions.push({ n: (c.versions.at(-1)?.n ?? 0) + 1, at: this.iso(), by, ask: line(ask, 500), html, notes: line(answer.notes, 500), removed });
    if (c.versions.length > MAX_VERSIONS) c.versions.splice(0, c.versions.length - MAX_VERSIONS);
    c.current = c.versions.length - 1;
    c.updatedAt = this.iso();
    this.save();
    return c;
  }
  update(id, b) {
    const c = this.get(id);
    if (b.name !== undefined) { const n = line(b.name, 80); if (!n) throw new InputError('Give it a name.'); c.name = n; }
    if (b.framework !== undefined) { if (!FRAMEWORKS[b.framework]) throw new InputError('Choose HTML, React, Vue or Svelte.'); c.framework = b.framework; }
    if (b.current !== undefined) { const i = c.versions.findIndex((v) => v.n === Number(b.current)); if (i < 0) throw new InputError('That version isn\'t here any more.'); c.current = i; }
    this.save();
    return c;
  }
  remove(id) {
    this.get(id);
    fs.rmSync(path.join(this.imageDir, id), { force: true });
    this.conversions = this.conversions.filter((c) => c.id !== id);
    this.save();
  }
  setSettings(b = {}) {
    const s = this.settings;
    if (b.framework !== undefined) { if (!FRAMEWORKS[b.framework]) throw new InputError('Choose HTML, React, Vue or Svelte.'); s.framework = b.framework; }
    if (b.previewCdn !== undefined) s.previewCdn = Boolean(b.previewCdn);
    if (b.ai) {
      if (b.ai.provider !== undefined) { if (!['anthropic', 'openai'].includes(b.ai.provider)) throw new InputError('Choose Claude or OpenAI.'); s.ai.provider = b.ai.provider; }
      if (b.ai.model !== undefined) s.ai.model = line(b.ai.model, 80);
      if (b.ai.key !== undefined) { const k = String(b.ai.key).trim(); if (k && !/^[A-Za-z0-9_\-.]{20,300}$/.test(k)) throw new InputError('That doesn\'t look like an API key.'); s.ai.key = k; }
    }
    this.saveConfig();
  }
}
