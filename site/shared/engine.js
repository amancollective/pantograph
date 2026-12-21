// Made from src/ by scripts/build-engine.mjs. Don't edit this copy; run "npm run build".
(function () {
'use strict';
var disk = new Map();
var nodeFs = {
  mkdirSync: function () {},
  writeFileSync: function (f, data) { disk.set(f, data); },
  renameSync: function (a, b) { disk.set(b, disk.get(a)); disk.delete(a); },
  readFileSync: function (f) { if (!disk.has(f)) { var e = new Error('missing'); e.code = 'ENOENT'; throw e; } return disk.get(f); },
  rmSync: function (f) { disk.delete(f); },
};
var nodePath = {
  join: function () { return Array.prototype.slice.call(arguments).join('/'); },
  basename: function (p) { return String(p).split(/[\\/]/).pop(); },
  extname: function (p) { var b = nodePath.basename(p), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
};
var nodeCrypto = {
  randomBytes: function (n) {
    var a = crypto.getRandomValues(new Uint8Array(n));
    return { toString: function (enc) {
      if (enc === 'hex') return Array.from(a, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      return btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } };
  },
};
var process = { pid: 1 };
var mods = {};
mods.html = (function () {
// Reads the HTML an AI model writes, removes anything unsafe, and lays it out neatly.
// No scripts, event handlers or javascript: links ever get through, so the code and the preview are safe.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'frame', 'frameset', 'link', 'meta', 'base', 'noscript', 'template', 'applet', 'portal']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'background', 'cite', 'data', 'srcset']);
const BOOLEAN = new Set(['checked', 'disabled', 'selected', 'readonly', 'required', 'multiple', 'autofocus', 'hidden', 'open', 'novalidate', 'controls', 'loop', 'muted', 'playsinline', 'reversed', 'default', 'inert']);
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'img', 'label', 'input', 'button', 'select', 'textarea', 'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'g']);

// Elements a new tag closes on its own, as browsers do: <li>One<li>Two is two items.
const CLOSES = { li: ['li'], option: ['option'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], thead: ['tbody', 'tfoot'], tbody: ['thead', 'tbody', 'tfoot'], tfoot: ['tbody'] };
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const SVG = new Set(['svg', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'use', 'clippath', 'mask', 'ellipse', 'text', 'tspan', 'symbol', 'title']);

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', bull: '•', times: '×', euro: '€', pound: '£', yen: '¥', deg: '°', rarr: '→', larr: '←', check: '✓', star: '★' };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** The HTML from a model's answer: no code fences, only what's inside <body> if there is one. */
function extract(answer) {
  let s = String(answer ?? '').trim();
  const fence = s.match(/```(?:html|HTML)?\s*\n([\s\S]*?)```/);
  if (fence) s = fence[1];
  const body = s.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (body) s = body[1];
  return s.trim();
}

/** Turns HTML into a tree of { type: 'el', name, attrs: [[k, v]], children } / { type: 'text', text } / { type: 'comment', text }. */
function parse(html) {
  const s = String(html ?? '');
  const root = { type: 'root', children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  const pushText = (t) => { if (t) top().children.push({ type: 'text', text: decode(t) }); };
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { pushText(s.slice(i)); break; }
    pushText(s.slice(i, lt));
    if (s.startsWith('<!--', lt)) { const end = s.indexOf('-->', lt + 4); const text = s.slice(lt + 4, end < 0 ? s.length : end); top().children.push({ type: 'comment', text: text.trim() }); i = end < 0 ? s.length : end + 3; continue; }
    if (s[lt + 1] === '!' || s[lt + 1] === '?') { const end = s.indexOf('>', lt); i = end < 0 ? s.length : end + 1; continue; }
    const close = s.slice(lt).match(/^<\/\s*([A-Za-z][\w:-]*)\s*>/);
    if (close) {
      const name = close[1].toLowerCase();
      const at = stack.map((n) => n.name).lastIndexOf(name);
      if (at > 0) stack.length = at;
      i = lt + close[0].length;
      continue;
    }
    const open = s.slice(lt).match(/^<([A-Za-z][\w:-]*)/);
    if (!open) { pushText('<'); i = lt + 1; continue; }
    const name = open[1].toLowerCase();
    let j = lt + open[0].length;
    const attrs = [];
    let selfClose = false;
    while (j < s.length) {
      const ws = s.slice(j).match(/^\s+/); if (ws) j += ws[0].length;
      if (s[j] === '>') { j++; break; }
      if (s.startsWith('/>', j)) { selfClose = true; j += 2; break; }
      const a = s.slice(j).match(/^([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'`=]+)))?/);
      if (!a) { j++; continue; }
      const key = name.includes('-') || SVG.has(name) ? a[1] : a[1].toLowerCase();
      attrs.push([key, a[2] !== undefined ? decode(a[2]) : a[3] !== undefined ? decode(a[3]) : a[4] !== undefined ? decode(a[4]) : '']);
      j += a[0].length;
    }
    const node = { type: 'el', name, attrs, children: [] };
    while (stack.length > 1 && ((CLOSES[name] ?? []).includes(top().name) || (BLOCK.has(name) && top().name === 'p'))) stack.pop();
    top().children.push(node);
    if (RAW.has(name)) {
      const end = s.toLowerCase().indexOf(`</${name}`, j);
      const raw = s.slice(j, end < 0 ? s.length : end);
      if (raw) node.children.push({ type: 'text', text: name === 'textarea' || name === 'title' ? decode(raw) : raw });
      const gt = end < 0 ? s.length : s.indexOf('>', end);
      i = gt < 0 ? s.length : gt + 1;
      continue;
    }
    if (!VOID.has(name) && !selfClose) stack.push(node);
    i = j;
  }
  return root;
}

const unsafeUrl = (v) => /^\s*(javascript|vbscript|data(?!:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]))\s*:/i.test(String(v).replace(/[\u0000-\u001f\s]+/g, ''));

/** Removes scripts, styles, frames, event handlers and unsafe links. Returns { tree, removed } with what was taken out. */
function sanitize(tree) {
  const removed = new Set();
  const walk = (node) => {
    node.children = node.children.filter((c) => {
      if (c.type !== 'el') return true;
      if (DROP.has(c.name)) { removed.add(`<${c.name}>`); return false; }
      c.attrs = c.attrs.filter(([k, v]) => {
        const key = k.toLowerCase();
        if (key.startsWith('on')) { removed.add(`${key}=`); return false; }
        if (key === 'srcdoc' || key === 'formaction' || (key === 'http-equiv')) { removed.add(`${key}=`); return false; }
        if (URL_ATTRS.has(key) && unsafeUrl(v)) { removed.add(`${key}="${String(v).split(':')[0]}:"`); return false; }
        if (key === 'style' && /expression\s*\(|url\s*\(\s*['"]?\s*(javascript|vbscript)/i.test(v)) { removed.add('style with a script'); return false; }
        return true;
      });
      walk(c);
      return true;
    });
  };
  walk(tree);
  return { tree, removed: [...removed] };
}

const isInline = (n) => n.type === 'text' || (n.type === 'el' && INLINE.has(n.name) && n.children.every(isInline));
const collapse = (t) => t.replace(/[ \t\r\n\f]+/g, ' ');

function attrsHtml(attrs) {
  return attrs.map(([k, v]) => (v === '' && BOOLEAN.has(k.toLowerCase()) ? ` ${k}` : ` ${k}="${escAttr(v)}"`)).join('');
}

/** Short enough, and only text and inline elements: one line. */
function oneLine(node) {
  if (!node.children.every(isInline)) return null;
  const s = inlineHtml(node.children).trim();
  return s.length <= 100 && !s.includes('\n') ? s : null;
}
function inlineHtml(children) {
  return children.map((c) => (c.type === 'text' ? escText(collapse(c.text)) : c.type === 'comment' ? '' : VOID.has(c.name) ? `<${c.name}${attrsHtml(c.attrs)}>` : SVG.has(c.name) && c.name !== 'svg' && !c.children.length ? `<${c.name}${attrsHtml(c.attrs)} />` : `<${c.name}${attrsHtml(c.attrs)}>${inlineHtml(c.children)}</${c.name}>`)).join('');
}

/** The tree as neatly indented HTML. */
function serialize(tree, indent = '') {
  const out = [];
  for (const c of tree.children) {
    if (c.type === 'text') { const t = collapse(c.text).trim(); if (t) out.push(indent + escText(t)); continue; }
    if (c.type === 'comment') { out.push(`${indent}<!-- ${c.text.replace(/--/g, '- -')} -->`); continue; }
    const openTag = `<${c.name}${attrsHtml(c.attrs)}>`;
    if (VOID.has(c.name)) { out.push(indent + openTag); continue; }
    if (c.name === 'pre' || c.name === 'textarea') { out.push(`${indent}${openTag}${escText(c.children.map((x) => x.text ?? '').join(''))}</${c.name}>`); continue; }
    const line = oneLine(c);
    if (line !== null) { out.push(`${indent}${openTag}${line}</${c.name}>`); continue; }
    out.push(indent + openTag, serialize(c, indent + '  '), `${indent}</${c.name}>`);
  }
  return out.filter((x) => x !== '').join('\n');
}

/** The model's answer, made safe and tidy. Returns { html, tree, removed }. */
function clean(answer) {
  const { tree, removed } = sanitize(parse(extract(answer)));
  return { html: serialize(tree), tree, removed };
}

return { VOID, BOOLEAN, SVG, decode, escText, escAttr, extract, parse, sanitize, serialize, clean };
})();
mods.convert = (function () {
// Turns the cleaned HTML into the framework you chose: HTML, React (JSX), Vue or Svelte.
// All of them keep the same Tailwind classes, so they look the same.
const { parse, sanitize, serialize, VOID, BOOLEAN, SVG, escText } = mods.html;

const FRAMEWORKS = {
  html: { label: 'HTML and Tailwind', ext: 'html' },
  react: { label: 'React and Tailwind', ext: 'jsx' },
  vue: { label: 'Vue and Tailwind', ext: 'vue' },
  svelte: { label: 'Svelte and Tailwind', ext: 'svelte' },
};

/** A component name from anything: "pricing card!" -> PricingCard. */
function componentName(s) {
  const n = String(s ?? '').normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return /^[A-Z]/.test(n) ? n.slice(0, 60) : `Screen${n}`.slice(0, 60);
}

const JSX_NAMES = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength', colspan: 'colSpan', rowspan: 'rowSpan', autocomplete: 'autoComplete', autofocus: 'autoFocus', srcset: 'srcSet', crossorigin: 'crossOrigin', enterkeyhint: 'enterKeyHint', inputmode: 'inputMode', spellcheck: 'spellCheck', contenteditable: 'contentEditable', datetime: 'dateTime', novalidate: 'noValidate', accesskey: 'accessKey', allowfullscreen: 'allowFullScreen', frameborder: 'frameBorder', usemap: 'useMap', 'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace', 'accept-charset': 'acceptCharset', checked: 'defaultChecked', value: 'defaultValue', selected: 'defaultSelected' };
const camel = (s) => s.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase());

function jsxName(name, el) {
  const k = name.toLowerCase();
  if (k.startsWith('aria-') || k.startsWith('data-')) return k;
  // Form values are only the starting value in React, so the field stays editable.
  if ((k === 'value' || k === 'checked') && !['input', 'textarea', 'select'].includes(el)) return k;
  if (JSX_NAMES[k]) return JSX_NAMES[k];
  if (SVG.has(el) && name.includes('-')) return camel(name);
  return name.includes('-') ? camel(name) : name;
}

/** "padding: 4px; background-color: red" -> { padding: '4px', backgroundColor: 'red' } */
function styleObject(css) {
  const parts = String(css).split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
    const i = p.indexOf(':');
    if (i < 0) return null;
    let k = p.slice(0, i).trim();
    const v = p.slice(i + 1).trim();
    if (!k.startsWith('--')) k = camel(k.replace(/^-(webkit|moz|ms|o)-/, (m, v2) => `${v2 === 'ms' ? 'ms' : v2[0].toUpperCase() + v2.slice(1)}-`).replace(/^(\w+)-/, (m) => m));
    return `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(v)}`;
  }).filter(Boolean);
  return `{{ ${parts.join(', ')} }}`;
}

const jsxText = (t) => escText(t.replace(/[ \t\r\n\f]+/g, ' ')).replace(/[{}]/g, (c) => `{'${c}'}`);

function jsxAttrs(node) {
  return node.attrs.map(([k, v]) => {
    const name = jsxName(k, node.name);
    if (name === 'style') return ` style=${styleObject(v)}`;
    if (v === '' && BOOLEAN.has(k.toLowerCase())) return ` ${name}`;
    return /["\\{}]/.test(v) || v.includes('\n') ? ` ${name}={${JSON.stringify(v)}}` : ` ${name}="${v.replace(/&/g, '&amp;')}"`;
  }).join('');
}

function jsxNodes(children, indent) {
  const out = [];
  for (const c of children) {
    if (c.type === 'text') { const t = jsxText(c.text).trim(); if (t) out.push(indent + t); continue; }
    if (c.type === 'comment') { out.push(`${indent}{/* ${c.text.replace(/\*\//g, '* /')} */}`); continue; }
    const attrs = jsxAttrs(c);
    if (VOID.has(c.name) || !c.children.length) { out.push(`${indent}<${c.name}${attrs} />`); continue; }
    const only = c.children.length === 1 && c.children[0].type === 'text' ? jsxText(c.children[0].text).trim() : null;
    if (only !== null && only.length + indent.length + c.name.length * 2 + attrs.length < 110) { out.push(`${indent}<${c.name}${attrs}>${only}</${c.name}>`); continue; }
    out.push(`${indent}<${c.name}${attrs}>`, ...jsxNodes(c.children, indent + '  '), `${indent}</${c.name}>`);
  }
  return out;
}

function tree(html) { return sanitize(parse(html)).tree; }

/** A React component, as a .jsx file. */
function toReact(html, name) {
  const t = tree(html);
  const roots = t.children.filter((c) => c.type === 'el' || (c.type === 'text' && c.text.trim()) || c.type === 'comment');
  const many = roots.filter((c) => c.type !== 'comment').length !== 1 || roots.some((c) => c.type !== 'el');
  const body = many ? ['    <>', ...jsxNodes(roots, '      '), '    </>'] : jsxNodes(roots, '    ');
  return `export default function ${componentName(name)}() {\n  return (\n${body.join('\n')}\n  );\n}\n`;
}

/** A Vue single-file component. */
function toVue(html) {
  return `<template>\n${serialize(tree(html), '  ')}\n</template>\n`;
}

/** A Svelte component: Svelte's markup is HTML. Braces in text are escaped so Svelte doesn't read them as code. */
function toSvelte(html) {
  return `${serialize(tree(html)).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;')}\n`;
}

/** A page you can open in a browser on its own. Tailwind's browser build styles it. */
function toPage(html, title = 'Pantograph') {
  return `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${escText(title)}</title>\n  <!-- Tailwind's browser build: fine for trying it out. In a real project, use your Tailwind setup instead. -->\n  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>\n</head>\n<body>\n${serialize(tree(html), '  ')}\n</body>\n</html>\n`;
}

/** The code for one framework, with the file name to save it as. */
function codeFor(framework, html, name) {
  const n = componentName(name);
  if (framework === 'react') return { code: toReact(html, n), file: `${n}.jsx` };
  if (framework === 'vue') return { code: toVue(html), file: `${n}.vue` };
  if (framework === 'svelte') return { code: toSvelte(html), file: `${n}.svelte` };
  return { code: `${serialize(tree(html))}\n`, file: `${n.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}.html` };
}

return { FRAMEWORKS, componentName, jsxName, styleObject, toReact, toVue, toSvelte, toPage, codeFor };
})();
mods.store = (function () {
// Conversions (a screenshot and the versions of its code) and settings, kept in the data folder:
// pantograph.json, config.json for settings and your key, and images/ for the screenshots.
const fs = nodeFs;
const path = nodePath;
const crypto = nodeCrypto;
const { clean } = mods.html;
const { FRAMEWORKS } = mods.convert;

class InputError extends Error {}
const newId = () => crypto.randomBytes(6).toString('hex');
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const MAX_VERSIONS = 30;

function writeJson(file, data, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

const DEFAULT_SETTINGS = { framework: 'react', previewCdn: true, ai: { provider: 'anthropic', key: '', model: '' } };

class Store {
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

return { InputError, MAX_VERSIONS, DEFAULT_SETTINGS, Store };
})();
mods.api = (function () {
/* The app's JSON API, apart from sign-in, images and the AI. The server uses it, and so does the
   demo on GitHub Pages, which runs this same code in the browser with a pretend disk. */
const { InputError } = mods.store;

const R = (s) => new RegExp(`^${s.replace(/:id/g, '([a-f0-9]{12})')}$`);

function appState(store, extra = {}) {
  const s = store.settings;
  const key = extra.aiKey ?? s.ai.key;
  return {
    conversions: store.conversions,
    settings: { framework: s.framework, previewCdn: s.previewCdn, ai: { provider: extra.aiProvider ?? s.ai.provider, model: s.ai.model, hasKey: Boolean(key), keyFromServer: Boolean(extra.aiKeyFromServer) } },
    setup: { passwordSet: Boolean(extra.passwordSet), demo: Boolean(extra.demo) },
  };
}

/** Runs one API call. Returns { status, data }, or null if no route matches. */
function handle(store, method, route, body) {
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



return { appState, handle };
})();
window.PantographEngine = { Store: mods.store.Store, InputError: mods.store.InputError, handle: mods.api.handle, appState: mods.api.appState, clean: mods.html.clean, codeFor: mods.convert.codeFor, toPage: mods.convert.toPage, FRAMEWORKS: mods.convert.FRAMEWORKS, disk: disk };
})();
