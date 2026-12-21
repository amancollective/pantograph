// Turns the cleaned HTML into the framework you chose: HTML, React (JSX), Vue or Svelte.
// All of them keep the same Tailwind classes, so they look the same.
import { parse, sanitize, serialize, VOID, BOOLEAN, SVG, escText } from './html.js';

export const FRAMEWORKS = {
  html: { label: 'HTML and Tailwind', ext: 'html' },
  react: { label: 'React and Tailwind', ext: 'jsx' },
  vue: { label: 'Vue and Tailwind', ext: 'vue' },
  svelte: { label: 'Svelte and Tailwind', ext: 'svelte' },
};

/** A component name from anything: "pricing card!" -> PricingCard. */
export function componentName(s) {
  const n = String(s ?? '').normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return /^[A-Z]/.test(n) ? n.slice(0, 60) : `Screen${n}`.slice(0, 60);
}

const JSX_NAMES = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength', colspan: 'colSpan', rowspan: 'rowSpan', autocomplete: 'autoComplete', autofocus: 'autoFocus', srcset: 'srcSet', crossorigin: 'crossOrigin', enterkeyhint: 'enterKeyHint', inputmode: 'inputMode', spellcheck: 'spellCheck', contenteditable: 'contentEditable', datetime: 'dateTime', novalidate: 'noValidate', accesskey: 'accessKey', allowfullscreen: 'allowFullScreen', frameborder: 'frameBorder', usemap: 'useMap', 'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace', 'accept-charset': 'acceptCharset', checked: 'defaultChecked', value: 'defaultValue', selected: 'defaultSelected' };
const camel = (s) => s.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase());

export function jsxName(name, el) {
  const k = name.toLowerCase();
  if (k.startsWith('aria-') || k.startsWith('data-')) return k;
  // Form values are only the starting value in React, so the field stays editable.
  if ((k === 'value' || k === 'checked') && !['input', 'textarea', 'select'].includes(el)) return k;
  if (JSX_NAMES[k]) return JSX_NAMES[k];
  if (SVG.has(el) && name.includes('-')) return camel(name);
  return name.includes('-') ? camel(name) : name;
}

/** "padding: 4px; background-color: red" -> { padding: '4px', backgroundColor: 'red' } */
export function styleObject(css) {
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
export function toReact(html, name) {
  const t = tree(html);
  const roots = t.children.filter((c) => c.type === 'el' || (c.type === 'text' && c.text.trim()) || c.type === 'comment');
  const many = roots.filter((c) => c.type !== 'comment').length !== 1 || roots.some((c) => c.type !== 'el');
  const body = many ? ['    <>', ...jsxNodes(roots, '      '), '    </>'] : jsxNodes(roots, '    ');
  return `export default function ${componentName(name)}() {\n  return (\n${body.join('\n')}\n  );\n}\n`;
}

/** A Vue single-file component. */
export function toVue(html) {
  return `<template>\n${serialize(tree(html), '  ')}\n</template>\n`;
}

/** A Svelte component: Svelte's markup is HTML. Braces in text are escaped so Svelte doesn't read them as code. */
export function toSvelte(html) {
  return `${serialize(tree(html)).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;')}\n`;
}

/** A page you can open in a browser on its own. Tailwind's browser build styles it. */
export function toPage(html, title = 'Pantograph') {
  return `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${escText(title)}</title>\n  <!-- Tailwind's browser build: fine for trying it out. In a real project, use your Tailwind setup instead. -->\n  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>\n</head>\n<body>\n${serialize(tree(html), '  ')}\n</body>\n</html>\n`;
}

/** The code for one framework, with the file name to save it as. */
export function codeFor(framework, html, name) {
  const n = componentName(name);
  if (framework === 'react') return { code: toReact(html, n), file: `${n}.jsx` };
  if (framework === 'vue') return { code: toVue(html), file: `${n}.vue` };
  if (framework === 'svelte') return { code: toSvelte(html), file: `${n}.svelte` };
  return { code: `${serialize(tree(html))}\n`, file: `${n.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}.html` };
}
