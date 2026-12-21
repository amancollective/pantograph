// Reads the HTML an AI model writes, removes anything unsafe, and lays it out neatly.
// No scripts, event handlers or javascript: links ever get through, so the code and the preview are safe.

export const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'frame', 'frameset', 'link', 'meta', 'base', 'noscript', 'template', 'applet', 'portal']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'background', 'cite', 'data', 'srcset']);
export const BOOLEAN = new Set(['checked', 'disabled', 'selected', 'readonly', 'required', 'multiple', 'autofocus', 'hidden', 'open', 'novalidate', 'controls', 'loop', 'muted', 'playsinline', 'reversed', 'default', 'inert']);
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'img', 'label', 'input', 'button', 'select', 'textarea', 'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'g']);

// Elements a new tag closes on its own, as browsers do: <li>One<li>Two is two items.
const CLOSES = { li: ['li'], option: ['option'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], thead: ['tbody', 'tfoot'], tbody: ['thead', 'tbody', 'tfoot'], tfoot: ['tbody'] };
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
export const SVG = new Set(['svg', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'use', 'clippath', 'mask', 'ellipse', 'text', 'tspan', 'symbol', 'title']);

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', bull: '•', times: '×', euro: '€', pound: '£', yen: '¥', deg: '°', rarr: '→', larr: '←', check: '✓', star: '★' };
export const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
export const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
export const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** The HTML from a model's answer: no code fences, only what's inside <body> if there is one. */
export function extract(answer) {
  let s = String(answer ?? '').trim();
  const fence = s.match(/```(?:html|HTML)?\s*\n([\s\S]*?)```/);
  if (fence) s = fence[1];
  const body = s.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (body) s = body[1];
  return s.trim();
}

/** Turns HTML into a tree of { type: 'el', name, attrs: [[k, v]], children } / { type: 'text', text } / { type: 'comment', text }. */
export function parse(html) {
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
export function sanitize(tree) {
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
export function serialize(tree, indent = '') {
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
export function clean(answer) {
  const { tree, removed } = sanitize(parse(extract(answer)));
  return { html: serialize(tree), tree, removed };
}
